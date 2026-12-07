import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { given, then, when } from 'test-fns';

import { setVpcTunnelCache } from './setVpcTunnelCache';

describe('setVpcTunnelCache', () => {
  const cache = {
    pid: 4182,
    ssmSessionId: 'human-0f4e7a9c2b1d83e56',
    tunnel: {
      account: '123456789012',
      region: 'us-east-1',
      via: { mechanism: 'aws.ssm' as const, bastion: { exid: 'test-bastion' } },
      into: { cluster: { name: 'test-db' } },
      from: { host: 'localhost', port: 19878 },
    },
  };

  given('a cache dir', () => {
    when('[t0] the cache is written twice', () => {
      then(
        'the file carries the last cache, and no temp file stays',
        async () => {
          const cacheDir = await fs.mkdtemp(
            path.join(os.tmpdir(), 'tunnel-cache-'),
          );
          const cachePath = path.join(cacheDir, 'tunnel.json');

          await setVpcTunnelCache({
            cachePath,
            cache: { ...cache, ssmSessionId: null },
          });
          await setVpcTunnelCache({ cachePath, cache });

          expect(JSON.parse(await fs.readFile(cachePath, 'utf-8'))).toEqual(
            cache,
          );
          expect(await fs.readdir(cacheDir)).toEqual(['tunnel.json']);
          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });
  });
});
