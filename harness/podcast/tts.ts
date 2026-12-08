/**
 * Read the script aloud with Gemini's multi-speaker TTS. Each request carries a
 * chunk of whole lines; the raw PCM from each is concatenated in order.
 *
 * Each line goes as its own text part tagged with speechMetadata.speaker, which
 * gemini-3.8-flash-tts requires for multi-speaker requests (a "Name: line"
 * transcript in one part is refused with HTTP 400). Audio comes back base64 in
 * the inlineData parts of candidates[0]: a WAV file (audio/wav) from 3.8, raw
 * 16-bit little-endian PCM (audio/L16) from older models. Either way it must be
 * mono 24 kHz 16-bit, and only the samples are kept.
 */
import { fetchWithRetry } from "../fetch-retry";
import { HOSTS, type Host, type ScriptLine } from "./script";

export const DEFAULT_TTS_MODEL = "gemini-3.8-flash-tts";
/** Most characters of script per TTS request; chunks break only between lines. */
export const CHUNK_CHARS = 3000;
export const SAMPLE_RATE = 24_000;
export const BYTES_PER_SAMPLE = 2;
/**
 * A chunk of ~3000 characters is a few minutes of audio. Two tries of 120s for
 * each of ~3 body chunks (12 minutes at worst; the close is voiced at the same
 * time, see podcast.ts) leaves room for the script call and the encode inside
 * entrypoint.sh's 15-minute limit, and a retry after a timeout can bill the
 * same audio twice, so one retry is enough.
 */
const TTS_TIMEOUT_MS = 120_000;
const TTS_ATTEMPTS = 2;
/** Gemini TTS output pricing: $9 per million audio tokens, at 25 tokens per second of audio. */
export const USD_PER_MILLION_AUDIO_TOKENS = 9;
export const AUDIO_TOKENS_PER_SECOND = 25;
const TOKENS_PER_MILLION = 1_000_000;

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const VOICES: Record<Host, string> = { Ada: "Kore", Ben: "Puck" };

export const ttsModel = (env: Record<string, string | undefined> = process.env): string => env.PODCAST_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL;


const MAGNITUDES: Record<string, string> = { K: "thousand", M: "million", B: "billion", T: "trillion" };
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES = ["", "thousand", "million", "billion", "trillion"];
const THOUSAND = 1000;
const HUNDRED = 100;
const TEN = 10;
const TEENS_END = 20;

function underThousand(n: number): string {
  const hundreds = Math.floor(n / HUNDRED);
  const rest = n % HUNDRED;
  const restWords = rest < TEENS_END ? ONES[rest] : `${TENS[Math.floor(rest / TEN)]}${rest % TEN ? `-${ONES[rest % TEN]}` : ""}`;
  if (!hundreds) return restWords;
  return rest ? `${ONES[hundreds]} hundred ${restWords}` : `${ONES[hundreds]} hundred`;
}

/** "1,200" → "one thousand two hundred"; "4.8" → "four point eight". Digits only, at most trillions. Pure. */
export function numberWords(figure: string): string {
  const [whole = "0", fraction] = figure.replace(/,/g, "").split(".");
  let n = Number(whole);
  const groups: string[] = [];
  for (let scale = 0; n > 0 && scale < SCALES.length; scale++, n = Math.floor(n / THOUSAND)) {
    const g = n % THOUSAND;
    if (g) groups.unshift(SCALES[scale] ? `${underThousand(g)} ${SCALES[scale]}` : underThousand(g));
  }
  const words = groups.length ? groups.join(" ") : "zero";
  return fraction ? `${words} point ${[...fraction].map((d) => ONES[Number(d)]).join(" ")}` : words;
}

