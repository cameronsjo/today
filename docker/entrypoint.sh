#!/usr/bin/env bash
# Build and publish once a day at BUILD_AT (container local time), and once at
# start when RUN_ON_START=true. A failed build leaves yesterday's page up.
set -uo pipefail

BUILD_AT="${BUILD_AT:-06:00}"
SITE="${SITE_DIR:-/app/site}"
# Longest the podcast may take (script, speech, encoding) before the page publishes without it.
PODCAST_TIME_LIMIT=15m
PODCAST_KILL_AFTER=30s

# Today's podcast episode (harness/podcast.ts). It skips itself without
# GEMINI_API_KEY. A failure or timeout is reported and the page publishes anyway,
# so this always returns 0.
podcast() {
  local plog rc
  plog=$(mktemp)
  timeout --kill-after="$PODCAST_KILL_AFTER" "$PODCAST_TIME_LIMIT" bun /app/harness/podcast.ts "$SITE" 2>&1 | tee "$plog"
  rc=${PIPESTATUS[0]}
  if (( rc != 0 )); then
    (( rc == 124 )) && echo "[podcast] timed out after $PODCAST_TIME_LIMIT" | tee -a "$plog"
    echo "[newtab] podcast failed (exit $rc) $(date -Is); publishing the page without today's episode" >&2
    bun /app/harness/notify.ts "The Context: today's episode failed; the page still published" "$plog" || true
  fi
  rm -f "$plog"
  return 0
}

publish() {
  echo "[newtab] build started $(date -Is)"
  # Keep a copy of this build's output so a failure ping can say what went wrong.
  local log
  log=$(mktemp)
  # pipefail (set above) makes the tee pipeline fail when the build does.
  # The podcast step sits between build and publish so its episode goes out in the
  # same single force-push as the page; it never fails this chain.
  if { pnpm --silent site:build && podcast && bash /app/docker/publish-pages.sh; } 2>&1 | tee "$log"; then
    echo "[newtab] published $(date -Is)"
    # Web Push to the reader's devices; skips itself unless VAPID keys and PUSH_SUBSCRIPTIONS are set.
    bun /app/harness/push.ts "$SITE" || true
  else
    echo "[newtab] build failed $(date -Is); the previous page stays up" >&2
    # NOTIFY_URL (an ntfy topic or any plain-text webhook) gets the end of the log.
    bun /app/harness/notify.ts "The Context: build failed, yesterday's page is still up" "$log" || true
  fi
  rm -f "$log"
}

if [[ "${RUN_ON_START:-false}" == "true" ]]; then publish; fi

while true; do
  now=$(date +%s)
  next=$(date -d "today ${BUILD_AT}" +%s)
  (( next <= now )) && next=$(date -d "tomorrow ${BUILD_AT}" +%s)
  echo "[newtab] next build $(date -d "@${next}" -Is)"
  sleep $(( next - now ))
  publish
done
