import { describe, expect, test } from "bun:test";
import type { Edition } from "./edition";
import { MAX_DROPPED_SHARE, MIN_STORIES, groundScript, lineProblem, numberTokens, properNouns } from "./ground";
import type { ScriptLine } from "./script";

const EDITION: Edition = {
  stories: [
    { index: 1, headline: "Claude Code 2.1.3 ships", text: "Claude Code 2.1.3 ships. Anthropic fixed 12 bugs, reported by TLDR AI.", link: "https://a.example/1" },
    { index: 2, headline: "Gemini CLI raises limits", text: "Google raised Gemini CLI limits by 40% and cut the price to $1,200 a year.", link: "https://a.example/2" },
    { index: 3, headline: "Traefik patch", text: "Traefik 3.5.1 fixes a header bug, per the GitHub advisory.", link: "https://a.example/3" },
    { index: 4, headline: "Plex update", text: "Plex shipped a server update for NAS boxes.", link: "https://a.example/4" },
  ],
  fullText:
    "The Context Claude Code 2.1.3 ships. Anthropic fixed 12 bugs, reported by TLDR AI. Google raised Gemini CLI limits by 40% and cut the price to $1,200 a year. Traefik 3.5.1 fixes a header bug, per the GitHub advisory. Plex shipped a server update for NAS boxes.",
};

const line = (story: number | null, text: string, speaker: ScriptLine["speaker"] = "Ada"): ScriptLine => ({ speaker, story, text });

describe("lineProblem", () => {
  test.each([
    ["clean story line", line(1, "Anthropic shipped Claude Code 2.1.3, and TLDR AI says it fixes 12 bugs."), null],
    ["percent and money from the story", line(2, "So Google gave Gemini CLI 40% more room, at $1,200 a year?"), null],
    ["host name and sentence-start words are fine", line(3, "Right, Ada. The GitHub advisory covers Traefik 3.5.1."), null],
    ["intro with the show, a weekday and the date", line(null, "Good morning, it's Monday, December 7, and this is The Context with Ada and Ben."), null],
    ["planted version not on the page", line(1, "Anthropic shipped Claude Code 2.1.4 today."), 'number "2.1.4" is not in story 1\'s text'],
    ["number from another story", line(1, "That's 40% better, says Anthropic."), 'number "40" is not in story 1\'s text'],
    ["invented proper noun", line(4, "Plex says it works with Synology boxes."), 'name "Synology" does not appear on the page'],
    ["unknown story index", line(9, "And finally, something else."), "story 9 is not on the page (it has 4)"],
    ["name in the intro", line(null, "Today, Anthropic leads."), 'intro/outro line names "Anthropic"; only the hosts, the show and the date are allowed there'],
    ["adverb opening a reply", line(4, "Partly. Plex shipped a server update."), null],
    ["adverb set off by a dash", line(4, "Seriously — Plex shipped a server update."), null],
    ["-ly name opening a sentence", line(4, "Kelly said Plex shipped it."), 'name "Kelly" does not appear on the page'],
    ["-ly place opening a sentence", line(4, "Plex shipped it. Italy fined them."), 'name "Italy" does not appear on the page'],
    ["invented name opening a line", line(4, "Microsoft shipped the same update."), 'name "Microsoft" does not appear on the page'],
    ["invented name opening a later sentence", line(4, "Plex shipped it. Synology followed."), 'name "Synology" does not appear on the page'],
    ["name opening an intro sentence", line(null, "Welcome back. OpenAI is next."), 'intro/outro line names "OpenAI"; only the hosts, the show and the date are allowed there'],
    ["number in the outro", line(null, "That's 4 stories for today."), 'intro/outro line says the number "4", which is not the episode date'],
  ])("%s", (_name, l, expected) => {
    expect(lineProblem(l, EDITION, { date: "2026-12-07" })).toBe(expected);
  });
});

test("tokenizers: numbers keep version dots and drop thousands commas; names skip common sentence openers and possessives", () => {
  expect(numberTokens("v2.1.3, 40%, $1,200 and 3.5M.")).toEqual(["2.1.3", "40", "1200", "3.5"]);
  expect(properNouns("Today OpenAI's GPT-5 met Claude-powered agents. Then \"Ben\" left: Done.")).toEqual(["OpenAI", "GPT", "Claude", "Ben"]);
});

