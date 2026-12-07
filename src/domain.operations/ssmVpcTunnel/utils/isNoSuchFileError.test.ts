import { given, then, when } from 'test-fns';

import { isNoSuchFileError } from './isNoSuchFileError';

describe('isNoSuchFileError', () => {
  const TEST_CASES = [
    {
      description: 'an error with code ENOENT is a no-such-file error',
      given: { error: Object.assign(new Error('no file'), { code: 'ENOENT' }) },
      expect: { output: true },
    },
    {
      description: 'a plain object with code ENOENT is one too (another realm)',
      given: { error: { code: 'ENOENT' } },
      expect: { output: true },
    },
    {
      description: 'an error with another code is not',
      given: { error: Object.assign(new Error('denied'), { code: 'EACCES' }) },
      expect: { output: false },
    },
    {
      description: 'an error with no code is not',
      given: { error: new Error('no code') },
      expect: { output: false },
    },
    {
      description: 'a string is not',
      given: { error: 'ENOENT' },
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
          expect(isNoSuchFileError({ error: thisCase.given.error })).toEqual(
            thisCase.expect.output,
          );
        }),
      );
    });
  });
});
