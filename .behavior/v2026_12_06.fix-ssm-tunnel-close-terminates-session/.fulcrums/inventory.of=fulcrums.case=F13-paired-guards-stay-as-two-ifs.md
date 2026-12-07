# F13 — the paired session-id guards stay as two `if`s, never an `if`/`else`

- **fork**: `delSsmVpcTunnelProcess` ends a known session, or warns that it has none. a reviewer asked for one `if`/`else`
- **options**
  - (a) `if (ssmSessionId) { … } else { … }`
  - (b) two `if`s, one per condition, the warn first
- **taken**: (b). the repo rule `rule.forbid.else-branches` bans `else`; an `else` would trade a read cost for a rule breach. each guard names its own condition, and the two are not nested
- **rework**: clean
- **confidence**: 90%
