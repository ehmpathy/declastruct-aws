# S9 — dispatch every reseed upstream, reply per thread, then release

## .said

director: the commander approved https://github.com/ehmpathy/declastruct-aws/pull/148 ("sweet") with three review threads, each a condition before release. (1) https://github.com/ehmpathy/declastruct-aws/pull/148#discussion_r4819063788 "plz ensure all are dispatched": dispatch every .dream reseed upstream (rhx git.tree.dreams.seed), reply in that thread with each issue url. (2+3) https://github.com/ehmpathy/declastruct-aws/pull/148#discussion_r4819067470 and #discussion_r4819069517: each defect in 3.2.reflect.test.defects is dispatched upstream, not fixed here; reply in each thread with the issue url per defect. then release it yourself: rhx git.release --into prod --apply, and watch it to the npm publish. two fix trees stack on this branch, so tell me the release version once it lands.

## .settled

- the commander approved pr #148; three review threads are each a condition before release
- every `.dream` reseed dispatches upstream via `rhx git.tree.dreams.seed`; the reply in thread r4819063788 lists each issue url
- each 3.2 defect dispatches upstream, never fixed in this pr; threads r4819067470 and r4819069517 each get the issue url per defect
- then release: `rhx git.release --into prod --apply`, watched to the npm publish
- report the release version once it lands; two fix trees stack on this branch

## .landed

| stone | artifact |
|---|---|
| post-route | upstream issues, three thread replies, the release |
