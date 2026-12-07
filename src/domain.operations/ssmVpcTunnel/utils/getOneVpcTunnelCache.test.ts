import * as fs from 'fs/promises';
import { MalfunctionError } from 'helpful-errors';
import * as os from 'os';
import * as path from 'path';
import { getError, given, then, when } from 'test-fns';

import { getOneVpcTunnelCache } from './getOneVpcTunnelCache';
import { setVpcTunnelCache } from './setVpcTunnelCache';

describe('getOneVpcTunnelCache', () => {
  const tunnel = {
    account: '123456789012',
    region: 'us-east-1',
    via: { mechanism: 'aws.ssm' as const, bastion: { exid: 'test-bastion' } },
    into: { cluster: { name: 'test-db' } },
    from: { host: 'localhost', port: 19878 },
  };
  const genCachePath = async (): Promise<string> =>
    path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'cache-')), 'a.json');

  given('no cache file', () => {
    when('[t0] the cache is read', () => {
      then('it returns null', async () => {
        const cachePath = await genCachePath();
        expect(await getOneVpcTunnelCache({ cachePath })).toBeNull();
      });
    });
  });

  given('a cache written by setVpcTunnelCache', () => {
    when('[t1] the cache is read', () => {
      then('it returns the same cache', async () => {
        const cachePath = await genCachePath();
        const cache = { pid: 4242, ssmSessionId: 'human-0f4e', tunnel };
        await setVpcTunnelCache({ cachePath, cache });
        expect(await getOneVpcTunnelCache({ cachePath })).toEqual(cache);
      });
    });
  });

  given('a cache from a prior version, with no ssmSessionId key', () => {
    when('[t2] the cache is read', () => {
      then('the id reads as null', async () => {
        const cachePath = await genCachePath();
        await fs.writeFile(cachePath, JSON.stringify({ pid: 4242, tunnel }));
        const cache = await getOneVpcTunnelCache({ cachePath });
        expect(cache?.ssmSessionId).toBeNull();
        expect(cache?.pid).toEqual(4242);
      });
    });
  });

  given('a cache file that is not json', () => {
    when('[t3] the cache is read', () => {
      then('it throws a MalfunctionError that names the fix', async () => {
        const cachePath = await genCachePath();
        await fs.writeFile(cachePath, 'not valid json {{{');
        const error = await getError(getOneVpcTunnelCache({ cachePath }));
        expect(error).toBeInstanceOf(MalfunctionError);
        expect(error.message).toContain(
          `remove the cache file at ${cachePath}, then re-run`,
        );
        // the cache path is random per run; mask it so the message pins in a snapshot
        expect(
          error.message.replaceAll(cachePath, '<cachePath>'),
        ).toMatchSnapshot();
      });
    });
  });

  given(
    'a cache file that is json but no object, or an object with a bad field',
    () => {
      const BODIES = [
        { description: 'null', body: 'null' },
        { description: 'a number', body: '42' },
        { description: 'an array', body: '[]' },
        { description: 'a string', body: '"cache"' },
        { description: 'an empty object', body: '{}' },
        { description: 'a pid of 0', body: '{"pid":0}' },
        { description: 'a pid of 1', body: '{"pid":1}' },
        { description: 'a pid that is a string', body: '{"pid":"4182"}' },
        {
          description: 'a session id that is a number',
          body: '{"pid":4182,"ssmSessionId":7}',
        },
      ];
      for (const thisCase of BODIES) {
        when(`[t4] the body is ${thisCase.description}`, () => {
          then('it throws a MalfunctionError that names the fix', async () => {
            const cachePath = await genCachePath();
            await fs.writeFile(cachePath, thisCase.body);
            const error = await getError(getOneVpcTunnelCache({ cachePath }));
            expect(error).toBeInstanceOf(MalfunctionError);
            expect(error.message).toContain(
              `remove the cache file at ${cachePath}, then re-run`,
            );
            expect(
              error.message.replaceAll(cachePath, '<cachePath>'),
            ).toMatchSnapshot();
          });
        });
      }
    },
  );
});
