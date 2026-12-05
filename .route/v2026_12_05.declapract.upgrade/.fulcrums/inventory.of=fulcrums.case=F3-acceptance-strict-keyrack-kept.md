# F3 — acceptance keyrack stays strict; a human sets the tool key

## .fork

acceptance globalSetup sources keyrack `strict` and stops on `ehmpathy.test.OPENROUTER_API_KEY`, a key the mechanic role declares for its own tools.
- switch acceptance to `lenient` — suite runs; an absent aws key would then fail deep in a test, not at setup
- drop the mechanic extends — strips the mechanic's keys from every env
- keep strict; a human sets the key

## .taken

keep strict; ask a human to run `rhx keyrack set --owner ehmpath --key OPENROUTER_API_KEY --env test`.

## .why

- strict fails fast on an absent aws key, which the acceptance suite needs
- `lenient` or a dropped extends would quiet the failure while its cause stands
- the cause is upstream: a role's tool key merges into the repo test manifest (dream caught)

## .rework

clean: one keyrack set by a human, or a one-word mode change if the human prefers lenient.

## .confidence

80%. the human may judge the tool key out of place in test and prefer an upstream fix first.

## .where

`jest.acceptance.prepare.ts:48`; `.agent/repo=ehmpathy/role=mechanic/keyrack.yml` `env.test`

## .verdict

ruled by the director: strict stays (seed S1). no key set: `patches/rhachet@1.55.1.patch` lets `@all.test.OPENROUTER_API_KEY` meet the `ehmpathy.test` demand until rhachet#913 ships. acceptance 51/51 under strict.
