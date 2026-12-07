import { SSMClient, TerminateSessionCommand } from '@aws-sdk/client-ssm';
import { mockClient } from 'aws-sdk-client-mock';
import * as fs from 'fs/promises';
import { ConstraintError, MalfunctionError } from 'helpful-errors';
import * as os from 'os';
import * as path from 'path';
import { getError, given, then, when } from 'test-fns';

import { getMockedAwsApiContext } from '@/src/.test/getMockedAwsApiContext';

import { delSsmVpcTunnelProcessAfterFailedOpen } from './delSsmVpcTunnelProcessAfterFailedOpen';

// .note = the aws client is mocked: the sdk builds its own client, so no fake can be injected,
//         and real aws cannot be asked to deny on demand. the real session is proven by
//         setSsmVpcTunnel.integration.test.ts
const ssmMock = mockClient(SSMClient);

describe('delSsmVpcTunnelProcessAfterFailedOpen', () => {
  const ssmSessionId = 'human-0f4e7a9c2b1d83e56';

  // write a cache and a log for a failed open, with a dead pid
  const genOpen = async (input: {
    cachedSsmSessionId: string | null;
  }): Promise<{
    cachePath: string;
    logPath: string;
  }> => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tunnel-failed-open-'));
    const cachePath = path.join(dir, 'tunnel.json');
    const logPath = path.join(dir, 'tunnel.log');
    await fs.writeFile(
      cachePath,
      JSON.stringify({
        pid: 999999999,
        ssmSessionId: input.cachedSsmSessionId,
        tunnel: {},
      }),
    );
    await fs.writeFile(logPath, 'plugin output');
    return { cachePath, logPath };
  };
  const isPresent = (input: { path: string }) =>
    fs
      .access(input.path)
      .then(() => true)
      .catch(() => false);

  beforeEach(() => ssmMock.reset());
  afterAll(() => ssmMock.restore());

  given('an open that failed after its session started', () => {
    when('[t0] the session ends on aws', () => {
      then('it terminates the id, drops the cache, keeps the log', async () => {
        const { cachePath, logPath } = await genOpen({
          cachedSsmSessionId: ssmSessionId,
        });
        ssmMock.on(TerminateSessionCommand).resolves({});

        const result = await delSsmVpcTunnelProcessAfterFailedOpen(
          { cachePath, logPath, ssmSessionId },
          getMockedAwsApiContext({ cacheDir: path.dirname(cachePath) }),
        );

        expect(result.ssmSessionTerminate).toBeNull();
        const calls = ssmMock.commandCalls(TerminateSessionCommand);
        expect(calls).toHaveLength(1);
        expect(calls[0]!.args[0].input).toEqual({ SessionId: ssmSessionId });
        expect(await isPresent({ path: cachePath })).toBe(false);
        expect(await isPresent({ path: logPath })).toBe(true);
      });
    });

    when('[t1] the terminate fails', () => {
      then('it reports the failure and keeps the cache', async () => {
        const { cachePath, logPath } = await genOpen({
          cachedSsmSessionId: ssmSessionId,
        });
        ssmMock.on(TerminateSessionCommand).rejects(
          Object.assign(new Error('not authorized'), {
            name: 'AccessDeniedException',
          }),
        );

        const result = await delSsmVpcTunnelProcessAfterFailedOpen(
          { cachePath, logPath, ssmSessionId },
          getMockedAwsApiContext({ cacheDir: path.dirname(cachePath) }),
        );

        expect(result.ssmSessionTerminate?.ssmSessionId).toBe(ssmSessionId);
        expect(result.ssmSessionTerminate?.failure).toContain(
          'ConstraintError',
        );
        // the cache path is random per run; mask it so the report pins in a snapshot
        expect({
          ssmSessionTerminate: {
            ...result.ssmSessionTerminate,
            cachePath: '<cachePath>',
            failure: result.ssmSessionTerminate?.failure.replaceAll(
              cachePath,
              '<cachePath>',
            ),
          },
        }).toMatchSnapshot();
        expect(await isPresent({ path: cachePath })).toBe(true);
      });
    });

    when('[t2] the cache could not keep the id, so it reads null', () => {
      then('it still terminates the id the open read', async () => {
        const { cachePath, logPath } = await genOpen({
          cachedSsmSessionId: null,
        });
        ssmMock.on(TerminateSessionCommand).resolves({});

        const result = await delSsmVpcTunnelProcessAfterFailedOpen(
          { cachePath, logPath, ssmSessionId },
          getMockedAwsApiContext({ cacheDir: path.dirname(cachePath) }),
        );

        expect(result.ssmSessionTerminate).toBeNull();
        const calls = ssmMock.commandCalls(TerminateSessionCommand);
        expect(calls).toHaveLength(1);
        expect(calls[0]!.args[0].input).toEqual({ SessionId: ssmSessionId });
        expect(await isPresent({ path: cachePath })).toBe(false);
      });
    });

    when('[t3] the cache file is corrupt', () => {
      then(
        'it reports the fix as a close failure, with no aws call',
        async () => {
          const { cachePath, logPath } = await genOpen({
            cachedSsmSessionId: ssmSessionId,
          });
          await fs.writeFile(cachePath, 'not valid json {{{');

          const result = await delSsmVpcTunnelProcessAfterFailedOpen(
            { cachePath, logPath, ssmSessionId },
            getMockedAwsApiContext({ cacheDir: path.dirname(cachePath) }),
          );

          expect(result.ssmSessionTerminate?.failure).toContain(
            'fix: stop the vpc tunnel plugin if it runs, remove the cache file',
          );
          // the cache path is random per run; mask it so the report pins in a snapshot
          expect({
            ssmSessionTerminate: {
              ...result.ssmSessionTerminate,
              cachePath: '<cachePath>',
              failure: result.ssmSessionTerminate?.failure.replaceAll(
                cachePath,
                '<cachePath>',
              ),
            },
          }).toMatchSnapshot();
          expect(ssmMock.commandCalls(TerminateSessionCommand)).toHaveLength(0);
        },
      );
    });

    when('[t4] the close hits a defect, not a close failure', () => {
      then('it throws the defect, never a flat report', async () => {
        // a cache path that is a directory: the read fails with EISDIR, no close error class
        const { cachePath, logPath } = await genOpen({
          cachedSsmSessionId: ssmSessionId,
        });
        await fs.rm(cachePath);
        await fs.mkdir(cachePath);

        const error = await getError(
          delSsmVpcTunnelProcessAfterFailedOpen(
            { cachePath, logPath, ssmSessionId },
            getMockedAwsApiContext({ cacheDir: path.dirname(cachePath) }),
          ),
        );

        expect(error).not.toBeInstanceOf(MalfunctionError);
        expect(error).not.toBeInstanceOf(ConstraintError);
        expect(ssmMock.commandCalls(TerminateSessionCommand)).toHaveLength(0);
      });
    });
  });
});
