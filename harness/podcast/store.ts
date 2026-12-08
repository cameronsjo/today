/**
 * Where episode MP3s live when they don't go into gh-pages: a public bucket the
 * feed's enclosures point at. Chosen by PODCAST_STORE; unset keeps MP3s in the
 * Pages site (podcast/<date>.mp3), as before.
 *
 *   azure  PODCAST_AZURE_CONTAINER_URL  https://<account>.blob.core.windows.net/<container>
 *          PODCAST_AZURE_SAS            container SAS query string (cwdl, https only), from a stored access policy
 *   s3     S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY (read by Bun's S3 client;
 *          Cloudflare R2: https://<account-id>.r2.cloudflarestorage.com, region auto)
 *          PODCAST_AUDIO_BASE_URL       public URL the bucket is served at, e.g. https://podcast.example.com
 *
 * Keys are the episode file names (<date>.mp3). The s3 backend stores them under episodes/.
 */
import { S3Client } from "bun";

export interface AudioStore {
  /** For logs: "azure stthecontextpod/episodes". Never includes a credential. */
  readonly label: string;
  /** The public HTTPS URL a listener fetches. Pure. */
  publicUrl(file: string): string;
  put(file: string, path: string): Promise<void>;
  /** Every episode file in the store. */
  list(): Promise<string[]>;
  remove(file: string): Promise<void>;
}

type Env = Record<string, string | undefined>;
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const EPISODE = /^\d{4}-\d{2}-\d{2}\.mp3$/;
const AZURE_API_VERSION = "2021-08-06";
/** Re-renders of a date reuse its key, so caches must not hold a file for long. */
const CACHE_CONTROL = "public, max-age=86400";
const S3_PREFIX = "episodes/";

function requireEnv(env: Env, name: string, store: string): string {
  const v = env[name]?.trim();
  if (!v) throw new Error(`Expected ${name} for PODCAST_STORE=${store}; it is not set`);
  return v;
}

