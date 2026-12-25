/**
 * Today's episode of The Context podcast: read the built page, have Claude write
 * a two-host script from it, check every fact against the page, read it aloud
 * with Gemini TTS, and encode the MP3 plus site/podcast/<date>.json, its
 * sidecar. With PODCAST_STORE set the MP3 goes to that audio store
 * (podcast/store.ts) and never into the site; otherwise it is
 * site/podcast/<date>.mp3. publish-pages.sh then carries old episodes forward
 * and writes the feed (podcast/feed.ts).
 *
 * It runs after today's page is already live. Exit 0 means an episode was
 * made and entrypoint.sh publishes again to add it. Without GEMINI_API_KEY it
 * skips and exits EXIT_SKIPPED (3). Any failure, or a script that fails the
 * grounding check, exits 1 and entrypoint.sh sends a failure ping.
 *
 * Run: bun harness/podcast.ts <site-dir>     (entrypoint.sh does, after the page publishes)
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { claudeClient, missingClaudeAuth } from "./claude-client";
import { CLOSING_PAUSE_SECONDS, END_PAD_SECONDS, bunSpawner, encodeMp3, silencePcm, splitClosing, type Spawner } from "./podcast/audio";
import { parseEdition, storySummary } from "./podcast/edition";
import { datesToPrune, episodeTitle, keepFromEnv, readEpisodes, type EpisodeMeta } from "./podcast/feed";
import { MIN_STORIES, groundScript } from "./podcast/ground";
import { scriptModel, writeScript, type ScriptClient, type ScriptLine } from "./podcast/script";
import { storeFromEnv, verifyPublic, type AudioStore } from "./podcast/store";
import { saveScript } from "./podcast/transcript";
import { synthesize, ttsModel } from "./podcast/tts";

/** The container's local date, the same day `date +%F` gives publish-pages.sh. Pure. */
export function localDate(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The episode's date: EPISODE_DATE when entrypoint.sh set it (taken once before the podcast
 * runs, so a run that crosses midnight keeps one date across the podcast, its publish and its
 * transcript), else the local date. Pure.
 */
export function episodeDate(env: Record<string, string | undefined>, now: Date): string {
  const set = env.EPISODE_DATE?.trim();
  return set && /^\d{4}-\d{2}-\d{2}$/.test(set) ? set : localDate(now);
}

/** A new episode's audio makes any earlier transcript for its date wrong; the transcript step writes a new one. */
function dropStaleTranscript(dir: string, date: string): void {
  rmSync(join(dir, `${date}.vtt`), { force: true });
}

export interface PodcastDeps {
  siteDir: string;
  env: Record<string, string | undefined>;
  now: Date;
  /** Called only once the episode is going ahead, so a skip needs no Claude sign-in. */
  makeClient: () => ScriptClient;
  fetchImpl?: typeof fetch;
  spawn?: Spawner;
  /** Where the MP3 goes; null keeps it in the site. Defaults to storeFromEnv(env). */
  store?: AudioStore | null;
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

  // Read before any paid call, so a misconfigured store fails fast and costs nothing.
  const store = deps.store !== undefined ? deps.store : storeFromEnv(env, fetchImpl);
  const keep = keepFromEnv(env);
  if (store) log(`Audio store: ${store.label}`);

  const date = episodeDate(env, now);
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
  // And on the state volume for the transcript step (harness/transcribe.ts). Losing it costs only the transcript.
  const workDir = env.PODCAST_WORK_DIR?.trim();
  if (workDir) {
    try {
      log(`Saved the script for the transcript. Path: ${saveScript(workDir, date, grounded.kept)}`);
    } catch (err) {
      console.error(`[podcast] Encountered ${(err as Error).message} while saving the script to ${workDir}; today's episode will have no transcript`);
    }
  }

