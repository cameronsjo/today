import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ScriptLine } from "./script";
import { DROPPED_RUN_WORDS, MAX_ALIGN_CELLS, MIN_CUE_SECONDS, alignTokens, cueText, mergeFragments, renderVtt, saveScript, timeLines, vttTime, wordTokens, type HeardWord } from "./transcript";

const FIXTURES = join(import.meta.dir, "fixtures");
const script12_08: ScriptLine[] = await Bun.file(join(FIXTURES, "2026-12-08.script.json")).json();
const heard12_08: { duration: number; words: HeardWord[] } = await Bun.file(join(FIXTURES, "2026-12-08.whisper.json")).json();

test.each([
  ["3.2", ["three", "point", "two"]],
  ["three point two", ["three", "point", "two"]],
  ["15%", ["fifteen", "percent"]],
  ["December 7th,", ["december", "seven"]],
  ["seventh", ["seven"]],
  ["twentieth", ["twenty"]],
  ["P-256", ["p", "two", "hundred", "fifty", "six"]],
  ["P256.", ["p", "two", "hundred", "fifty", "six"]],
  ["Qwen4", ["qwen", "four"]],
  ["It's", ["its"]],
  ["5,000", ["five", "thousand"]],
])("wordTokens(%p) gives comparable tokens", (raw, tokens) => {
  expect(wordTokens(raw)).toEqual(tokens);
});

test("figure pieces a transcriber splits are joined back", () => {
  expect(mergeFragments([{ start: 1, end: 1.2, word: " 1" }, { start: 1.2, end: 1.5, word: ".5" }, { start: 1.5, end: 2, word: " thousand" }]).map((w) => w.word)).toEqual([" 1.5", " thousand"]);
});

test("alignment marks inserted, dropped and substituted words", () => {
  // script: a b c d e; heard: a x b d f e  → c unheard (dropped), d heard, e heard; x and f are extra.
  expect(alignTokens(["a", "b", "c", "d", "e"], ["a", "x", "b", "d", "f", "e"])).toEqual([0, 2, -1, 3, 5]);
  // A substitution is unheard, not matched.
  expect(alignTokens(["a", "b", "c"], ["a", "z", "c"])).toEqual([0, -1, 2]);
});

test("the 12-08 episode lines up with its script, with one figure the transcriber misheard", () => {
  const { timed, report } = timeLines(script12_08, heard12_08.words, heard12_08.duration);
  expect(timed).toHaveLength(script12_08.length);
  expect(timed[0].start).toBe(0);
  expect(timed.at(-1)!.end).toBeLessThanOrEqual(heard12_08.duration);
  for (let i = 1; i < timed.length; i++) expect(timed[i].start).toBeGreaterThanOrEqual(timed[i - 1].start);
  expect(report.matchRatio).toBeGreaterThan(0.95);
  expect(report.droppedRuns).toEqual([]);
  // "Transcribe 2" was heard as "transcribed-to".
  expect(report.numbersMissed).toEqual([{ line: 25, figure: "2" }]);
});

test("a figure changed in the script after the fact is flagged, and nothing else new is", () => {
  const changed = structuredClone(script12_08);
  changed[21] = { ...changed[21], text: changed[21].text.replace("27.5", "37.5") };
  expect(changed[21].text).toContain("37.5");
  const { report } = timeLines(changed, heard12_08.words, heard12_08.duration);
  expect(report.numbersMissed).toEqual([
    { line: 22, figure: "37.5" },
    { line: 25, figure: "2" },
  ]);
});

test("a stretch of the script that was never spoken is reported", () => {
  const extra = structuredClone(script12_08);
  extra.splice(10, 0, { speaker: "Ben", story: 1, text: "This whole sentence was never read aloud by anyone at any point today." });
  const { report, timed } = timeLines(extra, heard12_08.words, heard12_08.duration);
  expect(report.droppedRuns).toEqual([{ line: 11, words: 13 }]);
  expect(13).toBeGreaterThanOrEqual(DROPPED_RUN_WORDS);
  // The unheard line still gets a cue between its neighbours.
  expect(timed[10].start).toBeGreaterThanOrEqual(timed[9].start);
  expect(timed[10].end - timed[10].start).toBeGreaterThanOrEqual(MIN_CUE_SECONDS - 1e-9);
});

test("VTT cue text can't end a cue, open a block or smuggle markup", () => {
  expect(cueText("x\n\nSTYLE\n::cue{}")).toBe("x STYLE ::cue{}");
  expect(cueText("a\r--> b\u2028c")).toBe("a -&gt; b c");
  expect(cueText("<script>&")).toBe("&lt;script&gt;&amp;");
});

test("the VTT has one cue per line with the host's voice tag", () => {
  const vtt = renderVtt([
    { speaker: "Ada", story: null, text: "Good morning.", start: 0, end: 1.25 },
    { speaker: "Ben", story: 1, text: "A <b> tag.", start: 1.25, end: 61.5 },
  ]);
  expect(vtt).toBe("WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.250\n<v Ada>Good morning.\n\n2\n00:00:01.250 --> 00:01:01.500\n<v Ben>A &lt;b&gt; tag.\n");
  expect(vttTime(3725.0004)).toBe("01:02:05.000");
});

test("saveScript writes the day's script whole and drops ones past the keep window", () => {
  const dir = mkdtempSync(join(tmpdir(), "scripts-"));
  writeFileSync(join(dir, "2026-11-01.script.json"), "[]");
  writeFileSync(join(dir, "2026-12-01.script.json"), "[]");
  const path = saveScript(dir, "2026-12-08", [{ speaker: "Ada", story: null, text: "Hi." }]);
  expect(path).toBe(join(dir, "2026-12-08.script.json"));
  expect(readdirSync(dir).sort()).toEqual(["2026-12-01.script.json", "2026-12-08.script.json"]);
});

test("lines nobody heard share the gap between their heard neighbours evenly", () => {
  const lines: ScriptLine[] = [
    { speaker: "Ada", story: null, text: "alpha beta" },
    { speaker: "Ben", story: 1, text: "zzz yyy" },
    { speaker: "Ada", story: 1, text: "xxx www" },
    { speaker: "Ben", story: null, text: "gamma delta" },
  ];
  const heard: HeardWord[] = [
    { start: 0, end: 0.5, word: "alpha" }, { start: 0.5, end: 1, word: "beta" },
    { start: 5, end: 5.5, word: "gamma" }, { start: 5.5, end: 6, word: "delta" },
  ];
  const { timed } = timeLines(lines, heard, 7);
  expect(timed.map((l) => [l.start, l.end])).toEqual([[0, 1], [1, 3], [3, 5], [5, 6]]);
});

test("a runaway transcription is refused instead of allocating a huge table", () => {
  const side = Math.ceil(Math.sqrt(MAX_ALIGN_CELLS)) + 1;
  expect(() => alignTokens(new Array(side).fill("a"), new Array(side).fill("a"))).toThrow("alignment cells");
});
