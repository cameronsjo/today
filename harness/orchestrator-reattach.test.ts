import { afterEach, beforeEach, expect, test } from "bun:test";
import type Anthropic from "@anthropic-ai/sdk";
import { runHomepageBuild, type BrowserBridge, type KVStore } from "@homepage/agent-core";

/** Bun's fetch reports a dropped SSE body like this (see the 2026-12-11 publish-site failure). */
function econnreset(): Error {
  return Object.assign(new TypeError("The socket connection was closed unexpectedly."), { code: "ECONNRESET" });
}

const kickoff = { id: "kickoff", type: "user.message", content: [{ type: "text", text: "go" }] };
const thinking = { id: "thinking", type: "agent.thinking" };
const write = { id: "write", type: "agent.tool_use", name: "write" };
const orphan = { id: "orphan", type: "agent.custom_tool_use", name: "getPageHtml", input: { urls: [] } };
const idle = { id: "idle", type: "session.status_idle", stop_reason: { type: "end_turn" } };

type Step = { type: "event"; event: any } | { type: "throw"; error: unknown } | { type: "hang" };

/**
 * A fake client whose Nth stream plays script[N] and whose history list returns
 * history[N] (the server's log as of the Nth attach). No network, no browser.
 */
function fakeClient(script: Step[][], history: any[][], signal?: AbortSignal) {
  const sent: any[] = [];
  let streams = 0;
  let lists = 0;
  const order: string[] = [];
  let closed = 0;
  const client = { beta: {
    agents: { retrieve: async () => ({}), update: async () => ({}) },
    environments: { retrieve: async () => ({}) },
    sessions: {
      create: async () => ({ id: "session" }),
      retrieve: async () => ({ status: "idle" }), delete: async () => {},
      resources: { add: async (_id: string, body: any) => ({ mount_path: body.mount_path }) },
      events: {
        stream: async () => {
          const steps = script[streams++] ?? [];
          order.push(`stream${streams}`);
          return (async function* () {
            try {
              for (const step of steps) {
                if (step.type === "event") yield step.event;
                else if (step.type === "throw") throw step.error;
                else await new Promise((_, reject) => {
                  const abort = () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
                  if (signal?.aborted) abort();
                  else signal?.addEventListener("abort", abort);
                });
              }
            } finally {
              closed++;
            }
          })();
        },
        list: async function* () { order.push(`list${lists + 1}`); yield* history[lists++] ?? []; },
        send: async (_id: string, body: any) => { sent.push(...body.events); },
      },
    },
    files: {
      list: async function* () { yield { id: "output", filename: "homepage.tsx" }; },
      download: async () => new Response("export default function PersonalizedHomepage() {}"),
      upload: async () => ({ id: "file" }),
      delete: async () => {},
    },
  } } as unknown as Anthropic;
  return { client, sent, order, streamCount: () => streams, closedCount: () => closed };
}

const store: KVStore = {
  get: async <T>(key: string) => (key === "uploadedFileIds" ? [] : "cached") as T,
  set: async () => {}, remove: async () => {},
};
const bridge: BrowserBridge = {
  getHistory: async () => ({ sites: [], totalSitesSeen: 0 }),
  getPageHtml: async () => ({ pages: [], failed: [] }),
};

// Collapse the reattach backoff so the suite stays fast; record what it asked for.
const realSetTimeout = globalThis.setTimeout;
let delays: number[] = [];
beforeEach(() => {
  delays = [];
  globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    delays.push(ms ?? 0);
    return realSetTimeout(fn, 0);
  }) as typeof setTimeout;
});
afterEach(() => { globalThis.setTimeout = realSetTimeout; });

async function run(script: Step[][], history: any[][], signal?: AbortSignal) {
  const fake = fakeClient(script, history, signal);
  const logs: string[] = [];
  const phases: string[] = [];
  const texts: string[] = [];
  const build = runHomepageBuild({
    client: fake.client, store, bridge, signal, resumeSessionId: "session",
    callbacks: { onLog: (l) => logs.push(l), onPhase: (p, d) => phases.push(d ? `${p}:${d}` : p), onText: (t) => texts.push(t) },
  });
  return { build, logs, phases, texts, ...fake };
}

const ev = (event: any): Step => ({ type: "event", event });
const drop = (): Step => ({ type: "throw", error: econnreset() });

