#!/usr/bin/env bash
# Says in the pull request how its preview is: `comment.sh building|ready|failed|closed`.
# There is one comment, which is written over, so that nobody hears of it each time.
set -euo pipefail

mark='<!-- preview -->'
log="[Log]($GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID)"
# While the newest is built, and also when it fails, the one before can still be opened.
address=$(curl -fsS --max-time 10 "$DOOR/status/$PR" | jq -r '.address // empty' || true)
preview=${address:+"[${address#https://}]($address)"}
case $1 in
  building) status="🔄 Building · $log" ;;
  ready) status="✅ Ready · $log" ;;
  failed) status="❌ Failed · $log" ;;
  closed) status='⚪ Closed' preview='' ;;
  *) echo "What is $1?" >&2; exit 1 ;;
esac

body="$mark
### Preview

| Status | Address | Commit | Updated (UTC) |
| --- | --- | --- | --- |
| $status | ${preview:-–} | ${COMMIT:0:7} | $(date -u '+%Y-%m-%d %H:%M') |"

comments="repos/$GITHUB_REPOSITORY/issues"
id=$(gh api "$comments/$PR/comments?per_page=100" --jq "[.[] | select(.user.type == \"Bot\" and (.body | startswith(\"$mark\"))) | .id][0] // empty")
if [[ $id ]]; then gh api --method PATCH "$comments/comments/$id" --raw-field body="$body" --silent
elif [[ $1 != closed ]]; then gh api --method POST "$comments/$PR/comments" --raw-field body="$body" --silent; fi
