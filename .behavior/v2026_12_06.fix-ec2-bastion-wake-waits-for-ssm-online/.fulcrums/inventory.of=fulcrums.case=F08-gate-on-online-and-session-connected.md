# F08 — gate on Online and on session connected

- fork: `PingStatus: Online` alone (the wish's words) vs `Online` **and** `GetConnectionStatus: connected`
- taken: both, read in one poll
- why: the goal is "the first `start-session` lands". each signal alone has a known hole:
  - `Online` is the documented precondition for Run Command (`SendCommand`), per the repo's own journey note (`ec2InstanceSession.journey.integration.test.ts:23-30`); no read here shows it also implies Session Manager readiness
  - `GetConnectionStatus` is the api aws documents for "ready to receive Session Manager connections" (`GetConnectionStatusCommand.d.ts:27-28`), and `TargetNotConnected` is the error it predicts (`errors.d.ts:1961-1968`); but the same journey note records a stale `connected` after hibernation
  - together they narrow the hole to one case. `connected` rules out a box registered but not yet session-ready (a7). `Online` rules out a stale `connected` while the agent is still down (a8). left open: a fresh `Online` beside a still-stale `connected` after a hibernate resume (a9), unobserved; the journey's first-session-after-resume check decides it
- risk to the critipath: low. `connected` reads true on a live box (`sdks.integration.test.ts:341-344`), so the extra gate adds wait only while the box is not session-ready
- cost: one more api call per poll, and a second grant, `ssm:GetConnectionStatus`, in the readme
- rework: clean — drop one read from the poll
- confidence: 60%. the gap it closes (Online, not yet session-ready) is plausible, not observed
- where: `awaitSsmSessionReady`, via the extant `sdkSsmSession.getOneSessionHealth`
- verdict: stands — vision approved 2026-12-06 with no objection, per S1. the residual a9 case is decided by the journey in 5.3
