import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { episodeDate } from "../../worker/listens/src/path";
import { buildFeed, datesToPrune, parseEpisodeMeta, episodeGuid, xmlEscape, formatDuration, keepFromEnv, listenRouteFromEnv, probeListenRoute, PROBE_AGENT, pruneEpisodes, renderFeed, runFeed, siteUrlFromEnv, type Episode, type EpisodeMeta, type ListenRoute } from "./feed";

const meta = (date: string, overrides: Partial<EpisodeMeta> = {}): EpisodeMeta => ({
  date,
  file: `${date}.mp3`,
  title: `The Context · ${date}`,
  durationSeconds: 421.4,
  publishedAt: `${date}T12:10:00.000Z`,
  stories: [{ headline: "Claude Code 2.1.3 ships", link: "https://example.com/a" }],
  ...overrides,
});
const episode = (date: string, overrides: Partial<Episode> = {}): Episode => ({ ...meta(date), bytes: 3_400_000, ...overrides });
const SITE = "https://cameronsjo.github.io/today/";

test("renders a blocked, private feed with stable guids and real enclosure sizes", () => {
  const xml = renderFeed([episode("2026-12-06"), episode("2026-12-07", { bytes: 3_512_345 })], { siteUrl: SITE });
  expect(xml).toContain('xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"');
  expect(xml).toContain("<itunes:block>Yes</itunes:block>");
  expect(xml).toContain('<itunes:image href="https://cameronsjo.github.io/today/podcast-cover.png"/>');
  expect(xml).toContain("<itunes:explicit>false</itunes:explicit>");
  expect(xml).toContain('<itunes:category text="Technology"/>');
  expect(xml).toContain('<guid isPermaLink="false">the-context-2026-12-07</guid>');
  expect(xml).toContain('<enclosure url="https://cameronsjo.github.io/today/podcast/2026-12-07.mp3" length="3512345" type="audio/mpeg"/>');
  expect(xml).toContain("<pubDate>Mon, 07 Dec 2026 12:10:00 GMT</pubDate>");
  expect(xml).toContain("<itunes:duration>0:07:01</itunes:duration>");
  // Newest first.
  expect(xml.indexOf("the-context-2026-12-07")).toBeLessThan(xml.indexOf("the-context-2026-12-06"));
  // Same date, same guid, whatever else changed.
  expect(episodeGuid("2026-12-07")).toBe("the-context-2026-12-07");
  expect(renderFeed([episode("2026-12-07", { title: "changed", bytes: 1 })], { siteUrl: SITE })).toContain('<guid isPermaLink="false">the-context-2026-12-07</guid>');
});

test("escapes headlines, links and titles", () => {
  const xml = renderFeed(
    [episode("2026-12-07", { title: "A & B <c>", stories: [{ headline: 'Patch "now" & <reboot>', link: "https://e.com/?a=1&b=2" }, { headline: "No link", link: null }] })],
    { siteUrl: "https://e.com/x" },
  );
  expect(xml).toContain("<title>A &amp; B &lt;c&gt;</title>");
  expect(xml).toContain("&lt;a href=&quot;https://e.com/?a=1&amp;amp;b=2&quot;&gt;Patch &amp;quot;now&amp;quot; &amp;amp; &amp;lt;reboot&amp;gt;&lt;/a&gt;");
  expect(xml).toContain("&lt;li&gt;No link&lt;/li&gt;");
  expect(xml).not.toMatch(/<(?!\/?(rss|channel|title|link|description|language|itunes:|item|guid|enclosure|pubDate|\?xml))/);
  // A site URL without a trailing slash still makes good links.
  expect(xml).toContain('url="https://e.com/x/podcast/2026-12-07.mp3"');
});

