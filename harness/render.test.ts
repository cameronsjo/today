import { describe, expect, test } from "bun:test";
import { parseHTML } from "linkedom";
import { renderSite, THEME_CSS } from "./render";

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
  expect(html).toContain('min-width:max-content!important');
  expect(html).toContain('<link rel="apple-touch-icon" href="apple-touch-icon.png">');
  expect(html).toContain('<link rel="icon" href="icon.svg" type="image/svg+xml">');
  expect(html).toContain('<link rel="manifest" href="manifest.webmanifest">');
  expect(html).toContain('navigator.serviceWorker.register(root+"sw.js"');
  expect(html).toContain('[data-story][data-new]::before');
  expect(html).toContain('.pod-seek::-webkit-slider-thumb');
  expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes">');
  // Bundled, not imported from a CDN at view time.
  expect(script).not.toMatch(/from\s*["']react["']/);
  expect(script).toContain("Hacker News!");
});

// A page shaped like the gazette: masthead (date line with the theme toggle, title), then the rail and the stories.
const GAZETTE = `import React from 'react';
export default function Gazette() {
  return (
    <div>
      <header id="masthead"><p>Monday <button data-theme-toggle>Night</button></p><h1>The Context</h1></header>
      <div><aside><nav>In this edition</nav></aside><main><article data-story><a href="https://example.com/">Lead</a></article></main></div>
    </div>
  );
}`;

test("the bundle reports hydration, and its wrapper keeps useId values equal to the server's", async () => {
  // The component records the client's useId next to the server-rendered one.
  const tsx = `import React from 'react';
export default function P() {
  const id = React.useId();
  React.useEffect(() => { document.getElementById(id)?.setAttribute("data-client-id", id); }, [id]);
  return <div id="masthead"><input id={id} /><button data-theme-toggle>Night</button></div>;
}`;
  const { html, script } = await renderSite(tsx, new Date("2026-12-11T06:00:00Z"), {});
  const { window, document } = parseHTML(html);
  const g = globalThis as Record<string, unknown>;
  const keys = ["window", "document", "Event", "navigator", "HTMLElement", "Node"] as const;
  const saved = keys.map((k) => [k, Object.getOwnPropertyDescriptor(g, k)] as const);
  const view = window as unknown as Record<string, unknown>;
  for (const k of keys) Object.defineProperty(g, k, { value: k === "window" ? window : k === "document" ? document : k === "navigator" ? { userAgent: "test" } : view[k], configurable: true, writable: true });
  try {
    let fired = false;
    document.addEventListener("hydrated", () => (fired = true));
    new Function(script)();
    await new Promise((r) => setTimeout(r, 50));
    expect(fired).toBe(true);
    expect(document.documentElement.hasAttribute("data-hydrated")).toBe(true);
    const input = document.querySelector("input");
    expect(input?.getAttribute("data-client-id")).toBe(input?.getAttribute("id"));
  } finally {
    for (const [k, d] of saved) d ? Object.defineProperty(g, k, d) : delete g[k];
  }
});

