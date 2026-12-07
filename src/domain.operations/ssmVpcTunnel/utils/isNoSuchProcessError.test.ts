import { given, then, when } from 'test-fns';

import { isNoSuchProcessError } from './isNoSuchProcessError';

describe('isNoSuchProcessError', () => {
  const TEST_CASES = [
    {
      description: 'an error with code ESRCH is a no-such-process error',
      given: {
        error: Object.assign(new Error('no process'), { code: 'ESRCH' }),
      },
      expect: { output: true },
    },
    {
      description: 'a plain object with code ESRCH is one too (another realm)',
      given: { error: { code: 'ESRCH' } },
      expect: { output: true },
    },
    {
      description: 'an error with another code is not',
      given: { error: Object.assign(new Error('denied'), { code: 'EPERM' }) },
      expect: { output: false },
    },
    {
      description: 'an error with no code is not',
      given: { error: new Error('no code') },
      expect: { output: false },
    },
    {
      description: 'a string is not',
      given: { error: 'ESRCH' },
      expect: { output: false },
    },
    {
      description: 'null is not',
      given: { error: null },
      expect: { output: false },
    },
  ];

  given('[case1] thrown values of each shape', () => {
    when('[t0] each is classified', () => {
      TEST_CASES.forEach((thisCase) =>
        then(thisCase.description, () => {
          expect(isNoSuchProcessError({ error: thisCase.given.error })).toEqual(
            thisCase.expect.output,
          );
        }),
      );
    });
  });
});
