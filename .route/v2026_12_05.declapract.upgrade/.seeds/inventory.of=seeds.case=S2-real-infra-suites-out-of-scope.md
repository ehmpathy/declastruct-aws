# S2 — real-infra suites out of scope

## .said

the five slow aws suites are outside this route: they predate it and ci skips them. record that in the blocker file and pass 3.1. ec2InstanceSession.journey runs in the #145 tree.

## .settled

- `sdks.integration`, `ec2InstanceSession.journey`, `ec2SshKeyAuthorized.integration`, `getOneEc2InstanceId.integration`, `ssmSshTunnel.journey` are outside this route
- reason: their length predates the upgrade, and ci skips them
- `ec2InstanceSession.journey` is exercised in the #145 tree

## .landed

| stone | artifact |
|---|---|
| 3.1 | `blocker/3.1.repair.test.defects.md`, `3.1.repair.test.defects.yield.md` |
