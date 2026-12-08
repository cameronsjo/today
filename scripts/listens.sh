#!/usr/bin/env bash
# Listen counts from the counter's Analytics Engine dataset: unique listeners
# and plays per episode, plays by app, and when the newest data point arrived.
#
# Listeners count distinct daily indexes (an index is per IP and user agent per
# UTC day), so one person on two days or two devices counts twice, and apps
# that fetch on a server count once for everyone they serve: read it as a lower
# bound for those apps. Plays are weighted by _sample_interval; listeners are an
# unweighted COUNT(DISTINCT index1), so a lower bound if Analytics Engine samples. Bots are left
# out of both; test agents (telemetry-test/*) too, unless --include-test.
#
# Token: an Account Analytics: Read API token for one account, in the macOS
# keychain as the-context-listens (never printed). Account id: CLOUDFLARE_ACCOUNT_ID,
# else the keychain item's account field.
#
# Usage: bash scripts/listens.sh [--include-test] [--days N]
set -euo pipefail

item="the-context-listens"
dataset="the_context_listens"
include_test=0
days=30

die() { echo "[listens] $*" >&2; exit 1; }
while (( $# )); do
  case "$1" in
    --include-test) include_test=1 ;;
    --days)
      (( $# >= 2 )) || die "--days needs a number"
      shift; days="$1" ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) die "unknown argument '$1' (try --help)" ;;
  esac
  shift
done
if ! [[ "$days" =~ ^[0-9]{1,3}$ ]] || (( days < 1 )); then
  die "--days takes a whole number from 1 to 999; got '$days'"
fi

for tool in security curl jq; do
  command -v "$tool" >/dev/null || die "needs $tool on PATH"
done

account="${CLOUDFLARE_ACCOUNT_ID:-}"
if [ -z "$account" ]; then
  account=$(security find-generic-password -s "$item" 2>/dev/null | sed -n 's/^ *"acct"<blob>="\(.*\)"$/\1/p' || true)
fi
[[ "$account" =~ ^[0-9a-f]{32}$ ]] || die "expected CLOUDFLARE_ACCOUNT_ID (or the keychain item's account field) to be a 32-hex account id"
token=$(security find-generic-password -s "$item" -w 2>/dev/null) || die "no keychain item '$item'; see docs/runbooks/podcast-listens.md"
[ -n "$token" ] || die "keychain item '$item' is empty"

body=$(mktemp)
trap 'rm -f "$body"' EXIT

# One SQL query; prints the response's data array. Aborts on a non-2xx, an
# errors field, or a reply that is not the expected shape.
query() {
  local status
  status=$(curl -sS -o "$body" -w '%{http_code}' --max-time 30 -X POST \
    -H @<(printf 'Authorization: Bearer %s\n' "$token") \
    --data-binary "$1" \
    "https://api.cloudflare.com/client/v4/accounts/$account/analytics_engine/sql") || die "could not reach the Analytics Engine SQL API"
  [[ "$status" =~ ^2[0-9][0-9]$ ]] || die "Analytics Engine answered HTTP $status: $(head -c 300 "$body")"
  jq -e 'type == "object" and (has("errors") | not) and (.data | type == "array")' "$body" >/dev/null \
    || die "Analytics Engine reply has errors or no data: $(head -c 300 "$body")"
  jq -c '.data' "$body"
}

where="timestamp > NOW() - INTERVAL '$days' DAY AND blob3 = '0'"
(( include_test )) || where="$where AND blob4 != 'test'"

episodes=$(query "SELECT blob1 AS episode, COUNT(DISTINCT index1) AS listeners, SUM(_sample_interval) AS plays FROM $dataset WHERE $where GROUP BY episode ORDER BY episode DESC FORMAT JSON")
apps=$(query "SELECT blob2 AS app, SUM(_sample_interval) AS plays FROM $dataset WHERE $where GROUP BY app ORDER BY plays DESC FORMAT JSON")
bots=$(query "SELECT SUM(_sample_interval) AS plays FROM $dataset WHERE timestamp > NOW() - INTERVAL '$days' DAY AND blob3 = '1' FORMAT JSON")
newest=$(query "SELECT MAX(timestamp) AS newest FROM $dataset FORMAT JSON")

echo "Episodes, last $days days$( (( include_test )) && echo ', test agents included'):"
printf '%s' "$episodes" | jq -r '(["episode", "listeners", "plays"] | @tsv), (.[] | [.episode, .listeners, .plays] | @tsv)' | column -t
echo
echo "Plays by app:"
printf '%s' "$apps" | jq -r '(["app", "plays"] | @tsv), (.[] | [.app, .plays] | @tsv)' | column -t -s $'\t'
echo
echo "Bot plays (not counted above): $(printf '%s' "$bots" | jq -r '.[0].plays // 0')"
echo "Newest data point: $(printf '%s' "$newest" | jq -r '.[0].newest // "none yet"')"
