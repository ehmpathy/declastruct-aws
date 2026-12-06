# F5 — acceptance proven in scoped batches

## .fork

the one acceptance file (`declastruct.acceptance.test.ts`, 51 tests) runs ~10 declastruct passes over ~70 real aws resources. locally each resource read costs ~1.5s, so one run passes the 420s `git.repo.test` bound (cut at 420s, mid-file).
- prove it in `--scope name://…` batches, each under the bound; the resources persist across runs, so each `when` stands alone
- split the file into several acceptance files so each fits
- widen the bound — forbidden

## .taken

five scoped batches: plan (14, 107s) · apply (4, 260s) · re-plan (10, 113s) · secrets, errors, reports, backup, purge (21, 133s) · plain-at-secure (2, 32s). 51 of 51 pass.

## .why

ci runs the whole job in 3m31s on main (install + build included), so the suite fits where it runs; the local gap is round-trip latency to aws, not a defect of this upgrade. a file split changes test structure outside the route's scope.

## .rework

clean: split the file per `when` cluster in a later route.

## .confidence

85%. no local baseline on main proves the per-resource latency predates the aws sdk bump; ci on this branch will show it.

## .where

`src/contract/sdks/declastruct.acceptance.test.ts`

## .verdict

open.