describe("groundScript", () => {
  const clean = [
    line(null, "Good morning, this is The Context."),
    line(1, "Anthropic shipped Claude Code 2.1.3."),
    line(1, "Why does it matter, Ada?", "Ben"),
    line(2, "Google raised Gemini CLI limits by 40%."),
    line(3, "Traefik 3.5.1 fixes a header bug."),
    line(4, "Plex shipped a server update."),
    line(null, "That's the show. See you tomorrow."),
  ];

  test("keeps a clean script and does not skip it", () => {
    const result = groundScript(clean, EDITION);
    expect(result).toEqual({ kept: clean, dropped: [], skip: false });
  });

  test("drops the planted line and still publishes when the share stays under the limit", () => {
    const planted = line(1, "It also bumps Node to 24.1.");
    const result = groundScript([...clean, planted], EDITION);
    expect(result.skip).toBe(false);
    expect(result.dropped).toEqual([{ line: planted, reason: 'number "24.1" is not in story 1\'s text' }]);
    expect(result.kept).toEqual(clean);
  });

  test(`skips when more than ${MAX_DROPPED_SHARE * 100}% of lines drop`, () => {
    const bad = [line(1, "Version 9.9.9 is out."), line(2, "And Synology too.")];
    const result = groundScript([...clean, ...bad], EDITION);
    expect(result.dropped).toHaveLength(2);
    expect(result.skip).toBe(true);
    expect(result.reason).toBe("2 of 9 lines (22%) failed the grounding check; the limit is 20%");
  });

  test(`skips when fewer than ${MIN_STORIES} stories stay covered`, () => {
    const thin = [line(null, "Hello."), line(1, "Anthropic shipped Claude Code 2.1.3."), line(2, "Google raised limits."), line(2, "By 40%.", "Ben")];
    const result = groundScript(thin, EDITION);
    expect(result.dropped).toEqual([]);
    expect(result.skip).toBe(true);
    expect(result.reason).toBe(`only 2 stories are still covered after the grounding check; at least ${MIN_STORIES} are needed`);
  });

  test("an empty script is skipped", () => {
    expect(groundScript([], EDITION)).toEqual({ kept: [], dropped: [], skip: true, reason: "the script has no lines" });
  });
});

test("a question whose answer fails the check is dropped with it, without counting toward the share", () => {
  const lines = [
    line(null, "Good morning, this is The Context."),
    line(1, "Anthropic shipped Claude Code 2.1.3."),
    line(1, "Is that still live?", "Ben"),
    line(1, "Anthropic says 2.1.9 fixes it."),
    line(2, "Google raised Gemini CLI limits by 40%."),
    line(2, "Is it cheaper?", "Ben"),
    line(2, "Yes, $1,200 a year."),
    line(3, "Traefik 3.5.1 fixes a header bug."),
    line(4, "Plex shipped a server update."),
    line(null, "That's the show."),
  ];
  const result = groundScript(lines, EDITION);
  expect(result.skip).toBe(false);
  expect(result.kept.map((l) => l.text)).not.toContain("Is that still live?");
  expect(result.kept.map((l) => l.text)).toContain("Is it cheaper?");
  expect(result.dropped.map((d) => d.reason)).toEqual(['number "2.1.9" is not in story 1\'s text', "the answer to this question failed the grounding check"]);
});

