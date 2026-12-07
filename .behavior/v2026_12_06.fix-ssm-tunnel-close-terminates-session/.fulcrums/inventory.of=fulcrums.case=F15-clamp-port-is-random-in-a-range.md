# F15 — the clamp picks a random port in a range, with no availability probe

- **fork**: the integration clamp binds a local port for the plugin. it can probe for a free port first, or pick at random from a range
- **options**
  - (a) probe a free port: a race remains between the probe and the plugin's bind
  - (b) pick at random from 29000 to 29799: no other test or tool of this repo uses the range, and a taken port fails loud when the plugin cannot bind
- **taken**: (b). a probe adds an operation and keeps the same race; a taken port ends the run with the plugin's bind error read from its output
- **rework**: clean
- **confidence**: 85%
