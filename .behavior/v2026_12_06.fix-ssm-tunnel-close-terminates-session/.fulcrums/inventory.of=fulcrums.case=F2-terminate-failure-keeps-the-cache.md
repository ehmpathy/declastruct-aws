# F2 — a failed terminate keeps the cache

- **fork**: on access denied or a 5xx, (a) throw and keep the cache, or (b) kill the plugin, drop the cache, and warn
- **taken**: (a). the cache is the only record of the session id; drop it and the leak becomes unrecoverable, which is the defect this wish removes. a retry converges
- **cost**: the local plugin lives on until the retry. on a ci runner the runner's exit ends it anyway
- **rework**: clean. the order of three calls
- **confidence**: 80%, since a caller could prefer the local port freed at once
- **where**: the close orchestrator in `setSsmVpcTunnel`
