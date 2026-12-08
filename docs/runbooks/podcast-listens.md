# Podcast listen counts

How the listen counter in front of The Context's audio is deployed, read, and turned off.
Design: `docs/plans/2026-12-08-the-context-lift.md` § C. Code: `worker/listens/` (its
README lists the counting rules), `harness/podcast/feed.ts` (prefix and probe),
`scripts/deploy-listens.sh`, `scripts/listens.sh`.

## How it fits

- The Worker `the-context-listens` on `*.workers.dev` answers `/e/<date>.mp3` with a 302 to
  `AUDIO_BASE + <date>.mp3` (`worker/listens/wrangler.toml`) and counts the GET in Analytics
  Engine (dataset `the_context_listens`, kept 3 months by Cloudflare). No IP or user agent is
  stored; the hash key behind the listener index expires from KV after 36 h.
- The builder writes `PODCAST_ENCLOSURE_PREFIX + <date>.mp3` as the enclosure (and the page
  player's URL in `latest.json`) for each stored episode whose url is exactly
  `PODCAST_AUDIO_BASE + <date>.mp3`. Guids never change.
- Fail open: every feed build first sends `HEAD <prefix><newest>.mp3` with the agent
  `the-context-probe/1` (5 s limit). Anything but a 302 to the newest sidecar's url writes plain
  audio URLs for that publish, logs `[podcast] listen counter check failed …`, and sends
  `The Context: listen counter is down; the feed uses plain audio URLs` to `NOTIFY_URL`.
  A Worker outage costs counts, not audio, from the next publish on. Between publishes, apps
  that already have the feed still use the Worker URL.
- A publish whose size budget drops episodes rebuilds the feed (`publish-pages.sh`), so it
  probes twice; while the counter is down, that one publish can send two identical alerts.
  Accepted: it is rare, and the second alert says nothing new.

## The analytics token

`scripts/listens.sh` needs an API token that can only read analytics, for one account.

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → Custom token.
   Permission: Account · Account Analytics · Read. Account resources: Include · the one account.
   No other permission.
2. Store it in the macOS keychain, with the account id as the item's account field (the script
   reads the id from there unless `CLOUDFLARE_ACCOUNT_ID` is set):

   ```bash
   security add-generic-password -s the-context-listens -a <32-hex account id> -w
   ```

   With `-w` last and no value, `security` prompts for the token, so it never lands in shell
   history. To rotate: roll the token in the dashboard, then
   `security add-generic-password -U -s the-context-listens -a <account id> -w`.

The scripts never print the token; `listens.sh` passes it to `curl` as a header file, not an
argument.

## Deploy (Cameron)

```bash
bash scripts/deploy-listens.sh
```

It logs wrangler in if needed, finds or creates the KV namespace `the-context-listens-keys`,
checks that `AUDIO_BASE` is the base of the newest live sidecar's url, deploys with the git sha
as the version message, prints the version id, and finishes with
`curl -sI -A the-context-probe/1 <worker>/e/<newest>.mp3`, which must show 302 and the blob
`Location`; otherwise it exits 1. It is safe to run again. Its last line prints the two builder
settings for the homelab change. If it cannot read the workers.dev URL from wrangler's output,
rerun with `LISTENS_WORKER_URL=https://the-context-listens.<subdomain>.workers.dev`.

Then run the proof (plan § C6) before the homelab change merges: three requests, wait 3 minutes
for ingest, `bash scripts/listens.sh --include-test` must show 2 test listeners and 3 plays.

### What was deployed

```bash
cd worker/listens && wrangler deployments list
```

Each deployment's message is the git sha it was deployed from (`-dirty` when
`worker/listens` had uncommitted changes). `wrangler rollback <version-id>` goes back to one.

## Reading counts

```bash
bash scripts/listens.sh              # last 30 days, test agents hidden
bash scripts/listens.sh --days 7
bash scripts/listens.sh --include-test
```

- **listeners**: distinct listener indexes per episode, an unweighted `COUNT(DISTINCT index1)`
  (a distinct count cannot be weighted by `_sample_interval`); if Analytics Engine samples, it is
  a lower bound. An index is per IP and user agent per UTC
  day, so one person on two days or two devices counts twice, and an app that fetches on its own
  server counts once for all its users: a lower bound for those apps.
- **plays**: data points weighted by `_sample_interval`; each GET counts, including range
  requests, up to 20 per index per day. HEAD is not counted.
- Bots (by the vendored OPAWG list) are left out of both and shown as one total.
- **Newest data point** is the liveness line: a date days old while episodes are publishing
  means nothing is being counted (check the probe line in the builder log).
- The script exits non-zero on a non-2xx reply or an `errors` field.

## Turning the prefix off

1. In homelab, set `PODCAST_ENCLOSURE_PREFIX` to empty (or remove it) for the builder and deploy
   it, outside 04:55–05:35 Central.
2. Republish so the feed drops the prefix now rather than at 05:00 (below).
3. Keep the Worker running for at least a few days: podcast apps hold the old feed until they
   refresh it, and their copies still point at the Worker. Delete it
   (`cd worker/listens && wrangler delete`) only after that.

The probe already turns the prefix off for one publish whenever the Worker misbehaves; step 1
is for turning it off on purpose.

## Forcing a republish outside 05:00

A homelab deploy recreates the container, which starts with an empty site directory, so the
feed is rewritten by a full build. Outside 04:55–05:35 Central:

```bash
docker exec newtab-builder bash -c 'cd /app && pnpm --silent site:build && bash /app/docker/publish-pages.sh'
```

This rebuilds the page too (one agent run). When the container has already built today and was
not recreated, `docker exec newtab-builder bash /app/docker/publish-pages.sh` alone rewrites the
feed from the existing site directory.

## Limits to know

- The Workers free plan allows 1,000 KV writes a day; each counted play is one. Past that the
  per-listener cap stops holding until the next UTC day, and points are still written.
- The daily request quota on the free plan is shared with any other Workers on the account.
  If it runs out, the Worker stops answering, and the next publish's probe fails open.
- Cloudflare sees listener IPs in transit, as it already does for page visitors.
