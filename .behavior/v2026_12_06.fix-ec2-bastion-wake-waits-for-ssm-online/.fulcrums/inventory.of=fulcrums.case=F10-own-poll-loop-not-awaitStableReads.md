# F10 — the wait keeps its own poll loop, not awaitStableReads

- fork: base the wait on the extant `awaitStableReads` (reuse; one poll mechanism in the repo) vs a loop of its own in `awaitSsmSessionReady` (the vision's cadence)
- taken: a loop of its own
- why: `awaitStableReads` fits the job (a read, a predicate, a deadline, an `onTimeout` error), but it polls on a fixed `sleep(1000)` with no hook for a per-poll progress line. the approved vision polls each 5s and logs a line per poll. at 1s the wait makes 5 times the ssm calls, which is the throttle risk F07 allowlists, and a log line per second. a poll-interval input would be a new required input on an internal contract (`rule.forbid.undefined-inputs`) and would ripple into its 4 product callers and their tests, so it is not a clean change to add to this one. the cost: two poll loops in the repo
- rework: clean — the loop is replaced by one `awaitStableReads` call, with `onTimeout` that returns the same `MalfunctionError`; the 5s cadence and the per-poll log are what would change
- confidence: 60%. the 5s cadence is a choice of this route, not a measured need; if the commander prefers one poll mechanism, the swap is one file
- where: `awaitSsmSessionReady.ts`; the extant mechanism is `src/domain.operations/awaitStableReads.ts`
- verdict: best-guessed, flagged for the commander
