import { sleep } from '@ehmpathy/uni-time';
import { MalfunctionError } from 'helpful-errors';
import type { ContextLogTrail } from 'sdk-logs';

import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';

import { getOneSsmSessionReadiness } from './getOneSsmSessionReadiness';
import { isSsmSessionReady } from './isSsmSessionReady';

const POLL_SECONDS = 5;

/**
 * .what = names where to look when the wait ends, from the last two statuses
 * .why = each last status points at a different cause; one static hint sends the on-call engineer astray
 */
const asTimeoutHint = (input: {
  readiness: Awaited<ReturnType<typeof getOneSsmSessionReadiness>>;
}): string => {
  const { agentStatus, sessionStatus } = input.readiness;
  if (agentStatus === 'throttled' && sessionStatus === 'throttled')
    return 'ssm throttled both reads, so neither status is known: retry, or check the account api rate';
  if (agentStatus === 'throttled')
    return 'ssm throttled the agent read, so the agent status is unknown: retry, or check the account api rate';
  if (sessionStatus === 'throttled')
    return 'ssm throttled the session read, so the session status is unknown: retry, or check the account api rate';
  if (agentStatus === 'Online')
    return 'the agent is registered, so check the session path: the subnet must route to the ssmmessages endpoint';
  return 'check the instance profile grants AmazonSSMManagedInstanceCore, and the subnet routes to the ssm endpoints';
};

/**
 * .what = waits until a session can land on the instance: the ssm agent reads Online and Session Manager reads it connected
 * .why = ec2 reads a box up at boot start, before its ssm agent registers; a tunnel started on the ec2 signal alone meets TargetNotConnected
 * .note = past the bound, throws a MalfunctionError that names the instance, both last statuses, and the wait
 */
export const awaitSsmSessionReady = async (
  input: {
    instance: { id: string };
    timeoutSeconds: number;
  },
  context: ContextAwsApi & ContextLogTrail,
): Promise<void> => {
  // the bound counts wall-clock time between reads; each read keeps the sdk client's own request bound
  const startedAtMs = Date.now();
  const getWaitedSeconds = () => Math.floor((Date.now() - startedAtMs) / 1000);

  // poll once, then poll again after a wait until ready or past the bound
  const poll = async (): Promise<void> => {
    // read both signals
    const readiness = await getOneSsmSessionReadiness(
      { instance: input.instance },
      context,
    );

    // done when both read ready
    if (isSsmSessionReady({ readiness })) return;

    // fail loud past the bound
    if (getWaitedSeconds() >= input.timeoutSeconds)
      throw new MalfunctionError(
        'ssm session did not become ready within the wait',
        {
          instance: input.instance,
          agentStatusLast: readiness.agentStatus,
          sessionStatusLast: readiness.sessionStatus,
          waitSeconds: input.timeoutSeconds,
          hint: asTimeoutHint({ readiness }),
        },
      );

    // say so, then wait and poll again
    context.log.info('ssm session not yet ready, wait', {
      instanceId: input.instance.id,
      agentStatus: readiness.agentStatus,
      sessionStatus: readiness.sessionStatus,
      waitedSeconds: getWaitedSeconds(),
    });
    await sleep(POLL_SECONDS * 1000);
    return poll();
  };
  return poll();
};
