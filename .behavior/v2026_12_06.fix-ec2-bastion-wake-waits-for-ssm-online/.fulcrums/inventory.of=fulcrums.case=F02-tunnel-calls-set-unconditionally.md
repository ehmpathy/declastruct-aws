# F02 — the tunnel always calls set

- fork: keep `if (bastionSession?.status !== 'active') await setEc2InstanceSession(...)` in `setSsmVpcTunnel.ts:118-126` vs call set unconditionally
- taken: unconditional call; drop the pre-read
- why: a mid-boot box reads `active`, so the guard skips set, so the new wait never runs on the issue's second bullet. set is idempotent; the guard exists only to skip work set already skips (`rule.require.fewer-paths-via-idempotency`)
- rework: clean — one call site
- confidence: 85%. extends the issue's shape, which placed the mid-boot wait only inside set
- where: `src/domain.operations/ssmVpcTunnel/setSsmVpcTunnel.ts`
- verdict: stands — vision approved 2026-12-06 with no objection, per S1