test("reattaches after the stream drops and finishes the build", async () => {
  const message = { id: "msg", type: "agent.message", content: [{ type: "text", text: "done" }] };
  const r = await run(
    [
      [ev(thinking), ev(write), drop()],
      // The new stream replays an event history already delivered, then the terminal idle.
      [ev(message), ev(idle)],
    ],
    [
      [kickoff],
      // At reattach the log holds what the first stream saw, plus an event emitted during the gap.
      [kickoff, thinking, write, orphan],
    ],
  );
  const result = await r.build;

  expect(result.source).toBe("session-output");
  // Stream opens before each history list, on attach and on reattach.
  expect(r.order).toEqual(["stream1", "list1", "stream2", "list2"]);
  expect(r.logs).toContain("stream dropped (ECONNRESET); reattaching 1/3");
  // Each event observed once: one sandbox write, one message chunk.
  expect(r.phases.filter((p) => p === "analyzing:write")).toHaveLength(1);
  expect(r.phases.filter((p) => p === "thinking")).toHaveLength(1);
  expect(r.texts).toEqual(["done"]);
  // The tool call emitted while disconnected is answered exactly once.
  const results = r.sent.filter((e) => e.type === "user.custom_tool_result");
  expect(results.map((e) => e.custom_tool_use_id)).toEqual(["orphan"]);
  expect(r.sent.filter((e) => e.type === "user.message")).toHaveLength(0);
  // Both streams end closed: the dropped one by its error, the live one when the loop breaks.
  expect(r.closedCount()).toBe(2);
});

test("does not re-dispatch a tool call answered live before the drop", async () => {
  const answered = { id: "answered", type: "user.custom_tool_result", custom_tool_use_id: "orphan" };
  const r = await run(
    [[ev(orphan), drop()], [ev(orphan), ev(idle)]],
    [[kickoff], [kickoff, orphan, answered]],
  );
  await r.build;
  expect(r.sent.filter((e) => e.type === "user.custom_tool_result")).toHaveLength(1);
});

test("finishes from history when the turn ended while disconnected", async () => {
  const r = await run(
    // The second stream would hang forever: the build must end from history alone.
    [[ev(write), drop()], [{ type: "hang" }]],
    [[kickoff], [kickoff, write, idle]],
  );
  const result = await r.build;
  expect(result.sessionId).toBe("session");
  expect(r.streamCount()).toBe(2);
});

test("a terminated session in history also ends the build", async () => {
  const terminated = { id: "term", type: "session.status_terminated" };
  const r = await run([[drop()], [{ type: "hang" }]], [[kickoff], [kickoff, terminated]]);
  await r.build;
  expect(r.streamCount()).toBe(2);
});

test("backs off 1s, 2s, 4s and rethrows the fourth drop's error unwrapped", async () => {
  const fourth = econnreset();
  const r = await run(
    [[drop()], [drop()], [drop()], [{ type: "throw", error: fourth }]],
    [[kickoff], [kickoff], [kickoff], [kickoff]],
  );
  await expect(r.build).rejects.toBe(fourth);
  expect(r.streamCount()).toBe(4);
  expect(r.logs.filter((l) => l.startsWith("stream dropped"))).toEqual([
    "stream dropped (ECONNRESET); reattaching 1/3",
    "stream dropped (ECONNRESET); reattaching 2/3",
    "stream dropped (ECONNRESET); reattaching 3/3",
  ]);
  expect(delays.filter((ms) => ms >= 1000)).toEqual([1000, 2000, 4000]);
});

test("does not retry an HTTP error from the stream", async () => {
  const http = Object.assign(new Error("404 not_found_error"), { status: 404 });
  const r = await run([[{ type: "throw", error: http }], [ev(idle)]], [[kickoff], [kickoff]]);
  await expect(r.build).rejects.toBe(http);
  expect(r.streamCount()).toBe(1);
  expect(r.logs.some((l) => l.startsWith("stream dropped"))).toBe(false);
});

test("does not retry a non-connection error from the stream", async () => {
  const bug = new Error("unexpected payload");
  const r = await run([[{ type: "throw", error: bug }], [ev(idle)]], [[kickoff], [kickoff]]);
  await expect(r.build).rejects.toBe(bug);
  expect(r.streamCount()).toBe(1);
});

test("does not retry once the caller has aborted", async () => {
  const controller = new AbortController();
  const r = await run([[{ type: "hang" }], [ev(idle)]], [[kickoff], [kickoff]], controller.signal);
  controller.abort();
  await expect(r.build).rejects.toThrow("aborted");
  expect(r.streamCount()).toBe(1);
  expect(r.logs.some((l) => l.startsWith("stream dropped"))).toBe(false);
});

test("an ECONNRESET after abort is not retried either", async () => {
  const controller = new AbortController();
  const r = await run(
    // Aborted before the first read, so the drop is the first thing the loop sees.
    [[{ type: "throw", error: (controller.abort(), econnreset()) }], [ev(idle)]],
    [[kickoff], [kickoff]],
    controller.signal,
  );
  await expect(r.build).rejects.toThrow("The socket connection was closed unexpectedly.");
  expect(r.streamCount()).toBe(1);
});
