import type { InternetGateway } from '@aws-sdk/client-ec2';

import { isVpcInternetGatewayAttached } from './isVpcInternetGatewayAttached';

// note: the sdk enum omits 'available'; the cast lets a fixture carry what ec2 returns
const genIgw = (
  attachments: { VpcId: string; State: string }[],
): InternetGateway =>
  ({
    InternetGatewayId: 'igw-0abc',
    Attachments: attachments,
  }) as InternetGateway;

const TEST_CASES = [
  {
    description: 'an attachment to the vpc, available → attached',
    given: { igw: genIgw([{ VpcId: 'vpc-1', State: 'available' }]) },
    expect: { output: true },
  },
  {
    description:
      'no attachments yet, as ec2 reads right after an attach → not attached',
    given: { igw: genIgw([]) },
    expect: { output: false },
  },
  {
    description: 'an attachment still in progress → not attached',
    given: { igw: genIgw([{ VpcId: 'vpc-1', State: 'attaching' }]) },
    expect: { output: false },
  },
  {
    description: 'an available attachment to another vpc → not attached',
    given: { igw: genIgw([{ VpcId: 'vpc-2', State: 'available' }]) },
    expect: { output: false },
  },
  {
    description: 'no gateway read → not attached',
    given: { igw: null },
    expect: { output: false },
  },
];

describe('isVpcInternetGatewayAttached', () => {
  for (const thisCase of TEST_CASES)
    test(thisCase.description, () => {
      expect(
        isVpcInternetGatewayAttached({
          igw: thisCase.given.igw,
          vpcId: 'vpc-1',
        }),
      ).toEqual(thisCase.expect.output);
    });
});
