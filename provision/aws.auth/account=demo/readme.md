# aws.auth / account=demo

provisions auth resources in the demo account.

## resources

- `resources.oidc.ts` — github oidc provider + role for cicd
- `resources.reach.ts` — a role a collaborator's grove box assumes ⇒ **`readme.reach.md`**
- `resources.ts` — aggregates all above

## prereqs

1. demo account must exist (provision `account=.root` first)
2. store aws profile in keyrack (see `../readme.md` keyrack section)
3. 🔴 **`.env` filled and sourced** — `resources.reach.ts` reads its trust principal from two env
   vars, and the throw gates **every** apply here, reach-related or not. `rhx aws.auth.demo.env`
   writes it off the live role. see `readme.reach.md`

## apply

⚠️ **one shell session, all steps.** `resources.ts` does not call `keyrack.source()` — it reads the
admin session step 1 opens (`--auth via-ambient`) and the vars step 3 exports.

```bash
# 1. authenticate
use.ehmpathy.demo --owner admin

# 2. write the reach's caller identity into .env, off the live role (read-only; never overwrites)
rhx aws.auth.demo.env --mode apply

# 3. supply it
source provision/aws.auth/account=demo/.env

# 4. plan, then apply, via ghlitch
rhx provision.declastruct --wish provision/aws.auth/account=demo/resources.ts --plan provision/aws.auth/account=demo/.temp/plan.json --env test --auth via-ambient --mode plan
rhx provision.declastruct --wish provision/aws.auth/account=demo/resources.ts --plan provision/aws.auth/account=demo/.temp/plan.json --env test --auth via-ambient --mode apply
```

a read-only plan for a reviewer is one call: `rhx aws.auth.demo.plan`. it never applies, and writes
its own `.temp/plan.readonly.json`, which the apply above never reads.

⚠️ apply re-plans and refuses a plan file that differs from its fresh plan ("plan drifted"). so
apply only a plan made in the same shell, with the same creds and `.env`: the steps above.

### what to check in the plan

| check | expect |
|---|---|
| 🔴 a change to `demoPermissionsPolicy` | **TWO** `UPDATE` rows, one per consumer role. ONE alone means the apply was partial |
| 🔴 `ehmpathy-demo-oidc`'s trust policy | **exactly one** statement. a second means the reach leaked into cicd's identity |
| a **re-plan**, no source change | all `KEEP` |
| 🔴 the reach role's **trust principal** | see `readme.reach.md` — the shell supplied it, so this read is its only review |

## permissions

both roles here read `demoPermissionsPolicy` from `../resources.common.ts`, and the sso permission
set reads it too — **three consumers**, applied by **two** provisions:

1. apply `account=.root` (updates the sso permission set)
2. apply `account=demo` (updates the oidc role **and** the reach role)

⚠️ see `hazard.local-green-cicd-red.oidc-role-not-reapplied` — re-apply one target and forget the
other and you get local-green / cicd-red on an action the shared policy already grants.
