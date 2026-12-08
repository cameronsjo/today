import { expect, test } from "bun:test";
import type { Message } from "@anthropic-ai/sdk/resources/messages/messages";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDate, makeEpisode, storeFilesToPrune } from "./podcast";
import { CLOSING_PAUSE_SECONDS, END_PAD_SECONDS } from "./podcast/audio";
import type { AudioStore } from "./podcast/store";
import type { Spawner } from "./podcast/audio";
import { parseEpisodeMeta } from "./podcast/feed";
import { renderSite } from "./render";
import type { ScriptClient, ScriptLine } from "./podcast/script";

const TSX = `import React from 'react';
export default function A() {
  return <main>
    <article data-story><h2 data-lead>Claude Code 2.1.3 ships</h2><p>Anthropic released Claude Code 2.1.3, per TLDR AI. <a href="https://example.com/a">source</a></p></article>
    <article data-story><h3>Gemini CLI raises limits</h3><p>Google raised Gemini CLI limits by 40%. <a href="https://example.com/b">source</a></p></article>
    <article data-story><h3>Traefik 3.5.1</h3><p>Traefik 3.5.1 fixes a header bug. <a href="https://example.com/c">source</a></p></article>
  </main>
}`;

const SCRIPT: ScriptLine[] = [
  { speaker: "Ada", story: null, text: "Good morning, this is The Context." },
  { speaker: "Ada", story: 1, text: "Anthropic released Claude Code 2.1.3, says TLDR AI." },
  { speaker: "Ben", story: 1, text: "So what changes for us?" },
  { speaker: "Ben", story: 2, text: "Google raised Gemini CLI limits by 40%." },
  { speaker: "Ada", story: 3, text: "And Traefik 3.5.1 fixes a header bug." },
  { speaker: "Ben", story: null, text: "That's the show." },
];

function fakeClient(lines: unknown, calls: unknown[] = []): ScriptClient {
  return {
    messages: {
      create: async (params) => {
        calls.push(params);
        return {
          id: "msg_test",
          type: "message",
          role: "assistant",
          model: params.model,
          content: [{ type: "tool_use", id: "toolu_test", name: "submit_script", input: { lines } }],
          stop_reason: "tool_use",
          stop_sequence: null,
          usage: { input_tokens: 100, output_tokens: 50 },
        } as unknown as Message;
      },
    },
  };
}

// Non-zero, so a test can tell speech from the silence the episode adds.
const ONE_SECOND_PCM = Buffer.alloc(24_000 * 2, 1);
const fakeGemini = (async () =>
  Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: ONE_SECOND_PCM.toString("base64") } }] } }] })) as unknown as typeof fetch;
let lastEncoderInput: Uint8Array = new Uint8Array();
const fakeFfmpeg: Spawner = async (_cmd, args, stdin) => {
  lastEncoderInput = stdin;
  writeFileSync(args[args.length - 1], "mp3 bytes");
  return { exitCode: 0, stderr: "" };
};

async function builtSite(): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), "episode-"));
  writeFileSync(join(dir, "index.html"), (await renderSite(TSX, new Date("2026-12-07T12:00:00Z"), {})).html);
  return dir;
}

const NOW = new Date(2026, 11, 7, 6, 5);

test("localDate is the container's local calendar day", () => {
  expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
});

