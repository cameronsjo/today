import { expect, spyOn, test } from "bun:test";
import { DISCORD_CONTENT_MAX, discordBody, notify, tailForNotification } from "./notify";

function capture() {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response("", { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

test("posts the message ntfy-style with a Title header", async () => {
  const c = capture();
  const sent = await notify("Build failed", "boom", { NOTIFY_URL: "https://ntfy.test/context" }, c.fetchImpl);
  expect(sent).toBe(true);
  expect(c.calls[0].url).toBe("https://ntfy.test/context");
  expect(c.calls[0].init.method).toBe("POST");
  expect(c.calls[0].init.body).toBe("boom");
  expect((c.calls[0].init.headers as Record<string, string>).Title).toBe("Build failed");
  expect((c.calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
});

test("adds a bearer token when NOTIFY_TOKEN is set", async () => {
  const c = capture();
  await notify("t", "m", { NOTIFY_URL: "https://ntfy.test/x", NOTIFY_TOKEN: "tk_abc" }, c.fetchImpl);
  expect((c.calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tk_abc");
});

test("does nothing without NOTIFY_URL, and never throws on a failed send", async () => {
  const c = capture();
  const err = spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await notify("t", "m", {}, c.fetchImpl)).toBe(false);
    expect(err.mock.calls[0][0]).toContain("NOTIFY_URL is not set; nobody was told: t");
  } finally {
    err.mockRestore();
  }
  expect(c.calls).toHaveLength(0);
  const broken = (async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
  expect(await notify("t", "m", { NOTIFY_URL: "https://ntfy.test/x" }, broken)).toBe(false);
});

test("keeps only the end of a long build log", () => {
  const log = Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n") + "\n";
  const tail = tailForNotification(log, 3);
  expect(tail).toBe("line 37\nline 38\nline 39");
  expect(tailForNotification("x".repeat(5000), 15, 100)).toHaveLength(101);
});

test("a failed send names only the host, never the topic path", async () => {
  const err = spyOn(console, "error").mockImplementation(() => {});
  try {
    const denied = (async () => new Response("", { status: 403 })) as unknown as typeof fetch;
    await notify("t", "m", { NOTIFY_URL: "https://ntfy.test/secret-topic" }, denied);
    expect(err.mock.calls[0][0]).toBe("[notify] ntfy.test answered HTTP 403");
  } finally {
    err.mockRestore();
  }
});

test("NOTIFY_FORMAT=discord sends a Discord-style JSON body", async () => {
  const sent: Array<{ headers: Record<string, string>; body: string }> = [];
  const fakeFetch = (async (_url: string, init: RequestInit) => (sent.push({ headers: init.headers as Record<string, string>, body: String(init.body) }), new Response(null, { status: 204 }))) as unknown as typeof fetch;
  expect(await notify("The Context: build failed", "line one\nline two", { NOTIFY_URL: "https://inbox.example/api/webhooks/x", NOTIFY_FORMAT: "discord" }, fakeFetch)).toBe(true);
  expect(sent[0].headers["Content-Type"]).toBe("application/json");
  expect(JSON.parse(sent[0].body)).toEqual({ content: "**The Context: build failed**\n```\nline one\nline two\n```" });
});

test("a Discord body never passes 2,000 characters and keeps the end of the message", () => {
  const { content } = discordBody("Title", "x".repeat(5000) + "END");
  expect(content.length).toBeLessThanOrEqual(DISCORD_CONTENT_MAX);
  expect(content).toContain("END");
  expect(discordBody("T", "a ``` b").content).not.toContain("a ``` b");
});
