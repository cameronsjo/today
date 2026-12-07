/**
 * Turn today's edition into a two-host script: one Messages API call that must
 * answer through a tool, so the reply is structured lines, not prose to parse.
 */
import type { Message, MessageCreateParamsNonStreaming, Tool } from "@anthropic-ai/sdk/resources/messages/messages";
import { DEFAULT_MODEL } from "@homepage/agent-core";
import type { Edition } from "./edition";

/** The two hosts. The TTS voices are keyed by these names (see tts.ts). */
export const HOSTS = ["Ada", "Ben"] as const;
export type Host = (typeof HOSTS)[number];

export interface ScriptLine {
  speaker: Host;
  /** The edition story this line is about (EditionStory.index), or null for the intro, transitions and outro. */
  story: number | null;
  text: string;
}

/** About 6 to 8 minutes of conversation at a relaxed speaking pace. */
export const TARGET_WORDS = { min: 900, max: 1200 } as const;
/** Room for ~1200 words of script plus the JSON around each line. */
const MAX_OUTPUT_TOKENS = 8000;
const TOOL_NAME = "submit_script";

export const scriptModel = (env: Record<string, string | undefined> = process.env): string => env.PODCAST_SCRIPT_MODEL?.trim() || DEFAULT_MODEL;

const SCRIPT_TOOL: Tool = {
  name: TOOL_NAME,
  description: "Submit the finished two-host episode script, one entry per spoken line, in speaking order.",
  input_schema: {
    type: "object",
    properties: {
      lines: {
        type: "array",
        items: {
          type: "object",
          properties: {
            speaker: { type: "string", enum: [...HOSTS] },
            story: { type: ["integer", "null"], description: "The story number this line is about, or null for intro, transitions and outro." },
            text: { type: "string", description: "What the host says, written for the ear." },
          },
          required: ["speaker", "story", "text"],
        },
      },
    },
    required: ["lines"],
  },
};

const [LEAD_HOST, OTHER_HOST] = HOSTS;

const SYSTEM = `You write the script for "The Context", a short daily morning news podcast with two friendly hosts, ${LEAD_HOST} and ${OTHER_HOST}, who talk through today's edition of the newsletter of the same name.

Rules:
- Use only facts from the edition text you are given. Do not add background, history, opinions presented as fact, or any name, number, version or date that is not in that story's text.
- Write for listening: plain spoken sentences, no lists, tables, bullet points, URLs, markdown or stage directions.
- For each story, one host leads it and the other asks the "so what" or "why it matters" question; alternate who leads. Say who reported each item, naming the source exactly as the story text names it.
- Lead with the lead story and anything urgent (exploited bugs, security fixes), then the rest in page order, then the patch queue briefly at the end.
- Keep version numbers and figures as digits exactly as written in the story (say 2.1.3, not "two point one point three"; 40%, not "forty percent").
- Every line about a story carries that story's number. The intro, transitions and outro carry story null and must not mention any names, products or numbers; they may say the weekday and date.
- Total length ${TARGET_WORDS.min} to ${TARGET_WORDS.max} words. Keep each line to one to three sentences.
- Submit the script with the ${TOOL_NAME} tool.`;

/** The system and user prompts for one episode. Pure, so the exact prompt is testable. */
export function buildScriptPrompt(edition: Edition, dateLabel?: string): { system: string; user: string } {
  // Page text is untrusted: escape angle brackets so a story can't close its block or open another.
  const tagSafe = (t: string) => t.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const stories = edition.stories
    .map((s) => `<story number="${s.index}">\n<headline>${tagSafe(s.headline)}</headline>\n<text>${tagSafe(s.text)}</text>\n</story>`)
    .join("\n\n");
  const when = dateLabel ? `Today is ${dateLabel}.\n\n` : "";
  return { system: SYSTEM, user: `${when}Here is today's edition, one story per block:\n\n${stories}\n\nWrite the episode.` };
}

const isHost = (v: unknown): v is Host => typeof v === "string" && (HOSTS as readonly string[]).includes(v);

/** The tool input as script lines; throws naming the first entry that isn't one. */
export function parseScriptLines(input: unknown): ScriptLine[] {
  const raw = (input as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(raw)) throw new Error(`Expected the script tool input to have a "lines" array; got ${JSON.stringify(input)?.slice(0, 200)}`);
  return raw.map((entry: unknown, i): ScriptLine => {
    const e = (entry ?? {}) as { speaker?: unknown; story?: unknown; text?: unknown };
    const storyOk = e.story === null || (typeof e.story === "number" && Number.isInteger(e.story));
    if (!isHost(e.speaker) || !storyOk || typeof e.text !== "string" || !e.text.trim()) {
      throw new Error(`Expected script line ${i} to have speaker ${HOSTS.join(" or ")}, an integer or null story, and text; got ${JSON.stringify(entry)?.slice(0, 200)}`);
    }
    return { speaker: e.speaker, story: e.story as number | null, text: e.text.trim() };
  });
}

/** The part of the Anthropic client writeScript uses, so tests can pass a fake. */
export interface ScriptClient {
  messages: { create(params: MessageCreateParamsNonStreaming): PromiseLike<Message> };
}

/** One Messages API call that must answer with the script tool. */
export async function writeScript(client: ScriptClient, edition: Edition, model: string, dateLabel?: string): Promise<ScriptLine[]> {
  const { system, user } = buildScriptPrompt(edition, dateLabel);
  const message: Message = await client.messages.create({
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system,
    tools: [SCRIPT_TOOL],
    tool_choice: { type: "tool", name: TOOL_NAME },
    messages: [{ role: "user", content: user }],
  });
  console.log(`[podcast] script written. Model: ${model}, stop: ${message.stop_reason}, tokens in/out: ${message.usage.input_tokens}/${message.usage.output_tokens}`);
  if (message.stop_reason === "max_tokens") throw new Error(`Expected a complete script; the model stopped at max_tokens (${MAX_OUTPUT_TOKENS}) mid-reply`);
  const call = message.content.find((b) => b.type === "tool_use" && b.name === TOOL_NAME);
  if (!call || call.type !== "tool_use") {
    throw new Error(`Expected a ${TOOL_NAME} tool call; got content blocks [${message.content.map((b) => b.type).join(", ")}] with stop ${message.stop_reason}`);
  }
  return parseScriptLines(call.input);
}
