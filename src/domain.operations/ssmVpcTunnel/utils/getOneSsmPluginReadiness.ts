import type { EventEmitter } from 'events';
import type { ContextLogTrail } from 'sdk-logs';
import type { Readable } from 'stream';

import { asSsmSessionIdFromPluginOutput } from './asSsmSessionIdFromPluginOutput';
import { isSsmPluginReadyOutput } from './isSsmPluginReadyOutput';

/**
 * .what = awaits the session-manager-plugin's ready line, and reports its ssm session id
 * .why = the id line arrives before the ready line; a close must know the id
 *        to terminate the session on aws, even when the open never gets ready
 * .note = never throws for a plugin failure or a failed id write; the caller closes
 *         the session first, then throws its own error, so the open's error leads
 * .note = settles on the plugin's `close` event, not `exit`: `close` fires after the
 *         stdio streams end, so an id line the plugin printed just before it quit is
 *         read before the outcome settles
 */
export const getOneSsmPluginReadiness = (
  input: {
    plugin: EventEmitter & { stdout: Readable | null; stderr: Readable | null };
    timeoutMs: number;
    onSsmSessionId: (input: { ssmSessionId: string }) => Promise<void>;
  },
  context: ContextLogTrail,
): Promise<
  | { status: 'READY'; ssmSessionId: string | null }
  | { status: 'FAILED'; ssmSessionId: string | null; reason: string }
> =>
  new Promise((fulfill) => {
    // .note = deliberate mutation: stdout arrives in chunks, so the buffer, the found
    //         id, the handle of the id's write (swapped when the id line arrives), and
    //         the settle flag accrue across events
    let output = '';
    let ssmSessionId: string | null = null;
    let ssmSessionIdPersisted: Promise<void> = (async () => {})();
    let settled = false;

    // settle once, after the ssm session id has reached the cache
    const settle = (
      outcome: { status: 'READY' } | { status: 'FAILED'; reason: string },
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ssmSessionIdPersisted.then(
        () => fulfill({ ...outcome, ssmSessionId }),
        (error: unknown) => {
          // a failed id write is a failed open, whatever was thrown: the caller still ends the session by the id
          const message =
            error instanceof Error ? error.message : String(error);
          fulfill({
            status: 'FAILED',
            ssmSessionId,
            reason: `tunnel could not persist its ssm session id: ${message}`,
          });
        },
      );
    };

    // fail if the plugin never gets ready
    const timer = setTimeout(
      () => settle({ status: 'FAILED', reason: 'tunnel startup timeout' }),
      input.timeoutMs,
    );

    // watch stdout for the session id line, then the ready line
    input.plugin.stdout?.on('data', (data: Buffer) => {
      output += data.toString();
      if (!ssmSessionId) {
        ssmSessionId = asSsmSessionIdFromPluginOutput({ output });
        if (ssmSessionId) {
          ssmSessionIdPersisted = input.onSsmSessionId({ ssmSessionId });

          // a write fault is read when the outcome settles; mark it handled so a fault before then is no unhandled rejection
          ssmSessionIdPersisted.catch(() => undefined);
        }
      }
      if (isSsmPluginReadyOutput({ output })) settle({ status: 'READY' });
    });

    // trace stderr
    input.plugin.stderr?.on('data', (data: Buffer) => {
      context.log?.debug?.('tunnel stderr', { data: data.toString() });
    });

    // fail if the plugin could not spawn
    input.plugin.on('error', (error: Error) =>
      settle({ status: 'FAILED', reason: `tunnel error: ${error.message}` }),
    );

    // fail if the plugin ends before it gets ready, once its stdio has drained
    input.plugin.on('close', (code: number | null) =>
      settle({ status: 'FAILED', reason: `tunnel exited with code ${code}` }),
    );
  });
