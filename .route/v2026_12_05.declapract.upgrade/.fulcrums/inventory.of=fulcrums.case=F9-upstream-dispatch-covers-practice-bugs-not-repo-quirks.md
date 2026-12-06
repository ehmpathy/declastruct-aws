# F9 — upstream dispatch covers the practice bugs, not the repo quirks

## .the fork

threads r4819067470 + r4819069517 sit on `3.2.reflect.test.defects.yield.md` line 20, the practice-bugs section, and ask that each defect be dispatched upstream, not fixed here.
- (a) one upstream issue per defect, D1–D12
- (b) issues for the four defects an upstream owns (D1, D9, D10 declapract; D3 helpful-errors); the eight repo quirks stay as they are, fixed in this pr

## .taken, why

(b). 3.2 classed D2, D4–D8, D11, D12 as this repo's own: a stale pin, a test ref, a resnap of upstream text, a public package's `private: false`. no upstream defect exists to report, and their fixes are what makes this pr build. the threads anchor on the practice-bugs section.

## .rework, why clean

an issue per quirk is one `radio.task.push` each; no code moves.

## .confidence, why not higher

85%. "each defect" could read as all twelve; the reply names the eight and why, so the commander can redirect.

## .where

threads r4819067470, r4819069517; `3.2.reflect.test.defects.yield.md`
