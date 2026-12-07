/**
 * .what = detects the ESRCH error a signal to an absent process raises
 * .why = checks the code, not the class: the error can come from another realm,
 *        where `instanceof Error` is false
 */
export const isNoSuchProcessError = (input: { error: unknown }): boolean =>
  typeof input.error === 'object' &&
  input.error !== null &&
  'code' in input.error &&
  input.error.code === 'ESRCH';
