# Hosted Build Architecture

The hosted build turns `hosted/reading-list.txt` and `hosted/instructions.md` into a static daily edition (*The Context*) and publishes it to the repository's `gh-pages` branch, with every past edition preserved under `archive/YYYY-MM-DD/`.

Unlike the Chrome extension in [ARCHITECTURE.md](../ARCHITECTURE.md), the hosted container has no browser profile and no browsing history. It runs on a schedule (default `05:00` container local time), fetches every source anonymously, and drives the same `packages/agent-core` Managed Agents loop.

## End-to-End Flow

```mermaid
flowchart LR
  subgraph Container["newtab-builder container"]
    Cron["docker/entrypoint.sh\n(daily at BUILD_AT)"]
    Build["harness/publish-site.ts\n(pnpm site:build)"]
    Bridges["Bridge chain\nwithReddit -> withTldr ->\nwithRsshub -> nodeBridge"]
    Render["harness/render.ts\n(SSR + homepage.js + hosted/icon)"]
    Podcast["harness/podcast.ts\n(script, grounding check, TTS, MP3;\nskipped without GEMINI_API_KEY)"]
    Publish["docker/publish-pages.sh\n(carry archive + podcast,\nfeed, size budget, force-push)"]
    Push["harness/push.ts\n(Web Push after a publish;\nskipped without VAPID keys)"]
    Notify["harness/notify.ts\n(failure ping to NOTIFY_URL;\nskipped when unset)"]
    State[("/data/agent-state.json\n(cached agent + env IDs)")]
  end

  RSSHub["rsshub sidecar\n(optional, for x.com)"]
  Web["Reading list sites\n(HTML, RSS/Atom, Markdown)"]
  Reddit["reddit.com .rss\n(fetched by withReddit)"]
  Arctic["Arctic Shift API\n(third-party Reddit fallback)"]
  Anthropic["Anthropic Managed Agents\n(sessions, files, sandbox)"]
  Messages["Anthropic Messages API\n(podcast script)"]
  Gemini["Gemini TTS\n(two-voice audio)"]
  GHPages["GitHub Pages\n(gh-pages branch + archive/ + podcast/)"]

  Cron --> Build
  Build <--> State
  Build --> Bridges
  Bridges --> Web
  Bridges --> Reddit
  Bridges -.->|"Reddit feed failed"| Arctic
  Bridges --> RSSHub
  Build <--> Anthropic
  Build --> Render
  Render --> Publish
  Publish -->|"page is live"| Podcast
  Podcast --> Messages
  Podcast --> Gemini
  Podcast -.->|"failed or timed out:\npage already published"| Notify
  Podcast -->|"second publish\nadds the episode"| Publish
  Publish --> GHPages
  Publish --> Push
  Cron -.->|"build or publish failed"| Notify
```

### Key invariants

- **Failed builds are non-destructive:** `docker/entrypoint.sh` only runs `publish-pages.sh` if `pnpm site:build` exits `0`. Any API or render error leaves yesterday's edition live on `gh-pages`. A failed build or publish also runs `harness/notify.ts`, which posts the end of the log to `NOTIFY_URL` when that is set. A successful publish runs `harness/push.ts` (Web Push), which skips itself unless the VAPID keys and `PUSH_SUBSCRIPTIONS` are set.
- **Single-commit `gh-pages` with growing archive:** `publish-pages.sh` shallow-clones the existing `gh-pages` branch to carry forward `archive/` and earlier `podcast/` episodes, archives the previous `index.html` + `homepage.js` under its `built-at` date, writes today's copy to `archive/YYYY-MM-DD/`, regenerates `archive/index.html`, and force-pushes a single fresh commit.
  - **Carry-forward only happens when the clone succeeds.** The clone runs as an `if` condition with stderr discarded, so the script cannot tell a missing `gh-pages` branch (first publish, which correctly starts an empty archive) from a failed clone (network or deploy-key error). In the failed-clone case it publishes only today's edition, and the force-push replaces `gh-pages` without the earlier `archive/` editions or podcast episodes.
