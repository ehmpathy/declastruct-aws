import { spawn } from 'child_process';
import { type HasReadonly, refByUnique } from 'domain-objects';
import { createWriteStream } from 'fs';
import * as fs from 'fs/promises';
import { BadRequestError, UnexpectedCodePathError } from 'helpful-errors';
import * as path from 'path';
import type { ContextLogTrail } from 'sdk-logs';

import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';
import { DeclaredAwsSsmVpcTunnel } from '@/src/domain.objects/DeclaredAwsSsmVpcTunnel';
import { getEc2Instance } from '@/src/domain.operations/ec2Instance/getEc2Instance';
import { setEc2InstanceSession } from '@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession';
import { getRdsCluster } from '@/src/domain.operations/rdsCluster/getRdsCluster';

import { castIntoDeclaredAwsSsmVpcTunnel } from './castIntoDeclaredAwsSsmVpcTunnel';
import { delSsmVpcTunnelProcess } from './delSsmVpcTunnelProcess';
import { delSsmVpcTunnelProcessAfterFailedOpen } from './delSsmVpcTunnelProcessAfterFailedOpen';
import { asSsmStartSessionArgs } from './utils/asSsmStartSessionArgs';
import { asTunnelLogEntry } from './utils/asTunnelLogEntry';
import { getOneSsmPluginReadiness } from './utils/getOneSsmPluginReadiness';
import { getOneVpcTunnelCache } from './utils/getOneVpcTunnelCache';
import { getVpcTunnelHash } from './utils/getVpcTunnelHash';
import { isPortInUse } from './utils/isPortInUse';
import { isProcessAlive } from './utils/isProcessAlive';
import { isVpcTunnelHealthy } from './utils/isVpcTunnelHealthy';
import { killProcessOnPort } from './utils/killProcessOnPort';
import { setVpcTunnelCache } from './utils/setVpcTunnelCache';
import type { VpcTunnelCacheFile } from './utils/VpcTunnelCacheFile';

/**
 * .what = opens or closes a VPC tunnel
 * .why = enables declarative control of SSM port-forwarding tunnels
 */