test("makes the MP3 and its sidecar from the page, through every phase", async () => {
  const siteDir = await builtSite();
  const calls: unknown[] = [];
  const result = await makeEpisode({ siteDir, env: { GEMINI_API_KEY: "g" }, now: NOW, makeClient: () => fakeClient(SCRIPT, calls), fetchImpl: fakeGemini, spawn: fakeFfmpeg });
  expect(result).toEqual({ status: "made", date: "2026-12-07", mp3: join(siteDir, "podcast", "2026-12-07.mp3"), durationSeconds: 1 + CLOSING_PAUSE_SECONDS + 1 + END_PAD_SECONDS });
  expect(calls).toHaveLength(1);
  const sidecarPath = join(siteDir, "podcast", "2026-12-07.json");
  const meta = parseEpisodeMeta(readFileSync(sidecarPath, "utf-8"), sidecarPath);
  expect(meta.title).toBe("The Context · Monday, December 7");
  expect(meta.stories).toEqual([
    { headline: "Claude Code 2.1.3 ships", link: "https://example.com/a", summary: "Anthropic released Claude Code 2.1.3, per TLDR AI." },
    { headline: "Gemini CLI raises limits", link: "https://example.com/b", summary: "Google raised Gemini CLI limits by 40%." },
    { headline: "Traefik 3.5.1", link: "https://example.com/c", summary: "Traefik 3.5.1 fixes a header bug." },
  ]);
});

/** A store that records calls; HEAD on its public URLs answers from what was put. */
function fakeStore(options: { failPut?: boolean; files?: string[] } = {}) {
  const files = new Map<string, number>((options.files ?? []).map((f) => [f, 9]));
  const removed: string[] = [];
  const store: AudioStore = {
    label: "fake",
    publicUrl: (f) => `https://audio.example/${f}`,
    put: async (f, path) => {
      if (options.failPut) throw new Error("Expected the store to accept the upload; got HTTP 503");
      files.set(f, Bun.file(path).size);
    },
    list: async () => [...files.keys()],
    remove: async (f) => (removed.push(f), files.delete(f), undefined),
  };
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    if (init?.method === "HEAD") {
      const f = String(url).split("/").pop() ?? "";
      return files.has(f) ? new Response(null, { status: 200, headers: { "content-length": String(files.get(f)) } }) : new Response(null, { status: 404 });
    }
    return fakeGemini(url, init);
  }) as unknown as typeof fetch;
  return { store, files, removed, fetchImpl };
}

test("with an audio store the MP3 is uploaded, checked public, and kept out of the site", async () => {
  const siteDir = await builtSite();
  const { store, files, fetchImpl } = fakeStore();
  const result = await makeEpisode({ siteDir, env: { GEMINI_API_KEY: "[redacted: secret-named value]" }, now: NOW, makeClient: () => fakeClient(SCRIPT), fetchImpl, spawn: fakeFfmpeg, store });
  expect(result).toMatchObject({ status: "made", mp3: "https://audio.example/2026-12-07.mp3" });
  expect(files.get("2026-12-07.mp3")).toBe(9);
  const sidecarPath = join(siteDir, "podcast", "2026-12-07.json");
  const meta = parseEpisodeMeta(readFileSync(sidecarPath, "utf-8"), sidecarPath);
  expect([meta.url, meta.bytes]).toEqual(["https://audio.example/2026-12-07.mp3", 9]);
  expect(readdirSync(join(siteDir, "podcast"))).toEqual(["2026-12-07.json"]);
});

test("a failed upload fails the run and leaves no audio or sidecar in the site", async () => {
  const siteDir = await builtSite();
  const { store, fetchImpl } = fakeStore({ failPut: true });
  await expect(
    makeEpisode({ siteDir, env: { GEMINI_API_KEY: "[redacted: secret-named value]" }, now: NOW, makeClient: () => fakeClient(SCRIPT), fetchImpl, spawn: fakeFfmpeg, store }),
  ).rejects.toThrow("HTTP 503");
  expect(readdirSync(join(siteDir, "podcast"))).toEqual([]);
});

