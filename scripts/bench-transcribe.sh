#!/usr/bin/env bash
# Time the transcript step's transcriber against one published episode, run on
# the home server (it needs the transcriber's Docker network). Prints the
# seconds taken and whether word timestamps came back, and keeps the reply in
# /tmp/the-context-bench/<date>.json (the test fixture in
# harness/podcast/fixtures/ came from here, trimmed to duration and words).
#
# Usage: ssh <server> 'bash -s' -- <YYYY-MM-DD> < scripts/bench-transcribe.sh
set -uo pipefail
date="${1:?usage: bench-transcribe.sh YYYY-MM-DD}"
[[ "$date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "expected a date like 2026-12-08; got $date" >&2; exit 2; }
base="${PODCAST_AUDIO_BASE:-https://stthecontextpod.blob.core.windows.net/episodes}"
container="${TRANSCRIBER_CONTAINER:-speaches}"
model="${TRANSCRIBE_MODEL:-Systran/faster-whisper-small}"
w=/tmp/the-context-bench; mkdir -p "$w"
curl -sf -o "$w/$date.mp3" "$base/$date.mp3" || { echo "could not download $base/$date.mp3" >&2; exit 1; }
net=$(docker inspect "$container" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}} {{end}}' | awk '{print $1}')
[ -n "$net" ] || { echo "no network for container $container" >&2; exit 1; }
start=$(date +%s)
docker run --rm --network "$net" -v "$w:/w:ro" curlimages/curl:8.11.1@sha256:c1fe1679c34d9784c1b0d1e5f62ac0a79fca01fb6377cdd33e90473c6f9f9a69 -sf \
  -F "file=@/w/$date.mp3" -F "model=$model" -F response_format=verbose_json \
  -F 'timestamp_granularities[]=word' -F language=en --max-time 1200 \
  "http://$container:8000/v1/audio/transcriptions" > "$w/$date.json"
rc=$?
echo "seconds=$(( $(date +%s) - start )) exit=$rc bytes=$(wc -c < "$w/$date.json") cores=$(nproc)"
grep -q '"words"' "$w/$date.json" && echo "word timestamps: yes" || { echo "word timestamps: NO" >&2; exit 1; }
