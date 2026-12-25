import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeClient, missingClaudeAuth } from "./claude-client";

const dir = mkdtempSync(join(tmpdir(), "claude-client-"));
const tokenFile = join(dir, "anthropic.tok");
const savedKey = process.env.ANTHROPIC_API_KEY;
afterEach(() => {
  rmSync(tokenFile, { force: true });
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedKey;
});

/** One request as a plain promise: Bun's `rejects` does not see the SDK's own promise type fail. */
const list = async (client: ReturnType<typeof claudeClient>) => { await client.models.list(); };

/** A fetch that records each request's sign-in headers. */
function recorder() {
  const seen: { key: string | null; auth: string | null }[] = [];
  const fake = async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers ?? (input as Request).headers);
    seen.push({ key: headers.get("x-api-key"), auth: headers.get("authorization") });
    return Response.json({ data: [], has_more: false });
  };
  return { seen, fetch: fake as unknown as typeof fetch };
}

test("an API key alone is sent as x-api-key", async () => {
  const { seen, fetch } = recorder();
  await claudeClient({ ANTHROPIC_API_KEY: "key-1" }, { fetch }).models.list();
  expect(seen).toEqual([{ key: "key-1", auth: null }]);
});

test("the token file wins over a key, including one in the process environment", async () => {
  process.env.ANTHROPIC_API_KEY = "leftover";
  writeFileSync(tokenFile, "tok-1\n");
  const { seen, fetch } = recorder();
  await claudeClient({ ANTHROPIC_TOKEN_FILE: tokenFile, ANTHROPIC_API_KEY: "key-1" }, { fetch }).models.list();
  expect(seen).toEqual([{ key: null, auth: "Bearer tok-1" }]);
});

test("a token replaced mid-build is used by the next request", async () => {
  writeFileSync(tokenFile, "tok-1");
  const { seen, fetch } = recorder();
  const client = claudeClient({ ANTHROPIC_TOKEN_FILE: tokenFile }, { fetch });
  await client.models.list();
  writeFileSync(tokenFile, "tok-2");
  await client.beta.environments.list();
  expect(seen.map((s) => s.auth)).toEqual(["Bearer tok-1", "Bearer tok-2"]);
});

test("a missing or empty token file fails, names the file and does not fall back to the key", async () => {
  const { seen, fetch } = recorder();
  const client = claudeClient({ ANTHROPIC_TOKEN_FILE: tokenFile, ANTHROPIC_API_KEY: "key-1" }, { fetch });
  await expect(list(client)).rejects.toThrow(/ANTHROPIC_TOKEN_FILE .*anthropic\.tok.*ENOENT/);
  writeFileSync(tokenFile, " \n");
  await expect(list(client)).rejects.toThrow(/the file is empty/);
  expect(seen).toEqual([]);
});

test("nothing set is refused before any request", () => {
  expect(missingClaudeAuth({ ANTHROPIC_API_KEY: "", ANTHROPIC_TOKEN_FILE: "" })).toContain("neither");
  expect(missingClaudeAuth({ ANTHROPIC_API_KEY: "k" })).toBeNull();
  expect(() => claudeClient({})).toThrow(/neither ANTHROPIC_TOKEN_FILE nor ANTHROPIC_API_KEY/);
});
