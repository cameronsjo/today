/**
 * Today's episode of The Context podcast: read the built page, have Claude write
 * a two-host script from it, check every fact against the page, read it aloud
 * with Gemini TTS, and encode site/podcast/<date>.mp3 plus its <date>.json
 * sidecar. publish-pages.sh then carries old episodes forward and writes the
 * feed (podcast/feed.ts).
 *
 * It runs after today's page is already live. Exit 0 means an episode was
 * made and entrypoint.sh publishes again to add it. Without GEMINI_API_KEY it
 * skips and exits EXIT_SKIPPED (3). Any failure, or a script that fails the
 * grounding check, exits 1 and entrypoint.sh sends a failure ping.
 *
 * Run: bun harness/podcast.ts <site-dir>     (entrypoint.sh does, after the page publishes)
 */
import Anthropic from "@anthropic-ai/sdk";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bunSpawner, encodeMp3, type Spawner } from "./podcast/audio";
import { parseEdition } from "./podcast/edition";
import { episodeTitle, type EpisodeMeta } from "./podcast/feed";
import { MIN_STORIES, groundScript } from "./podcast/ground";
import { scriptModel, writeScript, type ScriptClient } from "./podcast/script";
import { synthesize, ttsModel } from "./podcast/tts";

/** The container's local date, the same day `date +%F` gives publish-pages.sh. Pure. */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export interface PodcastDeps {
  siteDir: string;
  env: Record<string, string | undefined>;
  now: Date;
  /** Called only once the episode is going ahead, so a skip needs no Anthropic key. */
  makeClient: () => ScriptClient;
  fetchImpl?: typeof fetch;
  spawn?: Spawner;
}

export type PodcastResult = { status: "skipped"; reason: string } | { status: "made"; date: string; mp3: string; durationSeconds: number };

const log = (msg: string) => console.log(`[podcast] ${msg}`);

export async function makeEpisode(deps: PodcastDeps): Promise<PodcastResult> {
  const { siteDir, env, now, makeClient, fetchImpl = fetch, spawn = bunSpawner } = deps;
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const reason = "GEMINI_API_KEY is not set";
    log(`Skipping today's episode: ${reason}. Set it on the container to make one.`);
    return { status: "skipped", reason };
  }

  const date = localDate(now);
  const indexPath = join(siteDir, "index.html");
  if (!existsSync(indexPath)) throw new Error(`Expected the built page at ${indexPath}; it is missing. Run pnpm site:build first.`);
  const edition = parseEdition(readFileSync(indexPath, "utf-8"));
  log(`Read the edition. Date: ${date}, stories: ${edition.stories.length}, page text: ${edition.fullText.length} chars`);
  // Checked before any paid call: a page this thin can't make an episode.
  if (edition.stories.length < MIN_STORIES) {
    throw new Error(`Expected at least ${MIN_STORIES} stories marked data-story in ${indexPath}; found ${edition.stories.length}`);
  }

  const model = scriptModel(env);
  log(`Attempting script. Model: ${model}`);
  const dayLabel = episodeTitle(date).replace(/^.* · /, "");
  const script = await writeScript(makeClient(), edition, model, dayLabel);
  const words = script.reduce((n, l) => n + l.text.split(/\s+/).length, 0);
  log(`Script received. Lines: ${script.length}, words: ${words}`);

  const grounded = groundScript(script, edition, { date });
  for (const { line, reason } of grounded.dropped) log(`Dropped a line that failed the grounding check. Reason: ${reason}. Line: ${line.speaker} (story ${line.story ?? "none"}): ${line.text}`);
  if (grounded.skip) {
    throw new Error(`Grounding check skipped today's episode: ${grounded.reason}. Expected at most a few dropped lines and ${MIN_STORIES}+ stories covered; see the dropped lines above.`);
  }
  log(`Grounding check passed. Kept: ${grounded.kept.length}, dropped: ${grounded.dropped.length}`);
  // The full script in the build log, so a check of the audio can be traced back to the text.
  for (const l of grounded.kept) log(`Script: ${l.speaker} (story ${l.story ?? "none"}): ${l.text}`);

  const tts = ttsModel(env);
  log(`Attempting speech. Model: ${tts}`);
  const pcm = await synthesize(grounded.kept, { apiKey, model: tts, fetchImpl });

  const dir = join(siteDir, "podcast");
  mkdirSync(dir, { recursive: true });
  const file = `${date}.mp3`;
  const mp3 = join(dir, file);
  // Encode beside the final name and rename on success, so a crash or a kill by
  // entrypoint.sh's time limit never leaves a half-written <date>.mp3 for the feed.
  // publish-pages.sh removes any leftover .part before it pushes.
  const partial = `${mp3}.part`;
  let durationSeconds: number;
  try {
    ({ durationSeconds } = await encodeMp3(pcm, partial, spawn));
  } catch (err) {
    rmSync(partial, { force: true });
    throw err;
  }

  const covered = [...new Set(grounded.kept.flatMap((l) => (l.story === null ? [] : [l.story])))];
  const meta: EpisodeMeta = {
    date,
    file,
    title: episodeTitle(date),
    durationSeconds,
    publishedAt: now.toISOString(),
    stories: covered.flatMap((i) => edition.stories.filter((s) => s.index === i).map((s) => ({ headline: s.headline, link: s.link }))),
  };
  // Sidecar first, MP3 last: a kill in between leaves a sidecar with no MP3, which the feed skips,
  // rather than a finished MP3 described by an earlier run's sidecar.
  writeFileSync(join(dir, `${date}.json`), JSON.stringify(meta, null, 2));
  renameSync(partial, mp3);
  log(`Successfully made today's episode. File: ${mp3}, duration: ${durationSeconds.toFixed(0)}s, stories: ${covered.length}`);
  return { status: "made", date, mp3, durationSeconds };
}

/** CLI exit code for a deliberate skip (no GEMINI_API_KEY): no episode, nothing to publish, nothing to report. entrypoint.sh reads it. */
export const EXIT_SKIPPED = 3;

if (import.meta.main) {
  const siteDir = process.argv[2];
  if (!siteDir) throw new Error("usage: bun harness/podcast.ts <site-dir>");
  const env = process.env;
  try {
    // Checked here so a missing key fails before any work, while a missing GEMINI_API_KEY still skips quietly.
    if (env.GEMINI_API_KEY?.trim() && !env.ANTHROPIC_API_KEY) throw new Error("Expected ANTHROPIC_API_KEY to write the script; it is not set");
    const result = await makeEpisode({ siteDir, env, now: new Date(), makeClient: () => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) });
    if (result.status === "skipped") process.exit(EXIT_SKIPPED);
  } catch (err) {
    console.error(`[podcast] Encountered an error while making today's episode; no episode today. ${(err as Error).message}`);
    process.exit(1);
  }
}
