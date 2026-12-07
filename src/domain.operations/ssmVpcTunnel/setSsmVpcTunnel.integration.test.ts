import {
  DescribeSessionsCommand,
  SSMClient,
  TerminateSessionCommand,
} from '@aws-sdk/client-ssm';
import { type ChildProcess, spawn } from 'child_process';
import * as fs from 'fs/promises';
import { ConstraintError, MalfunctionError } from 'helpful-errors';
import * as os from 'os';
import * as path from 'path';
import { getError, given, then, useBeforeAll, when } from 'test-fns';

import { getSampleAwsApiContext } from '@/src/.test/getSampleAwsApiContext';
import { sdkSsmSession } from '@/src/access/sdks/sdkSsmSession';
import { DeclaredAwsEc2InstanceSession } from '@/src/domain.objects/DeclaredAwsEc2InstanceSession';
import { getEc2Instance } from '@/src/domain.operations/ec2Instance/getEc2Instance';
import { setEc2InstanceSession } from '@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession';

import { setSsmVpcTunnel } from './setSsmVpcTunnel';
import { getOneSsmPluginReadiness } from './utils/getOneSsmPluginReadiness';
import { getVpcTunnelHash } from './utils/getVpcTunnelHash';
import { isProcessAlive } from './utils/isProcessAlive';
import { killProcessGroup } from './utils/killProcessGroup';
import { setVpcTunnelCache } from './utils/setVpcTunnelCache';
import type { VpcTunnelCacheFile } from './utils/VpcTunnelCacheFile';

/**
 * integration tests for setSsmVpcTunnel
 *
 * .note = OPEN path tests require:
 *   - real aws credentials with ssm access
 *   - real bastion ec2 instance with ssm agent
 *   - real rds cluster
 *
 * the OPEN path runs in a consumer repo with real infrastructure. here, the
 * CLOSED path is proven against a real ssm session: the close must end it on aws
 */

/**
 * .what = exid of the declared NAT instance; its ssm agent is the session target
 * .why = a real session needs a real target; the NAT is declared in
 *        resources.acceptance.ts, carries the ssm instance profile, and the
 *        ssh tunnel journey keeps it active the same way
 */
const NAT_INSTANCE_EXID = 'declastruct-acceptance-nat';

/**
 * .what = lists the ids of the active ssm sessions, all pages, optionally on one target
 *         and optionally only those begun before a time
 * .why = the clamp's proof is on aws: after the close, the session is no longer active
 * .note = deliberate mutation: the page token and the id list accrue across pages
 */
const getAllSsmSessionIdsActive = async (input: {
  ssm: SSMClient;
  target: string | null;
  invokedBefore: Date | null;
}): Promise<string[]> => {
  const filters = [
    ...(input.target ? [{ key: 'Target' as const, value: input.target }] : []),
    ...(input.invokedBefore
      ? [
          {
            key: 'InvokedBefore' as const,
            value: input.invokedBefore.toISOString(),
          },
        ]
      : []),
  ];
  const ids: string[] = [];
  let nextToken: string | undefined;
  do {
    const response = await input.ssm.send(
      new DescribeSessionsCommand({
        State: 'Active',
        Filters: filters.length ? filters : undefined,
        NextToken: nextToken,
      }),
    );
    for (const session of response.Sessions ?? [])
      if (session.SessionId) ids.push(session.SessionId);
    nextToken = response.NextToken;
  } while (nextToken);
  return ids;
};

/**
 * .what = polls until the check passes, or the bound ends
 * .why = aws and the os settle in seconds, not instantly; a fixed sleep guesses
 * .note = deliberate mutation: the latest value replaces the last across tries
 */
const getUntil = async <T>(input: {
  get: () => Promise<T>;
  until: (value: T) => boolean;
  attempts: number;
  everyMs: number;
}): Promise<T> => {
  let value = await input.get();
  for (let attempt = 1; attempt < input.attempts; attempt++) {
    if (input.until(value)) return value;
    await new Promise((done) => setTimeout(done, input.everyMs));
    value = await input.get();
  }
  return value;
};

