# F16 — the group kill keeps the cached pid as is, with no identity check

- **fork**: `killProcessGroup` signals `-pid` from the cache. a reviewer asks for a pgid and start-time fingerprint in the cache, checked before any kill, since a recycled pid could hit an unrelated group
- **options**
  - (a) add an identity fingerprint to the cache and a transformer that checks it before the kill
  - (b) keep the kill on the cached pid, as the close did before this change, and catch the work as a dream
- **taken**: (b). the exposure is not new: the prior close killed the same cached pid. a cache shape change reaches the open, the readers, and every consumer of the cache file, which the bound ("touch only the tunnel close path") rules out
- **rework**: dirty (a cache shape change ripples into the open path and prior-version caches)
- **confidence**: 80%
- **dream**: `.dream/v2026_12_07.followup.ssm-tunnel-close-hazards.md`
