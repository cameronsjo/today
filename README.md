# AI Homepage

**A new tab that reads the internet for you.**

AI Homepage replaces Chrome's new-tab page with one that's written for you. An
agent looks at what you've actually been browsing, opens the pages you follow
(signed in as you), and writes a fresh homepage from what it finds there. It
rebuilds itself in the background, so each new tab is up to date.

![An example homepage in a morning-newspaper style](docs/preview.png)
<sub>Illustration. Your homepage is built from your own browsing, so its stories will be different.</sub>

A morning newspaper is just one look. You can describe any look and the next build
follows it: a quiet one-column digest, a dense dashboard, a green-on-black
terminal, a zine.

> **Privacy, up front.** To build your homepage, the extension sends a summary of
> your browsing history (top domains, visit counts, a few page titles) and the
> cleaned-up HTML of up to 40 pages to the Anthropic API, using your own API key.
> Those pages are loaded in your signed-in browser, so they can include private
> content. The agent session and every uploaded page are deleted when each build
> ends. Your API key stays in the extension's local storage. More detail in
> [ARCHITECTURE.md](./ARCHITECTURE.md#privacy).

---

## Hosted: one page for every browser and machine

If you want the same page at home and at work, in any browser, skip the
extension. A small container on a home server builds the page every morning
from a reading list and pushes it to this repo's `gh-pages` branch, and every
browser just opens the GitHub Pages URL.

The trade-off: a server has no browsing history and isn't signed in to
anything, so it reads only the pages you list, fetched anonymously. Public
sites (Hacker News, blogs, old.reddit.com, release notes) work. X profiles work
when the container can reach an [RSSHub](https://docs.rsshub.app) with an X
token: list them as `https://x.com/<handle>` and set `RSSHUB_URL`.

- **What it reads:** `hosted/reading-list.txt`. **How it looks:**
  `hosted/instructions.md`. Both are baked into the image, which
  `.github/workflows/image.yml` publishes to `ghcr.io/<you>/<repo>:main` on
  every push to `main`.
- **Its fixed files:** `hosted/static/` holds the home-screen icon
  (`apple-touch-icon.png`, 180px), the favicons (`icon.svg`, `favicon-32.png`)
  the web app manifest with its icons, so the page opens full-screen when
  launched from a phone's home screen, and `sw.js`, the service worker that
  keeps the latest edition for reading offline. The look is there too:
  `artificer/`, a vendored copy of the Artificer design system, and
  `context.css`, this page's own layer on top ([how they fit together](docs/artificer-adaptations.md)).
  The build copies them all next to `index.html`.
- **Running it:** `docker/Dockerfile`. It needs `ANTHROPIC_API_KEY`
  (or `ANTHROPIC_TOKEN_FILE`, a file with a short-lived access token),
  `PAGES_REPO` (`owner/repo`) and `DEPLOY_KEY_B64` (a base64-encoded deploy key
  with write access). Optional: `RSSHUB_URL`, `BUILD_AT` (default `05:00`,
  container local time), `RUN_ON_START=true`, `HOMEPAGE_MODEL`, `NOTIFY_URL`
  (an ntfy topic URL or any plain-text webhook; a failed build POSTs the end of
  its log there) and `NOTIFY_TOKEN` (sent as a bearer token). Mount `/data`
  to keep the agent's cached IDs between builds.
- **The daily podcast (optional):** set `GEMINI_API_KEY` and each build also
  makes a 6–8 minute episode in which two hosts talk through the edition, and
  publishes it with an unlisted feed at `podcast/feed.xml`. To follow it in Apple
  Podcasts: Library > … > Follow a Show by URL >
  `https://cameronsjo.github.io/today/podcast/feed.xml`. The feed is blocked
  from podcast directories (`itunes:block`), but it is not private: the page
  links it, so anyone who can open the page can find it. Optional: `PODCAST_TTS_MODEL` (default `gemini-3.8-flash-tts`),
  `PODCAST_SCRIPT_MODEL` (default: the page's default Claude model),
  `PODCAST_KEEP` (episodes kept, default 14), `PODCAST_SITE_URL` (defaults to
  the Pages URL), `PODCAST_STORE` (`azure` or `s3`: keep the MP3s in a public
  bucket instead of `gh-pages`) and `PAGES_BUDGET_MB` (over it, the oldest episodes are dropped first, and the publish refuses only a bigger page and archive;
  default 500). The page publishes first and the episode follows in a second
  publish; a failed episode, or one made but not published, sends a
  `NOTIFY_URL` ping. The show's artwork is `hosted/static/podcast-cover.png`
  (3000px square). Details in
  [docs/hosted-architecture.md](docs/hosted-architecture.md#daily-podcast).
- **Serving it:** Settings > Pages > Deploy from a branch > `gh-pages`. A failed
  build leaves the previous page up.
- **Opening it:** point your browsers at `https://<you>.github.io/<repo>/`.
  Browsers won't let you set the new tab page to a URL, so
  [`apps/newtab-redirect`](apps/newtab-redirect/README.md) is a tiny extension
  that does only that (Safari can do it natively).
- **New-edition notifications (optional):** run `bun harness/push.ts --keys`
  and set the two printed values, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`,
  on the container (`VAPID_SUBJECT` is optional). The next edition shows a
  "Notify me" button. On iOS it appears only in the home-screen app, since
  Safari tabs can't receive push. Tap it, allow notifications, and copy the
  subscription it shows into `PUSH_SUBSCRIPTIONS` (one object, or a JSON list
  for several devices). From then on each publish sends the lead headline to
  every device. The build log says when a subscription has expired.

The page is public to anyone with the URL (it's marked `noindex`), but it only
contains what it read from public pages. Build it locally with
`ANTHROPIC_API_KEY=… pnpm site:build`; the output lands in `site/`.
See **[docs/hosted-architecture.md](docs/hosted-architecture.md)** for diagrams of
the hosted pipeline, bridge chain, and automatic content/feed extractor.

## Install

You need Chrome (or another Chromium browser), [Node.js](https://nodejs.org) 20+,
and an [Anthropic API key](https://console.anthropic.com).

```bash
git clone https://github.com/ThariqS/ai-newtab.git
cd ai-newtab
npx pnpm@10.11.1 install
npx pnpm@10.11.1 build
```

(If you already have [pnpm](https://pnpm.io), plain `pnpm install && pnpm build` works too.)

Then load it into Chrome:

1. Go to `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose `apps/extension/.output/chrome-mv3`.

If Chrome asks whether to keep the changed new-tab page, choose **Keep it**.

## Your first homepage

1. Open a new tab and paste your Anthropic API key.
2. Click **Build today's homepage**.
3. Watch it work. The progress view walks through each step: preparing the
   agent, reading your history, opening pages in your browser, analyzing them,
   and writing your homepage.

The first build takes a few minutes. You can close the tab while it runs, since
the build lives in the extension's background worker and appears in any new tab
you open.

## Make it yours

Click **⚙️ Settings** on the new tab.

**Instructions.** A fresh install starts with a morning-newspaper brief you can
rewrite or clear. Anything you write here goes into every build and takes priority
over the agent's own defaults. This box sets both the content and the look:

| You write | You get |
| --- | --- |
| *"A morning newspaper. Serif type, a big masthead, a lead story, a column of briefs."* | A broadsheet front page |
| *"One calm column. No images. Five things worth reading, with one line on why."* | A quiet reading list |
| *"Dense dashboard: GitHub PRs and issues first, then Hacker News, then everything else."* | A work cockpit |
| *"Green-on-black terminal, monospace, like a 1980s BBS."* | Exactly that |
| *"Skip sports and politics. Always show the weather and my next three calendar events."* | Your rules, every day |

Click **Save & rebuild** to apply them right away.

**Reading list.** Pages the agent reads on every build, one per line (bare hosts
like `news.ycombinator.com` or full URLs like `https://www.reddit.com/r/ClaudeAI/`).
They take up to 40 slots per build and history fills the rest; with more than 40,
the agent picks the ones most likely to have something new. The block list still
wins: a blocked or local-network entry is never read. You can set this before your
first build with **⚙️ Settings first**.

**Sites the agent never reads.** Enter one host per line; subdomains are included,
and `*.example.com` is supported. The editable defaults include common webmail,
sign-in and document hosts. **Save & rebuild** saves the list and applies it to
history summaries and URLs requested through `getPageHtml`. A page that redirects
onto a blocked host is dropped before its content is uploaded. Local-network
addresses (localhost, private IPs, `.local` and `.internal` hosts) are always blocked.

**Model.** Choose which Claude model writes your page:

- **Claude Sonnet 5.5** (default): the best balance of quality and cost.
- **Claude Haiku 5.5**: the fastest and cheapest.
- **Claude Opus 5.5**: the most careful editor, and the most expensive.

The new model takes effect from your next build.

**Rebuild automatically.** On by default. Once your homepage is older than the
interval you pick (6, 12, 24 or 48 hours), the extension rebuilds it quietly in the
background. It only starts after you've built once by hand, and it won't retry a
failed build until the next interval, so it never loops.

**↻ Rebuild** in the top-right corner rebuilds right away.

## Good to know

- **Cost.** Each build is a single agent session billed to your API key. What it
  costs depends on the model and on how much it reads. Haiku is the cheapest
  choice, and you can turn off automatic rebuilds to build only when you ask.
- **What it can see.** It ranks the sites in your history and opens up to 40 of
  them per build. It skips search engines, webmail, banking and logged-out
  marketing pages. Anything it can't open is reported, not hidden.
- **Links are real.** Every link on the page comes from a page the agent actually
  read. It's told never to invent a URL.
- **Interrupted builds.** If Chrome closes mid-build, the new tab offers
  **Resume interrupted build** next time.
- **Updating.** After pulling new code, run `npx pnpm@10.11.1 build` again, then
  click the reload icon on the extension in `chrome://extensions`.

## How it works

1. **`getHistory`**: the agent gets a ranked summary of your most-visited domains.
2. **`getPageHtml`**: it picks up to 40 pages, which the extension opens in a
   background window, cleans up, and mounts into the agent's sandbox as files.
3. **`grep` / `read`**: the agent pulls headlines, posts and links out of those
   files inside its sandbox.
4. **`write`**: it writes one React component, which the new tab renders.

The extension's background worker drives a
[Claude Managed Agents](https://docs.claude.com) session directly, with no server
in between. The two custom tools run in the extension because they need
`chrome.history` and `chrome.tabs`. Everything else happens in the agent's
sandbox, where shell access is off: scraped pages are untrusted input.

See **[ARCHITECTURE.md](./ARCHITECTURE.md)** for the event flow, the layout, and
the gotchas worth knowing.

## Development

```
packages/agent-core   the agent loop: host-agnostic, no chrome.* or node:*
apps/extension        the MV3 extension (WXT + React)
harness               Bun scripts that run agent-core outside Chrome, and test the built extension
```

```bash
pnpm dev                 # WXT with hot reload
pnpm typecheck           # all packages
pnpm test                # unit tests (no API calls; needs Bun)
pnpm extension:test      # loads the built extension into headless Chrome (no API calls)

cp .env.example .env     # add ANTHROPIC_API_KEY, then:
pnpm agent:run           # a full build against the real API, with fixture history
pnpm agent:verify        # check the output actually renders
```

## Status

Early and experimental. It's a tool you run yourself with your own key. Don't
publish it to a store as-is: anyone with access to the browser profile can read
the stored API key.

## License

MIT
