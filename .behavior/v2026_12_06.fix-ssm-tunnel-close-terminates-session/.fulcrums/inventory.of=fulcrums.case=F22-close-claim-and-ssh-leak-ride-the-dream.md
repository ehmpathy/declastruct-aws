# F22 — a claim by rename for the close, and the leak of the ssh tunnel, ride the dream

- **fork**: the compare-before-delete leaves a window between the compare and the removal where a concurrent open can write its cache. a reviewer asks for a claim by atomic rename at the start of the close, or a per-tunnel lockfile. the same review asks to keep `killProcessGroup` private to the close path and to log the ssh tunnel (`setSsmSshTunnel`, six raw `process.kill` sites) as a follow-up
- **options**
  - (a) claim the cache by rename at the close's start, restore it on a failed terminate, and add a lockfile for two opens
  - (b) keep the compare-before-delete, which narrows the window from the length of a network call to a read and a removal, and catch the claim and the ssh tunnel as a dream
- **taken**: (b). a claim by rename changes what a failed terminate leaves on disk (the cache moves and must move back), and a lockfile adds a second concurrency design with its own stale-lock case; the prior close had no guard at all. the ssh tunnel is another resource outside the wish's bound
- **rework**: dirty (a claim changes the failure behavior every close test pins)
- **confidence**: 70%
- **dream**: `.dream/v2026_12_07.followup.ssm-tunnel-close-hazards.md`