- **The podcast never delays the page:** `entrypoint.sh` publishes the page first, then runs `harness/podcast.ts` under a 15-minute `timeout`, then runs `publish-pages.sh` a second time to add the episode. A failure, a timeout, or a script that fails the grounding check sends "The Context: today's episode failed; the page still published" to `NOTIFY_URL`. A made episode whose second publish fails sends "The Context: today's episode was made but not published"; the page stays up. A skip (no `GEMINI_API_KEY`, exit 3) makes no second publish. Once the episode is live, `harness/transcribe.ts` (under its own `TRANSCRIBE_TIME_LIMIT`) transcribes it, aligns the words to the script, writes `podcast/<date>.vtt`, and a third `publish-pages.sh` run adds it to the feed as a `podcast:transcript`; a transcript failure costs only the transcript. The push notification goes out with the page, so it can arrive before the episode. Until the second publish lands, the page's player plays the previous episode.
- **No internal addresses leak to the model:** when `RSSHUB_URL` is set, `withRsshub` rewrites `https://x.com/<handle>` to `$RSSHUB_URL/twitter/user/<handle>` at fetch time and maps results and errors back to `https://x.com/<handle>` before returning to `agent-core`.

## Bridge Chain

`harness/publish-site.ts` composes three `BrowserBridge` wrappers around a base bridge. The base is `nodeBridge.getPageHtml` with an empty `getHistory` (there is no browser history on a server). A wrapper fetches the URLs it owns itself and passes the rest to the next layer down; the Reddit and TLDR feed lookups do not go through `nodeBridge`:

```mermaid
sequenceDiagram
  participant Core as agent-core (getPageHtml)
  participant Reddit as withReddit (harness/reddit.ts)
  participant RedditHost as reddit.com (.rss)
  participant Arctic as Arctic Shift API (third party)
  participant TLDR as withTldr (harness/tldr.ts)
  participant RSSHub as withRsshub (harness/rsshub.ts)
  participant Node as nodeBridge (harness/node-bridge.ts)

  Core->>Reddit: urls[]
  alt reddit.com/r/... listing
    Reddit->>RedditHost: GET .rss (own User-Agent, 2.5s pacing)
    opt the .rss fetch fails
      Reddit->>Arctic: posts search for the subreddits (300ms pacing)
    end
  else any other url
    Reddit->>TLDR: remaining urls[]
    Note over TLDR: Fetches tldr.tech/api/rss/edition itself, then passes the newest issue url down
    TLDR->>RSSHub: remaining + resolved issue urls[]
    Note over RSSHub: With RSSHUB_URL set, rewrites x.com/handle to RSSHUB_URL/twitter/user/handle. With it unset, passes everything through
    RSSHub->>Node: fetch urls[]
    Note over Node: 2s per-host pacing + automatic extraction (harness/extract.ts)
    Node-->>RSSHub: extracted Markdown pages + failures
    RSSHub-->>TLDR: remap RSSHub URLs back to x.com
    TLDR-->>Reddit: attach finalUrl for dated TLDR issues
  end
  Reddit-->>Core: combined pages[] + failed[]
```

| Layer | File | Handles | Why it exists |
| --- | --- | --- | --- |
| `withReddit` | `harness/reddit.ts` | `reddit.com/r/<subs>/<sort>` | Anonymous `.json` returns `403` and HTML is a login wall; `.rss` returns the top posts. Fetched by this layer directly, not through `nodeBridge`, with its own descriptive User-Agent and 2.5s pacing per host to avoid `429` bursts. If the `.rss` fetch fails, it falls back to the third-party Arctic Shift API (`arctic-shift.photon-reddit.com`), so Reddit content can come from a service other than Reddit. Every other URL goes down the chain. |
| `withTldr` | `harness/tldr.ts` | `tldr.tech/<edition>` | Section URLs are signup pages; the layer fetches `/api/rss/<edition>` itself and passes the newest dated issue URL down the chain (to `nodeBridge`) instead. |
| `withRsshub` | `harness/rsshub.ts` | `x.com/<handle>` | X requires sign-in; routes through a private RSSHub container without exposing its URL to the agent or blocklist. Only active when `RSSHUB_URL` is set; otherwise `x.com` is fetched as-is. |
| `nodeBridge` | `harness/node-bridge.ts` | Everything else | General-purpose fetcher with 2s per-host pacing and automatic content extraction (`harness/extract.ts`). |

## Automatic Content Extraction (`harness/extract.ts`)

`nodeBridge` does not maintain a hardcoded per-site feed map. For every URL it fetches, it automatically negotiates the cleanest representation and converts it to compact Markdown (capped at 120 KB) before uploading to the agent sandbox:

