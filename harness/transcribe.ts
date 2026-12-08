/**
 * Today's episode transcript: after the episode is live, send its MP3 to a
 * Whisper-compatible server (TRANSCRIBE_BASE_URL, OpenAI-style
 * /v1/audio/transcriptions with word timestamps), line the heard words up with
 * the script podcast.ts saved in PODCAST_WORK_DIR, and write
 * site/podcast/<date>.vtt. The same alignment checks the audio against the
 * script: figures that were not heard and long unheard stretches are logged and
 * sent to NOTIFY_URL.
 *
 * Exit 0: a transcript was written and entrypoint.sh publishes again. Exit 3
 * (EXIT_SKIPPED): no transcriber configured, or no episode today. Exit 1: a
 * failure, named by stage; the episode is already live without a transcript.
 *
 * Run: bun harness/transcribe.ts <site-dir>     (entrypoint.sh does, after the episode publishes)
 */
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { notify } from "./notify";
import { episodeDate } from "./podcast";
import { parseEpisodeMeta } from "./podcast/feed";
import { parseScriptLines } from "./podcast/script";
import { type AccuracyReport, type HeardWord, renderVtt, timeLines } from "./podcast/transcript";

export const EXIT_SKIPPED = 3;
export const DEFAULT_TRANSCRIBE_MODEL = "Systran/faster-whisper-small";
/** One request; 8 minutes took 78 s on the home server (2026-12-08). entrypoint.sh's limit is the backstop. */
const TRANSCRIBE_TIMEOUT_MS = 240_000;
const FETCH_TIMEOUT_MS = 60_000;

export type Stage = "sidecar" | "script" | "fetch" | "transcribe" | "align" | "vtt-write";

export class StageError extends Error {
  constructor(
    readonly stage: Stage,
    message: string,
  ) {
    super(message);
  }
}

async function at<T>(stage: Stage, work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof StageError) throw err;
    throw new StageError(stage, (err as Error).message);
  }
}

/** The transcriber's reply, checked. Pure. */
export function parseTranscription(body: unknown): { duration: number | null; words: HeardWord[] } {
  const b = body as { duration?: unknown; words?: unknown } | null;
  if (!b || !Array.isArray(b.words)) throw new Error(`Expected a verbose_json reply with a words array; got ${JSON.stringify(body)?.slice(0, 200)}`);
  const words = b.words.flatMap((w: { start?: unknown; end?: unknown; word?: unknown }) =>
    typeof w?.start === "number" && typeof w?.end === "number" && typeof w?.word === "string" ? [{ start: w.start, end: w.end, word: w.word }] : [],
  );
  if (!words.length) throw new Error("Expected word timestamps in the reply; got none (is timestamp_granularities[]=word supported?)");
  return { duration: typeof b.duration === "number" ? b.duration : null, words };
}

/**
 * One line about the check. For the log, with each missed figure as written;
 * for a notification (figures: false), counts and line numbers only, never script text. Pure.
 */
export function accuracySummary(r: AccuracyReport, options: { figures?: boolean } = {}): string {
  const figures = options.figures ?? true;
  const nums = r.numbersMissed.map((n) => (figures ? `line ${n.line} "${n.figure}"` : `line ${n.line}`)).join(", ");
  const runs = r.droppedRuns.map((d) => `line ${d.line} (${d.words} words)`).join(", ");
  return `${r.numbersMissed.length} figures not heard${nums ? ` (${nums})` : ""}, ${r.droppedRuns.length} unheard stretches${runs ? ` (${runs})` : ""}, ${(r.matchRatio * 100).toFixed(1)}% of words heard`;
}

export interface TranscribeDeps {
  siteDir: string;
  env: Record<string, string | undefined>;
  now: Date;
  fetchImpl?: typeof fetch;
}

export type TranscribeResult = { status: "skipped"; reason: string } | { status: "made"; vtt: string; report: AccuracyReport };

