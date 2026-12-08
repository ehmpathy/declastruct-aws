# F08 — a tagged expiry that can never fire is refused

## .the fork
- (a) accept a tagged `expire` ≥ `objects.expire`, and let aws apply the earliest expiry
- (b) refuse it at plan, and name both fields and both fixes

## .taken — (b)
- aws applies the earliest expiry, so the whole-bucket rule deletes every object, tagged or not, before the tagged rule is ever reached
- the entry is dead config, and its likely author intent ("tagged objects keep 30 days") is the opposite of what aws does
- a refusal with both fixes named is cheaper than the surprise (`rule.forbid.surprises`, `rule.prefer.prevent-over-correct` rung 3)

## .rework — clean
- to remove the check later is one deletion

## .confidence — 80%, why not higher
- a refusal of a harmless-but-dead entry may read as overzealous. a softer notice is the alternative, but this repo has no warn channel at plan

## .where
- `asS3BucketLifecycleParams` (beside the extant day-bound asserts)

## .verdict
- open
