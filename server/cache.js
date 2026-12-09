/** Simple in-memory TTL cache for Airtable list reads */
const store = new Map();

export function cacheGet(key) {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) {
    store.delete(key);
    return null;
  }
  return hit.value;
}

export function cacheSet(key, value, ttlMs = 45000) {
  store.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}

export function cacheInvalidate(prefix = '') {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export async function cached(key, ttlMs, loader) {
  const existing = cacheGet(key);
  if (existing != null) return existing;
  const value = await loader();
  return cacheSet(key, value, ttlMs);
}
