# F7 — the caller's note rides inside the sdk's error message

- **fork**: `delSession` can take an opaque `failNote` and append it to every failure message, or the caller can catch and re-wrap the sdk's error with its own text
- **options**
  - (a) re-wrap in the caller: the sdk stays free of caller text
  - (b) `failNote` input, appended as `; <failNote>`: the sdk knows no cache, the message carries the note once
- **taken**: (b). the first build used (a); a helpful-errors `.message` already carries its class header and its metadata JSON, so the re-wrap printed both twice. the doubled header was seen in a snapshot of that build, then removed. a `.note` in `delSession.ts` records the reason
- **rework**: clean (swap the input for a re-wrap, one file each side)
- **confidence**: 85%
