# F06 — s3 object ownership controls are declined in this release

## .the fork
- (a) add `access.ownership` now
- (b) decline, and catch it as a dream

## .taken — (b)
- the wish admits it only "if it costs little". it does not:
  - backwards compatibility needs an absent `ownership` on an extant declaration to plan KEEP
  - the read-back always returns a concrete value (`BucketOwnerEnforced` | `BucketOwnerPreferred` | `ObjectWriter`)
  - so absent must canonicalize to SOME value. `BucketOwnerEnforced` matches new buckets but flips an adopted legacy bucket at apply, which can break a writer that depends on ACLs. that violates the compat bound
  - the alternative is an "unmanaged" value the cast cannot express without the desired object as input, which would be a new pattern for this repo
- caught: `.dream/v2026_12_07.feature.s3-bucket-object-ownership.md`

## .rework — clean

## .confidence — 85%

## .where
- `DeclaredAwsS3BucketAccess`

## .verdict
- open
