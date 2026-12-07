/**
 * Read the script aloud with Gemini's multi-speaker TTS. Each request carries a
 * chunk of whole lines; the raw PCM from each is concatenated in order.
 *
 * Gemini returns 16-bit little-endian mono PCM at 24 kHz, base64 in
 * the inlineData parts of candidates[0].
 */
import { fetchWithRetry } from "../fetch-retry";
import { HOSTS, type Host, type ScriptLine } from "./script";

export const DEFAULT_TTS_MODEL = "gemini-3.8-flash-tts";
/** Most characters of script per TTS request; chunks break only between lines. */
export const CHUNK_CHARS = 3000;
export const SAMPLE_RATE = 24_000;
export const BYTES_PER_SAMPLE = 2;
/**
 * A chunk of ~3000 characters is a few minutes of audio. Two tries of 150s for
 * each of ~3 chunks stays inside entrypoint.sh's 15-minute limit, and a retry
 * after a timeout can bill the same audio twice, so one retry is enough.
 */
const TTS_TIMEOUT_MS = 150_000;
const TTS_ATTEMPTS = 2;
/** Gemini TTS output pricing: $9 per million audio tokens, at 25 tokens per second of audio. */
export const USD_PER_MILLION_AUDIO_TOKENS = 9;
export const AUDIO_TOKENS_PER_SECOND = 25;
const TOKENS_PER_MILLION = 1_000_000;

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const VOICES: Record<Host, string> = { Ada: "Kore", Ben: "Puck" };
const PREAMBLE = `TTS the following conversation between ${HOSTS.join(" and ")}, two friendly morning news hosts:`;

export const ttsModel = (env: Record<string, string | undefined> = process.env): string => env.PODCAST_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL;

const speak = (line: ScriptLine) => `${line.speaker}: ${line.text}`;

/** Group consecutive lines into chunks of at most maxChars of dialogue. A single longer line gets a chunk to itself. Pure. */
export function chunkLines(lines: ScriptLine[], maxChars: number = CHUNK_CHARS): ScriptLine[][] {
  const chunks: ScriptLine[][] = [];
  let current: ScriptLine[] = [];
  let size = 0;
  for (const line of lines) {
    const length = speak(line).length;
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
    contents: [{ parts: [{ text: `${PREAMBLE}\n${chunk.map(speak).join("\n")}` }] }],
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

/** The audio from one response, checked to be the PCM format the encoder expects. Pure. */
export function audioFromResponse(body: TtsResponse, chunkIndex: number): Buffer {
  const candidate = body.candidates?.[0];
  const parts = (candidate?.content?.parts ?? []).flatMap((p) => (p.inlineData?.data ? [p.inlineData] : []));
  const inline = parts[0];
  if (!inline?.data) {
    throw new Error(`Expected inline audio in Gemini TTS response for chunk ${chunkIndex}; got finishReason ${candidate?.finishReason ?? "none"} and ${body.candidates?.length ?? 0} candidates`);
  }
  const rate = inline.mimeType?.match(/rate=(\d+)/)?.[1];
  if (rate && Number(rate) !== SAMPLE_RATE) {
    throw new Error(`Expected ${SAMPLE_RATE} Hz PCM from Gemini TTS for chunk ${chunkIndex}; got mimeType ${inline.mimeType}`);
  }
  const pcm = Buffer.concat(parts.map((p) => Buffer.from(p.data ?? "", "base64")));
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
}

/** The whole script as one PCM buffer (s16le, 24 kHz, mono). Throws on the first failed chunk. */
export async function synthesize(lines: ScriptLine[], options: SynthesizeOptions): Promise<Buffer> {
  const { apiKey, model, fetchImpl = fetch, sleep } = options;
  const chunks = chunkLines(lines);
  const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const audio: Buffer[] = [];
  let outputTokens = 0;
  for (const [i, chunk] of chunks.entries()) {
    console.log(`[podcast] Attempting TTS chunk ${i + 1}/${chunks.length}. Model: ${model}, lines: ${chunk.length}`);
    const res = await fetchWithRetry(
      url,
      { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey }, body: JSON.stringify(ttsRequestBody(chunk)) },
      { attempts: TTS_ATTEMPTS, timeoutMs: TTS_TIMEOUT_MS, fetchImpl, ...(sleep ? { sleep } : {}) },
    );
    const text = await res.text();
    let body: TtsResponse;
    try {
      body = JSON.parse(text) as TtsResponse;
    } catch {
      throw new Error(`Expected JSON from Gemini TTS for chunk ${i + 1}; got HTTP ${res.status} with body ${text.slice(0, 200)}`);
    }
    if (!res.ok) {
      throw new Error(`Gemini TTS (${model}) answered HTTP ${res.status} for chunk ${i + 1}/${chunks.length}: ${body.error?.message ?? text.slice(0, 200)}`);
    }
    const pcm = audioFromResponse(body, i + 1);
    const usage = body.usageMetadata ?? {};
    const seconds = pcm.length / BYTES_PER_SAMPLE / SAMPLE_RATE;
    outputTokens += usage.candidatesTokenCount ?? Math.round(seconds * AUDIO_TOKENS_PER_SECOND);
    console.log(
      `[podcast] TTS chunk ${i + 1} done. Audio: ${seconds.toFixed(1)}s, tokens prompt/output/total: ${usage.promptTokenCount ?? "?"}/${usage.candidatesTokenCount ?? "?"}/${usage.totalTokenCount ?? "?"}`,
    );
    audio.push(pcm);
  }
  console.log(`[podcast] TTS finished. Output tokens: ${outputTokens}, estimated cost: $${estimateCostUsd(outputTokens).toFixed(4)}`);
  return Buffer.concat(audio);
}
