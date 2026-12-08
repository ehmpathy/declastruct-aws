# inventory.of=fulcrums

| case | title | rework | status | confidence |
|---|---|---|---|---|
| F01-tagged-expiry-shape-is-objects-tagged | `lifecycle.objects.tagged: [{ tags, expire }]` | clean | open | 80% |
| F02-tagged-is-optional-and-canonicalized | `tagged?` optional in the written type, canonicalized to `[]` in the constructor | clean | open | 75% |
| F03-owned-rule-id-is-prefix-plus-tag-hash | owned ids = `declastruct-lifecycle` + `declastruct-lifecycle.tagged.<hash12>` | dirty | open | 80% |
| F04-cloudfront-function-always-publishes | the dobj declares the LIVE stage; set always publishes; a DEVELOPMENT-only function reads absent | clean | open | 85% |
| F05-cloudfront-function-tags-deferred | no `tags` on `DeclaredAwsCloudfrontFunction` in this release | clean | open | 75% |
| F06-object-ownership-declined | the nice-to-have is declined, caught as a dream | clean | open | 85% |
| F07-tagged-subset-carries-expire-only | a tagged subset declares `expire` only, no transitions | clean | open | 90% |
| F08-dead-tagged-expiry-is-refused | a tagged `expire` ≥ `objects.expire` is refused at plan | clean | open | 80% |
