/**
 * Encode the TTS PCM as a podcast MP3 with ffmpeg: loudness-normalized to the
 * usual podcast target (-16 LUFS) and 64 kbps mono, about 0.5 MB a minute.
 */
import type { ScriptLine } from "./script";
import { BYTES_PER_SAMPLE, SAMPLE_RATE } from "./tts";

const CHANNELS = 1;
const LOUDNORM = "loudnorm=I=-16:TP=-1.5:LRA=11";
const BITRATE = "64k";
/** How much of ffmpeg's stderr a failure message carries. */
const STDERR_TAIL_CHARS = 1500;

/** A breath before the close, so the last story doesn't run into the sign-off. */
export const CLOSING_PAUSE_SECONDS = 0.8;
/** Silence after the last word, so the episode ends instead of cutting off. */
export const END_PAD_SECONDS = 1.5;

/** Seconds of silence as s16le mono PCM at 24 kHz. Pure. */
export function silencePcm(seconds: number): Buffer {
  return Buffer.alloc(Math.round(seconds * SAMPLE_RATE) * BYTES_PER_SAMPLE * CHANNELS);
}

/**
 * The script split before its close: the close starts at the last story-null line
 * that comes before the last story line (the "before you go" turn, or failing that
 * the last segment's transition). With no such line the whole script is the body.
 * Voiced separately, the two halves get a pause between them. Pure.
 */
export function splitClosing(lines: ScriptLine[]): { body: ScriptLine[]; closing: ScriptLine[] } {
  const lastStory = lines.findLastIndex((l) => l.story !== null);
  const start = lines.slice(0, Math.max(lastStory, 0)).findLastIndex((l) => l.story === null);
  if (lastStory < 0 || start <= 0) return { body: lines, closing: [] };
  return { body: lines.slice(0, start), closing: lines.slice(start) };
}

/** Playing time of s16le mono PCM at 24 kHz. Pure. */
export function pcmDurationSeconds(pcm: Uint8Array): number {
  return pcm.length / (BYTES_PER_SAMPLE * CHANNELS) / SAMPLE_RATE;
}

/** The ffmpeg command line: raw PCM on stdin, MP3 at outPath. Pure. */
export function ffmpegArgs(outPath: string): string[] {
  return [
    "-hide_banner",
    "-loglevel", "error",
    "-y",
    "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", String(CHANNELS), "-i", "-",
    "-af", LOUDNORM,
    // loudnorm resamples to 192 kHz internally; bring it back to the voice's own rate.
    "-codec:a", "libmp3lame", "-b:a", BITRATE, "-ac", String(CHANNELS), "-ar", String(SAMPLE_RATE),
    "-f", "mp3",
    outPath,
  ];
}

/** Runs a command with stdin; resolves its exit code and stderr. Injected so tests don't need ffmpeg. */
export type Spawner = (command: string, args: string[], stdin: Uint8Array) => Promise<{ exitCode: number; stderr: string }>;

export const bunSpawner: Spawner = async (command, args, stdin) => {
  const proc = Bun.spawn([command, ...args], { stdin: "pipe", stdout: "ignore", stderr: "pipe" });
  proc.stdin.write(stdin);
  await proc.stdin.end();
  const [exitCode, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
  return { exitCode, stderr };
};

/** Write pcm to outPath as MP3; resolves the episode's duration in seconds. */
export async function encodeMp3(pcm: Uint8Array, outPath: string, spawn: Spawner = bunSpawner): Promise<{ durationSeconds: number }> {
  if (!pcm.length || pcm.length % (BYTES_PER_SAMPLE * CHANNELS) !== 0) {
    throw new Error(`Expected non-empty 16-bit mono PCM; got ${pcm.length} bytes`);
  }
  const durationSeconds = pcmDurationSeconds(pcm);
  console.log(`[podcast] Attempting MP3 encode. Path: ${outPath}, duration: ${durationSeconds.toFixed(1)}s`);
  const { exitCode, stderr } = await spawn("ffmpeg", ffmpegArgs(outPath), pcm);
  if (exitCode !== 0) throw new Error(`ffmpeg exited ${exitCode} encoding ${outPath}: ${stderr.trim().slice(-STDERR_TAIL_CHARS) || "(no stderr)"}`);
  return { durationSeconds };
}
