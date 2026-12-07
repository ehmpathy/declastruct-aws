import { EventEmitter } from 'events';
import { genLogMethods, LogLevel } from 'sdk-logs';
import { PassThrough } from 'stream';
import { given, then, when } from 'test-fns';

import { getOneSsmPluginReadiness } from './getOneSsmPluginReadiness';

const context = { log: genLogMethods({ level: { minimum: LogLevel.ERROR } }) };

/**
 * .what = a stand-in for the spawned plugin: an emitter with stdout and stderr streams
 */
const genFakePlugin = () =>
  Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
  });

describe('getOneSsmPluginReadiness', () => {
  given(
    '[case1] the plugin prints its id line, split across chunks, then its ready line',
    () => {
      when('[t0] the readiness is awaited', () => {
        then(
          'it reports READY with the id, and persists the id first',
          async () => {
            const plugin = genFakePlugin();
            const persisted: string[] = [];
            const readiness = getOneSsmPluginReadiness(
              {
                plugin,
                timeoutMs: 5_000,
                onSsmSessionId: async ({ ssmSessionId }) => {
                  persisted.push(ssmSessionId);
                },
              },
              context,
            );
            plugin.stdout.write(
              '\nStarting session with SessionId: human-0f4e',
            );
            plugin.stdout.write(
              '7a9c2b1d83e56\nPort 19878 opened for sessionId human-0f4e7a9c2b1d83e56.\n',
            );
            plugin.stdout.write('Waiting for connections...\n');
            expect(await readiness).toEqual({
              status: 'READY',
              ssmSessionId: 'human-0f4e7a9c2b1d83e56',
            });
            expect(persisted).toEqual(['human-0f4e7a9c2b1d83e56']);
          },
        );
      });
    },
  );

  given(
    '[case2] the plugin prints its id line, then exits before ready',
    () => {
      when('[t0] the readiness is awaited', () => {
        then(
          'it reports FAILED with the id, so the caller can end the session',
          async () => {
            const plugin = genFakePlugin();
            const readiness = getOneSsmPluginReadiness(
              { plugin, timeoutMs: 5_000, onSsmSessionId: async () => {} },
              context,
            );
            plugin.stdout.write(
              '\nStarting session with SessionId: human-0a1b2c3d4e5f67890\n',
            );
            // node emits `close` only after the stdio streams end; mirror that order
            plugin.stdout.end();
            await new Promise((fulfill) => plugin.stdout.once('end', fulfill));
            plugin.emit('close', 255);
            expect(await readiness).toEqual({
              status: 'FAILED',
              ssmSessionId: 'human-0a1b2c3d4e5f67890',
              reason: 'tunnel exited with code 255',
            });
          },
        );
      });
    },
  );

  given('[case3] the plugin exits before any id line', () => {
    when('[t0] the readiness is awaited', () => {
      then('it reports FAILED with no id', async () => {
        const plugin = genFakePlugin();
        const readiness = getOneSsmPluginReadiness(
          { plugin, timeoutMs: 5_000, onSsmSessionId: async () => {} },
          context,
        );
        plugin.emit('close', 254);
        expect(await readiness).toEqual({
          status: 'FAILED',
          ssmSessionId: null,
          reason: 'tunnel exited with code 254',
        });
      });
    });
  });

  given('[case5] the write of the session id fails', () => {
    when('[t0] the plugin then gets ready', () => {
      then(
        'it reports FAILED with the id, so the caller still ends the session',
        async () => {
          const plugin = genFakePlugin();
          const readiness = getOneSsmPluginReadiness(
            {
              plugin,
              timeoutMs: 5_000,
              onSsmSessionId: async () => {
                throw new Error('disk full');
              },
            },
            context,
          );
          plugin.stdout.write(
            '\nStarting session with SessionId: human-0f4e7a9c2b1d83e56\n',
          );
          await new Promise((fulfill) => setImmediate(fulfill));
          plugin.stdout.write('Waiting for connections...\n');
          expect(await readiness).toEqual({
            status: 'FAILED',
            ssmSessionId: 'human-0f4e7a9c2b1d83e56',
            reason: 'tunnel could not persist its ssm session id: disk full',
          });
        },
      );
    });
  });

  given('[case6] the plugin could not spawn', () => {
    when('[t0] the plugin emits an error', () => {
      then('it reports FAILED with no id and the error message', async () => {
        const plugin = genFakePlugin();
        const readiness = getOneSsmPluginReadiness(
          { plugin, timeoutMs: 5_000, onSsmSessionId: async () => {} },
          context,
        );
        plugin.emit('error', new Error('spawn aws ENOENT'));
        expect(await readiness).toEqual({
          status: 'FAILED',
          ssmSessionId: null,
          reason: 'tunnel error: spawn aws ENOENT',
        });
      });
    });
  });

  given(
    '[case7] the write of the session id throws a value that is no error',
    () => {
      when('[t0] the plugin then gets ready', () => {
        then('it reports FAILED with the id, never a rejection', async () => {
          const plugin = genFakePlugin();
          const readiness = getOneSsmPluginReadiness(
            {
              plugin,
              timeoutMs: 5_000,
              onSsmSessionId: async () => {
                throw 'disk full'; // a throw of a string, not an Error
              },
            },
            context,
          );
          plugin.stdout.write(
            '\nStarting session with SessionId: human-0f4e7a9c2b1d83e56\n',
          );
          await new Promise((fulfill) => setImmediate(fulfill));
          plugin.stdout.write('Waiting for connections...\n');
          expect(await readiness).toEqual({
            status: 'FAILED',
            ssmSessionId: 'human-0f4e7a9c2b1d83e56',
            reason: 'tunnel could not persist its ssm session id: disk full',
          });
        });
      });
    },
  );

  given('[case8] the plugin exits with code 0 before it gets ready', () => {
    when('[t0] the plugin closes', () => {
      then('it reports FAILED at once, never after the timeout', async () => {
        const plugin = genFakePlugin();
        const readiness = getOneSsmPluginReadiness(
          { plugin, timeoutMs: 60_000, onSsmSessionId: async () => {} },
          context,
        );
        plugin.stdout.end();
        await new Promise((fulfill) => plugin.stdout.once('end', fulfill));
        plugin.emit('close', 0);
        expect(await readiness).toEqual({
          status: 'FAILED',
          ssmSessionId: null,
          reason: 'tunnel exited with code 0',
        });
      });
    });
  });

  given('[case4] the plugin prints its id line and never gets ready', () => {
    when('[t0] the timeout elapses', () => {
      then('it reports FAILED with the id and the timeout reason', async () => {
        const plugin = genFakePlugin();
        const readiness = getOneSsmPluginReadiness(
          { plugin, timeoutMs: 50, onSsmSessionId: async () => {} },
          context,
        );
        plugin.stdout.write(
          '\nStarting session with SessionId: human-0123456789abcdef0\n',
        );
        expect(await readiness).toEqual({
          status: 'FAILED',
          ssmSessionId: 'human-0123456789abcdef0',
          reason: 'tunnel startup timeout',
        });
      });
    });
  });
});
