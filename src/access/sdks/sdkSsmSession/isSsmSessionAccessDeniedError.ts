/**
 * .what = decides whether a TerminateSession error means the caller lacks the grant
 * .why = a denied terminate is the caller's to fix (add `ssm:TerminateSession`),
 *        unlike a fault, which a re-run may clear
 */
export const isSsmSessionAccessDeniedError = (input: {
  error: unknown;
}): boolean => {
  if (!(input.error instanceof Error)) return false;
  return input.error.name === 'AccessDeniedException';
};
