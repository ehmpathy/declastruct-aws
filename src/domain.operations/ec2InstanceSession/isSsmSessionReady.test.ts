import { isSsmSessionReady } from './isSsmSessionReady';

const TEST_CASES: {
  description: string;
  given: Parameters<typeof isSsmSessionReady>[0]['readiness'];
  expect: { output: boolean };
}[] = [
  {
    description: 'agent Online and session connected: ready',
    given: { agentStatus: 'Online', sessionStatus: 'connected' },
    expect: { output: true },
  },
  {
    description: 'agent Online but session notconnected: not ready',
    given: { agentStatus: 'Online', sessionStatus: 'notconnected' },
    expect: { output: false },
  },
  {
    description: 'agent ConnectionLost but session connected: not ready',
    given: { agentStatus: 'ConnectionLost', sessionStatus: 'connected' },
    expect: { output: false },
  },
  {
    description: 'agent absent: not ready',
    given: { agentStatus: 'absent', sessionStatus: 'notconnected' },
    expect: { output: false },
  },
  {
    description: 'both reads throttled: not ready',
    given: { agentStatus: 'throttled', sessionStatus: 'throttled' },
    expect: { output: false },
  },
];

describe('isSsmSessionReady', () => {
  TEST_CASES.forEach((thisCase) =>
    test(thisCase.description, () => {
      const output = isSsmSessionReady({ readiness: thisCase.given });
      expect(output).toEqual(thisCase.expect.output);
    }),
  );
});