test("a question answered only by another dropped question is dropped too", () => {
  const lines = [
    line(null, "Good morning."),
    line(1, "Anthropic shipped Claude Code 2.1.3."),
    line(1, "Is it out now?", "Ben"),
    line(1, "You mean today?"),
    line(1, "Anthropic says 2.1.9 fixes it.", "Ben"),
    line(2, "Google raised Gemini CLI limits by 40%."),
    line(3, "Traefik 3.5.1 fixes a header bug."),
    line(3, "Traefik 3.5.1 fixes a header bug, per the GitHub advisory.", "Ben"),
    line(4, "Plex shipped a server update."),
    line(4, "Plex shipped a server update for NAS boxes.", "Ben"),
    line(4, 'The NAS boxes, "really?"', "Ada"),
    line(4, "Plex says it works with Synology boxes.", "Ben"),
    line(null, "That's the show."),
  ];
  const result = groundScript(lines, EDITION);
  expect(result.skip).toBe(false);
  const kept = result.kept.map((l) => l.text);
  expect(kept).not.toContain("Is it out now?");
  expect(kept).not.toContain("You mean today?");
  expect(kept).not.toContain('The NAS boxes, "really?"');
});

test("a question that ends its story stays when the next story's line is dropped", () => {
  const lines = [
    line(null, "Good morning."),
    line(1, "Anthropic shipped Claude Code 2.1.3."),
    line(1, "Worth updating?", "Ben"),
    line(2, "Microsoft raised Gemini CLI limits by 40%."),
    line(2, "Google raised Gemini CLI limits by 40%.", "Ben"),
    line(3, "Traefik 3.5.1 fixes a header bug."),
    line(4, "Plex shipped a server update."),
    line(4, "Plex shipped a server update for NAS boxes.", "Ben"),
    line(null, "That's the show."),
  ];
  expect(groundScript(lines, EDITION).kept.map((l) => l.text)).toContain("Worth updating?");
});

test("a spoken-style date passes when the story has the day's number (CAM-2683)", () => {
  expect(lineProblem(line(1, "Anthropic fixed it back on December 12th."), EDITION)).toBeNull();
  expect(lineProblem(line(1, "Anthropic fixed it on December 13th."), EDITION)).toBe('number "13" is not in story 1\'s text');
});

describe("ear-style lines (CAM-2683)", () => {
  const MODEL: Edition = {
    stories: [{ index: 1, headline: "Qwen4-35B-A3B ships", text: "Qwen4-35B-A3B ships on 05 Dec, per Hugging Face.", link: null }],
    fullText: "Qwen4-35B-A3B ships on 05 Dec, per Hugging Face. From Reddit. Qw4 tag.",
  };
  test.each([
    ["a plain model name for a tagged one", line(1, "Qwen 4 is out, per Hugging Face."), null],
    ["a spoken day for a zero-padded one", line(1, "It shipped December 5th."), null],
    ["a transition opening with Alright", line(null, "Alright, over to the homelab."), null],
    ["a transition opening with Switching", line(null, "Switching gears, security."), null],
    ["a transition naming a site is still refused", line(null, "Over to Reddit."), 'intro/outro line names "Reddit"; only the hosts, the show and the date are allowed there'],
    ["a name with a letter suffix is still checked", line(1, "Qwenix is out."), 'name "Qwenix" does not appear on the page'],
    ["a short name needs an exact match", line(1, "Qw is out."), 'name "Qw" does not appear on the page'],
  ])("%s", (_name, l, expected) => {
    expect(lineProblem(l, MODEL, { date: "2026-12-08" })).toBe(expected);
  });
});

test("the new show's greeting, teaser, close and sign-off pass; an action with a figure from elsewhere does not", () => {
  const opts = { date: "2026-12-08" };
  expect(lineProblem(line(null, "Good morning, and welcome to The Context. It's Tuesday, December 8th."), EDITION, opts)).toBeNull();
  expect(lineProblem(line(2, "Today, Google gives Gemini CLI a lot more room."), EDITION, opts)).toBeNull();
  expect(lineProblem(line(null, "Before you go, a few things worth doing today."), EDITION, opts)).toBeNull();
  expect(lineProblem(line(3, "If you run Traefik, take the header fix today."), EDITION, opts)).toBeNull();
  expect(lineProblem(line(null, "The full details and links are in the show notes. Thanks for listening, Ben.", "Ada"), EDITION, opts)).toBeNull();
  expect(lineProblem(line(null, "See you tomorrow.", "Ben"), EDITION, opts)).toBeNull();
  expect(lineProblem(line(3, "If you run Traefik, patch the 12 servers today."), EDITION, opts)).toContain('number "12"');
});
