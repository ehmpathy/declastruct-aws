# howto.dogfood-aws-resources

## .what

we dogfood aws resources via `provision/*` when they require root/management account access.

## .why

some aws resources require management account credentials that are impossible to use in ci:
- organization service control policies (scps)
- organization account creation
- sso user/permission set management
- cross-account trust setup

integration and acceptance tests run against demo account credentials. management account operations cannot be tested there.

## .how

declare resources in `provision/aws.auth/account=.root/resources.*.ts`:

```bash
# authenticate as root admin
use.ehmpathy.root --owner admin

# write .env off live aws (read-only; never overwrites other values), then source it
rhx aws.auth.root.env --mode apply
source provision/aws.auth/account=.root/.env

# plan, then apply, via ghlitch
rhx provision.declastruct --wish provision/aws.auth/account=.root/resources.ts --plan provision/aws.auth/account=.root/.temp/plan.json --env prod --auth via-ambient --mode plan
rhx provision.declastruct --wish provision/aws.auth/account=.root/resources.ts --plan provision/aws.auth/account=.root/.temp/plan.json --env prod --auth via-ambient --mode apply
```

the pattern is fixed: `rule.require.env-skills-then-ghlitch-declastruct`.

this serves as real-world verification that the resource types work correctly.

see `provision/aws.auth/readme.md` for full documentation on auth setup and keyrack credentials.

## .when

use this pattern when:
- resource requires management account (organizations api)
- resource requires identity center admin
- integration tests would need credentials we cannot provision in ci

## .note

- scps: `resources.root.account.ts`
- sso users/permissions: `resources.admin.sso.ts`, `resources.demo.sso.ts`
- organization/accounts: `resources.demo.account.ts`
