# F3 — the open's failure paths use the same close

- **fork**: limit the fix to `status: 'CLOSED'`, or also route the stale reopen (`setSsmVpcTunnel.ts:110-114`) and the unhealthy open (`:235-241`) through it
- **taken**: all three. each one ends a tunnel by SIGTERM today, so each leaks a session; the unhealthy open leaks with no cache left to close later
- **bound check**: all three live in `setSsmVpcTunnel`, the tunnel close path of declastruct-aws. no consumer and no #145 code is touched
- **rework**: clean. two call sites revert to the extant kill
- **confidence**: 85%, since the issue names only the explicit close
