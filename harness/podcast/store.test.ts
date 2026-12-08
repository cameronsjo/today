import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { azureStore, parseAzureList, s3Store, storeFromEnv, verifyPublic, type S3Like } from "./store";

const CONTAINER = "https://acct.blob.core.windows.net/episodes";
const SAS = "sv=2021-08-06&si=newtab-builder&sr=c&sig=SECRETSIG%3D";

type Call = { url: string; method: string; headers: Record<string, string> };
function fakeFetch(responses: Array<[number, string?]>) {
  const calls: Call[] = [];
  const impl = async (url: string, init: RequestInit = {}) => {
    calls.push({ url, method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string> });
    const [status, body] = responses.shift() ?? [500, "no response queued"];
    return new Response(body ?? "", { status });
  };
  return { impl, calls };
}

function mp3File(): string {
  const path = join(mkdtempSync(join(tmpdir(), "store-")), "2026-12-07.mp3.part");
  writeFileSync(path, "mp3 bytes");
  return path;
}

test("azure put sends a block blob with the audio content type to a signed URL", async () => {
  const { impl, calls } = fakeFetch([[201]]);
  await azureStore(CONTAINER, SAS, impl).put("2026-12-07.mp3", mp3File());
  expect(calls[0]?.method).toBe("PUT");
  expect(calls[0]?.url).toBe(`${CONTAINER}/2026-12-07.mp3?${SAS}`);
  expect(calls[0]?.headers["x-ms-blob-type"]).toBe("BlockBlob");
  expect(calls[0]?.headers["x-ms-blob-content-type"]).toBe("audio/mpeg");
});

test("azure errors name the status and never echo the signature", async () => {
  const { impl } = fakeFetch([[403, `<Error><Message>Signature did not match. sig=SECRETSIG%3D</Message></Error>`]]);
  const err = await azureStore(CONTAINER, SAS, impl).put("2026-12-07.mp3", mp3File()).catch((e: Error) => e);
  expect(String(err)).toContain("got HTTP 403");
  expect(String(err)).not.toContain("SECRETSIG");
});

test("azure list follows NextMarker pages and returns only episode files", async () => {
  const page1 = "<EnumerationResults><Blobs><Blob><Name>2026-12-06.mp3</Name></Blob><Blob><Name>notes.txt</Name></Blob></Blobs><NextMarker>m2</NextMarker></EnumerationResults>";
  const page2 = "<EnumerationResults><Blobs><Blob><Name>2026-12-07.mp3</Name></Blob></Blobs><NextMarker /></EnumerationResults>";
  const { impl, calls } = fakeFetch([[200, page1], [200, page2]]);
  expect(await azureStore(CONTAINER, SAS, impl).list()).toEqual(["2026-12-06.mp3", "2026-12-07.mp3"]);
  expect(calls[1]?.url).toContain("marker=m2");
});

test("azure remove treats an already-missing blob as removed", async () => {
  const { impl } = fakeFetch([[202], [404]]);
  const store = azureStore(CONTAINER, SAS, impl);
  await store.remove("2026-12-01.mp3");
  await store.remove("2026-12-01.mp3");
});

test("parseAzureList reads names and an empty marker", () => {
  expect(parseAzureList("<Blobs><Blob><Name>a.mp3</Name></Blob></Blobs><NextMarker />")).toEqual({ names: ["a.mp3"], next: "" });
});

test("keys must be episode file names, so a store can never write elsewhere", async () => {
  const store = azureStore(CONTAINER, SAS, fakeFetch([]).impl);
  expect(() => store.publicUrl("../other/x.mp3")).toThrow("episode file name");
  await expect(store.remove("2026-12-07.mp3?comp=metadata")).rejects.toThrow("episode file name");
});

test("s3 store writes, lists and deletes under episodes/ and serves from the public base", async () => {
  const ops: string[] = [];
  const client: S3Like = {
    write: async (key, _data, options) => ops.push(`write ${key} ${options.type}`),
    list: async ({ continuationToken }) =>
      continuationToken
        ? { contents: [{ key: "episodes/2026-12-07.mp3" }], isTruncated: false }
        : { contents: [{ key: "episodes/2026-12-06.mp3" }, { key: "episodes/readme" }], isTruncated: true, nextContinuationToken: "t" },
    delete: async (key) => ops.push(`delete ${key}`),
  };
  const store = s3Store("https://podcast.example.com/", client);
  expect(store.publicUrl("2026-12-07.mp3")).toBe("https://podcast.example.com/episodes/2026-12-07.mp3");
  await store.put("2026-12-07.mp3", mp3File());
  expect(await store.list()).toEqual(["2026-12-06.mp3", "2026-12-07.mp3"]);
  await store.remove("2026-12-06.mp3");
  expect(ops).toEqual(["write episodes/2026-12-07.mp3 audio/mpeg", "delete episodes/2026-12-06.mp3"]);
});

test("storeFromEnv: unset keeps MP3s in the site; a named store must be fully configured", () => {
  expect(storeFromEnv({})).toBeNull();
  expect(storeFromEnv({ PODCAST_STORE: "azure", PODCAST_AZURE_CONTAINER_URL: CONTAINER, PODCAST_AZURE_SAS: SAS })?.label).toBe("azure acct/episodes");
  expect(() => storeFromEnv({ PODCAST_STORE: "azure", PODCAST_AZURE_CONTAINER_URL: CONTAINER })).toThrow("Expected PODCAST_AZURE_SAS");
  expect(() => storeFromEnv({ PODCAST_STORE: "azure", PODCAST_AZURE_CONTAINER_URL: "http://acct/episodes", PODCAST_AZURE_SAS: SAS })).toThrow("https URL");
  expect(() => storeFromEnv({ PODCAST_STORE: "azure", PODCAST_AZURE_CONTAINER_URL: CONTAINER, PODCAST_AZURE_SAS: "sv=x" })).toThrow("sig=");
  expect(() => storeFromEnv({ PODCAST_STORE: "s3", PODCAST_AUDIO_BASE_URL: "https://p.example.com" })).toThrow("Expected S3_ENDPOINT");
  expect(() => storeFromEnv({ PODCAST_STORE: "gcs" })).toThrow('got "gcs"');
});

test("verifyPublic needs a 200 with the exact size", async () => {
  const ok = async () => new Response(null, { status: 200, headers: { "content-length": "9" } });
  await verifyPublic("https://x/2026-12-07.mp3", 9, ok);
  const priv = async () => new Response(null, { status: 404 });
  await expect(verifyPublic("https://x/2026-12-07.mp3", 9, priv)).rejects.toThrow("got HTTP 404");
  await expect(verifyPublic("https://x/2026-12-07.mp3", 10, ok)).rejects.toThrow("content-length 9");
});
