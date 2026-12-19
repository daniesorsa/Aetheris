/**
 * Deterministic seeded PRNG (Mulberry32) for identical scheduling
 * across real-time AudioContext and OfflineAudioContext renders.
 */
export function createPrng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(baseSeed: number, ...salts: number[]): number {
  let h = (baseSeed ^ 0x811c9dc5) >>> 0;
  for (const s of salts) {
    h ^= (s | 0) >>> 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function pickWeighted<T>(rng: () => number, items: readonly T[]): T {
  const index = Math.min(items.length - 1, Math.floor(rng() * items.length));
  return items[index];
}
