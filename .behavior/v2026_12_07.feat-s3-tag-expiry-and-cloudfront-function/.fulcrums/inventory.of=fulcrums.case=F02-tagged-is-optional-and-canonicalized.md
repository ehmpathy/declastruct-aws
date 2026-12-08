# F02 — `tagged` is optional in the written type, canonicalized to `[]`

## .the fork
- (a) a required `tagged: [...]`. every extant declaration fails to compile until it adds `tagged: []`
- (b) an optional `tagged?: [...]` that the `DeclaredAwsS3BucketLifecycleObjects` constructor canonicalizes to `[]`

## .taken — (b)
- the wish bounds the work to backwards compatibility. a compile break is a semver-major break for every consumer
- `rule.forbid.undefined-attributes` forbids an undefined attribute on a domain object. (b) honors it on the INSTANCE: after construction `tagged` is always present
- precedent for constructor canonicalization: `DeclaredAwsS3BucketAccess` collapses `public: 'blocked'` there, because both the desired object and the cast's read-back pass through the constructor
- ⇒ absent and `[]` serialize identically, so an extant declaration plans KEEP

## .rework — clean
- to make it required later is a one-line type change plus a major bump

## .confidence — 75%, why not higher
- it trades a stated rule for a wish bound; the commander may prefer the major bump

## .where
- `DeclaredAwsS3BucketLifecycleObjects` (interface + constructor)

## .verdict
- open
