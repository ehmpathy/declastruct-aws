/**
 * .what = the headline of a helpful-error message: its text before the metadata block
 * .why = a helpful-error renders its metadata as a json block after a blank line; when
 *        the message rides inside another report, that block repeats facts the report
 *        already names, and reads as an escaped blob
 */
export const asErrorHeadline = (input: { error: Error }): string =>
  input.error.message.split('\n\n')[0]!;
