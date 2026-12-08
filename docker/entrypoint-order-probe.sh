#!/usr/bin/env bash
# Test helper for harness/entrypoint.test.ts. Runs entrypoint.sh's publish() with stubs; prints the order of steps for each podcast exit code.
set -uo pipefail
ep="$1"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/app/docker" "$T/app/harness" "$T/bin"
cat > "$T/app/docker/publish-pages.sh" <<'EOF'
echo "STEP publish"
EOF
cat > "$T/bin/pnpm" <<'EOF'
#!/usr/bin/env bash
echo "STEP build"
EOF
cat > "$T/bin/bun" <<'EOF'
#!/usr/bin/env bash
case "$1" in
  */podcast.ts) echo "STEP podcast"; exit "$PODCAST_RC";;
  */notify.ts) echo "STEP notify";;
  */push.ts) echo "STEP push";;
esac
EOF
chmod +x "$T/bin/"*
# Keep the functions, drop the start-up run and the daily loop.
sed -e "s#/app/#$T/app/#g" -e '/^if \[\[ "${RUN_ON_START/,$d' "$ep" > "$T/ep.sh"
for rc in "${@:2}"; do
  printf 'podcast exit %s: ' "$rc"
  PATH="$T/bin:$PATH" PODCAST_RC=$rc bash -c "source '$T/ep.sh'; publish" 2>&1 | grep -o 'STEP [a-z]*' | cut -d' ' -f2 | paste -sd' ' -
done
