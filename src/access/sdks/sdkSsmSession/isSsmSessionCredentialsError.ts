/**
 * .what = decides whether a TerminateSession error means the caller has no usable aws credentials
 * .why = a close that has no credentials, or expired ones, cannot be fixed by a
 *        re-run alone; the caller must supply credentials first
 * .note = names the sdk and sts answers for an absent, expired, or rejected credential
 */
export const isSsmSessionCredentialsError = (input: {
  error: unknown;
}): boolean => {
  if (!(input.error instanceof Error)) return false;
  return [
    'CredentialsProviderError',
    'ExpiredTokenException',
    'ExpiredToken',
    'UnrecognizedClientException',
    'InvalidClientTokenId',
    'InvalidSignatureException',
    'SignatureDoesNotMatch',
  ].includes(input.error.name);
};
