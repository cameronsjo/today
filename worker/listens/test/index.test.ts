import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { classify } from "../src/agents";
import type { Env } from "../src/env";
import { count, DAY_KEY_TTL_SECONDS, handle, listenerIndex, MAX_POINTS_PER_INDEX } from "../src/index";
import { episodeDate } from "../src/path";

const BASE = "https://audio.example/episodes/";
const ROOT = join(import.meta.dir, "..");

type Point = { blobs?: string[]; doubles?: number[]; indexes?: string[] };

function harness(overrides: Partial<Env> = {}) {
  const kv = new Map<string, string>();
  const puts: Array<{ key: string; ttl?: number }> = [];
  const points: Point[] = [];
  const pending: Promise<unknown>[] = [];
  const env: Env = {
    AUDIO_BASE: BASE,
    KEYS: {
      get: async (k) => kv.get(k) ?? null,
      put: async (k, v, o) => {
        puts.push({ key: k, ttl: o?.expirationTtl });
        kv.set(k, v);
      },
    },
    LISTENS: { writeDataPoint: (p) => void points.push(p) },
    ...overrides,
  };
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p) };
  const send = async (path: string, init: RequestInit = {}) => {
    const res = await handle(new Request(`https://listens.example.workers.dev${path}`, init), env, ctx);
    await Promise.all(pending.splice(0));
    return res;
  };
  return { env, kv, puts, points, ctx, send, pending };
}

const listener = (ua = "AppleCoreMedia/1.0.0.21A350 (iPhone; U; CPU OS 17_0 like Mac OS X; en_us)", ip = "203.0.113.77") => ({
  headers: { "user-agent": ua, "cf-connecting-ip": ip },
});

describe("path allowlist", () => {
  for (const path of [
    "/e/../x",
    "/e/%2e%2e/x",
    "/e/2026-12-08.mp3%2f..",
    "/e/2026-12-08.mp3/",
    "/e/2026-12-08.MP3",
    "/e/2026-13-45.mp3",
    "/e/2026-02-30.mp3",
    "/e/2026-12-8.mp3",
    "/e/x2026-12-08.mp3",
    "/2026-12-08.mp3",
    "/e/2026-12-08.mp3.mp3",
    "/",
  ]) {
    test(`refuses ${path}`, async () => {
      const h = harness();
      const res = await h.send(path, listener());
      expect(res.status).toBe(404);
      expect(res.headers.get("location")).toBeNull();
      expect(h.points).toHaveLength(0);
      expect(h.puts).toHaveLength(0);
    });
  }

  test("accepts a calendar date, including a leap day", () => {
    expect(episodeDate("/e/2026-12-08.mp3")).toBe("2026-12-08");
    expect(episodeDate("/e/2028-02-29.mp3")).toBe("2028-02-29");
    expect(episodeDate("/e/2026-02-29.mp3")).toBeNull();
  });
});

describe("redirect", () => {
  test("GET and HEAD answer 302 to AUDIO_BASE + the file", async () => {
    for (const method of ["GET", "HEAD"]) {
      const res = await harness().send("/e/2026-12-08.mp3", { method, ...listener() });
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(`${BASE}2026-12-08.mp3`);
    }
  });

  test("other methods are 404", async () => {
    for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
      expect((await harness().send("/e/2026-12-08.mp3", { method })).status).toBe(404);
    }
  });

  test("a query string does not change the Location and is never echoed", async () => {
    const plain = await harness().send("/e/2026-12-08.mp3", listener());
    const queried = await harness().send("/e/2026-12-08.mp3?u=https://evil.example/&x=%0d%0aSet-Cookie:a", listener());
    expect(queried.status).toBe(302);
    expect(queried.headers.get("location")).toBe(plain.headers.get("location"));
    expect(JSON.stringify([...queried.headers])).not.toContain("evil");
    expect(await queried.text()).toBe("");
  });

  test("an unusable AUDIO_BASE is refused, not redirected", async () => {
    for (const AUDIO_BASE of ["http://audio.example/e/", "https://audio.example/e", "", "https://a.example/e/?x=1"]) {
      const res = await harness({ AUDIO_BASE }).send("/e/2026-12-08.mp3", listener());
      expect(res.status).toBe(503);
      expect(res.headers.get("location")).toBeNull();
    }
  });
});