test("durations and settings", () => {
  expect(formatDuration(59.6)).toBe("0:01:00");
  expect(formatDuration(3725)).toBe("1:02:05");
  expect(siteUrlFromEnv({ PAGES_REPO: "cameronsjo/today" })).toBe(SITE);
  expect(siteUrlFromEnv({ PODCAST_SITE_URL: "https://news.example.com", PAGES_REPO: "a/b" })).toBe("https://news.example.com/");
  expect(() => siteUrlFromEnv({})).toThrow("Expected PODCAST_SITE_URL or PAGES_REPO");
  expect(keepFromEnv({})).toBe(14);
  expect(keepFromEnv({ PODCAST_KEEP: "3" })).toBe(3);
  expect(() => keepFromEnv({ PODCAST_KEEP: "0" })).toThrow('got "0"');
});

test("prune keeps the newest N complete episodes and anything newer than them", () => {
  const all = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];
  expect(datesToPrune(all, ["2026-12-01", "2026-12-02", "2026-12-04", "2026-12-05"], 2)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
  expect(datesToPrune(all, all, 10)).toEqual([]);
  expect(datesToPrune(all, [], 2)).toEqual([]);
});

function site(): string {
  const dir = mkdtempSync(join(tmpdir(), "podcast-"));
  mkdirSync(join(dir, "podcast"));
  return dir;
}

function addEpisode(siteDir: string, date: string, { mp3 = true, json = true } = {}) {
  if (mp3) writeFileSync(join(siteDir, "podcast", `${date}.mp3`), "x".repeat(100));
  if (json) writeFileSync(join(siteDir, "podcast", `${date}.json`), JSON.stringify(meta(date)));
}

test("pruneEpisodes deletes both files of old episodes and leaves the feed files alone", () => {
  const dir = site();
  for (const d of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]) addEpisode(dir, d);
  writeFileSync(join(dir, "podcast", "feed.xml"), "<rss/>");
  expect(pruneEpisodes(join(dir, "podcast"), 2)).toEqual(["2026-12-01", "2026-12-02"]);
  expect(readdirSync(join(dir, "podcast")).sort()).toEqual(["2026-12-03.json", "2026-12-03.mp3", "2026-12-04.json", "2026-12-04.mp3", "feed.xml"]);
});

test("buildFeed lists only episodes whose MP3 exists, prunes, and writes latest.json", () => {
  const dir = site();
  addEpisode(dir, "2026-12-04");
  addEpisode(dir, "2026-12-05");
  addEpisode(dir, "2026-12-06");
  addEpisode(dir, "2026-12-07", { mp3: false }); // today's episode failed after its sidecar was written
  const episodes = buildFeed(dir, { siteUrl: SITE, keep: 2 });
  expect(episodes.map((e) => e.date)).toEqual(["2026-12-06", "2026-12-05"]);
  expect(episodes[0].bytes).toBe(100);
  const feed = readFileSync(join(dir, "podcast", "feed.xml"), "utf-8");
  expect(feed).toContain("the-context-2026-12-06");
  expect(feed).not.toContain("the-context-2026-12-07");
  expect(feed).not.toContain("the-context-2026-12-04");
  expect(existsSync(join(dir, "podcast", "2026-12-04.mp3"))).toBe(false);
  expect(JSON.parse(readFileSync(join(dir, "podcast", "latest.json"), "utf-8"))).toEqual({
    date: "2026-12-06",
    file: "2026-12-06.mp3",
    title: "The Context · 2026-12-06",
    durationSeconds: 421.4,
  });
});

test("a sidecar that isn't valid JSON is left out of the feed, not fatal", () => {
  const dir = site();
  addEpisode(dir, "2026-12-06");
  addEpisode(dir, "2026-12-07");
  writeFileSync(join(dir, "podcast", "2026-12-07.json"), "{not json");
  expect(buildFeed(dir, { siteUrl: SITE, keep: 14 }).map((e) => e.date)).toEqual(["2026-12-06"]);
});

