/**
 * The grounding check: every fact the script says must be on today's page.
 * The model writes the script from the edition alone, but nothing stops it from
 * remembering a version number or a name from elsewhere, and a confident voice
 * reading a wrong version is worse than no episode. Lines that fail are dropped;
 * an episode that loses too much is skipped.
 *
 * The check is deliberately mechanical: numbers must appear in that story's own
 * text, capitalized names (a sentence's first word included, unless it is a
 * common opener) anywhere on the page. It misses a wrong claim built
 * from right words, but it catches the invented specifics that do the damage.
 */
import type { Edition } from "./edition";
import { HOSTS, type ScriptLine } from "./script";

/** Skip the episode when more than this share of lines fail the check. */
export const MAX_DROPPED_SHARE = 0.2;
/** Skip the episode when fewer stories than this are still covered. */
export const MIN_STORIES = 3;

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Capitalized words any line may say: the hosts, the calendar, and "I". */
const ALLOWED_NAMES = new Set([...HOSTS, ...WEEKDAYS, ...MONTHS, "I"].map((w) => w.toLowerCase()));
/**
 * Capitalized only because they start a sentence: everyday openers a host says.
 * Any other sentence-initial capitalized word is checked like a name, since a
 * line that opens "Google shipped…" is exactly where an invented name hides.
 * Words are matched before an apostrophe ("Let's" is "let").
 */
const COMMON_OPENERS = new Set(
  (
    "a an the and but or so yet also plus then now next first second third finally meanwhile today tonight tomorrow yesterday " +
    "this that these those it there here they we you he she what which who why how when where if yes yeah no okay ok right sure " +
    "exactly well oh wow good great welcome thanks thank hello hi morning let don doesn isn won can one two another other both all " +
    "some most many more still just even only in on at for from with by after before over under according as to of not speaking " +
    "turning moving bottom big quick last done honestly basically worth meaning short long see stay talk catch tune keep take have " +
    "look think makes sounds agreed true fair interesting definitely absolutely indeed totally nice cool fun funny strange odd wild " +
    "anyway though although because since while until unless once every each any nothing everything something someone nobody " +
    "everyone anyone anybody anything people folks researchers users developers engineers teams companies there's who's my our your their his her its " +
    "is are was were will would could should might may must do does did has had be been being get got go going come coming " +
    "remember imagine consider note notably importantly interestingly apparently reportedly unfortunately luckily hopefully " +
    "speaking until again almost already always never often sometimes usually maybe perhaps probably clearly certainly " +
    // Segment transitions ("Alright, on to security."), which carry no story.
    "alright switching shifting onto up back lastly rounding wrapping quickly elsewhere"
  ).split(" "),
);
/** -ly words of five letters or more: with punctuation after them, sentence-opening adverbs the list can't enumerate. */
const ADVERB = /^\p{L}{3,}ly$/u;
/** The show's name may be said anywhere; it is removed before the name check. */
const SHOW_NAME = /\bThe Context\b/g;

