# F1 — an ended session answers with a ValidationException

- **fork**: which aws answer means "already ended"? the issue reports a `ValidationException` whose message says the session is no longer valid. the api reference lists only `InternalServerError` and is silent on a repeat terminate; a repeat may also return 200
- **taken**: treat a 200, and a `ValidationException` whose message names the session as invalid, as success; all else fails loud
- **rework**: clean. one predicate in the communicator
- **confidence**: 75%, since the docs are silent and the issue's read is one observation
- **where**: `sdkSsmSession.delSession`
- **verdict**: confirmed by the integration clamp (`setSsmVpcTunnel.integration.test.ts` [t2], 2026-12-07). a repeat terminate of a real ended session answers a `ValidationException` whose message reads "Session is not in a valid …"; a 200 was not observed. the predicate `isSsmSessionEndedError` narrowed to that answer alone, and the close on the ended session returned CLOSED
