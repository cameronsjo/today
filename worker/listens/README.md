# the-context-listens

A Cloudflare Worker that sits in front of The Context's episode audio and counts listens
without storing anyone's IP. Plan: `docs/plans/2026-12-08-the-context-lift.md` § C.
Runbook: `docs/runbooks/podcast-listens.md`.

- `GET`/`HEAD /e/<date>.mp3` (a real calendar date) answers `302` to `AUDIO_BASE + <date>.mp3`.
  Everything else is `404`. The query string is ignored and never echoed.
- A `GET` is counted after the response is built, in `ctx.waitUntil`, inside `try`/`catch`:
  a failing Analytics Engine or KV costs a count, never the redirect. `HEAD` is not counted.
- Data point (dataset `the_context_listens`): `blob1` episode date, `blob2` app family,
  `blob3` bot flag (`1`/`0`), `blob4` kind (`app`, `bot`, `library`, `browser`, `test`,
  `unknown`), `double1` 1, `index1` the first 16 hex of HMAC-SHA256(day key, `ip|user-agent`).
- The day key is 32 random bytes in KV (`key:<UTC day>`, 36 h TTL), never exported.
- `the-context-probe/*` (the builder's fail-open check) is never counted; `telemetry-test/*`
  is counted as app `telemetry-test` so `scripts/listens.sh` can hide it.
- At most 20 points per index per UTC day, through a KV counter (`cap:<day>:<index>`, 36 h TTL).
  The counter is a read then a write, so concurrent plays can overshoot it slightly. KV is
  eventually consistent, so during the first ~minute of the UTC day, requests at different
  Cloudflare locations can each miss the new day key and make their own; plays hashed under a
  key that loses may count as a second listener. Both are approximate by design. Each counted play is one KV write; the
  Workers free plan allows 1,000 KV writes a day, after which counter writes fail, the point is
  still written, and the cap stops holding until the next UTC day.
- `[observability] enabled = false`, and the source has no `console` calls (a test checks).

## Commands

```bash
bun test          # no network
bun run typecheck # uses the repo root's TypeScript (run pnpm install at the root first)
```

Deploy only with `scripts/deploy-listens.sh` from the repo root. This package has no npm
dependencies, so there is no lockfile to audit; `wrangler` comes from the operator's machine.
It is not in the pnpm workspace and not in the root typecheck.

## Path shared with the builder

`src/path.ts` has no imports, so `harness/podcast/feed.test.ts` imports it to prove a
feed-emitted enclosure URL passes the Worker's allowlist. The Worker never imports the harness.
