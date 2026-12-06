import { ConstraintError } from 'helpful-errors';
import type { ContextLogTrail } from 'sdk-logs';

import { sdkSsmSession } from '@/src/access/sdks/sdkSsmSession';
import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';

/**
 * .what = reads the two ssm signals a session needs: the agent status and the session status
 * .why = one poll of the wait; a down signal reads as a status, never as an error
 * .note
 *   - an AccessDeniedException is a grant gap the caller must fix: it rethrows at once as a ConstraintError that names the action
 *   - a ThrottlingException past the sdk's own retries reads 'throttled': the wait polls again
 *   - every other sdk error surfaces untouched
 */
export const getOneSsmSessionReadiness = async (
  input: { instance: { id: string } },
  context: ContextAwsApi & ContextLogTrail,
): Promise<{
  agentStatus:
    | 'Online'
    | 'ConnectionLost'
    | 'Inactive'
    | 'absent'
    | 'throttled';
  sessionStatus: 'connected' | 'notconnected' | 'throttled';
}> => {
  // read the agent status
  const { status: agentStatus } = await sdkSsmSession
    .getOneAgentStatus({ instanceId: input.instance.id }, context)
    .catch(
      asReadinessFallback({
        instance: input.instance,
        action: 'ssm:DescribeInstanceInformation',
      }),
    );

  // read the session status
  const { status: sessionStatus } = await sdkSsmSession
    .getOneSessionHealth({ instanceId: input.instance.id }, context)
    .catch(
      asReadinessFallback({
        instance: input.instance,
        action: 'ssm:GetConnectionStatus',
      }),
    );

  return { agentStatus, sessionStatus };
};

/**
 * .what = casts a failed read into its outcome: a grant gap throws, a throttle reads as 'throttled', all else rethrows
 * .why = one allowlist for both reads, so the two error classes are told apart in one place and no other error is hidden
 */
const asReadinessFallback =
  (input: { instance: { id: string }; action: string }) =>
  (error: unknown): { status: 'throttled' } => {
    if (!(error instanceof Error)) throw error;

    // a grant gap is the caller's to fix
    if (error.name === 'AccessDeniedException' || error.name === 'AccessDenied')
      throw new ConstraintError(
        `caller lacks ${input.action}, needed to wait for the instance's ssm session`,
        {
          instance: input.instance,
          action: input.action,
          hint: `grant ${input.action} to the caller's role; see the declastruct-aws readme, ## iam`,
          cause: error,
        },
      );

    // a throttle clears with time
    if (error.name === 'ThrottlingException') return { status: 'throttled' };

    throw error;
  };
