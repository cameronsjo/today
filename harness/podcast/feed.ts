/**
 * The private podcast feed: podcast/feed.xml (RSS 2.0 + iTunes tags) and
 * podcast/latest.json for the page's player, built from the episode sidecars
 * (podcast/YYYY-MM-DD.json). An episode's MP3 is either beside its sidecar in
 * the Pages site, or in an audio store (store.ts), in which case the sidecar
 * holds its public url and size. Old episodes are pruned.
 *
 * The feed carries <itunes:block>Yes</itunes:block>: Apple Podcasts still plays
 * it when followed by URL, but directories don't list it.
 *
 * Run: bun harness/podcast/feed.ts <site-dir>     (publish-pages.sh does)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const DEFAULT_KEEP = 14;
const SHOW_TITLE = "The Context";
const SHOW_DESCRIPTION = "A short daily conversation about the day's edition of The Context, a personal morning newspaper.";
const SHOW_LANGUAGE = "en-us";
const SHOW_CATEGORY = "Technology";
const COVER_FILE = "podcast-cover.png";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SIDECAR = /^(\d{4}-\d{2}-\d{2})\.json$/;
const EPISODE_FILE = /^(\d{4}-\d{2}-\d{2})\.(mp3|json|vtt)$/;
/** An episode's files, pruned together. */
const EPISODE_EXTENSIONS = ["mp3", "json", "vtt"] as const;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

/** The sidecar podcast.ts writes next to each MP3. */
export interface EpisodeMeta {
  date: string;
  file: string;
  title: string;
  durationSeconds: number;
  /** When the episode was made, ISO 8601 UTC. */
  publishedAt: string;
  /** summary is absent in sidecars written before show notes carried one. */
  stories: Array<{ headline: string; link: string | null; summary?: string }>;
  /** Set when the MP3 is in an audio store: its public https URL and size. */
  url?: string;
  bytes?: number;
}

/** An episode ready for the feed: its sidecar plus the MP3's size. */
export interface Episode extends EpisodeMeta {
  bytes: number;
  /** Whether <date>.vtt sits beside the sidecar (harness/transcribe.ts writes it). */
  transcript?: boolean;
}

export const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** "The Context · Monday, December 7". Pure. */
export function episodeTitle(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  return `${SHOW_TITLE} · ${day}`;
}

/** The guid: never changes for a date, so a podcast app never sees an episode twice. */
export const episodeGuid = (date: string) => `the-context-${date}`;

