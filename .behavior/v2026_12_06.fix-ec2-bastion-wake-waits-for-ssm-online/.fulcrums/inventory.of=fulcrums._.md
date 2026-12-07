# inventory.of=fulcrums

| case | title | rework | status | confidence |
|---|---|---|---|---|
| F01-wait-bound-300s-not-120s | the ssm wait bound is 300s, not the issue's 120s | clean | stands, per S1 | 75% |
| F02-tunnel-calls-set-unconditionally | the tunnel drops its `!== active` pre-check and always calls set | clean | stands, per S1 | 85% |
| F03-stale-online-guard-via-launch-time | no stale-Online guard; any `Online` counts (reversed in self review) | clean | stands, per S1 | 80% |
| F04-clamp-via-sdk-client-mock | the red/green clamp is a unit test on `aws-sdk-client-mock` | clean | stands, per S1 | 85% |
| F05-new-readme-iam-section | the readme gains an `## iam` section; none exists | clean | stands, per S1 | 90% |
| F06-get-stays-an-ec2-read | `getEc2InstanceSession` stays an ec2 read; no ssm call on plan | clean | stands, per S1 | 75% |
| F08-gate-on-online-and-session-connected | the wait gates on `Online` **and** `GetConnectionStatus: connected`; flagged for the wisher | clean | stands, per S1 | 60% |
| F07-throttle-polls-again-within-the-bound | a `ThrottlingException` polls again under the same bound; all else surfaces | clean | stands, per S1 | 70% |
| F10-own-poll-loop-not-awaitStableReads | the wait keeps its own 5s poll loop; the extant `awaitStableReads` polls on a fixed 1s with no progress hook | clean | best-guessed, flagged | 60% |
| F09-keep-test-side-ssm-retries-for-now | two real-infra tests keep their own ssm-ready retry loops until the 5.3 journey proves the gate; a dream retires them | clean | best-guessed, awaits 5.3 | 80% |
| F11-dispute-igw-read-decode-friction-as-out-of-scope | the peer blocker on the igw read in `setVpcInternetGateway.ts` is disputed as an earlier commit's code; a dream carries the fix | clean | open, council rules | 85% |
| F12-branch-carries-three-prior-commits | the branch has three commits beyond main that are not this wish (a 673-file bump among them); owned by #148; history left untouched, flagged to the commander | clean | open, flagged | 70% |
| F13-three-in-wish-points-kept-as-is | three peer points in this wish's slice are kept with a reason: an empty placeholder blocker, the unset-status read, the live-only sdk snapshot | clean | open, council rules | 75% |
| F15-verification-points-kept-in-this-wish | 5.3 peer points in this wish's own files kept with a reason: the live journey run, sdk-client mocks in unit tests, live-only journey details | clean | open, council rules | 70% |
| F16-root-apply-env-is-prod | the root auth apply runs `rhx provision.declastruct --env prod --auth via-ambient`, so ghlitch's prod-write gate covers the org account; demo runs `--env test` | clean | resolved, the gate spends one grant on apply | 75% |
