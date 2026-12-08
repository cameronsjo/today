import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EXIT_SKIPPED } from "./podcast";

const root = join(import.meta.dir, "..");

/** Steps publish() runs for one podcast exit code (docker/entrypoint-order-probe.sh stubs build, publish, podcast, notify and push). */
function steps(podcastExit: number, publishFailOn = 0, extraEnv: Record<string, string> = {}): string {
  const run = spawnSync("bash", [join(root, "docker/entrypoint-order-probe.sh"), join(root, "docker/entrypoint.sh"), String(podcastExit)], {
    encoding: "utf8",
    timeout: 20_000,
    env: { ...process.env, PUBLISH_FAIL_ON: String(publishFailOn), ...extraEnv },
  });
  if (run.status !== 0) throw new Error(`Expected the order probe to exit 0; got ${run.status}: ${run.stderr}`);
  return run.stdout.trim().replace(/^podcast exit \d+: /, "");
}

test.each([
  ["an episode was made", 0, "build publish push podcast publish made transcribe"],
  ["the podcast skipped (no key)", EXIT_SKIPPED, "build publish push podcast"],
  ["the podcast failed", 1, "build publish push podcast notify"],
  ["the podcast timed out", 124, "build publish push podcast notify"],
])("the page publishes before the podcast runs when %s", (_name, exit, expected) => {
  expect(steps(exit)).toBe(expected);
});

test("a made episode whose second publish fails sends a ping; the page is already up", () => {
  expect(steps(0, 2)).toBe("build publish push podcast publish made notify");
});

test("podcast.ts exits EXIT_SKIPPED without GEMINI_API_KEY, the code entrypoint.sh treats as a quiet skip", () => {
  const env = { ...process.env };
  delete env.GEMINI_API_KEY;
  const run = spawnSync("bun", [join(root, "harness/podcast.ts"), "/nonexistent-site"], { encoding: "utf8", env });
  expect(run.status).toBe(EXIT_SKIPPED);
  expect(readFileSync(join(root, "docker/entrypoint.sh"), "utf8")).toContain(`PODCAST_EXIT_SKIPPED=${EXIT_SKIPPED}`);
});

test("each run's output is kept in LOG_DIR/<date>.log, and logs past LOG_KEEP_DAYS are pruned", () => {
  const dir = mkdtempSync(join(tmpdir(), "newtab-logs-"));
  try {
    const daysAgo = (name: string, days: number) => {
      const path = join(dir, name);
      writeFileSync(path, "old run\n");
      const t = Date.now() / 1000 - days * 86_400;
      utimesSync(path, t, t);
      return path;
    };
    const stale = daysAgo("2000-01-01.log", 20);
    const recent = daysAgo("2000-01-02.log", 5);
    expect(steps(0, 0, { PROBE_WRAP: "logged", LOG_DIR: dir })).toBe("build publish push podcast publish made transcribe");
    const today = spawnSync("date", ["+%F"], { encoding: "utf8" }).stdout.trim();
    expect(readFileSync(join(dir, `${today}.log`), "utf8")).toContain("STEP podcast");
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(recent)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an unwritable LOG_DIR still runs the build", () => {
  expect(steps(0, 0, { PROBE_WRAP: "logged", LOG_DIR: "/dev/null/logs" })).toBe("build publish push podcast publish made transcribe");
});

test.each([
  ["a transcript was written: a third publish adds it", "0", "build publish push podcast publish made transcribe publish"],
  ["the transcriber is not configured: a quiet skip", "3", "build publish push podcast publish made transcribe"],
  ["the transcript failed: transcribe.ts pings itself, nothing more", "1", "build publish push podcast publish made transcribe"],
  ["the transcript timed out: a ping, and the episode stays up", "124", "build publish push podcast publish made transcribe notify"],
  ["the transcript ignored the timeout and was killed: a ping too", "137", "build publish push podcast publish made transcribe notify"],
])("after the episode is live, %s", (_name, rc, expected) => {
  expect(steps(0, 0, { TRANSCRIBE_RC: rc })).toBe(expected);
});

test("a transcript that hangs is stopped at TRANSCRIBE_TIME_LIMIT and reported; the episode publish is already done", () => {
  expect(steps(0, 0, { TRANSCRIBE_TIME_LIMIT: "1s", TRANSCRIBE_SLEEP: "30" })).toBe("build publish push podcast publish made transcribe notify");
});

test("transcribe.ts exits EXIT_SKIPPED without TRANSCRIBE_BASE_URL", () => {
  const env = { ...process.env };
  delete env.TRANSCRIBE_BASE_URL;
  const run = spawnSync("bun", [join(root, "harness/transcribe.ts"), "/nonexistent-site"], { encoding: "utf8", env });
  expect(run.status).toBe(EXIT_SKIPPED);
});
