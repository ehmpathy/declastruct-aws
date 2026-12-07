# F4 — signal the plugin's process group

- **fork**: keep `process.kill(cache.pid)`, or signal `-cache.pid` with a fallback to the pid, as `setSsmSshTunnel.ts:48-57` does
- **taken**: the group. the tunnel spawns `detached: true`, so the `session-manager-plugin` child that binds the port sits in the group, and a pid-only kill can orphan it
- **rework**: clean. one call
- **confidence**: 90%. the peer's comment is a read of the same spawn shape, not a vpc-tunnel measurement