describe("the podcast bar", () => {
  async function run(latestIn: unknown, pathname = "/today/", opts: { component?: string; hydrated?: boolean; setTimeout?: (f: () => void, ms?: number) => unknown } = {}) {
    let latest = latestIn;
    const { html } = await renderSite(opts.component ?? GAZETTE, new Date("2026-12-07T06:00:00Z"), {});
    const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes("podcast/latest.json"));
    if (!script) throw new Error("no podcast script in the page");
    const { document } = parseHTML(html);
    if (opts.hydrated ?? true) document.documentElement.setAttribute("data-hydrated", "");
    const fetched: string[] = [];
    const fakeFetch = async (url: string) => {
      fetched.push(url);
      return latest === 404 ? { ok: false, json: async () => null } : { ok: true, json: async () => latest };
    };
    new Function("document", "location", "fetch", "window", "setTimeout", script)(document, { pathname }, fakeFetch, { fetch: fakeFetch }, opts.setTimeout ?? setTimeout);
    await new Promise((r) => setTimeout(r, 0));
    /** The tab comes back into view after latest.json changed to next. */
    const revisit = async (next: unknown) => {
      latest = next;
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      const view = document.defaultView;
      if (!view) throw new Error("Expected linkedom to give the document a window");
      document.dispatchEvent(new view.Event("visibilitychange"));
      await new Promise((r) => setTimeout(r, 0));
    };
    return { document, fetched, revisit };
  }

  test("shows a player and the feed link when latest.json names an episode", async () => {
    const { document, fetched } = await run({ date: "2026-12-07", file: "2026-12-07.mp3", title: "The Context · Monday, December 7", durationSeconds: 400 });
    expect(fetched).toEqual(["podcast/latest.json"]);
    const bar = document.querySelector("[data-podcast]");
    // Directly after the masthead, before the rail and the first story, inside the page's own column.
    expect(bar?.previousElementSibling?.id).toBe("masthead");
    expect(bar?.nextElementSibling?.querySelector("aside")).not.toBeNull();
    expect(bar?.parentElement?.parentElement?.id).toBe("root");
    expect(bar?.getAttribute("data-podcast")).toBe("");
    expect(bar?.querySelector("span")?.textContent).toBe("Listen \u00b7 Monday, December 7");
    expect(bar?.querySelector("audio")?.getAttribute("src")).toBe("podcast/2026-12-07.mp3");
    expect(bar?.querySelector("audio")?.getAttribute("preload")).toBe("none");
    // The browser's own controls are hidden; the gazette-styled ones drive the audio.
    expect(bar?.querySelector("audio")?.hasAttribute("controls")).toBe(false);
    expect(bar?.querySelector("audio")?.hidden).toBe(true);
    expect(bar?.querySelector("a")?.getAttribute("href")).toBe("podcast/feed.xml");
    expect(bar?.querySelector("button.pod-play")?.getAttribute("aria-label")).toBe("Play The Context podcast, Monday, December 7");
    expect(bar?.querySelector("input.pod-seek")?.getAttribute("type")).toBe("range");
    expect(bar?.querySelector(".pod-time")?.textContent).toBe("0:00 / 6:40");
  });

  /** Fire a DOM event on el, with optional property overrides on el first. */
  function fire(document: Document, el: Element | null, type: string, props: Record<string, unknown> = {}) {
    if (!el) throw new Error(`no element for ${type}`);
    for (const [k, v] of Object.entries(props)) Object.defineProperty(el, k, { value: v, configurable: true, writable: true });
    const view = document.defaultView;
    if (!view) throw new Error("Expected linkedom to give the document a window");
    el.dispatchEvent(new view.Event(type));
  }
  const EPISODE = { date: "2026-12-07", file: "2026-12-07.mp3", durationSeconds: 400 };

  test("the button follows play, pause and a failed load", async () => {
    const { document } = await run(EPISODE);
    const audio = document.querySelector("audio"), play = document.querySelector(".pod-play");
    fire(document, audio, "play", { paused: false });
    expect(play?.getAttribute("aria-label")).toBe("Pause The Context podcast, Monday, December 7");
    expect(play?.hasAttribute("data-on")).toBe(true);
    fire(document, audio, "pause", { paused: true });
    expect(play?.getAttribute("aria-label")).toBe("Play The Context podcast, Monday, December 7");
    fire(document, audio, "play", { paused: false });
    fire(document, audio, "error", { error: { code: 4 } });
    expect(play?.getAttribute("aria-label")).toBe("Play The Context podcast, Monday, December 7");
    // After a failed load, the Play button retries instead of pausing.
    let calls = "";
    Object.assign(audio as object, { load: () => { calls += "load,"; }, play: () => { calls += "play,"; }, pause: () => { calls += "pause,"; } });
    (play as unknown as { click: () => void }).click();
    expect(calls).toBe("load,play,");
  });

  test("playback moves the time, fill and spoken position", async () => {
    const { document } = await run(EPISODE);
    const seek = document.querySelector(".pod-seek") as HTMLInputElement;
    fire(document, document.querySelector("audio"), "timeupdate", { currentTime: 133 });
    expect(document.querySelector(".pod-time")?.textContent).toBe("2:13 / 6:40");
    expect(seek.getAttribute("aria-valuetext")).toBe("2:13 of 6:40");
    expect(seek.style.getPropertyValue("--p")).toBe(`${(133 / 400) * 100}%`);
  });

  test("a drag holds its preview over playback, then commits on change", async () => {
    const { document } = await run(EPISODE);
    const audio = document.querySelector("audio"), seek = document.querySelector(".pod-seek") as HTMLInputElement;
    seek.value = "120";
    fire(document, seek, "input");
    fire(document, audio, "timeupdate", { currentTime: 30 });
    expect(document.querySelector(".pod-time")?.textContent).toBe("2:00 / 6:40");
    fire(document, seek, "change");
    expect((audio as unknown as { currentTime: number }).currentTime).toBe(120);
  });

  test("a drag released with no change resumes the playback clock", async () => {
    const { document } = await run(EPISODE);
    const audio = document.querySelector("audio"), seek = document.querySelector(".pod-seek") as HTMLInputElement;
    fire(document, seek, "input");
    fire(document, seek, "pointerup");
    await new Promise((r) => setTimeout(r, 0));
    fire(document, audio, "timeupdate", { currentTime: 30 });
    expect(document.querySelector(".pod-time")?.textContent).toBe("0:30 / 6:40");
  });

  test("shows --:-- for the length until the episode's duration is known", async () => {
    const { document } = await run({ date: "2026-12-07", file: "2026-12-07.mp3" });
    expect(document.querySelector(".pod-time")?.textContent).toBe("0:00 / --:--");
  });

  test("plays the audio store's https url when latest.json has one, and ignores any other scheme", async () => {
    const stored = { date: "2026-12-07", file: "2026-12-07.mp3", url: "https://stthecontextpod.blob.core.windows.net/episodes/2026-12-07.mp3" };
    expect((await run(stored)).document.querySelector("audio")?.getAttribute("src")).toBe(stored.url);
    const odd = { ...stored, url: "javascript:alert(1)" };
    expect((await run(odd)).document.querySelector("audio")?.getAttribute("src")).toBe("podcast/2026-12-07.mp3");
  });

  test("picks up an episode published after the page when the tab is shown again", async () => {
    const { document, fetched, revisit } = await run({ date: "2026-12-06", file: "2026-12-06.mp3" });
    await revisit({ date: "2026-12-07", file: "2026-12-07.mp3" });
    expect(fetched).toEqual(["podcast/latest.json", "podcast/latest.json"]);
    expect(document.querySelectorAll("[data-podcast]").length).toBe(1);
    expect(document.querySelector("audio")?.getAttribute("src")).toBe("podcast/2026-12-07.mp3");
    expect(document.querySelector("[data-podcast] span")?.textContent).toBe("Listen \u00b7 Monday, December 7");
  });

  test("shows the first episode once it is published, when the page loaded before any", async () => {
    const { document, revisit } = await run(null);
    expect(document.querySelector("[data-podcast]")).toBeNull();
    await revisit({ date: "2026-12-07", file: "2026-12-07.mp3" });
    expect(document.querySelector("audio")?.getAttribute("src")).toBe("podcast/2026-12-07.mp3");
  });

  test("never swaps the episode out from under a listener who has started it", async () => {
    const { document, revisit } = await run({ date: "2026-12-06", file: "2026-12-06.mp3" });
    Object.defineProperty(document.querySelector("audio"), "currentTime", { value: 42, configurable: true });
    await revisit({ date: "2026-12-07", file: "2026-12-07.mp3" });
    expect(document.querySelector("audio")?.getAttribute("src")).toBe("podcast/2026-12-06.mp3");
  });

  test("waits for hydration before going inside #root, then places the bar under the masthead", async () => {
    const { document } = await run({ date: "2026-12-07", file: "2026-12-07.mp3" }, "/today/", { hydrated: false });
    expect(document.querySelector("[data-podcast]")).toBeNull();
    document.documentElement.setAttribute("data-hydrated", "");
    const view = document.defaultView;
    if (!view) throw new Error("Expected linkedom to give the document a window");
    document.dispatchEvent(new view.Event("hydrated"));
    expect(document.querySelector("#masthead")?.nextElementSibling?.hasAttribute("data-podcast")).toBe(true);
    expect(document.querySelectorAll("[data-podcast]").length).toBe(1);
  });

  test("shows above #root, not inside it, when hydration is late, then moves under the masthead", async () => {
    const timers: (() => void)[] = [];
    const later = (f: () => void, ms?: number) => (ms === 5000 ? timers.push(f) : setTimeout(f, ms));
    const { document } = await run({ date: "2026-12-07", file: "2026-12-07.mp3" }, "/today/", { hydrated: false, setTimeout: later });
    expect(document.querySelector("[data-podcast]")).toBeNull();
    timers.forEach((f) => f());
    const bar = document.querySelector("[data-podcast]");
    expect(bar?.nextElementSibling?.id).toBe("root");
    expect(bar?.getAttribute("data-podcast")).toBe("top");
    document.documentElement.setAttribute("data-hydrated", "");
    const view = document.defaultView;
    if (!view) throw new Error("Expected linkedom to give the document a window");
    document.dispatchEvent(new view.Event("hydrated"));
    expect(document.querySelector("#masthead")?.nextElementSibling?.getAttribute("data-podcast")).toBe("");
    expect(document.querySelectorAll("[data-podcast]").length).toBe(1);
  });

  test("falls back to a strip above #root when the page has no theme toggle to find the masthead by", async () => {
    const { document } = await run({ date: "2026-12-07", file: "2026-12-07.mp3" }, "/today/", { component: COMPONENT, hydrated: false });
    const bar = document.querySelector("[data-podcast]");
    expect(bar?.nextElementSibling?.id).toBe("root");
    expect(bar?.getAttribute("data-podcast")).toBe("top");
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

// The masthead phone-fit rules, applied to the shapes the agent can give the date line. A string check would stay
// green if a selector matched nothing, so each rule's selector is run against markup and must hit exactly its targets.
describe("masthead date line phone fit", () => {
  const DATE_TEXT = "Friday · December 11, 2026";
  const SPACER = '<span id="spacer" style="flex:1 1 0;min-width:0" aria-hidden="true"></span>';
  const DATE = `<span id="date" style="flex:0 1 auto">${DATE_TEXT}</span>`;
  const BTN = '<button id="btn" type="button" data-theme-toggle="true">Night</button>';
  const row = (inner: string) => `<div id="row" style="display:flex">${inner}</div>`;
  // holder: the element that must not shrink (null: no holder rule may fire); row: the flex row the centering acts on.
  const SHAPES: Record<string, { markup: string; holder: string | null; row: string }> = {
    "button directly in the row": { markup: row(SPACER + DATE + BTN), holder: "btn", row: "row" },
    "button in a wrapper": { markup: row(SPACER + DATE + `<span id="wrap">${BTN}</span>`), holder: "wrap", row: "row" },
    "button two wrappers deep": { markup: row(SPACER + DATE + `<span id="wrap"><span id="inner">${BTN}</span></span>`), holder: "wrap", row: "row" },
    "row inside a heading-free wrapper": { markup: `<div id="outer">${row(SPACER + DATE + `<span id="wrap">${BTN}</span>`)}</div>`, holder: "wrap", row: "row" },
    "date text and button in one span": { markup: row(SPACER + `<span id="both">${DATE_TEXT}${BTN}</span>`), holder: null, row: "row" },
  };
  const page = (mast: string) => `<div id="root"><div id="page"><div id="mast">${mast}<h1>The Context</h1></div>
    <div data-story id="story"><div><span id="s-date">Not a date line</span><span id="s-empty" aria-hidden="true"></span><span id="s-wrap"><a href="#">link</a></span></div></div></div></div>`;

  // [selector, declarations] for every rule after the comment, with the @media wrapper removed.
  const rules = THEME_CSS.slice(THEME_CSS.indexOf("*/", THEME_CSS.indexOf("Phone fit")) + 2)
    .replace(/@media[^{]*\{/, "")
    .split(/\}\s*/)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => [r.slice(0, r.lastIndexOf("{")), r.slice(r.lastIndexOf("{") + 1)] as const);
  const hits = (document: Document, selector: string) => Array.from(document.querySelectorAll(selector));
  const rule = (declaration: string) => {
    const found = rules.filter(([, d]) => d.includes(declaration));
    expect(found).toHaveLength(1);
    return found[0]![0];
  };

  test("the rules do not nest :has(), which browsers reject", () => {
    for (const [selector] of rules) expect(selector).not.toMatch(/:has\([^)]*:has\(/);
  });

  for (const [name, { markup, holder, row: rowId }] of Object.entries(SHAPES)) {
    test(`acts on the row and the toggle's holder only: ${name}`, () => {
      const { document } = parseHTML(page(markup));
      const ids = (declaration: string) => hits(document, rule(declaration)).map((e) => e.id).sort();
      const holders = ids("min-width:max-content");
      const phoneHolders = ids("flex:0 0 auto");
      expect(holders).toEqual(holder ? [holder] : []);
      expect(phoneHolders).toEqual(holders);
      expect(ids("justify-content:center")).toEqual([rowId]);
      expect(ids("display:none")).toEqual(["spacer"]);
      expect(ids("flex:1 1 100%")).toEqual(holder ? ["date"] : []);
      // No rule that shrinks the room around the pill may reach an element that holds the date, nor anything in a story.
      for (const [selector] of rules) {
        for (const el of hits(document, selector)) {
          expect(["mast", "page", "root", "outer", "story", "s-date", "s-empty", "s-wrap"]).not.toContain(el.id);
        }
      }
      for (const el of [...hits(document, rule("min-width:max-content")), ...hits(document, rule("flex:0 0 auto"))]) {
        expect(el.textContent).not.toContain(DATE_TEXT);
      }
    });
  }
});
