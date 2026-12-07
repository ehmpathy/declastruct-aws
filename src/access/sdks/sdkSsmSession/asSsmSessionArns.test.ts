import { asSsmSessionArns } from './asSsmSessionArns';

const TEST_CASES = [
  {
    description: 'a real cli session id, as the integration clamp observed it',
    given: {
      sessionId: 'botocore-session-1796597788-isod372dqldd766vkcft83ar3i',
    },
    expect: {
      concrete:
        'arn:aws:ssm:us-east-1:123456789012:session/botocore-session-1796597788-isod372dqldd766vkcft83ar3i',
      template:
        'arn:aws:ssm:us-east-1:123456789012:session/botocore-session-1796597788-*',
    },
  },
  {
    description: 'a role session name with an @',
    given: { sessionId: 'ci-role@example.com-0a1b2c3d4e5f67890' },
    expect: {
      concrete:
        'arn:aws:ssm:us-east-1:123456789012:session/ci-role@example.com-0a1b2c3d4e5f67890',
      template:
        'arn:aws:ssm:us-east-1:123456789012:session/ci-role@example.com-*',
    },
  },
];

describe('asSsmSessionArns', () => {
  TEST_CASES.forEach((thisCase) =>
    test(thisCase.description, () => {
      expect(
        asSsmSessionArns({
          region: 'us-east-1',
          account: '123456789012',
          sessionId: thisCase.given.sessionId,
        }),
      ).toEqual(thisCase.expect);
    }),
  );
});
