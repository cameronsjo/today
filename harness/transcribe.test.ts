import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { episodeDate } from "./podcast";
import { StageError, accuracySummary, makeTranscript, parseTranscription } from "./transcribe";

const FIXTURES = join(import.meta.dir, "podcast", "fixtures");
const NOW = new Date(2026, 11, 8, 5, 20);

function setup(): { siteDir: string; workDir: string } {
  const siteDir = mkdtempSync(join(tmpdir(), "transcribe-site-"));
  const workDir = mkdtempSync(join(tmpdir(), "transcribe-work-"));
  mkdirSync(join(siteDir, "podcast"));
  writeFileSync(
    join(siteDir, "podcast", "2026-12-08.json"),
    JSON.stringify({ date: "2026-12-08", file: "2026-12-08.mp3", title: "t", durationSeconds: 482, publishedAt: "2026-12-08T11:20:00Z", stories: [], url: "https://audio.example/2026-12-08.mp3", bytes: 9 }),
  );
  writeFileSync(join(workDir, "2026-12-08.script.json"), readFileSync(join(FIXTURES, "2026-12-08.script.json")));
  return { siteDir, workDir };
}

function fakes(transcriber: () => Response) {
  const calls: Array<{ url: string; method: string }> = [];
  const bodies: string[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET" });
    if (typeof init?.body === "string") bodies.push(init.body);
    if (url.startsWith("https://audio.example/")) return new Response(new Uint8Array([1, 2, 3]));
    if (url.includes("/v1/audio/transcriptions")) return transcriber();
    return new Response(null, { status: 204 }); // the notification
  }) as unknown as typeof fetch;
  return { calls, fetchImpl, bodies };
}

const whisper = () => new Response(readFileSync(join(FIXTURES, "2026-12-08.whisper.json")));

test("writes today's VTT from the script and the heard words, and reports the one misheard figure", async () => {
  const { siteDir, workDir } = setup();
  const { calls, fetchImpl, bodies } = fakes(whisper);
  const env = { TRANSCRIBE_BASE_URL: "http://speaches:8000/", PODCAST_WORK_DIR: workDir, NOTIFY_URL: "https://inbox.example/hook" };
  const result = await makeTranscript({ siteDir, env, now: NOW, fetchImpl });
  expect(result.status).toBe("made");
  const vtt = readFileSync(join(siteDir, "podcast", "2026-12-08.vtt"), "utf-8");
  expect(vtt.startsWith("WEBVTT\n\n1\n00:00:00.000 --> ")).toBe(true);
  expect(vtt).toContain("<v Ben>Thanks for listening, and we'll see you tomorrow.");
  expect(existsSync(join(siteDir, "podcast", "2026-12-08.vtt.part"))).toBe(false);
  expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
    "GET https://audio.example/2026-12-08.mp3",
    "POST http://speaches:8000/v1/audio/transcriptions",
    "POST https://inbox.example/hook",
  ]);
  // The notification says where, not what: no figure or script text leaves.
  expect(bodies.at(-1)).toBe("1 figures not heard (line 25), 0 unheard stretches, 98.0% of words heard. The run log has the figures.");
});

test("skips quietly with no transcriber, no work dir, or no episode today", async () => {
  const { siteDir, workDir } = setup();
  const { fetchImpl } = fakes(whisper);
  expect((await makeTranscript({ siteDir, env: { PODCAST_WORK_DIR: workDir }, now: NOW, fetchImpl })).status).toBe("skipped");
  expect((await makeTranscript({ siteDir, env: { TRANSCRIBE_BASE_URL: "http://s" }, now: NOW, fetchImpl })).status).toBe("skipped");
  expect((await makeTranscript({ siteDir, env: { TRANSCRIBE_BASE_URL: "http://s", PODCAST_WORK_DIR: workDir }, now: new Date(2026, 11, 9, 5), fetchImpl })).status).toBe("skipped");
  // A run that crossed midnight keeps the date entrypoint.sh took before the podcast ran.
  expect((await makeTranscript({ siteDir, env: { TRANSCRIBE_BASE_URL: "http://s", PODCAST_WORK_DIR: workDir, EPISODE_DATE: "2026-12-08" }, now: new Date(2026, 11, 9, 0, 5), fetchImpl })).status).toBe("made");
});

test("a failure names its stage and writes no transcript", async () => {
  const { siteDir, workDir } = setup();
  const env = { TRANSCRIBE_BASE_URL: "http://speaches:8000", PODCAST_WORK_DIR: workDir };
  const down = fakes(() => new Response("model not loaded", { status: 503 }));
  const err = await makeTranscript({ siteDir, env, now: NOW, fetchImpl: down.fetchImpl }).catch((e) => e);
  expect(err).toBeInstanceOf(StageError);
  expect((err as StageError).stage).toBe("transcribe");
  expect((err as Error).message).toContain("503");
  expect(existsSync(join(siteDir, "podcast", "2026-12-08.vtt"))).toBe(false);

  writeFileSync(join(workDir, "2026-12-08.script.json"), "not json");
  const err2 = await makeTranscript({ siteDir, env, now: NOW, fetchImpl: fakes(whisper).fetchImpl }).catch((e) => e);
  expect((err2 as StageError).stage).toBe("script");
});

test("EPISODE_DATE wins over the clock only when it is a plain date", () => {
  const now = new Date(2026, 11, 9, 0, 5);
  expect(episodeDate({ EPISODE_DATE: "2026-12-08" }, now)).toBe("2026-12-08");
  expect(episodeDate({ EPISODE_DATE: "../../etc" }, now)).toBe("2026-12-09");
  expect(episodeDate({}, now)).toBe("2026-12-09");
});

test("a reply without word timestamps is refused", () => {
  expect(() => parseTranscription({ text: "hi", segments: [] })).toThrow("words array");
  expect(() => parseTranscription({ words: [{ word: "hi" }] })).toThrow("word timestamps");
});

test("the accuracy summary names figures for the log, and only line numbers for a notification", () => {
  const r = { numbersMissed: [{ line: 22, figure: "37.5" }], droppedRuns: [{ line: 11, words: 13 }], matchRatio: 0.97 };
  expect(accuracySummary(r)).toBe('1 figures not heard (line 22 "37.5"), 1 unheard stretches (line 11 (13 words)), 97.0% of words heard');
  expect(accuracySummary(r, { figures: false })).toBe("1 figures not heard (line 22), 1 unheard stretches (line 11 (13 words)), 97.0% of words heard");
});
