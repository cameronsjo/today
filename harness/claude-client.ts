/**
 * The Claude client the hosted build uses, signed in one of two ways:
 *
 * - ANTHROPIC_TOKEN_FILE: a file holding a short-lived access token that
 *   something outside this container keeps fresh (for example a sidecar doing
 *   Anthropic workload identity federation). No long-lived key is needed here.
 * - ANTHROPIC_API_KEY: a plain API key.
 *
 * The token file wins when both are set, and a broken token file never falls
 * back to the key: a leftover key would hide that federation had stopped working.
 */
import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";

type Env = Record<string, string | undefined>;

/** The current token. The error names the file and never its content. */
function readToken(path: string): string {
  let token: string;
  try {
    token = readFileSync(path, "utf-8").trim();
  } catch (err) {
    throw new Error(`Expected a Claude access token in ANTHROPIC_TOKEN_FILE (${path}); reading it failed with ${(err as NodeJS.ErrnoException).code ?? "an error"}`);
  }
  if (!token) throw new Error(`Expected a Claude access token in ANTHROPIC_TOKEN_FILE (${path}); the file is empty`);
  return token;
}

/** Why no client can be made from this environment, or null when one can. */
export function missingClaudeAuth(env: Env): string | null {
  return env.ANTHROPIC_TOKEN_FILE || env.ANTHROPIC_API_KEY ? null : "neither ANTHROPIC_TOKEN_FILE nor ANTHROPIC_API_KEY is set";
}

/** `options` is for tests, which pass their own fetch. */
export function claudeClient(env: Env, options: { fetch?: typeof fetch } = {}): Anthropic {
  const missing = missingClaudeAuth(env);
  if (missing) throw new Error(`Expected a way to sign in to Claude; ${missing}`);
  const path = env.ANTHROPIC_TOKEN_FILE;
  if (!path) return new Anthropic({ ...options, apiKey: env.ANTHROPIC_API_KEY });
  return new Anthropic({
    ...options,
    // Null, not left out: the SDK reads these from the environment when they are
    // undefined, and either one would win over the token file.
    apiKey: null,
    authToken: null,
    // A build outlasts one token (about 10 minutes). expiresAt 0 makes the SDK call
    // this before every request, so each one sends the token that is in the file now.
    credentials: async () => ({ token: readToken(path), expiresAt: 0 }),
  });
}