/** "$1.50" → "one dollar and fifty cents"; "$0.99" → "ninety-nine cents"; "$5.00" → "five dollars". Pure. */
function dollarsAndCents(whole: string, cents: number): string {
  const units = Number(whole.replace(/,/g, ""));
  const dollars = units ? `${numberWords(whole)} ${units === 1 ? "dollar" : "dollars"}` : "";
  const centWords = cents ? `${numberWords(String(cents))} ${cents === 1 ? "cent" : "cents"}` : "";
  return [dollars, centWords].filter(Boolean).join(" and ") || "zero dollars";
}

/** A figure: digits with thousands commas and an optional single decimal part. */
const FIGURE = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
/** Not part of a version (2.1.3), an identifier (GPT-5, P-256, v2) or a longer number. */
const ALONE_BEFORE = String.raw`(?<![\w.\-])`;
const ALONE_AFTER = String.raw`(?![\w]|\.\d)`;
const MONEY = new RegExp(`\\$(${FIGURE})(?:\\s?([KMBT])\\b|\\s(thousand|million|billion|trillion)\\b)?${ALONE_AFTER}`, "g");
const PERCENT = new RegExp(`${ALONE_BEFORE}(${FIGURE})%`, "g");

/**
 * Money and percentages as words before speech: "$78B" becomes "seventy-eight
 * billion dollars", "$5.99" "five dollars and ninety-nine cents". A bare K/M/B/T
 * figure is left alone, since "4K monitors" is not four thousand of anything. Gemini TTS misreads digit figures at random:
 * in testing it voiced $78B as "7.8 billion" and $48B as "4.8" and "48.8 billion"
 * (two transcribers agreed). Versions, identifiers and plain numbers are left as
 * they are. Only the audio changes: the grounding check runs on the digits. Pure.
 */
export function speakable(text: string): string {
  return text
    .replace(MONEY, (_, figure: string, letter?: string, word?: string) => {
      const scale = letter ? MAGNITUDES[letter] : word;
      const cents = !scale && /\.\d{2}$/.test(figure) ? figure.slice(-2) : null;
      if (cents) return dollarsAndCents(figure.slice(0, -3), Number(cents));
      return `${numberWords(figure)}${scale ? ` ${scale}` : ""} dollars`;
    })
    .replace(PERCENT, (_, figure: string) => `${numberWords(figure)} percent`);
}

/** Group consecutive lines into chunks of at most maxChars of dialogue. A single longer line gets a chunk to itself. Pure. */
export function chunkLines(lines: ScriptLine[], maxChars: number = CHUNK_CHARS): ScriptLine[][] {
  const chunks: ScriptLine[][] = [];
  let current: ScriptLine[] = [];
  let size = 0;
  for (const line of lines) {
    // Measured as sent: speakable() makes figures longer.
    const length = `${line.speaker}: ${speakable(line.text)}`.length;
    // +1 for the newline that joins a line to the one before it.
    if (current.length && size + 1 + length > maxChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    size += (current.length ? 1 : 0) + length;
    current.push(line);
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** The generateContent body for one chunk. Pure. */
export function ttsRequestBody(chunk: ScriptLine[]) {
  return {
    contents: [
      {
        parts: chunk.map((line) => ({
          text: speakable(line.text),
          // gemini-3.8-flash-tts reads style as that turn's delivery; omitted, the voice uses its default.
          speechMetadata: line.delivery ? { speaker: line.speaker, style: line.delivery } : { speaker: line.speaker },
        })),
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: HOSTS.map((speaker) => ({ speaker, voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[speaker] } } })),
        },
      },
    },
  };
}

interface TtsResponse {
  candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
  error?: { message?: string; status?: string };
}

const WAV_PCM_FORMAT = 1;
const WAV_CHANNELS = 1;
const BITS_PER_SAMPLE = BYTES_PER_SAMPLE * 8;
const WAV_HEADER_BYTES = 12;
const WAV_CHUNK_HEADER_BYTES = 8;
/** A streamed WAV leaves the data chunk's size unset. */
const WAV_SIZE_UNKNOWN = 0xffffffff;

