# F4 — repo boot.yml refs all briefs and skills

## .fork

the upgrade added `.agent/repo=.this/role=any/boot.yml` with a 5k budget and no `say` allowlist, so all 65 repo briefs and 26 skill headers booted: 50,083 tokens.
- `say: []` for both — every brief and skill stays addressable by path; none boots whole
- curate an allowlist of the few repo rules worth an always-on cue (e.g. `rule.always.keep-the-cicd-role-in-sync-with-the-tests`)
- raise the budget

## .taken

`say: []` for briefs and skills → 894 tokens (18% of budget).

## .why

the file's own header names this as the first cure ("demote a say glob to ref"); it loses no content, only the always-on load.

## .rework

clean: add a `say:` allowlist of chosen briefs.

## .confidence

75%. which repo rules deserve an always-on cue is a curation call for the human.

## .where

`.agent/repo=.this/role=any/boot.yml`

## .verdict

ruled by the director: paths-only boot stands (seed S3).
