# F15 — verification points in this wish's own files, kept as is with a reason

- fork: concede and rework each open 5.3 peer point in this wish's files, or keep a few with a reason and a clean cure named
- taken: concede and fix the points that are cheap and clean (the shouted acronyms, the stale vision output, the ask line, the snapshot of the agent status return); keep the rest, each for the reason below
- why, point by point:
  - the live journey is unproven (r4 blocker, r3 nitpick, r4 nitpick on the `absent` premise): the run needs a shell without the test skill's 420s bound. `ReadOnlyAccess` already grants the two ssm reads, so the iam apply is no precondition (a reviewer caught my earlier premise). the paved test skill cuts the run, and the direct `npx jest` call is not a paved command, so a retry would interrupt a human to ask for a run that creates real ec2 infra. the unit clamp proves the gate, and the handoff in `5.3.verification.yield.md` carries the exact command for the commander. no change of mine can close it
  - unit tests that mock aws sdk clients with `aws-sdk-client-mock` (r9 blocker.1): ten extant unit tests in this repo do the same (`getEc2Instance.test.ts`, `getRdsCluster.test.ts`, `getOneEc2InstanceId.test.ts`, and more), so it is this repo's practice for sdk-bound operations; the system under test, `setEc2InstanceSession`, is real. a move to injected fakes is a repo-wide rework, caught as a dream
  - the cache dir in `setSsmVpcTunnel.test.ts` (r9 blocker.2): the new case copies the file's three earlier cases, which make the same temp dir; the new case only adds module stubs so the run stops before the process spawns
  - the orphan sweep predicate and the `[t3]` time bound (r1 nitpicks, r4 nitpick): both are live-only journey details; a broader sweep and a call-count assertion are better shapes, but neither can be proven without the live run, so they ride with the handoff
  - orchestrators with no dedicated test (r2 nitpick.1): both run through real code in the 16 unit cases of `setEc2InstanceSession.test.ts`, with the sdk as the only stub
  - r3 husky blocker "placeholder out of scope": the reviewer retracted it in its own text (`restoreRuntimeState` is not in this repo)
- rework: clean — each kept point is a later test or a rename, none changes a contract
- confidence: 70%. a reviewer may weigh the mock rule over the repo precedent
- where: `.reviews/peer/5.3.verification._.review.i001.992b76add5fce34afc.r001` to `r009` givens and their takens
- verdict: open — the council rules