/** The samples inside a WAV file, after checking it is mono 24 kHz 16-bit PCM. Pure. */
export function pcmFromWav(wav: Buffer, chunkIndex: number): Buffer {
  if (wav.length < WAV_HEADER_BYTES || wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error(`Expected a RIFF/WAVE file from Gemini TTS for chunk ${chunkIndex}; got ${wav.length} bytes starting ${JSON.stringify(wav.toString("latin1", 0, 12))}`);
  }
  let format: { audioFormat: number; channels: number; rate: number; bits: number } | null = null;
  for (let at = WAV_HEADER_BYTES; at + WAV_CHUNK_HEADER_BYTES <= wav.length; ) {
    const id = wav.toString("ascii", at, at + 4);
    const size = wav.readUInt32LE(at + 4);
    const body = at + WAV_CHUNK_HEADER_BYTES;
    if (id === "fmt ") {
      format = { audioFormat: wav.readUInt16LE(body), channels: wav.readUInt16LE(body + 2), rate: wav.readUInt32LE(body + 4), bits: wav.readUInt16LE(body + 14) };
    } else if (id === "data") {
      const f = format;
      if (!f || f.audioFormat !== WAV_PCM_FORMAT || f.channels !== WAV_CHANNELS || f.rate !== SAMPLE_RATE || f.bits !== BITS_PER_SAMPLE) {
        throw new Error(`Expected mono ${SAMPLE_RATE} Hz ${BITS_PER_SAMPLE}-bit PCM WAV from Gemini TTS for chunk ${chunkIndex}; got ${f ? `format ${f.audioFormat}, ${f.channels} channels, ${f.rate} Hz, ${f.bits}-bit` : "no fmt chunk before the data"}`);
      }
      return wav.subarray(body, size === WAV_SIZE_UNKNOWN ? wav.length : Math.min(wav.length, body + size));
    }
    // Chunks are padded to an even length.
    at = body + size + (size % 2);
  }
  throw new Error(`Expected a data chunk in the WAV from Gemini TTS for chunk ${chunkIndex}; found none in ${wav.length} bytes`);
}

/** The audio from one response, checked to be the PCM format the encoder expects. Pure. */
export function audioFromResponse(body: TtsResponse, chunkIndex: number): Buffer {
  const candidate = body.candidates?.[0];
  const parts = (candidate?.content?.parts ?? []).flatMap((p) => (p.inlineData?.data ? [p.inlineData] : []));
  const inline = parts[0];
  if (!inline?.data) {
    throw new Error(`Expected inline audio in Gemini TTS response for chunk ${chunkIndex}; got finishReason ${candidate?.finishReason ?? "none"} and ${body.candidates?.length ?? 0} candidates`);
  }
  // A chunk cut short still carries audio, so the missing lines would vanish from the episode unnoticed.
  if (candidate?.finishReason && candidate.finishReason !== "STOP") {
    throw new Error(`Expected Gemini TTS chunk ${chunkIndex} to finish with STOP; got ${candidate.finishReason}, so some of its lines may be missing`);
  }
  const pcm = Buffer.concat(
    parts.map((p) => {
      const bytes = Buffer.from(p.data ?? "", "base64");
      if (/^audio\/(x-)?wav/i.test(p.mimeType ?? "") || bytes.toString("ascii", 0, 4) === "RIFF") return pcmFromWav(bytes, chunkIndex);
      const rate = p.mimeType?.match(/rate=(\d+)/)?.[1];
      if (rate && Number(rate) !== SAMPLE_RATE) {
        throw new Error(`Expected ${SAMPLE_RATE} Hz PCM from Gemini TTS for chunk ${chunkIndex}; got mimeType ${p.mimeType}`);
      }
      return bytes;
    }),
  );
  // One odd-length chunk would shift every later sample by a byte and turn the rest into noise.
  if (pcm.length % BYTES_PER_SAMPLE !== 0) {
    throw new Error(`Expected whole ${BYTES_PER_SAMPLE}-byte samples from Gemini TTS for chunk ${chunkIndex}; got ${pcm.length} bytes`);
  }
  return pcm;
}

