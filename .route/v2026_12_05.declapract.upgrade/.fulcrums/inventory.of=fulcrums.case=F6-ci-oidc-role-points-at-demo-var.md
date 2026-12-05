# F6 — ci oidc role points at the demo var

## .fork

the upgrade set `creds-aws-role-arn: ${{ vars.CREDS_CICD_AWS_PREP_OIDC_ROLE_ARN }}` in `test.yml` and `publish.yml`. this repo defines no such var; it defines `CREDS_CICD_AWS_DEMO_OIDC_ROLE_ARN`. main hardcoded `arn:aws:iam::805192865516:role/ehmpathy-demo-oidc`.
- workflow side: point both files at `vars.CREDS_CICD_AWS_DEMO_OIDC_ROLE_ARN`
- repo side: add a `CREDS_CICD_AWS_PREP_OIDC_ROLE_ARN` var whose value is the demo role arn
- repo side, prep account: aim ci at a prep account the suites have never run against

## .taken (at 3.3)

workflow side: `vars.CREDS_CICD_AWS_DEMO_OIDC_ROLE_ARN`.

## .why

the suites test against the demo account: main's green run (#132) assumed `ehmpathy-demo-oidc` in account 805192865516, and the repo's own provision tree is `provision/aws.auth/account=demo/`. a var named `PREP` whose value is a demo arn would lie in its name; a prep account would change what the suites test. the workflow fix needs no human action and no secret.

## .rework

clean: one line in each of two workflow files. caveat: a future declapract apply may rewrite the line to the `PREP` var again; the 3.4 reflection reports that as a practice gap (the template should let a repo name its account).

## .confidence

85%. the account evidence is strong; the open question is whether the director prefers to keep the template's var name and set the var on the repo side.

## .where

`.github/workflows/test.yml`, `.github/workflows/publish.yml`

## .verdict

proven at 3.3: pr #148 run 1 assumed the demo role; 228 integration tests and the acceptance shard passed against the demo account. the director confirmed the workflow-side fix stands (seed S6).
