import * as fs from 'fs/promises';
import type { ContextLogTrail } from 'sdk-logs';

import { sdkSsmSession } from '@/src/access/sdks/sdkSsmSession';
import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';

import { getOneVpcTunnelCache } from './utils/getOneVpcTunnelCache';
import { killProcessGroup } from './utils/killProcessGroup';

/**
 * .what = closes a vpc tunnel's process: ends its ssm session on aws, stops the local plugin, drops its cache
 * .why = a local kill alone leaves the ssm session open on aws until its idle
 *        timeout, which keeps a scheduled bastion awake (ehmpathy/declastruct-aws#149)
 * .note = idempotent: an absent cache is a no-op; a session ssm already ended is success.
 *         a failed terminate throws before the kill, so the cache is kept and a re-run converges
 * .note = `ssmSessionId` is the id the caller already knows, if any (an open that failed
 *         after its plugin printed the id); it wins over the cached id, so a cache that
 *         could not keep the id still ends its session. null reads the cached id
 * .note = the group kill runs with no aliveness check: the leader can be gone while
 *         its plugin child keeps the group, and a pid with no group is a no-op
 * .note = the cache and log are dropped only if the cache still names the pid this close
 *         read; a concurrent open that wrote a fresh cache keeps it
 * .note = a close with no session id stops only the local plugin and warns; it returns
 *         the same CLOSED status as a full close, since the resource names the tunnel,
 *         not how far the close reached
 */
export const delSsmVpcTunnelProcess = async (
  input: {
    cachePath: string;
    logPath: string;
    logFile: 'REMOVE' | 'KEEP';
    ssmSessionId: string | null;
  },
  context: ContextAwsApi & ContextLogTrail,
): Promise<void> => {
  // read the cache; a cache from a prior version has no ssm session id
  const cache = await getOneVpcTunnelCache({ cachePath: input.cachePath });
  const ssmSessionId = input.ssmSessionId ?? cache?.ssmSessionId ?? null;

  // no cache and no known session, no process to close; an orphan log still goes
  if (!cache && !ssmSessionId) {
    if (input.logFile === 'REMOVE') await fs.rm(input.logPath, { force: true });
    return;
  }

  // end the session on aws first; a throw here keeps the cache for a re-run
  if (!ssmSessionId)
    context.log.warn(
      'vpc tunnel cache has no ssm session id, so the close stopped only the local plugin; a session from it may live on until its idle timeout',
      { cachePath: input.cachePath, pid: cache?.pid ?? null },
    );
  if (ssmSessionId)
    await sdkSsmSession.delSession(
      {
        sessionId: ssmSessionId,
        failNote: `the vpc tunnel cache is kept at ${input.cachePath}, and its plugin runs as pid ${cache?.pid ?? 'unknown'}; if the fix is out of reach, stop that pid and remove the cache file by hand, and the session lives on until its idle timeout`,
      },
      context,
    );

  // stop the local plugin
  if (cache) killProcessGroup({ pid: cache.pid });

  // a concurrent open may have replaced the cache while the terminate ran; leave its cache and log alone
  const cacheNow = await getOneVpcTunnelCache({ cachePath: input.cachePath });
  if (cache && cacheNow && cacheNow.pid !== cache.pid) return;

  // drop the cache, and the log unless the caller still cites it
  await fs.rm(input.cachePath, { force: true });
  if (input.logFile === 'REMOVE') await fs.rm(input.logPath, { force: true });
};
