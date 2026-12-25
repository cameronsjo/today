/**
 * Read today's edition back out of the rendered page, for the podcast script.
 * Every story on the page has a data-story outer element whose first link is
 * its source (see hosted/instructions.md), so the page itself is the contract.
 */
import { parseHTML } from "linkedom";

export interface EditionStory {
  /** 1-based position on the page; the script and the grounding check refer to stories by it. */
  index: number;
  headline: string;
  /** Everything the story says, Full breakdown included, as one line of text. */
  text: string;
  /** The story's source: its first link. */
  link: string | null;
}

export interface Edition {
  stories: EditionStory[];
  /** The whole page's text, used to check that every name the script says came from the page. */
  fullText: string;
}

const HEADLINE_SELECTOR = "h1, h2, h3, h4, h5, h6";
/** A story with neither a heading nor a link is named by the start of its text. */
const HEADLINE_FALLBACK_CHARS = 120;

const squash = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

interface TextTree {
  nodeType: number;
  textContent: string | null;
  childNodes: ArrayLike<TextTree>;
}

/**
 * An element's text with a space between every text node, so a headline and the
 * paragraph after it don't run together ("ships" + "Anthropic" stays two words).
 */
function spacedText(node: TextTree): string {
  if (node.nodeType === TEXT_NODE) return node.textContent ?? "";
  if (node.nodeType !== ELEMENT_NODE) return "";
  return Array.from(node.childNodes, spacedText).join(" ");
}

const textOf = (node: TextTree | null | undefined): string => (node ? squash(spacedText(node)) : "");

/** Longest summary a show-notes entry carries. */
const SUMMARY_MAX_CHARS = 280;
/** A sentence end: . ! or ? before a space and a letter, digit or opening quote, or the end of the text. */
const SENTENCE_END = /[.!?]["”’')\]]?(?=\s+["“'‘(]?[\p{L}\p{N}]|\s*$)/gu;
/** Words whose period is not a sentence end ("Amazon Ergo vs. GPT", "the U.S. Treasury"). */
const ABBREVIATION = /(?:^|[\s(])(?:vs|e\.g|i\.e|inc|ltd|mr|dr|u\.s|u\.k|approx)$/i;
/** A byline the page sets before the story ("Anthropic · 5 Dec 2026 · joint statement"), ending at its date when no period closes it. */
const BYLINE = /^(?:[^.!?·]*? · )+(?:\d{1,2} \p{L}{3,9} \d{4}|\d{4}-\d{2}-\d{2})[.!?]?\s*/u;
/** What can follow the date: "· 3 min read", "· joint statement with", lowercase words up to the first capital. */
const BYLINE_TAIL = /^·\s+[\p{Ll}\p{N}\s]+?(?=\p{Lu})/u;

/**
 * A story's first sentence after its headline, for the show notes: the place the
 * episode sends a listener for details, version numbers included. The page puts a
 * label ("claude · cost") before the headline, so everything up to the headline is
 * skipped, and so is a byline sentence after it. Pure.
 */
export function storySummary(story: Pick<EditionStory, "headline" | "text">): string {
  const at = story.headline ? story.text.indexOf(story.headline) : -1;
  const body = (at >= 0 ? story.text.slice(at + story.headline.length) : story.text).trim().replace(BYLINE, "").replace(BYLINE_TAIL, "");
  // Sentences in order; one still built of "·" separators is skipped for the first real one.
  const sentences: string[] = [];
  let from = 0;
  for (const m of body.matchAll(SENTENCE_END)) {
    const end = (m.index ?? 0) + m[0].length;
    if (ABBREVIATION.test(body.slice(from, m.index))) continue;
    sentences.push(body.slice(from, end).trim());
    from = end;
  }
  if (from < body.length) sentences.push(body.slice(from).trim());
  const sentence = sentences.find((s) => /\p{L}/u.test(s) && !s.startsWith("·") && !s.includes(" · ")) ?? sentences[0] ?? "";
  return sentence.length > SUMMARY_MAX_CHARS ? `${sentence.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd()}…` : sentence;
}

/** Stories and page text from a rendered index.html. Nested data-story elements count once, as part of their outer story. */
export function parseEdition(html: string): Edition {
  const { document } = parseHTML(html);
  // A brief's closed row shows its source beside the headline, and its body says it again with the link.
  for (const el of Array.from(document.querySelectorAll("script, style, noscript, template, .brief > summary > .source"))) el.remove();
  const root = document.getElementById("root") ?? document.body;
  const outer = Array.from(root.querySelectorAll("[data-story]")).filter((el) => !el.parentElement?.closest("[data-story]"));
  const stories = outer.map((el, i): EditionStory => {
    const link = el.querySelector("a[href]");
    const heading = el.querySelector(HEADLINE_SELECTOR);
    return {
      index: i + 1,
      headline: textOf(heading) || textOf(link) || textOf(el).slice(0, HEADLINE_FALLBACK_CHARS),
      text: textOf(el),
      link: link?.getAttribute("href") ?? null,
    };
  });
  return { stories, fullText: textOf(root) };
}
