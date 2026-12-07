# F16 — the root auth apply runs `--env prod`

- fork: `rhx provision.declastruct` takes `--env test|prep|prod|camp`, and the root admin creds sit at keyrack env `sudo`, which ghlitch does not take. with `--auth via-ambient` the env picks no creds, so the choice is which gate applies: `prod` (the prod-write gate covers the org account) vs `test` (no gate)
- taken: root → `--env prod`; demo → `--env test`
- why: the org account owns sso, scps, and account creation, the highest-blast iam in the estate; a gate there is the safe default. no `aws.auth` wish reads `STAGE`, so the env changes naught else. demo's admin creds live at keyrack env `test`, so `test` is its true name
- rework: clean — one flag value in the runbooks and `rule.require.env-skills-then-ghlitch-declastruct`
- confidence: 75% at the call; measured since. the prod gate (`provision.uses --env prod`) passes plan with no grant and spends one quota grant on apply (`1 → 0 left, re-locked`)
- where: `provision/aws.auth/readme.md`, `account=.root/readme.md`, `account=.root/bootstrap.md`, `howto.add-test-permissions`, `howto.dogfood-aws-resources`, `rule.require.env-skills-then-ghlitch-declastruct`
- verdict: resolved — the commander ran root at `--env prod`; the gate spent one grant on apply, and the update landed (applied 1, 11 KEEP)
