# F11 — the renamed integration title and snapshot key are kept

- **fork**: the extant CLOSED integration test got a title that says what it proves, so its snapshot key moved with it
- **options**
  - (a) restore the old title and key: a smaller diff, and a title that no longer says what the test proves
  - (b) keep the new title: the snapshot body is unchanged, so no value is lost
- **taken**: (b). the diff of the snapshot shows a key change and no change of body
- **rework**: clean
- **confidence**: 90%
