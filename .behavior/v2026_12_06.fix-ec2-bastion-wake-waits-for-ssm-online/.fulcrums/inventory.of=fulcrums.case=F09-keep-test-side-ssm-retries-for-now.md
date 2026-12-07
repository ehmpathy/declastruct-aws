# F09 — keep the two test-side ssm-ready retries for now

- fork: retire the ssh journey's `execSsmCommand` loop and the acceptance seed's push retry in this change, since the wake now waits for the same signal, vs keep both until the journey proves the first session lands
- taken: keep both, and catch a dream to retire them
- why: both tests run only on real infra, so none of the three can run in this worktree. the loops are the net under the one case the gate may miss (a9: a fresh `Online` beside a stale `connected` after a hibernate resume). to remove the net before the 5.3 journey tests the gate trades a known net for an unproven one. the cost of keep: each loop would absorb a regression of the wake, so it hides a defect that a single attempt would show
- rework: clean — each retirement is a loop deleted in one test file; no caller depends on either loop
- confidence: 80%
- where: `ssmSshTunnel.journey.integration.test.ts:320-349`, `declastruct.acceptance.test.ts:298-315`; the dream is `.dream/v2026_12_06.cleanup.retire-test-side-ssm-ready-retries.md`
- verdict: best-guessed, awaits the 5.3 journey run
