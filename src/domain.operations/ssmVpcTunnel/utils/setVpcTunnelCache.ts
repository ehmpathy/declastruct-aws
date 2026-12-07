import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';

import type { VpcTunnelCacheFile } from './VpcTunnelCacheFile';

/**
 * .what = writes a vpc tunnel's cache file
 * .why = one writer for the cache json, so each site that persists the pid and
 *        the ssm session id writes the same shape
 * .note = idempotent: the write overwrites the file with the given cache
 * .note = atomic: the body lands in a temp file, then a rename swaps it in, so a
 *         reader (a concurrent close) sees the whole prior cache or the whole new
 *         one, never a truncated file, and a cancel mid-write leaves no bad cache
 */
export const setVpcTunnelCache = async (input: {
  cachePath: string;
  cache: VpcTunnelCacheFile;
}): Promise<void> => {
  const tempPath = `${input.cachePath}.${randomUUID()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(input.cache, null, 2));
  await fs.rename(tempPath, input.cachePath);
};
