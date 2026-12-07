# inventory.of=fulcrums — fix-ssm-tunnel-close-terminates-session

| case | title | rework | status | confidence |
|---|---|---|---|---|
| F1-already-ended-answer-is-a-validation-exception | an ended session answers with a `ValidationException` | clean | confirmed — integration clamp [t2] | 100% |
| F2-terminate-failure-keeps-the-cache | a denied or faulted terminate throws before the kill and keeps the cache | clean | open | 80% |
| F3-open-failure-paths-close-too | the stale reopen and the failed open use the same close | clean | open — `[wisher]` Q6 | 85% |
| F4-signal-the-process-group | the close signals the plugin's process group, as the ssh peer does | clean | open | 90% |
| F5-cache-without-session-id-closes-quietly | a cache with no `sessionId` closes with a log line, no throw | clean | open | 90% |
| F6-clamp-splits-at-the-observable-grain | the clamp proves the close with a real session, the capture with a stream fake | clean | open — gap narrowed in execution | 85% |
| F7-fail-note-rides-in-the-sdk-message | the caller's note rides in the sdk's error message, never a re-wrap | clean | open — disputed to a peer reviewer | 85% |
| F8-plugin-error-rides-as-a-message-not-a-cause | a plugin error rides as a message in the verdict; stderr stays in the log | clean | open — disputed to a peer reviewer | 75% |
| F9-ended-check-reads-the-aws-message | the ended check reads aws's message text; a drift fails loud | clean | open — disputed to a peer reviewer | 90% |
| F10-real-aws-path-is-proven-by-the-clamp | one real-aws clamp, plus mocked unit tests for paths aws cannot be asked to produce | clean | open — disputed to a peer reviewer | 85% |
| F11-integration-title-rename-is-kept | the renamed integration title and snapshot key stay | clean | open — disputed to a peer reviewer | 90% |
| F12-partial-close-reports-closed-and-warns | a close with no session id reports CLOSED and warns | clean | open — disputed to a peer reviewer | 80% |
| F13-paired-guards-stay-as-two-ifs | the paired session-id guards stay as two `if`s, never an `if`/`else` | clean | open — disputed to a peer reviewer | 90% |
| F14-readiness-watch-keeps-its-id-callback | the readiness watch keeps its session-id callback | dirty | open — disputed to a peer reviewer | 80% |
| F15-clamp-port-is-random-in-a-range | the clamp picks a random port in a range, with no probe | clean | open — disputed to a peer reviewer | 85% |
| F16-group-kill-keeps-the-cached-pid-as-is | the group kill keeps the cached pid as is, with no identity check | dirty | open — disputed to a peer reviewer | 80% |
| F17-stray-edits-are-kept-out-of-the-commits | the stray package, lockfile, patch, and grove settings edits stay out of the commits | clean | open — disputed to a peer reviewer | 95% |
| F18-getone-reader-stays-off-the-close-path | `getOneSsmVpcTunnel` keeps its own cache read | clean | open — disputed to a peer reviewer | 85% |
| F21-declastruct-diff-skips-a-dead-plugin-with-a-live-session | a declastruct apply may skip the close of a dead plugin that left a live session | dirty | open — disputed to a peer reviewer | 60% |
| F22-close-claim-and-ssh-leak-ride-the-dream | a claim by rename for the close, and the leak of the ssh tunnel, ride the dream | dirty | open — disputed to a peer reviewer | 70% |
| F23-unit-tests-keep-tmpdir-spawn-and-mockclient | the close's unit tests keep real tmpdir files, real spawned pids, and mockClient | clean | open — disputed to a peer reviewer | 65% |
| F24-an-empty-reviewer-concern-is-no-point | a reviewer concern with no body is no point to answer | clean | open — disputed to a peer reviewer | 70% |
| F20-edge-cells-and-deadline-ride-the-dream | the terminate deadline, the first-write guard, and five edge-cell tests ride the dream | clean | open — disputed to a peer reviewer | 75% |
| F19-close-grain-stays-at-two-operations | the close stays at one orchestrator, one failed-open wrapper, and a short classifier ladder | clean | open — disputed to a peer reviewer | 70% |
