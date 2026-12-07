# F12 — a partial close reports CLOSED and warns

- **fork**: a cache from a prior version has no session id, so the close can only stop the local plugin. the close can report CLOSED with a warn, or report a new status
- **options**
  - (a) a new status such as `CLOSED_PARTIAL`: honest, and it widens the public contract
  - (b) CLOSED plus a warn that names the cache path and pid: the desired status is true (plugin stopped, cache gone), and the gap rides as a log line
- **taken**: (b). the gap is not a status of the tunnel. only a cache from a prior version reaches this path, and it ends as those caches are replaced. the warn is pinned by a snapshot ([t4]); a `.note` in `delSsmVpcTunnelProcess.ts` records the call
- **rework**: clean
- **confidence**: 80%
