# F06 — getEc2InstanceSession stays an ec2 read

- fork: get reads `active` from ec2 alone (today) vs get reads `active` only once the ssm agent is Online
- taken: get stays an ec2 read
- why: a get that calls ssm makes every declastruct plan of a session need `ssm:DescribeInstanceInformation`, and gives `active` a sense of "usable" that `stopped`/`hibernated` do not share. the one critipath that trusted get's `active` (the tunnel) no longer trusts it (F02). the cost: a bare apply of the session on a mid-boot box returns before Online (a3)
- rework: clean — a get-side check lands in one transformer and the dao
- confidence: 75%
- where: `getEc2InstanceSession.ts`, `DeclaredAwsEc2InstanceSessionDao.ts`
- verdict: stands — vision approved 2026-12-06 with no objection, per S1
