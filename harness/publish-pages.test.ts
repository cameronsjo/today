import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const git = (args: string[], cwd?: string) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.hooksPath=/dev/null", ...args], { cwd, encoding: "utf8" });

/** A local bare repo standing in for gh-pages, seeded with two days of episodes and their transcripts. */
function pagesRemote(): string {
  const remote = join(mkdtempSync(join(tmpdir(), "pages-")), "remote.git");
  git(["init", "-q", "--bare", remote]);
  const seed = mkdtempSync(join(tmpdir(), "seed-"));
  git(["init", "-q", "-b", "gh-pages"], seed);
  mkdirSync(join(seed, "podcast"));
  for (const f of ["2026-12-07.json", "2026-12-07.vtt", "2026-12-08.json", "2026-12-08.vtt"]) writeFileSync(join(seed, "podcast", f), `old ${f}`);
  writeFileSync(join(seed, "index.html"), '<meta name="built-at" content="2026-12-08">');
  writeFileSync(join(seed, "homepage.js"), "x");
  git(["add", "-A"], seed);
  git(["commit", "-q", "-m", "seed"], seed);
  git(["push", "-q", remote, "gh-pages"], seed);
  return remote;
}

/**
 * Publish a site whose podcast/ holds a sidecar for `made` (as if podcast.ts just made it, so EPISODE_MADE names it)
 * plus any `alsoLocal` sidecars a long-lived container already holds; returns the transcripts on gh-pages.
 */
function publishMade(remote: string, made: string, alsoLocal: string[] = []): string[] {
  const site = mkdtempSync(join(tmpdir(), "site-"));
  mkdirSync(join(site, "podcast"));
  writeFileSync(join(site, "index.html"), `<meta name="built-at" content="${made}">`);
  writeFileSync(join(site, "homepage.js"), "y");
  for (const d of [made, ...alsoLocal]) writeFileSync(join(site, "podcast", `${d}.json`), "{}");
  const run = spawnSync("bash", [join(root, "docker/publish-pages.sh")], {
    encoding: "utf8",
    env: { ...process.env, PAGES_REPO: "o/r", DEPLOY_KEY_B64: Buffer.from("k").toString("base64"), PAGES_REMOTE: remote, SITE_DIR: site, EPISODE_MADE: made, GIT_CONFIG_GLOBAL: "/dev/null" },
  });
  if (run.status !== 0) throw new Error(`publish-pages.sh exited ${run.status}: ${run.stderr}`);
  return git(["--git-dir", remote, "ls-tree", "--name-only", "gh-pages", "podcast/"]).stdout.split("\n").filter((f) => f.endsWith(".vtt"));
}

test("a re-made episode drops the old transcript for its date; other days' transcripts carry forward", () => {
  const remote = pagesRemote();
  expect(publishMade(remote, "2026-12-08")).toEqual(["podcast/2026-12-07.vtt"]);
}, 30_000);

test("a sidecar the container already holds does not stop its transcript carrying forward", () => {
  const remote = pagesRemote();
  expect(publishMade(remote, "2026-12-09", ["2026-12-07", "2026-12-08"])).toEqual(["podcast/2026-12-07.vtt", "podcast/2026-12-08.vtt"]);
}, 30_000);
