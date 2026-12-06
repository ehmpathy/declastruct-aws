# F05 — the readme gains an iam section

- fork: a line under example.2 vs a new `## iam` section
- taken: a new section after example.2 that lists what a session and a vpc tunnel need: `ec2:DescribeInstances`, `ec2:StartInstances`, `ec2:StopInstances`, `ssm:StartSession`, and the new `ssm:DescribeInstanceInformation`
- why: issue #145 cites "the readme's iam section"; `readme.md` has none (headings at lines 1-462). a consumer bumps the version and needs one place to read the grant delta
- rework: clean — prose only
- confidence: 90%
- where: `readme.md`
- verdict: stands — vision approved 2026-12-06 with no objection, per S1
