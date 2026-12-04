/**
 * Lightweight in-memory query cache for high-frequency modal pickers (e.g., patients).
 * Eliminates redundant network calls without adding external libraries.
 */

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();

const DEFAULT_TTL_MS = 2 * 60 * 1000; // 2 minutes

export const apiCache = {
  /**
   * Fetch data or return cached value if within TTL
   */
  async getOrFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttlMs: number = DEFAULT_TTL_MS
  ): Promise<T> {
    const cached = memoryCache.get(key) as CacheEntry<T> | undefined;
    const now = Date.now();

    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    const data = await fetcher();
    memoryCache.set(key, {
      data,
      expiresAt: now + ttlMs,
    });

    return data;
  },

  /**
   * Invalidate a single key or all keys matching a prefix
   */
  invalidate(keyPrefix?: string): void {
    if (!keyPrefix) {
      memoryCache.clear();
      return;
    }

    for (const key of memoryCache.keys()) {
      if (key.startsWith(keyPrefix)) {
        memoryCache.delete(key);
      }
    }
  },
};
