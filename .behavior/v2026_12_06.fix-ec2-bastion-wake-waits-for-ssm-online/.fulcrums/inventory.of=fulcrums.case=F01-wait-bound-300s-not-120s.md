# F01 — the ssm wait bound is 300s, not the issue's 120s

- fork: 120s (issue #145 shape) vs 300s
- taken: 300s
- why: the repo's own hibernate-resume journey (`ec2InstanceSession.journey.integration.test.ts:466`) budgets 300s for Online; bastions may hibernate (readme example.4). the wait exits on Online, so a longer bound costs time only on the failure path, while a short bound turns a slow resume into the red ci job this work exists to remove
- rework: clean — one constant
- confidence: 75%. neither 120 nor 300 is a measured p99 of agent check-in; the 300 is a budget, not a stat
- where: `setEc2InstanceSession` → `awaitSsmSessionReady({ timeoutSeconds })`
- verdict: stands — vision approved 2026-12-06 with no objection, per S1
