#!/usr/bin/env bash
# Deploy the listen counter (worker/listens) to *.workers.dev, then prove it
# redirects. Re-runnable: it reuses the KV namespace and redeploys.
#
#   1. wrangler login, unless already logged in
#   2. find or create the KV namespace the-context-listens-keys
#   3. check wrangler.toml's AUDIO_BASE against the newest live episode's url
#   4. wrangler deploy --message <git sha>, and print the version id
#   5. curl -sI with the probe agent must show 302 to the episode's audio
#
# Usage: bash scripts/deploy-listens.sh
# Env:   PODCAST_SITE_URL    (default https://cameronsjo.github.io/today/)
#        LISTENS_WORKER_URL  (default: the workers.dev URL wrangler prints)
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
dir="$root/worker/listens"
probe_ua="the-context-probe/1"
ns_title="the-context-listens-keys"
site="${PODCAST_SITE_URL:-https://cameronsjo.github.io/today/}"
site="${site%/}/"

die() { echo "[deploy-listens] $*" >&2; exit 1; }
for tool in wrangler jq curl git; do
  command -v "$tool" >/dev/null || die "needs $tool on PATH"
done

# 1. Login.
who=$(wrangler whoami 2>&1 || true)
if [[ "$who" != *"You are logged in"* ]]; then
  wrangler login
fi

# 2. KV namespace for the daily key and the per-listener caps. Run from the repo
# root, which has no wrangler.toml, so wrangler does not prefix the title with
# the Worker's name.
cd "$root"
[ ! -e "$root/wrangler.toml" ] || die "found a wrangler.toml at the repo root; the KV namespace title would get its name as a prefix"
ns_id() { wrangler kv namespace list | jq -r --arg t "$ns_title" '.[] | select(.title == $t) | .id'; }
id=$(ns_id)
if [ -z "$id" ]; then
  echo "[deploy-listens] creating KV namespace $ns_title"
  wrangler kv namespace create "$ns_title" >/dev/null
  id=$(ns_id)
fi
[[ "$id" =~ ^[0-9a-f]{32}$ ]] || die "expected a 32-hex KV namespace id for $ns_title; got '$id'"

# 3. AUDIO_BASE must be where the newest episode really is: the base of the url
# in its sidecar (latest.json names the episode; its url may already be the counter's).
audio_base=$(sed -n 's/^AUDIO_BASE = "\(.*\)"$/\1/p' "$dir/wrangler.toml")
[[ "$audio_base" =~ ^https://[^[:space:]\"?#]+/$ ]] || die "expected AUDIO_BASE in worker/listens/wrangler.toml to be https and end in /; got '$audio_base'"
fetched=$(mktemp)
trap 'rm -f "$fetched"' EXIT
fetch_json() {
  local status
  status=$(curl -sS -o "$fetched" -w '%{http_code}' --max-time 20 "$1") || die "could not fetch $1"
  [[ "$status" =~ ^2[0-9][0-9]$ ]] || die "$1 answered HTTP $status"
}
fetch_json "${site}podcast/latest.json"
file=$(jq -r '.file // empty' "$fetched")
[[ "$file" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}\.mp3$ ]] || die "expected latest.json to name an episode file; got '$file'"
fetch_json "${site}podcast/${file%.mp3}.json"
expected=$(jq -r '.url // empty' "$fetched")
[ "$expected" = "$audio_base$file" ] || die "AUDIO_BASE ($audio_base) is not the base of the newest sidecar's url ('$expected')"

# 4. Deploy from a copy of wrangler.toml with the namespace id filled in.
sed "s/KV_NAMESPACE_ID/$id/" "$dir/wrangler.toml" > "$dir/wrangler.deploy.toml"
sha=$(git -C "$root" rev-parse --short HEAD)
[ -z "$(git -C "$root" status --porcelain -- worker/listens)" ] || sha="$sha-dirty"
out=$(wrangler deploy -c "$dir/wrangler.deploy.toml" --message "$sha" 2>&1) || { printf '%s\n' "$out" >&2; die "wrangler deploy failed"; }
printf '%s\n' "$out" | tail -8
version=$(printf '%s\n' "$out" | sed -n 's/.*Current Version ID: *\([0-9a-f-]*\).*/\1/p' | head -1)
echo "[deploy-listens] version id: ${version:-unknown (see wrangler deployments list)}"
worker="${LISTENS_WORKER_URL:-$(printf '%s\n' "$out" | grep -o 'https://[A-Za-z0-9.-]*\.workers\.dev' | head -1 || true)}"
worker="${worker%/}"
[ -n "$worker" ] || die "could not read the workers.dev URL from wrangler's output; rerun with LISTENS_WORKER_URL=https://<name>.<subdomain>.workers.dev"

# 5. The redirect must work before the builder is pointed at it. A new
# workers.dev name can take a minute to answer, so retry before giving up.
attempts="${PROBE_ATTEMPTS:-6}"
wait_s="${PROBE_WAIT_SECONDS:-10}"
code=""; location=""
for (( i = 1; i <= attempts; i++ )); do
  headers=$(curl -sI -A "$probe_ua" --max-time 20 "$worker/e/$file" | tr -d '\r' || true)
  code=$(printf '%s\n' "$headers" | awk 'NR==1 {print $2}')
  location=$(printf '%s\n' "$headers" | sed -n 's/^[Ll]ocation: *//p' | head -1)
  [ "$code" = "302" ] && [ "$location" = "$expected" ] && break
  if (( i < attempts )); then
    echo "[deploy-listens] probe $i/$attempts: HTTP ${code:-none}; retrying in ${wait_s}s"
    sleep "$wait_s"
  fi
done
if [ "$code" != "302" ] || [ "$location" != "$expected" ]; then
  die "the deploy succeeded (version ${version:-unknown}), but the probe expected 302 to $expected and got HTTP ${code:-none}, Location '${location}' after $attempts tries. Rerun this script in a minute; do not point the builder at the Worker until it passes"
fi
echo "[deploy-listens] PASS: $worker/e/$file answers 302 to $location"
echo "[deploy-listens] builder settings: PODCAST_ENCLOSURE_PREFIX=$worker/e/ PODCAST_AUDIO_BASE=$audio_base"
