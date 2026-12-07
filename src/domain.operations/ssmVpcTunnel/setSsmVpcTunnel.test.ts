import { SSMClient, TerminateSessionCommand } from '@aws-sdk/client-ssm';
import { mockClient } from 'aws-sdk-client-mock';
import { spawn } from 'child_process';
import * as fs from 'fs/promises';
import { ConstraintError, MalfunctionError } from 'helpful-errors';
import * as os from 'os';
import * as path from 'path';
import { getError, given, then, when } from 'test-fns';

import { getMockedAwsApiContext } from '@/src/.test/getMockedAwsApiContext';
import { getEc2Instance } from '@/src/domain.operations/ec2Instance/getEc2Instance';
import { setEc2InstanceSession } from '@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession';
import { getRdsCluster } from '@/src/domain.operations/rdsCluster/getRdsCluster';

import { setSsmVpcTunnel } from './setSsmVpcTunnel';
import { getVpcTunnelHash } from './utils/getVpcTunnelHash';
import { isProcessAlive } from './utils/isProcessAlive';

// note: the OPEN path of setSsmVpcTunnel needs integration tests, since it spawns real aws ssm processes.
// these unit tests cover the CLOSED path with the ssm client mocked, and the one OPEN step before
// the spawn: the bastion wake, stubbed to stop the run there. the integration clamp ends a real session
jest.mock('@/src/domain.operations/ec2Instance/getEc2Instance');
jest.mock('@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession');
jest.mock('@/src/domain.operations/rdsCluster/getRdsCluster');
const ssmMock = mockClient(SSMClient);