/** Estimated dollar cost of an episode's audio output. Pure. */
export function estimateCostUsd(audioTokens: number): number {
  return (audioTokens / TOKENS_PER_MILLION) * USD_PER_MILLION_AUDIO_TOKENS;
}

export interface SynthesizeOptions {
  apiKey: string;
  model: string;
  fetchImpl?: typeof fetch;
  /** Only tests change this: the wait between retries. */
  sleep?: (ms: number) => Promise<void>;
  /** Names this part of the episode in logs and errors ("body", "close"). */
  label?: string;
}

const withoutDelivery = (chunk: ScriptLine[]): ScriptLine[] => chunk.map(({ delivery: _delivery, ...line }) => line);

/** The whole script as one PCM buffer (s16le, 24 kHz, mono). Throws on the first failed chunk. */
export async function synthesize(lines: ScriptLine[], options: SynthesizeOptions): Promise<Buffer> {
  const { apiKey, model, fetchImpl = fetch, sleep, label = "script" } = options;
  const chunks = chunkLines(lines);
  const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const audio: Buffer[] = [];
  let outputTokens = 0;
  const request = async (chunk: ScriptLine[], i: number) => {
    const res = await fetchWithRetry(
      url,
      { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, body: JSON.stringify(ttsRequestBody(chunk)) },
      { attempts: TTS_ATTEMPTS, timeoutMs: TTS_TIMEOUT_MS, fetchImpl, ...(sleep ? { sleep } : {}) },
    );
    const text = await res.text();
    try {
      return { res, text, body: JSON.parse(text) as TtsResponse };
    } catch {
      throw new Error(`Expected JSON from Gemini TTS for ${label} chunk ${i + 1}; got HTTP ${res.status} with body ${text.slice(0, 200)}`);
    }
  };
  let styleRefused = false;
  for (const [i, original] of chunks.entries()) {
    const chunk = styleRefused ? withoutDelivery(original) : original;
    console.log(`[podcast] Attempting TTS ${label} chunk ${i + 1}/${chunks.length}. Model: ${model}, lines: ${chunk.length}`);
    let { res, text, body } = await request(chunk, i);
    // A delivery note is optional; if the model ever refuses the style field, say the lines plainly rather than lose the episode.
    if (res.status === 400 && chunk.some((l) => l.delivery)) {
      console.log(`[podcast] Gemini TTS refused ${label} chunk ${i + 1} with delivery notes (HTTP 400: ${body.error?.message ?? text.slice(0, 200)}); trying once without them`);
      styleRefused = true;
      ({ res, text, body } = await request(withoutDelivery(chunk), i));
    }
    if (!res.ok) {
      throw new Error(`Gemini TTS (${model}) answered HTTP ${res.status} for ${label} chunk ${i + 1}/${chunks.length}: ${body.error?.message ?? text.slice(0, 200)}`);
    }
    const pcm = audioFromResponse(body, i + 1);
    const usage = body.usageMetadata ?? {};
    const seconds = pcm.length / BYTES_PER_SAMPLE / SAMPLE_RATE;
    outputTokens += usage.candidatesTokenCount ?? Math.round(seconds * AUDIO_TOKENS_PER_SECOND);
    console.log(
      `[podcast] TTS ${label} chunk ${i + 1} done. Audio: ${seconds.toFixed(1)}s, tokens prompt/output/total: ${usage.promptTokenCount ?? "?"}/${usage.candidatesTokenCount ?? "?"}/${usage.totalTokenCount ?? "?"}`,
    );
    audio.push(pcm);
  }
  console.log(`[podcast] TTS ${label} finished. Output tokens: ${outputTokens}, estimated cost: $${estimateCostUsd(outputTokens).toFixed(4)}`);
  return Buffer.concat(audio);
}
