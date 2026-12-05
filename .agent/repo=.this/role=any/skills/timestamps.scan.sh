#!/usr/bin/env bash
######################################################################
# .what = list every staged file and line that .husky/check.timestamps.sh would halt on
#
# .why  = the hook halts at the first hit; a large commit needs the full list to mask in one pass
#
# usage:
#   rhx timestamps.scan            # per-file hit counts
#   rhx timestamps.scan --lines    # every file:line
#
# guarantee:
#   - reads the pattern from the hook itself, so the two never drift
#   - read-only; prints line numbers only, never line content
#   - exit 0 = no hits; exit 2 = hits to mask
######################################################################
set -euo pipefail

MODE='counts'
while [[ $# -gt 0 ]]; do
  case "$1" in
    --lines) MODE='lines'; shift ;;
    --help|-h|help) sed -n '2,15p' "$0"; exit 0 ;;
    --skill|--repo|--role) shift 2 ;;  # rhx passthrough
    *) echo "✋ ConstraintError: unknown arg $1; see --help" >&2; exit 2 ;;
  esac
done

ROOT=$(git rev-parse --show-toplevel)
HOOK="$ROOT/.husky/check.timestamps.sh"
[ -f "$HOOK" ] || { echo "✋ ConstraintError: no $HOOK; run declapract fix first" >&2; exit 2; }

# load the pattern vars from the hook: from the first var to the duration pattern
eval "$(sed -n '/^H24=/,/^DURATION_PATTERN=/p' "$HOOK")"

HITS=$(cd "$ROOT" && git -c core.quotepath=off diff --cached --no-renames --name-only --diff-filter=ACMT | while IFS= read -r file; do
  [ -n "$file" ] || continue
  git show ":$file" | LC_ALL=C sed -E "s/$DURATION_PATTERN/\1/g" | { LC_ALL=C grep -nIE "$TIMESTAMP_PATTERN" || true; } | cut -d: -f1 | sed "s|^|$file:|"
done)

echo "🐢 timestamps.scan"
[ -n "$HITS" ] || { echo "   └─ 0 hits in staged files"; exit 0; }
if [ "$MODE" = 'lines' ]; then printf '%s\n' "$HITS" | sed 's/^/   ├─ /'; fi
if [ "$MODE" = 'counts' ]; then printf '%s\n' "$HITS" | cut -d: -f1 | sort | uniq -c | sed 's/^ *\([0-9]*\) \(.*\)$/   ├─ \2: \1/'; fi
echo "   └─ $(printf '%s\n' "$HITS" | wc -l) hits in $(printf '%s\n' "$HITS" | cut -d: -f1 | sort -u | wc -l) files"
exit 2
