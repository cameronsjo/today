# OPAWG user-agents-v2 (vendored, trimmed)

- Source: https://github.com/opawg/user-agents-v2
- Commit: `00ca90a30a6ad8e8254db8a7d0c22dfdaa077b47` (master, 2026-12-07)
- License: MIT, Copyright (c) 2022 Open Podcast Analytics Working Group (`LICENSE` beside this file)

`patterns.json` keeps only the fields the Worker matches on: each entry's `name` and
`pattern`, as `[name, pattern]` pairs, from `src/bots.json`, `src/apps.json`,
`src/libraries.json` and `src/browsers.json`, in the upstream file order. The Worker
checks them in that order (bots, apps, libraries, browsers) and takes the first match,
as upstream says to.

## Refreshing

```bash
sha=<new commit>
dir=$(mktemp -d)
for f in bots apps libraries browsers; do
  curl -fsSL -o "$dir/$f.json" "https://raw.githubusercontent.com/opawg/user-agents-v2/$sha/src/$f.json"
done
jq -n --arg sha "$sha" \
  --slurpfile b "$dir/bots.json" --slurpfile a "$dir/apps.json" \
  --slurpfile l "$dir/libraries.json" --slurpfile w "$dir/browsers.json" \
  '{source: "https://github.com/opawg/user-agents-v2", commit: $sha, fields: ["name","pattern"],
    bots: [$b[0].entries[]|[.name,.pattern]], apps: [$a[0].entries[]|[.name,.pattern]],
    libraries: [$l[0].entries[]|[.name,.pattern]], browsers: [$w[0].entries[]|[.name,.pattern]]}' \
  > worker/listens/vendor/user-agents-v2/patterns.json
```

Then update the commit above, run `bun test` in `worker/listens`, and redeploy.
