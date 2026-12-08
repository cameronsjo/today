#!/usr/bin/env bash
# Test helper for harness/entrypoint.test.ts. Runs entrypoint.sh's publish() with stubs; prints the order of steps for each podcast exit code.
set -uo pipefail
ep="$1"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/app/docker" "$T/app/harness" "$T/bin"
# The Nth publish fails when PUBLISH_FAIL_ON=N, to exercise the second-publish failure.
cat > "$T/app/docker/publish-pages.sh" <<EOF
n=\$(( \$(cat "$T/publishes" 2>/dev/null || echo 0) + 1 )); echo "\$n" > "$T/publishes"
echo "STEP publish"
[ "\$n" != "\${PUBLISH_FAIL_ON:-0}" ]
EOF
# GNU timeout is missing on macOS; drop its options and duration and run the command.
cat > "$T/bin/timeout" <<'EOF'
#!/usr/bin/env bash
while [[ "$1" == --* ]]; do shift; done
shift
exec "$@"
EOF
cat > "$T/bin/pnpm" <<'EOF'
#!/usr/bin/env bash
echo "STEP build"
EOF
cat > "$T/bin/bun" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  */podcast.ts) echo "STEP podcast"; exit "$PODCAST_RC";;
  */transcribe.ts) echo "STEP transcribe"; exit "${TRANSCRIBE_RC:-3}";;
  */notify.ts) echo "STEP notify";;
  */push.ts) echo "STEP push";;
esac
EOF
chmod +x "$T/bin/"*
# Keep the functions, drop the start-up run and the daily loop.
sed -e "s#/app/#$T/app/#g" -e '/^if \[\[ "${RUN_ON_START/,$d' "$ep" > "$T/ep.sh"
if grep -q '^while true' "$T/ep.sh"; then
  echo "order probe: could not strip the daily loop from $ep; the RUN_ON_START line changed" >&2
  exit 1
fi
for rc in "${@:2}"; do
  rm -f "$T/publishes"
  printf 'podcast exit %s: ' "$rc"
  PATH="$T/bin:$PATH" PODCAST_RC=$rc bash -c "source '$T/ep.sh'; ${PROBE_WRAP:-} publish" 2>&1 | grep -o 'STEP [a-z]*' | cut -d' ' -f2 | paste -sd' ' -
done
