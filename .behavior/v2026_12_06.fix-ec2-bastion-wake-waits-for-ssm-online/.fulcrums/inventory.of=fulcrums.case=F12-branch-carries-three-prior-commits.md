# F12 — the branch carries three prior commits that are not this wish

- fork: ship the pr with the branch as found (three commits beyond `origin/main` that are not the ssm wait) vs ask for a rebase onto a clean branch so the pr carries only this wish
- taken: leave the history untouched, and flag it to the commander
- why: `origin/main..HEAD` has three commits: `581b10b fix(practs): bump to latest best` (673 files), `faa54ce cont(vpc): await igw attachment before read-back`, and `332c329 cont(route): land the upgrade route for review`. none is this wish. a history rewrite is not mine to take: the commits may be wanted in the same pr, and a rewrite of a shared branch is a release-side act
- cost seen: the commit-since-main scope of the review lanes grows to 733 files, so eight of nine level-1 lanes overflow the context window (83% of 1M tokens) and end in `constraint`. the cause is the scope; the cure at the cause is a guard edit that cuts the practs bump (needs the mutate grant, which a human gives with `rhx route.mutate grant allow`) or a rebase that drops the three commits
- lever spent in the meantime: `rhx route.guard.partition --for review --peer @all` with 12 partitions, a vertical `ssm-wake` slice for this wish and 11 that cover the rest; plan checked 653 files, 0 unclaimed, the largest partition is about 44% of the window. it is a workaround of the symptom, so the cost stays: every lane now also grades the unrelated bump, and a point against code that is not this wish needs a dispute (F11 is the first)
- rework: clean — a rebase that drops three commits is one command for the commander; the guard edit is one glob
- confidence: 70%. the three commits may be on purpose, as one pr that lands the upgrade first
- where: `git log origin/main..HEAD`; the review lanes' `.reviews/peer/` givens
- owner of the three commits: ehmpathy/declastruct-aws#148, where they are reviewed. every peer concern whose code sits in those commits is disputed here (`--as disputed --why` this entry); a concern in this wish's own files is conceded and fixed
- drop rule: if the guard grant or the #148 merge lands first, the other disputes drop and 5.1 re-arrives on the narrowed scope
- verdict: resolved — ehmpathy/declastruct-aws#148 merged into main, and the branch was rebased onto `origin/main` with each prior commit dropped; the pr diff now has only this wish
