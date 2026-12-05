import { DeleteBucketPolicyCommand, S3Client } from '@aws-sdk/client-s3';
import type { ContextLogTrail } from 'sdk-logs';

import { getAwsClientConfig } from '@/src/access/sdks/getAwsClientConfig';
import type { ContextAwsApi } from '@/src/domain.objects/ContextAwsApi';

/**
 * .what = drops the bucket's resource policy
 * .why = raw i/o communicator; idempotent — aws no-ops when the bucket has no policy, and an
 *   absent parent bucket (NoSuchBucket) is already in the desired state
 */
export const delBucketPolicy = async (
  input: { name: string },
  context: ContextAwsApi & ContextLogTrail,
): Promise<void> => {
  // create s3 client
  const s3 = new S3Client(
    getAwsClientConfig({ region: context.aws.credentials.region }),
  );

  // drop the resource policy; an absent bucket means no policy to drop (idempotent)
  // .note = match on error.name, not `instanceof NoSuchBucket`: aws-sdk v3 can bundle a
  //   duplicate sdk copy that breaks the prototype chain (same boundary idiom as delParameter)
  try {
    await s3.send(new DeleteBucketPolicyCommand({ Bucket: input.name }));
  } catch (error) {
    if (error instanceof Error && error.name === 'NoSuchBucket') return;
    throw error;
  }
};
