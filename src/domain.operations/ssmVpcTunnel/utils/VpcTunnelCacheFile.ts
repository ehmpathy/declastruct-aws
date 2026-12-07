import type { RefByUnique } from 'domain-objects';

import type { DeclaredAwsSsmVpcTunnel } from '@/src/domain.objects/DeclaredAwsSsmVpcTunnel';

/**
 * .what = schema for tunnel cache file contents
 * .why = single file with the pid, the ssm session id, and the tunnel reference
 * .note = ssmSessionId is null until the plugin prints it, and in a cache written
 *         by a prior version; a close with no id stops only the local plugin.
 *         qualified as ssm, since "session" also names the bastion's ec2 instance session
 */
export interface VpcTunnelCacheFile {
  pid: number;
  ssmSessionId: string | null;
  tunnel: RefByUnique<typeof DeclaredAwsSsmVpcTunnel>;
}
