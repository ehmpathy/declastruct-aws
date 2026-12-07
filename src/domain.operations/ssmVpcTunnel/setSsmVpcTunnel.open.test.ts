import { SSMClient, TerminateSessionCommand } from '@aws-sdk/client-ssm';
import { mockClient } from 'aws-sdk-client-mock';
import { EventEmitter } from 'events';
import * as fs from 'fs/promises';
import { UnexpectedCodePathError } from 'helpful-errors';
import * as os from 'os';
import * as path from 'path';
import { PassThrough } from 'stream';
import { getError, given, then, when } from 'test-fns';

import { getMockedAwsApiContext } from '@/src/.test/getMockedAwsApiContext';

import { setSsmVpcTunnel } from './setSsmVpcTunnel';
import { getOneSsmPluginReadiness } from './utils/getOneSsmPluginReadiness';
import { getVpcTunnelHash } from './utils/getVpcTunnelHash';
import { isPortInUse } from './utils/isPortInUse';
import { isVpcTunnelHealthy } from './utils/isVpcTunnelHealthy';

// .note = the OPEN path spawns a real aws process against a real bastion and cluster.
//         the edges here are declared away (spawn, the lookups, the readiness watch, the
//         health probe), so the test proves the wire inside setSsmVpcTunnel: which exit
//         ends which ssm session, in which order. the real session is proven by
//         setSsmVpcTunnel.integration.test.ts
jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  spawn: jest.fn(),
}));
jest.mock('@/src/domain.operations/ec2Instance/getEc2Instance', () => ({
  getEc2Instance: jest.fn(async () => ({ id: 'i-0123456789abcdef0' })),
}));
jest.mock('@/src/domain.operations/rdsCluster/getRdsCluster', () => ({
  getRdsCluster: jest.fn(async () => ({
    host: { writer: 'writer.example.internal' },
    port: 5432,
  })),
}));
jest.mock(
  '@/src/domain.operations/ec2InstanceSession/getEc2InstanceSession',
  () => ({
    getEc2InstanceSession: jest.fn(async () => ({ status: 'active' })),
  }),
);
jest.mock(
  '@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession',
  () => ({ setEc2InstanceSession: jest.fn(async () => undefined) }),
);
jest.mock('./utils/getOneSsmPluginReadiness', () => ({
  getOneSsmPluginReadiness: jest.fn(),
}));
jest.mock('./utils/isPortInUse', () => ({ isPortInUse: jest.fn() }));
jest.mock('./utils/isVpcTunnelHealthy', () => ({
  isVpcTunnelHealthy: jest.fn(),
}));
jest.mock('./utils/killProcessOnPort', () => ({
  killProcessOnPort: jest.fn(),
}));

const ssmMock = mockClient(SSMClient);
const spawnMock: jest.Mock = jest.requireMock('child_process').spawn;

// a pid past the kernel's pid limit: a signal to it is always a no-op
const PID_ABSENT = 999999999;