export const setSsmVpcTunnel = async (
  input: DeclaredAwsSsmVpcTunnel,
  context: ContextAwsApi & ContextLogTrail,
): Promise<HasReadonly<typeof DeclaredAwsSsmVpcTunnel>> => {
  // resolve cache path from context
  const tunnelsDir = context.aws.cache.DeclaredAwsSsmVpcTunnel.processes.dir;
  await fs.mkdir(tunnelsDir, { recursive: true });

  // compute tunnel identity and file paths
  const tunnelHash = getVpcTunnelHash({ for: { tunnel: input } });
  const cachePath = path.join(tunnelsDir, `${tunnelHash}.json`);
  const logPath = path.join(tunnelsDir, `${tunnelHash}.log`);

  // close tunnel if desired status is CLOSED
  if (input.status === 'CLOSED') {
    // end the ssm session on aws, stop the local plugin, drop the cache and log
    await delSsmVpcTunnelProcess(
      { cachePath, logPath, logFile: 'REMOVE', ssmSessionId: null },
      context,
    );

    return castIntoDeclaredAwsSsmVpcTunnel({
      unique: input,
      status: 'CLOSED',
      pid: null,
    });
  }

  // resolve bastion and cluster for OPEN status
  const bastion =
    (await getEc2Instance({ by: { unique: input.via.bastion } }, context)) ??
    BadRequestError.throw('bastion not found', { input });

  const cluster =
    (await getRdsCluster({ by: { unique: input.into.cluster } }, context)) ??
    BadRequestError.throw('cluster not found', { input });

  // failfast if cluster endpoint or port not available
  if (!cluster.host || !cluster.port)
    BadRequestError.throw('cluster endpoint or port not found', {
      input,
      cluster,
    });

  // check if port is already in use, and if a prior open left a cache
  const portInUse = await isPortInUse({ port: input.from.port });
  const cache = await getOneVpcTunnelCache({ cachePath });

  // port used by unknown process; kill it to reclaim
  if (portInUse && !cache) killProcessOnPort({ port: input.from.port });

  // return early if the extant tunnel is ours, alive, and healthy (idempotent)
  if (
    portInUse &&
    cache &&
    isProcessAlive({ pid: cache.pid }) &&
    (await isVpcTunnelHealthy({ port: input.from.port }))
  )
    return castIntoDeclaredAwsSsmVpcTunnel({
      unique: input,
      status: 'OPEN',
      pid: cache.pid,
    });

  // close the stale tunnel, its ssm session included, whether the port is free or taken
  // .note = a plugin that died leaves its session live and the port free, so the cache alone says a close is owed
  if (cache)
    await delSsmVpcTunnelProcess(
      { cachePath, logPath, logFile: 'KEEP', ssmSessionId: null },
      context,
    );

  // wake the bastion and wait until its ssm session can land
  // note: always set, since ec2 reads a mid-boot box as active and a pre-read would skip the wait
  await setEc2InstanceSession(
    { session: { instance: input.via.bastion, status: 'active' } },
    context,
  );

  // create log file stream for tunnel output
  const logStream = createWriteStream(logPath, { flags: 'a' });
  logStream.write(
    asTunnelLogEntry({
      message: `tunnel start: ${cluster.host.writer}:${cluster.port} via ${bastion.id}`,
    }),
  );

  // build SSM command arguments
  const ssmArgs = asSsmStartSessionArgs({
    bastion: { id: bastion.id },
    cluster: { host: { writer: cluster.host.writer }, port: cluster.port },
    localPort: input.from.port,
    region: context.aws.credentials.region ?? null,
  });

  // spawn SSM tunnel subprocess
  const tunnelProcess = spawn('aws', ssmArgs, {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });

  // stream stdout and stderr to log file
  tunnelProcess.stdout?.pipe(logStream);
  tunnelProcess.stderr?.pipe(logStream);

  // detach so tunnel survives parent process exit
  tunnelProcess.unref();

  // failfast if pid is not assigned
  if (!tunnelProcess.pid)
    UnexpectedCodePathError.throw('tunnel process did not start', { input });

  // extract tunnel ref for cache (only unique keys, not mutable state)
  const tunnelRef = refByUnique<typeof DeclaredAwsSsmVpcTunnel>(
    new DeclaredAwsSsmVpcTunnel(input),
  );

  // persist cache file immediately so recovery is possible if process exits mid-startup
  const tunnelPid = tunnelProcess.pid;
  const cacheData: VpcTunnelCacheFile = {
    pid: tunnelPid,
    ssmSessionId: null,
    tunnel: tunnelRef,
  };
  await setVpcTunnelCache({ cachePath, cache: cacheData });

  // wait for tunnel to be ready; persist its ssm session id as soon as the plugin prints it
  const readiness = await getOneSsmPluginReadiness(
    {
      plugin: tunnelProcess,
      timeoutMs: 300_000, // takes up to 2.5min every once in a while; that's a known "feature" w/ aws here
      onSsmSessionId: async ({ ssmSessionId }) =>
        setVpcTunnelCache({
          cachePath,
          cache: { ...cacheData, ssmSessionId },
        }),
    },
    context,
  );

  // detach streams and remove listeners so parent process can exit while tunnel continues
  tunnelProcess.stdout?.unpipe(logStream);
  tunnelProcess.stderr?.unpipe(logStream);
  tunnelProcess.stdout?.removeAllListeners();
  tunnelProcess.stderr?.removeAllListeners();
  tunnelProcess.removeAllListeners();
  logStream.end();

  // unref streams so they don't keep parent alive, but don't destroy (would kill subprocess via SIGPIPE)
  (tunnelProcess.stdout as any)?.unref?.();
  (tunnelProcess.stderr as any)?.unref?.();
  tunnelProcess.unref();

  // close the session of an open that never got ready, then fail with the open's error
  if (readiness.status === 'FAILED') {
    const { ssmSessionTerminate } = await delSsmVpcTunnelProcessAfterFailedOpen(
      { cachePath, logPath, ssmSessionId: readiness.ssmSessionId },
      context,
    );
    UnexpectedCodePathError.throw(readiness.reason, {
      input,
      logPath,
      ssmSessionTerminate,
    });
  }

  // say it at open if the plugin printed no session id, since a close can then stop only the local plugin
  if (!readiness.ssmSessionId)
    context.log.warn(
      'vpc tunnel is ready, but no ssm session id was read from the plugin output, so a close will stop only the local plugin; a plugin upgrade may have changed its banner',
      { logPath },
    );

  // verify tunnel is healthy (can reach database)
  const healthy = await isVpcTunnelHealthy({ port: input.from.port });
  if (!healthy) {
    const { ssmSessionTerminate } = await delSsmVpcTunnelProcessAfterFailedOpen(
      { cachePath, logPath, ssmSessionId: readiness.ssmSessionId },
      context,
    );
    UnexpectedCodePathError.throw('tunnel started but database not reachable', {
      input,
      logPath,
      ssmSessionTerminate,
    });
  }

  return castIntoDeclaredAwsSsmVpcTunnel({
    unique: input,
    status: 'OPEN',
    pid: tunnelPid,
  });
};
