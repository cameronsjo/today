import { expect, test } from "bun:test";
import type { ScriptLine } from "./script";
import { CHUNK_CHARS, audioFromResponse, chunkLines, estimateCostUsd, pcmFromWav, numberWords, speakable, synthesize, ttsRequestBody } from "./tts";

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
    contents: [{ parts: [{ text: "Good morning.", speechMetadata: { speaker: "Ada" } }, { text: "Morning, Ada.", speechMetadata: { speaker: "Ben" } }] }],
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
    "Gemini TTS (m) answered HTTP 403 for script chunk 1/1: Billing is not enabled",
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

/** A WAV file the way gemini-3.8-flash-tts returns one: RIFF header, fmt chunk, data chunk. */
function wav(samples: Buffer, { rate = 24_000, channels = 1, bits = 16, extraChunk = false } = {}): Buffer {
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0, "ascii");
  fmt.writeUInt32LE(16, 4);
  fmt.writeUInt16LE(1, 8);
  fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(rate, 12);
  fmt.writeUInt32LE((rate * channels * bits) / 8, 16);
  fmt.writeUInt16LE((channels * bits) / 8, 20);
  fmt.writeUInt16LE(bits, 22);
  // An odd-sized chunk before the data, to prove the parser honours padding.
  const list = extraChunk ? Buffer.concat([Buffer.from("LIST"), Buffer.from([3, 0, 0, 0]), Buffer.from("abc"), Buffer.from([0])]) : Buffer.alloc(0);
  const dataHead = Buffer.alloc(8);
  dataHead.write("data", 0, "ascii");
  dataHead.writeUInt32LE(samples.length, 4);
  const body = Buffer.concat([Buffer.from("WAVE"), fmt, list, dataHead, samples]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, "ascii");
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

test("keeps only the samples from a WAV response, header and extra chunks dropped", () => {
  const samples = Buffer.from([1, 2, 3, 4, 5, 6]);
  expect(pcmFromWav(wav(samples), 1)).toEqual(samples);
  expect(pcmFromWav(wav(samples, { extraChunk: true }), 1)).toEqual(samples);
  const response = { candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: wav(samples).toString("base64") } }] } }] };
  expect(audioFromResponse(response, 1)).toEqual(samples);
});

test("refuses a WAV that isn't mono 24 kHz 16-bit, or isn't a WAV at all", () => {
  const samples = Buffer.from([1, 2]);
  expect(() => pcmFromWav(wav(samples, { rate: 44_100 }), 3)).toThrow("got format 1, 1 channels, 44100 Hz, 16-bit");
  expect(() => pcmFromWav(wav(samples, { channels: 2 }), 3)).toThrow("2 channels");
  expect(() => pcmFromWav(Buffer.from("not a wav file"), 3)).toThrow("Expected a RIFF/WAVE file");
});

test("speaks money, percentages and scaled figures as words; leaves versions and identifiers", () => {
  expect(speakable("Cognition raised at $78B, three months after $48B.")).toBe("Cognition raised at seventy-eight billion dollars, three months after forty-eight billion dollars.");
  expect(speakable("from $900M to $1.4B, up 83.7%, with a 400K context")).toBe("from nine hundred million dollars to one point four billion dollars, up eighty-three point seven percent, with a 400K context");
  expect(speakable("New 4K monitors at $5.99 and $1,299.50")).toBe("New 4K monitors at five dollars and ninety-nine cents and one thousand two hundred ninety-nine dollars and fifty cents");
  expect(speakable("more than $3 billion and $1,200 a year")).toBe("more than three billion dollars and one thousand two hundred dollars a year");
  expect(speakable("Claude Code 2.1.3, v2.1.337, P-256 keys, GPT-5, order 14412, 4 December")).toBe("Claude Code 2.1.3, v2.1.337, P-256 keys, GPT-5, order 14412, 4 December");
  expect(ttsRequestBody([line("A $48B round.")]).contents[0].parts[0].text).toBe("A forty-eight billion dollars round.");
});

