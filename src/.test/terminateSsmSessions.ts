import {
  DescribeSessionsCommand,
  type SSMClient,
  TerminateSessionCommand,
} from '@aws-sdk/client-ssm';

/**
 * .what = terminate active ssm sessions whose target instance matches a predicate
 * .why = a terminated ec2 instance never cleanly disconnects its ssm session, so the
 *   control plane leaves that session `Active` forever. prune by target so parallel runs never
 *   kill each other's live sessions (rule.require.ssm-session-cleanup-both-ends)
 * .note = reads every page of active sessions, so a match past the first page is not missed
 */
export const terminateSsmSessions = async (input: {
  ssm: SSMClient;
  shouldTerminate: (target: string) => boolean;
}): Promise<void> => {
  // read one page, end its matches, then read the next page until none remain
  const terminatePage = async (nextToken: string | undefined): Promise<void> => {
    const response = await input.ssm.send(
      new DescribeSessionsCommand({ State: 'Active', NextToken: nextToken }),
    );
    const doomed = (response.Sessions ?? []).filter(
      (session) => !!session.Target && input.shouldTerminate(session.Target),
    );
    for (const session of doomed) {
      if (!session.SessionId) continue;
      await input.ssm.send(
        new TerminateSessionCommand({ SessionId: session.SessionId }),
      );
    }
    if (response.NextToken) return terminatePage(response.NextToken);
  };
  await terminatePage(undefined);
};
