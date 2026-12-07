import { expect, test } from "bun:test";
import type { ScriptLine } from "./script";
import { CHUNK_CHARS, audioFromResponse, chunkLines, estimateCostUsd, synthesize, ttsRequestBody } from "./tts";

const line = (text: string, speaker: ScriptLine["speaker"] = "Ada"): ScriptLine => ({ speaker, story: null, text });

test("chunks break only between lines and stay under the character limit", () => {
  const lines = Array.from({ length: 50 }, (_, i) => line("x".repeat(195), i % 2 ? "Ben" : "Ada"));
  const chunks = chunkLines(lines);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.flat()).toEqual(lines);
  for (const chunk of chunks) expect(chunk.map((l) => `${l.speaker}: ${l.text}`).join("\n").length).toBeLessThanOrEqual(CHUNK_CHARS);
  // A line longer than the limit is sent alone rather than cut.
  const long = line("y".repeat(CHUNK_CHARS + 10));
  expect(chunkLines([line("a"), long, line("b")])).toEqual([[line("a")], [long], [line("b")]]);
  expect(chunkLines([])).toEqual([]);
});

test("the request body names both speakers with their voices", () => {
  expect(ttsRequestBody([line("Good morning."), line("Morning, Ada.", "Ben")])).toEqual({
    contents: [{ parts: [{ text: "TTS the following conversation between Ada and Ben, two friendly morning news hosts:\nAda: Good morning.\nBen: Morning, Ada." }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            { speaker: "Ada", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
            { speaker: "Ben", voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } },
          ],
        },
      },
    },
  });
});

const audioResponse = (bytes: number[]) =>
  Response.json({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: Buffer.from(bytes).toString("base64") } }] } }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 25, totalTokenCount: 35 },
  });

test("synthesize posts each chunk with the key header and concatenates the audio in order", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return audioResponse([calls.length, calls.length]);
  }) as unknown as typeof fetch;
  const lines = Array.from({ length: 40 }, (_, i) => line("z".repeat(150), i % 2 ? "Ben" : "Ada"));
  const pcm = await synthesize(lines, { apiKey: "test-key", model: "tts-model", fetchImpl: fakeFetch });
  const expectedChunks = chunkLines(lines).length;
  expect(calls).toHaveLength(expectedChunks);
  expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/tts-model:generateContent");
  expect(calls[0].init.method).toBe("POST");
  expect((calls[0].init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
  expect(JSON.parse(String(calls[0].init.body))).toEqual(ttsRequestBody(chunkLines(lines)[0]));
  expect([...pcm]).toEqual(Array.from({ length: expectedChunks }, (_, i) => [i + 1, i + 1]).flat());
});

test("a non-2xx answer throws with the status and the API's message", async () => {
  const fakeFetch = (async () => Response.json({ error: { code: 403, message: "Billing is not enabled", status: "PERMISSION_DENIED" } }, { status: 403 })) as unknown as typeof fetch;
  await expect(synthesize([line("Hi.")], { apiKey: "k", model: "m", fetchImpl: fakeFetch })).rejects.toThrow(
    "Gemini TTS (m) answered HTTP 403 for chunk 1/1: Billing is not enabled",
  );
});

test("a response without audio, or at the wrong rate, is an error", () => {
  expect(() => audioFromResponse({ candidates: [{ finishReason: "SAFETY" }] }, 2)).toThrow("got finishReason SAFETY");
  expect(() => audioFromResponse({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;rate=16000", data: "AAA=" } }] } }] }, 1)).toThrow(
    "Expected 24000 Hz PCM",
  );
});

test("cost estimate: one minute of audio is 1500 tokens, about 1.35 cents", () => {
  expect(estimateCostUsd(60 * 25)).toBeCloseTo(0.0135, 6);
});
