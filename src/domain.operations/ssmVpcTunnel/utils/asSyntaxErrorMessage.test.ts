import { given, then, when } from 'test-fns';

import { asSyntaxErrorMessage } from './asSyntaxErrorMessage';

describe('asSyntaxErrorMessage', () => {
  const TEST_CASES = [
    {
      description: 'a SyntaxError reads as its message',
      given: { error: new SyntaxError('Unexpected end of JSON input') },
      expect: { output: 'Unexpected end of JSON input' },
    },
    {
      description:
        'an object named SyntaxError reads as its message (another realm)',
      given: { error: { name: 'SyntaxError', message: 'bad token' } },
      expect: { output: 'bad token' },
    },
    {
      description: 'a SyntaxError with no message reads as null',
      given: { error: { name: 'SyntaxError' } },
      expect: { output: null },
    },
    {
      description: 'another error class reads as null',
      given: { error: new TypeError('not a syntax error') },
      expect: { output: null },
    },
    {
      description: 'a string reads as null',
      given: { error: 'SyntaxError' },
      expect: { output: null },
    },
    {
      description: 'null reads as null',
      given: { error: null },
      expect: { output: null },
    },
  ];

  given('[case1] thrown values of each shape', () => {
    when('[t0] each is read', () => {
      TEST_CASES.forEach((thisCase) =>
        then(thisCase.description, () => {
          expect(asSyntaxErrorMessage({ error: thisCase.given.error })).toEqual(
            thisCase.expect.output,
          );
        }),
      );
    });
  });
});
