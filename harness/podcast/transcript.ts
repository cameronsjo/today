/**
 * Line timings for an episode's script from a transcription of its audio, the
 * WebVTT transcript built from them, and an accuracy check of the audio against
 * the script. The script's own words go in the transcript; the transcription
 * only says when each line was spoken.
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ScriptLine } from "./script";
import { numberWords, speakable } from "./tts";

/** One word as the transcriber heard it, with its time in seconds. */
export interface HeardWord {
  start: number;
  end: number;
  word: string;
}

/** A script line with the time it was spoken. */
export interface TimedLine extends ScriptLine {
  start: number;
  end: number;
}

export interface AccuracyReport {
  /** Script figures (as written) whose spoken words were not all heard. */
  numbersMissed: Array<{ line: number; figure: string }>;
  /** Runs of DROPPED_RUN_WORDS or more script words in a row that were not heard. */
  droppedRuns: Array<{ line: number; words: number }>;
  /** Share of script words heard, 0 to 1. */
  matchRatio: number;
}

/** About 125 MB of alignment table; ~5,000 tokens a side. */
export const MAX_ALIGN_CELLS = 25_000_000;
/** How far outside a line's time a figure may be heard and still count. */
const FIGURE_SLACK_SECONDS = 2;

/**
 * Transcribers split some figures into pieces ("1", ".5"; "5", ",000"); join a
 * piece that starts with a decimal point or thousands comma onto the word before. Pure.
 */
export function mergeFragments(words: HeardWord[]): HeardWord[] {
  const out: HeardWord[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    if (prev && /^[.,]\d/.test(w.word.trim()) && /\d$/.test(prev.word.trim())) {
      out[out.length - 1] = { start: prev.start, end: w.end, word: prev.word.trimEnd() + w.word.trim() };
    } else out.push(w);
  }
  return out;
}

/** Shortest cue, so a line the transcriber missed still shows. */
export const MIN_CUE_SECONDS = 0.5;
/** This many unheard script words in a row means a dropped or garbled stretch. */
export const DROPPED_RUN_WORDS = 8;

const ORDINAL_SUFFIX = /^(\d+)(?:st|nd|rd|th)$/;
const FIGURE = /^\d[\d,]*(?:\.\d+)?$/;
const ORDINAL_WORDS: Record<string, string> = { first: "one", second: "two", third: "three", fifth: "five", eighth: "eight", ninth: "nine", twelfth: "twelve" };

/** "seventh" → "seven", "twentieth" → "twenty": an ordinal and its number compare equal, since transcribers drop the suffix. Pure. */
function cardinal(word: string): string {
  if (ORDINAL_WORDS[word]) return ORDINAL_WORDS[word];
  if (/^\w+ieth$/.test(word)) return `${word.slice(0, -4)}y`;
  if (/^(?:four|six|seven|ten|eleven|\w+teen|hundred|thousand|million|billion)th$/.test(word)) return word.slice(0, -2);
  return word;
}

/**
 * One word of text as comparable tokens: lowercase letters and digits only,
 * figures spelled out, ordinals as their number, letters and digits split apart,
 * so "3.2" and "three point two", "7th" and "seven", "P256" and "P-256" meet.
 * Applied to both the script and what was heard. Pure.
 */
export function wordTokens(raw: string): string[] {
  const out: string[] = [];
  const spaced = raw.toLowerCase().replace(/%/g, " percent ").replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z]{3,})/g, "$1 $2");
  for (const piece of spaced.split(/[\s/–—-]+/)) {
    const bare = piece.replace(/^[^a-z0-9$]+|[^a-z0-9]+$/g, "");
    if (!bare) continue;
    const ord = bare.match(ORDINAL_SUFFIX);
    const spelled = ord ? numberWords(ord[1]) : FIGURE.test(bare) ? numberWords(bare) : cardinal(bare);
    for (const t of spelled.split(/[\s-]+/)) {
      const clean = t.replace(/[^a-z0-9]/g, "");
      if (clean) out.push(clean);
    }
  }
  return out;
}

