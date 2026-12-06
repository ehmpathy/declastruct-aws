# F13 — three peer points in this wish's slice are kept as they are

- fork: change code for each, or keep the line with a reason
- taken: keep the line on three, each with a reason; every other in-wish point is fixed
- points:
  - r1 blocker.1: the entry is an empty placeholder (rule, locations and snippet all blank), so no rule is named and no code is cited. no repair is possible
  - r7 nitpick.1: `getOneAgentStatus` reads a listed box with an unset ping status as `absent`. the aws contract sets that field on every listed instance, and either read keeps the wait on its poll, so no caller can act on the distinction
  - r9 nitpick.4: a masked snapshot of the `getOneAgentStatus` return needs a live box to record the first time, and the integration file is local-only. the `[t3]` and `[t4]` cases assert both variants (`Online`, `absent`) explicitly, and 5.3 runs them on live infra
- round 3 adds four more, same reason (each is a design choice the route records, or needs the live run of 5.3):
  - i003 r1 nitpick.1: the vision names the consumer orgs (ahbode, ghlitch) because the wish and #145 name them; they are the work's real consumers, not pseudonyms
  - i003 r8 nitpick.1 and nitpick.2: the journey is the designated arbiter for F08/a9 and the `absent` read, gated out of ci on purpose, and 5.3 runs it
  - i003 r8 nitpick.3: the down-dependency message is checked by a text match; its two grant-gap and throttle siblings are snapped, and this one keeps the match since its text is the sdk error's own
- rework: clean — each is a small later change
- confidence: 75%. the snapshot one is the likeliest to flip once 5.3 has a live run to record
- where: `.reviews/peer/*i002*r001*`, `*r007*`, `*r009*` reports; `src/access/sdks/sdkSsmSession/getOneAgentStatus.ts`, `src/access/sdks/sdks.integration.test.ts`
- verdict: open — council rules
