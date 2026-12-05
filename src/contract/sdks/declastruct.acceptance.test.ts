import type { GetCostAndUsageWithResourcesCommandOutput } from '@aws-sdk/client-cost-explorer';
import { DescribeInstancesCommand, EC2Client } from '@aws-sdk/client-ec2';
import { asUniDateTime } from '@ehmpathy/uni-time';
import { execSync } from 'child_process';
import { endOfDay, startOfDay, subDays } from 'date-fns';
import type { DeclastructChange } from 'declastruct';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { genLogMethods, LogLevel } from 'sdk-logs';
import { given, then, useBeforeAll, when } from 'test-fns';

import { DeclaredAwsCloudwatchLogGroupReportCostOfIngestionDao } from '@/src/access/daos/DeclaredAwsCloudwatchLogGroupReportCostOfIngestionDao';
import { DeclaredAwsCloudwatchLogGroupReportDistOfPatternDao } from '@/src/access/daos/DeclaredAwsCloudwatchLogGroupReportDistOfPatternDao';
// de-scope note (#75): the two RECOMMENDATION report DAOs are temporarily commented out —
//   their acceptance reads hit Cost Explorer limits that abort CI; restore with the reads
//   below when the shared s3 cost-report cache lands (handoff.s3-cache).
// import { DeclaredAwsCostReportRecommendationsToPurchasePlanDao } from '@/src/access/daos/DeclaredAwsCostReportRecommendationsToPurchasePlanDao';
// import { DeclaredAwsCostReportRecommendationsToRightsizeDao } from '@/src/access/daos/DeclaredAwsCostReportRecommendationsToRightsizeDao';
import { DeclaredAwsCostReportSpendForecastDao } from '@/src/access/daos/DeclaredAwsCostReportSpendForecastDao';
import { DeclaredAwsCostReportSpendObservedByResourceDao } from '@/src/access/daos/DeclaredAwsCostReportSpendObservedByResourceDao';
import { DeclaredAwsCostReportSpendObservedDao } from '@/src/access/daos/DeclaredAwsCostReportSpendObservedDao';
import { delParameter } from '@/src/access/sdks/sdkSsm/delParameter';
import { setParameter } from '@/src/access/sdks/sdkSsm/setParameter';
import { ec2InstanceMetadataOptionsSecure } from '@/src/domain.objects/DeclaredAwsEc2InstanceMetadataOptions';
import { DeclaredAwsEc2InstanceSession } from '@/src/domain.objects/DeclaredAwsEc2InstanceSession';
import { DeclaredAwsEc2SshKeyAuthorized } from '@/src/domain.objects/DeclaredAwsEc2SshKeyAuthorized';
import type { DeclaredAwsS3Bucket } from '@/src/domain.objects/DeclaredAwsS3Bucket';
import { DeclaredAwsSsmParameterSecure } from '@/src/domain.objects/DeclaredAwsSsmParameterSecure';
import { castIntoDeclaredAwsCostReportSpendObservedByResource } from '@/src/domain.operations/costReportSpendObservedByResource/castIntoDeclaredAwsCostReportSpendObservedByResource';
import { getEc2Instance } from '@/src/domain.operations/ec2Instance/getEc2Instance';
import { setEc2InstanceSession } from '@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession';
import { asDeclaredAwsEc2InstanceMetadataOptions } from '@/src/domain.operations/ec2LaunchTemplate/asDeclaredAwsEc2InstanceMetadataOptions';
import { getOneEc2SshKeyAuthorized } from '@/src/domain.operations/ec2SshKeyAuthorized/getOneEc2SshKeyAuthorized';
import { setEc2SshKeyAuthorized } from '@/src/domain.operations/ec2SshKeyAuthorized/setEc2SshKeyAuthorized';
import { getAllIamUserAccessKeys } from '@/src/domain.operations/iamUserAccessKey/getAllIamUserAccessKeys';
import { getDeclastructAwsProvider } from '@/src/domain.operations/provider/getDeclastructAwsProvider';
import { getOneS3Bucket } from '@/src/domain.operations/s3Bucket/getOneS3Bucket';
import { setSsmParameterSecure } from '@/src/domain.operations/ssmParameterSecure/setSsmParameterSecure';

import {
  COST_REPORT_BY_RESOURCE_RANGE,
  COST_REPORT_FORECAST_RANGE,
  COST_REPORT_OBSERVED_RANGE,
} from './.test/assets/costReportRanges';

/**
 * .what = the exid, comment, and public key of the acceptance ssh key authorization
 * .why = must match resources.acceptance.ts so the seed lands on the same param the
 *   declared resource reads; see that file's ec2SshKeyAuthorized .seed / .reseed notes
 */
const ACCEPTANCE_INSTANCE_EXID = 'declastruct-acceptance-instance';
const ACCEPTANCE_NAT_EXID = 'declastruct-acceptance-nat';
const ACCEPTANCE_SSH_KEY_COMMENT = 'declastruct-acceptance-seed';
const ACCEPTANCE_SSH_PUBLIC_KEY =
  'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAID5+jzBfFTQMe+mQrsxNcg93UbqhqV8sCb8e+sG47JCD declastruct-acceptance-seed';

/**
 * .what = a silent log for provider context in test setup
 * .why = keeps seed setup quiet; real warnings and errors still reach the console
 */
const testLog = genLogMethods({ level: { minimum: LogLevel.WARN } });

/**
 * .what = runs a declastruct CLI command and captures whether it failed loud + its combined output
 * .why = the create/change-without-value and both type-confusion guard cases each drive the real
 *   CLI and assert a non-zero exit + a guard message. this folds their repeated exec+try/catch
 *   +stdout/stderr capture into one named helper (rule.prefer.wet-over-dry rule-of-three).
 */
const execDeclastructCapture = (
  command: string,
): { failed: boolean; output: string } => {
  try {
    execSync(command, { stdio: 'pipe', env: process.env });
    return { failed: false, output: '' };
  } catch (error) {
    const err = error as { stderr?: Buffer; stdout?: Buffer };
    return {
      failed: true,
      output: (err.stdout?.toString() ?? '') + (err.stderr?.toString() ?? ''),
    };
  }
};

/**
 * .what = distills the stable guard error text out of a failed CLI's noisy combined output
 * .why = the negative-path guard journeys must SNAPSHOT their error output, not only `toContain`-match
 *   it (rule.require.acceptance-journey-coverage). the raw combined stdout+stderr carries volatile
 *   tokens (temp plan-file paths stamped with a run timestamp, elapsed-time spinners, ansi escapes —
 *   both color and cursor-control like ESC[A / ESC[K from the spinner), so a snapshot of the raw text
 *   would be flaky. this strips all ansi CSI sequences and keeps only the domain error
 *   lines, so the snapshot is deterministic AND reviewable — a human sees the exact guard message a
 *   caller would, and any drift in that message surfaces in the diff.
 * .note = the filter keeps lines that carry the domain guard vocabulary; volatile path/timer/tree
 *   lines are dropped by construction, so the artifact stays stable across runs and machines.
 */
// ansi CSI escape matcher — built via RegExp from a fromCharCode ESC so no control char
// sits in a regex literal (biome noControlCharactersInRegex). strips color AND
// cursor-control (the ESC[A / ESC[K spinner residue); only readable text remains.
const ansiCsiSequence = new RegExp(
  `${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`,
  'g',
);

// collapses a duplicated error-class prefix. declastruct's cli renders the error class name
// AND the wrapped message (which itself already carries the class), so a guard line arrives as
// "BadRequestError: BadRequestError: x". the domain throw message is clean (no class prefix);
// the double is a render artifact. keep ONE informative class prefix, drop the redundant second.
const duplicateErrorClassPrefix = /(\b\w+Error): \1: /g;

// a v8 stack frame. dropped BEFORE the keep-filter below, because a frame that names the error
// class — `at BadRequestError.throw (/abs/path/HelpfulError.ts:82:11)` — matches that filter's
// `BadRequestError` alternative and survives it. the frame carries an ABSOLUTE path, so a snapshot
// that absorbed one would pin the author's worktree and fail on every other machine, which is the
// exact stability this masker promises (rule.require.hermetic-tests).
const stackFrameLine = /^\s*at\s/;

const asGuardErrorSnapshot = (output: string): string =>
  output
    .replace(ansiCsiSequence, '')
    .replace(duplicateErrorClassPrefix, '$1: ')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => !stackFrameLine.test(line))
    .filter((line) =>
      /BadRequestError|will not manage|without a value|without also a value|is a (SecureString|String), not a|StringList/.test(
        line,
      ),
    )
    .join('\n')
    .trim();

