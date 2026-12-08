# F07 — a tagged subset declares `expire` only

## .the fork
- (a) `{ tags, expire }`, where `expire` is a required `IsoDurationInDays`
- (b) `{ tags, expire, transitions }`, a full objects block per subset

## .taken — (a)
- both the wish and the precedent (`app-storefronts-web s3.static.tf:64-80`) need expiry alone
- a required, non-null `expire` makes an actionless tagged entry untypeable (`rule.prefer.prevent-over-correct`, rung 1)

## .rework — clean
- `transitions` can be added later as an optional key

## .confidence — 90%

## .where
- `DeclaredAwsS3BucketLifecycleObjectsTagged`

## .verdict
- open
