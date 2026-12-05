# S5 — engines node twenty

## .said

engines: set node >=20 to match the sdk bump, and name it in the release notes.

## .settled

- `engines.node` is `>=20.0.0`, the floor the aws sdk 3.1185 sets
- the release notes name the node floor as a consumer-faced change

## .landed

| stone | artifact |
|---|---|
| 3.1 | `package.json` |
| release | awaited: the commit body flags the node floor so release-please carries it |
