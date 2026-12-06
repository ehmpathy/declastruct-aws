# F04 — the clamp is a unit test on aws-sdk-client-mock

- fork: real-infra only vs a deterministic unit clamp plus the real journey
- taken: both. `setEc2InstanceSession.test.ts` fakes `EC2Client` + `SSMClient` via `aws-sdk-client-mock`: `ConnectionLost` ×N then `Online`; and never `Online` for the bound. the journey integration asserts Online at return on a real wake
- why: the real race is time-dependent, so a real-only test may pass under the defect. the mock clamp is red-before / green-after on every run. precedent: `getOneEc2SshKeyAuthorizedByUnique.test.ts`, documented as the ci clamp
- rework: clean
- confidence: 85%. the unit needs fake timers or an injected poll interval to stay fast
- where: `src/domain.operations/ec2InstanceSession/`
- verdict: stands — vision approved 2026-12-06 with no objection, per S1
