# F03 — owned rule ids: `declastruct-lifecycle` plus `declastruct-lifecycle.tagged.<hash12>`

## .the fork
- (a) a readable id per tagged rule: `declastruct-lifecycle.tagged.publish-state=dropped`
- (b) a hashed id per tagged rule: `declastruct-lifecycle.tagged.<first 12 hex of sha256(sorted tag pairs)>`
- (c) an index id: `declastruct-lifecycle.tagged.0`

## .taken — (b)
- aws caps a rule id at 255 chars, while a tag key may run to 128 and a value to 256. (a) overflows on legal input
- (c) depends on order: a reorder in the declaration would rename every rule
- (b) is deterministic, bounded, and independent of order. the rule's `Filter` still shows the tags in the console
- ownership = `id === 'declastruct-lifecycle' || id.startsWith('declastruct-lifecycle.')`. every other id stays foreign and still fails loud

## .rework — dirty
- once released, these ids sit on live buckets. a later change of scheme would make the old rules read as foreign, and every bucket would need a hand cleanup

## .confidence — 80%, why not higher
- (a) with a hash fallback past 255 chars is a defensible middle path

## .where
- `declastructLifecycleRuleId.ts`, `getBucketLifecycleOwnership.ts`

## .verdict
- open. the one dirty fulcrum: settle it before release