/**
 * .what = masks a cost-report domain object into a deterministic shape descriptor —
 *   numbers + strings replaced with typed placeholders, arrays collapsed to a single
 *   representative element, so the STRUCTURE is snapshot-stable while the values (which
 *   move run-to-run with live account spend) are masked
 * .why = the vision prescribes a masked snapshot for read-only reports (numbers masked,
 *   structure asserted). the account's spend is non-deterministic and near-zero, so a
 *   raw snapshot would flake; this masks the value leaves and the array COUNTS so a
 *   cast-shape regression (a dropped/renamed field, a scalar-vs-array flip) still trips
 *   the snapshot, but account-spend jitter never does
 * .note = booleans are masked too, not just numbers/strings. a cost bucket's `estimated`
 *   flag is a live billing-finalization state that flips run-to-run as AWS finalizes a
 *   window's charges (the same window read false one week reads true the next). that is a
 *   volatile value leaf exactly like a spend number, so leaving it literal would flake the
 *   snapshot on the passage of time alone. masking to `[boolean]` keeps every structural
 *   regression visible (a dropped key, a boolean→number cast flip) while the finalization
 *   jitter never trips it.
 */
const asMaskedCostReportShape = (value: unknown): unknown => {
  if (value === null) return null;
  if (Array.isArray(value))
    // collapse to one representative element shape; mask the count (spend-dependent)
    return value.length ? [asMaskedCostReportShape(value[0])] : [];
  if (typeof value === 'object')
    // value is narrowed to a non-null, non-array object here, so Object.entries
    // types it without a cast (no `as` needed)
    return Object.fromEntries(
      Object.entries(value)
        .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
        .map(([key, val]) => [key, asMaskedCostReportShape(val)]),
    );
  if (typeof value === 'number') return '[number]';
  if (typeof value === 'string') return '[string]';
  if (typeof value === 'boolean') return '[boolean]';
  return value; // undefined stays as-is
};

/**
 * .what = acceptance tests for declastruct CLI workflow
 * .why = validates end-to-end usage of declastruct-aws with declastruct CLI
 * .note = requires AWS_PROFILE via: `source .agent/repo=.this/skills/use.demo.awsprofile.sh`
 */
