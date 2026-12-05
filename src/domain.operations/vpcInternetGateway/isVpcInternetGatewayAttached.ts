import type { InternetGateway } from '@aws-sdk/client-ec2';

/**
 * .what = whether an internet gateway shows an available attachment to the given vpc
 * .why = ec2 describe lags an attach call; a write path polls on this before its read-back
 * .note = ec2 reports 'available' for an attached gateway, a value its sdk enum omits, so
 *   the attachment status is compared as a string, as getOneVpcInternetGateway does
 */
export const isVpcInternetGatewayAttached = (input: {
  igw: InternetGateway | null;
  vpcId: string;
}): boolean =>
  (input.igw?.Attachments ?? []).some(
    (attachment) =>
      attachment.VpcId === input.vpcId &&
      (attachment.State as string) === 'available',
  );
