// A small in-memory cache with two protections that matter under pressure:
//
//  1. TTL: an answer is reused for a few seconds / minutes.
//  2. "Single flight": when 500 visitors ask for the same missing answer at the
//     same moment, only ONE of them runs the database query. The others wait
//     for that one result (this is called a cache stampede, and it is what
//     brings a database down on a busy page).
//
// It lives in this process only. That is fine for one API instance, and with
// several instances each one keeps its own copy (the TTL keeps them close).

type Entry<T> = { value: T; expiresAt: number };

export class TtlCache<T> {
  private readonly store = new Map<string, Entry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();
  // Goes up every time the cache is cleared. A query that STARTED before the
  // clear may finish with old data: that answer is given to the caller who
  // asked, but it is not kept.
  private generation = 0;

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 500
  ) {}

  // Returns the cached value, or runs `load` once (shared by all callers)
  async get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.store.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.value;
    if (hit) this.store.delete(key);

    const running = this.inFlight.get(key);
    if (running) return running;

    const startedIn = this.generation;
    const promise = load()
      .then((value) => {
        if (startedIn === this.generation) this.set(key, value);
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  private set(key: string, value: T): void {
    this.store.delete(key);
    if (this.store.size >= this.maxEntries) {
      const now = Date.now();
      for (const [k, entry] of this.store) {
        if (entry.expiresAt <= now) this.store.delete(k);
      }
      // Still full: drop the oldest entries (a Map keeps insertion order)
      while (this.store.size >= this.maxEntries) {
        const oldest = this.store.keys().next().value;
        if (oldest === undefined) break;
        this.store.delete(oldest);
      }
    }
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  // Forget everything (called when the data changes)
  clear(): void {
    this.generation++;
    this.inFlight.clear();
    this.store.clear();
  }
}

// Every cache created with registerCache() is emptied by clearAllCaches()
const registry: TtlCache<any>[] = [];

export const registerCache = <T>(cache: TtlCache<T>): TtlCache<T> => {
  registry.push(cache);
  return cache;
};

export const clearAllCaches = (): void => {
  for (const cache of registry) cache.clear();
};
