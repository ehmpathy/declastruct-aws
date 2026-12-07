/**
 * .what = decides whether the session-manager-plugin output shows the tunnel ready
 * .why = the plugin prints its ready line once its local port listens;
 *        the fragment `for connections` is the part only that line carries
 */
export const isSsmPluginReadyOutput = (input: { output: string }): boolean =>
  input.output.includes('for connections');
