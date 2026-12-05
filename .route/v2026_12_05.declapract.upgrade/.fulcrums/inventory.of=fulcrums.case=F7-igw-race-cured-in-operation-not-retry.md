# F7 — igw race cured in the operation, not via a restored retry

## .the fork

ci run 1 failed one integration test: `setVpcInternetGateway` read its new gateway back before ec2 showed the attachment. main hid this with `jest.retryTimes(2)` in `jest.integration.env.ts`; the template drops it.
- (a) restore `jest.retryTimes(2)` in the env file — one line, covers every transient aws stall
- (b) cure the race in the operation — the set awaits a visible attachment before its read-back

## .taken, why

(b). the retry hides a real defect: any caller of `setVpcInternetGateway` (a declastruct apply, not only the test) can hit the same race and fail. a retry in the test env fixes the test, never the product. the env file is template-owned, so a local edit drifts from the practice on every upgrade.

## .rework, why clean

revert to (a) is one line in `jest.integration.env.ts`; the operation fix stays correct either way.

## .confidence, why not higher

88%. other slow or eventually-consistent suites may surface on later runs now that no retry absorbs them; each owes the same cure. if they pile up, a human may prefer (a) as a stopgap.

## .where

`src/domain.operations/vpcInternetGateway/setVpcInternetGateway.ts`, `isVpcInternetGatewayAttached.ts`, `src/domain.operations/awaitStableReads.ts`
