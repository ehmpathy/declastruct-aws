# F01 — the tagged-expiry shape is `lifecycle.objects.tagged`

## .the fork
- (a) `objects.rules: [{ filter: { tags }, expire }]` — the issue's first idea
- (b) a `filter` beside `objects.expire` — the issue's second idea
- (c) `objects.tagged: [{ tags, expire }]`

## .taken — (c)
- (b) is not possible. one filter would scope the whole-bucket rule, which also carries `multiparts.expire`, and aws refuses `AbortIncompleteMultipartUpload` in a rule with a tag filter (s3 user guide, intro-lifecycle-rules). it would also scope `transitions` to the tag
- (c) over (a): `tagged` names the subset in domain words ("objects tagged X expire after 30 days"). `rules` and `filter` are aws mechanism words, and `rules` reads as though the whole-bucket rule were one of them
- it sits under `objects`, the subject F16 already names for current-object expiry

## .rework — clean
- a rename of one key before release, with no ripple to callers

## .confidence — 80%, why not higher
- the name is a taste call, and the commander owns the dobj conventions

## .where
- `DeclaredAwsS3BucketLifecycleObjects`

## .verdict
- open
