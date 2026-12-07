#!/usr/bin/env bash
######################################################################
# .what = fill provision/aws.auth/account=demo/.env from live aws
#
# .why  = the demo plan reads two values that are not checked in
#         (GROVE_REACH_CAMP_ACCOUNT_ID, GROVE_REACH_CAMP_ROLE_NAME). a fresh
#         worktree lacks the .env; this reads both off the live reach
#         role's trust principal, so no human retypes them. plan and
#         apply then run through ghlitch: rhx provision.declastruct
#
# usage:
#   rhx aws.auth.demo.env                    # plan: show the values
#   rhx aws.auth.demo.env --mode apply       # write the .env
#   rhx aws.auth.demo.env --profile <p>      # default: the shell's creds
#
# guarantee:
#   - read-only against aws: sts get-caller-identity, iam get-role
#   - writes only with --mode apply; only into a gitignored path; never
#     overwrites a .env whose values differ (it shows the diff)
#   - exit 0 = done · 1 = malfunction · 2 = constraint
######################################################################

set -euo pipefail

DOTENV="provision/aws.auth/account=demo/.env"
REACH_ROLE="ehmpathy-demo-for-grove"   # resources.reach.ts role name
ROLE_ARN_PATTERN='^arn:aws:iam::[0-9]{12}:role/([A-Za-z0-9+=,.@_-]+/)*[A-Za-z0-9+=,.@_-]{1,64}$'

show_help() {
  echo "🐢 here's the deal..."
  echo ""
  echo "🐚 aws.auth.demo.env — fill the demo .env from live aws, read-only"
  echo "   ├─ usage"
  echo "   │  └─ rhx aws.auth.demo.env [--mode plan|apply] [--profile <p>]"
  echo "   ├─ options"
  echo "   │  ├─ --mode      plan (default) shows the values · apply writes $DOTENV"
  echo "   │  ├─ --profile   aws profile of the demo account (default: the shell's creds)"
  echo "   │  └─ --help      show this help"
  echo "   └─ example"
  echo "      ├─ use.ehmpathy.demo --owner admin"
  echo "      ├─ rhx aws.auth.demo.env --mode apply"
  echo "      └─ source $DOTENV"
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
    fail_constraint what="$flag requires a value" hint="rhx aws.auth.demo.env --help"
  fi
}

# parse args; rhx passes its own flags through, which we drop
MODE="plan"
PROFILE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    help|--help|-h) show_help ;;
    --mode) require_value flag="$1" value="${2:-}"; MODE="$2"; shift 2 ;;
    --profile) require_value flag="$1" value="${2:-}"; PROFILE="$2"; shift 2 ;;
    --skill|--repo|--role) shift 2 ;;
    *) fail_constraint what="unknown argument: $1" hint="rhx aws.auth.demo.env --help" ;;
  esac
done
if [[ "$MODE" != "plan" && "$MODE" != "apply" ]]; then
  fail_constraint what="--mode must be plan or apply, got: $MODE" hint="rhx aws.auth.demo.env --mode apply"
fi
[[ -n "$PROFILE" ]] && export AWS_PROFILE="$PROFILE"

# run from the repo root, so every path above resolves
REPO_ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || fail_constraint what="not inside a git repo" hint="run from the declastruct-aws repo"
cd "$REPO_ROOT"

# read-only aws call; a failure names the sign-in fix
awsRead() {
  local out
  out=$(aws "$@" --output text 2>&1) || {
    if [[ "$out" == *NoSuchEntity* ]]; then
      fail_constraint what="$REACH_ROLE does not exist yet, so its trust principal cannot be read" hint="ask whoever applied the reach for the pair, per $DOTENV.example"
    fi
    echo "✋ ConstraintError: aws read failed: aws $1 $2" >&2
    echo "   ├─ aws said: $(echo "$out" | tr '\n' ' ')" >&2
    echo "   └─ hint: sign in first: use.ehmpathy.demo --owner admin" >&2
    exit 2
  }
  echo "$out"
}

# whose creds, shown so a wrong account is caught by eye
CALLER=$(awsRead sts get-caller-identity --query Arn)

# the reach pair, off the live role's trust principal
PRINCIPAL=$(awsRead iam get-role --role-name "$REACH_ROLE" --query 'Role.AssumeRolePolicyDocument.Statement[0].Principal.AWS')
if [[ ! "$PRINCIPAL" =~ $ROLE_ARN_PATTERN ]]; then
  fail_constraint what="$REACH_ROLE's trust principal is not one role arn: ${PRINCIPAL//$'\t'/\\t}" hint="fill $DOTENV by hand from $DOTENV.example"
fi
ARN_REST="${PRINCIPAL#arn:aws:iam::}"
CAMP_ACCOUNT_ID="${ARN_REST%%:*}"
CAMP_ROLE_NAME="${PRINCIPAL#*:role/}"

# the .env body
BODY="# demo plan values, read from live aws by rhx aws.auth.demo.env — gitignored
export GROVE_REACH_CAMP_ACCOUNT_ID=$CAMP_ACCOUNT_ID
export GROVE_REACH_CAMP_ROLE_NAME=$CAMP_ROLE_NAME"

echo "🐢 read from live aws"
echo ""
echo "🐚 aws.auth.demo.env --mode $MODE"
echo "   ├─ caller: $CALLER"
echo "   ├─ GROVE_REACH_CAMP_ACCOUNT_ID=$CAMP_ACCOUNT_ID"
echo "   ├─ GROVE_REACH_CAMP_ROLE_NAME=$CAMP_ROLE_NAME (off $REACH_ROLE's trust principal)"

# plan: stop here
if [[ "$MODE" == "plan" ]]; then
  echo "   └─ plan only; to write it: rhx aws.auth.demo.env --mode apply"
  exit 0
fi

# apply: only into a gitignored path
if ! git check-ignore -q "$DOTENV"; then
  fail_constraint what="$DOTENV is not gitignored; refuse to write it" hint="add .env to .gitignore first"
fi

# apply: never overwrite a .env with other values
if [[ -f "$DOTENV" ]]; then
  if [[ "$(grep '^export GROVE_REACH_CAMP_' "$DOTENV" | sort)" == "$(echo "$BODY" | grep '^export ' | sort)" ]]; then
    echo "   └─ ✓ $DOTENV already has these values; next: source $DOTENV"
    exit 0
  fi
  echo "✋ ConstraintError: $DOTENV exists with other values; not overwritten" >&2
  echo "   ├─ found:" >&2
  grep '^export ' "$DOTENV" | sed 's/^/   │  /' >&2
  echo "   └─ hint: delete it to take the live values, then rerun with --mode apply" >&2
  exit 2
fi

printf '%s\n' "$BODY" > "$DOTENV"
echo "   └─ ✓ wrote $DOTENV; next: source $DOTENV"
