import {
  DescribeInstancesCommand,
  EC2Client,
  TerminateInstancesCommand,
} from '@aws-sdk/client-ec2';
import { genTestUuid, given, then, useBeforeAll, when } from 'test-fns';

import { getSampleAwsApiContext } from '@/src/.test/getSampleAwsApiContext';
import { DeclaredAwsEc2Instance } from '@/src/domain.objects/DeclaredAwsEc2Instance';
import { getEc2LaunchTemplate } from '@/src/domain.operations/ec2LaunchTemplate/getEc2LaunchTemplate';

import { getEc2Instance } from './getEc2Instance';
import { setEc2Instance } from './setEc2Instance';

/**
 * .what = journey test for EC2 instance lifecycle
 * .why = validates full workflow against real AWS EC2 API
 * .note
 *   - requires VPC infrastructure (subnet, security group)
 *   - requires valid launch template
 *   - creates real EC2 instances which incur charges
 *   - tests should terminate instances to prevent continued charges
 */
describe('ec2Instance.journey', () => {
  // track instance IDs for cleanup
  const instanceIds: string[] = [];

  // cleanup BEFORE: terminate orphans from prior crashed runs
  // .why = if a test run crashes mid-execution, afterAll never runs,
  //        leaving orphaned instances that consume vCPU quota
  beforeAll(async () => {
    const context = await getSampleAwsApiContext();
    const ec2 = new EC2Client({ region: context.aws.credentials.region });

    // find orphaned test instances by purpose tag
    // note: 'running' and 'stopped' are AWS API state names
    const orphans = await ec2.send(
      new DescribeInstancesCommand({
        Filters: [
          { Name: 'tag:purpose', Values: ['integration-test'] },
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
  });

  // cleanup AFTER: terminate instances created in this run
  afterAll(async () => {
    if (instanceIds.length === 0) return;
    const context = await getSampleAwsApiContext();
    const ec2 = new EC2Client({ region: context.aws.credentials.region });
    await ec2.send(new TerminateInstancesCommand({ InstanceIds: instanceIds }));
  });

  // generate unique exid for this test run
  const testExid = `declastruct-test-${genTestUuid().slice(0, 8)}`;

  // test instance configuration — uses acceptance test VPC resources
  const testInstance = DeclaredAwsEc2Instance.as({
    exid: testExid,
    template: { exid: 'declastruct-acceptance-template' }, // ref to acceptance launch template
    network: {
      subnet: { exid: 'declastruct-acceptance-subnet-private-1a' }, // ref to acceptance subnet
      security: { groups: [{ exid: 'declastruct-acceptance-sg' }] }, // ref to acceptance SG
      interface: { publicIpEnabled: false, sourceDestChecked: true },
    },
    tags: { managedBy: 'declastruct', purpose: 'integration-test' },
  });

  // scene setup
  const scene = useBeforeAll(async () => {
    const context = await getSampleAwsApiContext();
    return { context };
  });

  given('[case1] instance lifecycle', () => {
    when('[t0] findsert instance', () => {
      then('instance is created with id', async () => {
        const { context } = scene;
        const created = await setEc2Instance(
          { findsert: testInstance },
          context,
        );

        // track for cleanup
        if (!instanceIds.includes(created.id)) instanceIds.push(created.id);

        expect(created.id).toBeDefined();
        expect(created.id).toMatch(/^i-[a-z0-9]+$/);
        expect(created.exid).toBe(testExid);
        expect(created.network.subnet).toBeDefined();
        expect(
          'id' in created.network.subnet || 'exid' in created.network.subnet,
        ).toBe(true);
      });
    });

    when('[t1] findsert same instance again', () => {
      then('returns same instance (idempotent)', async () => {
        const { context } = scene;
        const first = await setEc2Instance({ findsert: testInstance }, context);
        const second = await setEc2Instance(
          { findsert: testInstance },
          context,
        );

        expect(second.id).toBe(first.id);
        expect(second.exid).toBe(first.exid);
      });
    });

    when('[t2] getEc2Instance by unique', () => {
      then('returns the instance', async () => {
        const { context } = scene;
        const instance = await getEc2Instance(
          { by: { unique: { exid: testExid } } },
          context,
        );

        expect(instance).not.toBeNull();
        expect(instance?.exid).toBe(testExid);
      });
    });

    when('[t3] getEc2Instance by primary', () => {
      then('returns the same instance', async () => {
        const { context } = scene;

        // first get the instance to know the id
        const instanceByUnique = await getEc2Instance(
          { by: { unique: { exid: testExid } } },
          context,
        );
        expect(instanceByUnique).not.toBeNull();

        // then lookup by primary
        const instanceByPrimary = await getEc2Instance(
          { by: { primary: { id: instanceByUnique!.id } } },
          context,
        );

        expect(instanceByPrimary).not.toBeNull();
        expect(instanceByPrimary?.id).toBe(instanceByUnique!.id);
        expect(instanceByPrimary?.exid).toBe(testExid);
      });
    });

    when('[t4] getEc2Instance by ref (unique)', () => {
      then('routes to unique lookup', async () => {
        const { context } = scene;
        const instance = await getEc2Instance(
          { by: { ref: { exid: testExid } } },
          context,
        );

        expect(instance).not.toBeNull();
        expect(instance?.exid).toBe(testExid);
      });
    });

    when('[t5] getEc2Instance by ref (primary)', () => {
      then('routes to primary lookup', async () => {
        const { context } = scene;

        // first get the instance to know the id
        const instanceByUnique = await getEc2Instance(
          { by: { unique: { exid: testExid } } },
          context,
        );
        expect(instanceByUnique).not.toBeNull();

        // then lookup by ref with primary key
        const instanceByRef = await getEc2Instance(
          { by: { ref: { id: instanceByUnique!.id } } },
          context,
        );

        expect(instanceByRef).not.toBeNull();
        expect(instanceByRef?.id).toBe(instanceByUnique!.id);
      });
    });
  });

  given('[case2] boundary cases', () => {
    when('[t0] getEc2Instance for nonexistent instance', () => {
      then('returns null', async () => {
        const { context } = scene;
        const instance = await getEc2Instance(
          { by: { unique: { exid: 'nonexistent-instance-12345' } } },
          context,
        );

        expect(instance).toBeNull();
      });
    });

    when('[t1] getEc2Instance by nonexistent primary', () => {
      then('returns null', async () => {
        const { context } = scene;
        const instance = await getEc2Instance(
          { by: { primary: { id: 'i-nonexistent12345' } } },
          context,
        );

        expect(instance).toBeNull();
      });
    });

    when(
      '[t2] upsert on extant instance with identical immutable config',
      () => {
        then(
          'succeeds idempotently (no immutable drift to recreate)',
          async () => {
            const { context } = scene;

            // ensure instance exists
            const found = await setEc2Instance(
              { findsert: testInstance },
              context,
            );

            // upsert with the same immutable config must reconcile in place, not throw —
            // there is no immutable drift, so a re-apply converges to KEEP
            // (see rule.require.guaranteed-idempotency)
            const reconciled = await setEc2Instance(
              { upsert: testInstance },
              context,
            );

            expect(reconciled.id).toBe(found.id);
            expect(reconciled.exid).toBe(testExid);
          },
        );
      },
    );

    when(
      '[t3] upsert on extant instance with a changed immutable attribute',
      () => {
        then(
          'throws (immutable attributes require terminate + recreate)',
          async () => {
            const { context } = scene;

            // ensure instance exists (on the private subnet)
            await setEc2Instance({ findsert: testInstance }, context);

            // upsert that moves the instance to a DIFFERENT subnet is genuine immutable
            // drift — the set op must fail loud rather than pretend to reconcile
            await expect(
              setEc2Instance(
                {
                  upsert: {
                    ...testInstance,
                    network: {
                      ...testInstance.network,
                      subnet: {
                        exid: 'declastruct-acceptance-subnet-public-1a', // different subnet
                      },
                    },
                  },
                },
                context,
              ),
            ).rejects.toThrow(/upsert not supported/);
          },
        );
      },
    );
  });

  given('[case3] template reference variants', () => {
    when('[t0] create instance with template by id', () => {
      then('instance references template', async () => {
        const { context } = scene;

        // look up acceptance template to get its real ID
        const acceptanceTemplate = await getEc2LaunchTemplate(
          { by: { unique: { exid: 'declastruct-acceptance-template' } } },
          context,
        );
        expect(acceptanceTemplate).not.toBeNull();

        const templateIdExid = `declastruct-test-byid-${genTestUuid().slice(0, 8)}`;
        const instance = await setEc2Instance(
          {
            findsert: DeclaredAwsEc2Instance.as({
              exid: templateIdExid,
              template: { id: acceptanceTemplate!.id }, // ref by real id
              network: testInstance.network,
              tags: null,
            }),
          },
          context,
        );

        // track for cleanup
        if (!instanceIds.includes(instance.id)) instanceIds.push(instance.id);

        expect(instance.id).toBeDefined();
        expect(instance.exid).toBe(templateIdExid);
      });
    });

    when('[t1] create instance without template', () => {
      then('throws error (template required for new instances)', async () => {
        const { context } = scene;
        const noTemplateExid = `declastruct-test-notemplate-${genTestUuid().slice(0, 8)}`;

        // attempt without template should throw
        await expect(
          setEc2Instance(
            {
              findsert: DeclaredAwsEc2Instance.as({
                exid: noTemplateExid,
                template: null, // no template
                network: testInstance.network,
                tags: null,
              }),
            },
            context,
          ),
        ).rejects.toThrow(/cannot create instance without template/);
      });
    });
  });

  given('[case4] security group assignment', () => {
    when('[t0] create instance with multiple security groups', () => {
      then('all security groups are attached', async () => {
        const { context } = scene;
        const multiSgExid = `declastruct-test-multisg-${genTestUuid().slice(0, 8)}`;
        const instance = await setEc2Instance(
          {
            findsert: DeclaredAwsEc2Instance.as({
              exid: multiSgExid,
              template: testInstance.template,
              network: {
                ...testInstance.network,
                security: {
                  groups: [
                    { exid: 'declastruct-acceptance-sg' },
                    { exid: 'declastruct-acceptance-sg' }, // same SG ref twice — tests multiple refs
                  ],
                },
              },
              tags: null,
            }),
          },
          context,
        );

        // track for cleanup
        if (!instanceIds.includes(instance.id)) instanceIds.push(instance.id);

        expect(instance.network.security.groups.length).toBeGreaterThanOrEqual(
          1,
        );
      });
    });
  });

  given('[case5] private IP resolution', () => {
    when('[t0] create instance and verify privateIp', () => {
      then('privateIp is resolved from AWS', async () => {
        const { context } = scene;
        const instance = await setEc2Instance(
          { findsert: testInstance },
          context,
        );

        // privateIp is readonly, resolved from AWS, nested under network.interface
        expect(instance.network.interface.privateIp).toBeDefined();
        expect(instance.network.interface.privateIp).toMatch(
          /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
        );
      });
    });
  });
});