interface ScriptToken {
  token: string;
  line: number;
  /** The script word it came from, and whether that word holds a figure. */
  word: string;
  figure: boolean;
}

function scriptTokens(lines: ScriptLine[]): ScriptToken[] {
  return lines.flatMap((l, line) =>
    speakable(l.text)
      .split(/\s+/)
      .flatMap((word) => wordTokens(word).map((token) => ({ token, line, word, figure: /\d/.test(word) }))),
  );
}

const MATCH = 2;
const MISMATCH = -1;
const GAP = -1;

/**
 * Needleman–Wunsch over tokens: for each script token, the index of the heard
 * token it lines up with, or -1 when it was not heard. Only equal tokens count
 * as heard. Pure.
 */
export function alignTokens(script: string[], heard: string[]): number[] {
  const n = script.length;
  const m = heard.length;
  // ~5 bytes a cell: an episode is ~1,300 × 1,300; a runaway transcription is refused, not allocated.
  if ((n + 1) * (m + 1) > MAX_ALIGN_CELLS) throw new Error(`Expected at most ${MAX_ALIGN_CELLS} alignment cells; got ${n} script × ${m} heard tokens`);
  const width = m + 1;
  const score = new Int32Array((n + 1) * width);
  // 0 diagonal, 1 up (script token unheard), 2 left (extra heard token).
  const move = new Uint8Array((n + 1) * width);
  for (let i = 1; i <= n; i++) {
    score[i * width] = i * GAP;
    move[i * width] = 1;
  }
  for (let j = 1; j <= m; j++) {
    score[j] = j * GAP;
    move[j] = 2;
  }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const diag = score[(i - 1) * width + j - 1] + (script[i - 1] === heard[j - 1] ? MATCH : MISMATCH);
      const up = score[(i - 1) * width + j] + GAP;
      const left = score[i * width + j - 1] + GAP;
      const best = Math.max(diag, up, left);
      score[i * width + j] = best;
      move[i * width + j] = best === diag ? 0 : best === up ? 1 : 2;
    }
  }
  const at = new Array<number>(n).fill(-1);
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const mv = move[i * width + j];
    if (i > 0 && j > 0 && mv === 0) {
      if (script[i - 1] === heard[j - 1]) at[i - 1] = j - 1;
      i--;
      j--;
    } else if (i > 0 && (mv === 1 || j === 0)) i--;
    else j--;
  }
  return at;
}

/**
 * Each script line with when it was spoken, plus the accuracy report. A line
 * none of whose words were heard sits between its neighbours; every cue lasts at
 * least MIN_CUE_SECONDS and none starts before the one before it. Pure.
 */
