# rule.require.env-skills-then-ghlitch-declastruct

## .what

a provision plan or apply is two kinds of command, and no third:

1. **an `.env` skill** writes each gitignored `.env` from the caller's creds, read off live aws
   - `rhx aws.auth.root.env --mode apply` → `provision/aws.auth/account=.root/.env`
   - `rhx aws.auth.demo.env --mode apply` → `provision/aws.auth/account=demo/.env`
2. **ghlitch runs declastruct**: `rhx provision.declastruct --wish <path> --plan <path> --env <env> --auth via-ambient --mode plan|apply`

```bash
use.ehmpathy.demo --owner admin
rhx aws.auth.demo.env --mode apply
source provision/aws.auth/account=demo/.env
rhx provision.declastruct --wish provision/aws.auth/account=demo/resources.ts --plan provision/aws.auth/account=demo/.temp/plan.json --env test --auth via-ambient --mode plan
rhx provision.declastruct --wish provision/aws.auth/account=demo/resources.ts --plan provision/aws.auth/account=demo/.temp/plan.json --env test --auth via-ambient --mode apply
```

## .why

- **no hand step.** a value an operator reads and pastes carries a quote or a typo into a trust
  principal, and the break shows only at runtime. a skill that reads it off live aws cannot
- **one path.** ghlitch owns plan, apply, the creds mode, and the prod-write gate for every repo. a
  repo skill that wraps `declastruct plan` or `declastruct apply` is a twin of it, and twins drift
- **the `.env` skill stays read-only against aws.** it never applies, so it is safe for any caller

## .the env per account

| account | `--env` | why |
|---|---|---|
| demo | `test` | the demo admin creds live at keyrack env `test` |
| .root | `prod` | the org account sits behind ghlitch's prod-write gate |

`--auth via-ambient` uses the admin session `use.ehmpathy.<account> --owner admin` opened; no
`aws.auth` wish reads `STAGE`, so `--env` only picks the gate.

## .forbidden

- a repo skill that runs `declastruct plan` or `declastruct apply` (e.g. a `*.plan` or `*.apply` wrapper)
- a runbook that runs `npx declastruct plan|apply` by hand for a provision ghlitch covers
- a runbook step that copies a value into an `.env` by hand when a live read can supply it
  - the one exception: a value that does not exist in aws yet (the first apply of a resource);
    the `.env.example` says so

## .enforcement

- a repo skill that plans or applies declastruct = blocker
- a hand `npx declastruct` apply or a hand `.env` fill in a runbook where a skill covers it = blocker

## .see also

- `provision/aws.auth/readme.md` — the auth provision overview
- `howto.reapply-demo-oidc-role` · `howto.add-test-permissions` · `howto.dogfood-aws-resources`
