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

type Step = { type: "event"; event: any } | { type: "throw"; error: unknown } | { type: "hang" } | { type: "call"; fn: () => void };

/**
 * A fake client whose Nth stream plays script[N] and whose history list returns
 * history[N] (the server's log as of the Nth attach). No network, no browser.
 */
function fakeClient(script: Step[][], history: (any[] | Error)[], signal?: AbortSignal, failSend?: (events: any[]) => Error | undefined) {
  const sent: any[] = [];
  let streams = 0;
  let lists = 0;
  const order: string[] = [];
  let closed = 0;
  const closedStreams: number[] = [];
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
          const n = streams;
          order.push(`stream${streams}`);
          const gen = (async function* () {
            try {
              for (const step of steps) {
                if (step.type === "event") yield step.event;
                else if (step.type === "throw") throw step.error;
                else if (step.type === "call") step.fn();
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
          // Record return() itself: a generator that never started skips its finally.
          const close = gen.return.bind(gen);
          gen.return = (value?: any) => { closedStreams.push(n); return close(value); };
          return gen;
        },
        list: async function* () {
          order.push(`list${lists + 1}`);
          const page = history[lists++] ?? [];
          if (page instanceof Error) throw page;
          yield* page;
        },
        send: async (_id: string, body: any) => {
          const failure = failSend?.(body.events);
          if (failure) throw failure;
          sent.push(...body.events);
        },
      },
    },
    files: {
      list: async function* () { yield { id: "output", filename: "homepage.tsx" }; },
      download: async () => new Response("export default function PersonalizedHomepage() {}"),
      upload: async () => ({ id: "file" }),
      delete: async () => {},
    },
  } } as unknown as Anthropic;
  return { client, sent, order, streamCount: () => streams, closedCount: () => closed, closedStreams };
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
/** When true, backoff sleeps (>= 1s) never fire on their own: only an abort ends them. */
let freezeBackoff = false;
beforeEach(() => {
  delays = [];
  freezeBackoff = false;
  globalThis.setTimeout = ((fn: () => void, ms?: number) => {
    delays.push(ms ?? 0);
    if (!(freezeBackoff && (ms ?? 0) >= 1000)) return realSetTimeout(fn, 0);
    // Unref'd, so a sleep that ignores the abort fails the test instead of hanging the run.
    const frozen = realSetTimeout(fn, 2 ** 31 - 1);
    (frozen as unknown as { unref?: () => void }).unref?.();
    return frozen;
  }) as typeof setTimeout;
});
afterEach(() => { globalThis.setTimeout = realSetTimeout; });

