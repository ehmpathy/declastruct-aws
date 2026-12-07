import * as fs from 'fs/promises';
import { MalfunctionError } from 'helpful-errors';

import { asSyntaxErrorMessage } from './asSyntaxErrorMessage';
import { isNoSuchFileError } from './isNoSuchFileError';
import type { VpcTunnelCacheFile } from './VpcTunnelCacheFile';

/**
 * .what = reads a vpc tunnel's cache file, or null if the file is absent
 * .why = one reader for the cache json; a read with no prior presence check
 *        leaves no window for a concurrent close to remove the file between the two
 * .note = a cache from a prior version has no `ssmSessionId` key; it reads as null
 * .note = a file that is not json, or is json but no object, throws a MalfunctionError
 *         that names the fix (remove the file)
 */
export const getOneVpcTunnelCache = async (input: {
  cachePath: string;
}): Promise<VpcTunnelCacheFile | null> => {
  const content = await fs
    .readFile(input.cachePath, 'utf-8')
    .catch((error: unknown) => {
      // an absent file is the null answer; any other fault surfaces
      if (isNoSuchFileError({ error })) return null;
      throw error;
    });
  if (content === null) return null;

  // a body that is no cache is a fault the human fixes by removal; name that fix
  const asCorruptError = (
    problem: string,
  ): MalfunctionError<{ cachePath: string; problem: string }> =>
    new MalfunctionError(
      `the vpc tunnel cache file is not a valid cache. fix: stop the vpc tunnel plugin if it runs, remove the cache file at ${input.cachePath}, then re-run`,
      { cachePath: input.cachePath, problem },
    );
  const parsed: unknown = (() => {
    try {
      return JSON.parse(content);
    } catch (error) {
      const parseError = asSyntaxErrorMessage({ error });
      if (parseError === null) throw error;
      throw asCorruptError(parseError);
    }
  })();
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw asCorruptError('the json is not an object');
  const cache = parsed as VpcTunnelCacheFile; // narrowed to an object above; the file is our own write

  // a pid of 0 or 1 turns the group kill into a signal to our own group or to every process we may signal
  if (!Number.isInteger(cache.pid) || cache.pid <= 1)
    throw asCorruptError('the pid is not an integer above 1');
  if (
    cache.ssmSessionId !== undefined &&
    cache.ssmSessionId !== null &&
    typeof cache.ssmSessionId !== 'string'
  )
    throw asCorruptError('the ssmSessionId is not a string or null');
  return { ...cache, ssmSessionId: cache.ssmSessionId ?? null };
};
