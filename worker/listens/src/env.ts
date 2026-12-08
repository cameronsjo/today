/**
 * The bindings this Worker uses, typed to just the calls it makes, so it needs
 * no @cloudflare/workers-types dependency and tests can pass plain fakes.
 */
export interface KVLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface AnalyticsEngineLike {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export interface Env {
  /** https, ending in "/"; the redirect is AUDIO_BASE + "<date>.mp3". */
  AUDIO_BASE: string;
  KEYS: KVLike;
  LISTENS: AnalyticsEngineLike;
}

export interface ContextLike {
  waitUntil(promise: Promise<unknown>): void;
}
