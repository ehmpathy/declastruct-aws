#!/usr/bin/env bash
######################################################################
# .what = plan, then apply, provision/aws.auth/account=demo in one shell
#
# .why  = the runbook apply took four hand steps (sign in, fill .env by
#         hand, plan, apply). this does them in one call: the reach pair
#         comes from .env, else the shell, else the live role, so no human
#         copies an arn into a file
#
# usage:
#   rhx aws.auth.demo.apply                  # plan only: show the tally
#   rhx aws.auth.demo.apply --mode apply     # plan, then apply that plan
#
# guarantee:
#   - creds are the caller's own shell (sign in first:
#     use.ehmpathy.demo --owner admin); the caller arn shows on screen
#   - plan by default; --mode apply applies the plan made in this same
#     call, never an older file
#   - --mode apply runs only from a human at a tty (or __I_AM_HUMAN=true);
#     a robot gets exit 2
#   - the reach pair comes from .env, else the shell, else the live role;
#     half a pair fails loud
#   - exit 0 = done · 1 = malfunction · 2 = constraint
######################################################################

set -euo pipefail

WISH="provision/aws.auth/account=demo/resources.ts"
INTO="provision/aws.auth/account=demo/.temp/plan.json"
DOTENV="provision/aws.auth/account=demo/.env"
REACH_ROLE="ehmpathy-demo-for-grove"
ROLE_ARN_PATTERN='^arn:aws:iam::[0-9]{12}:role/([A-Za-z0-9+=,.@_-]+/)*[A-Za-z0-9+=,.@_-]{1,64}$'

show_help() {
  echo "🐢 here's the deal..."
  echo ""
  echo "🐚 aws.auth.demo.apply — plan, then apply, the demo auth resources"
  echo "   ├─ usage"
  echo "   │  └─ rhx aws.auth.demo.apply [--mode plan|apply]"
  echo "   ├─ inputs, none typed by hand"
  echo "   │  ├─ creds: your shell; sign in first: use.ehmpathy.demo --owner admin"
  echo "   │  └─ reach pair: $DOTENV, else the shell, else the live role $REACH_ROLE"
  echo "   ├─ options"
  echo "   │  ├─ --mode   plan (default) shows the tally · apply applies that same plan"
  echo "   │  └─ --help   show this help"
  echo "   └─ example"
  echo "      ├─ use.ehmpathy.demo --owner admin"
  echo "      └─ rhx aws.auth.demo.apply --mode apply"
  exit 0
}

# .what = fail as a constraint, with a hint
fail_constraint() {
  local what="" hint="" pair
  for pair in "$@"; do
    case "$pair" in
      what=*) what="${pair#what=}" ;;
      hint=*) hint="${pair#hint=}" ;;
    esac
  done
  echo "✋ ConstraintError: $what" >&2
  echo "   └─ hint: $hint" >&2
  exit 2
}

# .what = fail loud unless a flag that takes a value got one
require_value() {
  local flag="" value="" pair
  for pair in "$@"; do
    case "$pair" in
      flag=*) flag="${pair#flag=}" ;;
      value=*) value="${pair#value=}" ;;
    esac
  done
  if [[ -z "$value" || "$value" == -* ]]; then
    fail_constraint what="$flag requires a value" hint="rhx aws.auth.demo.apply --help"
  fi
}

# .what = is this one role arn?
isRoleArn() { [[ "$1" =~ $ROLE_ARN_PATTERN ]]; }

# .what = the account id of a role arn
asAccountIdFromRoleArn() { local rest="${1#arn:aws:iam::}"; echo "${rest%%:*}"; }

# .what = the role name of a role arn, with its path if any
asRoleNameFromRoleArn() { echo "${1#*:role/}"; }

# .what = the value one key has in .env, read in a subshell so no other
#         .env assignment reaches this skill
asDotenvValue() {
  local key="${1#key=}"
  (
    unset GROVE_REACH_CAMP_ACCOUNT_ID GROVE_REACH_CAMP_ROLE_NAME
    set +u
    # shellcheck disable=SC1090
    source "$DOTENV"
    printf '%s' "${!key:-}"
  )
}

# .what = print counts per plan decision, and each plan entry that is not KEEP
showPlanTally() {
  node -e '
    const plan = JSON.parse(require("fs").readFileSync(process.argv[1]).toString());
    const byAction = {};
    plan.changes.forEach((change) => {
      byAction[change.action] = [...(byAction[change.action] ?? []), change];
    });
    const actions = Object.keys(byAction).sort();
    console.log("🐚 plan tally");
    if (actions.length === 0) console.log("   └─ no changes in the plan");
    actions.forEach((action, index) => {
      const last = index === actions.length - 1;
      console.log(`   ${last ? "└─" : "├─"} ${action}: ${byAction[action].length}`);
      if (action === "KEEP") return;
      byAction[action].forEach((change, changeIndex) => {
        const changeLast = changeIndex === byAction[action].length - 1;
        const slug = change.forResource.slug.replace(/\.[0-9a-f]{32}$/, "");
        console.log(`   ${last ? "  " : "│ "} ${changeLast ? "└─" : "├─"} ${slug}`);
      });
    });
  ' "$INTO"
}

