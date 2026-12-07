# F20 — the terminate deadline, the first-write guard, and the edge-cell tests ride the dream

- **fork**: round 5 asked for a deadline on the terminate call, a guard on the first cache write of an open, and open-path tests for cells c13, c15, c22, c23, and c24
- **options**
  - (a) add all of them in this change
  - (b) add the cells that guard a defect this change introduced (c18, c19, c20, the compare-before-delete, the atomic write, the id probes), and catch the rest as a dream
- **taken**: (b). the deadline and the first-write guard are hazards of the open and of the sdk call that the wish does not name, and the prior close had neither; a deadline test needs a stalled client the mock cannot give. the edge cells each reach a branch the unit tests of the small pieces already cover (`getOneSsmPluginReadiness` cases 1-7, `killProcessGroup`), so a new open-path test adds a wire proof for each, which a follow-up can add
- **rework**: clean
- **confidence**: 75%
- **dream**: `.dream/v2026_12_07.followup.ssm-tunnel-close-hazards.md`
