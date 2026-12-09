---
status: in-flight
next: "C-deploy parked by Cameron 2026-12-08: CAM-2705 (Worker deploy, token, proof C6, then the homelab PR). First live run of A+B: CAM-2708 (2026-12-09). The plan stays open until CAM-2705 closes."
branch: plan/the-context-lift
pr: cameronsjo/today#26
updated: 2026-12-08
approved_session_id: 0c568a0c-6968-41d4-a6d6-f2bcbcc34320
date: 2026-12-08
session_id: 0c568a0c-6968-41d4-a6d6-f2bcbcc34320
model: claude-opus-5-5
harness: claude-code 2.1.339
machine: cf6e768835c7
---

# The Context: show format, published transcripts, listen counts

## Goal

Make the daily episode sound like a show, not a rundown: one deep-dive story the hosts actually argue about, quick hits for the rest, and a short "today's actions" close, with sparing per-line delivery cues. Publish a timed transcript with every episode so podcast apps show it, and check every episode's audio against its script automatically. Count listens per episode and per app without storing anyone's IP, and never let the counter stand between a listener and the audio.

## Context

- Audience: a few people read the page and listen (Cameron, 2026-12-08), so the show stays general.
- Today's script (`harness/podcast/script.ts`, `cameronsjo/today#25`) does segments, spoken dates, plain model names, 1,050–1,250 words (`script.ts:21`). The 12-08 transcript review found: ~30 stories in 8 minutes reads as a rundown; banter is thin; the script never says "show notes"; sources are still named often.
- Cameron decided `CAM-2680`: publish the transcript.
- Telemetry research (2026-12-08, session-local report): nothing records listens today; Cloudflare serves only the page's Web Analytics beacon (`harness/render.ts:199-200`); the sidecar's `url` is `store.publicUrl` (`harness/podcast/store.ts:77`); `feed.ts:75` (`enclosureUrl`, returns `ep.url`, the full blob URL), `:88` (enclosure) and `:226` (latest.json, `newest.url`, a separate path) emit it; the GUID is `the-context-<date>` (`feed.ts:58`).
- The homelab already runs **Speaches** (`ghcr.io/speaches-ai/speaches`, digest-pinned, `faster-whisper-small`), an OpenAI-style transcription service (`/v1/audio/transcriptions`) that another pipeline already calls on an internal network. The builder runs on a separate internal network.
- `publish-pages.sh` force-pushes a fresh gh-pages commit each run, carrying forward only `podcast/<date>.mp3|json` (`:31`); `pruneEpisodes` (`feed.ts:159`) and the budget drop (`publish-pages.sh:79`) handle only mp3/json; `EPISODE_FILE` (`feed.ts:24`) matches only mp3/json.
- The podcast step runs under a 15-minute kill (`entrypoint.sh:9,25`); TTS alone budgets up to 12 minutes worst case (`tts.ts:20-25`). The PCM is 24 kHz and held in memory; no WAV is written, and the local MP3 is deleted after upload (`podcast.ts:92-135`).

## Approach

### A. Show format (one `today` PR)

