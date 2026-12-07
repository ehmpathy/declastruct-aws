import { delSession } from './delSession';
import { getOneAgentStatus } from './getOneAgentStatus';
import { getOneSessionHealth } from './getOneSessionHealth';
import { isSsmSessionEndedError } from './isSsmSessionEndedError';
import { setSession } from './setSession';

/**
 * .what = dao-style SDK wrapper for AWS SSM Session Manager
 * .why = provides raw i/o communicator operations for SSM sessions
 * .note = `isSessionEndedError` reads the answer aws gives a terminate of an ended session
 */
export const sdkSsmSession = {
  delSession,
  getOneAgentStatus,
  getOneSessionHealth,
  isSessionEndedError: isSsmSessionEndedError,
  setSession,
};
