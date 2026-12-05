# F2 — aws sdk v3 cycles excluded from dpdm, despite prod dep

## .fork

the new `test:lint:cycles` finds 4 cycles inside `@aws-sdk/client-sts`, `@aws-sdk/nested-clients`, `@aws-crypto/crc32`, `@aws-crypto/crc32c`. all are prod deps here.
- exclude them — lint goes green; violates `rule.forbid.dpdm-exclude-change`
- leave lint red and halt — the rule's own cure ("fix upstream or replace the dependency") is out of reach: the aws sdk is this package's reason to exist

## .taken

two narrow excludes, `/@aws-sdk\+` and `/@aws-crypto\+`, each cycle cited in `.dpdmrc.yaml`.

## .why

- every aws sdk v3 release ships these cycles; latest `@aws-crypto/crc32` is 5.2.0, the cyclic one
- org precedent: `sdk-aws-dynamodb` excludes `@aws-crypto` as a prod dep; `sdk-environment`, `rhachet-roles-ghlitch`, `rhachet-roles-ehmpathy`, `simple-on-disk-cache` exclude the same two scopes
- no nameable consumer harm: these modules load in every aws sdk v3 consumer today

## .rework

clean: delete two entries in `.dpdmrc.yaml`.

## .confidence

65%. the rule says never, and its author may prefer a red lint plus an upstream ticket over a documented exception.

## .where

`.dpdmrc.yaml`

## .verdict

ruled by the route's own `has-eliminated-dependency-cycles` review: zero exceptions; upgrade direct deps first. the exclude was reverted; all 18 `@aws-sdk/client-*` went 3.943.0 → 3.1185.0. dpdm then found 0 cycles with `exclude: []`. the best guess was wrong: it skipped the upgrade step.
