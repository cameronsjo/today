/**
 * The one path the Worker serves: /e/<date>.mp3, with a real calendar date.
 * Dependency-free so the harness can import it to prove a feed URL passes.
 */
export const EPISODE_PATH = /^\/e\/(\d{4}-\d{2}-\d{2})\.mp3$/;

/** The episode date a pathname names, or null. Pure. */
export function episodeDate(pathname: string): string | null {
  const date = EPISODE_PATH.exec(pathname)?.[1];
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? date : null;
}
