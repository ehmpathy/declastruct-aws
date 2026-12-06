# F7 — igw race cured in the operation, not via a retry

## .the fork

ci run 1 failed one integration test: `setVpcInternetGateway` read its new gateway back before ec2 showed the attachment. `jest.retryTimes(2)` is present and fired twice; all three attempts failed on the same gateway.
- (a) widen the net — more retries, or a delay between them, in `jest.integration.env.ts`
- (b) cure the race in the operation — the set awaits a visible attachment before its read-back

## .taken, why

(b). a retry re-runs the findsert, whose first read throws on a gateway with no attachment, so more retries reach the same throw. and any caller of `setVpcInternetGateway` (a declastruct apply, not only the test) can hit the race; a net in the test env fixes the test, never the product.

## .rework, why clean

the poll is one block in `setVpcInternetGateway` plus a transformer; removal is a revert of those two.

## .confidence, why not higher

88%. the poll closes the window after a fresh attach, but a findsert still cannot converge from a gateway left unattached (attach lost, or the poll timed out). that gap predates this route; caught as dream `v2026_12_05.speed.igw-findsert-converges-from-unattached.md`.

## .where

`src/domain.operations/vpcInternetGateway/setVpcInternetGateway.ts`, `isVpcInternetGatewayAttached.ts`, `src/domain.operations/awaitStableReads.ts`
