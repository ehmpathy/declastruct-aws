import {
  DescribeInstancesCommand,
  EC2Client,
  StartInstancesCommand,
} from '@aws-sdk/client-ec2';
import {
  DescribeInstanceInformationCommand,
  GetConnectionStatusCommand,
  SSMClient,
} from '@aws-sdk/client-ssm';
import { mockClient } from 'aws-sdk-client-mock';
import { ConstraintError, MalfunctionError } from 'helpful-errors';
import { getError, given, then, when } from 'test-fns';

import { getMockedAwsApiContext } from '@/src/.test/getMockedAwsApiContext';
import { DeclaredAwsEc2InstanceSession } from '@/src/domain.objects/DeclaredAwsEc2InstanceSession';
import { getEc2Instance } from '@/src/domain.operations/ec2Instance/getEc2Instance';

import { getEc2InstanceSession } from './getEc2InstanceSession';
import { setEc2InstanceSession } from './setEc2InstanceSession';

jest.mock('@/src/domain.operations/ec2Instance/getEc2Instance');
jest.mock('./getEc2InstanceSession');

/**
 * .what = ci clamp for the ssm wait that setEc2InstanceSession owes an active session
 * .why = the race is time-dependent, so the real-infra journey proves the outcome only locally;
 *        this mocked clamp is the durable ci guard. without the wait, a wake returns on the ec2
 *        signal alone: ssm is never read and the first tunnel meets TargetNotConnected.
 *        mocks the ec2 + ssm clients and the two instance lookups, so no real infra is touched.
 */
const ec2Mock = mockClient(EC2Client);
const ssmMock = mockClient(SSMClient);
const mockContext = getMockedAwsApiContext();

const instanceId = 'i-0abc123';

const asAgentInfo = (status: 'Online' | 'ConnectionLost' | 'Inactive') => ({
  InstanceInformationList: [{ InstanceId: instanceId, PingStatus: status }],
});

// the lookups: the box exists, and its ec2 session reads as given
const setSessionCurrent = (status: 'active' | 'stopped' | 'hibernated') => {
  (getEc2Instance as jest.Mock).mockResolvedValue({
    id: instanceId,
    exid: 'bastion',
  });
  (getEc2InstanceSession as jest.Mock).mockResolvedValue(
    DeclaredAwsEc2InstanceSession.as({
      instance: { exid: 'bastion' },
      status,
    }),
  );
};

const sessionDesired = (status: 'active' | 'stopped') =>
  DeclaredAwsEc2InstanceSession.as({ instance: { exid: 'bastion' }, status });

// advance the fake clock, then settle the operation's outcome
const settleAfter = async <T>(input: { run: Promise<T>; seconds: number }) => {
  await jest.advanceTimersByTimeAsync(input.seconds * 1000);
  return input.run;
};

