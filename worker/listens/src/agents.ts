/**
 * App family and bot flag for a User-Agent, from a pinned copy of the OPAWG
 * user-agents-v2 patterns (vendor/user-agents-v2/README.md). Checked in the
 * list's own order: bots, apps, libraries, browsers; first match wins.
 */
import patterns from "../vendor/user-agents-v2/patterns.json";

export type AgentKind = "bot" | "app" | "library" | "browser" | "test" | "unknown";
export interface Agent {
  app: string;
  kind: AgentKind;
  bot: boolean;
}

/** The builder's fail-open check (harness/podcast/feed.ts) sends this; it is never counted. */
export const PROBE_AGENT = "the-context-probe/";
/** The proof step's agents (telemetry-test/1, /2): counted, but kept apart so normal output can drop them. */
const TEST_AGENT = /^telemetry-test\//;

type Table = Array<[string, RegExp]>;
let tables: Array<[AgentKind, Table]> | null = null;

function compiled(): Array<[AgentKind, Table]> {
  if (tables) return tables;
  const compile = (rows: string[][]): Table => rows.map(([name, pattern]) => [name as string, new RegExp(pattern as string)]);
  tables = [
    ["bot", compile(patterns.bots)],
    ["app", compile(patterns.apps)],
    ["library", compile(patterns.libraries)],
    ["browser", compile(patterns.browsers)],
  ];
  return tables;
}

export const isProbe = (ua: string): boolean => ua.startsWith(PROBE_AGENT);

/** Pure. */
export function classify(ua: string): Agent {
  if (TEST_AGENT.test(ua)) return { app: "telemetry-test", kind: "test", bot: false };
  for (const [kind, table] of compiled()) {
    for (const [name, re] of table) if (re.test(ua)) return { app: name, kind, bot: kind === "bot" };
  }
  return { app: "unknown", kind: "unknown", bot: false };
}
