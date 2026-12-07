# F6 — the clamp splits at the grain each half is observable

- **fork**: the issue's clamp opens a whole tunnel, then closes it. a full open needs an rds cluster; this repo's test account has none, and the extant integration test covers CLOSED only
- **options**
  - (a) provision an rds cluster for one test: cost and upkeep out of proportion to a close fix
  - (b) mock `spawn` and the aws calls in a unit test: proves only the mock
  - (c) split: a real session + real close in integration; the open's id capture through a stream fake in a unit test
- **taken**: (c). the defect (no `TerminateSession`) is fully observable at the session grain with real aws; the capture is a pure parse over a stream
- **gap**: the wire-up of capture inside the real open runs in no test in this repo. a consumer with a cluster (the peer org) exercises it
- **narrowed in execution**: the integration clamp spawns the real plugin and reads its id through `getOneSsmPluginReadiness`, so the capture is proven against real plugin output (id `botocore-session-<epoch>-<suffix>`). only the line in `setSsmVpcTunnel` that hands its spawn to that operation stays unexercised here
- **rework**: clean
- **confidence**: 80%
