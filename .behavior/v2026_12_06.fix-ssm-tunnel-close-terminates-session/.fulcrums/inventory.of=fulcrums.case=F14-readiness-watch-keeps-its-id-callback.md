# F14 — the readiness watch keeps its session-id callback

- **fork**: `getOneSsmPluginReadiness` is a `get*` that also calls `onSsmSessionId`, which writes the cache. a reviewer calls that a mix of grains
- **options**
  - (a) the watch returns the id only at the end, and the caller writes the cache after: the id is lost when the process dies before the end
  - (b) the watch calls an injected callback as soon as the plugin prints the id: the write itself belongs to the caller; the watch only says when
- **taken**: (b). the id must reach disk the moment the plugin prints it, since a plugin that is killed mid-open would otherwise leave a session no close can find. the callback is injected, so the watch performs no write; a `.note` in the operation says so. `get` names the verdict it returns
- **rework**: dirty (the cache write moves into the caller, and the early-write guarantee leaves with it)
- **confidence**: 80%