# parse args; rhx passes its own flags through, which we drop
MODE="plan"
while [[ $# -gt 0 ]]; do
  case "$1" in
    help|--help|-h) show_help ;;
    --mode) require_value flag="$1" value="${2:-}"; MODE="$2"; shift 2 ;;
    --skill|--repo|--role) require_value flag="$1" value="${2:-}"; shift 2 ;;
    *) fail_constraint what="unknown argument: $1" hint="rhx aws.auth.demo.apply --help" ;;
  esac
done
if [[ "$MODE" != "plan" && "$MODE" != "apply" ]]; then
  fail_constraint what="--mode must be plan or apply, got: $MODE" hint="rhx aws.auth.demo.apply --mode apply"
fi

# apply is a human act: an iam write on the demo account
if [[ "$MODE" == "apply" && ! -t 0 && "${__I_AM_HUMAN:-}" != "true" ]]; then
  fail_constraint what="--mode apply runs only from a human at a terminal" hint="a human runs: rhx aws.auth.demo.apply --mode apply"
fi

# run from the repo root, so every path resolves
ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || fail_constraint what="not inside a git repo" hint="run from the declastruct-aws clone"
cd "$ROOT"

# prove the caller's creds work, and show whose they are
export AWS_REGION="${AWS_REGION:-us-east-1}"
CALLER=$(aws sts get-caller-identity --query Arn --output text 2>&1) || fail_constraint what="aws creds in this shell do not authenticate" hint="use.ehmpathy.demo --owner admin"

# the reach pair: .env, else the shell, else the live role
SOURCE="live role $REACH_ROLE"
PAIR_ACCOUNT=""
PAIR_ROLE=""
if [[ -f "$DOTENV" ]]; then
  PAIR_ACCOUNT=$(asDotenvValue key=GROVE_REACH_CAMP_ACCOUNT_ID)
  PAIR_ROLE=$(asDotenvValue key=GROVE_REACH_CAMP_ROLE_NAME)
  [[ -n "$PAIR_ACCOUNT$PAIR_ROLE" ]] && SOURCE=".env"
fi
if [[ "$SOURCE" != ".env" && -n "${GROVE_REACH_CAMP_ACCOUNT_ID:-}${GROVE_REACH_CAMP_ROLE_NAME:-}" ]]; then
  SOURCE="shell"
  PAIR_ACCOUNT="${GROVE_REACH_CAMP_ACCOUNT_ID:-}"
  PAIR_ROLE="${GROVE_REACH_CAMP_ROLE_NAME:-}"
fi
if [[ "$SOURCE" != "live role $REACH_ROLE" && ( -z "$PAIR_ACCOUNT" || -z "$PAIR_ROLE" ) ]]; then
  fail_constraint what="the $SOURCE sets only one of GROVE_REACH_CAMP_ACCOUNT_ID, GROVE_REACH_CAMP_ROLE_NAME" hint="set both, or neither to read them off the live role"
fi
if [[ "$SOURCE" == "live role $REACH_ROLE" ]]; then
  PRINCIPAL=$(aws iam get-role --role-name "$REACH_ROLE" \
    --query 'Role.AssumeRolePolicyDocument.Statement[0].Principal.AWS' --output text 2>&1) || {
    if [[ "$PRINCIPAL" == *NoSuchEntity* ]]; then
      fail_constraint what="$REACH_ROLE does not exist yet, so its trust principal cannot be read" hint="fill $DOTENV (see $DOTENV.example) and rerun"
    fi
    echo "$PRINCIPAL" >&2
    echo "💥 MalfunctionError: could not read $REACH_ROLE's trust principal" >&2
    echo "   └─ hint: read aws's reason above" >&2
    exit 1
  }
  isRoleArn "$PRINCIPAL" || fail_constraint what="$REACH_ROLE's trust principal is not one role arn: $PRINCIPAL" hint="fill $DOTENV (see $DOTENV.example) and rerun"
  PAIR_ACCOUNT=$(asAccountIdFromRoleArn "$PRINCIPAL")
  PAIR_ROLE=$(asRoleNameFromRoleArn "$PRINCIPAL")
fi
export GROVE_REACH_CAMP_ACCOUNT_ID="$PAIR_ACCOUNT"
export GROVE_REACH_CAMP_ROLE_NAME="$PAIR_ROLE"

echo "🐢 heres the wave..."
echo ""
echo "🐚 aws.auth.demo.apply --mode $MODE"
echo "   ├─ caller: $CALLER"
echo "   ├─ reach identity from: $SOURCE"
echo "   └─ plan into: $INTO"
echo ""

# plan, always, in this same call
npx declastruct plan --wish "$WISH" --into "$INTO" || {
  echo "💥 MalfunctionError: declastruct plan failed" >&2
  echo "   └─ hint: read its reason above" >&2
  exit 1
}
echo ""
showPlanTally

# plan: stop here
if [[ "$MODE" == "plan" ]]; then
  echo ""
  echo "🐢 plan only; read the tally, then: rhx aws.auth.demo.apply --mode apply"
  exit 0
fi

# apply the plan made above
echo ""
npx declastruct apply --plan "$INTO" || {
  echo "💥 MalfunctionError: declastruct apply failed" >&2
  echo "   └─ hint: read its reason above; rerun to re-plan and retry" >&2
  exit 1
}
echo ""
echo "🐢 cowabunga! applied. a rerun of rhx aws.auth.demo.apply should tally all KEEP"
