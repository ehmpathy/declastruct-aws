/**
 * .what = decides whether a TerminateSession error means the session already ended
 * .why = a close must converge: a session ssm already ended (idle timeout, a prior
 *        close, a reboot of the target) is the desired end, not a failure
 * .note = aws documents no error for a repeat terminate; the integration clamp
 *         observed a ValidationException whose message says the session is
 *         "not in a valid" status (setSsmVpcTunnel.integration.test.ts [t2])
 * .note = the match rests on the text aws sends. if aws changes that text, a repeat
 *         terminate reads as a malformed id and the close fails loud, with the id and
 *         the cache to remove (see delSession); the integration clamp [t2] goes red first
 */
export const isSsmSessionEndedError = (input: { error: unknown }): boolean => {
  if (!(input.error instanceof Error)) return false;
  if (input.error.name !== 'ValidationException') return false;
  return /not in a valid/i.test(input.error.message);
};
