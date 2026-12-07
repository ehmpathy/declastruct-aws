import { isSsmPluginReadyOutput } from './isSsmPluginReadyOutput';

const TEST_CASES = [
  {
    description: 'the full banner, through the ready line',
    given: {
      output:
        'Starting session with SessionId: botocore-session-1796597788-isod372dqldd766vkcft83ar3i\nPort 29001 opened for sessionId botocore-session-1796597788-isod372dqldd766vkcft83ar3i.\nWaiting for connections...\n',
    },
    expect: { output: true },
  },
  {
    description: 'the banner before the ready line',
    given: {
      output: 'Starting session with SessionId: botocore-session-1-abc\n',
    },
    expect: { output: false },
  },
  {
    description: 'the ready line split mid-fragment across chunks',
    given: { output: 'Waiting for conne' },
    expect: { output: false },
  },
  {
    description: 'empty output',
    given: { output: '' },
    expect: { output: false },
  },
];

describe('isSsmPluginReadyOutput', () => {
  TEST_CASES.forEach((thisCase) =>
    test(thisCase.description, () => {
      expect(isSsmPluginReadyOutput({ output: thisCase.given.output })).toEqual(
        thisCase.expect.output,
      );
    }),
  );
});
