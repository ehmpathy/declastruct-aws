import { asSsmSessionIdFromPluginOutput } from './asSsmSessionIdFromPluginOutput';

/**
 * .note = the fixture lines are the session-manager-plugin's own stdout, verbatim
 *         (aws/session-manager-plugin src/sessionmanagerplugin/session/session.go)
 */
const TEST_CASES = [
  {
    description: 'extracts the id from a full plugin banner',
    given: {
      output:
        '\nStarting session with SessionId: botocore-session-0f4e7a9c2b1d83e56\nPort 19878 opened for sessionId botocore-session-0f4e7a9c2b1d83e56.\nWaiting for connections...\n',
    },
    expect: { sessionId: 'botocore-session-0f4e7a9c2b1d83e56' },
  },
  {
    description: 'extracts an id with a role session name prefix',
    given: {
      output:
        '\nStarting session with SessionId: ci-role@example.com-0a1b2c3d4e5f67890\n',
    },
    expect: { sessionId: 'ci-role@example.com-0a1b2c3d4e5f67890' },
  },
  {
    description: 'extracts the id from a crlf line end',
    given: {
      output: 'Starting session with SessionId: human-0123456789abcdef0\r\n',
    },
    expect: { sessionId: 'human-0123456789abcdef0' },
  },
  {
    description: 'returns null while the id line is split mid-id',
    given: { output: '\nStarting session with SessionId: botocore-ses' },
    expect: { sessionId: null },
  },
  {
    description: 'returns null before the id line arrives',
    given: { output: '' },
    expect: { sessionId: null },
  },
  {
    description: 'returns null for output with no id line',
    given: { output: 'An error occurred (TargetNotConnected)\n' },
    expect: { sessionId: null },
  },
];

describe('asSsmSessionIdFromPluginOutput', () => {
  TEST_CASES.forEach((thisCase) =>
    test(thisCase.description, () => {
      const sessionId = asSsmSessionIdFromPluginOutput({
        output: thisCase.given.output,
      });
      expect(sessionId).toEqual(thisCase.expect.sessionId);
    }),
  );
});
