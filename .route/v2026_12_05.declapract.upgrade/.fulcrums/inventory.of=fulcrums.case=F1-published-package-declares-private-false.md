# F1 — published package declares `"private": false`

## .fork

the upgrade's `implicit-package-privacy` fix set `"private": true` in package.json. two paths:
- keep `true` — repo provisions private, and `npm publish` refuses
- set `false` — repo provisions public, and `npm publish` works as before

## .taken

`"private": false`, to apply in a repair stone.

## .why

- declastruct-aws publishes to npm: `.publish-npm.yml` runs `npm publish --access public`, and the repo is at v1.13.1
- the practice readme (`provision-github/best-practice/.declapract.readme.md`) says a package published to npm declares `"private": false`, by hand, when its owner is ready
- `true` would break the next release with EPRIVATE

## .rework

clean: one boolean in package.json. no caller depends on it.

## .confidence

85%. the practice sets `false` only by the owner's hand, on purpose. the owner may want to confirm public visibility of the repo itself, since the same key drives the github provision.

## .where

`package.json:5`

## .verdict

ruled by the director: `"private": false`, since the package publishes to npm (seed S3). applied in `package.json`.
