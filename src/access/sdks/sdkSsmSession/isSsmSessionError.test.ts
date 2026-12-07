import { isSsmSessionAccessDeniedError } from './isSsmSessionAccessDeniedError';
import { isSsmSessionCredentialsError } from './isSsmSessionCredentialsError';
import { isSsmSessionIdMalformedError } from './isSsmSessionIdMalformedError';

const genAwsError = (input: { name: string }): Error =>
  Object.assign(new Error('an aws answer'), { name: input.name });

const TEST_CASES = [
  {
    description: 'a denied terminate',
    given: { error: genAwsError({ name: 'AccessDeniedException' }) },
    expect: { denied: true, credentials: false, malformed: false },
  },
  {
    description: 'an absent credential',
    given: { error: genAwsError({ name: 'CredentialsProviderError' }) },
    expect: { denied: false, credentials: true, malformed: false },
  },
  {
    description: 'an expired credential',
    given: { error: genAwsError({ name: 'ExpiredTokenException' }) },
    expect: { denied: false, credentials: true, malformed: false },
  },
  {
    description: 'a validation answer',
    given: { error: genAwsError({ name: 'ValidationException' }) },
    expect: { denied: false, credentials: false, malformed: true },
  },
  {
    description: 'a fault on the aws side',
    given: { error: genAwsError({ name: 'InternalFailure' }) },
    expect: { denied: false, credentials: false, malformed: false },
  },
  {
    description: 'a throw that is no error',
    given: { error: 'AccessDeniedException' },
    expect: { denied: false, credentials: false, malformed: false },
  },
];

describe('isSsmSession*Error', () => {
  TEST_CASES.forEach((thisCase) =>
    test(thisCase.description, () => {
      const { error } = thisCase.given;
      expect({
        denied: isSsmSessionAccessDeniedError({ error }),
        credentials: isSsmSessionCredentialsError({ error }),
        malformed: isSsmSessionIdMalformedError({ error }),
      }).toEqual(thisCase.expect);
    }),
  );
});
