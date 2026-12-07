# F18 — `getOneSsmVpcTunnel` keeps its own cache read

- **fork**: `getOneSsmVpcTunnel` reads the cache with a presence check and a bare `JSON.parse`. the new `getOneVpcTunnelCache` could serve it too
- **options**
  - (a) migrate the reader now: one cache reader for open, close, and read
  - (b) leave the reader, and catch the migration as a dream
- **taken**: (b). the reader is a read path outside the tunnel close; a migration changes how a corrupt cache reads there (a thrown error where it reads as absent today), a behavior change no wish line asks for
- **evidence**: `getOneSsmVpcTunnel.test.ts` ("negative path: corrupted cache file") pins `toBeInstanceOf(SyntaxError)` for a corrupt cache, so the migration breaks a test that names the reader's contract; a change of that contract is the wisher's call
- **rework**: clean
- **confidence**: 85%
- **dream**: `.dream/v2026_12_07.followup.ssm-tunnel-close-hazards.md`