```mermaid
flowchart TD
  Start["URL enters nodeBridge"] --> Pace["Per-host pacer\n(2s gap per hostname;\ndifferent hosts run in parallel)"]
  Pace --> Fetch["HTTP GET with BROWSER_FETCH_HEADERS\n(Accept: text/markdown, text/html, rss+xml, atom+xml)"]

  Fetch --> Status{"HTTP status"}
  Status -->|"403 Forbidden"| Probe["Probe same-origin feeds\n(page path + feed/, /feed/,\n/rss.xml, /index.xml)\nwith FEED_FETCH_HEADERS"]
  Probe -->|"200 + valid feed"| FeedMD["formatFeedToMarkdown()\n(first 30 entries from the last 7 days,\nsummaries cut at 360 chars)"]
  Probe -->|"none found"| Fail["Report HTTP 403"]

  Status -->|"other non-2xx"| FailOther["Report HTTP status"]

  Status -->|"200 OK"| Type{"Response type"}
  Type -->|"text/markdown, or text/plain\nthat is not a feed"| Passthrough["Return Markdown as-is\n(cut at 120 KB)"]
  Type -->|"RSS / Atom XML, or a feed\nserved as text/plain"| FeedMD
  Type -->|"HTML"| Discover{"discoverFeedUrl() +\nisLikelyListingPage()?"}

  Discover -->|"yes"| FetchFeed["Fetch advertised feed\nwith FEED_FETCH_HEADERS"]
  FetchFeed -->|"200 + valid feed"| FeedMD
  FetchFeed -->|"failed"| HtmlExtract

  Discover -->|"no (single article\nor no feed)"| HtmlExtract["extractHtmlToMarkdown()"]
  HtmlExtract --> Article{"Single article?"}
  Article -->|"yes"| Readability["@mozilla/readability + linkedom\n-> Turndown Markdown"]
  Article -->|"no (listing without feed)"| Prune["Strip script/style/svg/nav/footer\n-> Turndown Markdown"]
```

### What the feed formatter keeps

`formatFeedToMarkdown()` (also used for Reddit `.rss` listings) walks the entries in feed order and keeps the first 30 whose date is no more than 7 days old. Entries with no parseable date are kept. Each summary is cut at 360 characters and the whole page at 120 KB. It does not sort, so "newest" means "earliest in the feed", which is newest-first for most feeds.

A feed whose entries are all older than 7 days renders as `No new entries in the last 7 days (latest: YYYY-MM-DD).`, with no items. When an edition looks thin, check for this line first: the source is quiet, not broken.

### Why two User-Agent profiles exist

- **`BROWSER_FETCH_HEADERS`** is used for initial HTML requests (with `Accept: text/markdown, text/html;q=0.9, ...`).
- **`FEED_FETCH_HEADERS`** (`homepage-builder/1.0 (personal daily digest)`) is used when fetching discovered or probed RSS/Atom feeds. Bot-mitigated hosts (such as Cloudflare) frequently `403` spoofed Chrome User-Agents that lack a matching browser TLS fingerprint, while allowing honest RSS reader User-Agents on `/feed/`.

### Listing vs. article detection (`isLikelyListingPage`)

An HTML page prefers its advertised `<link rel="alternate" type="application/rss+xml|atom+xml">` feed (skipping comment feeds) when:

1. The discovered feed path directly extends the page's own path (e.g. `/anthropics/claude-code/releases` -> `/anthropics/claude-code/releases.atom`, or `/category/artificial-intelligence/` -> `/category/artificial-intelligence/feed/`, even when WordPress/Yoast sets `og:type=article` on category archives); or
2. The page is not marked `og:type=article` and either has 3+ `<article>` elements or a short root/section path.

Single articles skip feed replacement and go straight through `@mozilla/readability` + `turndown` with relative `<a href>` links resolved to absolute URLs.

## Daily Podcast

Each morning, after the page builds, `harness/podcast.ts` turns the edition into a 6–8 minute conversation between two hosts, Ada and Ben, and `publish-pages.sh` publishes it with an unlisted RSS feed (blocked from directories, linked from the page).