async function run(
  script: Step[][],
  history: (any[] | Error)[],
  signal?: AbortSignal,
  opts: { failSend?: (events: any[]) => Error | undefined; onLog?: (line: string) => void } = {},
) {
  const fake = fakeClient(script, history, signal, opts.failSend);
  const logs: string[] = [];
  const phases: string[] = [];
  const texts: string[] = [];
  const build = runHomepageBuild({
    client: fake.client, store, bridge, signal, resumeSessionId: "session",
    callbacks: { onLog: (l) => { logs.push(l); opts.onLog?.(l); }, onPhase: (p, d) => phases.push(d ? `${p}:${d}` : p), onText: (t) => texts.push(t) },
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

test("backs off 1s, 2s, 4s and rethrows the latest error unwrapped", async () => {
  // One drop, then every reattach fails at the history list: the last failure is what surfaces.
  const last = econnreset();
  const r = await run(
    [[drop()], [], [], []],
    [[kickoff], econnreset(), econnreset(), last],
  );
  await expect(r.build).rejects.toBe(last);
  expect(r.streamCount()).toBe(4);
  // Every stream opened is closed, including the ones whose history list failed.
  expect(r.closedStreams.sort()).toEqual([1, 2, 3, 4]);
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

test("an idle for retries_exhausted during the gap ends the build, like it would live", async () => {
  const exhausted = { id: "exhausted", type: "session.status_idle", stop_reason: { type: "retries_exhausted" } };
  const r = await run([[ev(write), drop()], [{ type: "hang" }]], [[kickoff], [kickoff, write, exhausted]]);
  await r.build;
  expect(r.streamCount()).toBe(2);
});

test("a tool call answered live is not answered again when history lacks its result", async () => {
  const r = await run(
    // The result was sent before the drop but is not listed yet at reattach.
    [[ev(orphan), drop()], [ev(idle)]],
    [[kickoff], [kickoff, orphan]],
  );
  await r.build;
  expect(r.sent.filter((e) => e.type === "user.custom_tool_result").map((e) => e.custom_tool_use_id)).toEqual(["orphan"]);
  expect(r.logs.some((l) => l.startsWith("re-answering"))).toBe(false);
});

test("a failure answering a tool call during replay fails the build instead of retrying", async () => {
  const sendFailure = econnreset();
  const r = await run(
    // Were the failure retried, the call would count as answered and the build would wait forever.
    [[ev(write), drop()], [{ type: "hang" }], [{ type: "hang" }]],
    [[kickoff], [kickoff, write, orphan], [kickoff, write, orphan]],
    undefined,
    { failSend: (events) => (events.some((e) => e.type === "user.custom_tool_result") ? sendFailure : undefined) },
  );
  await expect(r.build).rejects.toBe(sendFailure);
  expect(r.streamCount()).toBe(2);
});

test("a TypeError without a connection code is not retried", async () => {
  const bug = new TypeError("cannot read properties of undefined");
  const r = await run([[{ type: "throw", error: bug }], [ev(idle)]], [[kickoff], [kickoff]]);
  await expect(r.build).rejects.toBe(bug);
  expect(r.streamCount()).toBe(1);
});

test("an abort during the backoff ends the wait at once", async () => {
  freezeBackoff = true;
  const controller = new AbortController();
  const r = await run([[drop()], [ev(idle)]], [[kickoff], [kickoff]], controller.signal, {
    onLog: (line) => { if (line.startsWith("stream dropped")) controller.abort(); },
  });
  // Race a real timer: a sleep that ignores the abort never settles the build.
  const outcome = await Promise.race([
    r.build.then(() => "resolved", (err: Error) => err.message),
    new Promise((resolve) => realSetTimeout(() => resolve("still sleeping"), 500)),
  ]);
  expect(outcome).toBe("aborted");
  expect(r.streamCount()).toBe(1);
});

test("a stream that ends cleanly mid-turn reattaches and finishes", async () => {
  const message = { id: "msg", type: "agent.message", content: [{ type: "text", text: "done" }] };
  const r = await run(
    // The first stream ends with no turn-over event; the second replays one event and ends the turn.
    [[ev(thinking), ev(write)], [ev(write), ev(message), ev(idle)]],
    // Nothing yet at first attach (the build sends the kickoff); the server lists it after.
    [[], [kickoff, thinking, write]],
  );
  const result = await r.build;

  expect(result.source).toBe("session-output");
  expect(r.order).toEqual(["stream1", "list1", "stream2", "list2"]);
  expect(r.logs).toContain("stream ended before the turn finished; reattaching 1/3");
  expect(r.logs.some((l) => l.startsWith("stream dropped"))).toBe(false);
  expect(r.phases.filter((p) => p === "thinking")).toHaveLength(1);
  expect(r.phases.filter((p) => p === "analyzing:write")).toHaveLength(1);
  expect(r.texts).toEqual(["done"]);
  expect(r.sent.filter((e) => e.type === "user.message")).toHaveLength(1);
  expect(r.closedStreams.sort()).toEqual([1, 2]);
});

test("a clean end whose history shows the turn over finishes from history", async () => {
  const r = await run([[ev(write)], [{ type: "hang" }]], [[kickoff], [kickoff, write, idle]]);
  const result = await r.build;
  expect(result.sessionId).toBe("session");
  expect(r.streamCount()).toBe(2);
});

test("a stream that keeps ending cleanly fails after the limit instead of collecting nothing", async () => {
  const r = await run([[], [], [], []], [[kickoff], [kickoff], [kickoff], [kickoff]]);
  await expect(r.build).rejects.toThrow("event stream kept ending before the turn finished");
  expect(r.streamCount()).toBe(4);
  expect(r.logs.filter((l) => l.startsWith("stream ended"))).toEqual([
    "stream ended before the turn finished; reattaching 1/3",
    "stream ended before the turn finished; reattaching 2/3",
    "stream ended before the turn finished; reattaching 3/3",
  ]);
  expect(r.phases).not.toContain("writing");
});

test("a stream that ends because the caller aborted is not reattached", async () => {
  const controller = new AbortController();
  controller.abort();
  const r = await run([[], [ev(idle)]], [[kickoff], [kickoff]], controller.signal);
  await expect(r.build).rejects.toThrow("aborted");
  expect(r.streamCount()).toBe(1);
  expect(r.logs.some((l) => l.startsWith("stream ended"))).toBe(false);
});

test("the reattach limit resets once a reattached stream delivers new events", async () => {
  const steps = ["a", "b", "c", "d", "e"].map((id) => ({ id, type: "agent.thinking" }));
  const r = await run(
    // Five clean ends, each after one new event, then the turn ends: more ends than the limit.
    [[ev(steps[0])], [ev(steps[1])], [ev(steps[2])], [ev(steps[3])], [ev(steps[4])], [ev(idle)]],
    [[kickoff], [kickoff], [kickoff], [kickoff], [kickoff], [kickoff]],
  );
  const result = await r.build;
  expect(result.source).toBe("session-output");
  expect(r.streamCount()).toBe(6);
  expect(r.logs.filter((l) => l.startsWith("stream ended"))).toEqual(
    Array(5).fill("stream ended before the turn finished; reattaching 1/3"),
  );
  // Progress resets the backoff too.
  expect(delays.filter((ms) => ms >= 1000)).toEqual([1000, 1000, 1000, 1000, 1000]);
});

test("a stream that ends quietly after an abort mid-stream is not reattached", async () => {
  const controller = new AbortController();
  // The SDK ends the iterator without throwing when the signal aborts it.
  const r = await run(
    [[ev(thinking), ev(write), { type: "call", fn: () => controller.abort() }], [ev(idle)]],
    [[kickoff], [kickoff]],
    controller.signal,
  );
  await expect(r.build).rejects.toThrow("aborted");
  expect(r.streamCount()).toBe(1);
  expect(r.logs.some((l) => l.startsWith("stream ended"))).toBe(false);
});
