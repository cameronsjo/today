import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { renderSite } from "./render";

const COMPONENT = `import React from 'react';
export default function PersonalizedHomepage() {
  const [hover, setHover] = React.useState(false);
  return <a href="https://news.ycombinator.com/" onMouseEnter={() => setHover(true)}>{hover ? "Hacker News!" : "Hacker News"}</a>;
}`;

test("server-renders the component and bundles a self-contained hydration script", async () => {
  const { html, script } = await renderSite(COMPONENT, new Date("2026-10-11T06:00:00Z"));
  expect(html).toContain('<a href="https://news.ycombinator.com/">Hacker News</a>');
  expect(html).toContain('src="homepage.js?v=');
  expect(html).toContain('static.cloudflareinsights.com/beacon.min.js');
  expect(html).toContain(':root[data-theme="night"]');
  expect(html).toContain('[data-theme-toggle]');
  expect(html).toContain('<link rel="apple-touch-icon" href="apple-touch-icon.png">');
  expect(html).toContain('<link rel="icon" href="icon.svg" type="image/svg+xml">');
  expect(html).toContain('<link rel="manifest" href="manifest.webmanifest">');
  expect(html).toContain('navigator.serviceWorker.register(root+"sw.js"');
  expect(html).toContain('[data-story][data-new]::before');
  expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes">');
  // Bundled, not imported from a CDN at view time.
  expect(script).not.toMatch(/from\s*["']react["']/);
  expect(script).toContain("Hacker News!");
});

describe("the podcast bar", () => {
  async function run(latest: unknown, pathname = "/today/") {
    const { html } = await renderSite(COMPONENT, new Date("2026-12-07T06:00:00Z"), {});
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("podcast/latest.json"));
    if (!script) throw new Error("no podcast script in the page");
    const { document } = parseHTML(html);
    const fetched: string[] = [];
    const fakeFetch = async (url: string) => {
      fetched.push(url);
      return latest === 404 ? { ok: false, json: async () => null } : { ok: true, json: async () => latest };
    };
    new Function("document", "location", "fetch", "window", script)(document, { pathname }, fakeFetch, { fetch: fakeFetch });
    await new Promise((r) => setTimeout(r, 0));
    return { document, fetched };
  }

  test("shows a player and the feed link when latest.json names an episode", async () => {
    const { document, fetched } = await run({ date: "2026-12-07", file: "2026-12-07.mp3", title: "The Context · Monday, December 7", durationSeconds: 400 });
    expect(fetched).toEqual(["podcast/latest.json"]);
    const bar = document.querySelector("[data-podcast]");
    expect(bar?.nextElementSibling?.id).toBe("root");
    expect(bar?.querySelector("span")?.textContent).toBe("Listen \u00b7 Monday, December 7");
    expect(bar?.querySelector("audio")?.getAttribute("src")).toBe("podcast/2026-12-07.mp3");
    expect(bar?.querySelector("audio")?.getAttribute("preload")).toBe("none");
    expect(bar?.querySelector("audio")?.hasAttribute("controls")).toBe(true);
    expect(bar?.querySelector("a")?.getAttribute("href")).toBe("podcast/feed.xml");
  });

  test("shows nothing with no episode, a missing file, an odd file name, or on an archived edition", async () => {
    for (const latest of [null, 404, { date: "2026-12-07", file: "../../evil.mp3" }]) {
      expect((await run(latest)).document.querySelector("[data-podcast]")).toBeNull();
    }
    const archived = await run({ date: "2026-12-07", file: "2026-12-07.mp3" }, "/today/archive/2026-12-07/");
    expect(archived.fetched).toEqual([]);
    expect(archived.document.querySelector("[data-podcast]")).toBeNull();
  });
});

test("rejects components that import anything but React", async () => {
  await expect(renderSite(`import x from 'lodash'; export default function A() { return x }`, new Date())).rejects.toThrow(/only "react"/);
});

test("the web app manifest is valid and its icons exist", async () => {
  const { existsSync, readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const dir = join(import.meta.dir, "../hosted/static");
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.webmanifest"), "utf-8"));
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("./");
  for (const icon of manifest.icons) expect(existsSync(join(dir, icon.src))).toBe(true);
});

test("offers push only when the build has a VAPID key", async () => {
  const without = await renderSite(COMPONENT, new Date(), { vapidPublicKey: undefined });
  expect(without.html).not.toContain('name="vapid-key"');
  expect(without.html).not.toContain("PUSH_SUBSCRIPTIONS");
  const withKey = await renderSite(COMPONENT, new Date(), { vapidPublicKey: "BPub_key-1" });
  expect(withKey.html).toContain('<meta name="vapid-key" content="BPub_key-1">');
  expect(withKey.html).toContain("pushManager.subscribe");
});