describe('setSsmVpcTunnel OPEN path', () => {
  const tunnelRef = {
    account: '123456789012',
    region: 'us-east-1',
    via: { mechanism: 'aws.ssm' as const, bastion: { exid: 'test-bastion' } },
    into: { cluster: { name: 'test-db' } },
    from: { host: 'localhost', port: 19879 },
  };

  // a stand-in for the spawned aws process
  const genFakeProcess = () =>
    Object.assign(new EventEmitter(), {
      pid: PID_ABSENT,
      stdout: new PassThrough(),
      stderr: new PassThrough(),
      unref: () => undefined,
    });

  const genCacheDir = async (): Promise<{
    cacheDir: string;
    cachePath: string;
  }> => {
    const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tunnel-open-'));
    const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
    return { cacheDir, cachePath: path.join(cacheDir, `${hash}.json`) };
  };
  // the cache dir is random per run; mask it so the rendered error pins in a snapshot
  const asMasked = (input: { error: Error; cacheDir: string }): string =>
    input.error.message.replaceAll(input.cacheDir, '<cacheDir>');
  const readCache = async (input: { cachePath: string }) =>
    JSON.parse(await fs.readFile(input.cachePath, 'utf-8'));
  const isCachePresent = (input: { cachePath: string }) =>
    fs
      .access(input.cachePath)
      .then(() => true)
      .catch(() => false);

  beforeEach(() => {
    ssmMock.reset();
    ssmMock.on(TerminateSessionCommand).resolves({});
    spawnMock.mockReset();
    spawnMock.mockImplementation(() => genFakeProcess());
    jest.mocked(isPortInUse).mockReset();
    jest.mocked(isPortInUse).mockResolvedValue(false);
    jest.mocked(isVpcTunnelHealthy).mockReset();
    jest.mocked(getOneSsmPluginReadiness).mockReset();
  });
  afterAll(() => ssmMock.restore());

  given('an open whose plugin printed its session id, then failed', () => {
    when('[t0] the plugin exits before it gets ready', () => {
      then(
        'it ends the printed session, drops the cache, and throws the open error',
        async () => {
          const { cacheDir, cachePath } = await genCacheDir();
          jest.mocked(getOneSsmPluginReadiness).mockResolvedValue({
            status: 'FAILED',
            ssmSessionId: 'human-0f4e7a9c2b1d83e56',
            reason: 'tunnel exited with code 255',
          });

          const error = await getError(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          );

          expect(error).toBeInstanceOf(UnexpectedCodePathError);
          expect(error.message).toContain('tunnel exited with code 255');
          expect(error.message).toContain('"ssmSessionTerminate": null');
          expect(asMasked({ error, cacheDir })).toMatchSnapshot();
          const calls = ssmMock.commandCalls(TerminateSessionCommand);
          expect(calls).toHaveLength(1);
          expect(calls[0]!.args[0].input).toEqual({
            SessionId: 'human-0f4e7a9c2b1d83e56',
          });
          expect(await isCachePresent({ cachePath })).toBe(false);
          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });

    when('[t1] the plugin is ready, but the database is not reachable', () => {
      then(
        'it ends the session, drops the cache, and throws the unreachable error',
        async () => {
          const { cacheDir, cachePath } = await genCacheDir();
          jest
            .mocked(getOneSsmPluginReadiness)
            .mockImplementation(async (input) => {
              await input.onSsmSessionId({
                ssmSessionId: 'human-0a1b2c3d4e5f67890',
              });
              return {
                status: 'READY',
                ssmSessionId: 'human-0a1b2c3d4e5f67890',
              };
            });
          jest.mocked(isVpcTunnelHealthy).mockResolvedValue(false);

          const error = await getError(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          );

          expect(error).toBeInstanceOf(UnexpectedCodePathError);
          expect(error.message).toContain(
            'tunnel started but database not reachable',
          );
          expect(asMasked({ error, cacheDir })).toMatchSnapshot();
          const calls = ssmMock.commandCalls(TerminateSessionCommand);
          expect(calls).toHaveLength(1);
          expect(calls[0]!.args[0].input).toEqual({
            SessionId: 'human-0a1b2c3d4e5f67890',
          });
          expect(await isCachePresent({ cachePath })).toBe(false);
          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });

    when(
      '[t2] the cache write of the id failed, so the cache reads null',
      () => {
        then('it still ends the session by the id the open read', async () => {
          const { cacheDir } = await genCacheDir();
          jest.mocked(getOneSsmPluginReadiness).mockResolvedValue({
            status: 'FAILED',
            ssmSessionId: 'human-0123456789abcdef0',
            reason: 'tunnel could not persist its ssm session id: disk full',
          });

          const error = await getError(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          );

          expect(error.message).toContain('disk full');
          expect(asMasked({ error, cacheDir })).toMatchSnapshot();
          const calls = ssmMock.commandCalls(TerminateSessionCommand);
          expect(calls).toHaveLength(1);
          expect(calls[0]!.args[0].input).toEqual({
            SessionId: 'human-0123456789abcdef0',
          });
          await fs.rm(cacheDir, { recursive: true });
        });
      },
    );

    when('[t4] the plugin never gets ready within the bound', () => {
      then(
        'it ends the printed session and throws the timeout error',
        async () => {
          const { cacheDir } = await genCacheDir();
          jest.mocked(getOneSsmPluginReadiness).mockResolvedValue({
            status: 'FAILED',
            ssmSessionId: 'human-0f4e7a9c2b1d83e56',
            reason: 'tunnel startup timeout',
          });

          const error = await getError(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          );

          expect(error.message).toContain('tunnel startup timeout');
          expect(asMasked({ error, cacheDir })).toMatchSnapshot();
          expect(ssmMock.commandCalls(TerminateSessionCommand)).toHaveLength(1);
          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });

    when(
      '[t5] the aws cli is not on the path, so the plugin could not spawn',
      () => {
        then(
          'it ends no session, since none began, and throws the spawn error',
          async () => {
            const { cacheDir } = await genCacheDir();
            jest.mocked(getOneSsmPluginReadiness).mockResolvedValue({
              status: 'FAILED',
              ssmSessionId: null,
              reason: 'tunnel error: spawn aws ENOENT',
            });

            const error = await getError(
              setSsmVpcTunnel(
                { ...tunnelRef, status: 'OPEN' },
                getMockedAwsApiContext({ cacheDir }),
              ),
            );

            expect(error.message).toContain('tunnel error: spawn aws ENOENT');
            expect(asMasked({ error, cacheDir })).toMatchSnapshot();
            expect(ssmMock.commandCalls(TerminateSessionCommand)).toHaveLength(
              0,
            );
            await fs.rm(cacheDir, { recursive: true });
          },
        );
      },
    );

    when(
      '[t6] the open fails, then the caller lacks ssm:TerminateSession',
      () => {
        then(
          'the open error leads, and the terminate failure rides in its metadata',
          async () => {
            const { cacheDir, cachePath } = await genCacheDir();
            jest.mocked(getOneSsmPluginReadiness).mockResolvedValue({
              status: 'FAILED',
              ssmSessionId: 'human-0f4e7a9c2b1d83e56',
              reason: 'tunnel exited with code 255',
            });
            ssmMock.on(TerminateSessionCommand).rejects(
              Object.assign(new Error('not authorized'), {
                name: 'AccessDeniedException',
              }),
            );

            const error = await getError(
              setSsmVpcTunnel(
                { ...tunnelRef, status: 'OPEN' },
                getMockedAwsApiContext({ cacheDir }),
              ),
            );

            expect(error).toBeInstanceOf(UnexpectedCodePathError);
            expect(error.message).toContain('tunnel exited with code 255');
            expect(error.message).toContain('ssm:TerminateSession');
            expect(asMasked({ error, cacheDir })).toMatchSnapshot();
            // the denied terminate keeps the cache, so a re-run can end the session
            expect(await isCachePresent({ cachePath })).toBe(true);
            await fs.rm(cacheDir, { recursive: true });
          },
        );
      },
    );
  });

  given(
    'a stale tunnel: the port is taken and its cache names a session',
    () => {
      when('[t3] the tunnel is opened again', () => {
        then(
          'it ends the old session before it spawns, and caches the new id',
          async () => {
            const { cacheDir, cachePath } = await genCacheDir();
            await fs.writeFile(
              cachePath,
              JSON.stringify({
                pid: PID_ABSENT,
                ssmSessionId: 'human-old0000000000000',
                tunnel: tunnelRef,
              }),
            );
            jest.mocked(isPortInUse).mockResolvedValue(true);
            jest.mocked(isVpcTunnelHealthy).mockResolvedValue(true);
            jest
              .mocked(getOneSsmPluginReadiness)
              .mockImplementation(async (input) => {
                await input.onSsmSessionId({
                  ssmSessionId: 'human-new0000000000000',
                });
                return {
                  status: 'READY',
                  ssmSessionId: 'human-new0000000000000',
                };
              });
            // .note = deliberate mutation: the spawn stub records the terminate count at its call, to prove the order
            let terminateCallsAtSpawn = -1;
            spawnMock.mockImplementation(() => {
              terminateCallsAtSpawn = ssmMock.commandCalls(
                TerminateSessionCommand,
              ).length;
              return genFakeProcess();
            });

            const result = await setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            );

            expect(result.status).toBe('OPEN');
            expect(result).toMatchSnapshot();
            expect(terminateCallsAtSpawn).toEqual(1);
            const calls = ssmMock.commandCalls(TerminateSessionCommand);
            expect(calls).toHaveLength(1);
            expect(calls[0]!.args[0].input).toEqual({
              SessionId: 'human-old0000000000000',
            });
            expect((await readCache({ cachePath })).ssmSessionId).toEqual(
              'human-new0000000000000',
            );
            await fs.rm(cacheDir, { recursive: true });
          },
        );
      });
    },
  );

  given(
    'a dead tunnel: the port is free and its cache still names a session',
    () => {
      when('[t7] the tunnel is opened again', () => {
        then(
          'it ends the old session before it spawns, and caches the new id',
          async () => {
            const { cacheDir, cachePath } = await genCacheDir();
            await fs.writeFile(
              cachePath,
              JSON.stringify({
                pid: PID_ABSENT,
                ssmSessionId: 'human-dead0000000000000',
                tunnel: tunnelRef,
              }),
            );
            jest.mocked(isPortInUse).mockResolvedValue(false);
            jest.mocked(isVpcTunnelHealthy).mockResolvedValue(true);
            jest
              .mocked(getOneSsmPluginReadiness)
              .mockImplementation(async (input) => {
                await input.onSsmSessionId({
                  ssmSessionId: 'human-new0000000000000',
                });
                return {
                  status: 'READY',
                  ssmSessionId: 'human-new0000000000000',
                };
              });

            const result = await setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            );

            expect(result.status).toBe('OPEN');
            const calls = ssmMock.commandCalls(TerminateSessionCommand);
            expect(calls).toHaveLength(1);
            expect(calls[0]!.args[0].input).toEqual({
              SessionId: 'human-dead0000000000000',
            });
            expect((await readCache({ cachePath })).ssmSessionId).toEqual(
              'human-new0000000000000',
            );
            await fs.rm(cacheDir, { recursive: true });
          },
        );
      });
    },
  );

  given('a stale tunnel whose session the caller may not end', () => {
    when('[t8] the tunnel is opened again', () => {
      then(
        'it throws before it spawns, and keeps the cache for the fix',
        async () => {
          const { cacheDir, cachePath } = await genCacheDir();
          await fs.writeFile(
            cachePath,
            JSON.stringify({
              pid: PID_ABSENT,
              ssmSessionId: 'human-old0000000000000',
              tunnel: tunnelRef,
            }),
          );
          jest.mocked(isPortInUse).mockResolvedValue(true);
          jest.mocked(isVpcTunnelHealthy).mockResolvedValue(false);
          ssmMock.on(TerminateSessionCommand).rejects(
            Object.assign(new Error('not authorized'), {
              name: 'AccessDeniedException',
            }),
          );

          const error = await getError(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          );

          expect(asMasked({ error, cacheDir })).toMatchSnapshot();
          expect(spawnMock).not.toHaveBeenCalled();
          expect((await readCache({ cachePath })).ssmSessionId).toEqual(
            'human-old0000000000000',
          );
          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });
  });

  given('a stale tunnel whose cache names no session', () => {
    when('[t9] the tunnel is opened again', () => {
      then('it ends no session, and spawns a fresh plugin', async () => {
        const { cacheDir, cachePath } = await genCacheDir();
        await fs.writeFile(
          cachePath,
          JSON.stringify({ pid: PID_ABSENT, tunnel: tunnelRef }),
        );
        jest.mocked(isPortInUse).mockResolvedValue(false);
        jest.mocked(isVpcTunnelHealthy).mockResolvedValue(true);
        jest
          .mocked(getOneSsmPluginReadiness)
          .mockImplementation(async (input) => {
            await input.onSsmSessionId({
              ssmSessionId: 'human-new0000000000000',
            });
            return {
              status: 'READY',
              ssmSessionId: 'human-new0000000000000',
            };
          });

        const result = await setSsmVpcTunnel(
          { ...tunnelRef, status: 'OPEN' },
          getMockedAwsApiContext({ cacheDir }),
        );

        expect(result.status).toBe('OPEN');
        expect(ssmMock.commandCalls(TerminateSessionCommand)).toHaveLength(0);
        expect(spawnMock).toHaveBeenCalledTimes(1);
        expect((await readCache({ cachePath })).ssmSessionId).toEqual(
          'human-new0000000000000',
        );
        await fs.rm(cacheDir, { recursive: true });
      });
    });
  });

  given('a plugin that is ready but printed no session id', () => {
    when('[t11] the tunnel is opened', () => {
      then(
        'it warns at open that a close will stop only the plugin',
        async () => {
          const { cacheDir } = await genCacheDir();
          jest.mocked(isVpcTunnelHealthy).mockResolvedValue(true);
          jest
            .mocked(getOneSsmPluginReadiness)
            .mockResolvedValue({ status: 'READY', ssmSessionId: null });
          const context = getMockedAwsApiContext({ cacheDir });
          const warnSpy = jest.spyOn(context.log, 'warn');

          const result = await setSsmVpcTunnel(
            { ...tunnelRef, status: 'OPEN' },
            context,
          );

          expect(result.status).toBe('OPEN');
          expect(warnSpy).toHaveBeenCalledWith(
            expect.stringContaining('no ssm session id was read'),
            expect.objectContaining({ logPath: expect.any(String) }),
          );
          expect({
            message: warnSpy.mock.calls[0]![0],
            metadata: { ...warnSpy.mock.calls[0]![1], logPath: '<logPath>' },
          }).toMatchSnapshot();
          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });
  });

  given('a cache file that is no valid cache, and a free port', () => {
    when('[t10] the tunnel is opened', () => {
      then(
        'it throws the error that names the fix, and spawns no plugin',
        async () => {
          const { cacheDir, cachePath } = await genCacheDir();
          await fs.writeFile(cachePath, '');
          jest.mocked(isPortInUse).mockResolvedValue(false);

          const error = await getError(
            setSsmVpcTunnel(
              { ...tunnelRef, status: 'OPEN' },
              getMockedAwsApiContext({ cacheDir }),
            ),
          );

          expect(error.message).toContain('not a valid cache');
          expect(asMasked({ error, cacheDir })).toMatchSnapshot();
          expect(spawnMock).not.toHaveBeenCalled();
          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });
  });
});
