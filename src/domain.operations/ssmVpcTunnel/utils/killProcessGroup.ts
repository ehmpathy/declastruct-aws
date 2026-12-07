import { isNoSuchProcessError } from './isNoSuchProcessError';

/**
 * .what = sends SIGTERM to a tunnel's whole process group, or to its pid alone
 * .why = the tunnel spawns `aws ssm start-session`, which spawns the plugin;
 *        a kill of the `aws` pid alone can orphan the plugin, while the group
 *        (the spawn is detached, so the pid leads its group) reaches both
 * .note = a pid that leads no group (ESRCH on the group) falls back to the pid;
 *         a pid that already exited (ESRCH on the pid) is the desired end
 * .note = named `kill*` beside `killProcessOnPort`: a signal sender is an imperative
 *         command, not a domain operation, so the get/set/gen/del verbs do not apply
 */
export const killProcessGroup = (input: { pid: number }): void => {
  try {
    process.kill(-input.pid, 'SIGTERM');
  } catch (error) {
    if (!isNoSuchProcessError({ error })) throw error;
    try {
      process.kill(input.pid, 'SIGTERM');
    } catch (errorPid) {
      if (!isNoSuchProcessError({ error: errorPid })) throw errorPid;
    }
  }
};
