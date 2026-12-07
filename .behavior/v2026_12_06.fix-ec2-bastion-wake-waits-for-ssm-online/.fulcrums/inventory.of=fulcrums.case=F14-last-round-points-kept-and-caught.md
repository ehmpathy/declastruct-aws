# F14 — last-round l3 points: kept as is, or caught as a dream

- rework: clean
- status: open, for the council
- confidence: 78%, since a hard per-read abort could be judged owed by the wish's bound

## the fork

the l3 lanes (3/3, exhausted) raised six blockers in the last round. fixed in this wish: throttle branch of the timeout hint, the wake log line, the resume probe, `retryTimes(0)`, the two new expiry snaps, the readme exclusion and assumption.

## kept as is, with a reason

- per-read abort deadline (`abortSignal`, `IsoDuration`, one deadline across the wake): the wish asks for a bounded wait, and the poll bound is wall-clock between reads with each read on the sdk client's own request bound. a hard abort per read is a larger change to three leaf reads; F10 and F01 record the shape. caught as a dream.
- ids for the guarantee and assumption: the repo has no `inventory.of=*` yet; a first inventory is a repo-wide step beyond this wish. the readme says both. caught as a dream.
- a box that reads `stopping` (the session status folds it into `stopped`, so `StartInstances` may fail): pre-dates this wish, and the consumer turns auto-pause on later. caught as a dream, to land before auto-pause.
- no opt-out for a box with no agent: the wish asks that `active` returns only once ssm is ready; the readme and the PR name the new grants.
- unrelated churn in the tree (package, lockfile, patch): from the prior commits (F12).