describe('setEc2InstanceSession', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    ec2Mock.reset();
    ssmMock.reset();
    ec2Mock.on(StartInstancesCommand).resolves({});
    ec2Mock.on(DescribeInstancesCommand).resolves({
      Reservations: [
        { Instances: [{ InstanceId: instanceId, State: { Name: 'running' } }] },
      ],
    });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  given('a stopped box whose ssm agent registers 10s after the wake', () => {
    beforeEach(() => {
      setSessionCurrent('stopped');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolvesOnce(asAgentInfo('ConnectionLost'))
        .resolvesOnce(asAgentInfo('ConnectionLost'))
        .resolves(asAgentInfo('Online'));
      ssmMock.on(GetConnectionStatusCommand).resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then(
        'it starts the box and returns only once ssm reads ready',
        async () => {
          const logSpy = jest.spyOn(mockContext.log, 'info');
          const run = setEc2InstanceSession(
            { session: sessionDesired('active') },
            mockContext,
          );

          // before the agent registers, it has not returned
          await jest.advanceTimersByTimeAsync(9_000);
          expect(
            ssmMock.commandCalls(DescribeInstanceInformationCommand).length,
          ).toBeLessThan(3);

          // after the agent registers, it returns
          const result = await settleAfter({ run, seconds: 2 });
          expect(result.status).toEqual('active');
          expect(ec2Mock.commandCalls(StartInstancesCommand).length).toEqual(1);
          expect(
            ssmMock.commandCalls(DescribeInstanceInformationCommand).length,
          ).toEqual(3);

          // each poll that is not ready logs its statuses and the seconds waited
          expect(
            logSpy.mock.calls.filter(
              (call: unknown[]) =>
                call[0] === 'ssm session not yet ready, wait',
            ),
          ).toEqual([
            [
              'ssm session not yet ready, wait',
              {
                instanceId,
                agentStatus: 'ConnectionLost',
                sessionStatus: 'connected',
                waitedSeconds: 0,
              },
            ],
            [
              'ssm session not yet ready, wait',
              {
                instanceId,
                agentStatus: 'ConnectionLost',
                sessionStatus: 'connected',
                waitedSeconds: 5,
              },
            ],
          ]);
          logSpy.mockRestore();
        },
      );
    });
  });

  given('a mid-boot box, which ec2 reads as active', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolvesOnce(asAgentInfo('ConnectionLost'))
        .resolves(asAgentInfo('Online'));
      ssmMock.on(GetConnectionStatusCommand).resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then('it skips the start but still waits for ssm', async () => {
        const run = setEc2InstanceSession(
          { session: sessionDesired('active') },
          mockContext,
        );
        const result = await settleAfter({ run, seconds: 6 });
        expect(result.status).toEqual('active');
        expect(ec2Mock.commandCalls(StartInstancesCommand).length).toEqual(0);
        expect(
          ssmMock.commandCalls(DescribeInstanceInformationCommand).length,
        ).toEqual(2);
      });
    });
  });

  given('a warm box whose agent is Online and session is connected', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolves(asAgentInfo('Online'));
      ssmMock.on(GetConnectionStatusCommand).resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then('it costs one poll and no sleep', async () => {
        const result = await setEc2InstanceSession(
          { session: sessionDesired('active') },
          mockContext,
        );
        expect(result.status).toEqual('active');
        expect(ec2Mock.commandCalls(StartInstancesCommand).length).toEqual(0);
        expect(
          ssmMock.commandCalls(DescribeInstanceInformationCommand).length,
        ).toEqual(1);
      });
    });
  });

  given('an agent that reads Online but a session not yet connected', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolves(asAgentInfo('Online'));
      ssmMock
        .on(GetConnectionStatusCommand)
        .resolvesOnce({ Status: 'notconnected' })
        .resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then('it keeps the wait until the session reads connected', async () => {
        const run = setEc2InstanceSession(
          { session: sessionDesired('active') },
          mockContext,
        );
        await settleAfter({ run, seconds: 6 });
        expect(ssmMock.commandCalls(GetConnectionStatusCommand).length).toEqual(
          2,
        );
      });
    });
  });

  given('an agent that never reaches Online', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolves(asAgentInfo('ConnectionLost'));
      ssmMock
        .on(GetConnectionStatusCommand)
        .resolves({ Status: 'notconnected' });
    });

    when('[t1] set active', () => {
      then(
        'past the bound it throws a MalfunctionError that names the box',
        async () => {
          const outcome = getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          const error = await settleAfter({ run: outcome, seconds: 301 });
          expect(error).toBeInstanceOf(MalfunctionError);
          const message = error.message;
          expect(message).toContain('ssm session did not become ready');
          expect(message).toContain(instanceId);
          expect(message).toContain('ConnectionLost');
          expect(message).toContain('300');
          expect(message).toMatchSnapshot();
        },
      );
    });
  });

  given('a hibernated box whose agent reads Inactive, then Online', () => {
    beforeEach(() => {
      setSessionCurrent('hibernated');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolvesOnce(asAgentInfo('Inactive'))
        .resolves(asAgentInfo('Online'));
      ssmMock.on(GetConnectionStatusCommand).resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then('it starts the box and waits past the Inactive read', async () => {
        const run = setEc2InstanceSession(
          { session: sessionDesired('active') },
          mockContext,
        );
        const result = await settleAfter({ run, seconds: 6 });
        expect(result.status).toEqual('active');
        expect(ec2Mock.commandCalls(StartInstancesCommand).length).toEqual(1);
        expect(
          ssmMock.commandCalls(DescribeInstanceInformationCommand).length,
        ).toEqual(2);
      });
    });
  });

  given('an agent that reads Online while its session never connects', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolves(asAgentInfo('Online'));
      ssmMock
        .on(GetConnectionStatusCommand)
        .resolves({ Status: 'notconnected' });
    });

    when('[t1] set active', () => {
      then('past the bound it points at the session path', async () => {
        const outcome = getError(
          setEc2InstanceSession(
            { session: sessionDesired('active') },
            mockContext,
          ),
        );
        const error = await settleAfter({ run: outcome, seconds: 301 });
        expect(error).toBeInstanceOf(MalfunctionError);
        expect(error.message).toContain('ssmmessages');
        expect(error.message).toMatchSnapshot();
      });
    });
  });

  given('a box with no agent registered', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolves({ InstanceInformationList: [] });
      ssmMock
        .on(GetConnectionStatusCommand)
        .resolves({ Status: 'notconnected' });
    });

    when('[t1] set active', () => {
      then('past the bound it points at the instance profile', async () => {
        const outcome = getError(
          setEc2InstanceSession(
            { session: sessionDesired('active') },
            mockContext,
          ),
        );
        const error = await settleAfter({ run: outcome, seconds: 301 });
        expect(error).toBeInstanceOf(MalfunctionError);
        expect(error.message).toContain('AmazonSSMManagedInstanceCore');
        expect(error.message).toMatchSnapshot();
      });
    });
  });

  given('a caller that lacks ssm:DescribeInstanceInformation', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock.on(DescribeInstanceInformationCommand).rejects(
        Object.assign(new Error('not authorized'), {
          name: 'AccessDeniedException',
        }),
      );
    });

    when('[t1] set active', () => {
      then(
        'it fails at once as a ConstraintError that names the action',
        async () => {
          const error = await getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          expect(error).toBeInstanceOf(ConstraintError);
          expect(error.message).toContain('ssm:DescribeInstanceInformation');
          expect(
            ssmMock.commandCalls(DescribeInstanceInformationCommand).length,
          ).toEqual(1);
          expect(error.message).toMatchSnapshot();
        },
      );
    });
  });

  given('a caller that lacks ssm:GetConnectionStatus only', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolves(asAgentInfo('Online'));
      ssmMock.on(GetConnectionStatusCommand).rejects(
        Object.assign(new Error('not authorized'), {
          name: 'AccessDeniedException',
        }),
      );
    });

    when('[t1] set active', () => {
      then(
        'it fails at once as a ConstraintError that names that action',
        async () => {
          const error = await getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          expect(error).toBeInstanceOf(ConstraintError);
          expect(error.message).toContain('ssm:GetConnectionStatus');
          expect(error.message).toMatchSnapshot();
          expect(error.message).not.toContain(
            'ssm:DescribeInstanceInformation',
          );
          expect(
            ssmMock.commandCalls(GetConnectionStatusCommand).length,
          ).toEqual(1);
        },
      );
    });
  });

  given('an agent read that throttles past the sdk retries once', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .rejectsOnce(
          Object.assign(new Error('rate exceeded'), {
            name: 'ThrottlingException',
          }),
        )
        .resolves(asAgentInfo('Online'));
      ssmMock.on(GetConnectionStatusCommand).resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then('it polls again within the bound', async () => {
        const run = setEc2InstanceSession(
          { session: sessionDesired('active') },
          mockContext,
        );
        const result = await settleAfter({ run, seconds: 6 });
        expect(result.status).toEqual('active');
      });
    });
  });

  given('a session read that throttles past the sdk retries once', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolves(asAgentInfo('Online'));
      ssmMock
        .on(GetConnectionStatusCommand)
        .rejectsOnce(
          Object.assign(new Error('rate exceeded'), {
            name: 'ThrottlingException',
          }),
        )
        .resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then('it polls again within the bound', async () => {
        const run = setEc2InstanceSession(
          { session: sessionDesired('active') },
          mockContext,
        );
        const result = await settleAfter({ run, seconds: 6 });
        expect(result.status).toEqual('active');
        expect(ssmMock.commandCalls(GetConnectionStatusCommand).length).toEqual(
          2,
        );
      });
    });
  });

  given('a read that throttles on every poll', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock.on(DescribeInstanceInformationCommand).rejects(
        Object.assign(new Error('rate exceeded'), {
          name: 'ThrottlingException',
        }),
      );
      ssmMock.on(GetConnectionStatusCommand).resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then(
        'the bound still ends the wait with a MalfunctionError that reads throttled',
        async () => {
          const outcome = getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          const error = await settleAfter({ run: outcome, seconds: 301 });
          expect(error).toBeInstanceOf(MalfunctionError);
          expect(error.message).toContain('throttled');
          expect(error.message).toMatchSnapshot();
        },
      );
    });
  });

  given('a session read that throttles on every poll', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock.on(DescribeInstanceInformationCommand).resolves({
        InstanceInformationList: [
          { InstanceId: 'i-0abc123', PingStatus: 'Online' },
        ],
      });
      ssmMock.on(GetConnectionStatusCommand).rejects(
        Object.assign(new Error('rate exceeded'), {
          name: 'ThrottlingException',
        }),
      );
    });

    when('[t1] set active', () => {
      then(
        'the bound ends the wait with a hint that names the session read',
        async () => {
          const outcome = getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          const error = await settleAfter({ run: outcome, seconds: 301 });
          expect(error).toBeInstanceOf(MalfunctionError);
          expect(error.message).toContain('throttled the session read');
          expect(error.message).toMatchSnapshot();
        },
      );
    });
  });

  given('both reads throttle on every poll', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      const throttled = Object.assign(new Error('rate exceeded'), {
        name: 'ThrottlingException',
      });
      ssmMock.on(DescribeInstanceInformationCommand).rejects(throttled);
      ssmMock.on(GetConnectionStatusCommand).rejects(throttled);
    });

    when('[t1] set active', () => {
      then(
        'the bound ends the wait with a hint that names both reads',
        async () => {
          const outcome = getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          const error = await settleAfter({ run: outcome, seconds: 301 });
          expect(error).toBeInstanceOf(MalfunctionError);
          expect(error.message).toContain('throttled both reads');
          expect(error.message).toMatchSnapshot();
        },
      );
    });
  });

  given('an agent that reads Inactive for the whole bound', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock.on(DescribeInstanceInformationCommand).resolves({
        InstanceInformationList: [
          { InstanceId: 'i-0abc123', PingStatus: 'Inactive' },
        ],
      });
      ssmMock.on(GetConnectionStatusCommand).resolves({
        Status: 'notconnected',
      });
    });

    when('[t1] set active', () => {
      then(
        'the bound ends the wait with a MalfunctionError that names Inactive',
        async () => {
          const outcome = getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          const error = await settleAfter({ run: outcome, seconds: 301 });
          expect(error).toBeInstanceOf(MalfunctionError);
          expect(error.message).toContain('Inactive');
          expect(error.message).toMatchSnapshot();
        },
      );
    });
  });

  given('a box that ssm has never listed', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .resolvesOnce({ InstanceInformationList: [] })
        .resolves(asAgentInfo('Online'));
      ssmMock.on(GetConnectionStatusCommand).resolves({ Status: 'connected' });
    });

    when('[t1] set active', () => {
      then(
        'the agent reads absent, apart from a lost link, and the wait goes on',
        async () => {
          const logSpy = jest.spyOn(mockContext.log, 'info');
          const run = setEc2InstanceSession(
            { session: sessionDesired('active') },
            mockContext,
          );
          const result = await settleAfter({ run, seconds: 6 });
          expect(result.status).toEqual('active');
          expect(logSpy).toHaveBeenCalledWith(
            'ssm session not yet ready, wait',
            expect.objectContaining({
              agentStatus: 'absent',
              waitedSeconds: 0,
            }),
          );
          logSpy.mockRestore();
        },
      );
    });
  });

  given('an ssm endpoint that is down past the sdk retries', () => {
    beforeEach(() => {
      setSessionCurrent('active');
      ssmMock
        .on(DescribeInstanceInformationCommand)
        .rejects(
          new Error('getaddrinfo ENOTFOUND ssm.us-east-1.amazonaws.com'),
        );
    });

    when('[t1] set active', () => {
      then(
        'the sdk error surfaces once, with no poll and no wait',
        async () => {
          const error = await getError(
            setEc2InstanceSession(
              { session: sessionDesired('active') },
              mockContext,
            ),
          );
          expect(error.message).toContain('ENOTFOUND');
          expect(error).not.toBeInstanceOf(MalfunctionError);
          expect(error).not.toBeInstanceOf(ConstraintError);
          expect(
            ssmMock.commandCalls(DescribeInstanceInformationCommand).length,
          ).toEqual(1);
        },
      );
    });
  });

  given('a box already stopped and a desired status of stopped', () => {
    beforeEach(() => {
      setSessionCurrent('stopped');
    });

    when('[t1] set stopped', () => {
      then('it is a no-op that reads no ssm signal', async () => {
        const result = await setEc2InstanceSession(
          { session: sessionDesired('stopped') },
          mockContext,
        );
        expect(result.status).toEqual('stopped');
        expect(ssmMock.calls().length).toEqual(0);
      });
    });
  });
});
