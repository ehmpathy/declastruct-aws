import { spawn } from 'child_process';
import { given, then, when } from 'test-fns';

import { isProcessAlive } from './isProcessAlive';
import { killProcessGroup } from './killProcessGroup';

describe('killProcessGroup', () => {
  given('a detached process that leads its own group', () => {
    when('[t0] its group is signaled', () => {
      then('the process exits', async () => {
        const plugin = spawn('sleep', ['30'], { detached: true });
        const pluginExited = new Promise((fulfill) =>
          plugin.once('exit', fulfill),
        );

        killProcessGroup({ pid: plugin.pid! });

        await pluginExited;
        expect(isProcessAlive({ pid: plugin.pid! })).toBe(false);
      });
    });
  });

  given('a process that already exited', () => {
    when('[t1] its group is signaled', () => {
      then('it returns without a throw', async () => {
        const plugin = spawn('true', [], { detached: true });
        await new Promise((fulfill) => plugin.once('exit', fulfill));

        expect(() => killProcessGroup({ pid: plugin.pid! })).not.toThrow();
      });
    });
  });
});
