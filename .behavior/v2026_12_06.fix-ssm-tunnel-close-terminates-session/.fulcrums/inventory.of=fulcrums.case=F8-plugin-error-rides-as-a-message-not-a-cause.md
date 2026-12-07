# F8 — a plugin error rides as a message in the verdict, not as a cause

- **fork**: the readiness watch can carry the plugin's `error` event as a `cause`, or reduce it to a message in the FAILED reason
- **options**
  - (a) carry the error as a cause on the verdict
  - (b) put the message in the reason; keep the plugin's stderr in the tunnel log
- **taken**: (b). the verdict is a plain value, not a thrown error, so it has no cause slot until `setSsmVpcTunnel` throws it; there the `logPath` in the metadata leads to the full stderr. a cause would repeat the message in the header
- **rework**: clean
- **confidence**: 75%
