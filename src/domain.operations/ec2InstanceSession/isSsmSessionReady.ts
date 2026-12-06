import type { getOneSsmSessionReadiness } from './getOneSsmSessionReadiness';

/**
 * .what = tells whether an ssm session can land on the instance
 * .why = names the ready signal once: the agent reads Online and Session Manager reads the box connected
 */
export const isSsmSessionReady = (input: {
  readiness: Pick<
    Awaited<ReturnType<typeof getOneSsmSessionReadiness>>,
    'agentStatus' | 'sessionStatus'
  >;
}): boolean =>
  input.readiness.agentStatus === 'Online' &&
  input.readiness.sessionStatus === 'connected';
