/**
 * The listen counter: GET or HEAD /e/<date>.mp3 answers 302 to AUDIO_BASE +
 * "<date>.mp3", and a GET is counted afterwards in ctx.waitUntil. Counting can
 * never stop the redirect: it runs after the response is built, and every
 * failure inside it is swallowed.
 *
 * A data point holds the episode date, the app family, a bot flag and the
 * listener index, the first 16 hex of HMAC-SHA256(day key, ip|user-agent).
 * The day key is random, lives only in KV with a 36 h TTL, and is never
 * exported, so a day's indexes cannot be traced back once it expires. No IP or
 * User-Agent string is stored anywhere. The Worker logs nothing.
 */
import { classify, isProbe } from "./agents";
import type { ContextLike, Env, KVLike } from "./env";
import { episodeDate } from "./path";

export const DAY_KEY_TTL_SECONDS = 36 * 60 * 60;
/** At most this many data points per listener index per day. */
export const MAX_POINTS_PER_INDEX = 20;
const INDEX_HEX = 16;

const notFound = () => new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

const hex = (bytes: ArrayBuffer | Uint8Array) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));

/** UTC day, the unit the key and the cap reset on. */
const utcDay = (now: Date) => now.toISOString().slice(0, 10);

/**
 * Today's random key, created on the day's first counted request. KV is
 * eventually consistent, so for about the first minute of the UTC day,
 * requests at different Cloudflare locations can each miss the new key and
 * create their own; the last write wins, and plays hashed under a losing key
 * count as another listener. Not only simultaneous requests: any in that window.
 */
export async function dayKey(kv: KVLike, day: string): Promise<string> {
  const name = `key:${day}`;
  const existing = await kv.get(name);
  if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;
  const fresh = hex(crypto.getRandomValues(new Uint8Array(32)));
  await kv.put(name, fresh, { expirationTtl: DAY_KEY_TTL_SECONDS });
  return fresh;
}

/** First 16 hex of HMAC-SHA256(key, ip|ua). */
export async function listenerIndex(key: string, ip: string, ua: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", unhex(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${ip}|${ua}`));
  return hex(mac).slice(0, INDEX_HEX);
}

/** Count one GET. Never throws. */
export async function count(req: Request, env: Env, date: string, now = new Date()): Promise<void> {
  try {
    const ua = req.headers.get("user-agent") ?? "";
    if (isProbe(ua)) return;
    const ip = req.headers.get("cf-connecting-ip") ?? "";
    const day = utcDay(now);
    const index = await listenerIndex(await dayKey(env.KEYS, day), ip, ua);
    // The cap counter is a KV read then write, so concurrent plays can overshoot
    // it a little; it bounds abuse, it is not an exact limit.
    const capKey = `cap:${day}:${index}`;
    const seen = Number((await env.KEYS.get(capKey)) ?? "0") || 0;
    if (seen >= MAX_POINTS_PER_INDEX) return;
    const agent = classify(ua);
    env.LISTENS.writeDataPoint({ indexes: [index], blobs: [date, agent.app, agent.bot ? "1" : "0", agent.kind], doubles: [1] });
    try {
      await env.KEYS.put(capKey, String(seen + 1), { expirationTtl: DAY_KEY_TTL_SECONDS });
    } catch {
      // A failed counter write (the free tier's daily KV write limit) keeps the point.
    }
  } catch {
    // Counting is best effort: a throwing binding costs a count, never the audio.
  }
}

/** A usable AUDIO_BASE: https and ending in "/". */
const validBase = (base: string | undefined): base is string => {
  if (!base || !base.endsWith("/")) return false;
  try {
    const u = new URL(base);
    return u.protocol === "https:" && !u.search && !u.hash;
  } catch {
    return false;
  }
};

export async function handle(req: Request, env: Env, ctx: ContextLike): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") return notFound();
  // Only the pathname is read: the query string is ignored and never echoed.
  const date = episodeDate(new URL(req.url).pathname);
  if (!date) return notFound();
  if (!validBase(env.AUDIO_BASE)) return new Response("Misconfigured\n", { status: 503, headers: { "Cache-Control": "no-store" } });
  const res = new Response(null, {
    status: 302,
    headers: { Location: `${env.AUDIO_BASE}${date}.mp3`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
  // HEAD is a player checking the file (and the builder's probe), not a play.
  if (req.method === "GET") {
    try {
      ctx.waitUntil(count(req, env, date));
    } catch {
      // Never let scheduling the count stop the redirect.
    }
  }
  return res;
}

export default { fetch: handle };
