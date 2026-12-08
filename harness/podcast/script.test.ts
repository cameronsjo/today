import { expect, test } from "bun:test";
import type { Message } from "@anthropic-ai/sdk/resources/messages/messages";
import { DEFAULT_MODEL } from "@homepage/agent-core";
import type { Edition } from "./edition";
import { HOSTS, SCRIPT_ATTEMPTS, buildScriptPrompt, parseScriptLines, scriptModel, writeScript, type ScriptClient } from "./script";

const EDITION: Edition = {
  stories: [
    { index: 1, headline: "Claude Code 2.1.3 ships", text: "Claude Code 2.1.3 ships. Anthropic fixed 12 bugs.", link: "https://a.example/1" },
    { index: 2, headline: "Gemini CLI", text: "Google raised limits by 40%.", link: null },
  ],
  fullText: "",
};

const reply = (content: unknown[], stop_reason = "tool_use") =>
  ({ id: "m", type: "message", role: "assistant", model: "x", content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }) as unknown as Message;

function client(message: Message, seen: unknown[] = []): ScriptClient {
  return { messages: { create: async (p) => (seen.push(p), message) } };
}

const EDITION_FOR_SHAPE = { stories: [], fullText: "" };

test("the prompt numbers every story and carries the rules", () => {
  const { system, user } = buildScriptPrompt(EDITION, "Monday, December 7");
  expect(HOSTS).toEqual(["Ada", "Ben"]);
  expect(user).toStartWith("Today is Monday, December 7.");
  expect(user).toContain('<story number="1">\n<headline>Claude Code 2.1.3 ships</headline>\n<text>Claude Code 2.1.3 ships. Anthropic fixed 12 bugs.</text>\n</story>');
  expect(user).toContain('<story number="2">');
  expect(system).toContain("1050 to 1250 words, about 8 minutes");
  expect(system).toContain("Never read a command, flag, file name or code aloud");
  expect(system).toContain("Use only facts from the edition text");
});

test("the prompt asks for a script written for the ear (CAM-2683)", () => {
  const { system } = buildScriptPrompt(EDITION);
  expect(system).toContain("two hosts who play off each other");
  expect(system).toContain("grouped into segments");
  expect(system).toContain("a transition names no product, company, site or person");
  expect(system).toContain("Every line about a story carries the number of the one story whose facts it says");
  expect(system).toContain("with no quantization, parameter sizes or tags");
  expect(system).toContain("Do not read version numbers aloud");
  expect(system).toContain('"December 5th"');
  expect(system).toContain("Name a source only when the source is the news");
  expect(system).not.toContain("Name sources loosely and rarely");
  expect(system).toContain("the full details are in the show notes");
  // The rules these replaced: one host reading while the other asks, every source named, page order, versions as digits.
  expect(system).not.toContain("naming the source exactly as the story text names it");
  expect(system).not.toContain("in page order");
  expect(system).not.toContain("Keep version numbers");
});

test("writeScript asks for the script tool without forcing it, and returns its lines", async () => {
  const seen: Array<Record<string, unknown>> = [];
  const lines = [{ speaker: "Ada", story: null, text: " Good morning. " }, { speaker: "Ben", story: 1, text: "Why does it matter?" }];
  const out = await writeScript(client(reply([{ type: "tool_use", id: "t", name: "submit_script", input: { lines } }]), seen), EDITION, "claude-test");
  expect(out).toEqual([{ speaker: "Ada", story: null, text: "Good morning." }, { speaker: "Ben", story: 1, text: "Why does it matter?" }]);
  expect(seen[0].model).toBe("claude-test");
  // Forced tool_choice ("tool" or "any") is a 400 on Claude Sonnet 5.5, the default model; it cost the 2026-12-08 episode.
  expect(seen[0].tool_choice).toEqual({ type: "auto", disable_parallel_tool_use: true });
});

test("writeScript takes the tool call from a reply that also has text", async () => {
  const lines = [{ speaker: "Ada" as const, story: 1, text: "Claude Code 2.1.3 ships." }];
  const out = await writeScript(client(reply([{ type: "text", text: "Here it is." }, { type: "tool_use", id: "t", name: "submit_script", input: { lines } }])), EDITION, "m");
  expect(out).toEqual(lines);
});

