import { expect, test } from "bun:test";
import { encodeMp3, ffmpegArgs, pcmDurationSeconds, type Spawner } from "./audio";

const ONE_SECOND = new Uint8Array(24_000 * 2);

test("duration comes from the sample count", () => {
  expect(pcmDurationSeconds(ONE_SECOND)).toBe(1);
  expect(pcmDurationSeconds(new Uint8Array(24_000 * 2 * 90))).toBe(90);
});

test("encodeMp3 pipes the PCM into ffmpeg with the podcast settings", async () => {
  const calls: Array<{ command: string; args: string[]; bytes: number }> = [];
  const spawn: Spawner = async (command, args, stdin) => {
    calls.push({ command, args, bytes: stdin.length });
    return { exitCode: 0, stderr: "" };
  };
  expect(await encodeMp3(ONE_SECOND, "/out/2026-12-07.mp3", spawn)).toEqual({ durationSeconds: 1 });
  expect(calls).toEqual([{ command: "ffmpeg", args: ffmpegArgs("/out/2026-12-07.mp3"), bytes: ONE_SECOND.length }]);
  expect(ffmpegArgs("/out/x.mp3").join(" ")).toBe(
    "-hide_banner -loglevel error -y -f s16le -ar 24000 -ac 1 -i - -af loudnorm=I=-16:TP=-1.5:LRA=11 -codec:a libmp3lame -b:a 64k -ac 1 -ar 24000 -f mp3 /out/x.mp3",
  );
});

test("an ffmpeg failure throws with its stderr, and empty or odd-length PCM is refused before spawning", async () => {
  let spawned = 0;
  const failing: Spawner = async () => {
    spawned++;
    return { exitCode: 1, stderr: "Unknown encoder 'libmp3lame'" };
  };
  await expect(encodeMp3(ONE_SECOND, "/out/x.mp3", failing)).rejects.toThrow("ffmpeg exited 1 encoding /out/x.mp3: Unknown encoder 'libmp3lame'");
  await expect(encodeMp3(new Uint8Array(0), "/out/x.mp3", failing)).rejects.toThrow("got 0 bytes");
  await expect(encodeMp3(new Uint8Array(3), "/out/x.mp3", failing)).rejects.toThrow("got 3 bytes");
  expect(spawned).toBe(1);
});
