# F07 — a throttle polls again, within the bound

- fork: every sdk error past the sdk's own retry surfaces at once vs a `ThrottlingException` counts as "status unknown" and polls again
- taken: allowlist `ThrottlingException` only; log it, poll again, the same `timeoutSeconds` bound applies. every other error surfaces untouched
- why: the sdk retries a throttle before it surfaces: 3 attempts in its standard mode (`@smithy/core` `DEFAULT_MAX_ATTEMPTS = 3`), and 8 attempts, adaptive, in this repo's shared client config (`getAwsClientConfig`), which the two ssm reads use. many ci jobs poll one account each 5s, so a throttle past those retries is rarer than at 3 attempts but still plausible, and it says naught about the agent. to fail the wake on it reopens the red ci job this work exists to close. the bound still caps the wait, so an api that throttles forever ends in the named `MalfunctionError`, with `agentStatusLast: "throttled"`
- rework: clean — one allowlisted catch inside the poll
- confidence: 70%. no measured throttle rate for `DescribeInstanceInformation` at this poll rate
- where: `getOneSsmSessionReadiness` (the allowlisted catch), read by `awaitSsmSessionReady`
- verdict: stands — vision approved 2026-12-06 with no objection, per S1