```mermaid
flowchart TD
  Page["site/index.html"] --> Parse["podcast/edition.ts\nparseEdition: one story per data-story"]
  Parse --> Script["podcast/script.ts\none Messages API call, forced tool output:\nlines of {speaker, story, text}"]
  Script --> Ground["podcast/ground.ts\nnumbers must be in that story's text,\nnames must be on the page"]
  Ground -->|"over 20% dropped or\nunder 3 stories covered"| Fail["exit 1: notify, no episode"]
  Ground --> TTS["podcast/tts.ts\nGemini multi-speaker TTS,\n~3000-char chunks, 24 kHz PCM"]
  TTS --> MP3["podcast/audio.ts\nffmpeg loudnorm -16 LUFS, 64 kbps mono"]
  MP3 -->|"PODCAST_STORE set"| Store["podcast/store.ts\nupload to Azure Blob or R2,\nHEAD-check the public URL"]
  Store --> Sidecar["site/podcast/YYYY-MM-DD.json\nwith url + bytes (no MP3 in the site)"]
  MP3 -->|"unset"| Files["site/podcast/YYYY-MM-DD.mp3 + .json"]
  Sidecar --> Feed
  Files --> Feed["podcast/feed.ts (in publish-pages.sh)\ncarry earlier episodes forward, prune to PODCAST_KEEP,\nwrite feed.xml + latest.json"]
```