test("a stored episode needs no MP3 in the site: the feed points at its url and the player gets it too", () => {
  const dir = site();
  addEpisode(dir, "2026-12-06");
  const url = "https://acct.blob.core.windows.net/episodes/2026-12-07.mp3";
  writeFileSync(join(dir, "podcast", "2026-12-07.json"), JSON.stringify({ ...meta("2026-12-07"), url, bytes: 4037037 }));
  const episodes = buildFeed(dir, { siteUrl: SITE, keep: 14 });
  expect(episodes.map((e) => [e.date, e.bytes])).toEqual([["2026-12-07", 4037037], ["2026-12-06", 100]]);
  const feed = readFileSync(join(dir, "podcast", "feed.xml"), "utf-8");
  expect(feed).toContain(`<enclosure url="${url}" length="4037037" type="audio/mpeg"/>`);
  expect(feed).toContain(`<enclosure url="${SITE}podcast/2026-12-06.mp3"`);
  expect(JSON.parse(readFileSync(join(dir, "podcast", "latest.json"), "utf-8")).url).toBe(url);
});

test("stored episodes count toward the window, so old ones are pruned", () => {
  const dir = site();
  for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"]) {
    writeFileSync(join(dir, "podcast", `${d}.json`), JSON.stringify({ ...meta(d), url: `https://a.example/${d}.mp3`, bytes: 9 }));
  }
  expect(pruneEpisodes(join(dir, "podcast"), 2)).toEqual(["2026-12-01"]);
});

test("a stored episode's sidecar must carry an https url and a size", () => {
  const base = JSON.stringify(meta("2026-12-07")).slice(0, -1);
  expect(() => parseEpisodeMeta(`${base},"url":"http://a/x.mp3","bytes":9}`, "x.json")).toThrow("both url (https) and bytes");
  expect(() => parseEpisodeMeta(`${base},"url":"https://a/x.mp3"}`, "x.json")).toThrow("both url (https) and bytes");
  expect(parseEpisodeMeta(`${base},"url":"https://a/x.mp3","bytes":9}`, "x.json").bytes).toBe(9);
});

test("buildFeed with no episodes writes an empty feed and a null latest.json", () => {
  const dir = mkdtempSync(join(tmpdir(), "podcast-empty-"));
  expect(buildFeed(dir, { siteUrl: SITE, keep: 14 })).toEqual([]);
  expect(readFileSync(join(dir, "podcast", "latest.json"), "utf-8")).toBe("null");
  expect(readFileSync(join(dir, "podcast", "feed.xml"), "utf-8")).not.toContain("<item>");
});

test("show notes carry each story's summary after its headline, escaped; older sidecars without one still render", () => {
  const xml = renderFeed(
    [episode("2026-12-08", { stories: [{ headline: "Claude Code ships", link: "https://e.com/a", summary: "v2.1.337 adds <plugin> install & more." }, { headline: "Old", link: null }] })],
    { siteUrl: SITE },
  );
  const li = (inner: string) => xmlEscape(`<li>${inner}</li>`);
  expect(xml).toContain(li(`<a href="https://e.com/a">Claude Code ships</a> — ${xmlEscape("v2.1.337 adds <plugin> install & more.")}`));
  expect(xml).toContain(li("Old"));
});

test("the feed carries a transcript tag only for an episode whose .vtt is there", () => {
  const site = mkdtempSync(join(tmpdir(), "feed-vtt-"));
  const dir = join(site, "podcast");
  mkdirSync(dir, { recursive: true });
  for (const d of ["2026-12-07", "2026-12-08"]) {
    writeFileSync(join(dir, `${d}.json`), JSON.stringify({ date: d, file: `${d}.mp3`, title: "t", durationSeconds: 1, publishedAt: `${d}T11:00:00Z`, stories: [], url: `https://audio.example/${d}.mp3`, bytes: 9 }));
  }
  writeFileSync(join(dir, "2026-12-08.vtt"), "WEBVTT\n");
  buildFeed(site, { siteUrl: "https://x.example/today/", keep: 14 });
  const xml = readFileSync(join(dir, "feed.xml"), "utf-8");
  expect(xml).toContain('xmlns:podcast="https://podcastindex.org/namespace/1.0"');
  expect(xml).toContain('<podcast:transcript url="https://x.example/today/podcast/2026-12-08.vtt" type="text/vtt" language="en"/>');
  expect(xml).not.toContain("2026-12-07.vtt");
});

