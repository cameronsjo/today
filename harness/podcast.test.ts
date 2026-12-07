import { expect, test } from "bun:test";
import type { Message } from "@anthropic-ai/sdk/resources/messages/messages";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDate, makeEpisode } from "./podcast";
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

const ONE_SECOND_PCM = Buffer.alloc(24_000 * 2);
const fakeGemini = (async () =>
  Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: ONE_SECOND_PCM.toString("base64") } }] } }] })) as unknown as typeof fetch;
const fakeFfmpeg: Spawner = async (_cmd, args) => {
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
  expect(result).toEqual({ status: "made", date: "2026-12-07", mp3: join(siteDir, "podcast", "2026-12-07.mp3"), durationSeconds: 1 });
  expect(calls).toHaveLength(1);
  const sidecarPath = join(siteDir, "podcast", "2026-12-07.json");
  const meta = parseEpisodeMeta(readFileSync(sidecarPath, "utf-8"), sidecarPath);
  expect(meta.title).toBe("The Context · Monday, December 7");
  expect(meta.stories).toEqual([
    { headline: "Claude Code 2.1.3 ships", link: "https://example.com/a" },
    { headline: "Gemini CLI raises limits", link: "https://example.com/b" },
    { headline: "Traefik 3.5.1", link: "https://example.com/c" },
  ]);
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
