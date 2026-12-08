# F04 — the cloudfront function declares its LIVE stage; set always publishes

## .the fork
- (a) declare LIVE only. set writes DEVELOPMENT and then publishes; get reads LIVE
- (b) a `stage: 'development' | 'live'` field, so a consumer can stage code and not publish it
- (c) two dobjs, one per stage

## .taken — (a)
- the wish says "published to LIVE". only LIVE serves traffic and can attach to a distribution
- a function that exists only in DEVELOPMENT reads as absent, so the plan says CREATE and set adopts it (update, then publish). the route stays idempotent
- a console edit to DEVELOPMENT that was never published does not drift the plan, since only LIVE serves

## .rework — clean
- a `stage` field can be added later, with `'live'` as its default

## .confidence — 85%

## .where
- `getOneCloudfrontFunction`, `setCloudfrontFunction`

## .verdict
- open
