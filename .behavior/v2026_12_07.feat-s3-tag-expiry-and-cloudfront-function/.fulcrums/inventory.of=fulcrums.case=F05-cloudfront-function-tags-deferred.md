# F05 — no `tags` on `DeclaredAwsCloudfrontFunction` in this release

## .the fork
- (a) carry `tags: DeclaredAwsTags | null`, like the s3 bucket and the sns topic
- (b) leave tags out

## .taken — (b)
- the wish lists name, runtime, code, and comment. nobody has asked for tags
- tags would add a third reconcile path (ListTagsForResource / TagResource / UntagResource on the cloudfront client), and CreateFunction documents a tag-conflict failure mode
- `rule.prefer.wet-over-dry`: add tags when a consumer asks

## .rework — clean
- a later field would be `tags?`, the same pattern as F02

## .confidence — 75%, why not higher
- `rule.require.symmetry-with-peer-resources` asks for peer field shapes, and most taggable peers carry `tags`

## .where
- `DeclaredAwsCloudfrontFunction`

## .verdict
- open
