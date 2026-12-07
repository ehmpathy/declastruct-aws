/**
 * .what = casts an ssm session id into the arns an iam grant names
 * .why = a denied terminate must name the fix: the concrete arn of this session,
 *        and the template form a role grants once for all of its sessions
 * .note = an ssm session id is `<role session name>-<suffix>`
 *         (e.g. `botocore-session-1796597788-isod372dqldd766vkcft83ar3i`), so the
 *         template swaps the last segment for `*`, the form a grant on
 *         `session/${aws:userid}-*` covers
 */
export const asSsmSessionArns = (input: {
  region: string;
  account: string;
  sessionId: string;
}): { concrete: string; template: string } => {
  const base = `arn:aws:ssm:${input.region}:${input.account}:session/`;
  const prefix = input.sessionId.replace(/-[^-]*$/, '');
  return {
    concrete: `${base}${input.sessionId}`,
    template: `${base}${prefix}-*`,
  };
};
