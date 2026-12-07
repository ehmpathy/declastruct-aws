/**
 * .what = detects the ENOENT error a read of an absent file raises
 * .why = checks the code, not the class: the error can come from another realm,
 *        where `instanceof Error` is false
 */
export const isNoSuchFileError = (input: { error: unknown }): boolean =>
  typeof input.error === 'object' &&
  input.error !== null &&
  'code' in input.error &&
  input.error.code === 'ENOENT';
