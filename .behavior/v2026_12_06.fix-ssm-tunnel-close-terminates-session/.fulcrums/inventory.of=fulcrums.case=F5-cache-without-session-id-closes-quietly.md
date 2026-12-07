# F5 — a cache with no session id closes with a log line

- **fork**: a cache of `{ pid, tunnel }` (a prior version, or a plugin dead before its id line): throw, or close what is closable and log
- **taken**: close and log at `warn`. the cache is valid for the version that wrote it; a throw would strand every tunnel open across the upgrade
- **shape**: `sessionId: string | null` on `VpcTunnelCacheFile`, null until the id line arrives; a prior-version file parses with it absent and is read as null
- **rework**: clean
- **confidence**: 90%
