import {
  DescribeInstanceInformationCommand,
  SSMClient,
} from '@aws-sdk/client-ssm';
import type { ContextLogTrail } from 'sdk-logs';

import { getAwsClientConfig } from '@/src/access/sdks/getAwsClientConfig';
import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';

/**
 * .what = retrieves the ssm agent status of an EC2 instance
 * .why = raw i/o communicator for the agent registration signal
 * .note = a box ssm has never listed reads 'absent', distinct from a lost link
 */
export const getOneAgentStatus = async (
  input: {
    instanceId: string;
  },
  context: ContextAwsApi & ContextLogTrail,
): Promise<{
  instanceId: string;
  status: 'Online' | 'ConnectionLost' | 'Inactive' | 'absent';
}> => {
  // create ssm client, with a bound request timeout so a stalled socket aborts rather than hangs the wait
  const ssm = new SSMClient(
    getAwsClientConfig({ region: context.aws.credentials.region }),
  );

  // get the agent info of this instance
  const response = await ssm.send(
    new DescribeInstanceInformationCommand({
      Filters: [{ Key: 'InstanceIds', Values: [input.instanceId] }],
    }),
  );

  // read the agent status, absent if ssm does not list the box
  const info = response.InstanceInformationList?.[0];
  return {
    instanceId: input.instanceId,
    status: info?.PingStatus ?? 'absent',
  };
};
