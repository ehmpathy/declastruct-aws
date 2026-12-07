import { isSsmSessionEndedError } from './isSsmSessionEndedError';

const genAwsError = (input: { name: string; message: string }): Error =>
  Object.assign(new Error(input.message), { name: input.name });

const TEST_CASES = [
  {
    description: 'a repeat terminate, as the integration clamp observed it',
    given: {
      error: genAwsError({
        name: 'ValidationException',
        message: 'Session is not in a valid status',
      }),
    },
    expect: { output: true },
  },
  {
    description: 'a malformed session id is a fault, not an ended session',
    given: {
      error: genAwsError({
        name: 'ValidationException',
        message:
          "1 validation error detected: Value at 'sessionId' failed to satisfy constraint",
      }),
    },
    expect: { output: false },
  },
  {
    description: 'a denied terminate is not an ended session',
    given: {
      error: genAwsError({
        name: 'AccessDeniedException',
        message: 'not authorized to perform: ssm:TerminateSession',
      }),
    },
    expect: { output: false },
  },
  {
    description: 'a throw that is no error is not an ended session',
    given: { error: 'Session is not in a valid status' },
    expect: { output: false },
  },
];

describe('isSsmSessionEndedError', () => {
  TEST_CASES.forEach((thisCase) =>
    test(thisCase.description, () => {
      expect(isSsmSessionEndedError({ error: thisCase.given.error })).toEqual(
        thisCase.expect.output,
      );
    }),
  );
});
