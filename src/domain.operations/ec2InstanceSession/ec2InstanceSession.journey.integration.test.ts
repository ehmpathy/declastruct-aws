import {
  DescribeInstancesCommand,
  EC2Client,
  TerminateInstancesCommand,
} from '@aws-sdk/client-ec2';
import { SSMClient, TerminateSessionCommand } from '@aws-sdk/client-ssm';
import { BadRequestError } from 'helpful-errors';
import { genTestUuid, given, then, useBeforeAll, when } from 'test-fns';

import { getSampleAwsApiContext } from '@/src/.test/getSampleAwsApiContext';
import { terminateSsmSessions } from '@/src/.test/terminateSsmSessions';
import { getAwsClientConfig } from '@/src/access/sdks/getAwsClientConfig';
import { sdkSsmSession } from '@/src/access/sdks/sdkSsmSession';
import { DeclaredAwsEc2Instance } from '@/src/domain.objects/DeclaredAwsEc2Instance';
import { DeclaredAwsEc2InstanceSession } from '@/src/domain.objects/DeclaredAwsEc2InstanceSession';
import { setEc2Instance } from '@/src/domain.operations/ec2Instance/setEc2Instance';
import { execSsmCommand } from '@/src/domain.operations/ssmCommand/execSsmCommand';

import { getEc2InstanceSession } from './getEc2InstanceSession';
import { setEc2InstanceSession } from './setEc2InstanceSession';

/**
 * .what = journey test for EC2 instance session lifecycle
 * .why = validates instance state transitions (active/stopped/hibernated)
 * .note
 *   - requires VPC infrastructure (subnet, security group)
 *   - requires valid launch template with hibernation support
 *   - creates real EC2 instances which incur charges
 *   - state transitions take time (waiters have 300s timeout)
 */