describe('setSsmVpcTunnel.integration', () => {
  jest.setTimeout(600_000); // the target may need to wake from hibernation

  given('real aws credentials', () => {
    when('setSsmVpcTunnel is called with CLOSED status', () => {
      then('it should return the tunnel in CLOSED status', async () => {
        const cacheDir = path.join(
          os.tmpdir(),
          `tunnel-integration-${Date.now()}`,
        );
        await fs.mkdir(cacheDir, { recursive: true });

        const context = await getSampleAwsApiContext({ cacheDir });

        const result = await setSsmVpcTunnel(
          {
            account: context.aws.credentials.account ?? '000000000000',
            region: context.aws.credentials.region ?? 'us-east-1',
            via: {
              mechanism: 'aws.ssm',
              bastion: { exid: 'test-bastion-integration' },
            },
            into: { cluster: { name: 'test-db-integration' } },
            from: { host: 'localhost', port: 29876 },
            status: 'CLOSED',
          },
          context,
        );

        expect(result.status).toBe('CLOSED');
        expect(result.pid).toBeNull();
        expect(result.account).toBeDefined();
        expect(result.region).toBeDefined();
        // snapshot uses full result for consistent format with unit tests
        expect(result).toMatchSnapshot();

        await fs.rm(cacheDir, { recursive: true });
      });
    });
  });

  given(
    'a real ssm session opened by the plugin, cached as a vpc tunnel (ehmpathy/declastruct-aws#149)',
    () => {
      const cacheDir = path.join(
        os.tmpdir(),
        `tunnel-integration-session-${Date.now()}`,
      );
      const localPort = 29000 + Math.floor(Math.random() * 800);

      // what cleanup must reach even when the scene fails midway
      // .note = deliberate mutation: the scene sets each handle as it makes it, and cleanup reads them
      const tracked: {
        ssm: SSMClient | null;
        plugin: ChildProcess | null;
        sessionId: string | null;
      } = { ssm: null, plugin: null, sessionId: null };

      // open a real session on the NAT through the real plugin; cache it as a vpc tunnel would
      const scene = useBeforeAll(async () => {
        await fs.mkdir(cacheDir, { recursive: true });
        const context = await getSampleAwsApiContext({ cacheDir });
        const ssm = new SSMClient({ region: context.aws.credentials.region });
        tracked.ssm = ssm;

        // wake the target
        const nat = await getEc2Instance(
          { by: { unique: { exid: NAT_INSTANCE_EXID } } },
          context,
        );
        if (!nat)
          throw new ConstraintError(
            'NAT instance not found; run declastruct apply first (resources.acceptance.ts)',
            { exid: NAT_INSTANCE_EXID },
          );
        await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: nat.id },
              status: 'active',
            }),
          },
          context,
        );

        // sweep orphans: sessions on the NAT left live by a run that died before its cleanup;
        // only sessions older than the test timeout, so a concurrent run's live session is spared
        const orphans = await getAllSsmSessionIdsActive({
          ssm,
          target: nat.id,
          invokedBefore: new Date(Date.now() - 15 * 60 * 1000),
        });
        for (const sessionId of orphans)
          await ssm.send(new TerminateSessionCommand({ SessionId: sessionId }));

        // the tunnel identity; the CLOSED path reads only its hash, never the cluster
        const tunnel = {
          account: context.aws.credentials.account,
          region: context.aws.credentials.region,
          via: {
            mechanism: 'aws.ssm' as const,
            bastion: { exid: NAT_INSTANCE_EXID },
          },
          into: { cluster: { name: 'clamp-no-cluster' } },
          from: { host: 'localhost', port: localPort },
        };
        const hash = getVpcTunnelHash({ for: { tunnel } });
        const cachePath = path.join(cacheDir, `${hash}.json`);

        // spawn the plugin as the open does, and cache its pid and session id
        const plugin = spawn(
          'aws',
          [
            'ssm',
            'start-session',
            '--target',
            nat.id,
            '--document-name',
            'AWS-StartPortForwardingSession',
            '--parameters',
            `portNumber=22,localPortNumber=${localPort}`,
            '--region',
            context.aws.credentials.region,
          ],
          { stdio: ['ignore', 'pipe', 'pipe'], detached: true },
        );
        tracked.plugin = plugin;
        if (!plugin.pid)
          throw new MalfunctionError('plugin did not spawn', {
            target: nat.id,
          });
        const cacheData: VpcTunnelCacheFile = {
          pid: plugin.pid,
          ssmSessionId: null,
          tunnel,
        };
        await setVpcTunnelCache({ cachePath, cache: cacheData });
        const readiness = await getOneSsmPluginReadiness(
          {
            plugin,
            timeoutMs: 300_000,
            onSsmSessionId: async ({ ssmSessionId }) =>
              setVpcTunnelCache({
                cachePath,
                cache: { ...cacheData, ssmSessionId },
              }),
          },
          context,
        );
        plugin.stdout?.removeAllListeners();
        plugin.stderr?.removeAllListeners();
        plugin.removeAllListeners();
        tracked.sessionId = readiness.ssmSessionId;
        if (readiness.status !== 'READY' || !readiness.ssmSessionId)
          throw new MalfunctionError('plugin did not open a session', {
            readiness,
          });

        return {
          context,
          ssm,
          tunnel,
          cachePath,
          plugin,
          sessionId: readiness.ssmSessionId,
        };
      });

      // cleanup AFTER: a failed clamp must not leave the session live or the plugin up
      // each step runs even when another throws; the first failure surfaces after all ran
      afterAll(async () => {
        const steps = await Promise.allSettled([
          (async () => {
            if (!tracked.ssm || !tracked.sessionId) return;
            const sessionIdTracked = tracked.sessionId;
            const active = await getAllSsmSessionIdsActive({
              ssm: tracked.ssm,
              target: null,
              invokedBefore: null,
            });
            if (active.includes(sessionIdTracked))
              await tracked.ssm.send(
                new TerminateSessionCommand({ SessionId: sessionIdTracked }),
              );
          })(),
          (async () => {
            // no aliveness guard: the group can outlive its leader, and a pid with no group is a no-op
            if (tracked.plugin?.pid)
              killProcessGroup({ pid: tracked.plugin.pid });
          })(),
          fs.rm(cacheDir, { recursive: true, force: true }),
        ]);
        for (const step of steps)
          if (step.status === 'rejected') throw step.reason;
      });

      when('[t0] the session id is read from the plugin', () => {
        then('the cache has the id the plugin printed', async () => {
          const cache: VpcTunnelCacheFile = JSON.parse(
            await fs.readFile(scene.cachePath, 'utf-8'),
          );
          expect(cache.ssmSessionId).toEqual(scene.sessionId);
        });
      });

      when('[t1] the tunnel is closed', () => {
        const closed = useBeforeAll(async () => {
          const sendSpy = jest.spyOn(SSMClient.prototype, 'send');
          const result = await setSsmVpcTunnel(
            { ...scene.tunnel, status: 'CLOSED' },
            scene.context,
          );
          const terminateCalls = sendSpy.mock.calls.flatMap(([command]) =>
            command instanceof TerminateSessionCommand ? [command] : [],
          );
          sendSpy.mockRestore();
          return { result, terminateCalls };
        });

        then('it terminates the opened session id on aws, once', () => {
          expect(closed.result.status).toBe('CLOSED');
          expect(closed.terminateCalls).toHaveLength(1);
          expect(closed.terminateCalls[0]!.input).toEqual({
            SessionId: scene.sessionId,
          });
        });

        then('the session is no longer active on aws', async () => {
          // ssm may take a few seconds to move the session out of active
          const activeAfter = await getUntil({
            get: async () =>
              getAllSsmSessionIdsActive({
                ssm: scene.ssm,
                target: null,
                invokedBefore: null,
              }),
            until: (active) => !active.includes(scene.sessionId),
            attempts: 12,
            everyMs: 5_000,
          });
          expect(activeAfter).not.toContain(scene.sessionId);
        });

        then('the local plugin is stopped and the cache is gone', async () => {
          // the group kill is a signal; the os takes a moment to reap the process
          const alive = await getUntil({
            get: async () => isProcessAlive({ pid: scene.plugin.pid! }),
            until: (isAlive) => !isAlive,
            attempts: 10,
            everyMs: 500,
          });
          expect(alive).toBe(false);
          const cachePresent = await fs
            .access(scene.cachePath)
            .then(() => true)
            .catch(() => false);
          expect(cachePresent).toBe(false);
        });
      });

      when(
        '[t2] a close runs again on a cache that names the ended session',
        () => {
          then(
            'aws answers a repeat terminate with the error the close reads as already ended',
            async () => {
              // clamp the premise of isSsmSessionEndedError against real aws
              const error = await getError(
                scene.ssm.send(
                  new TerminateSessionCommand({ SessionId: scene.sessionId }),
                ),
              );
              expect(error.name).toEqual('ValidationException');
              expect(sdkSsmSession.isSessionEndedError({ error })).toBe(true);
            },
          );

          then('the close on that cache exits as CLOSED', async () => {
            // a close on a cache that names the ended session converges
            await fs.writeFile(
              scene.cachePath,
              JSON.stringify(
                {
                  pid: 999999999,
                  ssmSessionId: scene.sessionId,
                  tunnel: scene.tunnel,
                },
                null,
                2,
              ),
            );
            const result = await setSsmVpcTunnel(
              { ...scene.tunnel, status: 'CLOSED' },
              scene.context,
            );
            expect(result.status).toBe('CLOSED');
          });
        },
      );

      when('[t3] a close meets an id aws no longer tracks as active', () => {
        then(
          'a well-formed id that never existed reads as already ended',
          async () => {
            // the shape of a real id, a value no session ever had
            const error = await getError(
              scene.ssm.send(
                new TerminateSessionCommand({
                  SessionId: 'botocore-session-1000000000-neverexisted0000000',
                }),
              ),
            );
            expect(sdkSsmSession.isSessionEndedError({ error })).toBe(true);
          },
        );

        then(
          'an id that ended long ago, which aws lists as history, reads as already ended',
          async () => {
            // history keeps ended sessions for weeks; the oldest one has ended long ago
            const history = await scene.ssm.send(
              new DescribeSessionsCommand({ State: 'History', MaxResults: 50 }),
            );
            const sessionIdEnded = history.Sessions?.at(-1)?.SessionId;
            if (!sessionIdEnded)
              throw new ConstraintError(
                'aws lists no ended session in history to probe; run the clamp once to seed one',
                {},
              );
            const error = await getError(
              scene.ssm.send(
                new TerminateSessionCommand({ SessionId: sessionIdEnded }),
              ),
            );
            expect(sdkSsmSession.isSessionEndedError({ error })).toBe(true);
          },
        );
      });
    },
  );
});