/** H:MM:SS for itunes:duration. Pure. */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / SECONDS_PER_HOUR);
  const m = Math.floor((total % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  const s = total % SECONDS_PER_MINUTE;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const pad = (s: string) => s.replace(/^/gm, "    ");

/** Show-notes links come from page content; only plain web links become anchors. */
const isWebLink = (link: string | null | undefined): link is string => !!link && /^https?:\/\//i.test(link);

/** Where a listener fetches the MP3: its store URL, else beside the feed on Pages. Pure. */
export const enclosureUrl = (ep: EpisodeMeta, siteUrl: string) => ep.url ?? `${siteUrl}podcast/${ep.file}`;

function renderItem(ep: Episode, siteUrl: string): string {
  const list = ep.stories
    .map((s) => {
      const head = isWebLink(s.link) ? `<a href="${xmlEscape(s.link)}">${xmlEscape(s.headline)}</a>` : xmlEscape(s.headline);
      return `<li>${head}${s.summary ? ` — ${xmlEscape(s.summary)}` : ""}</li>`;
    })
    .join("");
  const description = `<p>Today's stories:</p><ul>${list}</ul>`;
  return `<item>
  <title>${xmlEscape(ep.title)}</title>
  <guid isPermaLink="false">${episodeGuid(ep.date)}</guid>
  <enclosure url="${xmlEscape(enclosureUrl(ep, siteUrl))}" length="${ep.bytes}" type="audio/mpeg"/>
  <pubDate>${new Date(ep.publishedAt).toUTCString()}</pubDate>
  <itunes:duration>${formatDuration(ep.durationSeconds)}</itunes:duration>
  <itunes:episodeType>full</itunes:episodeType>${ep.transcript ? `
  <podcast:transcript url="${xmlEscape(`${siteUrl}podcast/${ep.date}.vtt`)}" type="text/vtt" language="en"/>` : ""}
  <description>${xmlEscape(description)}</description>
</item>`;
}

/** The whole feed, newest episode first. Pure. */
export function renderFeed(episodes: Episode[], options: { siteUrl: string }): string {
  const siteUrl = options.siteUrl.endsWith("/") ? options.siteUrl : `${options.siteUrl}/`;
  const items = [...episodes].sort((a, b) => b.date.localeCompare(a.date)).map((ep) => pad(renderItem(ep, siteUrl)));
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:podcast="https://podcastindex.org/namespace/1.0">
  <channel>
    <title>${SHOW_TITLE}</title>
    <link>${xmlEscape(siteUrl)}</link>
    <description>${xmlEscape(SHOW_DESCRIPTION)}</description>
    <language>${SHOW_LANGUAGE}</language>
    <itunes:author>${SHOW_TITLE}</itunes:author>
    <itunes:image href="${xmlEscape(`${siteUrl}${COVER_FILE}`)}"/>
    <itunes:category text="${SHOW_CATEGORY}"/>
    <itunes:explicit>false</itunes:explicit>
    <itunes:type>episodic</itunes:type>
    <itunes:block>Yes</itunes:block>
${items.join("\n")}
  </channel>
</rss>
`;
}

/** A sidecar's contents, checked; throws naming the file. Pure. */
export function parseEpisodeMeta(raw: string, file: string): EpisodeMeta {
  let v: Partial<EpisodeMeta>;
  try {
    v = JSON.parse(raw) as Partial<EpisodeMeta>;
  } catch (err) {
    throw new Error(`Failed to parse ${file}: ${(err as Error).message}`);
  }
  const ok =
    typeof v.date === "string" && DATE.test(v.date) &&
    v.file === `${v.date}.mp3` && typeof v.title === "string" &&
    typeof v.durationSeconds === "number" && typeof v.publishedAt === "string" && !Number.isNaN(Date.parse(v.publishedAt)) &&
    Array.isArray(v.stories);
  if (!ok) throw new Error(`Expected ${file} to hold date, file (<date>.mp3), title, durationSeconds, publishedAt and stories; got ${raw.slice(0, 200)}`);
  const stored = v.url !== undefined || v.bytes !== undefined;
  if (stored && !(typeof v.url === "string" && /^https:\/\/[^\s"<>]+$/.test(v.url) && Number.isInteger(v.bytes) && (v.bytes as number) > 0)) {
    throw new Error(`Expected ${file} to hold both url (https) and bytes (a positive whole number) for a stored episode; got url=${String(v.url).slice(0, 120)}, bytes=${v.bytes}`);
  }
  return v as EpisodeMeta;
}

/** Dates to delete: everything older than the newest `keep` complete episodes. Pure. */
export function datesToPrune(allDates: string[], episodeDates: string[], keep: number): string[] {
  const kept = [...episodeDates].sort().reverse().slice(0, keep);
  if (!kept.length) return [];
  const oldestKept = kept[kept.length - 1];
  return [...new Set(allDates)].filter((d) => d < oldestKept).sort();
}

/** Every date with an episode file in podcastDir. */
function fileDates(podcastDir: string): string[] {
  const names = existsSync(podcastDir) ? readdirSync(podcastDir) : [];
  return [...new Set(names.flatMap((n) => n.match(EPISODE_FILE)?.[1] ?? []))];
}

/** Delete episodes beyond the newest `keep` complete ones; returns the dates removed. */
export function pruneEpisodes(podcastDir: string, keep: number): string[] {
  const complete = existsSync(podcastDir) ? readEpisodes(podcastDir, { quiet: true }).map((e) => e.date) : [];
  const doomed = datesToPrune(fileDates(podcastDir), complete, keep);
  for (const date of doomed) {
    for (const ext of EPISODE_EXTENSIONS) rmSync(join(podcastDir, `${date}.${ext}`), { force: true });
  }
  if (doomed.length) console.log(`[podcast] pruned ${doomed.length} old episodes: ${doomed.join(", ")}`);
  return doomed;
}

/**
 * Read every complete episode in podcastDir, newest first: a stored episode's
 * sidecar alone, else a sidecar with its MP3 beside it. A bad sidecar is logged
 * and left out, not fatal.
 */
export function readEpisodes(podcastDir: string, options: { quiet?: boolean } = {}): Episode[] {
  const note = options.quiet ? () => {} : (msg: string) => console.log(msg);
  const warn = options.quiet ? () => {} : (msg: string) => console.error(msg);
  const episodes: Episode[] = [];
  for (const name of readdirSync(podcastDir).filter((n) => SIDECAR.test(n)).sort().reverse()) {
    const path = join(podcastDir, name);
    try {
      const meta = parseEpisodeMeta(readFileSync(path, "utf-8"), path);
      // The tag follows the file, never a sidecar flag, so a feed never points at a transcript that isn't there.
      const transcript = existsSync(join(podcastDir, `${meta.date}.vtt`));
      if (meta.url && meta.bytes) {
        episodes.push({ ...meta, bytes: meta.bytes, transcript });
        continue;
      }
      const mp3 = join(podcastDir, meta.file);
      if (!existsSync(mp3)) {
        note(`[podcast] Sidecar has no MP3, leaving it out of the feed. Sidecar: ${path}, expected: ${mp3}`);
        continue;
      }
      episodes.push({ ...meta, bytes: statSync(mp3).size, transcript });
    } catch (err) {
      warn(`[podcast] Encountered ${(err as Error).message} while reading the episode list; leaving ${name} out of the feed`);
    }
  }
  return episodes;
}

/** PODCAST_SITE_URL, else the GitHub Pages URL for PAGES_REPO. Always ends in a slash. Pure. */
export function siteUrlFromEnv(env: Record<string, string | undefined>): string {
  const explicit = env.PODCAST_SITE_URL?.trim();
  if (explicit) return explicit.endsWith("/") ? explicit : `${explicit}/`;
  const [owner, repo] = (env.PAGES_REPO ?? "").split("/");
  if (!owner || !repo) throw new Error(`Expected PODCAST_SITE_URL or PAGES_REPO (owner/repo) to build the feed's URLs; got PAGES_REPO="${env.PAGES_REPO ?? ""}"`);
  return `https://${owner}.github.io/${repo}/`;
}

/** PODCAST_KEEP as a positive integer, else the default. Pure. */
export function keepFromEnv(env: Record<string, string | undefined>): number {
  const raw = env.PODCAST_KEEP?.trim();
  if (!raw) return DEFAULT_KEEP;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`Expected PODCAST_KEEP to be a whole number of episodes, 1 or more; got "${raw}"`);
  return n;
}

/**
 * Prune, then write podcast/feed.xml and podcast/latest.json. latest.json is
 * written even with no episodes (as null), so the page's player never asks for
 * a file that isn't there.
 */
export function buildFeed(siteDir: string, options: { siteUrl: string; keep: number }): Episode[] {
  const dir = join(siteDir, "podcast");
  mkdirSync(dir, { recursive: true });
  pruneEpisodes(dir, options.keep);
  const episodes = readEpisodes(dir);
  writeFileSync(join(dir, "feed.xml"), renderFeed(episodes, { siteUrl: options.siteUrl }));
  const newest = episodes[0];
  const latest = newest
    ? { date: newest.date, file: newest.file, title: newest.title, durationSeconds: newest.durationSeconds, ...(newest.url ? { url: newest.url } : {}) }
    : null;
  writeFileSync(join(dir, "latest.json"), JSON.stringify(latest));
  return episodes;
}

if (import.meta.main) {
  const site = process.argv[2];
  if (!site) throw new Error("usage: bun harness/podcast/feed.ts <site-dir>");
  const episodes = buildFeed(site, { siteUrl: siteUrlFromEnv(process.env), keep: keepFromEnv(process.env) });
  console.log(`[podcast] feed written with ${episodes.length} episodes${episodes[0] ? `; newest ${episodes[0].date}` : ""}`);
}
