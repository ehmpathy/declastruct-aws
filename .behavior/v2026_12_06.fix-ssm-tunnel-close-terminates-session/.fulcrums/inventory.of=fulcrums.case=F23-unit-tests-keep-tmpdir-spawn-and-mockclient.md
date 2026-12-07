# F23 — the close's unit tests keep real tmpdir files, real spawned pids, and mockClient

- **fork**: a reviewer argues that a `.test.ts` that touches the filesystem, spawns a process, or mocks the ssm client is an integration test, and asks to rename five test files, split the communicator tests out, and drop `mockClient`
- **options**
  - (a) rename the cache, close, and open tests to `.integration.test.ts`, and inject a fake fs and a fake ssm client
  - (b) keep the grain the tests have, since the extant suite on main already uses tmpdir cache files and seven extant unit tests use `mockClient`; the real aws path is proven by the integration clamp (F10)
- **taken**: (b). a rename of five files and an injected fs is a re-layout of the test tree for every neighbor, outside the wish's bound (the close path). the unit tests here follow the extant convention on main; a tmpdir under the os is isolated and deterministic, not a remote boundary
- **rework**: clean (a rename is a mechanical move; no behavior changes)
- **confidence**: 65%, since the rule reads strictly and the extant convention may be the one a maintainer wants changed
- **dream**: `.dream/v2026_12_07.followup.ssm-tunnel-close-hazards.md`