function httpsBase(raw: string, name: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Expected ${name} to be an https URL; got "${raw}"`);
  }
  if (url.protocol !== "https:" || url.search || url.hash) throw new Error(`Expected ${name} to be an https URL with no query or fragment; got "${raw}"`);
  return raw.replace(/\/+$/, "");
}

function assertEpisode(file: string): void {
  if (!EPISODE.test(file)) throw new Error(`Expected an episode file name like 2026-12-07.mp3; got "${file}"`);
}

/** Blob names from one page of an Azure List Blobs response, and the marker for the next page ("" when done). Pure. */
export function parseAzureList(xml: string): { names: string[]; next: string } {
  const names = [...xml.matchAll(/<Name>([^<]*)<\/Name>/g)].map((m) => m[1] as string);
  const next = xml.match(/<NextMarker>([^<]*)<\/NextMarker>/)?.[1] ?? "";
  return { names, next };
}

/** Azure Blob Storage through a container SAS; plain fetch, no SDK. */
export function azureStore(containerUrl: string, sas: string, fetchImpl: FetchLike = fetch): AudioStore {
  const base = httpsBase(containerUrl, "PODCAST_AZURE_CONTAINER_URL");
  const query = sas.replace(/^\?/, "");
  if (!/(^|&)sig=/.test(query)) throw new Error("Expected PODCAST_AZURE_SAS to be a SAS query string with a sig= parameter");
  const signed = (path: string, extra = "") => `${base}${path}?${extra}${extra ? "&" : ""}${query}`;
  const headers = { "x-ms-version": AZURE_API_VERSION };
  const fail = async (what: string, res: Response) => {
    const body = (await res.text()).slice(0, 300).replace(/sig=[^&"<\s]+/g, "sig=REDACTED");
    return new Error(`Expected Azure to ${what}; got HTTP ${res.status}: ${body}`);
  };
  return {
    label: `azure ${new URL(base).hostname.split(".")[0]}${new URL(base).pathname}`,
    publicUrl: (file) => (assertEpisode(file), `${base}/${file}`),
    async put(file, path) {
      assertEpisode(file);
      const res = await fetchImpl(signed(`/${file}`), {
        method: "PUT",
        headers: { ...headers, "x-ms-blob-type": "BlockBlob", "x-ms-blob-content-type": "audio/mpeg", "x-ms-blob-cache-control": CACHE_CONTROL, "content-type": "audio/mpeg" },
        body: Bun.file(path),
      });
      if (res.status !== 201) throw await fail(`store ${file} (201)`, res);
    },
    async list() {
      const out: string[] = [];
      let marker = "";
      do {
        const res = await fetchImpl(signed("", `restype=container&comp=list${marker ? `&marker=${encodeURIComponent(marker)}` : ""}`), { headers });
        if (res.status !== 200) throw await fail("list the container (200)", res);
        const page = parseAzureList(await res.text());
        out.push(...page.names);
        marker = page.next;
      } while (marker);
      return out.filter((n) => EPISODE.test(n));
    },
    async remove(file) {
      assertEpisode(file);
      const res = await fetchImpl(signed(`/${file}`), { method: "DELETE", headers });
      if (res.status !== 202 && res.status !== 404) throw await fail(`delete ${file} (202 or 404)`, res);
    },
  };
}

/** The S3 calls this store uses; Bun's S3Client provides them. */
export interface S3Like {
  write(key: string, data: Blob, options: { type: string }): Promise<unknown>;
  list(input: { prefix: string; continuationToken?: string }): Promise<{ contents?: Array<{ key: string }>; isTruncated?: boolean; nextContinuationToken?: string }>;
  delete(key: string): Promise<unknown>;
}

/** An S3-compatible bucket (Cloudflare R2) served publicly at publicBase. */
export function s3Store(publicBase: string, client: S3Like): AudioStore {
  const base = httpsBase(publicBase, "PODCAST_AUDIO_BASE_URL");
  return {
    label: `s3 ${new URL(base).hostname}`,
    publicUrl: (file) => (assertEpisode(file), `${base}/${S3_PREFIX}${file}`),
    async put(file, path) {
      assertEpisode(file);
      await client.write(`${S3_PREFIX}${file}`, Bun.file(path), { type: "audio/mpeg" });
    },
    async list() {
      const out: string[] = [];
      let token: string | undefined;
      do {
        const page = await client.list(token ? { prefix: S3_PREFIX, continuationToken: token } : { prefix: S3_PREFIX });
        out.push(...(page.contents ?? []).map((o) => o.key.slice(S3_PREFIX.length)));
        token = page.isTruncated ? page.nextContinuationToken : undefined;
      } while (token);
      return out.filter((n) => EPISODE.test(n));
    },
    async remove(file) {
      assertEpisode(file);
      await client.delete(`${S3_PREFIX}${file}`);
    },
  };
}

/** The store PODCAST_STORE names, or null to keep MP3s in the Pages site. */
export function storeFromEnv(env: Env, fetchImpl: FetchLike = fetch): AudioStore | null {
  const kind = env.PODCAST_STORE?.trim();
  if (!kind) return null;
  if (kind === "azure") return azureStore(requireEnv(env, "PODCAST_AZURE_CONTAINER_URL", kind), requireEnv(env, "PODCAST_AZURE_SAS", kind), fetchImpl);
  if (kind === "s3") {
    for (const name of ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) requireEnv(env, name, kind);
    return s3Store(requireEnv(env, "PODCAST_AUDIO_BASE_URL", kind), new S3Client() as unknown as S3Like);
  }
  throw new Error(`Expected PODCAST_STORE to be azure, s3 or unset; got "${kind}"`);
}

/**
 * Confirm a listener can fetch the stored file before the feed points at it:
 * HEAD on the public URL must return 200 with the file's exact size.
 */
export async function verifyPublic(url: string, bytes: number, fetchImpl: FetchLike = fetch): Promise<void> {
  const res = await fetchImpl(url, { method: "HEAD" });
  const length = Number(res.headers.get("content-length"));
  if (res.status !== 200 || length !== bytes) {
    throw new Error(`Expected ${url} to be public with ${bytes} bytes; got HTTP ${res.status}, content-length ${res.headers.get("content-length")}`);
  }
}
