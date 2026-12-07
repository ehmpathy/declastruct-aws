/**
 * .what = reads the message of the error `JSON.parse` raises on a body that is not json, else null
 * .why = checks the name, not the class: the error can come from another realm,
 *        where `instanceof SyntaxError` is false
 */
export const asSyntaxErrorMessage = (input: {
  error: unknown;
}): string | null => {
  if (typeof input.error !== 'object' || input.error === null) return null;
  if (!('name' in input.error) || input.error.name !== 'SyntaxError')
    return null;
  if (!('message' in input.error)) return null;
  return String(input.error.message);
};
