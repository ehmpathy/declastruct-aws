# F03 — no stale-Online guard

- fork: accept any `Online` vs accept `Online` only when its last heartbeat follows the instance's `LaunchTime`
- taken: accept any `Online`; no guard
- why: the guard rests on three unverified premises (a stopped agent stays `Online` until missed heartbeats; `LaunchTime` resets on start; the first heartbeat after start updates the timestamp at once). if the third is false, every wake waits to the bound and throws, which is worse than the race it guards. the case it covers, a stop→start inside one heartbeat, does not occur at a 30-minute auto-pause; only tests do it. so the guard buys a rare alterpath (c6) at the risk of the critipath (c1)
- rework: clean — one comparison inside the agent-status transformer, if c6 ever proves reachable
- confidence: 80% (that no guard is right)
- where: `awaitSsmSessionReady`
- verdict: reversed in self review `has-questioned-requirements`, from "guard" to "no guard"
