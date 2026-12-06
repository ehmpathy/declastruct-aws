import {
  DescribeInstanceInformationCommand,
  SSMClient,
} from '@aws-sdk/client-ssm';
import { mockClient } from 'aws-sdk-client-mock';
import { given, then, when } from 'test-fns';

import { getMockedAwsApiContext } from '@/src/.test/getMockedAwsApiContext';

import { getOneAgentStatus } from './getOneAgentStatus';

/**
 * .what = unit clamp for the ssm agent status read
 * .why = the wait reads this return to know whether the agent registered; the shape and each
 *   arm of its status union are the contract, so each arm is snapped for a diff to show
 *   (mocks SSMClient so every arm runs in ci with no real infra)
 */
const ssmMock = mockClient(SSMClient);
const mockContext = getMockedAwsApiContext();

describe('getOneAgentStatus', () => {
  beforeEach(() => {
    ssmMock.reset();
  });

  const instanceId = 'i-0abc123';

  given('an instance whose agent reads Online', () => {
    when('[t1] its agent status is read', () => {
      then('it returns the Online status', async () => {
        ssmMock.on(DescribeInstanceInformationCommand).resolves({
          InstanceInformationList: [
            { InstanceId: instanceId, PingStatus: 'Online' },
          ],
        });
        const result = await getOneAgentStatus({ instanceId }, mockContext);
        expect(result.status).toEqual('Online');
        expect(result).toMatchSnapshot();
      });
    });
  });

  given('an instance whose agent link was lost', () => {
    when('[t1] its agent status is read', () => {
      then('it returns the ConnectionLost status', async () => {
        ssmMock.on(DescribeInstanceInformationCommand).resolves({
          InstanceInformationList: [
            { InstanceId: instanceId, PingStatus: 'ConnectionLost' },
          ],
        });
        const result = await getOneAgentStatus({ instanceId }, mockContext);
        expect(result.status).toEqual('ConnectionLost');
        expect(result).toMatchSnapshot();
      });
    });
  });

  given('an instance whose agent reads Inactive', () => {
    when('[t1] its agent status is read', () => {
      then('it returns the Inactive status', async () => {
        ssmMock.on(DescribeInstanceInformationCommand).resolves({
          InstanceInformationList: [
            { InstanceId: instanceId, PingStatus: 'Inactive' },
          ],
        });
        const result = await getOneAgentStatus({ instanceId }, mockContext);
        expect(result.status).toEqual('Inactive');
        expect(result).toMatchSnapshot();
      });
    });
  });

  given('an instance that ssm has never listed', () => {
    when('[t1] its agent status is read', () => {
      then('it returns the absent status', async () => {
        ssmMock
          .on(DescribeInstanceInformationCommand)
          .resolves({ InstanceInformationList: [] });
        const result = await getOneAgentStatus({ instanceId }, mockContext);
        expect(result.status).toEqual('absent');
        expect(result).toMatchSnapshot();
      });
    });
  });
});