test("pruning removes an old episode's transcript with its MP3 and sidecar", () => {
  const dir = mkdtempSync(join(tmpdir(), "prune-vtt-"));
  for (const d of ["2026-12-06", "2026-12-07"]) {
    writeFileSync(join(dir, `${d}.json`), JSON.stringify({ date: d, file: `${d}.mp3`, title: "t", durationSeconds: 1, publishedAt: `${d}T11:00:00Z`, stories: [], url: `https://audio.example/${d}.mp3`, bytes: 9 }));
    writeFileSync(join(dir, `${d}.vtt`), "WEBVTT\n");
  }
  writeFileSync(join(dir, "2026-12-05.vtt"), "WEBVTT\n");
  expect(pruneEpisodes(dir, 1)).toEqual(["2026-12-05", "2026-12-06"]);
  expect(readdirSync(dir).sort()).toEqual(["2026-12-07.json", "2026-12-07.vtt"]);
});

// Listen counter (plan § C2, C3).
const AUDIO = "https://acct.blob.core.windows.net/episodes/";
const PREFIX = "https://the-context-listens.example.workers.dev/e/";
const ROUTE: ListenRoute = { prefix: PREFIX, audioBase: AUDIO };
const stored = (date: string, overrides: Partial<Episode> = {}) => episode(date, { url: `${AUDIO}${date}.mp3`, bytes: 4_000_000, ...overrides });

test("PODCAST_ENCLOSURE_PREFIX needs https, a trailing /e/ and an https PODCAST_AUDIO_BASE; anything else is ignored with a log line", () => {
  const logs: string[] = [];
  const log = (m: string) => void logs.push(m);
  expect(listenRouteFromEnv({}, log)).toBeNull();
  expect(listenRouteFromEnv({ PODCAST_ENCLOSURE_PREFIX: "" }, log)).toBeNull();
  expect(logs).toEqual([]);
  expect(listenRouteFromEnv({ PODCAST_ENCLOSURE_PREFIX: PREFIX, PODCAST_AUDIO_BASE: AUDIO }, log)).toEqual(ROUTE);
  for (const bad of ["http://w.example/e/", "https://w.example/e", "https://w.example/x/", "https://w.example/e/?q=1", "javascript:alert(1)//e/", "https://w.example/a/../e/"]) {
    logs.length = 0;
    expect(listenRouteFromEnv({ PODCAST_ENCLOSURE_PREFIX: bad, PODCAST_AUDIO_BASE: AUDIO }, log)).toBeNull();
    expect(logs[0]).toContain("ignoring PODCAST_ENCLOSURE_PREFIX");
  }
  for (const base of [undefined, "", "http://a.example/e/", "https://a.example/episodes"]) {
    logs.length = 0;
    expect(listenRouteFromEnv({ PODCAST_ENCLOSURE_PREFIX: PREFIX, PODCAST_AUDIO_BASE: base }, log)).toBeNull();
    expect(logs[0]).toContain("PODCAST_AUDIO_BASE");
  }
});

test("the prefix applies only to stored episodes at PODCAST_AUDIO_BASE, and never changes a guid", () => {
  const eps = [stored("2026-12-08"), episode("2026-12-07"), episode("2026-12-06", { url: "https://elsewhere.example/2026-12-06.mp3" })];
  const plain = renderFeed(eps, { siteUrl: SITE });
  const xml = renderFeed(eps, { siteUrl: SITE, listen: ROUTE });
  expect(xml).toContain(`<enclosure url="${PREFIX}2026-12-08.mp3"`);
  expect(xml).toContain(`<enclosure url="${SITE}podcast/2026-12-07.mp3"`);
  expect(xml).toContain('<enclosure url="https://elsewhere.example/2026-12-06.mp3"');
  const guids = (s: string) => [...s.matchAll(/<guid[^>]*>([^<]+)</g)].map((m) => m[1]);
  expect(guids(xml)).toEqual(guids(plain));
  expect(guids(xml)).toEqual(["the-context-2026-12-08", "the-context-2026-12-07", "the-context-2026-12-06"]);
});