/** Digits with dots or commas between them: 2.1.3, 40, 1,200, 3.5 (from $3.5M or 3.5%). */
const NUMBER = /\d+(?:[.,]\d+)*/g;
/** A word: letters and digits, with inner apostrophes, hyphens, dots and ampersands. */
const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’\-.&]*/gu;
/** What may sit between the end of one sentence and the first word of the next. */
const OPENERS = /[\s"“'‘(\[]+$/;
const SENTENCE_END = /[.!?:]$/;

export interface DroppedLine {
  line: ScriptLine;
  reason: string;
}

export interface GroundResult {
  kept: ScriptLine[];
  dropped: DroppedLine[];
  skip: boolean;
  reason?: string;
}

export interface GroundOptions {
  /** The episode date (YYYY-MM-DD); its numbers are allowed in intro and outro lines. */
  date?: string;
}

/** Number tokens, commas removed so 1,200 and 1200 match. */
export function numberTokens(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((n) => n.replace(/,/g, ""));
}

const isCapitalized = (w: string) => /^\p{Lu}/u.test(w);

/** Capitalized words, possessives and trailing dots removed; a sentence's first word counts unless it is a common opener. */
export function properNouns(text: string): string[] {
  const cleaned = text.replace(SHOW_NAME, " ");
  const found: string[] = [];
  for (const match of cleaned.matchAll(WORD)) {
    const before = cleaned.slice(0, match.index).replace(OPENERS, "");
    const word = match[0].split(/['’]/)[0].replace(/[.\-&]+$/, "");
    const startsSentence = before === "" || SENTENCE_END.test(before);
    // A sentence-opening adverb set off by punctuation ("Partly.", "Notably,") is not a name;
    // "Kelly said" or "Italy fined" is, so those stay checked.
    const setOff = /^\s*[,.!?:;—–…-]/.test(cleaned.slice((match.index ?? 0) + match[0].replace(/\.+$/, "").length));
    if (startsSentence && (COMMON_OPENERS.has(word.toLowerCase()) || (ADVERB.test(word) && setOff))) continue;
    // "Claude-powered" or "GPT-5": each capitalized part is a name to check.
    for (const part of word.split(/[-–]/)) if (part && isCapitalized(part)) found.push(part);
  }
  return found;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Names this long may be followed by a digit on the page ("Qwen" said aloud, "Qwen4-35B-A3B" written);
 * shorter ones ("Go", "V") may not. A short model name said bare ("Phi" for "Phi4") is dropped: the check
 * fails closed there.
 */
const DIGIT_SUFFIX_MIN_CHARS = 4;
const onPage = (name: string, fullText: string) => {
  const after = name.length >= DIGIT_SUFFIX_MIN_CHARS ? "(?!\\p{L})" : "(?![\\p{L}\\p{N}])";
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}${after}`, "iu").test(fullText);
};

/** The day's own numbers (2026, 12, 07, 7), which an intro may say. */
function dateNumbers(date: string | undefined): Set<string> {
  if (!date) return new Set();
  const parts = numberTokens(date.replace(/-/g, " "));
  return new Set([...parts, ...parts.map((p) => String(Number(p)))]);
}

/** Why a line fails the check, or null when it passes. Pure. */
export function lineProblem(line: ScriptLine, edition: Edition, options: GroundOptions = {}): string | null {
  const names = properNouns(line.text).filter((n) => !ALLOWED_NAMES.has(n.toLowerCase()));
  if (line.story === null) {
    const allowed = dateNumbers(options.date);
    const number = numberTokens(line.text).find((n) => !allowed.has(n));
    if (number) return `intro/outro line says the number "${number}", which is not the episode date`;
    if (names.length) return `intro/outro line names "${names[0]}"; only the hosts, the show and the date are allowed there`;
    return null;
  }
  const story = edition.stories.find((s) => s.index === line.story);
  if (!story) return `story ${line.story} is not on the page (it has ${edition.stories.length})`;
  // "05" on the page and "5th" said aloud are the same day.
  const storyNumbers = new Set(numberTokens(story.text).flatMap((n) => (/^0\d+$/.test(n) ? [n, String(Number(n))] : [n])));
  const number = numberTokens(line.text).find((n) => !storyNumbers.has(n));
  if (number) return `number "${number}" is not in story ${story.index}'s text`;
  const name = names.find((n) => !onPage(n, edition.fullText));
  if (name) return `name "${name}" does not appear on the page`;
  return null;
}

/** Keep the lines whose facts are on the page; decide whether what's left is still an episode. Pure. */
export function groundScript(lines: ScriptLine[], edition: Edition, options: GroundOptions = {}): GroundResult {
  const kept: ScriptLine[] = [];
  const dropped: DroppedLine[] = [];
  for (const line of lines) {
    const reason = lineProblem(line, edition, options);
    if (reason) dropped.push({ line, reason });
    else kept.push(line);
  }
  if (!lines.length) return { kept, dropped, skip: true, reason: "the script has no lines" };
  const failed = dropped.length;
  const share = failed / lines.length;
  if (share > MAX_DROPPED_SHARE) {
    return {
      kept,
      dropped,
      skip: true,
      reason: `${failed} of ${lines.length} lines (${Math.round(share * 100)}%) failed the grounding check; the limit is ${MAX_DROPPED_SHARE * 100}%`,
    };
  }
  // A question whose answer was just dropped would be left hanging on air
  // ("Is that still live?" and then the next story), so it goes too. It is not
  // a grounding failure, so it does not count toward the share above.
  // Walked from the end, so a question answered only by another dropped question goes too.
  const droppedSet = new Set(dropped.map((d) => d.line));
  for (let i = lines.length - 2; i >= 0; i--) {
    const q = lines[i];
    if (!droppedSet.has(q) && /\?["”’')]*$/.test(q.text.trimEnd()) && droppedSet.has(lines[i + 1]) && lines[i + 1].speaker !== q.speaker && lines[i + 1].story === q.story) {
      droppedSet.add(q);
      kept.splice(kept.indexOf(q), 1);
      dropped.push({ line: q, reason: "the answer to this question failed the grounding check" });
    }
  }
  const covered = new Set(kept.flatMap((l) => (l.story === null ? [] : [l.story]))).size;
  if (covered < MIN_STORIES) {
    return { kept, dropped, skip: true, reason: `only ${covered} stories are still covered after the grounding check; at least ${MIN_STORIES} are needed` };
  }
  return { kept, dropped, skip: false };
}
