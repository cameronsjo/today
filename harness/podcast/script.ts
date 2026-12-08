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

/** How a line is said, sent to the TTS model as that line's style. Most lines carry none. */
export const DELIVERIES = ["warm", "amused", "skeptical", "emphatic", "thoughtful"] as const;
export type Delivery = (typeof DELIVERIES)[number];

export interface ScriptLine {
  speaker: Host;
  /** The edition story this line is about (EditionStory.index), or null for the greeting, transitions and sign-off. */
  story: number | null;
  text: string;
  /** Optional delivery note; absent means the voice's default. */
  delivery?: Delivery;
}

/** About 8 minutes at the TTS voices' ~150 words a minute (1,258 words ran 8:25 on 2026-12-07). */
export const TARGET_WORDS = { min: 1050, max: 1250 } as const;
/**
 * Room for the script and its JSON, plus the adaptive thinking current models do
 * by default, which counts against the same limit.
 */
const MAX_OUTPUT_TOKENS = 16000;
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
            story: { type: ["integer", "null"], description: "The story number this line is about, or null for the greeting, transitions and sign-off." },
            text: { type: "string", description: "What the host says, written for the ear." },
            delivery: { type: "string", enum: [...DELIVERIES], description: "Optional. Only on the few lines where tone carries meaning." },
          },
          required: ["speaker", "story", "text"],
        },
      },
    },
    required: ["lines"],
  },
};

const [LEAD_HOST, OTHER_HOST] = HOSTS;

const SYSTEM = `You write the script for "The Context", a short daily morning news podcast in which two hosts talk through today's edition of the newsletter of the same name. ${LEAD_HOST} is the builder, interested in what a change means for people who ship and run software. ${OTHER_HOST} is the security skeptic, who asks what could go wrong and who is exposed. They like each other and do not always agree.

The episode has four parts, in this order:
1. Cold open: ${LEAD_HOST} greets the listener and says the weekday and date (story null), then one line teases the deep-dive story (tagged with that story's number).
2. Deep dive: the single most consequential story for a technical listener, about 350 to 450 words, all on that one story. ${LEAD_HOST} says what it means for people who build and run things; ${OTHER_HOST} pushes on the risk. They disagree at least once, as opinions said as opinions ("I'd hold off", "I think that's too cautious"); every fact still comes from that story's text.
3. Quick hits: the other stories worth hearing, grouped into segments (security, models and tools, the homelab, community threads, and so on), one or two lines each. Open each segment with a clear spoken transition in plain lowercase words ("on to security", "over to the homelab"); a transition names no product, company, site or person. Anything urgent (exploited bugs, security fixes) comes first, the patch queue briefly at the end. Leave out stories a listener would not miss.
4. The close: a story-null line that turns to the close ("before you go, a few things worth doing today"), then two or three lines that each give one concrete thing a listener could do today (patch something, check a setting, read an advisory), each tagged with the story it comes from. Then both hosts sign off on separate story-null lines, ${OTHER_HOST} last, and one of them says the full details and links are in the show notes. Do not rush the ending.

Rules:
- Use only facts from the edition text you are given. Do not add background, history, opinions presented as fact, or any name, number, version or date that is not in that story's text.
- Write for the ear: two hosts who play off each other. They react, agree, push back and pick up each other's points; they do not take turns reading.
- Plain spoken sentences: no lists, tables, bullet points, URLs, markdown or stage directions.
- Every line about a story carries the number of the one story whose facts it says. When a segment covers several stories, give each its own lines. The greeting, transitions and sign-offs carry story null and may name only the hosts and the show: no product, company, person or number, except that the greeting may say the weekday and date.
- Say model and product names plainly, with no quantization, parameter sizes or tags ("Qwen 4", not "Qwen4-35B-A3B").
- Do not read version numbers aloud. Say "the latest Claude Code update" and leave the number to the show notes. Other figures are fine; spell out magnitude letters: "$48 billion", not "$48B"; "400 thousand", not "400K".
- Say dates the way people say them: "December 5th", "the end of October", "last Thursday".
- Name a source only when the source is the news (a vendor's own advisory, a company's own announcement); otherwise just say what happened. Never name newsletters, feeds or subreddits as sources; full credit is in the show notes.
- When a story gets detailed, give what happened and why it matters, say the full details are in the show notes, and move on. It is a podcast, not an audit.
- Never read a command, flag, file name or code aloud; say what it does instead ("a new option to add an MCP server from the web", not "claude mcp add --web").
- Talk about the news, not the newsletter: never mention a teaser, a cut-off or what a source did not say. If a story lacks a figure, leave the figure out.
- If one host asks a question, the other answers it in the next line.
- Most lines need no delivery note. Set delivery only on the handful of lines where tone carries meaning (a wry aside, a real worry); leave it out everywhere else.
- Total length ${TARGET_WORDS.min} to ${TARGET_WORDS.max} words, about 8 minutes. Keep each line to one to three sentences.
- Submit the script by calling the ${TOOL_NAME} tool once; that call is your whole reply.`;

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
const isDelivery = (v: unknown): v is Delivery => typeof v === "string" && (DELIVERIES as readonly string[]).includes(v);