test("writeScript asks once more after a reply with no tool call, then refuses", async () => {
  const lines = [{ speaker: "Ada" as const, story: 1, text: "Claude Code 2.1.3 ships." }];
  const replies = [reply([{ type: "text", text: "hi" }], "end_turn"), reply([{ type: "tool_use", id: "t", name: "submit_script", input: { lines } }])];
  const seen: unknown[] = [];
  const flaky: ScriptClient = { messages: { create: async (p) => (seen.push(p), replies.shift()!) } };
  expect(await writeScript(flaky, EDITION, "m")).toEqual(lines);
  expect(seen).toHaveLength(SCRIPT_ATTEMPTS);
});

test("writeScript refuses a reply that was cut off or never called the tool", async () => {
  await expect(writeScript(client(reply([{ type: "text", text: "hi" }], "end_turn")), EDITION, "m")).rejects.toThrow("Expected a submit_script tool call; got content blocks [text]");
  const cut: unknown[] = [];
  await expect(writeScript(client(reply([], "max_tokens"), cut), EDITION, "m")).rejects.toThrow("stopped at max_tokens");
  expect(cut).toHaveLength(1); // a cut-off reply is not retried
});

test("parseScriptLines drops a stray malformed line and refuses a broken reply", () => {
  const good = (n: number) => Array.from({ length: n }, (_, i) => ({ speaker: i % 2 ? "Ben" : "Ada", story: 1, text: `line ${i}` }));
  // One speakerless transition among nine good lines: dropped, the rest kept.
  const oneBad = [...good(9), { speaker: null, story: null, text: "Now the rest." }];
  expect(parseScriptLines({ lines: oneBad })).toHaveLength(9);
  // Over the limit, or nothing usable: refused, naming the first bad line.
  expect(() => parseScriptLines({ lines: [...good(3), { speaker: "Cy", story: null, text: "x" }] })).toThrow("1 of 4 are malformed");
  expect(() => parseScriptLines({ lines: [{ speaker: "Ada", story: 1.5, text: "x" }] })).toThrow("First: line 0");
  expect(() => parseScriptLines({ nope: 1 })).toThrow('to have a "lines" array');
});

test("the script model comes from PODCAST_SCRIPT_MODEL, else the shared default", () => {
  expect(scriptModel({})).toBe(DEFAULT_MODEL);
  expect(scriptModel({ PODCAST_SCRIPT_MODEL: "claude-opus-5-5" })).toBe("claude-opus-5-5");
});

test("the prompt shapes a show: cold open, deep dive, quick hits, a close with actions and a real sign-off", () => {
  const { system } = buildScriptPrompt(EDITION_FOR_SHAPE);
  expect(system).toContain("Ada is the builder");
  expect(system).toContain("Ben is the security skeptic");
  expect(system).toContain("1. Cold open:");
  expect(system).toContain("one line teases the deep-dive story (tagged with that story's number)");
  expect(system).toContain("2. Deep dive: the single most consequential story");
  expect(system).toContain("They disagree at least once, as opinions said as opinions");
  expect(system).toContain("3. Quick hits:");
  expect(system).toContain("4. The close:");
  expect(system).toContain("one concrete thing a listener could do today");
  expect(system).toContain("both hosts sign off on separate story-null lines, Ben last");
  expect(system).toContain("the full details and links are in the show notes");
  expect(system).toContain("Set delivery only on the handful of lines where tone carries meaning");
  // The greeting may carry the date; the teaser is a story line, so the old "intro is name-free" rule is gone.
  expect(system).not.toContain("The intro, transitions and outro carry story null");
});

test("parseScriptLines keeps a known delivery note and drops an unknown one without dropping the line", () => {
  const lines = parseScriptLines({
    lines: [
      { speaker: "Ada", story: 1, text: "Well, that's one way to ship.", delivery: "amused" },
      { speaker: "Ben", story: 1, text: "I'd hold off.", delivery: "furious" },
      { speaker: "Ben", story: null, text: "See you tomorrow." },
    ],
  });
  expect(lines).toEqual([
    { speaker: "Ada", story: 1, text: "Well, that's one way to ship.", delivery: "amused" },
    { speaker: "Ben", story: 1, text: "I'd hold off." },
    { speaker: "Ben", story: null, text: "See you tomorrow." },
  ]);
});