- **Grounding check.** The script may only use facts from the page. Every number in a story line (versions, percentages, money) must appear in that story's own text, and every capitalized name must appear somewhere on the page. Intro and outro lines may name only the hosts, the show and the date. Failing lines are dropped and logged; if more than 20% drop, or fewer than 3 stories are still covered, there is no episode that day. The check is mechanical: it catches invented specifics, not a wrong claim made of right words, and a word that opens a sentence is checked as a name unless it is a common opener ("So", "Welcome") or an adverb set off by punctuation ("Partly.").
- **Figures.** Gemini TTS misreads digit figures at random ($78B came out as "7.8 billion"), so `speakable()` in `harness/podcast/tts.ts` turns money ("$78B" → "seventy-eight billion dollars", "$5.99" → dollars and cents) and percentages into words just before speech; a bare "4K" or "400K" stays as written. The script and the grounding check keep the digits; versions and identifiers are left alone.
- **Audio store.** With `PODCAST_STORE` set, the MP3 never enters the site or `gh-pages`. `podcast.ts` uploads it, checks a `HEAD` on its public URL returns 200 with the exact size, and only then writes the sidecar with that `url` and `bytes`; the feed's enclosure points there. A failed upload fails the episode and leaves nothing in the site. After storing, it deletes store files no feed lists any more. It keeps one more than `PODCAST_KEEP`, because it runs before the second publish while the live feed still lists yesterday's window, and it prunes only when it sees that full window of sidecars, so a publish that lost its carried-forward sidecars can't delete episodes the live feed still lists. A prune failure is logged and the episode still publishes; the store's own lifecycle rule (setup below) bounds what piles up. Backends: `azure` (a container SAS from a stored access policy, plain `fetch`) and `s3` (Cloudflare R2 or any S3 API, Bun's S3 client, served at `PODCAST_AUDIO_BASE_URL`). Unset keeps MP3s in the Pages site as before. Why not `gh-pages`: every force-push leaves the previous MP3s in GitHub's storage as unreachable objects, which GitHub does not normally delete.
- **Feed.** `podcast/feed.xml` is RSS 2.0 with iTunes tags and `<itunes:block>Yes</itunes:block>`, so podcast directories don't list it. Episode guids are `the-context-YYYY-MM-DD` and never change. The cover is `hosted/static/podcast-cover.png` (3000px square RGB PNG, rendered from `icon.svg`), which the build copies to the site root.
- **Player.** The page fetches `podcast/latest.json` and, when it names an episode, shows a small player directly below the masthead with a "Podcast feed" link. It plays `latest.json`'s `url` when that is https (an audio store), else `podcast/<file>`. It fetches `latest.json` again whenever the tab becomes visible, so an episode published after the page appears without a reload; it never replaces an episode the listener has started. `latest.json` is always written (`null` with no episodes), so the page never requests a missing file. The service worker leaves `podcast/` to the network.
- **Size.** An episode is about 3.5 MB. `PODCAST_KEEP` (default 14) bounds the episodes kept. Without an audio store, when the site is larger than `PAGES_BUDGET_MB` (default 500; GitHub Pages allows 1 GB), `publish-pages.sh` drops the oldest episodes until it fits. It refuses to push only when the page and archive alone are over.
- **Cost.** One Messages API call for the script, and Gemini TTS at about $9 per million audio tokens (25 tokens a second), roughly 10 cents of audio for a 7-minute episode. `podcast.ts` logs token counts and the estimate.

### Setting up an audio store

Azure Blob Storage (the `azure` backend):

1. Create a storage account used for nothing else, with public blob access allowed, HTTPS only and TLS 1.2, and set its blob service's default version to `2021-08-06` or later. Anonymous requests use that version, and older ones answer without `Accept-Ranges`, which Apple Podcasts requires.
2. Create a container with `--public-access blob`: anyone can fetch a file by name, nobody can list it.
3. Add a stored access policy with permissions `cwdl` (create, write, delete, list) and an expiry, and issue an HTTPS-only SAS from it (`az storage container generate-sas --policy-name <policy> --https-only`). That is `PODCAST_AZURE_SAS`. Deleting the policy revokes it.
4. Add a lifecycle rule deleting blobs older than about 60 days, the backstop if pruning stops working.
5. Check with `curl -sI <container-url>/<date>.mp3` (`200`, `audio/mpeg`, `Accept-Ranges: bytes`) and `curl -s -r 0-1023 -o /dev/null -w '%{http_code}' <url>` (`206`).

Cloudflare R2 (the `s3` backend): a bucket with a custom domain on a zone in the same account (not `r2.dev`, which is rate-limited), an R2 API token scoped to Object Read & Write on that bucket, and a lifecycle rule on the `episodes/` prefix. Bun's S3 client cannot set `Cache-Control` on upload, so give `episodes/*` a short edge cache TTL; a same-day re-run reuses the key.

### Following the feed in Apple Podcasts

1. Open Apple Podcasts and go to **Library**.
2. Open the **…** menu and choose **Follow a Show by URL**.
3. Enter `https://cameronsjo.github.io/today/podcast/feed.xml` (in general, `https://<owner>.github.io/<repo>/podcast/feed.xml`, or `PODCAST_SITE_URL` + `podcast/feed.xml`).

New episodes then download each morning like any other show.

## Deployment & Configuration

`.github/workflows/image.yml` builds `docker/Dockerfile` on every push to `main` and publishes `ghcr.io/<owner>/<repo>:main`.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Unless `ANTHROPIC_TOKEN_FILE` is set | — | Anthropic API key for Managed Agents (`sessions`, `files`, `events`) and the podcast script |
| `ANTHROPIC_TOKEN_FILE` | Unless `ANTHROPIC_API_KEY` is set | — | Path of a file holding a short-lived Anthropic access token, kept fresh from outside the container, for example by workload identity federation. Read before every request. It wins over `ANTHROPIC_API_KEY`, with no fallback to it. The token needs the `workspace:developer` scope, because Managed Agents refuses `workspace:inference` |
| `PAGES_REPO` | Yes | — | Target GitHub repo (`owner/repo`) whose `gh-pages` branch is published |
| `DEPLOY_KEY_B64` | Yes | — | Base64-encoded SSH deploy key with write access to `PAGES_REPO` |
| `RSSHUB_URL` | No | — | Internal RSSHub base URL (e.g. `http://rsshub:1200`) for `x.com` handles |
| `BUILD_AT` | No | `05:00` | Daily build time in container local time (set by `TZ`). The page footer's "next edition 05:00" (`hosted/instructions.md`) assumes this; change both together |
| `TZ` | No | Container default | Time zone the container uses, and so what `BUILD_AT` means. The image sets none |
| `RUN_ON_START` | No | `false` | Run a build immediately on container startup before entering the daily loop |
| `HOMEPAGE_MODEL` | No | Sonnet | Override the model ID from `MODEL_CHOICES` |
| `AGENT_STATE_PATH` | No | `/data/agent-state.json` | Persists cached Anthropic agent and environment IDs across builds |
| `LOG_DIR` | No | `/data/logs` | Each run's output is also appended to `<date>.log` here, kept 14 days, so the podcast script and a failure's cause survive a redeploy |
| `SITE_DIR` | No | `/app/site` | Directory `publish-pages.sh` publishes and `push.ts` reads the built `index.html` from |
| `PAGES_REMOTE` | No | `git@github.com:$PAGES_REPO.git` | Git remote `publish-pages.sh` clones the archive from and force-pushes to |
| `PODCAST_STORE` | No | — | `azure` or `s3`: where episode MP3s go instead of the Pages site (see Daily Podcast) |
| `PODCAST_AZURE_CONTAINER_URL` | With `azure` | — | Public container URL, `https://<account>.blob.core.windows.net/<container>` |
| `PODCAST_AZURE_SAS` | With `azure` | — | Container SAS query string with `cwdl`, HTTPS only, issued from a stored access policy so deleting the policy revokes it |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | With `s3` | — | Bucket credentials, read by Bun's S3 client (R2: `https://<account-id>.r2.cloudflarestorage.com`, a token scoped to Object Read & Write on the bucket) |
| `PODCAST_AUDIO_BASE_URL` | With `s3` | — | Public https URL the bucket is served at; files are `<base>/episodes/<date>.mp3` |
| `NOTIFY_URL` | No | — | ntfy topic, plain-text webhook, or Discord-style webhook (with `NOTIFY_FORMAT=discord`). `harness/notify.ts` posts the end of the log here when a build, publish, episode or transcript fails; unset skips the ping |
| `NOTIFY_FORMAT` | No | plain text | `discord` sends `{"content": …}` JSON, at most 2,000 characters, for a Discord-compatible inbox |
| `NOTIFY_TOKEN` | No | — | Bearer token sent as `Authorization` to `NOTIFY_URL` |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | No | — | Web Push keys (`bun harness/push.ts --keys` generates a pair). `push.ts` skips itself unless both are set and `PUSH_SUBSCRIPTIONS` holds at least one subscription |
| `PUSH_SUBSCRIPTIONS` | No | — | Push subscriptions to notify after a successful publish |
| `GEMINI_API_KEY` | No | — | Turns on the daily podcast (Gemini TTS). Unset skips the episode quietly |
| `PODCAST_TTS_MODEL` | No | `gemini-3.8-flash-tts` | Gemini model that reads the script |
| `PODCAST_SCRIPT_MODEL` | No | `DEFAULT_MODEL` from `@homepage/agent-core` | Claude model that writes the script |
| `PODCAST_KEEP` | No | `14` | Episodes kept on `gh-pages` and listed in the feed |
| `PODCAST_SITE_URL` | No | `https://<owner>.github.io/<repo>/`, from `PAGES_REPO` | Base URL for the feed's episode and cover links |
| `PODCAST_ENCLOSURE_PREFIX` | No | — (off) | The listen counter's `https://…/e/` URL (`worker/listens`). Stored episodes at `PODCAST_AUDIO_BASE` get `<prefix><date>.mp3` as their enclosure and player URL, after a `HEAD` check that falls back to plain URLs. Not `https` or not ending in `/e/`: ignored with a log line. See `docs/runbooks/podcast-listens.md` |
| `PODCAST_AUDIO_BASE` | With `PODCAST_ENCLOSURE_PREFIX` | — | The store base the counter redirects to, ending in `/` (the Worker's `AUDIO_BASE`); only episodes whose url is this plus `<date>.mp3` go through the counter |
| `TRANSCRIBE_BASE_URL` | No | — | OpenAI-style transcription service (`/v1/audio/transcriptions`, word timestamps). Turns on the transcript step; unset skips it quietly |
| `TRANSCRIBE_MODEL` | No | `Systran/faster-whisper-small` | Model the transcription service runs |
| `TRANSCRIBE_TIME_LIMIT` | No | `6m` | Longest the transcript step may take; it runs after the episode is live |
| `PODCAST_WORK_DIR` | No | `/data/podcast` (image) | Where each day's script is kept for the transcript step, 14 days, on the state volume |
| `PAGES_BUDGET_MB` | No | `500` | Site size limit; over it, the oldest episodes are dropped, then the push is refused |
| `VAPID_SUBJECT` | No | `https://<owner>.github.io/<repo>/`, from `PAGES_REPO` | Contact subject sent with Web Push |

## Local Verification

```bash
pnpm test                              # Unit tests (no API calls; includes extract.test.ts)
pnpm --filter @homepage/harness typecheck
ANTHROPIC_API_KEY=... pnpm site:build  # Full hosted build into site/
```
