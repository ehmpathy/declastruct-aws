/**
 * .what = decides whether a TerminateSession error means ssm rejected the session id itself
 * .why = a malformed id reads the same on every re-run, so the fix is to discard
 *        the cached id, never to re-run
 * .note = call after `isSsmSessionEndedError`; an ended session also answers ValidationException
 */
export const isSsmSessionIdMalformedError = (input: {
  error: unknown;
}): boolean => {
  if (!(input.error instanceof Error)) return false;
  return input.error.name === 'ValidationException';
};
