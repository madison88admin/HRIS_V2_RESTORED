const store = new Map();

// Bounded cache: keep at most MAX_ENTRIES entries, evicting the least-recently-used
// entry when full (getCache touches entries so hot keys survive). Expired entries
// are swept lazily on get/set.
const MAX_ENTRIES = 100;

// Bump this when a cached response SHAPE changes so a deploy that changes the
// payload structure never serves stale-shaped data from the old version's keys.
export const CACHE_VERSION = 'v2';

const sweepExpired = () => {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (now > entry.expiresAt) store.delete(key);
  }
};

export const getCache = (key) => {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  // Touch the entry so LRU eviction keeps recently used keys.
  store.delete(key);
  store.set(key, entry);
  return entry.value;
};

export const setCache = (key, value, ttlSeconds = 60) => {
  if (store.size >= MAX_ENTRIES) sweepExpired();
  while (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
  store.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
};

export const clearCache = (key) => {
  if (key) {
    store.delete(key);
  } else {
    store.clear();
  }
};

/**
 * Build a stable, versioned cache key from a namespace + request query.
 * Volatile params (e.g. `_t` cache-busters) are stripped so background
 * refreshes share a single key instead of creating a new entry per request.
 */
export const buildCacheKey = (namespace, query = {}) => {
  const { _t, ...clean } = query || {};
  return `${namespace}:${CACHE_VERSION}:${JSON.stringify(clean)}`;
};