export function timeLines(lines: ScriptLine[], heardWords: HeardWord[], durationSeconds: number): { timed: TimedLine[]; report: AccuracyReport } {
  const script = scriptTokens(lines);
  const words = mergeFragments(heardWords);
  const heard = words.flatMap((w) => wordTokens(w.word).map((token) => ({ token, start: w.start, end: w.end })));
  const at = alignTokens(
    script.map((t) => t.token),
    heard.map((h) => h.token),
  );

  const spans: Array<{ start: number; end: number } | null> = lines.map(() => null);
  at.forEach((j, i) => {
    if (j < 0) return;
    const span = spans[script[i].line];
    const h = heard[j];
    spans[script[i].line] = span ? { start: Math.min(span.start, h.start), end: Math.max(span.end, h.end) } : { start: h.start, end: h.end };
  });

  // Lines nobody heard share the gap between the heard lines around them evenly.
  const timed: TimedLine[] = [];
  let floor = 0;
  for (let i = 0; i < lines.length; ) {
    const known = spans[i];
    if (known) {
      const start = Math.max(floor, known.start);
      const end = Math.min(durationSeconds, Math.max(known.end, start + MIN_CUE_SECONDS));
      timed.push({ ...lines[i], start, end: Math.max(end, start) });
      floor = Math.max(start, Math.min(end, known.end));
      i++;
      continue;
    }
    let k = i;
    while (k < lines.length && !spans[k]) k++;
    const gapEnd = Math.max(floor, k < lines.length ? (spans[k] as { start: number }).start : durationSeconds);
    const slice = (gapEnd - floor) / (k - i);
    for (let j = i; j < k; j++) {
      const start = floor + slice * (j - i);
      const end = Math.min(durationSeconds, Math.max(start + slice, start + MIN_CUE_SECONDS));
      timed.push({ ...lines[j], start, end: Math.max(end, start) });
    }
    floor = gapEnd;
    i = k;
  }

  const numbersMissed: AccuracyReport["numbersMissed"] = [];
  const seen = new Set<string>();
  const digitsOf = (s: string) => s.replace(/\D/g, "");
  script.forEach((t, i) => {
    if (!t.figure || at[i] >= 0) return;
    const key = `${t.line}:${t.word}`;
    if (seen.has(key)) return;
    // A transcriber writes some figures its own way ("321" for "3-2-1"); the same
    // digits heard while the line was spoken count as heard.
    const span = timed[t.line];
    const digits = digitsOf(t.word);
    const near = words.some((w) => w.end >= span.start - FIGURE_SLACK_SECONDS && w.start <= span.end + FIGURE_SLACK_SECONDS && digitsOf(w.word) === digits);
    if (digits && near) return;
    seen.add(key);
    numbersMissed.push({ line: t.line + 1, figure: t.word.replace(/[^\w.,%$-]/g, "") });
  });
  const droppedRuns: AccuracyReport["droppedRuns"] = [];
  for (let i = 0; i < at.length; ) {
    if (at[i] >= 0) {
      i++;
      continue;
    }
    let k = i;
    while (k < at.length && at[k] < 0) k++;
    if (k - i >= DROPPED_RUN_WORDS) droppedRuns.push({ line: script[i].line + 1, words: k - i });
    i = k;
  }
  const heardCount = at.filter((j) => j >= 0).length;
  return { timed, report: { numbersMissed, droppedRuns, matchRatio: script.length ? heardCount / script.length : 1 } };
}

/** "00:01:02.345". Pure. */
export function vttTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}

/**
 * Cue text from model-written script text: every line break and control
 * character becomes a space (a blank line would end the cue and start a new
 * block), "-->" can't appear, and &, <, > are escaped. Pure.
 */
export function cueText(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ")
    .replace(/-->/g, "->")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** The WebVTT transcript, one cue per line with a voice tag for its host. Pure. */
export function renderVtt(timed: TimedLine[]): string {
  const cues = timed.map((l, i) => `${i + 1}\n${vttTime(l.start)} --> ${vttTime(l.end)}\n<v ${l.speaker}>${cueText(l.text)}`);
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/** Days of scripts kept in the work dir for the transcript step. */
export const SCRIPT_KEEP_DAYS = 14;
const SCRIPT_FILE = /^(\d{4}-\d{2}-\d{2})\.script\.json$/;

/**
 * Keep today's spoken script where the transcript step can read it
 * (PODCAST_WORK_DIR, on the state volume, never published), written whole or
 * not at all, and drop scripts older than SCRIPT_KEEP_DAYS.
 */
export function saveScript(dir: string, date: string, lines: ScriptLine[], keepDays = SCRIPT_KEEP_DAYS): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${date}.script.json`);
  writeFileSync(`${path}.part`, JSON.stringify(lines));
  renameSync(`${path}.part`, path);
  const cutoff = new Date(Date.parse(`${date}T00:00:00Z`) - keepDays * 86_400_000).toISOString().slice(0, 10);
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    const d = name.match(SCRIPT_FILE)?.[1];
    if (d && d < cutoff) rmSync(join(dir, name), { force: true });
  }
  return path;
}
