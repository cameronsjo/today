/**
 * Write site/archive/index.html: every edition, newest first, with its lead
 * headline. Also points each archived page's icon, manifest and style links back at the
 * site root, since an archived copy sits two folders down and has none of its
 * own. Safe to run again over editions it has already fixed.
 *
 * Run: bun harness/archive-index.ts <site-dir>     (publish-pages.sh does)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { THEME_BOOT } from "./theme";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Root files the page links by relative path; archived copies need them as ../../. */
const ROOT_LINKS = ["icon.svg", "favicon-32.png", "apple-touch-icon.png", "manifest.webmanifest", "artificer/artificer.css", "artificer/artificer-theme.js", "context.css"];

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const text = (inner: string) => decode(inner.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();

/**
 * The edition's lead headline: its lead meta tag, else the element marked
 * data-lead, else the first <h2> (the gazette's lead headline in editions built
 * before data-lead existed). Null when none is found.
 */
export function leadHeadline(html: string): string | null {
  const meta = html.match(/<meta name="lead" content="([^"]*)"/);
  if (meta) return decode(meta[1]) || null;
  const marked = html.match(/<(\w+)\b[^>]*\bdata-lead\b[^>]*>([\s\S]*?)<\/\1>/);
  if (marked && text(marked[2])) return text(marked[2]);
  const h2 = html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
  return h2 && text(h2[1]) ? text(h2[1]) : null;
}

/** Point an archived page's root links (icons, manifest, styles) two folders up. */
export function rootLinksFromArchive(html: string): string {
  let out = html;
  for (const file of ROOT_LINKS) out = out.replaceAll(`href="${file}"`, `href="../../${file}"`).replaceAll(`src="${file}"`, `src="../../${file}"`);
  return out;
}

const inUtc = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/** One line a day under its month, newest first, the whole line a link. */
export function renderArchiveIndex(editions: Array<{ date: string; lead: string | null }>): string {
  const months = new Map<string, string[]>();
  for (const { date, lead } of editions) {
    const month = inUtc(date, { month: "long", year: "numeric" });
    const row = `<li><a href="${date}/"><time datetime="${date}">${inUtc(date, { weekday: "short", month: "short", day: "numeric" })}</time><span>${lead ? escapeHtml(lead) : "No headline recorded"}</span></a></li>`;
    months.set(month, [...(months.get(month) ?? []), row]);
  }
  const lists = [...months].map(([month, rows]) => `<h2 class="section-title">${month}</h2>\n<ul class="archive-list">\n${rows.join("\n")}\n</ul>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>The Context: past editions</title>
<link rel="icon" href="../icon.svg" type="image/svg+xml">
<link rel="icon" href="../favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="manifest" href="../manifest.webmanifest">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f5ead0" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#292c33" media="(prefers-color-scheme: dark)">
<script>${THEME_BOOT}</script>
<link rel="stylesheet" href="../artificer/artificer.css">
<link rel="stylesheet" href="../context.css">
<script src="../artificer/artificer-theme.js" defer></script>
</head>
<body>
<main class="container container--md container--page">
<h1 class="t-display">Past editions</h1>
<p><a href="../">Back to today&#39;s edition</a></p>
${lists}
</main>
<div class="shell-foot"><div class="theme-switch" data-theme-switch></div></div>
</body>
</html>
`;
}

/** Fix every archived edition's links and write archive/index.html. */
export function buildArchive(siteDir: string): number {
  const archive = join(siteDir, "archive");
  if (!existsSync(archive)) return 0;
  const dates = readdirSync(archive).filter((d) => DATE.test(d)).sort().reverse();
  const editions = dates.map((date) => {
    const page = join(archive, date, "index.html");
    if (!existsSync(page)) return { date, lead: null };
    const html = readFileSync(page, "utf-8");
    const fixed = rootLinksFromArchive(html);
    if (fixed !== html) writeFileSync(page, fixed);
    return { date, lead: leadHeadline(html) };
  });
  writeFileSync(join(archive, "index.html"), renderArchiveIndex(editions));
  return editions.length;
}

if (import.meta.main) {
  const site = process.argv[2];
  if (!site) throw new Error("usage: bun harness/archive-index.ts <site-dir>");
  console.log(`[archive] indexed ${buildArchive(site)} editions`);
}