describe('setSsmVpcTunnel', () => {
  const tunnelRef = {
    account: '123456789012',
    region: 'us-east-1',
    via: { mechanism: 'aws.ssm' as const, bastion: { exid: 'test-bastion' } },
    into: { cluster: { name: 'test-db' } },
    from: { host: 'localhost', port: 19878 },
  };

  given('a tunnel with CLOSED status desired', () => {
    when('no cache file exists', () => {
      let result: Awaited<ReturnType<typeof setSsmVpcTunnel>>;

      then('it should return CLOSED status', async () => {
        const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
        await fs.mkdir(cacheDir, { recursive: true });

        result = await setSsmVpcTunnel(
          { ...tunnelRef, status: 'CLOSED' },
          getMockedAwsApiContext({ cacheDir }),
        );

        await fs.rm(cacheDir, { recursive: true });
      });

      then('status should be CLOSED', () => {
        expect(result.status).toBe('CLOSED');
        expect(result).toMatchSnapshot();
      });
    });

    when('cache file exists with dead process', () => {
      let result: Awaited<ReturnType<typeof setSsmVpcTunnel>>;

      then('it should cleanup and return CLOSED', async () => {
        const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
        await fs.mkdir(cacheDir, { recursive: true });

        // write cache file with invalid pid
        const context = getMockedAwsApiContext({ cacheDir });
        const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
        const cacheFilePath = path.join(cacheDir, `${hash}.json`);
        await fs.writeFile(
          cacheFilePath,
          JSON.stringify({ pid: 999999999, tunnel: tunnelRef }),
        );

        result = await setSsmVpcTunnel(
          { ...tunnelRef, status: 'CLOSED' },
          context,
        );

        // verify cache file was deleted
        const fileExists = await fs
          .access(cacheFilePath)
          .then(() => true)
          .catch(() => false);
        expect(fileExists).toBe(false);

        await fs.rm(cacheDir, { recursive: true });
      });

      then('status should be CLOSED', () => {
        expect(result.status).toBe('CLOSED');
        expect(result).toMatchSnapshot();
      });
    });
  });

  given(
    'a tunnel cache that names its ssm session (ehmpathy/declastruct-aws#149)',
    () => {
      const sessionId = 'human-0f4e7a9c2b1d83e56';

      // write a cache for the tunnel, with the given pid and session id
      const genCache = async (input: {
        pid: number;
        ssmSessionId: string | null;
      }): Promise<{ cacheDir: string; cachePath: string }> => {
        const cacheDir = await fs.mkdtemp(
          path.join(os.tmpdir(), 'tunnel-test-'),
        );
        const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
        const cachePath = path.join(cacheDir, `${hash}.json`);
        await fs.writeFile(
          cachePath,
          JSON.stringify({ ...input, tunnel: tunnelRef }),
        );
        return { cacheDir, cachePath };
      };
      const isCachePresent = (input: { cachePath: string }) =>
        fs
          .access(input.cachePath)
          .then(() => true)
          .catch(() => false);
      const genAwsError = (input: { name: string; message: string }) =>
        Object.assign(new Error(input.message), { name: input.name });

      // the cache path is random per run; mask it so the message pins in a snapshot
      const asMasked = (input: { error: Error; cachePath: string }): string =>
        input.error.message
          .replaceAll(input.cachePath, '<cachePath>')
          .replace(/pid \d+/g, 'pid <pid>'); // a live plugin has a random pid

      beforeEach(() => ssmMock.reset());
      afterAll(() => ssmMock.restore());

      when('[t0] the close runs and aws ends the session', () => {
        then(
          'it terminates the opened session id, stops the plugin, drops the cache',
          async () => {
            const plugin = spawn('sleep', ['30'], { detached: true });
            const pluginExited = new Promise((fulfill) =>
              plugin.once('exit', fulfill),
            );
            const { cacheDir, cachePath } = await genCache({
              pid: plugin.pid!,
              ssmSessionId: sessionId,
            });
            ssmMock
              .on(TerminateSessionCommand)
              .resolves({ SessionId: sessionId });

            const result = await setSsmVpcTunnel(
              { ...tunnelRef, status: 'CLOSED' },
              getMockedAwsApiContext({ cacheDir }),
            );

            expect(result.status).toBe('CLOSED');
            const calls = ssmMock.commandCalls(TerminateSessionCommand);
            expect(calls).toHaveLength(1);
            expect(calls[0]!.args[0].input).toEqual({ SessionId: sessionId });
            await pluginExited;
            expect(isProcessAlive({ pid: plugin.pid! })).toBe(false);
            expect(await isCachePresent({ cachePath })).toBe(false);
            await fs.rm(cacheDir, { recursive: true });
          },
        );
      });

      when(
        '[t0b] the close runs, the plugin is already dead, and the session lives on',
        () => {
          then(
            'it terminates the session by the cached id, returns CLOSED, and drops the cache (c2, the leak the wish names)',
            async () => {
              const { cacheDir, cachePath } = await genCache({
                pid: 999999999,
                ssmSessionId: sessionId,
              });
              ssmMock
                .on(TerminateSessionCommand)
                .resolves({ SessionId: sessionId });

              const result = await setSsmVpcTunnel(
                { ...tunnelRef, status: 'CLOSED' },
                getMockedAwsApiContext({ cacheDir }),
              );

              expect(result.status).toBe('CLOSED');
              const calls = ssmMock.commandCalls(TerminateSessionCommand);
              expect(calls).toHaveLength(1);
              expect(calls[0]!.args[0].input).toEqual({
                SessionId: sessionId,
              });
              expect(await isCachePresent({ cachePath })).toBe(false);
              await fs.rm(cacheDir, { recursive: true });
            },
          );
        },
      );

      when('[t1] the close runs and ssm already ended the session', () => {
        then('it returns CLOSED and drops the cache', async () => {
          const { cacheDir, cachePath } = await genCache({
            pid: 999999999,
            ssmSessionId: sessionId,
          });
          ssmMock.on(TerminateSessionCommand).rejects(
            genAwsError({
              name: 'ValidationException',
              message: 'Session is not in a valid state', // verbatim, from the integration clamp
            }),
          );

          const context = getMockedAwsApiContext({ cacheDir });
          const infoSpy = jest.spyOn(context.log, 'info');

          const result = await setSsmVpcTunnel(
            { ...tunnelRef, status: 'CLOSED' },
            context,
          );

          expect(result.status).toBe('CLOSED');
          expect(await isCachePresent({ cachePath })).toBe(false);
          // a wrong account or region reads the same as an ended session, so the close says it
          expect(infoSpy).toHaveBeenCalledWith(
            'ssm reports the session is not active, so the close counts it as ended',
            expect.objectContaining({ sessionId }),
          );
          expect({
            message: infoSpy.mock.calls[0]![0],
            metadata: infoSpy.mock.calls[0]![1],
          }).toMatchSnapshot();
          await fs.rm(cacheDir, { recursive: true });
        });
      });

      when(
        '[t2] the close runs and the caller lacks ssm:TerminateSession',
        () => {
          then(
            'it throws a ConstraintError that names the grant, and keeps the cache',
            async () => {
              // a live plugin: a denied close must leave it alive, so a re-run still has a process to stop
              const plugin = spawn('sleep', ['30'], { detached: true });
              const { cacheDir, cachePath } = await genCache({
                pid: plugin.pid!,
                ssmSessionId: sessionId,
              });
              ssmMock.on(TerminateSessionCommand).rejects(
                genAwsError({
                  name: 'AccessDeniedException',
                  message: `User: arn:aws:sts::123456789012:assumed-role/ci-role/ci is not authorized to perform: ssm:TerminateSession on resource: arn:aws:ssm:us-east-1:123456789012:session/${sessionId}`,
                }),
              );

              const error = await getError(
                setSsmVpcTunnel(
                  { ...tunnelRef, status: 'CLOSED' },
                  getMockedAwsApiContext({ cacheDir }),
                ),
              );

              expect(error).toBeInstanceOf(ConstraintError);
              expect(error.message).toContain('ssm:TerminateSession');
              expect(error.message).toContain(
                'arn:aws:ssm:us-east-1:123456789012:session/human-*',
              );
              expect(error.message).toContain(
                `the vpc tunnel cache is kept at ${cachePath}`,
              );
              expect(asMasked({ error, cachePath })).toMatchSnapshot();
              expect(await isCachePresent({ cachePath })).toBe(true);
              expect(isProcessAlive({ pid: plugin.pid! })).toBe(true);

              // end the live plugin this case started
              const pluginExited = new Promise((fulfill) =>
                plugin.once('exit', fulfill),
              );
              process.kill(-plugin.pid!, 'SIGTERM');
              await pluginExited;
              await fs.rm(cacheDir, { recursive: true });
            },
          );
        },
      );

      when('[t3] the close runs and ssm rejects the id as malformed', () => {
        then('it throws a MalfunctionError and keeps the cache', async () => {
          const { cacheDir, cachePath } = await genCache({
            pid: 999999999,
            ssmSessionId: sessionId,
          });
          ssmMock.on(TerminateSessionCommand).rejects(
            genAwsError({
              name: 'ValidationException',
              message:
                "1 validation error detected: Value at 'sessionId' failed to satisfy constraint",
            }),
          );

          const error = await getError(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'CLOSED' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          );

          expect(error).toBeInstanceOf(MalfunctionError);
          expect(error.message).toContain(sessionId);
          expect(error.message).toContain('as malformed');
          expect(error.message).toContain(
            'fix: stop the plugin, then remove the cache file',
          );
          expect(error.message).toContain(
            `the vpc tunnel cache is kept at ${cachePath}`,
          );
          expect(asMasked({ error, cachePath })).toMatchSnapshot();
          expect(await isCachePresent({ cachePath })).toBe(true);
          await fs.rm(cacheDir, { recursive: true });
        });
      });

      when('[t5] the close runs and aws answers with a fault', () => {
        then(
          'it throws a MalfunctionError that says to re-run, and keeps the cache',
          async () => {
            const { cacheDir, cachePath } = await genCache({
              pid: 999999999,
              ssmSessionId: sessionId,
            });
            ssmMock.on(TerminateSessionCommand).rejects(
              genAwsError({
                name: 'InternalFailure',
                message: 'an internal error occurred',
              }),
            );

            const error = await getError(
              setSsmVpcTunnel(
                { ...tunnelRef, status: 'CLOSED' },
                getMockedAwsApiContext({ cacheDir }),
              ),
            );

            expect(error).toBeInstanceOf(MalfunctionError);
            expect(error.message).toContain('fix: re-run;');
            expect(asMasked({ error, cachePath })).toMatchSnapshot();
            expect(await isCachePresent({ cachePath })).toBe(true);
            await fs.rm(cacheDir, { recursive: true });
          },
        );
      });

      when(
        '[t6] the close runs and the caller has no usable credentials',
        () => {
          then(
            'it throws a ConstraintError that says to supply credentials, and keeps the cache',
            async () => {
              const { cacheDir, cachePath } = await genCache({
                pid: 999999999,
                ssmSessionId: sessionId,
              });
              ssmMock.on(TerminateSessionCommand).rejects(
                genAwsError({
                  name: 'CredentialsProviderError',
                  message: 'could not load credentials from any providers',
                }),
              );

              const error = await getError(
                setSsmVpcTunnel(
                  { ...tunnelRef, status: 'CLOSED' },
                  getMockedAwsApiContext({ cacheDir }),
                ),
              );

              expect(error).toBeInstanceOf(ConstraintError);
              expect(error.message).toContain('no usable aws credentials');
              expect(asMasked({ error, cachePath })).toMatchSnapshot();
              expect(await isCachePresent({ cachePath })).toBe(true);
              await fs.rm(cacheDir, { recursive: true });
            },
          );
        },
      );

      when(
        '[t7] the close runs, and a concurrent open writes a fresh cache while aws ends the session',
        () => {
          then('it leaves the fresh cache in place', async () => {
            const { cacheDir, cachePath } = await genCache({
              pid: 999999999,
              ssmSessionId: sessionId,
            });
            const cacheFresh = {
              pid: 999999998,
              ssmSessionId: 'human-fresh000000000000',
              tunnel: tunnelRef,
            };
            ssmMock.on(TerminateSessionCommand).callsFake(async () => {
              await fs.writeFile(cachePath, JSON.stringify(cacheFresh));
              return {};
            });

            const result = await setSsmVpcTunnel(
              { ...tunnelRef, status: 'CLOSED' },
              getMockedAwsApiContext({ cacheDir }),
            );

            expect(result.status).toBe('CLOSED');
            expect(JSON.parse(await fs.readFile(cachePath, 'utf-8'))).toEqual(
              cacheFresh,
            );
            await fs.rm(cacheDir, { recursive: true });
          });
        },
      );

      when(
        '[t4] the close runs on a cache from a prior version, with no session id',
        () => {
          then(
            'it makes no aws call, stops the plugin, returns CLOSED, and drops the cache',
            async () => {
              const plugin = spawn('sleep', ['30'], { detached: true });
              const pluginExited = new Promise((fulfill) =>
                plugin.once('exit', fulfill),
              );
              const { cacheDir, cachePath } = await genCache({
                pid: plugin.pid!,
                ssmSessionId: null,
              });

              const context = getMockedAwsApiContext({ cacheDir });
              const warnSpy = jest.spyOn(context.log, 'warn');

              const result = await setSsmVpcTunnel(
                { ...tunnelRef, status: 'CLOSED' },
                context,
              );

              expect(result.status).toBe('CLOSED');
              expect(warnSpy.mock.calls).toHaveLength(1);
              expect({
                message: warnSpy.mock.calls[0]![0],
                metadata: {
                  ...warnSpy.mock.calls[0]![1],
                  cachePath: '<cachePath>',
                  pid: '<pid>',
                },
              }).toMatchSnapshot();
              await pluginExited;
              expect(isProcessAlive({ pid: plugin.pid! })).toBe(false);
              expect(
                ssmMock.commandCalls(TerminateSessionCommand),
              ).toHaveLength(0);
              expect(await isCachePresent({ cachePath })).toBe(false);
              await fs.rm(cacheDir, { recursive: true });
            },
          );
        },
      );
    },
  );

  // note: OPEN status tests require integration tests with real AWS SSM
  // see setSsmVpcTunnel.integration.test.ts for full coverage

  given('negative path: corrupted cache file on CLOSED request', () => {
    when('cache file contains invalid JSON', () => {
      then('it should throw parse error', async () => {
        const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
        await fs.mkdir(cacheDir, { recursive: true });

        // write corrupted cache file
        const context = getMockedAwsApiContext({ cacheDir });
        const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
        const cacheFilePath = path.join(cacheDir, `${hash}.json`);
        await fs.writeFile(cacheFilePath, 'not valid json {{{');

        const error = await getError(
          setSsmVpcTunnel({ ...tunnelRef, status: 'CLOSED' }, context),
        );

        expect(error).toBeInstanceOf(MalfunctionError);
        expect(error.message).toContain(
          'fix: stop the vpc tunnel plugin if it runs, remove the cache file',
        );
        expect(error.message).toContain('JSON');

        await fs.rm(cacheDir, { recursive: true });
      });
    });
  });

  given('a bastion whose ec2 session already reads active (mid-boot)', () => {
    beforeEach(() => {
      (getEc2Instance as jest.Mock).mockResolvedValue({
        id: 'i-0abc123',
        exid: 'test-bastion',
      });
      (getRdsCluster as jest.Mock).mockResolvedValue({
        host: 'db.internal',
        port: 5432,
      });
      (setEc2InstanceSession as jest.Mock).mockRejectedValue(
        new Error('stop before the tunnel spawns'),
      );
    });

    when('[t1] a tunnel is opened', () => {
      then(
        'it still asks the set for an active session, since the set owns the ssm wait',
        async () => {
          const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
          await fs.mkdir(cacheDir, { recursive: true });
          const context = getMockedAwsApiContext({ cacheDir });

          const error = await getError(
            setSsmVpcTunnel(
              {
                ...tunnelRef,
                from: { host: 'localhost', port: 19879 },
                status: 'OPEN',
              },
              context,
            ),
          );

          // the set ran, and its error came through unwrapped
          expect(error.message).toContain('stop before the tunnel spawns');
          expect(setEc2InstanceSession).toHaveBeenCalledTimes(1);
          expect(
            (setEc2InstanceSession as jest.Mock).mock.calls[0][0],
          ).toMatchSnapshot();
          expect(setEc2InstanceSession).toHaveBeenCalledWith(
            {
              session: {
                instance: tunnelRef.via.bastion,
                status: 'active',
              },
            },
            context,
          );

          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });
  });

  given(
    'a log file with no cache, from an open that died before it wrote one',
    () => {
      when('the tunnel is closed', () => {
        then(
          'it makes no aws call and still removes the orphan log',
          async () => {
            ssmMock.reset();
            const cacheDir = path.join(
              os.tmpdir(),
              `tunnel-test-${Date.now()}`,
            );
            await fs.mkdir(cacheDir, { recursive: true });
            const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
            const logFilePath = path.join(cacheDir, `${hash}.log`);
            await fs.writeFile(logFilePath, 'plugin output');

            const result = await setSsmVpcTunnel(
              { ...tunnelRef, status: 'CLOSED' },
              getMockedAwsApiContext({ cacheDir }),
            );

            expect(result.status).toBe('CLOSED');
            expect(ssmMock.commandCalls(TerminateSessionCommand)).toHaveLength(
              0,
            );
            const logPresent = await fs
              .access(logFilePath)
              .then(() => true)
              .catch(() => false);
            expect(logPresent).toBe(false);

            await fs.rm(cacheDir, { recursive: true });
          },
        );
      });
    },
  );

  given(
    'a cache that names a session, and a terminate that throws a non-Error',
    () => {
      when('the tunnel is closed', () => {
        then('the throw surfaces as it is, and the cache is kept', async () => {
          ssmMock.reset();
          const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
          await fs.mkdir(cacheDir, { recursive: true });
          const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
          const cacheFilePath = path.join(cacheDir, `${hash}.json`);
          await fs.writeFile(
            cacheFilePath,
            JSON.stringify({
              pid: 999999999,
              ssmSessionId: 'human-0f4e7a9c2b1d83e56',
              tunnel: tunnelRef,
            }),
          );
          ssmMock.on(TerminateSessionCommand).callsFake(async () => {
            throw 'a bare string, no sdk answer'; // a throw that is no Error
          });

          await expect(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'CLOSED' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          ).rejects.toBe('a bare string, no sdk answer');

          const cachePresent = await fs
            .access(cacheFilePath)
            .then(() => true)
            .catch(() => false);
          expect(cachePresent).toBe(true);
          await fs.rm(cacheDir, { recursive: true });
        });
      });
    },
  );
});
