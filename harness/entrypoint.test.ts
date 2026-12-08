import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EXIT_SKIPPED } from "./podcast";

const root = join(import.meta.dir, "..");

/** Steps publish() runs for one podcast exit code (docker/entrypoint-order-probe.sh stubs build, publish, podcast, notify and push). */
function steps(podcastExit: number, publishFailOn = 0): string {
  const run = spawnSync("bash", [join(root, "docker/entrypoint-order-probe.sh"), join(root, "docker/entrypoint.sh"), String(podcastExit)], {
    encoding: "utf8",
    timeout: 20_000,
    env: { ...process.env, PUBLISH_FAIL_ON: String(publishFailOn) },
  });
  if (run.status !== 0) throw new Error(`Expected the order probe to exit 0; got ${run.status}: ${run.stderr}`);
  return run.stdout.trim().replace(/^podcast exit \d+: /, "");
}

test.each([
  ["an episode was made", 0, "build publish push podcast publish"],
  ["the podcast skipped (no key)", EXIT_SKIPPED, "build publish push podcast"],
  ["the podcast failed", 1, "build publish push podcast notify"],
  ["the podcast timed out", 124, "build publish push podcast notify"],
])("the page publishes before the podcast runs when %s", (_name, exit, expected) => {
  expect(steps(exit)).toBe(expected);
});

test("a made episode whose second publish fails sends a ping; the page is already up", () => {
  expect(steps(0, 2)).toBe("build publish push podcast publish notify");
});

test("podcast.ts exits EXIT_SKIPPED without GEMINI_API_KEY, the code entrypoint.sh treats as a quiet skip", () => {
  const env = { ...process.env };
  delete env.GEMINI_API_KEY;
  const run = spawnSync("bun", [join(root, "harness/podcast.ts"), "/nonexistent-site"], { encoding: "utf8", env });
  expect(run.status).toBe(EXIT_SKIPPED);
  expect(readFileSync(join(root, "docker/entrypoint.sh"), "utf8")).toContain(`PODCAST_EXIT_SKIPPED=${EXIT_SKIPPED}`);
});