1. **Script prompt** (`script.ts` SYSTEM):
   - Cold open: one line teasing the deep-dive story, story-tagged so grounding checks it. Rewrite the rule at `script.ts:63` so only transitions and the sign-off are story null and name-free.
   - **Deep dive** (~350–450 words) on the single most consequential story for a technical listener. Ada is the builder (what it means if you ship or run this), Ben the security skeptic (what could go wrong, who is exposed). They disagree at least once, as opinions framed as opinions; every fact from that story's text.
   - **Quick hits**: the rest, grouped, one or two lines each; low-value stories may be skipped.
   - **Today's actions**: two or three concrete things a listener could do today, each tagged to its story; then a story-null sign-off that says the full details are in the show notes.
   - New rule: name a source only when the source is the news (a vendor's own advisory); otherwise say what happened.
   - Length stays 1,050–1,250 words.
2. **Delivery cues**: Gemini 3.8 TTS documents a per-turn `speech_metadata.style` and advises using it only where a line needs it. Add an optional `delivery` enum per line (`warm`, `amused`, `skeptical`, `emphatic`, `thoughtful`); absent or unknown means no style field is sent (never a dropped line). The prompt says to use cues on a handful of lines. `tts.ts` sends it as `speechMetadata.style` beside `speaker`.
   - **A0** confirms that spelling on `generateContent` with one test request. If it fails: the schema field, enum and their tests are not added; a Linear issue records the API gap; the rest of A ships.
3. **Grounding**: no rule change; tests pin that the cold open is checked like any story line, an actions line with a figure not in its story is dropped, and the story-null sign-off survives.
4. **Tests**: prompt has the structure, roles and the sources rule, and no longer says the intro is name-free; `delivery` validates (unknown → omitted); `ttsRequestBody` carries the style only when set.
5. **A real ending** (Cameron, 2026-12-08: "ends abruptly"). The 12-08 episode's last item ("just take the patch") runs straight into a 1.5 s one-line sign-off, and the audio stops 0.3 s after the last word (Whisper timing on the published MP3; `ffprobe` 482.14 s). Fix both: the prompt gives the close its own beat (a "that's the show" line, the actions, then both hosts sign off, Ben last), and `audio.ts` pads 1.5 s of silence after the last chunk and ~0.8 s before the first story-null line after the last story. Test: the encoder input ends with ≥ 1.5 s of zero samples.
6. **Pass criteria for the first live episode** (read from the run log's `Script:` lines and the MP3): one story holds ≥ 300 consecutive words; ≥ 1 Ben line pushes back on an Ada line; 2–3 actions lines survive grounding; the sign-off mentions the show notes and both hosts say goodbye; ≥ 1.5 s of silence after the last word (`silencedetect`); total 1,050–1,250 words; ≤ 20% of story lines dropped. Then Cameron's listen.

### B. Published transcript + accuracy check (one `today` PR + homelab network change)

1. **Engine: Speaches** (Cameron chose reuse, 2026-12-08). B0 measures, against the 12-08 MP3, that `/v1/audio/transcriptions` with `response_format=verbose_json` and `timestamp_granularities[]=word` returns `words[]`, and how long 8 minutes takes. It saves the response as the committed test fixture `harness/podcast/fixtures/2026-12-08.whisper.json` (the blob prunes 12-08 around 12-23). The B0 script stays as `scripts/bench-transcribe.sh`. If Speaches lacks word timestamps at its pinned digest, fall back to whisper.cpp in the image (commit-SHA-pinned build stage, model baked at build time with `ADD --checksum` from a revision-pinned URL; no runtime download).
2. **A separate step, after the episode is published.** `entrypoint.sh` gains `transcribe()` after `publish_episode`, under its own `timeout` (`TRANSCRIBE_TIME_LIMIT`, default 6 minutes; B0 measured 78 s for an 8-minute episode). It runs `bun harness/transcribe.ts`, which reads today's sidecar, fetches the public MP3 (its `url`), posts it to Speaches, aligns, writes `<date>.vtt.part` then renames it, and exits 0 only when a VTT was written; then a third `publish-pages.sh` run puts it on gh-pages. The episode is already live before this starts, so no transcript failure or overrun can cost the episode.
3. **Align** (`harness/podcast/transcript.ts`, pure): one shared canonicalizer for both token streams (lowercase, strip punctuation, digits ↔ words, %, decimals, years, so "3.2"/"three point two" and "15%"/"fifteen percent" meet); align by Needleman–Wunsch over tokens; each script line takes the start of its first matched word and the end of its last; unmatched lines interpolate between neighbours, the first/last clamp to 0 and the audio end, and no cue is shorter than 0.5 s.
4. **WebVTT** (`<date>.vtt`): one cue per script line, `<v Ada>`/`<v Ben>` with the speaker taken from the fixed host enum, the script's own words. Cue text: collapse every line terminator (`\r`, `\n`, U+2028/2029) and control character to a space, replace `-->` with `->`, then escape `&`, `<`, `>`.
5. **Feed**: add `xmlns:podcast="https://podcastindex.org/namespace/1.0"`; emit `<podcast:transcript url="<siteUrl>podcast/<date>.vtt" type="text/vtt" language="en"/>` through `xmlEscape` only when `<date>.vtt` exists beside the sidecar at feed-build time (no sidecar flag).
6. **Retention**: add `vtt` to `EPISODE_FILE` (`feed.ts:24`), `pruneEpisodes` (`:159`), the carry-forward glob (`publish-pages.sh:31`) and the budget drop (`:79`); `publish-pages.sh`'s `.part` sweep covers `.vtt.part`.
7. **Accuracy check** (the outside judge): from the alignment, report (a) each script number with no matching heard number and (b) each run of 8+ consecutive unmatched script words. Names are listed, not counted. Output: `[transcribe] accuracy: N numbers missed, M dropped runs (lines …)` in the run log, and the same counts (line numbers, never script text) to the alert inbox (B10).
8. **Failure visibility**: every failure line names the stage (`fetch` / `transcribe` / `align` / `vtt-write`), elapsed and budget seconds; success logs words heard, match ratio, seconds. A failure goes to the alert inbox (B10).
9. **Tests**: canonicalizer pairs; alignment with an inserted, dropped and substituted word; VTT injection cases (`"x\n\nSTYLE\n::cue{}"`, `"\r-->"`, `<script>`); feed tag only when the file exists; prune and carry-forward include .vtt; a stub transcriber that hangs is killed by the step timeout and the episode publish is untouched. **Staged break** (fixture test on the committed 12-08 JSON): the real script flags only its one known mishearing (see Deviations); the same script with one figure changed flags exactly that figure. Red and green outputs go in the PR body.
10. **Alerts** (Cameron chose the alert inbox, 2026-12-08; closes `CAM-2678`): `notify.ts` sends the inbox's Discord-style JSON (`{"content": …}`, ≤ 2,000 chars) instead of plain text; homelab sets `NOTIFY_URL` for newtab-builder from the existing SOPS secret. Covers failed episodes, transcript failures, accuracy misses, and C3's fallback. Test: payload shape and truncation.
11. **homelab**: join the builder to the transcription service's internal network (Cameron's choice), set `TRANSCRIBE_BASE_URL` to that service, update the builder's egress comment in `docker/Dockerfile`.

### C. Listen counts (one `today` PR, Cameron's deploy, then the homelab PR)

1. **Worker** in `today/worker/listens/` (TypeScript, wrangler; excluded from the root `tsconfig`), on `*.workers.dev`. Modeled on OP3's open-source Worker (`skymethod/op3`, same Cloudflare Worker + Analytics Engine design), whose counting rules it borrows.
   - Matches `new URL(req.url).pathname` against `^/e/(\d{4}-\d{2}-\d{2})\.mp3$` with a calendar-valid date; GET/HEAD only; anything else 404. The query string is ignored and never echoed.
   - 302 to `AUDIO_BASE + file`, `AUDIO_BASE` a `wrangler.toml` `[vars]` value, never from the request.
   - Counting runs in `ctx.waitUntil` inside try/catch after the redirect is built: a throwing Analytics Engine or KV never stops the 302.
   - Data point: episode date; app family and bot flag from a pinned, vendored copy of the OPAWG `user-agents-v2` list; index = first 16 hex of HMAC-SHA256(day key, ip | user-agent). The day key is random, created on the day's first request, stored in KV with a 36 h TTL, and never exported, so once it expires nobody can reverse that day's hashes. A probe user agent (`the-context-probe/1`) is never counted. At most 20 points per index per day.
   - `[observability] enabled = false`; no `console.*` in the Worker (a test greps the source). Cloudflare now sees listener IPs in transit, as it already does for page visitors through the beacon.
   - Tests: allowlist refuses `/e/../x`, `/e/%2e%2e/x`, `/e/2026-12-08.mp3%2f..`, `/e/2026-12-08.mp3/`, `.MP3`, `/e/2026-13-45.mp3`; a query string does not change the Location; a throwing AE binding still returns 302; the data point holds no IP or UA string; the probe UA writes nothing.
2. **Feed side**: `PODCAST_ENCLOSURE_PREFIX` (empty = off; must be `https:` and end in `/e/`, else ignored with a log line). The enclosure is `prefix + ep.file` (the validated `<date>.mp3`), applied at `feed.ts:88` and `:226`, and only when `ep.url` starts with `PODCAST_AUDIO_BASE` (the same base the Worker uses). One shared fixture proves a feed-emitted URL passes the Worker's regex.
3. **Fail open**: before writing the feed, the build sends `HEAD prefix + newest.file` with the probe UA. Only a 302 whose `Location` equals the sidecar `url` keeps the prefix; anything else writes plain blob URLs for this publish and logs/notifies. A Worker outage costs counts, not audio, from the next publish on.
4. **Reading it**: `scripts/listens.sh` queries the Analytics Engine SQL API with an `Account Analytics: Read` token for one account (keychain item `the-context-listens`, never printed). It prints per-episode unique listeners (weighted by `_sample_interval`, a lower bound for apps that fetch server-side) and plays by app; prints the newest data point's time as a liveness line; exits non-zero on a non-2xx or an `errors` field; filters test and probe UAs.
5. **Deploy**: `scripts/deploy-listens.sh`: wrangler login, create the KV namespace if missing, assert `AUDIO_BASE` equals the base of the newest sidecar `url`, `wrangler deploy --message <git sha>`, print the version id, then `curl -sI -A the-context-probe/1 <worker>/e/<newest>.mp3` must show 302 and the blob `Location`, else exit 1. Re-runnable. A runbook (`docs/runbooks/podcast-listens.md`) covers turning the prefix off, forcing a republish outside 05:00, reading `wrangler deployments list`, and the token.
6. **Proof** (after deploy, before the homelab PR merges; AE ingest can lag a minute or two, so wait 3 min before reading):
   ```
   curl -s -o /dev/null -A telemetry-test/1 <worker>/e/<newest>.mp3
   curl -s -o /dev/null -A telemetry-test/1 -r 0-1023 <worker>/e/<newest>.mp3
   curl -s -o /dev/null -A telemetry-test/2 <worker>/e/<newest>.mp3
   bash scripts/listens.sh --include-test
   ```
   Expect 2 unique test listeners and 3 plays for that episode; a broken hash shows 3 or 1. Test UAs are filtered from normal output.

### Order and deploys

A → B → C. Each `today` PR builds an image; one homelab PR per image bump, merged outside 04:55–05:35 Central. The standalone security review runs before B's homelab pin bump (VTT writer, feed tag, transcript step, network join) and before C's deploy (Worker, scripts, prefix and probe).

## Loop

| Thing created | Opened by (surfaces) | Closed by (surfaces) | Who closes |
|---|---|---|---|
| Listen data points (Analytics Engine) | each counted request | existing — AE 3-month retention (Cloudflare AE limits docs, checked 2026-12-08) | automatic |
| Daily KV hash key | first request each day | existing — KV 36 h TTL | automatic |
| `<date>.vtt` on gh-pages | B, each episode | B6 — pruned with its mp3/json by `pruneEpisodes` and the budget drop | automatic |
| Accuracy / transcript-failure alerts | B7–B8, a day with misses or a failure | Cameron reads it; a real misread becomes a fix in `harness/podcast/` or a Linear issue; one-off ASR noise needs no action | Cameron |
| Linear issue: music sting + new voices | approval (filed whether or not A0's cues land) | CAM-2694, decided/landed | Cameron |
| Listen-counter deploy, token and the draft homelab PR | C, parked 2026-12-08 | CAM-2705 | Cameron |
| First live run of the new format and transcript, and live-state claim 4 (whether Apple shows the transcript) | A, B deploy | CAM-2708 (due 2026-12-09) | future session |
| Accuracy-alert threshold | B7, alert noise on the 12-08 fixture | CAM-2698 (due 2026-12-16) | Cameron |
| Builder fetch redirects bypass the URL allowlist (pre-existing) | B security review | CAM-2706 | future session |
| Archive date on a run crossing midnight; deploy script config guard | B and C reviews | CAM-2707 | future session |

## Workarounds

4 workarounds, 1 on a platform Cameron owns (home DNS). Highest: the redirect in front of the audio, Kept reliability 1×2 = 2 with the fail-open probe.

| Workaround | Limit, checked by | Owner | Kept | Fixed | Route |
|---|---|---|---|---|---|
| Transcribe our own audio to get line timings | Gemini TTS returns no timestamps (ai.google.dev speech-generation docs, 2026-12-08) | upstream | reliability 2×1 = 2 | n/a | kept — a mistimed cue only shifts highlighting |
| Count listens with a redirect in front of the MP3 | Azure Blob gives no per-request counts without resource logs that keep raw IPs ≥ 31 days (Azure Storage monitoring docs) | upstream | reliability 1×2 = 2 | n/a | kept — mitigated by C3 (fail open) |

Minor: a `*.workers.dev` name instead of a custom domain, because the home network's DNS setup would route a custom name to the home server (owned; an override is possible, but nothing needs a custom name); no feed-fetch counts (GitHub Pages has no logs).

## Alternatives declined

- **OP3 prefix** — zero code, but its data is open to anyone with a free key and its dashboards need a Podcast Index listing this feed doesn't have. Its Worker is the reference for C1.
- **Azure resource logs** — no repo change, but raw listener IPs sit in Azure 31+ days.
- **Untimed plain-text transcript** — trivial, but Apple and most apps show only timed VTT/SRT.
- **Personalizing to Cameron's stack** — several people listen.
- **Static salted hash** — a leaked salt plus an export reverses IPs offline; the expiring daily key cannot be reversed after 36 h.

## Global Constraints

- Never store a listener's raw IP or full user agent, in Analytics Engine, logs, or anywhere else; never print a secret.
- A transcript or telemetry failure never stops the page, the episode, or playback.
- Never deploy the homelab between 04:55 and 05:35 Central.
- Page and model text is untrusted: sanitize it for every format it lands in (XML, VTT).
- `bun test harness` and `tsc` pass on every PR; the Worker's tests pass in its own package.

## Live-state claims

| # | Claim | Probe | Step | At pickup | At acting step |
|-:|---|---|---|---|---|
| 1 | generateContent accepts `speechMetadata.style` on gemini-3.8-flash-tts | one test request | A0 | docs CONFIRMED (Interactions API spelling); endpoint unverified | CONFIRMED — HTTP 200, longer audio with style (2026-12-08) |
| 2 | Speaches returns word timestamps at its pinned digest | `scripts/bench-transcribe.sh` | B0 | CONFIRMED — `words[]` present, faster-whisper-small (2026-12-08) | |
| 3 | Speaches transcribes 8 min in a time that fits after 05:25 | same | B0 | CONFIRMED — 78 s for 8:02 on 16 cores (2026-12-08) | |
| 4 | Apple Podcasts shows a `podcast:transcript` VTT for a URL-subscribed `itunes:block` feed | Cameron opens the first transcript episode | after B | | |
| 5 | AE free < 100k points/day, 3-month retention | Cloudflare AE pricing + limits docs | C1 | CONFIRMED | |
| 6 | Episode GUIDs do not depend on the enclosure URL | `git show origin/main:harness/podcast/feed.ts \| grep -n episodeGuid` | C2 | CONFIRMED (`feed.ts:58`) | |
| 7 | Workers `observability` default in the scaffold | read generated `wrangler.toml` | C1 | | |

## Orchestrator

**Driver:** opus — security findings feed back (public Worker, listener data, untrusted text into VTT)
**Impact:** 2 — a broken prefix can make episodes unplayable; a privacy mistake stores listener data a revert cannot delete
**Review floor:** standalone whole-set review — a new public endpoint building a redirect from request input, a new personal-data store, untrusted text into a new format (VTT)
**Estimate:** 12 hours
**Estimate (post-panel):** 17 hours

## Tasks

- [x] **A0** Test `speechMetadata.style` on generateContent (one request). In-context.
- [x] **A** Show format + cues PR (`script.ts`, `tts.ts`, tests). In-context. Own-it review gates; homelab pin bump; pass criteria A5 on the next 05:00 episode.
- [x] **B0** `scripts/bench-transcribe.sh` via Cameron's `!`: word timestamps, runtime, save the 12-08 fixture.
- [x] **B** Transcript + alerts PR (`notify.ts`, `entrypoint.sh`, new `transcribe.ts` + `transcript.ts`, `feed.ts`, `publish-pages.sh`, Dockerfile comment, tests, staged break). Standalone security review (an Opus security reviewer) over `transcript.ts`, `transcribe.ts`, `feed.ts`, `publish-pages.sh`, `entrypoint.sh` before the pin bump. homelab PR: network join, `TRANSCRIBE_BASE_URL`, pin.
- [x] **C** Worker + prefix + probe + scripts + runbook PR. Standalone security review over `worker/listens/**` (incl. `wrangler.toml`), `scripts/deploy-listens.sh`, `scripts/listens.sh`, `feed.ts` (prefix, probe, latest.json), `store.ts` (`assertEpisode`, `publicUrl`) before deploy; `npm audit` on the Worker lockfile.
- [ ] **C-deploy** (parked 2026-12-08, CAM-2705; the homelab PR is open as a draft) Cameron: create the analytics token into the keychain, run `bash scripts/deploy-listens.sh`; proof C6; then homelab PR sets `PODCAST_ENCLOSURE_PREFIX` + `PODCAST_AUDIO_BASE`. Record the Worker version id here.
- [x] File Linear issues (CAM-2694): music sting + new voices; (if A0 fails) the delivery-style API gap.

## Panel

Panel: plan-reviewer ×2, security-posture-reviewer, operability-reviewer, red-team-reviewer, cameron-review ran — 61 findings, 57 folded in, 4 declined

## Panel review — findings declined

- **[security, C1] rate-limit binding against quota exhaustion** — partly folded (count cap per index); the remaining risk (someone burns the free daily request quota) accepted by Cameron, 2026-12-08, with C3 failing open at the next publish.
- **[owner, Task C] drop per-app counts as YAGNI** — Cameron chose listeners + app, 2026-12-08.
- **[plan-b, C3] "streams past the first chunk"** — folded by removing the metric, not by fixing it: after a 302 most players range-request the blob directly.
- **[operability #11] record deploys in the repo** — Cloudflare's deployment history plus the plan checkbox is enough for one operator; the runbook names `wrangler deployments list`.

## Deviations

- A5: the close and the sign-off are each voiced as their own request, at the same time as the body, with a 0.8 s pause before each; the plan described one pause. Concurrency keeps the 15-minute step budget unchanged.
- B: the day's script is saved to PODCAST_WORK_DIR on the state volume for the transcript step (the plan did not say where it comes from). A failure names the configured step limit (B8's "budget seconds"). B9's "0 numbers missed" on the real 12-08 script is 1: "Transcribe 2" was heard as "transcribed-to", a genuine mishearing.
- B10: the Discord-style body is opt-in (`NOTIFY_FORMAT=discord`) rather than replacing plain text, so an ntfy or plain-text `NOTIFY_URL` keeps working; the homelab step sets both variables. One date (`EPISODE_DATE`, taken before the podcast runs) carries through the episode, its publish and its transcript, so a run that crosses midnight stays consistent.
- B0 ran directly from this session on the home network rather than through Cameron's `!` (Cameron, 2026-12-08: "you do it"); the image digest it read matched the known deploy.
- C1: the Worker has no npm dependencies; `worker/listens/src/env.ts` types only the binding calls it makes, instead of pinning `@cloudflare/workers-types`, and its typecheck uses the repo root's TypeScript. So there is no Worker lockfile, and Task C's `npm audit` has nothing to audit.
- C1: choices the plan left open. Only GET is counted; HEAD (a player's check, and the probe) is not. Days are UTC days. The test agents (`telemetry-test/*`) are stored as app `telemetry-test`, kind `test` (`blob4`), so `listens.sh` can hide them. An `AUDIO_BASE` that is not https or does not end in `/` gets a 503, not a redirect. The 20-points cap is a KV read then write per counted play, so it is approximate, and the Workers free plan's 1,000 KV writes a day bound it; past that, points are still written and the cap stops holding until the next UTC day.
- C1, live-state row 7: no scaffold was generated (`wrangler init` was not run); `wrangler.toml` sets `[observability] enabled = false` explicitly, so the scaffold's default does not matter.
- C2: the prefix applies only when `ep.url` equals `PODCAST_AUDIO_BASE + ep.file`, not merely starts with the base, because the Worker redirects to exactly that URL; any other url would send listeners to the wrong file. `PODCAST_AUDIO_BASE` must be https and end in `/`, else the prefix is ignored with a log line.
- C4: the account id comes from `CLOUDFLARE_ACCOUNT_ID`, else the keychain item's account field (the plan did not say). Bot plays are shown as one total, outside the listener and app counts.
- C5: the `AUDIO_BASE` check reads the newest episode's sidecar (`podcast/<date>.json`), because `latest.json` holds the counter URL once the prefix is on.
- C4: listeners are an unweighted `COUNT(DISTINCT index1)`, because a distinct count cannot be weighted by `_sample_interval`; only plays are weighted. Under Analytics Engine sampling, listeners are a lower bound.