test("shared fixture: a feed-emitted counted URL passes the Worker's path allowlist", () => {
  const dir = site();
  writeFileSync(join(dir, "podcast", "2026-12-08.json"), JSON.stringify({ ...meta("2026-12-08"), url: `${AUDIO}2026-12-08.mp3`, bytes: 9 }));
  buildFeed(dir, { siteUrl: SITE, keep: 14, listen: ROUTE });
  const feedUrl = readFileSync(join(dir, "podcast", "feed.xml"), "utf-8").match(/<enclosure url="([^"]+)"/)?.[1] as string;
  const latestUrl = JSON.parse(readFileSync(join(dir, "podcast", "latest.json"), "utf-8")).url as string;
  for (const url of [feedUrl, latestUrl]) {
    expect(url).toBe(`${PREFIX}2026-12-08.mp3`);
    expect(episodeDate(new URL(url).pathname)).toBe("2026-12-08");
  }
});

describe("fail-open probe", () => {
  const eps = [stored("2026-12-08"), stored("2026-12-07")];
  const answer = (status: number, location?: string) => async () => new Response(null, { status, headers: location ? { location } : {} });
  const run = async (fetchImpl: (url: string, init?: RequestInit) => Promise<Response>, timeoutMs?: number) => {
    const sent: Array<[string, string]> = [];
    const logs: string[] = [];
    const route = await probeListenRoute(ROUTE, eps, { fetchImpl, notifyImpl: async (t, m) => void sent.push([t, m]), log: (m) => void logs.push(m), timeoutMs });
    return { route, sent, logs };
  };

  test("a 302 to the sidecar url keeps the prefix, and the probe sends HEAD with the probe agent", async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const { route, sent } = await run(async (url, init) => (calls.push([url, init]), new Response(null, { status: 302, headers: { location: `${AUDIO}2026-12-08.mp3` } })));
    expect(route).toEqual(ROUTE);
    expect(sent).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toBe(`${PREFIX}2026-12-08.mp3`);
    expect(calls[0]?.[1]?.method).toBe("HEAD");
    expect(calls[0]?.[1]?.redirect).toBe("manual");
    expect(new Headers(calls[0]?.[1]?.headers).get("user-agent")).toBe(PROBE_AGENT);
    expect(PROBE_AGENT).toBe("the-context-probe/1");
  });

  for (const [name, fetchImpl] of [
    ["a 404", answer(404)],
    ["a 200 (no redirect)", answer(200)],
    ["a 301 to the right place", answer(301, `${AUDIO}2026-12-08.mp3`)],
    ["a 302 elsewhere", answer(302, "https://evil.example/2026-12-08.mp3")],
    ["a 302 to yesterday", answer(302, `${AUDIO}2026-12-07.mp3`)],
    ["a network error", async () => { throw new TypeError("fetch failed"); }],
  ] as const) {
    test(`${name} drops the prefix for this publish, logs, and notifies`, async () => {
      const { route, sent, logs } = await run(fetchImpl);
      expect(route).toBeNull();
      expect(logs[0]).toContain("listen counter check failed");
      expect(sent).toHaveLength(1);
      expect(sent[0]?.[0]).toContain("listen counter is down");
    });
  }

  test("a hung counter times out and fails open", async () => {
    const hang = (_: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("The operation timed out."))));
    const started = Date.now();
    const { route, sent } = await run(hang, 50);
    expect(route).toBeNull();
    expect(sent).toHaveLength(1);
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  test("a failed probe means plain store URLs in the feed and latest.json", async () => {
    const dir = site();
    writeFileSync(join(dir, "podcast", "2026-12-08.json"), JSON.stringify({ ...meta("2026-12-08"), url: `${AUDIO}2026-12-08.mp3`, bytes: 9 }));
    const { route } = await run(answer(503));
    buildFeed(dir, { siteUrl: SITE, keep: 14, listen: route });
    expect(readFileSync(join(dir, "podcast", "feed.xml"), "utf-8")).toContain(`<enclosure url="${AUDIO}2026-12-08.mp3"`);
    expect(JSON.parse(readFileSync(join(dir, "podcast", "latest.json"), "utf-8")).url).toBe(`${AUDIO}2026-12-08.mp3`);
  });

  test("with no eligible episode there is nothing to probe, and a log line says why", async () => {
    let called = false;
    const logs: string[] = [];
    const route = await probeListenRoute(ROUTE, [episode("2026-12-08")], { fetchImpl: async () => ((called = true), new Response(null, { status: 500 })), notifyImpl: async () => {}, log: (m) => void logs.push(m) });
    expect(called).toBe(false);
    expect(route).toEqual(ROUTE);
    expect(logs[0]).toContain("no stored episode's url is PODCAST_AUDIO_BASE");
  });
});

