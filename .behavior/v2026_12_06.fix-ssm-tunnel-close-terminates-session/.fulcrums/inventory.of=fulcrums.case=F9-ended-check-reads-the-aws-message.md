# F9 — the ended-session check reads the aws message text

- **fork**: aws answers a repeat terminate with a `ValidationException` whose text says the session is not in a valid status for the call, and no code names an ended session. the check can match the text, or treat every `ValidationException` as ended
- **options**
  - (a) match name and text: a drift in aws's text reads as malformed
  - (b) every `ValidationException` is ended: a malformed id would read as a success, and the leak returns quietly
- **taken**: (a). a drift fails loud with the fix named ("remove the cache file"); it never turns into a quiet leak. the integration clamp [t2] reads the real message on every run, so the suite catches a drift. a `.note` in `isSsmSessionEndedError.ts` records both
- **rework**: clean
- **confidence**: 90%