export async function makeTranscript(deps: TranscribeDeps): Promise<TranscribeResult> {
  const { siteDir, env, now, fetchImpl = fetch } = deps;
  const base = env.TRANSCRIBE_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base) return { status: "skipped", reason: "TRANSCRIBE_BASE_URL is not set" };
  const workDir = env.PODCAST_WORK_DIR?.trim();
  if (!workDir) return { status: "skipped", reason: "PODCAST_WORK_DIR is not set" };
  const date = episodeDate(env, now);
  const dir = join(siteDir, "podcast");
  const sidecarPath = join(dir, `${date}.json`);
  if (!existsSync(sidecarPath)) return { status: "skipped", reason: `no episode today (${sidecarPath})` };
  const started = Date.now();

  const meta = await at("sidecar", () => parseEpisodeMeta(readFileSync(sidecarPath, "utf-8"), sidecarPath));
  const lines = await at("script", () => parseScriptLines({ lines: JSON.parse(readFileSync(join(workDir, `${date}.script.json`), "utf-8")) }));
  const audio = await at("fetch", async () => {
    if (!meta.url) return new Blob([readFileSync(join(dir, meta.file))], { type: "audio/mpeg" });
    const res = await fetchImpl(meta.url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Expected the episode at ${meta.url}; got HTTP ${res.status}`);
    return new Blob([await res.arrayBuffer()], { type: "audio/mpeg" });
  });
  const heard = await at("transcribe", async () => {
    const form = new FormData();
    form.append("file", audio, meta.file);
    form.append("model", env.TRANSCRIBE_MODEL?.trim() || DEFAULT_TRANSCRIBE_MODEL);
    form.append("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "word");
    form.append("language", "en");
    console.log(`[transcribe] Attempting transcription. Server: ${new URL(base).host}, audio bytes: ${audio.size}`);
    const res = await fetchImpl(`${base}/v1/audio/transcriptions`, { method: "POST", body: form, signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS) });
    const text = await res.text();
    if (!res.ok) throw new Error(`Expected HTTP 200 from the transcriber; got ${res.status}: ${text.slice(0, 200)}`);
    return parseTranscription(JSON.parse(text));
  });
  const { timed, report } = await at("align", () => timeLines(lines, heard.words, heard.duration ?? meta.durationSeconds));
  const vtt = join(dir, `${date}.vtt`);
  await at("vtt-write", () => {
    writeFileSync(`${vtt}.part`, renderVtt(timed));
    renameSync(`${vtt}.part`, vtt);
  });
  console.log(`[transcribe] Wrote the transcript. Path: ${vtt}, lines: ${timed.length}, words heard: ${heard.words.length}, seconds: ${((Date.now() - started) / 1000).toFixed(0)}`);
  console.log(`[transcribe] accuracy: ${accuracySummary(report)}`);
  if (report.numbersMissed.length || report.droppedRuns.length) {
    await notify(`The Context ${date}: the audio may not match the script`, `${accuracySummary(report, { figures: false })}. The run log has the figures.`, env, fetchImpl);
  }
  return { status: "made", vtt, report };
}

if (import.meta.main) {
  const siteDir = process.argv[2];
  if (!siteDir) throw new Error("usage: bun harness/transcribe.ts <site-dir>");
  const started = Date.now();
  try {
    const result = await makeTranscript({ siteDir, env: process.env, now: new Date() });
    if (result.status === "skipped") {
      console.log(`[transcribe] Skipped: ${result.reason}`);
      process.exit(EXIT_SKIPPED);
    }
  } catch (err) {
    const stage = err instanceof StageError ? err.stage : "unknown";
    const limit = process.env.TRANSCRIBE_TIME_LIMIT ?? "unknown";
    const message = `failed at ${stage} after ${((Date.now() - started) / 1000).toFixed(0)}s (step limit ${limit}): ${(err as Error).message}`;
    console.error(`[transcribe] ${message}; today's episode is live without a transcript`);
    rmSync(join(siteDir, "podcast", `${episodeDate(process.env, new Date())}.vtt.part`), { force: true });
    await notify("The Context: today's transcript failed; the episode is live", message);
    process.exit(1);
  }
}
