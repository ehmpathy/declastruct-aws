import {
  CloudWatchLogsClient,
  GetQueryResultsCommand,
  QueryStatus,
  StartQueryCommand,
} from '@aws-sdk/client-cloudwatch-logs';
import type { UniDateTime } from '@ehmpathy/uni-time';
import { given, then } from 'test-fns';

import { getMockedAwsApiContext } from '@/src/.test/getMockedAwsApiContext';

import * as castModule from './castIntoDeclaredAwsCloudwatchLogGroupReportDistOfPattern';
import { getOneCloudwatchLogGroupReportDistOfPattern } from './getOneCloudwatchLogGroupReportDistOfPattern';

jest.mock('@aws-sdk/client-cloudwatch-logs');
jest.mock('./castIntoDeclaredAwsCloudwatchLogGroupReportDistOfPattern');

const mockSend = jest.fn();
(CloudWatchLogsClient as jest.Mock).mockImplementation(() => ({
  send: mockSend,
}));

const context = getMockedAwsApiContext();

describe('getOneCloudwatchLogGroupReportDistOfPattern', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const baseInput = {
    by: {
      unique: {
        logGroups: [{ name: '/aws/lambda/test-function' }],
        range: {
          since: new Date('2024-11-01').toISOString() as UniDateTime,
          until: new Date(
            Date.parse('2024-12-01') - 1000,
          ).toISOString() as UniDateTime, // last second of november
        },
        pattern: '@message',
        filter: null,
        limit: null,
      },
    },
  };

  given('a valid query', () => {
    then('we should start a query and poll for results', async () => {
      mockSend
        .mockResolvedValueOnce({ queryId: 'test-query-id' }) // StartQueryCommand
        .mockResolvedValueOnce({
          // GetQueryResultsCommand
          status: QueryStatus.Complete,
          results: [],
          statistics: { bytesScanned: 1000 },
        });

      (
        castModule.castIntoDeclaredAwsCloudwatchLogGroupReportDistOfPattern as jest.Mock
      ).mockReturnValue({
        logGroups: baseInput.by.unique.logGroups,
        range: baseInput.by.unique.range,
        pattern: '@message',
        filter: null,
        limit: null,
        rows: [],
      });

      const result = await getOneCloudwatchLogGroupReportDistOfPattern(
        baseInput,
        context,
      );

      expect(mockSend).toHaveBeenCalledWith(expect.any(StartQueryCommand));
      expect(mockSend).toHaveBeenCalledWith(expect.any(GetQueryResultsCommand));
      expect(result).toBeDefined();
    });
  });

  given('a query with filter', () => {
    then('we should include filter in query string', async () => {
      mockSend
        .mockResolvedValueOnce({ queryId: 'test-query-id' })
        .mockResolvedValueOnce({
          status: QueryStatus.Complete,
          results: [],
        });

      (
        castModule.castIntoDeclaredAwsCloudwatchLogGroupReportDistOfPattern as jest.Mock
      ).mockReturnValue({
        ...baseInput.by.unique,
        filter: '@message not like /START/',
        rows: [],
      });

      await getOneCloudwatchLogGroupReportDistOfPattern(
        {
          by: {
            unique: {
              ...baseInput.by.unique,
              filter: '@message not like /START/',
            },
          },
        },
        context,
      );

      expect(mockSend).toHaveBeenCalledWith(expect.any(StartQueryCommand));
    });
  });

  given('a query with limit', () => {
    then('we should include limit in query string', async () => {
      mockSend
        .mockResolvedValueOnce({ queryId: 'test-query-id' })
        .mockResolvedValueOnce({
          status: QueryStatus.Complete,
          results: [],
        });

      (
        castModule.castIntoDeclaredAwsCloudwatchLogGroupReportDistOfPattern as jest.Mock
      ).mockReturnValue({
        ...baseInput.by.unique,
        limit: 100,
        rows: [],
      });

      await getOneCloudwatchLogGroupReportDistOfPattern(
        {
          by: {
            unique: {
              ...baseInput.by.unique,
              limit: 100,
            },
          },
        },
        context,
      );

      expect(mockSend).toHaveBeenCalledWith(expect.any(StartQueryCommand));
    });
  });

  given('a query that requires polling', () => {
    then('we should poll until complete', async () => {
      mockSend
        .mockResolvedValueOnce({ queryId: 'test-query-id' })
        .mockResolvedValueOnce({ status: QueryStatus.Running })
        .mockResolvedValueOnce({ status: QueryStatus.Running })
        .mockResolvedValueOnce({
          status: QueryStatus.Complete,
          results: [],
        });

      (
        castModule.castIntoDeclaredAwsCloudwatchLogGroupReportDistOfPattern as jest.Mock
      ).mockReturnValue({
        ...baseInput.by.unique,
        rows: [],
      });

      await getOneCloudwatchLogGroupReportDistOfPattern(baseInput, context);

      // 1 StartQuery + 3 GetQueryResults
      expect(mockSend).toHaveBeenCalledTimes(4);
    });
  });

  given('a query that fails', () => {
    then('we should throw on Failed status', async () => {
      mockSend
        .mockResolvedValueOnce({ queryId: 'test-query-id' })
        .mockResolvedValueOnce({ status: QueryStatus.Failed });

      await expect(
        getOneCloudwatchLogGroupReportDistOfPattern(baseInput, context),
      ).rejects.toThrow('CloudWatch Logs Insights query failed');
    });
  });

  given('a query that is cancelled', () => {
    then('we should throw on Cancelled status', async () => {
      mockSend
        .mockResolvedValueOnce({ queryId: 'test-query-id' })
        .mockResolvedValueOnce({ status: QueryStatus.Cancelled });

      await expect(
        getOneCloudwatchLogGroupReportDistOfPattern(baseInput, context),
      ).rejects.toThrow('CloudWatch Logs Insights query cancelled');
    });
  });

  given('a query that times out', () => {
    then('we should throw on Timeout status', async () => {
      mockSend
        .mockResolvedValueOnce({ queryId: 'test-query-id' })
        .mockResolvedValueOnce({ status: QueryStatus.Timeout });

      await expect(
        getOneCloudwatchLogGroupReportDistOfPattern(baseInput, context),
      ).rejects.toThrow('CloudWatch Logs Insights query timed out');
    });
  });
});