  const tts = ttsModel(env);
  log(`Attempting speech. Model: ${tts}`);
  // The close is voiced on its own so a pause can sit before it, and the episode
  // ends on silence rather than stopping on the last syllable.
  // The parts are voiced at once, so the extra requests add no time to the step's budget,
  // and joined with a pause between them and silence after the last word.
  const { body, closing, signoff } = splitClosing(grounded.kept);
  if (closing.length) log(`Voicing the close separately. Lines: ${closing.length}, first: ${closing[0].speaker}: ${closing[0].text}`);
  if (signoff.length) log(`Voicing the sign-off separately. Lines: ${signoff.length}`);
  const say = (lines: ScriptLine[], label: string) => (lines.length ? synthesize(lines, { apiKey, model: tts, fetchImpl, label }) : Promise.resolve(null));
  const parts = (await Promise.all([say(body, "body"), say(closing, "close"), say(signoff, "sign-off")])).filter((p): p is Buffer => p !== null);
  const pcm = Buffer.concat([...parts.flatMap((p, i) => (i ? [silencePcm(CLOSING_PAUSE_SECONDS), p] : [p])), silencePcm(END_PAD_SECONDS)]);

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
    stories: covered.flatMap((i) => edition.stories.filter((s) => s.index === i).map((s) => ({ headline: s.headline, link: s.link, summary: storySummary(s) }))),
  };
  const sidecar = join(dir, `${date}.json`);
  if (store) {
    // Upload and confirm it is public before the sidecar points the feed at it; nothing lands in the site.
    const bytes = Bun.file(partial).size;
    const url = store.publicUrl(file);
    try {
      log(`Attempting upload. Store: ${store.label}, file: ${file}, bytes: ${bytes}`);
      await store.put(file, partial);
      try {
        await verifyPublic(url, bytes, fetchImpl);
      } catch (err) {
        // Not public, or not what was sent: take it back down rather than leave an orphan no sidecar names.
        await store.remove(file).catch((e: Error) => console.error(`[podcast] Encountered ${e.message} while removing ${file} after its public check failed; it stays in ${store.label} until pruned`));
        throw err;
      }
    } finally {
      rmSync(partial, { force: true });
    }
    writeFileSync(sidecar, JSON.stringify({ ...meta, url, bytes }, null, 2));
    dropStaleTranscript(dir, date);
    log(`Successfully made and stored today's episode. URL: ${url}, duration: ${durationSeconds.toFixed(0)}s, stories: ${covered.length}`);
    await pruneStore(store, dir, keep);
    return { status: "made", date, mp3: url, durationSeconds };
  }
  // Sidecar first, MP3 last: a kill in between leaves a sidecar with no MP3, which the feed skips,
  // rather than a finished MP3 described by an earlier run's sidecar.
  writeFileSync(sidecar, JSON.stringify(meta, null, 2));
  dropStaleTranscript(dir, date);
  renameSync(partial, mp3);
  log(`Successfully made today's episode. File: ${mp3}, duration: ${durationSeconds.toFixed(0)}s, stories: ${covered.length}`);
  return { status: "made", date, mp3, durationSeconds };
}

/**
 * Store files no feed lists any more. Pruning runs before today's episode is
 * published, while the live feed still lists yesterday's window, so the store
 * keeps one episode more than the feed: the one rolling off survives until the
 * next publish. It runs only with a full window of sidecars, so a publish that
 * lost its carried-forward sidecars can't delete episodes the live feed lists.
 * A failure is logged, not fatal; the store's lifecycle rule is the backstop.
 */
export function storeFilesToPrune(storeFiles: string[], sidecarDates: string[], keep: number): string[] {
  const window = keep + 1;
  if (sidecarDates.length < window) return [];
  const storeDates = storeFiles.map((f) => f.slice(0, 10));
  return datesToPrune(storeDates, sidecarDates, window).map((d) => `${d}.mp3`);
}

async function pruneStore(store: AudioStore, podcastDir: string, keep: number): Promise<void> {
  try {
    const listed = await store.list();
    const doomed = storeFilesToPrune(listed, readEpisodes(podcastDir, { quiet: true }).map((e) => e.date), keep);
    for (const f of doomed) await store.remove(f);
    log(`Store pruned. Kept: ${listed.length - doomed.length}, removed: ${doomed.length ? doomed.join(", ") : "none"}`);
  } catch (err) {
    console.error(`[podcast] Encountered ${(err as Error).message} while pruning ${store.label}; old episodes stay until the store's lifecycle rule removes them`);
  }
}

/** CLI exit code for a deliberate skip (no GEMINI_API_KEY): no episode, nothing to publish, nothing to report. entrypoint.sh reads it. */
export const EXIT_SKIPPED = 3;

if (import.meta.main) {
  const siteDir = process.argv[2];
  if (!siteDir) throw new Error("usage: bun harness/podcast.ts <site-dir>");
  const env = process.env;
  try {
    // Checked here so a missing sign-in fails before any work, while a missing GEMINI_API_KEY still skips quietly.
    const missing = missingClaudeAuth(env);
    if (env.GEMINI_API_KEY?.trim() && missing) throw new Error(`Expected a way to sign in to Claude to write the script; ${missing}`);
    const result = await makeEpisode({ siteDir, env, now: new Date(), makeClient: () => claudeClient(env) });
    if (result.status === "skipped") process.exit(EXIT_SKIPPED);
  } catch (err) {
    console.error(`[podcast] Encountered an error while making today's episode; no episode today. ${(err as Error).message}`);
    process.exit(1);
  }
}
