/**
 * Send one notification to NOTIFY_URL. By default ntfy-style: a POST whose body
 * is the message, with the title in a Title header, which works with ntfy topics
 * and any webhook that takes a plain-text body. With NOTIFY_FORMAT=discord, a
 * Discord-style JSON body ({"content": …}, at most 2,000 characters) for
 * Discord-compatible webhooks. NOTIFY_TOKEN, when set, goes
 * in an Authorization: Bearer header (ntfy access tokens).
 *
 * Run: bun harness/notify.ts <title> [message-file]   (message read from stdin without a file)
 *
 * Never fails the caller: a missing NOTIFY_URL or a failed send only logs.
 */
import { readFileSync } from "node:fs";

/** Discord rejects a content field over 2,000 characters. */
export const DISCORD_CONTENT_MAX = 2000;

/** The Discord-style body: the title in bold, then the message as a code block, cut from the front to fit. Pure. */
export function discordBody(title: string, message: string): { content: string } {
  const head = `**${title}**`;
  const fence = "\`\`\`";
  const room = DISCORD_CONTENT_MAX - head.length - fence.length * 2 - 3;
  const text = message.replaceAll(fence, "'''");
  const body = text.length > room ? "…" + text.slice(-(room - 1)) : text;
  return { content: body ? `${head}\n${fence}\n${body}\n${fence}` : head };
}

/** Keep the message short enough for a phone notification and for ntfy's 4 KB message limit. */
export function tailForNotification(log: string, maxLines = 15, maxChars = 3000): string {
  const tail = log.trimEnd().split("\n").slice(-maxLines).join("\n");
  return tail.length > maxChars ? "…" + tail.slice(-maxChars) : tail;
}

/** The host only: an ntfy topic or webhook path works like a password, and these lines land in the run log. */
const where = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return "NOTIFY_URL (not a valid URL)";
  }
};

export async function notify(
  title: string,
  message: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const url = env.NOTIFY_URL;
  if (!url) {
    console.error(`[notify] NOTIFY_URL is not set; nobody was told: ${title}`);
    return false;
  }
  const discord = env.NOTIFY_FORMAT?.trim().toLowerCase() === "discord";
  const headers: Record<string, string> = discord
    ? { "Content-Type": "application/json" }
    : { Title: title, Tags: "warning", "Content-Type": "text/plain; charset=utf-8" };
  if (env.NOTIFY_TOKEN) headers.Authorization = `Bearer ${env.NOTIFY_TOKEN}`;
  const body = discord ? JSON.stringify(discordBody(title, message)) : message;
  try {
    const res = await fetchImpl(url, { method: "POST", headers, body, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) console.error(`[notify] ${where(url)} answered HTTP ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error(`[notify] could not reach ${where(url)}: ${(err as Error).message}`);
    return false;
  }
}

if (import.meta.main) {
  const [title = "The Context", file] = process.argv.slice(2);
  const raw = file ? readFileSync(file, "utf-8") : await new Response(Bun.stdin.stream()).text();
  await notify(title, tailForNotification(raw) || title);
}
