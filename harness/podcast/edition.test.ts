import { expect, test } from "bun:test";
import { renderSite } from "../render";
import { parseEdition, storySummary } from "./edition";

const TSX = `import React from 'react';
export default function A() {
  return <main>
    <h1>The Context</h1>
    <article data-story><h2 data-lead>Claude Code 2.1.3 ships</h2><p>Anthropic released it. <a href="https://example.com/inner">inner</a></p>
      <details><summary>Full breakdown</summary><p>Fixes 12 bugs.</p></details></article>
    <section>
      <div data-story><a href="https://example.com/b">Source B</a><h3>Gemini CLI update</h3><p>Google shipped it.</p>
        <div data-story><a href="https://example.com/nested">nested</a></div></div>
      <div data-story><p>No heading, <a href="https://example.com/c">only a link</a></p></div>
    </section>
    <footer>Ops wire</footer>
  </main>
}`;

test("reads each outer data-story with its headline, text and first link from a rendered page", async () => {
  const { html } = await renderSite(TSX, new Date("2026-12-07T12:00:00Z"), {});
  const edition = parseEdition(html);
  expect(edition.stories.map((s) => s.index)).toEqual([1, 2, 3]);
  expect(edition.stories[0]).toEqual({
    index: 1,
    headline: "Claude Code 2.1.3 ships",
    text: "Claude Code 2.1.3 ships Anthropic released it. inner Full breakdown Fixes 12 bugs.",
    link: "https://example.com/inner",
  });
  expect(edition.stories[1].headline).toBe("Gemini CLI update");
  expect(edition.stories[1].link).toBe("https://example.com/b");
  expect(edition.stories[1].text).toContain("nested");
  expect(edition.stories[2].headline).toBe("only a link");
  expect(edition.fullText).toContain("Ops wire");
  // Inline scripts (theme, service worker) are not page text.
  expect(edition.fullText).not.toContain("localStorage");
});

test("a page with no stories gives an empty list", () => {
  expect(parseEdition("<html><body><div id='root'><p>hi</p></div></body></html>")).toEqual({ stories: [], fullText: "hi" });
});

test("storySummary is the first sentence after the headline, capped for the show notes", () => {
  expect(storySummary({ headline: "Claude Code ships", text: "Claude Code ships v2.1.337 lands plugin installs from a repo. It also fixes 12 bugs." })).toBe("v2.1.337 lands plugin installs from a repo.");
  expect(storySummary({ headline: "H", text: "No headline prefix here. Second." })).toBe("No headline prefix here.");
  expect(storySummary({ headline: "H", text: "H " + "x".repeat(400) })).toHaveLength(280);
});

test("storySummary skips the label before the headline, a byline after it, and abbreviations", () => {
  expect(storySummary({ headline: "Amazon Ergo vs. GPT", text: "models · aws Amazon Ergo vs. GPT AWS launched Ergo vs. rivals at re:Invent. More here." })).toBe("AWS launched Ergo vs. rivals at re:Invent.");
  expect(storySummary({ headline: "Labs warn", text: "the lead Labs warn Anthropic · 5 Dec 2026 · joint statement. The labs found weaknesses in the U.S. standard. Next." })).toBe("The labs found weaknesses in the U.S. standard.");
});

test("storySummary drops a byline with no closing period, and ends a sentence before a closing quote", () => {
  expect(storySummary({ headline: "Labs warn", text: "Labs warn Anthropic · 5 Dec 2026 The labs found weaknesses. Next." })).toBe("The labs found weaknesses.");
  expect(storySummary({ headline: "H", text: "H He said “ship it.” Then it shipped." })).toBe("He said “ship it.”");
  expect(storySummary({ headline: "H", text: "H It fixes bugs, adds tests, etc. and more. Next." })).toBe("It fixes bugs, adds tests, etc.");
});

test("storySummary keeps the lead sentence after an unpunctuated byline descriptor", () => {
  expect(storySummary({ headline: "H", text: "H Anthropic · 5 Dec 2026 · 3 min read The labs found X. Next." })).toBe("The labs found X.");
  expect(storySummary({ headline: "H", text: "H Anthropic · 5 Dec 2026 · joint statement The labs found X. Next." })).toBe("The labs found X.");
  expect(storySummary({ headline: "H", text: "H Anthropic · 5 Dec 2026 · joint statement with OpenAI · also covered by The Verge. The labs found X. Next." })).toBe("The labs found X.");
});

test("storySummary drops a byline with an ISO date or a closing period", () => {
  expect(storySummary({ headline: "Labs warn", text: "Labs warn Anthropic · 2026-12-05 The labs found weaknesses. Next." })).toBe("The labs found weaknesses.");
  expect(storySummary({ headline: "Labs warn", text: "Labs warn Anthropic · 5 Dec 2026. The labs found weaknesses. Next." })).toBe("The labs found weaknesses.");
});
