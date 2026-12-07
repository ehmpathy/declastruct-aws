import { given, then, when } from 'test-fns';

import { asErrorHeadline } from './asErrorHeadline';

describe('asErrorHeadline', () => {
  const TEST_CASES = [
    {
      description:
        'a message with a metadata block reads as its first paragraph',
      given: {
        message:
          '✋ ConstraintError: no grant. fix: grant it\n\n{\n  "a": 1\n}',
      },
      expect: { headline: '✋ ConstraintError: no grant. fix: grant it' },
    },
    {
      description: 'a message with no metadata block reads whole',
      given: { message: '💥 MalfunctionError: aws fault. fix: re-run' },
      expect: { headline: '💥 MalfunctionError: aws fault. fix: re-run' },
    },
    {
      description: 'an empty message reads as empty',
      given: { message: '' },
      expect: { headline: '' },
    },
  ];

  given('[case1] helpful-error messages', () => {
    when('[t0] the headline is read', () => {
      TEST_CASES.forEach((thisCase) =>
        then(thisCase.description, () => {
          const headline = asErrorHeadline({
            error: new Error(thisCase.given.message),
          });
          expect(headline).toEqual(thisCase.expect.headline);
        }),
      );
    });
  });
});
