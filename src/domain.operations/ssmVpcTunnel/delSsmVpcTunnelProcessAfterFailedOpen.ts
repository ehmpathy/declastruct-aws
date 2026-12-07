import { ConstraintError, MalfunctionError } from 'helpful-errors';
import type { ContextLogTrail } from 'sdk-logs';

import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';

import { delSsmVpcTunnelProcess } from './delSsmVpcTunnelProcess';
import { asErrorHeadline } from './utils/asErrorHeadline';

/**
 * .what = closes the process of an open that failed, and reports a close failure instead of a throw
 * .why = an open that fails after the plugin printed its ssm session id leaves that
 *        session live on aws; the close ends it, while the open's own error still leads
 * .note = keeps the log, since the open's error cites it; a close failure keeps
 *         the cache, so a later close converges on the same session
 * .note = `ssmSessionId` is the id the open read from the plugin. the close ends that
 *         id even when the cache could not keep it, and the report names it
 * .note = reports only the errors the close raises on purpose (a denied grant, a
 *         fault); any other error is a defect in the close, so it surfaces as it is
 */
export const delSsmVpcTunnelProcessAfterFailedOpen = async (
  input: { cachePath: string; logPath: string; ssmSessionId: string | null },
  context: ContextAwsApi & ContextLogTrail,
): Promise<{
  ssmSessionTerminate: {
    ssmSessionId: string | null;
    cachePath: string;
    failure: string;
  } | null;
}> => {
  try {
    await delSsmVpcTunnelProcess(
      {
        cachePath: input.cachePath,
        logPath: input.logPath,
        logFile: 'KEEP',
        ssmSessionId: input.ssmSessionId,
      },
      context,
    );
    return { ssmSessionTerminate: null };
  } catch (error) {
    // the open throws next, with this failure in its metadata; surface any error the close did not raise on purpose
    if (
      !(error instanceof ConstraintError || error instanceof MalfunctionError)
    )
      throw error;
    return {
      ssmSessionTerminate: {
        ssmSessionId: input.ssmSessionId,
        cachePath: input.cachePath,
        // the headline opens with its qualified class header already; the metadata block repeats facts this report names
        failure: asErrorHeadline({ error }),
      },
    };
  }
};
