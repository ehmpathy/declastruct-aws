import type { DeclaredAwsEc2InstanceSession } from '@/src/domain.objects/DeclaredAwsEc2InstanceSession';

/**
 * .what = tells whether a session needs no transition to reach the desired status
 * .why = names the skip test of setEc2InstanceSession; an active session never settles on the ec2 status alone, since it still owes the ssm wait
 */
export const isEc2InstanceSessionSettled = (input: {
  current: Pick<DeclaredAwsEc2InstanceSession, 'status'> | null;
  desired: Pick<DeclaredAwsEc2InstanceSession, 'status'>;
}): boolean => {
  // an active session owes the ssm wait, so it never settles on the ec2 status alone
  if (input.desired.status === 'active') return false;

  return input.current?.status === input.desired.status;
};
