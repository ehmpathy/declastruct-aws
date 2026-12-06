# inventory.of=fulcrums

| case | title | rework | status | confidence |
|---|---|---|---|---|
| F1-published-package-declares-private-false | `"private"` value for a package that publishes to npm | clean | ruled: `false` | 100% |
| F2-aws-sdk-cycles-excluded-despite-prod-dep | exclude aws sdk v3 internal cycles from dpdm, a prod dep | clean | ruled: no exclude; upgrade cleared the cycles | 100% |
| F3-acceptance-strict-keyrack-kept | keep acceptance keyrack `strict`, ask a human for the tool key | clean | ruled: strict; key met by `@all` via rhachet patch | 100% |
| F4-repo-boot-refs-all | repo boot.yml: `say: []` for briefs + skills (50k → 894 tokens) | clean | ruled: paths-only boot stands | 100% |
| F5-acceptance-proven-in-scoped-batches | prove acceptance in five `--scope` batches, each under 420s, rather than one run | clean | best-guessed | 85% |
| F6-ci-oidc-role-points-at-demo-var | ci oidc role: workflows read the extant `DEMO` var, since the suites test the demo account | clean | proven: pr #148 run 1, 228 integration tests passed on the demo account | 95% |
| F8-reseeds-link-extant-issues-not-duplicates | a reseed whose defect an open upstream issue already names is dispatched by a link to it, not a duplicate issue | clean | best-guessed | 90% |
| F9-upstream-dispatch-covers-practice-bugs-not-repo-quirks | 3.2 threads: dispatch D1, D3, D9, D10 (defects upstream owns); D2, D4–D8, D11, D12 were this repo's own and are fixed in the pr | clean | best-guessed | 85% |
| F7-igw-race-cured-in-operation-not-retry | cure the igw read-after-attach race in `setVpcInternetGateway`, not via a restored suite-wide `jest.retryTimes` | clean | best-guessed | 88% |