describe("runFeed: env, probe and feed together, as publish-pages.sh runs it", () => {
  const ENV = { PAGES_REPO: "cameronsjo/today", PODCAST_ENCLOSURE_PREFIX: PREFIX, PODCAST_AUDIO_BASE: AUDIO };
  function storedSite(): string {
    const dir = site();
    for (const d of ["2026-12-07", "2026-12-08"]) {
      writeFileSync(join(dir, "podcast", `${d}.json`), JSON.stringify({ ...meta(d), url: `${AUDIO}${d}.mp3`, bytes: 9 }));
    }
    return dir;
  }
  const read = (dir: string) => ({
    enclosures: [...readFileSync(join(dir, "podcast", "feed.xml"), "utf-8").matchAll(/<enclosure url="([^"]+)"/g)].map((m) => m[1]),
    latest: JSON.parse(readFileSync(join(dir, "podcast", "latest.json"), "utf-8")).url,
  });

  test("a failing counter: plain blob URLs in feed.xml and latest.json, and a notification", async () => {
    const dir = storedSite();
    const sent: string[] = [];
    const logs: string[] = [];
    await runFeed(dir, ENV, { fetchImpl: async () => { throw new TypeError("fetch failed"); }, notifyImpl: async (t) => void sent.push(t), log: (m) => void logs.push(m) });
    expect(read(dir)).toEqual({ enclosures: [`${AUDIO}2026-12-08.mp3`, `${AUDIO}2026-12-07.mp3`], latest: `${AUDIO}2026-12-08.mp3` });
    expect(sent).toHaveLength(1);
    expect(logs.join("\n")).not.toContain("counted through");
  });

  test("a good 302: prefix URLs in feed.xml and latest.json, no notification", async () => {
    const dir = storedSite();
    const sent: string[] = [];
    const logs: string[] = [];
    const ok = async () => new Response(null, { status: 302, headers: { location: `${AUDIO}2026-12-08.mp3` } });
    await runFeed(dir, ENV, { fetchImpl: ok, notifyImpl: async (t) => void sent.push(t), log: (m) => void logs.push(m) });
    expect(read(dir)).toEqual({ enclosures: [`${PREFIX}2026-12-08.mp3`, `${PREFIX}2026-12-07.mp3`], latest: `${PREFIX}2026-12-08.mp3` });
    expect(sent).toEqual([]);
    expect(logs.at(-1)).toContain(`2 counted through ${PREFIX}`);
  });

  test("no prefix: no probe, plain URLs", async () => {
    const dir = storedSite();
    let called = false;
    await runFeed(dir, { PAGES_REPO: "cameronsjo/today" }, { fetchImpl: async () => ((called = true), new Response(null)), notifyImpl: async () => {}, log: () => {} });
    expect(called).toBe(false);
    expect(read(dir).latest).toBe(`${AUDIO}2026-12-08.mp3`);
  });
});
