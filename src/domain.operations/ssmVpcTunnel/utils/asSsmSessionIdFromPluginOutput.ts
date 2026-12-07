/**
 * .what = extracts the ssm session id from session-manager-plugin stdout
 * .why = the plugin prints its session-id line before it opens its data
 *        channel; the id is what a close must terminate on aws
 * .note = returns null until the full line has arrived, since a chunk can split it
 */
export const asSsmSessionIdFromPluginOutput = (input: {
  output: string;
}): string | null => {
  const found = input.output.match(
    /session with SessionId:[ \t]*([A-Za-z0-9._:@-]+)[ \t]*\r?\n/,
  );
  return found?.[1] ?? null;
};
