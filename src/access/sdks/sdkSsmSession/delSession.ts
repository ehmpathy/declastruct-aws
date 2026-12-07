import { SSMClient, TerminateSessionCommand } from '@aws-sdk/client-ssm';
import { ConstraintError, MalfunctionError } from 'helpful-errors';
import type { ContextLogTrail } from 'sdk-logs';

import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';

import { asSsmSessionArns } from './asSsmSessionArns';
import { isSsmSessionAccessDeniedError } from './isSsmSessionAccessDeniedError';
import { isSsmSessionCredentialsError } from './isSsmSessionCredentialsError';
import { isSsmSessionEndedError } from './isSsmSessionEndedError';
import { isSsmSessionIdMalformedError } from './isSsmSessionIdMalformedError';

/**
 * .what = terminates an ssm session on aws
 * .why = raw i/o communicator; a local kill of the plugin leaves the session
 *        open on aws until its idle timeout, so a close must end it here
 * .note = idempotent: a session ssm already ended counts as success.
 *         each failure names its own fix: grant (denied), credentials (absent or
 *         expired), discard the id (malformed), re-run (any other fault)
 * .note = `failNote` is a fact the caller wants on every failure (the vpc tunnel
 *         close says where its cache is kept). the note rides inside the message
 *         since a caller cannot append to a helpful-error message from outside: a
 *         re-wrap repeats the class header and the metadata block
 * .note = covered against real aws by setSsmVpcTunnel.integration.test.ts: a real
 *         session ends, and a repeat terminate answers as already ended. the denied,
 *         credentials, and malformed answers cannot be asked of real aws on demand,
 *         so setSsmVpcTunnel.test.ts covers them with a mocked client
 */
export const delSession = async (
  input: { sessionId: string; failNote: string | null },
  context: ContextAwsApi & ContextLogTrail,
): Promise<void> => {
  const note = input.failNote ? `; ${input.failNote}` : '';

  // create ssm client
  const ssm = new SSMClient({ region: context.aws.credentials.region });

  // terminate the session; a 200 is success
  try {
    await ssm.send(new TerminateSessionCommand({ SessionId: input.sessionId }));
  } catch (error) {
    // a non-error throw is no sdk answer; surface it as is
    if (!(error instanceof Error)) throw error;

    // a session already ended is the desired end; say so, since a wrong account or region reads the same
    if (isSsmSessionEndedError({ error })) {
      context.log.info(
        'ssm reports the session is not active, so the close counts it as ended',
        {
          sessionId: input.sessionId,
          region: context.aws.credentials.region,
        },
      );
      return;
    }

    // the caller lacks the grant; the caller must fix it
    const arns = asSsmSessionArns({
      region: context.aws.credentials.region,
      account: context.aws.credentials.account,
      sessionId: input.sessionId,
    });
    if (isSsmSessionAccessDeniedError({ error }))
      throw new ConstraintError(
        `the caller may not terminate ssm session "${input.sessionId}". fix: grant ssm:TerminateSession on ${arns.template} to the caller's role, then re-run${note}`,
        {
          sessionId: input.sessionId,
          action: 'ssm:TerminateSession',
          resource: arns.concrete,
          cause: error,
        },
      );

    // the caller has no usable credentials; the caller must supply them
    if (isSsmSessionCredentialsError({ error }))
      throw new ConstraintError(
        `the caller has no usable aws credentials to terminate ssm session "${input.sessionId}" (${error.name}). fix: supply aws credentials that carry ssm:TerminateSession, then re-run${note}`,
        { sessionId: input.sessionId, resource: arns.concrete, cause: error },
      );

    // ssm rejected the id itself; a re-run reads the same id
    if (isSsmSessionIdMalformedError({ error }))
      throw new MalfunctionError(
        `ssm rejected the cached session id "${input.sessionId}" as malformed (${error.name}). fix: stop the plugin, then remove the cache file, since a re-run reads the same id${note}`,
        { sessionId: input.sessionId, resource: arns.concrete, cause: error },
      );

    // any other answer is a fault on the aws side
    throw new MalfunctionError(
      `ssm could not terminate session "${input.sessionId}" (${error.name}). fix: re-run${note}`,
      { sessionId: input.sessionId, resource: arns.concrete, cause: error },
    );
  } finally {
    // release the client's sockets; a close can run in a long-lived process
    ssm.destroy();
  }
};