describe('declastruct CLI workflow', () => {
  given('a declastruct resources file', () => {
    const testDir = join(
      __dirname,
      '.test',
      '.temp',
      'acceptance',
      `run.${new Date().toISOString()}`,
    );
    const resourcesFile = join(
      __dirname,
      '.test',
      'assets',
      'resources.acceptance.ts',
    );
    const planFile = join(testDir, 'plan.json');
    const lambdaName = 'declastruct-acceptance-lambda';

    beforeAll(async () => {
      // ensure clean test directory
      mkdirSync(testDir, { recursive: true });
    });

    // seed the secret SSM parameter once so its write-only declared resource converges to
    // KEEP. the fixture declares value=undefined (steady state), which cannot CREATE an
    // absent secret (a value is required to write). so seed a value here via upsert with the
    // SAME description + tags the fixture declares — a value write is the only way to set a
    // SecureString's description, so upsert (not findsert) guarantees the remote roundtrip
    // fields agree even if a stale secret survived a prior run. thereafter the fixture's plan
    // sees value undefined + secret present + roundtrip fields agree -> KEEP, with no
    // GetParameter and no decrypt.
    beforeAll(async () => {
      const provider = await getDeclastructAwsProvider({}, { log: testLog });
      await setSsmParameterSecure(
        {
          upsert: DeclaredAwsSsmParameterSecure.as({
            name: '/declastruct-acceptance/secure/api-token',
            value: 'declastruct-acceptance-seed-secret',
            keyId: null,
            description: 'declastruct acceptance secret',
            tags: { managedBy: 'declastruct', purpose: 'acceptance-test' },
          }),
        },
        provider.context,
      );
    });

    // seed the ssh key authorization once so its declared resource converges to KEEP
    // note: the durable append runs over SSM and so needs a RUNNING instance, but this
    //   fixture keeps the instance stopped for cost. so seed here (start -> authorize ->
    //   the fixture apply stops it again; the key stays on the EBS disk + is recorded in
    //   the param track layer). thereafter DAO.findsert finds the param -> KEEP, no cost.
    //   see resources.acceptance.ts ec2SshKeyAuthorized .seed/.reseed for the full story.
    beforeAll(async () => {
      const provider = await getDeclastructAwsProvider({}, { log: testLog });
      const context = provider.context;

      // ensure the NAT is active FIRST, unconditionally — before the seed check and
      // before any plan runs. the NAT self-stops (90-min idle timer for cost), and
      // when stopped AWS releases its public IP and blackholes its route, so the plan
      // would show the NAT instance (publicIpEnabled) + private route table (the NAT
      // route) as UPDATE — a flaky snapshot that depends on whether the idle timer has
      // fired since the last run. start it (idempotent: setEc2InstanceSession is a
      // cheap no-op when already active, and waits until the box is active when not)
      // so the plan always sees it active -> KEEP. it also gives the acceptance
      // instance egress for the key seed below.
      const nat = await getEc2Instance(
        { by: { unique: { exid: ACCEPTANCE_NAT_EXID } } },
        context,
      );
      if (nat)
        await setEc2InstanceSession(
          {
            session: DeclaredAwsEc2InstanceSession.as({
              instance: { exid: ACCEPTANCE_NAT_EXID },
              status: 'active',
            }),
          },
          context,
        );

      const unique = {
        instance: { exid: ACCEPTANCE_INSTANCE_EXID },
        comment: ACCEPTANCE_SSH_KEY_COMMENT,
      };

      // skip the key seed if already seeded — cheap param lookup, zero cost
      const seeded = await getOneEc2SshKeyAuthorized(
        { by: { unique } },
        context,
      );
      if (seeded) return;

      // defer the seed if the instance does not exist yet — a fresh account creates it
      //   via the apply below (the key fails that first run); a re-run then seeds here.
      //   this is a LEGITIMATE deferral, not a hidden error: on a fresh account the box
      //   genuinely cannot exist at beforeAll time (the in-test apply creates it later), so
      //   a throw here would regress fresh-account bootstrap. but it must NOT be a SILENT
      //   pass-through (rule.forbid.failhide) — log the deferral loud + observable so a
      //   reader of the test output sees WHY the seed did not run, and can tell an expected
      //   fresh-account deferral apart from a genuinely absent box that SHOULD be present.
      const instance = await getEc2Instance(
        { by: { unique: unique.instance } },
        context,
      );
      if (!instance) {
        context.log.warn(
          'ssh-key seed deferred: acceptance instance absent at beforeAll (fresh-account bootstrap). the in-test apply below creates it; a re-run then seeds the key here.',
          { instance: unique.instance },
        );
        return;
      }

      // seed: start the target instance so the SSM append can reach it, then authorize
      await setEc2InstanceSession(
        {
          session: DeclaredAwsEc2InstanceSession.as({
            instance: { exid: ACCEPTANCE_INSTANCE_EXID },
            status: 'active',
          }),
        },
        context,
      );

      // retry the push until the ssm agent registers after boot
      for (let attempt = 1; attempt <= 10; attempt++) {
        try {
          await setEc2SshKeyAuthorized(
            DeclaredAwsEc2SshKeyAuthorized.as({
              instance: { exid: ACCEPTANCE_INSTANCE_EXID },
              publicKey: ACCEPTANCE_SSH_PUBLIC_KEY,
              comment: ACCEPTANCE_SSH_KEY_COMMENT,
              user: 'ec2-user',
            }),
            context,
          );
          break;
        } catch (error) {
          if (attempt === 10) throw error;
          await new Promise((done) => setTimeout(done, 15_000));
        }
      }

      // stop the instance again so the plan matches its declared stopped state.
      // note: the seed started it to append the key over SSM; if left active, the
      //   first plan would show the session as UPDATE (active vs declared stopped),
      //   which flips to KEEP on later already-seeded runs — a flaky snapshot. stop
      //   it here so every run's plan converges to the same stopped -> KEEP shape.
      await setEc2InstanceSession(
        {
          session: DeclaredAwsEc2InstanceSession.as({
            instance: { exid: ACCEPTANCE_INSTANCE_EXID },
            status: 'stopped',
          }),
        },
        context,
      );
    }, 600_000);

    when('generating a plan via declastruct CLI', () => {
      const prep = useBeforeAll(async () => {
        // execute declastruct plan command once for all plan assertions
        execSync(
          `npx declastruct plan --wish ${resourcesFile} --into ${planFile}`,
          { stdio: 'inherit', env: process.env },
        );

        // parse and return plan for assertions
        return {
          plan: JSON.parse(readFileSync(planFile, 'utf-8')) as {
            changes: DeclastructChange[];
          },
        };
      });

      then('creates a valid plan file', () => {
        /**
         * .what = validates declastruct plan command produces valid JSON output
         * .why = ensures CLI can parse resources file and generate plan
         */
        expect(existsSync(planFile)).toBe(true);
        expect(prep.plan).toHaveProperty('changes');
        expect(Array.isArray(prep.plan.changes)).toBe(true);
      });

      then('plan structure matches snapshot', () => {
        /**
         * .what = snapshots the plan STRUCTURE (which resources) for PR vibecheck
         * .why = enables reviewers to see plan output without execution
         * .note = intentionally omits `action` — the FIRST plan runs before apply, so
         *   each resource's action depends on the live account state (absent -> CREATE,
         *   extant -> KEEP), which is not deterministic across cold/warm/self-stopped
         *   accounts. action correctness is verified deterministically by the post-apply
         *   idempotency snapshot below (every change must be KEEP). here we snapshot only
         *   the stable structure so the vibecheck never flakes on account state.
         */
        const planStructure = prep.plan.changes.map((change) => ({
          class: change.forResource.class,
          // mask time-based slugs and their hashes to prevent daily snapshot drift
          slug: (() => {
            // mask time-based slug segments — tolerant of truncation: declastruct
            // caps slug length, so a long class prefix can cut the date mid-string
            // (e.g. "since2026-07-06T000"), which a strict full-timestamp regex would
            // miss and leave a literal date that drifts daily. match from since/until
            // through any run of date chars so both full and truncated dates mask
            // mask the 32-char hash FIRST: at the raw string end it is
            // unambiguously ".<32 hex>", so it never mis-fires. this order also
            // shields the join-dot before the hash from the date mask below (whose
            // char class must therefore exclude a bare "." separator)
            const masked = change.forResource.slug
              .replace(/\.[a-f0-9]{32}$/, '.[HASH]')
              // date chars are digits/dash/T plus an optional ".<millis>Z" fraction.
              // exclude a bare "." from the run so the ".[HASH]" separator survives.
              // tolerant of truncation — declastruct caps humanPart at 128 chars, which
              // can cut a date mid-string; the optional group also matches a partial
              .replace(/since\d[\d\-T]*(\.\d+Z?)?/g, 'since[DATE]')
              .replace(/until\d[\d\-T]*(\.\d+Z?)?/g, 'until[DATE]');
            return masked;
          })(),
        }));

        // explicit assertions alongside snapshot
        expect(planStructure.length).toBeGreaterThan(0);
        expect(planStructure).toMatchSnapshot();
      });

      then('plan includes VPC infrastructure resources', () => {
        /**
         * .what = validates plan includes VPC, subnet, security group, internet gateway, route table
         * .why = ensures declastruct correctly processes VPC infrastructure declarations
         */
        const vpcChange = prep.plan.changes.find(
          (r: DeclastructChange) => r.forResource.class === 'DeclaredAwsVpc',
        );
        expect(vpcChange).toBeDefined();
        expect(vpcChange!.forResource.slug).toContain(
          'declastruct-acceptance-vpc',
        );

        const subnetChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsVpcSubnet',
        );
        expect(subnetChange).toBeDefined();

        const sgChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsVpcSecurityGroup',
        );
        expect(sgChange).toBeDefined();

        const igwChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsVpcInternetGateway',
        );
        expect(igwChange).toBeDefined();

        const rtbChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsVpcRouteTable',
        );
        expect(rtbChange).toBeDefined();
      });

      // VPC tunnel skipped — require vpc, bastion machine, and rds db in demo account
      // then('plan includes VPC tunnel resource', () => {
      //   /**
      //    * .what = validates plan includes VPC tunnel declaration
      //    * .why = ensures declastruct correctly processes AWS resource declarations
      //    */
      //   const tunnelResource = prep.plan.changes.find(
      //     (r: DeclastructChange) =>
      //       r.forResource.class === 'DeclaredAwsSsmVpcTunnel',
      //   );
      //   expect(tunnelResource).toBeDefined();
      //   expect(tunnelResource!.forResource.slug).toContain(
      //     'DeclaredAwsSsmVpcTunnel',
      //   );
      // });

      then('plan includes lambda deployment resources', () => {
        /**
         * .what = validates plan includes lambda, version, and alias declarations
         * .why = ensures full lambda deployment flow is captured in plan
         */

        // verify iam role resource is present
        const roleChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsIamRole',
        );
        expect(roleChange).toBeDefined();
        expect(roleChange!.forResource.slug).toContain(
          'declastruct-acceptance-lambda-role',
        );

        // verify lambda resource is present
        const lambdaChange = prep.plan.changes.find(
          (r: DeclastructChange) => r.forResource.class === 'DeclaredAwsLambda',
        );
        expect(lambdaChange).toBeDefined();
        expect(lambdaChange!.forResource.slug).toContain(
          'declastruct-acceptance-lambda',
        );

        // verify lambda version resource is present
        const versionChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsLambdaVersion',
        );
        expect(versionChange).toBeDefined();

        // verify lambda alias resource is present
        const aliasChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsLambdaAlias',
        );
        expect(aliasChange).toBeDefined();
        expect(aliasChange!.forResource.slug).toContain('LIVE');
      });

      then('plan includes log group report resources', () => {
        /**
         * .what = validates plan includes log group report declarations
         * .why = ensures log trend analysis resources are captured in plan
         */

        // verify pattern distribution report is present
        const patternReportChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class ===
            'DeclaredAwsCloudwatchLogGroupReportDistOfPattern',
        );
        expect(patternReportChange).toBeDefined();

        // verify ingestion cost report is present
        const costReportChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class ===
            'DeclaredAwsCloudwatchLogGroupReportCostOfIngestion',
        );
        expect(costReportChange).toBeDefined();
      });

      then('plan includes log group with retention resource', () => {
        /**
         * .what = validates plan includes log group with retention declaration
         * .why = ensures log group retention management is captured in plan
         */
        const logGroupChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsCloudwatchLogGroup' &&
            r.forResource.slug.includes('with-retention'),
        );
        expect(logGroupChange).toBeDefined();
      });

      then('plan includes EC2 infrastructure resources', () => {
        /**
         * .what = validates plan includes EC2 launch template, instance, and session
         * .why = ensures EC2 infrastructure declarations are captured in plan
         */

        // verify launch template resource is present
        // note: two launch templates exist (nat + instance); match the instance
        //   one by its exid so the NAT template is not picked up by class alone
        const templateChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2LaunchTemplate' &&
            r.forResource.slug.includes('declastruct-acceptance-template'),
        );
        expect(templateChange).toBeDefined();
        expect(templateChange!.forResource.slug).toContain(
          'declastruct-acceptance-template',
        );

        // verify instance resource is present
        // note: two instances exist (nat + acceptance); match by exid so the NAT
        //   instance is not picked up by class alone
        const instanceChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2Instance' &&
            r.forResource.slug.includes('declastruct-acceptance-instance'),
        );
        expect(instanceChange).toBeDefined();
        expect(instanceChange!.forResource.slug).toContain(
          'declastruct-acceptance-instance',
        );

        // verify instance session resource is present
        const sessionChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2InstanceSession',
        );
        expect(sessionChange).toBeDefined();
      });

      then('plan includes SSM SSH tunnel resource', () => {
        /**
         * .what = validates plan includes the declared SSM SSH tunnel
         * .why = proves the tunnel is a first-class declarative resource, driven
         *        via DeclaredAwsSsmSshTunnelDao through the plan/apply workflow
         */
        const tunnelChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmSshTunnel',
        );
        expect(tunnelChange).toBeDefined();
      });

      then('plan includes SSH key authorization resource', () => {
        /**
         * .what = validates plan includes the declared SSH key authorization
         * .why = proves the ssh key is a first-class declarative resource, driven
         *        via DeclaredAwsEc2SshKeyAuthorizedDao through the plan/apply workflow
         */
        const keyChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2SshKeyAuthorized',
        );
        expect(keyChange).toBeDefined();
      });

      then('plan includes SSM parameter resources (plain + secure)', () => {
        /**
         * .what = validates plan includes both the plaintext and secret SSM parameters
         * .why = proves each is a first-class declarative resource, driven via its DAO
         *        through the plan/apply workflow (the write-only secret included)
         */
        const plainChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmParameterPlain',
        );
        expect(plainChange).toBeDefined();

        const secureChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmParameterSecure',
        );
        expect(secureChange).toBeDefined();
      });

      then('plan includes budget + cost resources', () => {
        /**
         * .what = validates plan includes budget, notification, alarm, and the two
         *   cost-anomaly resources
         * .why = ensures the feat-budget resources flow through the plan/apply workflow
         */
        for (const cls of [
          'DeclaredAwsBudget',
          'DeclaredAwsBudgetNotification',
          'DeclaredAwsCloudwatchMetricAlarm',
          'DeclaredAwsCostAnomalyMonitor',
          'DeclaredAwsCostAnomalySubscription',
        ]) {
          const change = prep.plan.changes.find(
            (r: DeclastructChange) => r.forResource.class === cls,
          );
          expect(change).toBeDefined();
        }
      });

      then('plan includes mail primitives (ses + s3 + sns)', () => {
        /**
         * .what = validates the plan includes every net-new mail resource — the s3 store +
         *   policy, the ses identity + receipt rule-set + rule + config-set + event
         *   destination, and the sns topic
         * .why = proves each mail primitive is a first-class declarative resource driven via
         *   its DAO through the plan/apply workflow (rule.require.dao-and-acceptance-per-
         *   declared-resource). the post-apply KEEP is covered by the generic KEEP block
         */
        for (const cls of [
          'DeclaredAwsSesEmailIdentity',
          'DeclaredAwsS3Bucket',
          'DeclaredAwsS3BucketPolicy',
          'DeclaredAwsSesReceiptRuleSet',
          'DeclaredAwsSesReceiptRule',
          'DeclaredAwsSnsTopic',
          'DeclaredAwsSesConfigurationSet',
          'DeclaredAwsSesConfigurationSetEventDestination',
        ]) {
          const change = prep.plan.changes.find(
            (r: DeclastructChange) => r.forResource.class === cls,
          );
          expect(change).toBeDefined();
        }
      });

      then('plan includes BOTH s3 buckets, keyed by name', () => {
        /**
         * .what = asserts the mail store AND the backup store each appear in the plan, matched
         *   by their own name rather than by their shared class
         * .why = the class-keyed `.find()` above returns whichever `DeclaredAwsS3Bucket` comes
         *   first, so once a SECOND bucket of that class was declared it stopped to prove aught
         *   about the second one — it passes identically whether or not the backup store was
         *   ever declared. that is the same "the test claims X and structurally cannot prove X"
         *   shape the vision names as the silent half, reached here by a peer of the same class
         */
        // the account suffix varies per env, so match on the stable per-bucket prefix
        for (const prefix of [
          'declastruct-acceptance-mail-inbound-',
          'declastruct-acceptance-git-backup-',
        ]) {
          const change = prep.plan.changes.find(
            (r: DeclastructChange) =>
              r.forResource.class === 'DeclaredAwsS3Bucket' &&
              r.forResource.slug.includes(prefix),
          );
          expect(change).toBeDefined();
        }
      });

      then(
        'the mail store is declared UNVERSIONED (case=7, unrecoverable)',
        () => {
          /**
           * .what = asserts the DECLARED `lifecycle.versions` of the mail store is exactly `false`
           * .why = ⚠️ this is the one fixture invariant whose breach cannot be undone. SES writes
           *   received mail into this bucket, and a versioned bucket that holds objects can never
           *   be emptied — aws inserts a delete marker per object, the demo role lacks
           *   `s3:DeleteObjectVersion`, and s3 names are a GLOBAL namespace, so a leaked fixture
           *   burns the name account-wide forever.
           *
           *   ⚠️ it reads the DESIRED state, never the remote one, and that is the whole point:
           *   a remote read detects the breach AFTER the apply already versioned the bucket, which
           *   is too late for an unrecoverable failure. the desired state is the DECLARATION, so
           *   this fails at plan — before the apply that would do the damage
           *   (rule.prefer.prevent-over-correct, rung 3: catch it early, at the boundary).
           *
           *   ⚠️ the check is `=== false`, NOT `status !== 'enabled'`: aws inserts a delete marker
           *   under SUSPENDED versions too, so a suspended mail store is orphaned identically
           */
          const change = prep.plan.changes.find(
            (r: DeclastructChange) =>
              r.forResource.class === 'DeclaredAwsS3Bucket' &&
              r.forResource.slug.includes(
                'declastruct-acceptance-mail-inbound-',
              ),
          );
          expect(change).toBeDefined();
          expect(
            (change!.state.desired as DeclaredAwsS3Bucket).lifecycle?.versions,
          ).toEqual(false);
        },
      );

      /**
       * .skip = SSH key resource uses direct operations, not declastruct plan/apply
       *   - setEc2SshKeyAuthorized stores key in SSM Parameter Store
       *   - verify via integration tests in ec2SshKeyAuthorized.integration.test.ts
       */

      // SCP tests skipped — require management account credentials (see resources.acceptance.ts)
    });

    when('applying a plan via declastruct CLI', () => {
      const prep = useBeforeAll(async () => {
        // generate fresh plan for apply phase
        execSync(
          `npx declastruct plan --wish ${resourcesFile} --into ${planFile}`,
          { stdio: 'inherit', env: process.env },
        );

        // apply plan once for all apply assertions
        execSync(`npx declastruct apply --plan ${planFile}`, {
          stdio: 'inherit',
          env: process.env,
        });

        // parse and return plan for assertions
        return {
          plan: JSON.parse(readFileSync(planFile, 'utf-8')) as {
            changes: DeclastructChange[];
          },
        };
      });

      // TODO: provision vpc, bastion machine, and rds db in demo account
      // then('opens VPC tunnel and verifies it is active', () => {
      //   /**
      //    * .what = validates declastruct apply command works with AWS provider
      //    * .why = ensures end-to-end workflow from plan to reality
      //    * .note = opens tunnel via SSM port forwarding
      //    */
      //   const tunnelChange = prep.plan.changes.find(
      //     (r: DeclastructChange) =>
      //       r.forResource.class === 'DeclaredAwsSsmVpcTunnel',
      //   );
      //   expect(tunnelChange).toBeDefined();
      // });

      then('deploys lambda with aliased version', () => {
        /**
         * .what = validates full lambda deployment flow via declastruct
         * .why = ensures role, lambda, version, and alias are correctly applied
         * .note = this is the core wish for declastruct-aws lambda support
         */

        // check role was created
        const roleChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsIamRole',
        );
        expect(roleChange).toBeDefined();

        // check lambda was created
        const lambdaChange = prep.plan.changes.find(
          (r: DeclastructChange) => r.forResource.class === 'DeclaredAwsLambda',
        );
        expect(lambdaChange).toBeDefined();

        // check version was published
        const versionChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsLambdaVersion',
        );
        expect(versionChange).toBeDefined();

        // check alias was created
        const aliasChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsLambdaAlias',
        );
        expect(aliasChange).toBeDefined();
      });

      then('creates log group with retention policy', () => {
        /**
         * .what = validates log group is created with retention via declastruct
         * .why = ensures setCloudwatchLogGroup operation works through declastruct workflow
         */
        const logGroupChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsCloudwatchLogGroup' &&
            r.forResource.slug.includes('with-retention'),
        );
        expect(logGroupChange).toBeDefined();
      });

      then('applies EC2 infrastructure resources', () => {
        /**
         * .what = validates EC2 launch template, instance, and session are applied
         * .why = ensures EC2 infrastructure works through declastruct workflow
         */

        // check launch template was applied
        const templateChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2LaunchTemplate',
        );
        expect(templateChange).toBeDefined();

        // check instance was applied
        const instanceChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2Instance',
        );
        expect(instanceChange).toBeDefined();

        // check session was applied
        const sessionChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2InstanceSession',
        );
        expect(sessionChange).toBeDefined();
      });

      // SCP tests skipped — require management account credentials (see resources.acceptance.ts)

      then('is idempotent - apply same plan twice succeeds', () => {
        /**
         * .what = validates apply of the same plan multiple times is safe
         * .why = ensures declastruct operations follow idempotency requirements
         */

        // apply plan second time - should succeed without errors
        const result = execSync(`npx declastruct apply --plan ${planFile}`, {
          encoding: 'utf-8',
          env: process.env,
        });

        // explicit assertion: command completed and returned output
        expect(typeof result).toBe('string');
      });
    });

    when('re-planning after apply to verify idempotency', () => {
      const verifyPlanFile = join(testDir, 'plan-verify.json');

      const prep = useBeforeAll(async () => {
        // generate a fresh plan after apply — if everything was applied correctly,
        // all resources should show "KEEP" (no changes needed)
        execSync(
          `npx declastruct plan --wish ${resourcesFile} --into ${verifyPlanFile}`,
          { stdio: 'inherit', env: process.env },
        );

        return {
          plan: JSON.parse(readFileSync(verifyPlanFile, 'utf-8')) as {
            changes: DeclastructChange[];
          },
        };
      });

      then('all resources show KEEP after apply', () => {
        /**
         * .what = validates all resources were applied correctly
         * .why = ensures idempotency — same plan applied twice results in no changes
         */
        const nonKeepChanges = prep.plan.changes.filter(
          (r: DeclastructChange) => r.action !== 'KEEP',
        );
        expect(nonKeepChanges).toHaveLength(0);
      });

      then('idempotent plan structure matches snapshot', () => {
        /**
         * .what = snapshots the post-apply plan for PR vibecheck
         * .why = proves all resources reached KEEP state (no drift)
         */
        const planSummary = prep.plan.changes.map((change) => ({
          action: change.action,
          class: change.forResource.class,
          // mask time-based slugs and their hashes to prevent daily snapshot drift
          slug: (() => {
            // mask time-based slug segments — tolerant of truncation: declastruct
            // caps slug length, so a long class prefix can cut the date mid-string
            // (e.g. "since2026-07-06T000"), which a strict full-timestamp regex would
            // miss and leave a literal date that drifts daily. match from since/until
            // through any run of date chars so both full and truncated dates mask
            // mask the 32-char hash FIRST: at the raw string end it is
            // unambiguously ".<32 hex>", so it never mis-fires. this order also
            // shields the join-dot before the hash from the date mask below (whose
            // char class must therefore exclude a bare "." separator)
            const masked = change.forResource.slug
              .replace(/\.[a-f0-9]{32}$/, '.[HASH]')
              // date chars are digits/dash/T plus an optional ".<millis>Z" fraction.
              // exclude a bare "." from the run so the ".[HASH]" separator survives.
              // tolerant of truncation — declastruct caps humanPart at 128 chars, which
              // can cut a date mid-string; the optional group also matches a partial
              .replace(/since\d[\d\-T]*(\.\d+Z?)?/g, 'since[DATE]')
              .replace(/until\d[\d\-T]*(\.\d+Z?)?/g, 'until[DATE]');
            return masked;
          })(),
        }));

        // explicit assertions alongside snapshot: all resources should be KEEP
        expect(planSummary.length).toBeGreaterThan(0);
        expect(planSummary.every((c) => c.action === 'KEEP')).toBe(true);
        expect(planSummary).toMatchSnapshot();
      });

      then('log group with retention shows KEEP', () => {
        /**
         * .what = validates log group was applied correctly via re-plan KEEP assertion
         * .why = proves the resource matches desired state after apply
         */
        const logGroupChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsCloudwatchLogGroup' &&
            r.forResource.slug.includes('with-retention'),
        );
        expect(logGroupChange).toBeDefined();
        expect(logGroupChange!.action).toBe('KEEP');
      });

      then('EC2 infrastructure resources show KEEP', () => {
        /**
         * .what = validates EC2 resources were applied correctly via re-plan KEEP assertion
         * .why = proves EC2 launch template, instance, and session match desired state
         * .note = also proves imdsv2 metadataOptions read-back convergence — both the nat
         *   and box templates declare metadataOptions=null (secure default), so a fresh
         *   create sends required/1/enabled and the read-back collapses to null -> KEEP.
         *   the non-collapse (explicit-value) path is covered by the cast unit tests. the
         *   box's actual imdsv2 posture is proven live by the "box inherits IMDSv2" then
         *   below (DescribeInstances read of the launched instance)
         */
        const templateChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2LaunchTemplate',
        );
        expect(templateChange).toBeDefined();
        expect(templateChange!.action).toBe('KEEP');

        const instanceChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2Instance',
        );
        expect(instanceChange).toBeDefined();
        expect(instanceChange!.action).toBe('KEEP');

        const sessionChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2InstanceSession',
        );
        expect(sessionChange).toBeDefined();
        expect(sessionChange!.action).toBe('KEEP');
      });

      then('the launched box inherits IMDSv2 from its template', async () => {
        /**
         * .what = reads the LIVE instance MetadataOptions off DescribeInstances and
         *   asserts the box is imdsv2-only (httpTokens=required)
         * .why = this is the feature's core security claim — a box launched from a
         *   secure-by-default template must itself be unreachable via imdsv1. the
         *   template KEEP assertion above proves the TEMPLATE converges; this proves the
         *   BOX actually inherited required/1/enabled at RunInstances (Version: $Latest).
         *   it also guards against a false-KEEP: if the box were still imdsv1 (a
         *   pre-feature fixture not yet pruned+recreated), this fails loud and the
         *   resources.acceptance.ts prune .note names the fix.
         */
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        const context = provider.context;
        const instance = await getEc2Instance(
          { by: { unique: { exid: ACCEPTANCE_INSTANCE_EXID } } },
          context,
        );
        expect(instance).toBeDefined();
        expect(instance!.id).toBeDefined();

        const ec2 = new EC2Client({
          region: context.aws.credentials.region,
        });
        const described = await ec2.send(
          new DescribeInstancesCommand({ InstanceIds: [instance!.id] }),
        );
        // read the box's live metadata through the SAME transformer the cast uses —
        // an instance's Instance.MetadataOptions is field-compatible with a template's
        // LaunchTemplateInstanceMetadataOptions, so this exercises the reuse the
        // transformer was extracted (i009) to enable, instead of a second hand-rolled
        // copy of the raw AWS field map
        const metadataOptions = asDeclaredAwsEc2InstanceMetadataOptions({
          metadataOptions:
            described.Reservations?.[0]?.Instances?.[0]?.MetadataOptions,
        });
        // the box must inherit the FULL secure default (required / 1 / enabled) from
        // its template at $Latest — one equality against the single exported secure
        // const, so the secure-value knowledge lives in exactly one place (not
        // re-hardcoded here). endpoint=enabled is part of it: disabled would blind the
        // instance role entirely, a different insecure posture a partial check misses.
        expect(metadataOptions).toEqual(ec2InstanceMetadataOptionsSecure);
      });

      // note: the EXPLICIT (non-collapse) metadataOptions round-trip is proven live in
      //   ec2LaunchTemplate.journey.integration.test.ts [case5], on a fresh-exid
      //   template-only fixture (no instance). the null templates here exercise only the
      //   collapse->KEEP path; the journey fixture proves a non-default value flows to
      //   CreateLaunchTemplateCommand and reads back un-collapsed (wish acceptance #3 + #6).

      then('SSM SSH tunnel shows KEEP', () => {
        /**
         * .what = validates the CLOSED SSH tunnel matches desired state after apply
         * .why = proves the tunnel is idempotent through plan/apply — a CLOSED
         *        tunnel has no subprocess, so re-plan converges to KEEP (no drift)
         */
        const tunnelChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmSshTunnel',
        );
        expect(tunnelChange).toBeDefined();
        expect(tunnelChange!.action).toBe('KEEP');
      });

      then('SSH key authorization shows KEEP', () => {
        /**
         * .what = validates the seeded ssh key matches desired state after apply
         * .why = proves the ssh key is idempotent through plan/apply — findsert finds
         *        the seeded param and skips the re-push, so re-plan converges to KEEP
         */
        const keyChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsEc2SshKeyAuthorized',
        );
        expect(keyChange).toBeDefined();
        expect(keyChange!.action).toBe('KEEP');
      });

      then('SSM parameters (plain + secure) show KEEP', () => {
        /**
         * .what = validates both SSM parameters match desired state after apply
         * .why = proves plaintext (value-compare) and secret (write-only) are idempotent
         *        through plan/apply — the secret converges to KEEP via metadata only, with
         *        no GetParameter and no kms:Decrypt, and its declared value stays undefined
         */
        const plainChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmParameterPlain',
        );
        expect(plainChange).toBeDefined();
        expect(plainChange!.action).toBe('KEEP');

        const secureChange = prep.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmParameterSecure',
        );
        expect(secureChange).toBeDefined();
        expect(secureChange!.action).toBe('KEEP');
      });

      then('budget + cost resources show KEEP', () => {
        /**
         * .what = validates the feat-budget resources match desired state after apply
         * .why = proves budget, notification, alarm, the cost-anomaly resources, and the
         *        budget-action guard are idempotent through plan/apply — re-plan
         *        converges to KEEP (no drift)
         */
        for (const cls of [
          'DeclaredAwsBudget',
          'DeclaredAwsBudgetNotification',
          'DeclaredAwsCloudwatchMetricAlarm',
          'DeclaredAwsCostAnomalyMonitor',
          'DeclaredAwsCostAnomalySubscription',
          'DeclaredAwsBudgetAction',
        ]) {
          const change = prep.plan.changes.find(
            (r: DeclastructChange) => r.forResource.class === cls,
          );
          expect(change).toBeDefined();
          expect(change!.action).toBe('KEEP');
        }
      });

      then('cost explorer reports show KEEP', () => {
        /**
         * .what = validates the read-only cost-report composites converge to KEEP
         * .why = proves each report reads via plan/apply and, as a read-only resource
         *        (its numbers are @readonly, its identity is the query), re-plan
         *        converges to KEEP (no drift)
         * .note = these are LIVE cost-explorer reads ($0.01/report) on every plan — an
         *        accepted per-run CI cost. the reports are declared UNCONDITIONALLY in
         *        getResources, so this KEEP assertion and the resource inclusion stay in
         *        lockstep (both always run)
         */
        // de-scope note (#75): the two RECOMMENDATION reports are commented out of this
        //   list — they are temporarily removed from the acceptance declared-set because
        //   their plan-time reads hit Cost Explorer limits (daily quota + live-data
        //   variance) that abort CI. restore both when the shared s3 cost-report cache
        //   lands (handoff.s3-cache). the three deterministic reports below stay.
        for (const cls of [
          'DeclaredAwsCostReportSpendObserved',
          'DeclaredAwsCostReportSpendObservedByResource',
          'DeclaredAwsCostReportSpendForecast',
          // 'DeclaredAwsCostReportRecommendationsToRightsize',
          // 'DeclaredAwsCostReportRecommendationsToPurchasePlan',
        ]) {
          const change = prep.plan.changes.find(
            (r: DeclastructChange) => r.forResource.class === cls,
          );
          expect(change).toBeDefined();
          expect(change!.action).toBe('KEEP');
        }
      });

      // SCP tests skipped — require management account credentials (see resources.acceptance.ts)
    });

    when('apply on a secret created with no value', () => {
      // drive the REAL declastruct CLI end to end against a create-without-value secret:
      //   plan must report CREATE (metadata-only, no read), then apply must fail loud with the
      //   guard message — the user-faced error path per rule.forbid.friction-hazards. this is
      //   blackbox-via-contract (the CLI), so it also honors rule.require.test-coverage-by-grain.
      const guardResourcesFile = join(
        __dirname,
        '.test',
        'assets',
        'resources.create-without-value.ts',
      );
      const guardName =
        '/declastruct-acceptance/secure/create-without-value-guard';

      const outcome = useBeforeAll(async () => {
        // ensure the name is absent so apply is forced to CREATE (and hit the guard)
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        await delParameter({ name: guardName }, provider.context);

        // plan should succeed (metadata-only) and report CREATE
        const guardPlanFile = join(testDir, 'plan.create-without-value.json');
        execSync(
          `npx declastruct plan --wish ${guardResourcesFile} --into ${guardPlanFile}`,
          { stdio: 'pipe', env: process.env },
        );
        const plan = JSON.parse(readFileSync(guardPlanFile, 'utf-8')) as {
          changes: DeclastructChange[];
        };

        // apply MUST fail loud — capture the CLI's non-zero exit + combined output
        const apply = execDeclastructCapture(
          `npx declastruct apply --plan ${guardPlanFile}`,
        );
        return { plan, apply };
      });

      then('plan reports CREATE for the absent secret (metadata only)', () => {
        const change = outcome.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmParameterSecure',
        );
        expect(change).toBeDefined();
        expect(change!.action).toBe('CREATE');
      });

      then(
        'apply fails loud with the create-without-value guard message',
        () => {
          expect(outcome.apply.failed).toBe(true);
          expect(outcome.apply.output).toContain(
            'cannot create a secret parameter without a value',
          );
        },
      );

      then('the create-without-value error matches snapshot', () => {
        expect(asGuardErrorSnapshot(outcome.apply.output)).toMatchSnapshot();
      });
    });

    when('apply on a secret changed with no value', () => {
      // the second user-faced secure error path: aws re-encrypts a SecureString only on a
      //   value write, so a keyId/description change with no value cannot be honored — the
      //   orchestrator fails loud. seed the secret with one description + a value, then drive
      //   the REAL CLI with a changed description + no value: plan shows UPDATE, apply fails
      //   loud. blackbox-via-contract, per rule.forbid.friction-hazards.
      const guardResourcesFile = join(
        __dirname,
        '.test',
        'assets',
        'resources.change-without-value.ts',
      );
      const guardName =
        '/declastruct-acceptance/secure/change-without-value-guard';

      const outcome = useBeforeAll(async () => {
        // seed the secret WITH a value + the ORIGINAL description, so it exists and its
        //   description differs from the wish's 'changed description'
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        await setSsmParameterSecure(
          {
            upsert: DeclaredAwsSsmParameterSecure.as({
              name: guardName,
              value: 'seed-secret-value',
              keyId: null,
              description: 'original description',
              tags: null,
            }),
          },
          provider.context,
        );

        // plan should succeed (metadata-only) and report UPDATE (description differs)
        const guardPlanFile = join(testDir, 'plan.change-without-value.json');
        execSync(
          `npx declastruct plan --wish ${guardResourcesFile} --into ${guardPlanFile}`,
          { stdio: 'pipe', env: process.env },
        );
        const plan = JSON.parse(readFileSync(guardPlanFile, 'utf-8')) as {
          changes: DeclastructChange[];
        };

        // apply MUST fail loud — capture the CLI's non-zero exit + combined output
        const apply = execDeclastructCapture(
          `npx declastruct apply --plan ${guardPlanFile}`,
        );
        return { plan, apply };
      });

      then('plan reports UPDATE for the changed description', () => {
        const change = outcome.plan.changes.find(
          (r: DeclastructChange) =>
            r.forResource.class === 'DeclaredAwsSsmParameterSecure',
        );
        expect(change).toBeDefined();
        expect(change!.action).toBe('UPDATE');
      });

      then(
        'apply fails loud with the keyId/description-change guard message',
        () => {
          expect(outcome.apply.failed).toBe(true);
          expect(outcome.apply.output).toContain(
            'cannot change the keyId or description of a secret without also a value write',
          );
        },
      );

      then('the change-without-value error matches snapshot', () => {
        expect(asGuardErrorSnapshot(outcome.apply.output)).toMatchSnapshot();
      });

      afterAll(async () => {
        // cleanup the seeded secret (this wish never wrote a value, so the seed persists)
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        await delParameter({ name: guardName }, provider.context);
      });
    });

    when('a secret value is rotated and a plain value is changed', () => {
      // the POSITIVE twin of the create/change-without-value guards. those prove the ERROR path
      //   at the CLI grain; this proves the SUCCESS path: supply a NEW value and the secret
      //   rotates end-to-end through the real `declastruct plan`/`apply` (write-only UPDATE, no
      //   plaintext read) — the headline journey the vision sells. it also covers the plain
      //   value-compare UPDATE, so the positive-update path is snapped, not only its error twins.
      //   blackbox-via-contract: seed via internal op (setup, allowed), drive plan+apply via CLI.
      const rotateResourcesFile = join(
        __dirname,
        '.test',
        'assets',
        'resources.rotate-secret.ts',
      );
      const secureName = '/declastruct-acceptance/secure/rotate';
      const plainName = '/declastruct-acceptance/plain/rotate';

      const outcome = useBeforeAll(async () => {
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        const context = provider.context;

        // seed BOTH with an ORIGINAL value so each EXISTS -> plan reports UPDATE (not CREATE).
        //   the secret is write-only (a present value always plans UPDATE); the plain differs by
        //   value so value-compare reports UPDATE.
        await setSsmParameterSecure(
          {
            upsert: DeclaredAwsSsmParameterSecure.as({
              name: secureName,
              value: 'rotate-old-secret',
              keyId: null,
              description: null,
              tags: null,
            }),
          },
          context,
        );
        await setParameter(
          {
            name: plainName,
            value: 'rotate-old-plain',
            type: 'String',
            overwrite: true,
          },
          context,
        );

        // plan via the REAL CLI -> both should report UPDATE
        const rotatePlanFile = join(testDir, 'plan.rotate-secret.json');
        execSync(
          `npx declastruct plan --wish ${rotateResourcesFile} --into ${rotatePlanFile}`,
          { stdio: 'pipe', env: process.env },
        );
        const plan = JSON.parse(readFileSync(rotatePlanFile, 'utf-8')) as {
          changes: DeclastructChange[];
        };

        // apply via the REAL CLI -> must SUCCEED (the positive path writes the new values)
        const apply = execDeclastructCapture(
          `npx declastruct apply --plan ${rotatePlanFile}`,
        );
        return { plan, apply };
      });

      then(
        'plan reports UPDATE for both the secret and the plain value',
        () => {
          const summary = outcome.plan.changes
            .filter(
              (r: DeclastructChange) =>
                r.forResource.slug.includes('rotate') &&
                (r.forResource.class === 'DeclaredAwsSsmParameterSecure' ||
                  r.forResource.class === 'DeclaredAwsSsmParameterPlain'),
            )
            .map((r: DeclastructChange) => ({
              action: r.action,
              class: r.forResource.class,
            }))
            .sort((a, b) => a.class.localeCompare(b.class));
          expect(summary).toHaveLength(2);
          expect(summary.every((c) => c.action === 'UPDATE')).toBe(true);
          expect(summary).toMatchSnapshot();
        },
      );

      then('plan reports UPDATE for the plain value', () => {
        // isolates the Plain value-compare UPDATE decision (the twin `then` above snaps
        //   Plain+Secure together). reuses the SAME plan — no extra CLI call, no extra AWS
        //   resource — so the plain positive-UPDATE path has a dedicated, non-bundled snapshot.
        const plainOnly = outcome.plan.changes
          .filter(
            (r: DeclastructChange) =>
              r.forResource.slug.includes('rotate') &&
              r.forResource.class === 'DeclaredAwsSsmParameterPlain',
          )
          .map((r: DeclastructChange) => ({
            action: r.action,
            class: r.forResource.class,
          }));
        expect(plainOnly).toHaveLength(1);
        expect(plainOnly[0]!.action).toBe('UPDATE');
        expect(plainOnly).toMatchSnapshot();
      });

      then('apply succeeds — the value rotate is written', () => {
        expect(outcome.apply.failed).toBe(false);
      });

      afterAll(async () => {
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        await delParameter({ name: secureName }, provider.context);
        await delParameter({ name: plainName }, provider.context);
      });
    });

    when(
      'plan runs on a Plain resource declared at a SecureString name',
      () => {
        // the type-confusion guard — the scariest user-faced path. a Plain declared at a name that
        //   holds a SecureString would read the ciphertext as a value and let a later write
        //   DOWNGRADE the secret. the guard fires at PLAN time (getOneSsmParameterPlain), so the
        //   real `declastruct plan` itself fails loud. blackbox-via-contract, per
        //   rule.forbid.friction-hazards.
        const guardResourcesFile = join(
          __dirname,
          '.test',
          'assets',
          'resources.type-confusion-plain.ts',
        );
        const guardName =
          '/declastruct-acceptance/type-confusion/plain-at-secure';

        const outcome = useBeforeAll(async () => {
          const provider = await getDeclastructAwsProvider(
            {},
            { log: testLog },
          );
          // seed a SecureString at the name the Plain wish will claim
          await setParameter(
            {
              name: guardName,
              value: 'super-secret-value',
              type: 'SecureString',
              overwrite: true,
            },
            provider.context,
          );

          // plan MUST fail loud (the guard fires on the getOne read) — capture exit + output
          const guardPlanFile = join(testDir, 'plan.type-confusion-plain.json');
          const plan = execDeclastructCapture(
            `npx declastruct plan --wish ${guardResourcesFile} --into ${guardPlanFile}`,
          );
          return { plan };
        });

        then(
          'plan fails loud — a SecureString is never managed as a String',
          () => {
            expect(outcome.plan.failed).toBe(true);
            expect(outcome.plan.output).toContain(
              'is a SecureString, not a String',
            );
          },
        );

        then('the type-confusion (plain@secure) error matches snapshot', () => {
          expect(asGuardErrorSnapshot(outcome.plan.output)).toMatchSnapshot();
        });

        afterAll(async () => {
          const provider = await getDeclastructAwsProvider(
            {},
            { log: testLog },
          );
          await delParameter({ name: guardName }, provider.context);
        });
      },
    );

    when('plan runs on a Secure resource declared at a String name', () => {
      // the mirror direction — a Secure declared at a plaintext String name would misroute a
      //   non-secret into the write-only flow. the guard fires at PLAN time
      //   (getOneSsmParameterSecure), so the real `declastruct plan` itself fails loud.
      const guardResourcesFile = join(
        __dirname,
        '.test',
        'assets',
        'resources.type-confusion-secure.ts',
      );
      const guardName =
        '/declastruct-acceptance/type-confusion/secure-at-plain';

      const outcome = useBeforeAll(async () => {
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        // seed a plaintext String at the name the Secure wish will claim
        await setParameter(
          {
            name: guardName,
            value: 'not-a-secret',
            type: 'String',
            overwrite: true,
          },
          provider.context,
        );

        const guardPlanFile = join(testDir, 'plan.type-confusion-secure.json');
        const plan = execDeclastructCapture(
          `npx declastruct plan --wish ${guardResourcesFile} --into ${guardPlanFile}`,
        );
        return { plan };
      });

      then(
        'plan fails loud — a String is never managed as a SecureString',
        () => {
          expect(outcome.plan.failed).toBe(true);
          expect(outcome.plan.output).toContain(
            'is a String, not a SecureString',
          );
        },
      );

      then('the type-confusion (secure@plain) error matches snapshot', () => {
        expect(asGuardErrorSnapshot(outcome.plan.output)).toMatchSnapshot();
      });

      afterAll(async () => {
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        await delParameter({ name: guardName }, provider.context);
      });
    });

    when('reading cost explorer reports via DAO', () => {
      {
        /**
         * .what = reads each read-only cost report via its DAO and asserts a masked
         *   snapshot of the returned domain object (numbers masked, structure asserted)
         * .why = the vision prescribes a masked snapshot for these reports: the KEEP block
         *   above proves the resource plans idempotently, but only a real read proves the
         *   CAST — that GetCostAndUsage/Forecast/Rightsizing/SavingsPlans output maps to the
         *   declared shape. a cast that drops or renames a field, or flips a scalar to an
         *   array, trips the masked snapshot even though the live numbers are masked
         * .note = these are LIVE Cost Explorer reads ($0.01/request, cached); the forecast
         *   can DataUnavailable on a young/low-spend account. that is a legitimate "no
         *   forecast history yet" state, so the read degrades to an empty forecast (zero
         *   total, no points) via an allowlisted, log-loud tolerate — NOT a silent swallow
         *   (see getOneCostReportSpendForecast + isTolerableAwsCostReportError). so this
         *   masked-shape read holds on a young account too: it reads an empty forecast, not
         *   a throw. run UNCONDITIONALLY (the reports are first-class declared resources);
         *   the accepted per-run cost is the price of the committed masked baseline
         */
        const prep = useBeforeAll(async () => {
          const provider = await getDeclastructAwsProvider(
            {},
            { log: testLog },
          );
          return { context: provider.context };
        });

        then('observed-spend report reads + matches masked shape', async () => {
          const report =
            await DeclaredAwsCostReportSpendObservedDao.get.one.byUnique(
              {
                range: COST_REPORT_OBSERVED_RANGE,
                granularity: 'MONTHLY',
                groupBy: { dimension: 'SERVICE' },
                filter: null,
                metric: 'UnblendedCost',
              },
              prep.context,
            );
          expect(report).not.toBeNull();
          expect(asMaskedCostReportShape(report)).toMatchSnapshot();
        });

        then(
          'by-resource-spend report reads live (integration) + proves the populated group shape (masked)',
          async () => {
            // TWO assertions, because the by-resource read is opt-in-gated:
            //
            // (1) INTEGRATION — the LIVE read verifies the real Cost Explorer contract is
            //   reachable + returns a present (never-null) report. it needs the FREE
            //   resource-level-data-at-daily-granularity opt-in, which is CONSOLE-ONLY —
            //   declastruct cannot enable it (DeclaredAwsCostExplorerPreference.set fails loud
            //   with console guidance, per rule.forbid.plan-fail-on-apply-guided-prereq). so in
            //   CI/demo the opt-in is off and the live read DETERMINISTICALLY degrades to empty
            //   groups. a live snapshot of THIS read would therefore flip populated-vs-empty with
            //   the console toggle — non-deterministic, exactly what a snapshot must not capture.
            const live =
              await DeclaredAwsCostReportSpendObservedByResourceDao.get.one.byUnique(
                {
                  range: COST_REPORT_BY_RESOURCE_RANGE,
                  granularity: 'DAILY',
                  filter: {
                    dimension: 'SERVICE',
                    values: ['Amazon Elastic Compute Cloud - Compute'],
                  },
                  metric: 'UnblendedCost',
                },
                prep.context,
              );
            expect(live).not.toBeNull();

            // (2) CONTRACT SHAPE — prove the POPULATED group-by shape (`{cost:{amount,unit},
            //   keys}`) deterministically, via the same production cast the live read uses on a
            //   representative Cost Explorer response. this pins the real response shape (masked
            //   to placeholders) STABLY, regardless of the console opt-in — so a regression in
            //   the group-by shape trips the snapshot, on par with the peer observed-spend
            //   snapshot's masked-group coverage rather than an empty array.
            const representative: GetCostAndUsageWithResourcesCommandOutput = {
              $metadata: {},
              ResultsByTime: [
                {
                  TimePeriod: { Start: '2026-07-10', End: '2026-07-11' },
                  Estimated: true,
                  Groups: [
                    {
                      Keys: ['i-0aaa111'],
                      Metrics: {
                        UnblendedCost: { Amount: '0.5300', Unit: 'USD' },
                      },
                    },
                  ],
                },
              ],
            };
            const shaped = castIntoDeclaredAwsCostReportSpendObservedByResource(
              {
                unique: {
                  range: COST_REPORT_BY_RESOURCE_RANGE,
                  granularity: 'DAILY',
                  filter: {
                    dimension: 'SERVICE',
                    values: ['Amazon Elastic Compute Cloud - Compute'],
                  },
                  metric: 'UnblendedCost',
                },
                result: representative,
              },
            );
            expect(asMaskedCostReportShape(shaped)).toMatchSnapshot();
          },
        );

        then('forecast-spend report reads + matches masked shape', async () => {
          const report =
            await DeclaredAwsCostReportSpendForecastDao.get.one.byUnique(
              {
                range: COST_REPORT_FORECAST_RANGE,
                granularity: 'MONTHLY',
                metric: 'UnblendedCost',
                filter: null,
                predictionInterval: 80,
              },
              prep.context,
            );
          expect(report).not.toBeNull();
          expect(asMaskedCostReportShape(report)).toMatchSnapshot();
        });

        // de-scope note (#75): the rightsize + purchase-plan recommendation DAO-read
        //   assertions are temporarily commented out. their reads hit Cost Explorer limits
        //   that make CI non-deterministic — the purchase-plan read has a hard DAILY quota
        //   (ServiceQuotaExceededException) and the rightsize read varies with live account
        //   data (empty recommendations → masked-snapshot mismatch). restore both when the
        //   shared s3 cost-report cache lands (handoff.s3-cache) so a warm CI cache serves
        //   the reads without a live quota-bound call.
        //
        // then(
        //   'rightsize-recommendations report reads + matches masked shape',
        //   async () => {
        //     const report =
        //       await DeclaredAwsCostReportRecommendationsToRightsizeDao.get.one.byUnique(
        //         {
        //           service: 'AmazonEC2',
        //           recommendationTarget: 'SAME_INSTANCE_FAMILY',
        //           benefitsConsidered: true,
        //           filter: null,
        //         },
        //         prep.context,
        //       );
        //     expect(report).not.toBeNull();
        //     expect(asMaskedCostReportShape(report)).toMatchSnapshot();
        //   },
        // );
        //
        // then(
        //   'purchase-plan-recommendations report reads + matches masked shape',
        //   async () => {
        //     const report =
        //       await DeclaredAwsCostReportRecommendationsToPurchasePlanDao.get.one.byUnique(
        //         {
        //           savingsPlansType: 'COMPUTE_SP',
        //           termInYears: 'ONE_YEAR',
        //           paymentOption: 'NO_UPFRONT',
        //           lookbackDays: 'THIRTY_DAYS',
        //           accountScope: 'LINKED',
        //           filter: null,
        //         },
        //         prep.context,
        //       );
        //     expect(report).not.toBeNull();
        //     expect(asMaskedCostReportShape(report)).toMatchSnapshot();
        //   },
        // );
      }
    });

    when('the backup store has been applied via the declastruct CLI', () => {
      /**
       * .what = verifies the CLI apply above actually WROTE the backup store's four declared
       *   properties — access.public, versions (status + noncurrent expiry), multiparts.expire,
       *   and the objects sub-rule
       * .why = the KEEP block above proves the bucket PLANS idempotently, but a property stripped
       *   from BOTH operands (or never plumbed into the dobj) reads KEEP and passes every generic
       *   assertion. only a read-back proves the values landed — the one new assertion this wish
       *   owes (case=1, 1.vision acceptance table)
       * .note
       *   - the action under test is the CLI apply in the outer scope; the `getOneS3Bucket` below
       *     is the VERIFY phase, where an internal read is allowed (rule.require.acceptance.blackbox)
       *   - the backup store is a persistent acceptance resource (never torn down), so a live read
       *     is safe despite versions
       */
      // verify-phase read, shared across the assertions below
      const found = useBeforeAll(async () => {
        const provider = await getDeclastructAwsProvider({}, { log: testLog });
        const account = provider.context.aws.credentials.account;
        const name = `declastruct-acceptance-git-backup-${account}`;
        const bucket = await getOneS3Bucket(
          { by: { unique: { name } } },
          provider.context,
        );
        return { bucket };
      });

      then('the backup store exists after apply', () => {
        expect(found.bucket).not.toBeNull();
      });

      then('access.public reads back blocked (all four controls on)', () => {
        expect(found.bucket?.access.public).toEqual({
          acls: { block: true, ignore: true },
          policies: { block: true, restrict: true },
        });
      });

      then('versions reads back enabled with its noncurrent expiry', () => {
        expect(found.bucket?.lifecycle?.versions).toEqual({
          status: 'enabled',
          expire: { after: { days: 30 }, keep: null },
        });
      });

      then('multiparts expiry + objects sub-rule read back', () => {
        expect(found.bucket?.lifecycle?.multiparts).toEqual({
          expire: { days: 7 },
        });
        expect(found.bucket?.lifecycle?.objects).toEqual({
          expire: null,
          transitions: [],
        });
      });

      then('the read-back shape matches snapshot (account-masked)', () => {
        // the name carries the account id, so it is masked; every declared property is pinned
        expect({
          access: found.bucket?.access,
          lifecycle: found.bucket?.lifecycle,
          tags: found.bucket?.tags,
        }).toMatchSnapshot();
      });
    });

    when('log group reports are fetched after lambda invocation', () => {
      beforeAll(async () => {
        // invoke lambda to generate logs - use CLI to avoid Jest/AWS SDK dynamic import issues
        execSync(
          `aws lambda invoke --function-name ${lambdaName} --cli-binary-format raw-in-base64-out --payload '{"test":"acceptance"}' /dev/null`,
          { stdio: 'pipe', env: process.env },
        );
      });

      then('fetches log group reports with patterns and costs', async () => {
        /**
         * .what = validates log group reports contain actual data from AWS
         * .why = ensures CloudWatch Logs Insights and Metrics queries work and return real data
         */

        // setup: time range for reports (last 7 days)
        const logGroupReportRange = {
          since: asUniDateTime(startOfDay(subDays(new Date(), 7))),
          until: asUniDateTime(endOfDay(new Date())),
        };
        const logGroupName = `/aws/lambda/${lambdaName}`;

        // setup: get provider context for DAO calls
        const provider = await getDeclastructAwsProvider({}, { log: testLog });

        // CloudWatch Logs Insights indexes a freshly-invoked lambda's events with a lag,
        // and the IncomingBytes metric publishes on its own delay — a query fired the
        // instant after the beforeAll invoke can read 0 rows before the data settles, so a
        // single read flakes on the propagation window rather than on a real defect. poll
        // each report against the live source until it carries data (or a shared deadline
        // within the test timeout), so the assertion runs on the settled read — the same
        // eventual-consistency discipline the s3 lifecycle poll uses (rule.require.solve-at-cause).
        const pollForData = async <T>(input: {
          read: () => Promise<T>;
          until: (value: T) => boolean;
          deadline: number;
        }): Promise<T> => {
          const value = await input.read();
          if (input.until(value) || Date.now() >= input.deadline) return value;
          await new Promise((wake) => setTimeout(wake, 5000));
          return pollForData(input); // recurse until settled or deadline
        };
        const pollDeadline = Date.now() + 70000;

        // fetch pattern distribution report via DAO, polled until it carries events
        const patternReport = await pollForData({
          read: () =>
            DeclaredAwsCloudwatchLogGroupReportDistOfPatternDao.get.one.byUnique(
              {
                logGroups: [{ name: logGroupName }],
                range: logGroupReportRange,
                pattern: '@message',
                filter: null,
                limit: 100,
              },
              provider.context,
            ),
          until: (report) =>
            !!report &&
            (report.rows?.length ?? 0) > 0 &&
            (report.matchedEvents ?? 0) > 0,
          deadline: pollDeadline,
        });

        // verify pattern distribution report has data
        expect(patternReport).not.toBeNull();
        expect(patternReport!.rows).toBeDefined();
        expect(patternReport!.rows!.length).toBeGreaterThan(0);
        expect(patternReport!.matchedEvents).toBeGreaterThan(0);

        // fetch ingestion cost report via DAO, polled until metrics publish
        const costReport = await pollForData({
          read: () =>
            DeclaredAwsCloudwatchLogGroupReportCostOfIngestionDao.get.one.byUnique(
              {
                logGroupFilter: { names: [logGroupName] },
                range: logGroupReportRange,
              },
              provider.context,
            ),
          until: (report) =>
            !!report &&
            (report.rows?.length ?? 0) > 0 &&
            (report.totalIngestedBytes ?? 0) > 0 &&
            (report.totalEstimatedCostUsd ?? 0) > 0,
          deadline: pollDeadline,
        });

        // verify ingestion cost report has data
        expect(costReport).not.toBeNull();
        expect(costReport!.rows).toBeDefined();
        expect(costReport!.rows!.length).toBeGreaterThan(0);
        expect(costReport!.totalIngestedBytes).toBeGreaterThan(0);
        expect(costReport!.totalEstimatedCostUsd).toBeGreaterThan(0);
      });
    });

    when('verifying IAM access keys were purged via del()', () => {
      then('no access keys remain in account after apply', async () => {
        /**
         * .what = validates access keys were deleted by declastruct apply
         * .why = ensures the del() wrapper results in actual deletion
         * .note = resources.acceptance.ts wraps all keys with del() to mark for deletion
         */

        // get provider context
        const provider = await getDeclastructAwsProvider({}, { log: testLog });

        // verify no access keys remain
        const keysAfter = await getAllIamUserAccessKeys(
          { by: { account: { id: provider.context.aws.credentials.account } } },
          provider.context,
        );
        expect(keysAfter.length).toBe(0);
        console.log('all access keys purged successfully via del()');
      });
    });
  });
});
