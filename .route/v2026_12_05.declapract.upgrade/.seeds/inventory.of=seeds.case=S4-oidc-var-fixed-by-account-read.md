# S4 — oidc var fixed by account read

## .said

the OIDC var mismatch: read which aws account the suites test against, then make ci green at 3.3; say which side you fixed.

## .settled

- the side to fix (workflow var name vs repo var) follows from which aws account the suites test against
- ci green is the bar; the report names the side fixed

## .landed

| stone | artifact |
|---|---|
| 3.3 | `.github/workflows/test.yml`, `.github/workflows/publish.yml` — workflow side, `vars.CREDS_CICD_AWS_DEMO_OIDC_ROLE_ARN` (C1, F6) |
