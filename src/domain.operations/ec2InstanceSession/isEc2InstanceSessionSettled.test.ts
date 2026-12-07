import { isEc2InstanceSessionSettled } from './isEc2InstanceSessionSettled';

const TEST_CASES: {
  description: string;
  given: {
    current: { status: 'active' | 'stopped' | 'hibernated' } | null;
    desired: { status: 'active' | 'stopped' | 'hibernated' };
  };
  expect: { output: boolean };
}[] = [
  {
    description: 'a stopped box and a desired stopped: settled',
    given: { current: { status: 'stopped' }, desired: { status: 'stopped' } },
    expect: { output: true },
  },
  {
    description: 'a hibernated box and a desired hibernated: settled',
    given: {
      current: { status: 'hibernated' },
      desired: { status: 'hibernated' },
    },
    expect: { output: true },
  },
  {
    description:
      'an active box and a desired active: never settled, since the ssm wait is still owed',
    given: { current: { status: 'active' }, desired: { status: 'active' } },
    expect: { output: false },
  },
  {
    description: 'a stopped box and a desired active: not settled',
    given: { current: { status: 'stopped' }, desired: { status: 'active' } },
    expect: { output: false },
  },
  {
    description: 'an active box and a desired stopped: not settled',
    given: { current: { status: 'active' }, desired: { status: 'stopped' } },
    expect: { output: false },
  },
  {
    description: 'no session and a desired stopped: not settled',
    given: { current: null, desired: { status: 'stopped' } },
    expect: { output: false },
  },
  {
    description: 'no session and a desired active: not settled',
    given: { current: null, desired: { status: 'active' } },
    expect: { output: false },
  },
];

describe('isEc2InstanceSessionSettled', () => {
  TEST_CASES.forEach((thisCase) =>
    test(thisCase.description, () => {
      const output = isEc2InstanceSessionSettled(thisCase.given);
      expect(output).toEqual(thisCase.expect.output);
    }),
  );
});