describe("counting", () => {
  test("a throwing Analytics Engine binding still returns 302, and the count settles without rejecting", async () => {
    const h = harness({ LISTENS: { writeDataPoint: () => { throw new Error("AE down"); } } });
    const res = await h.send("/e/2026-12-08.mp3", listener());
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${BASE}2026-12-08.mp3`);
  });

  test("a throwing KV binding or waitUntil still returns 302", async () => {
    const broken = { get: async () => { throw new Error("KV down"); }, put: async () => { throw new Error("KV down"); } };
    expect((await harness({ KEYS: broken }).send("/e/2026-12-08.mp3", listener())).status).toBe(302);
    const env = harness().env;
    const res = await handle(new Request("https://w.example/e/2026-12-08.mp3", listener()), env, { waitUntil: () => { throw new Error("no ctx"); } });
    expect(res.status).toBe(302);
  });

  test("the data point holds the date, app, bot flag and a 16-hex index, and no IP or user agent", async () => {
    const ua = "Overcast/3.0 (+http://overcast.fm/; iOS podcast app) unique-marker-7f3a";
    const ip = "198.51.100.23";
    const h = harness();
    await h.send("/e/2026-12-08.mp3", listener(ua, ip));
    expect(h.points).toHaveLength(1);
    const point = h.points[0] as Point;
    expect(point.blobs?.[0]).toBe("2026-12-08");
    expect(point.blobs?.[2]).toBe("0");
    expect(point.indexes?.[0]).toMatch(/^[0-9a-f]{16}$/);
    const raw = JSON.stringify(point);
    expect(raw).not.toContain(ip);
    expect(raw).not.toContain("198.51");
    expect(raw).not.toContain(ua);
    expect(raw).not.toContain("unique-marker");
  });

  test("the probe user agent writes nothing, not even a day key", async () => {
    const h = harness();
    const res = await h.send("/e/2026-12-08.mp3", listener("the-context-probe/1"));
    expect(res.status).toBe(302);
    expect(h.points).toHaveLength(0);
    expect(h.puts).toHaveLength(0);
  });

  test("HEAD is not counted", async () => {
    const h = harness();
    await h.send("/e/2026-12-08.mp3", { method: "HEAD", ...listener() });
    expect(h.points).toHaveLength(0);
  });

  test("the day key is random, kept 36 h, and reused within the day", async () => {
    const h = harness();
    await h.send("/e/2026-12-08.mp3", listener());
    await h.send("/e/2026-12-08.mp3", listener("Pocket Casts"));
    const keyPuts = h.puts.filter((p) => p.key.startsWith("key:"));
    expect(keyPuts).toHaveLength(1);
    expect(keyPuts[0]?.ttl).toBe(DAY_KEY_TTL_SECONDS);
    expect(DAY_KEY_TTL_SECONDS).toBe(36 * 3600);
    expect(h.kv.get(keyPuts[0]?.key as string)).toMatch(/^[0-9a-f]{64}$/);
  });

  test("same ip and agent share an index; another agent or another day's key does not", async () => {
    const k1 = "11".repeat(32);
    const k2 = "22".repeat(32);
    const a = await listenerIndex(k1, "203.0.113.1", "telemetry-test/1");
    expect(await listenerIndex(k1, "203.0.113.1", "telemetry-test/1")).toBe(a);
    expect(await listenerIndex(k1, "203.0.113.1", "telemetry-test/2")).not.toBe(a);
    expect(await listenerIndex(k2, "203.0.113.1", "telemetry-test/1")).not.toBe(a);
  });

  test("the proof's three requests give two listeners and three plays", async () => {
    const h = harness();
    await h.send("/e/2026-12-08.mp3", listener("telemetry-test/1"));
    await h.send("/e/2026-12-08.mp3", { headers: { ...listener("telemetry-test/1").headers, range: "bytes=0-1023" } });
    await h.send("/e/2026-12-08.mp3", listener("telemetry-test/2"));
    expect(h.points).toHaveLength(3);
    expect(new Set(h.points.map((p) => p.indexes?.[0])).size).toBe(2);
    expect(h.points.every((p) => p.blobs?.[1] === "telemetry-test" && p.blobs?.[3] === "test")).toBe(true);
  });

  test(`at most ${MAX_POINTS_PER_INDEX} points per index per day`, async () => {
    const h = harness();
    for (let i = 0; i < MAX_POINTS_PER_INDEX + 5; i++) await h.send("/e/2026-12-08.mp3", listener());
    expect(h.points).toHaveLength(MAX_POINTS_PER_INDEX);
    await h.send("/e/2026-12-08.mp3", listener("Pocket Casts"));
    expect(h.points).toHaveLength(MAX_POINTS_PER_INDEX + 1);
  });

  test("count() itself never rejects", async () => {
    const env = harness({ KEYS: { get: async () => { throw new Error("x"); }, put: async () => {} } }).env;
    await expect(count(new Request("https://w.example/e/2026-12-08.mp3"), env, "2026-12-08")).resolves.toBeUndefined();
  });
});

describe("user agents", () => {
  test("apps, bots and the test agents are told apart", () => {
    expect(classify("Overcast/3.0 (+http://overcast.fm/; iOS podcast app)")).toMatchObject({ kind: "app", bot: false });
    expect(classify("Googlebot/2.1 (+http://www.google.com/bot.html)")).toMatchObject({ bot: true, kind: "bot" });
    expect(classify("telemetry-test/2")).toEqual({ app: "telemetry-test", kind: "test", bot: false });
    expect(classify("")).toEqual({ app: "unknown", kind: "unknown", bot: false });
  });

  test("the vendored list is pinned to a commit", () => {
    const list = JSON.parse(readFileSync(join(ROOT, "vendor/user-agents-v2/patterns.json"), "utf-8"));
    expect(list.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(readFileSync(join(ROOT, "vendor/user-agents-v2/README.md"), "utf-8")).toContain(list.commit);
  });
});

describe("source and config", () => {
  test("no console calls in the Worker source", () => {
    for (const name of readdirSync(join(ROOT, "src"))) {
      expect(readFileSync(join(ROOT, "src", name), "utf-8")).not.toMatch(/\bconsole\s*\./);
    }
  });

  test("wrangler.toml turns observability off and sets an https AUDIO_BASE ending in /", () => {
    const toml = readFileSync(join(ROOT, "wrangler.toml"), "utf-8");
    expect(toml).toMatch(/\[observability\]\s*\nenabled = false/);
    expect(toml).toMatch(/^AUDIO_BASE = "https:\/\/[^"]+\/"$/m);
  });
});
