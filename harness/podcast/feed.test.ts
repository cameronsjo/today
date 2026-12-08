import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildFeed, datesToPrune, parseEpisodeMeta, episodeGuid, xmlEscape, formatDuration, keepFromEnv, pruneEpisodes, renderFeed, siteUrlFromEnv, type Episode, type EpisodeMeta } from "./feed";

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