/** Refuse the script when more than this share of its lines are malformed. */
export const MAX_MALFORMED_SHARE = 0.2;

/**
 * The tool input as script lines. A malformed line (no host, a fractional story,
 * no text) is dropped and logged rather than failing the episode, since the model
 * occasionally leaves a transition without a speaker; too many malformed lines
 * means the reply is broken, and that throws. Pure apart from the log.
 */
export function parseScriptLines(input: unknown): ScriptLine[] {
  const raw = (input as { lines?: unknown } | null)?.lines;
  if (!Array.isArray(raw)) throw new Error(`Expected the script tool input to have a "lines" array; got ${JSON.stringify(input)?.slice(0, 200)}`);
  const lines: ScriptLine[] = [];
  const bad: string[] = [];
  raw.forEach((entry: unknown, i) => {
    const e = (entry ?? {}) as { speaker?: unknown; story?: unknown; text?: unknown; delivery?: unknown };
    const storyOk = e.story === null || (typeof e.story === "number" && Number.isInteger(e.story));
    if (isHost(e.speaker) && storyOk && typeof e.text === "string" && e.text.trim()) {
      // An unknown delivery note is dropped, never the line: the voice's default is fine.
      lines.push({ speaker: e.speaker, story: e.story as number | null, text: e.text.trim(), ...(isDelivery(e.delivery) ? { delivery: e.delivery } : {}) });
      return;
    }
    bad.push(`line ${i}: ${JSON.stringify(entry)?.slice(0, 200)}`);
  });
  for (const b of bad) console.log(`[podcast] Dropped a malformed script line; expected speaker ${HOSTS.join(" or ")}, an integer or null story, and text. Got ${b}`);
  if (!lines.length || bad.length / raw.length > MAX_MALFORMED_SHARE) {
    throw new Error(`Expected a script of well-formed lines; ${bad.length} of ${raw.length} are malformed (the limit is ${MAX_MALFORMED_SHARE * 100}%). First: ${bad[0] ?? "none"}`);
  }
  return lines;
}

/** The part of the Anthropic client writeScript uses, so tests can pass a fake. */
export interface ScriptClient {
  messages: { create(params: MessageCreateParamsNonStreaming): PromiseLike<Message> };
}

/** Calls allowed for one script: a reply with no tool call (possible under tool_choice auto) gets one more try. */
export const SCRIPT_ATTEMPTS = 2;

/** One Messages API call that must answer with the script tool, retried once when the reply has no tool call. */
export async function writeScript(client: ScriptClient, edition: Edition, model: string, dateLabel?: string): Promise<ScriptLine[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestScript(client, edition, model, dateLabel);
    } catch (err) {
      if (!(err instanceof NoToolCallError) || attempt >= SCRIPT_ATTEMPTS) throw err;
      console.log(`[podcast] ${err.message}; asking again (attempt ${attempt + 1} of ${SCRIPT_ATTEMPTS})`);
    }
  }
}

class NoToolCallError extends Error {}

async function requestScript(client: ScriptClient, edition: Edition, model: string, dateLabel?: string): Promise<ScriptLine[]> {
  const { system, user } = buildScriptPrompt(edition, dateLabel);
  const message: Message = await client.messages.create({
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system,
    tools: [SCRIPT_TOOL],
    // "auto", not a forced tool. The 2026-12-08 run got 400 invalid_request_error from
    // claude-sonnet-5-5: 'tool_choice: type "tool" and "any" are not supported for this
    // model.' The system prompt names the tool, and a reply without the call is retried once.
    tool_choice: { type: "auto", disable_parallel_tool_use: true },
    messages: [{ role: "user", content: user }],
  });
  console.log(`[podcast] script written. Model: ${model}, stop: ${message.stop_reason}, tokens in/out: ${message.usage.input_tokens}/${message.usage.output_tokens}`);
  if (message.stop_reason === "max_tokens") throw new Error(`Expected a complete script; the model stopped at max_tokens (${MAX_OUTPUT_TOKENS}) mid-reply`);
  const call = message.content.find((b) => b.type === "tool_use" && b.name === TOOL_NAME);
  if (!call || call.type !== "tool_use") {
    throw new NoToolCallError(`Expected a ${TOOL_NAME} tool call; got content blocks [${message.content.map((b) => b.type).join(", ")}] with stop ${message.stop_reason}`);
  }
  return parseScriptLines(call.input);
}
