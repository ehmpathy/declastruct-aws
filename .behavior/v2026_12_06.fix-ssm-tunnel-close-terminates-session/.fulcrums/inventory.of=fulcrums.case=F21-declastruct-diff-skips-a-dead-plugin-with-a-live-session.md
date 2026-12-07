# F21 — a declastruct apply may skip the close of a dead plugin that left a live session

- **fork**: `getOneSsmVpcTunnel` answers `CLOSED` when the cached pid is dead or the port is unhealthy. a declastruct apply that desires `CLOSED` sees no diff and may never call `setSsmVpcTunnel`, so a dead plugin's live session lives on until its idle timeout. a reviewer asks that the reader answer otherwise while the cache names a session
- **options**
  - (a) change the reader: answer with a status that triggers the close while the cache names an id
  - (b) leave the reader, and catch the gap as a dream with a note for the director
- **taken**: (b). the reader's `CLOSED` answer is what every consumer of the dao reads for "no tunnel is up", so a change reaches the open flow of each consumer; no third status exists on the resource, and an answer of `OPEN` for a dead pid breaks the idempotent open. the close path the wish names (an explicit close of a tunnel, a stale reopen, a failed open) all reach the close. a dead plugin still closes at the next open (`setSsmVpcTunnel.open.test.ts` [t7]). unverified: whether a declastruct apply skips the set at equal status, which a run of the real contract would settle
- **rework**: dirty (a reader change ripples into the dao contract of every consumer)
- **confidence**: 60%
- **dream**: `.dream/v2026_12_07.followup.ssm-tunnel-close-hazards.md`
