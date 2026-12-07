# F10 — the real aws path of the close is proven by one clamp, not by a file per operation

- **fork**: `delSession` and the failed-open close can each get a real-aws integration file, or share the clamp in `setSsmVpcTunnel.integration.test.ts` and prove the failure paths with a mocked client
- **options**
  - (a) one integration file per operation
  - (b) one clamp that runs the real close on a real session, plus unit tests with a mocked client for the paths real aws cannot be asked to produce on demand (a denied grant, a fault, a bad credential)
- **taken**: (b). a second integration file would repeat the same two calls (terminate a live session, terminate it again). the sdk builds its own client, so no fake can be injected; the mock is named in a header `.note` of each test. the wire from the open into the failed-open close is proven by `setSsmVpcTunnel.open.test.ts`
- **rework**: clean (add a file)
- **confidence**: 85%