test("after storing, files older than the feed's window are removed from the store", async () => {
  const siteDir = await builtSite();
  mkdirSync(join(siteDir, "podcast"));
  for (const d of ["2026-12-04", "2026-12-05", "2026-12-06"]) {
    writeFileSync(join(siteDir, "podcast", `${d}.json`), JSON.stringify({ date: d, file: `${d}.mp3`, title: "t", durationSeconds: 1, publishedAt: "2026-12-05T12:00:00Z", stories: [], url: `https://audio.example/${d}.mp3`, bytes: 9 }));
  }
  const { store, removed, fetchImpl } = fakeStore({ files: ["2026-12-01.mp3", "2026-12-04.mp3", "2026-12-05.mp3", "2026-12-06.mp3"] });
  await makeEpisode({ siteDir, env: { GEMINI_API_KEY: "[redacted: secret-named value]", PODCAST_KEEP: "2" }, now: NOW, makeClient: () => fakeClient(SCRIPT), fetchImpl, spawn: fakeFfmpeg, store });
  // Feed keeps 12-06 and 12-07; the store keeps one more (12-05), which the live feed still lists until today's publish.
  expect(removed).toEqual(["2026-12-01.mp3", "2026-12-04.mp3"]);
});

test("a stored file that fails its public check is taken back down", async () => {
  const siteDir = await builtSite();
  const { store, files, removed } = fakeStore();
  const notPublic = (async (url: string, init?: RequestInit) => (init?.method === "HEAD" ? new Response(null, { status: 409 }) : fakeGemini(url, init))) as unknown as typeof fetch;
  await expect(
    makeEpisode({ siteDir, env: { GEMINI_API_KEY: "[redacted: secret-named value]" }, now: NOW, makeClient: () => fakeClient(SCRIPT), fetchImpl: notPublic, spawn: fakeFfmpeg, store }),
  ).rejects.toThrow("got HTTP 409");
  expect(removed).toEqual(["2026-12-07.mp3"]);
  expect(files.size).toBe(0);
  expect(readdirSync(join(siteDir, "podcast"))).toEqual([]);
});

test("storeFilesToPrune keeps one more than the feed, and never prunes without that full window", () => {
  const files = ["2026-12-01.mp3", "2026-12-05.mp3", "2026-12-06.mp3", "2026-12-07.mp3"];
  expect(storeFilesToPrune(files, ["2026-12-06", "2026-12-07"], 2)).toEqual([]);
  expect(storeFilesToPrune(files, ["2026-12-05", "2026-12-06", "2026-12-07"], 2)).toEqual(["2026-12-01.mp3"]);
});

test("without GEMINI_API_KEY it skips before reading anything or calling anyone", async () => {
  let made = 0;
  const result = await makeEpisode({ siteDir: "/nonexistent", env: {}, now: NOW, makeClient: () => (made++, fakeClient(SCRIPT)) });
  expect(result).toEqual({ status: "skipped", reason: "GEMINI_API_KEY is not set" });
  expect(made).toBe(0);
});

test("a script that invents facts fails the run and writes nothing", async () => {
  const siteDir = await builtSite();
  const invented = SCRIPT.map((l) => (l.story ? { ...l, text: "Version 9.9.9 is out." } : l));
  await expect(
    makeEpisode({ siteDir, env: { GEMINI_API_KEY: "g" }, now: NOW, makeClient: () => fakeClient(invented), fetchImpl: fakeGemini, spawn: fakeFfmpeg }),
  ).rejects.toThrow("Grounding check skipped today's episode: 4 of 6 lines (67%) failed the grounding check");
  expect(existsSync(join(siteDir, "podcast"))).toBe(false);
});

test("an ffmpeg failure removes the partial MP3 and writes no sidecar", async () => {
  const siteDir = await builtSite();
  const failing: Spawner = async (_cmd, args) => {
    writeFileSync(args[args.length - 1], "partial");
    return { exitCode: 1, stderr: "boom" };
  };
  await expect(
    makeEpisode({ siteDir, env: { GEMINI_API_KEY: "g" }, now: NOW, makeClient: () => fakeClient(SCRIPT), fetchImpl: fakeGemini, spawn: failing }),
  ).rejects.toThrow("ffmpeg exited 1");
  expect(existsSync(join(siteDir, "podcast", "2026-12-07.mp3"))).toBe(false);
  expect(existsSync(join(siteDir, "podcast", "2026-12-07.json"))).toBe(false);
});