describe('ec2InstanceSession.journey', () => {
  // no retry: the first-session check is a race against a cold box, and a retry would run against the box the first attempt woke, which hides a wrong premise as green
  jest.retryTimes(0);

  // track instance IDs for cleanup
  const instanceIds: string[] = [];

  // cleanup BEFORE: terminate orphans from prior crashed runs
  // .why = if a test run crashes mid-execution, afterAll never runs,
  //        which leaves orphaned instances that consume vCPU quota
  beforeAll(async () => {
    const context = await getSampleAwsApiContext();
    const ec2 = new EC2Client({ region: context.aws.credentials.region });

    // find orphaned test instances by purpose tag
    // note: 'running' and 'stopped' are AWS API state names
    const orphans = await ec2.send(
      new DescribeInstancesCommand({
        Filters: [
          { Name: 'tag:purpose', Values: ['session-test'] },
          { Name: 'instance-state-name', Values: ['running', 'stopped'] },
        ],
      }),
    );

    const orphanIds =
      orphans.Reservations?.flatMap(
        (r) => r.Instances?.map((i) => i.InstanceId).filter(Boolean) ?? [],
      ) ?? [];

    if (orphanIds.length > 0) {
      await ec2.send(
        new TerminateInstancesCommand({ InstanceIds: orphanIds as string[] }),
      );
    }

    // prune orphan SSM sessions whose target is a terminated orphan (both-ends rule)
    const orphanIdSet = new Set(orphanIds as string[]);
    await terminateSsmSessions({
      ssm: new SSMClient(
        getAwsClientConfig({ region: context.aws.credentials.region }),
      ),
      shouldTerminate: (target) => orphanIdSet.has(target),
    });
  });

  // cleanup AFTER: end this run's SSM sessions BEFORE its instances, then terminate the instances
  afterAll(async () => {
    if (instanceIds.length === 0) return;
    const context = await getSampleAwsApiContext();
    const ourInstances = new Set(instanceIds);
    await terminateSsmSessions({
      ssm: new SSMClient(
        getAwsClientConfig({ region: context.aws.credentials.region }),
      ),
      shouldTerminate: (target) => ourInstances.has(target),
    });
    const ec2 = new EC2Client({ region: context.aws.credentials.region });
    await ec2.send(new TerminateInstancesCommand({ InstanceIds: instanceIds }));
  });

  // gate the heavyweight real-infra flow out of CI.
  // .why = each case boots a fresh EC2 instance and drives full stop/start/
  //        hibernate transitions (300s waiters) plus SSM agent registration.
  //        in CI this both exceeds vCPU quota and adds several minutes of flake.
  //        runIf (not .skip) is the blessed gate per rule.forbid.skipped-tests —
  //        when every nested test skips, jest also skips the describe's
  //        beforeAll/afterAll, so no instance is ever launched in CI.
  const givenRealInfra = given.runIf(!process.env.CI);

  // generate unique exid for this test run
  const testExid = `declastruct-test-session-${genTestUuid().slice(0, 8)}`;

  // scene setup — create instance once for all tests
  const scene = useBeforeAll(async () => {
    const context = await getSampleAwsApiContext();

    // create test instance with hibernation-capable template
    const instance = await setEc2Instance(
      {
        findsert: DeclaredAwsEc2Instance.as({
          exid: testExid,
          template: { exid: 'declastruct-acceptance-template' }, // template with hibernation enabled
          network: {
            subnet: { exid: 'declastruct-acceptance-subnet-private-1a' }, // ref to acceptance subnet
            security: { groups: [{ exid: 'declastruct-acceptance-sg' }] }, // ref to acceptance SG
            interface: { publicIpEnabled: false, sourceDestChecked: true },
          },
          tags: { managedBy: 'declastruct', purpose: 'session-test' },
        }),
      },
      context,
    );

    // track for cleanup
    if (!instanceIds.includes(instance.id)) instanceIds.push(instance.id);

    return { context, instance };
  });

  givenRealInfra('[case1] session lifecycle', () => {
    when('[t0] getEc2InstanceSession on new instance', () => {
      then('returns valid session with status', async () => {
        const { context, instance } = scene;
        const session = await getEc2InstanceSession(
          { by: { instance: { id: instance.id } } },
          context,
        );

        expect(session).not.toBeNull();
        expect(session?.status).toBeDefined();
        expect(['active', 'stopped', 'hibernated', 'terminated']).toContain(
          session?.status,
        );
      });
    });

    when('[t1] setEc2InstanceSession to stopped', () => {
      then('instance transitions to stopped', async () => {
        const { context, instance } = scene;

        // transition to stopped
        const session = await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'stopped',
            }),
          },
          context,
        );

        expect(session.status).toBe('stopped');

        // verify via get
        const sessionVerify = await getEc2InstanceSession(
          { by: { instance: { id: instance.id } } },
          context,
        );
        expect(sessionVerify?.status).toBe('stopped');
      });
    });

    when('[t2] setEc2InstanceSession to active from stopped', () => {
      then('instance transitions to active', async () => {
        const { context, instance } = scene;

        // transition to active
        const session = await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'active',
            }),
          },
          context,
        );

        expect(session.status).toBe('active');

        // verify via get
        const sessionVerify = await getEc2InstanceSession(
          { by: { instance: { id: instance.id } } },
          context,
        );
        expect(sessionVerify?.status).toBe('active');
      });

      then('the first ssm session lands with no retry', async () => {
        const { context, instance } = scene;

        // a session started on the first try, with no wait of its own: the wake already waited.
        // note: without the wait, StartSession throws TargetNotConnected here
        const ssmSession = await sdkSsmSession.setSession(
          {
            instanceId: instance.id,
            reason: 'declastruct journey: first session after wake',
          },
          context,
        );

        // cleanup first: end the probe session, on a client with a bounded request timeout, so a failed assert cannot orphan it
        await new SSMClient(
          getAwsClientConfig({ region: context.aws.credentials.region }),
        ).send(
          new TerminateSessionCommand({ SessionId: ssmSession.sessionId }),
        );

        expect(ssmSession.sessionId).toBeTruthy();
      });
    });

    when('[t3] setEc2InstanceSession to same status', () => {
      then('is idempotent (no state change)', async () => {
        const { context, instance } = scene;

        // get current status
        const sessionBefore = await getEc2InstanceSession(
          { by: { instance: { id: instance.id } } },
          context,
        );
        expect(sessionBefore).not.toBeNull();

        // set to the same status — no wake and no waiter for a status change; an active box still reads ssm once
        const startTime = Date.now();
        const session = await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: sessionBefore!.status,
            }),
          },
          context,
        );
        const elapsedMs = Date.now() - startTime;

        expect(session.status).toBe(sessionBefore!.status);
        // the idempotent path must NOT invoke a state-transition waiter — a real waiter
        // (start/stop/hibernate) polls for 30-300s, so the bound must sit SAFELY BELOW that
        // 30s waiter floor to distinguish "no waiter" from "waiter ran". the timed no-op makes
        // a few describe calls (the set and the get each read the instance), plus the two ssm reads
        // in sequence when the status is active (a ready box passes both on the first poll, with no
        // sleep): ~1-3s normal, ~10s worst-case per
        // read (an 8s connect-timeout + one adaptive retry, per getAwsClientConfig). a pathological
        // stall on both reads can pass 15s; that flake reads as slow reads, never as a waiter ran.
        // 15s stays at half the waiter floor, so a fast waiter (25-29s) can no longer sneak past.
        expect(elapsedMs).toBeLessThan(15000);
      });
    });
  });

  givenRealInfra('[case2] hibernation lifecycle', () => {
    when('[t0] setEc2InstanceSession to hibernated', () => {
      then('instance transitions to hibernated', async () => {
        const { context, instance } = scene;

        // ensure instance is active first
        await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'active',
            }),
          },
          context,
        );

        // transition to hibernated
        const session = await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'hibernated',
            }),
          },
          context,
        );

        expect(session.status).toBe('hibernated');

        // verify via get
        const sessionVerify = await getEc2InstanceSession(
          { by: { instance: { id: instance.id } } },
          context,
        );
        expect(sessionVerify?.status).toBe('hibernated');
      });
    });

    when('[t1] setEc2InstanceSession to active from hibernated', () => {
      then('instance resumes from hibernation', async () => {
        const { context, instance } = scene;

        // ensure hibernated
        await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'hibernated',
            }),
          },
          context,
        );

        // resume to active
        const session = await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'active',
            }),
          },
          context,
        );

        expect(session.status).toBe('active');

        // verify via get
        const sessionVerify = await getEc2InstanceSession(
          { by: { instance: { id: instance.id } } },
          context,
        );
        expect(sessionVerify?.status).toBe('active');
      });
    });
  });

  givenRealInfra('[case3] boundary cases', () => {
    when('[t0] getEc2InstanceSession for nonexistent instance by id', () => {
      then('returns null', async () => {
        const { context } = scene;
        const session = await getEc2InstanceSession(
          { by: { instance: { id: 'i-nonexistent12345' } } },
          context,
        );

        expect(session).toBeNull();
      });
    });

    when('[t1] getEc2InstanceSession for nonexistent instance by exid', () => {
      then('returns null', async () => {
        const { context } = scene;
        const session = await getEc2InstanceSession(
          { by: { instance: { exid: 'nonexistent-instance-12345' } } },
          context,
        );

        expect(session).toBeNull();
      });
    });

    when('[t2] setEc2InstanceSession for nonexistent instance', () => {
      then('throws BadRequestError', async () => {
        const { context } = scene;

        await expect(
          setEc2InstanceSession(
            {
              session: DeclaredAwsEc2InstanceSession.as({
                instance: { id: 'i-nonexistent12345' },
                status: 'active',
              }),
            },
            context,
          ),
        ).rejects.toThrow(/cant find instance/);
      });
    });
  });

  givenRealInfra('[case4] instance ref variants', () => {
    when('[t0] getEc2InstanceSession by instance exid', () => {
      then('routes to correct instance', async () => {
        const { context } = scene;
        const session = await getEc2InstanceSession(
          { by: { instance: { exid: testExid } } },
          context,
        );

        expect(session).not.toBeNull();
        expect(session?.status).toBeDefined();
      });
    });

    when('[t1] setEc2InstanceSession by instance exid', () => {
      then('controls correct instance', async () => {
        const { context, instance } = scene;

        // get current status via id
        const sessionById = await getEc2InstanceSession(
          { by: { instance: { id: instance.id } } },
          context,
        );

        // set via exid
        const session = await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { exid: testExid },
              status: sessionById!.status, // same status for idempotency
            }),
          },
          context,
        );

        expect(session.status).toBe(sessionById!.status);
      });
    });
  });

  /**
   * .what = SSM connectivity test after hibernation resume
   * .why = verifies SSM agent restores correctly after hibernate/resume cycle
   * .note
   *   - requires ssm:SendCommand, ssm:GetCommandInvocation permissions
   *   - demo-agent lacks these permissions; run locally with proper credentials
   *   - test is kept simple: echo command verifies SSM reachability
   */
  givenRealInfra('[case5] SSM connectivity after resume', () => {
    when('[t0] resume from hibernated and execute SSM command', () => {
      then('SSM command succeeds', async () => {
        const { context, instance } = scene;

        // ensure instance is active first
        await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'active',
            }),
          },
          context,
        );

        // hibernate instance
        await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'hibernated',
            }),
          },
          context,
        );

        // resume instance
        await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { id: instance.id },
              status: 'active',
            }),
          },
          context,
        );

        // note: no test-side wait. setEc2InstanceSession returns only once the SSM agent is Online
        // and Session Manager reads the box connected, so the first command lands on its first try

        // a session starts on the first try after resume: the arbiter for a stale connected beside a fresh Online
        const resumeSession = await sdkSsmSession.setSession(
          {
            instanceId: instance.id,
            reason: 'declastruct journey: first session after resume',
          },
          context,
        );
        await new SSMClient(
          getAwsClientConfig({ region: context.aws.credentials.region }),
        ).send(
          new TerminateSessionCommand({ SessionId: resumeSession.sessionId }),
        );
        expect(resumeSession.sessionId).toBeTruthy();

        // execute SSM command to verify SSM agent reachability
        // note: requires ssm:SendCommand permission (demo-agent lacks)
        try {
          const result = await execSsmCommand(
            {
              instance: { id: instance.id },
              commands: ['echo "ssm-connectivity-test"'],
              timeoutSeconds: 60,
            },
            context,
          );

          expect(result.status).toBe('Success');
          expect(result.stdout).toContain('ssm-connectivity-test');
          expect(result.exitCode).toBe(0);
        } catch (error) {
          // SSM permissions not available — fail fast with typed error check
          // AWS SDK v3 uses error.name for error type identification
          const awsError = error as Error & { name?: string };
          const isAccessDenied =
            awsError.name === 'AccessDeniedException' ||
            awsError.name === 'AccessDenied';

          if (isAccessDenied)
            BadRequestError.throw('ssm:SendCommand permission required', {
              hint: 'grant ssm:SendCommand to test role or run with elevated credentials',
              errorName: awsError.name,
            });

          throw error;
        }
      });
    });
  });
});
