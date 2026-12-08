#!/usr/bin/env bash
# Build and publish once a day at BUILD_AT (container local time), and once at
# start when RUN_ON_START=true. A failed build leaves yesterday's page up.
set -uo pipefail

BUILD_AT="${BUILD_AT:-05:00}"
SITE="${SITE_DIR:-/app/site}"
# Longest the podcast may take (script, speech, encoding) before the run gives up on today's episode.
PODCAST_TIME_LIMIT=15m
PODCAST_KILL_AFTER=30s
# Longest the transcript step may take; it runs after the episode is live, so a
# slow or failed transcript never costs the episode. 8 minutes of audio took 78 s.
TRANSCRIBE_TIME_LIMIT="${TRANSCRIBE_TIME_LIMIT:-6m}"
export TRANSCRIBE_TIME_LIMIT
# Each run's output is also kept in LOG_DIR/<date>.log on the state volume, so the
# podcast script (the transcript) and a failure's cause survive a redeploy, which
# recreates the container and drops its docker log. Kept LOG_KEEP_DAYS days.
LOG_DIR="${LOG_DIR:-/data/logs}"
LOG_KEEP_DAYS=14

# Today's podcast episode (harness/podcast.ts), made after the page is already
# published. Returns 0 only when an episode was made and needs publishing. A skip
# (no GEMINI_API_KEY, exit EXIT_SKIPPED in podcast.ts) is quiet; a failure or
# timeout is reported.
PODCAST_EXIT_SKIPPED=3
podcast() {
  local plog rc
  plog=$(mktemp)
  # One date for the episode, its publish and its transcript, even if the run crosses midnight.
  EPISODE_DATE="$(date +%F)"
  export EPISODE_DATE
  timeout --kill-after="$PODCAST_KILL_AFTER" "$PODCAST_TIME_LIMIT" bun /app/harness/podcast.ts "$SITE" 2>&1 | tee "$plog"
  rc=${PIPESTATUS[0]}
  if (( rc != 0 && rc != PODCAST_EXIT_SKIPPED )); then
    (( rc == 124 )) && echo "[podcast] timed out after $PODCAST_TIME_LIMIT" | tee -a "$plog"
    echo "[newtab] podcast failed (exit $rc) $(date -Is); today's page is up without a new episode" >&2
    bun /app/harness/notify.ts "The Context: today's episode failed; the page still published" "$plog" || true
  fi
  rm -f "$plog"
  return "$rc"
}

# Second publish, adding the episode. The page is already live, so a failure here
# costs only the episode.
publish_episode() {
  local elog rc=0
  elog=$(mktemp)
  if EPISODE_MADE="$EPISODE_DATE" bash /app/docker/publish-pages.sh 2>&1 | tee "$elog"; then
    echo "[newtab] published today's episode $(date -Is)"
  else
    rc=1
    echo "[newtab] episode publish failed $(date -Is); the page is up without it" >&2
    bun /app/harness/notify.ts "The Context: today's episode was made but not published" "$elog" || true
  fi
  rm -f "$elog"
  # Non-zero stops the transcript step: it promises a live episode.
  return "$rc"
}

# Today's transcript (harness/transcribe.ts), made after the episode is live.
# Returns 0 only when a transcript was written and needs publishing. A skip (no
# transcriber configured, or no episode today) is quiet; transcribe.ts sends its
# own failure ping naming the stage, and a timeout is reported here.
transcribe() {
  local rc
  timeout --kill-after="$PODCAST_KILL_AFTER" "$TRANSCRIBE_TIME_LIMIT" bun /app/harness/transcribe.ts "$SITE"
  rc=$?
  # 124: timeout stopped it; 137: it ignored that and was killed after PODCAST_KILL_AFTER.
  if (( rc == 124 || rc == 137 )); then
    local why="timed out after $TRANSCRIBE_TIME_LIMIT"
    (( rc == 137 )) && why="was killed (exit 137: past the time limit, or out of memory)"
    echo "[transcribe] $why; today's episode is live without a transcript" >&2
    echo "[transcribe] $why" | bun /app/harness/notify.ts "The Context: today's transcript stopped; the episode is live" || true
  fi
  return "$rc"
}

# Third publish, adding the transcript to the feed. A failure costs only the transcript.
publish_transcript() {
  if bash /app/docker/publish-pages.sh; then
    echo "[newtab] published today's transcript $(date -Is)"
  else
    echo "[newtab] transcript publish failed $(date -Is); the episode is up without it" >&2
  fi
}

publish() {
  echo "[newtab] build started $(date -Is)"
  # Keep a copy of this build's output so a failure ping can say what went wrong.
  local log
  log=$(mktemp)
  # pipefail (set above) makes the tee pipeline fail when the build does.
  # The page publishes first and never waits on the podcast; the episode follows
  # in a second publish once it is made.
  if { pnpm --silent site:build && bash /app/docker/publish-pages.sh; } 2>&1 | tee "$log"; then
    echo "[newtab] published $(date -Is)"
    # Web Push to the reader's devices; skips itself unless VAPID keys and PUSH_SUBSCRIPTIONS are set.
    bun /app/harness/push.ts "$SITE" || true
    podcast && publish_episode && transcribe && publish_transcript
  else
    echo "[newtab] build failed $(date -Is); the previous page stays up" >&2
    # NOTIFY_URL (an ntfy topic or any plain-text webhook) gets the end of the log.
    bun /app/harness/notify.ts "The Context: build failed, yesterday's page is still up" "$log" || true
  fi
  rm -f "$log"
}

# Run one command with its output also appended to today's file in LOG_DIR, after
# pruning files older than LOG_KEEP_DAYS. An unwritable LOG_DIR costs only the copy.
logged() {
  local file
  file="$LOG_DIR/$(date +%F).log"
  if mkdir -p "$LOG_DIR" 2>/dev/null && touch "$file" 2>/dev/null; then
    find "$LOG_DIR" -maxdepth 1 -name '*.log' -mtime +$(( LOG_KEEP_DAYS - 1 )) -delete 2>/dev/null || true
    "$@" 2>&1 | tee -a "$file"
  else
    echo "[newtab] cannot write $LOG_DIR; this run is in the container log only" >&2
    "$@"
  fi
}

if [[ "${RUN_ON_START:-false}" == "true" ]]; then logged publish; fi

while true; do
  now=$(date +%s)
  next=$(date -d "today ${BUILD_AT}" +%s)
  (( next <= now )) && next=$(date -d "tomorrow ${BUILD_AT}" +%s)
  echo "[newtab] next build $(date -d "@${next}" -Is)"
  sleep $(( next - now ))
  logged publish
done
