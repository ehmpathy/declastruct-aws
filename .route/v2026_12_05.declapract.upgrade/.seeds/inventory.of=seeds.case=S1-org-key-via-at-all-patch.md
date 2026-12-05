# S1 — org key via @all patch

## .said

no keyrack set. app-marketplace-web hit this same strict-load block and cured it: @all.test.OPENROUTER_API_KEY satisfies the org demand via a pnpm patch, patches/rhachet@1.53.0.patch, until ehmpathy/rhachet#913 ships. read that patch, carry the same patch for your rhachet version, keep strict load (F3: strict, as you lean), run acceptance.

## .settled

- the org demand `ehmpathy.test.OPENROUTER_API_KEY` is met by the extant `@all.test.OPENROUTER_API_KEY`; no new key is set
- the cure is a pnpm patch of rhachet, kept until rhachet#913 ships
- acceptance keyrack stays `strict` (F3)

## .landed

| stone | artifact |
|---|---|
| 3.1 | `patches/rhachet@1.55.1.patch`, `package.json` `pnpm.patchedDependencies` |
