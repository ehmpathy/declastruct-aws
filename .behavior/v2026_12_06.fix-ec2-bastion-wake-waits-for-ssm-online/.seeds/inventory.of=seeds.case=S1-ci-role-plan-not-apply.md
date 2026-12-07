# S1 — ci role: plan, never apply

## .said
1.vision approved. one bound: the ci role re-apply (provision/aws.auth, the two ssm actions) is an aws iam write; write the change and its plan output, but do not apply it. put the exact apply command in your ask list for the commander, and keep every other step moving meanwhile.

## .settled
- 1.vision is approved
- the ci role change in `provision/aws.auth` (the two ssm actions) is written and planned, never applied by the driver
- the plan output is kept as an artifact
- the exact apply command goes on the ask list for the commander
- every other step proceeds; the apply that awaits the commander blocks no stone

## .landed
- `provision/aws.auth/resources.common.ts` — both actions added to the "SSM Sessions" statement
- `5.1.execution.ci-role-plan.md` — the plan tally (KEEP 5, UPDATE 2) and the exact apply commands for the commander
- no apply was run
