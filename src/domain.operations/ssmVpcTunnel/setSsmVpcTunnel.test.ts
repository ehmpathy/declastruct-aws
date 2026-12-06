import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { getError, given, then, when } from 'test-fns';

import { getMockedAwsApiContext } from '@/src/.test/getMockedAwsApiContext';
import { getEc2Instance } from '@/src/domain.operations/ec2Instance/getEc2Instance';
import { setEc2InstanceSession } from '@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession';
import { getRdsCluster } from '@/src/domain.operations/rdsCluster/getRdsCluster';

import { setSsmVpcTunnel } from './setSsmVpcTunnel';
import { getVpcTunnelHash } from './utils/getVpcTunnelHash';

// note: setSsmVpcTunnel requires integration testing since it spawns real aws ssm processes
// these unit tests focus on the CLOSED status path which can be tested without AWS,
// and on the one OPEN step before the spawn: the bastion wake, stubbed to stop the run there
jest.mock('@/src/domain.operations/ec2Instance/getEc2Instance');
jest.mock('@/src/domain.operations/ec2InstanceSession/setEc2InstanceSession');
jest.mock('@/src/domain.operations/rdsCluster/getRdsCluster');

describe('setSsmVpcTunnel', () => {
  const tunnelRef = {
    account: '123456789012',
    region: 'us-east-1',
    via: { mechanism: 'aws.ssm' as const, bastion: { exid: 'test-bastion' } },
    into: { cluster: { name: 'test-db' } },
    from: { host: 'localhost', port: 19878 },
  };

  given('a tunnel with CLOSED status desired', () => {
    when('no cache file exists', () => {
      let result: Awaited<ReturnType<typeof setSsmVpcTunnel>>;

      then('it should return CLOSED status', async () => {
        const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
        await fs.mkdir(cacheDir, { recursive: true });

        result = await setSsmVpcTunnel(
          { ...tunnelRef, status: 'CLOSED' },
          getMockedAwsApiContext({ cacheDir }),
        );

        await fs.rm(cacheDir, { recursive: true });
      });

      then('status should be CLOSED', () => {
        expect(result.status).toBe('CLOSED');
        expect(result).toMatchSnapshot();
      });
    });

    when('cache file exists with dead process', () => {
      let result: Awaited<ReturnType<typeof setSsmVpcTunnel>>;

      then('it should cleanup and return CLOSED', async () => {
        const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
        await fs.mkdir(cacheDir, { recursive: true });

        // write cache file with invalid pid
        const context = getMockedAwsApiContext({ cacheDir });
        const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
        const cacheFilePath = path.join(cacheDir, `${hash}.json`);
        await fs.writeFile(
          cacheFilePath,
          JSON.stringify({ pid: 999999999, tunnel: tunnelRef }),
        );

        result = await setSsmVpcTunnel(
          { ...tunnelRef, status: 'CLOSED' },
          context,
        );

        // verify cache file was deleted
        const fileExists = await fs
          .access(cacheFilePath)
          .then(() => true)
          .catch(() => false);
        expect(fileExists).toBe(false);

        await fs.rm(cacheDir, { recursive: true });
      });

      then('status should be CLOSED', () => {
        expect(result.status).toBe('CLOSED');
        expect(result).toMatchSnapshot();
      });
    });
  });

  // note: OPEN status tests require integration tests with real AWS SSM
  // see setSsmVpcTunnel.integration.test.ts for full coverage

  given('negative path: corrupted cache file on CLOSED request', () => {
    when('cache file contains invalid JSON', () => {
      then('it should throw parse error', async () => {
        const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
        await fs.mkdir(cacheDir, { recursive: true });

        // write corrupted cache file
        const context = getMockedAwsApiContext({ cacheDir });
        const hash = getVpcTunnelHash({ for: { tunnel: tunnelRef } });
        const cacheFilePath = path.join(cacheDir, `${hash}.json`);
        await fs.writeFile(cacheFilePath, 'not valid json {{{');

        const error = await getError(
          setSsmVpcTunnel({ ...tunnelRef, status: 'CLOSED' }, context),
        );

        expect(error).toBeInstanceOf(SyntaxError);
        expect(error.message).toContain('JSON');

        await fs.rm(cacheDir, { recursive: true });
      });
    });
  });

  given('a bastion whose ec2 session already reads active (mid-boot)', () => {
    beforeEach(() => {
      (getEc2Instance as jest.Mock).mockResolvedValue({
        id: 'i-0abc123',
        exid: 'test-bastion',
      });
      (getRdsCluster as jest.Mock).mockResolvedValue({
        host: 'db.internal',
        port: 5432,
      });
      (setEc2InstanceSession as jest.Mock).mockRejectedValue(
        new Error('stop before the tunnel spawns'),
      );
    });

    when('[t1] a tunnel is opened', () => {
      then(
        'it still asks the set for an active session, since the set owns the ssm wait',
        async () => {
          const cacheDir = path.join(os.tmpdir(), `tunnel-test-${Date.now()}`);
          await fs.mkdir(cacheDir, { recursive: true });
          const context = getMockedAwsApiContext({ cacheDir });

          const error = await getError(
            setSsmVpcTunnel(
              {
                ...tunnelRef,
                from: { host: 'localhost', port: 19879 },
                status: 'OPEN',
              },
              context,
            ),
          );

          // the set ran, and its error came through unwrapped
          expect(error.message).toContain('stop before the tunnel spawns');
          expect(setEc2InstanceSession).toHaveBeenCalledTimes(1);
          expect(
            (setEc2InstanceSession as jest.Mock).mock.calls[0][0],
          ).toMatchSnapshot();
          expect(setEc2InstanceSession).toHaveBeenCalledWith(
            {
              session: {
                instance: tunnelRef.via.bastion,
                status: 'active',
              },
            },
            context,
          );

          await fs.rm(cacheDir, { recursive: true });
        },
      );
    });
  });
});