test("reads dollars and cents the way a person would", () => {
  expect(speakable("$1.50")).toBe("one dollar and fifty cents");
  expect(speakable("$0.99")).toBe("ninety-nine cents");
  expect(speakable("$5.00")).toBe("five dollars");
  expect(speakable("$2.01")).toBe("two dollars and one cent");
});

test("numberWords covers the shapes a script uses", () => {
  expect(numberWords("0")).toBe("zero");
  expect(numberWords("15")).toBe("fifteen");
  expect(numberWords("78")).toBe("seventy-eight");
  expect(numberWords("100")).toBe("one hundred");
  expect(numberWords("1,200")).toBe("one thousand two hundred");
  expect(numberWords("2000005")).toBe("two million five");
  expect(numberWords("4.8")).toBe("four point eight");
});

test("refuses a chunk Gemini cut short, even with audio in it", () => {
  const audio = { inlineData: { mimeType: "audio/L16;rate=24000", data: Buffer.from([1, 2]).toString("base64") } };
  expect(() => audioFromResponse({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [audio] } }] }, 2)).toThrow("got MAX_TOKENS");
  expect(audioFromResponse({ candidates: [{ finishReason: "STOP", content: { parts: [audio] } }] }, 2)).toEqual(Buffer.from([1, 2]));
});

test("a delivery note goes to Gemini as that turn's style; a line without one sends none", () => {
  const body = ttsRequestBody([
    { speaker: "Ada", story: 1, text: "Well, that's one way to ship.", delivery: "amused" },
    { speaker: "Ben", story: 1, text: "I'd hold off." },
  ]);
  expect(body.contents[0].parts).toEqual([
    { text: "Well, that's one way to ship.", speechMetadata: { speaker: "Ada", style: "amused" } },
    { text: "I'd hold off.", speechMetadata: { speaker: "Ben" } },
  ]);
});

test("a 400 on a chunk with delivery notes is retried once without them", async () => {
  const bodies: unknown[] = [];
  const pcm = Buffer.alloc(24_000 * 2).toString("base64");
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    const sent = JSON.parse(String(init.body));
    bodies.push(sent);
    const styled = sent.contents[0].parts.some((p: { speechMetadata: { style?: string } }) => p.speechMetadata.style);
    return styled
      ? Response.json({ error: { message: "Unknown field style" } }, { status: 400 })
      : Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm } }] } }] });
  }) as unknown as typeof fetch;
  const out = await synthesize([{ speaker: "Ada", story: 1, text: "Well then.", delivery: "amused" }], { apiKey: "k", model: "m", fetchImpl: fakeFetch });
  expect(out.length).toBe(24_000 * 2);
  expect(bodies).toHaveLength(2);
  expect(JSON.stringify(bodies[1])).not.toContain("style");
});

test("a 400 on a chunk without delivery notes is not retried", async () => {
  let calls = 0;
  const fakeFetch = (async () => (calls++, Response.json({ error: { message: "Bad request" } }, { status: 400 }))) as unknown as typeof fetch;
  await expect(synthesize([line("Hi.")], { apiKey: "k", model: "m", fetchImpl: fakeFetch, label: "close" })).rejects.toThrow("HTTP 400 for close chunk 1/1: Bad request");
  expect(calls).toBe(1);
});

test("once a style is refused, later chunks are sent without delivery notes", async () => {
  const bodies: string[] = [];
  const pcm = Buffer.alloc(24_000 * 2).toString("base64");
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    bodies.push(String(init.body));
    return String(init.body).includes('"style"')
      ? Response.json({ error: { message: "Unknown field style" } }, { status: 400 })
      : Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm } }] } }] });
  }) as unknown as typeof fetch;
  const long = "word ".repeat(700).trim();
  await synthesize(
    [
      { speaker: "Ada", story: 1, text: long, delivery: "amused" },
      { speaker: "Ben", story: 1, text: long, delivery: "skeptical" },
    ],
    { apiKey: "k", model: "m", fetchImpl: fakeFetch },
  );
  expect(bodies).toHaveLength(3);
  expect(bodies[2]).not.toContain('"style"');
});