test("a page with too few stories fails before any paid call", async () => {
  const siteDir = mkdtempSync(join(tmpdir(), "episode-thin-"));
  writeFileSync(join(siteDir, "index.html"), "<div id=root><article data-story><a href='x'>one</a></article></div>");
  let made = 0;
  await expect(makeEpisode({ siteDir, env: { GEMINI_API_KEY: "g" }, now: NOW, makeClient: () => (made++, fakeClient(SCRIPT)) })).rejects.toThrow(
    "Expected at least 3 stories marked data-story",
  );
  expect(made).toBe(0);
});

test("a script with a close and sign-off voices each separately, with a pause before each and silence after", async () => {
  const siteDir = await builtSite();
  const withClose: ScriptLine[] = [
    ...SCRIPT.slice(0, 4),
    { speaker: "Ada", story: null, text: "Before you go, a few things worth doing today." },
    { speaker: "Ada", story: 3, text: "If you run Traefik, take the header fix." },
    { speaker: "Ben", story: null, text: "See you tomorrow." },
  ];
  const sent: string[] = [];
  const countingGemini = (async (url: string, init: RequestInit) => (sent.push(String(init.body)), fakeGemini(url, init))) as unknown as typeof fetch;
  const result = await makeEpisode({ siteDir, env: { GEMINI_API_KEY: "k" }, now: NOW, makeClient: () => fakeClient(withClose), fetchImpl: countingGemini, spawn: fakeFfmpeg });
  expect(sent).toHaveLength(3);
  expect(sent.some((b) => b.includes("Before you go") && !b.includes("Good morning") && !b.includes("See you"))).toBe(true);
  expect(sent.some((b) => b.includes("See you tomorrow") && !b.includes("Traefik"))).toBe(true);
  expect(result).toMatchObject({ status: "made", durationSeconds: 1 + CLOSING_PAUSE_SECONDS + 1 + CLOSING_PAUSE_SECONDS + 1 + END_PAD_SECONDS });
  // The encoder gets the episode ending on silence, not on the last word.
  const tail = lastEncoderInput.subarray(lastEncoderInput.length - END_PAD_SECONDS * 24_000 * 2);
  expect(tail.length).toBe(END_PAD_SECONDS * 24_000 * 2);
  expect(tail.every((b) => b === 0)).toBe(true);
});

test("the spoken script is saved to PODCAST_WORK_DIR for the transcript step", async () => {
  const siteDir = await builtSite();
  const workDir = mkdtempSync(join(tmpdir(), "work-"));
  await makeEpisode({ siteDir, env: { GEMINI_API_KEY: "k", PODCAST_WORK_DIR: workDir }, now: NOW, makeClient: () => fakeClient(SCRIPT), fetchImpl: fakeGemini, spawn: fakeFfmpeg });
  const saved = JSON.parse(readFileSync(join(workDir, "2026-12-07.script.json"), "utf-8"));
  expect(saved.map((l: ScriptLine) => l.text)).toEqual(SCRIPT.map((l) => l.text));
});

test("making today's episode removes a transcript left from an earlier run today", async () => {
  const siteDir = await builtSite();
  mkdirSync(join(siteDir, "podcast"), { recursive: true });
  writeFileSync(join(siteDir, "podcast", "2026-12-07.vtt"), "WEBVTT\n\nold");
  writeFileSync(join(siteDir, "podcast", "2026-12-06.vtt"), "WEBVTT\n\nyesterday");
  await makeEpisode({ siteDir, env: { GEMINI_API_KEY: "k" }, now: NOW, makeClient: () => fakeClient(SCRIPT), fetchImpl: fakeGemini, spawn: fakeFfmpeg });
  expect(existsSync(join(siteDir, "podcast", "2026-12-07.vtt"))).toBe(false);
  expect(existsSync(join(siteDir, "podcast", "2026-12-06.vtt"))).toBe(true);
});
