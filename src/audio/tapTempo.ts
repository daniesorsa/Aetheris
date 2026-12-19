export interface TapTempoState {
  timestamps: number[];
  bpm: number | null;
}

export const TAP_RESET_MS = 2500;
export const TAP_MAX_SAMPLES = 6;

/**
 * Pure Tap Tempo calculator averaging the last 4–6 intervals, resetting cleanly
 * if more than 2.5 seconds pass between taps.
 */
export function registerTapTempo(
  prevTimestamps: readonly number[],
  nowMs: number,
  minBpm = 40,
  maxBpm = 140,
): TapTempoState {
  const last = prevTimestamps[prevTimestamps.length - 1];
  const isExpired = last !== undefined && nowMs - last > TAP_RESET_MS;
  const base = isExpired ? [] : [...prevTimestamps];
  const next = [...base, nowMs].slice(-TAP_MAX_SAMPLES);

  if (next.length < 2) {
    return { timestamps: next, bpm: null };
  }

  let intervalSum = 0;
  let count = 0;
  for (let i = 1; i < next.length; i++) {
    const dt = next[i] - next[i - 1];
    if (dt > 120 && dt <= TAP_RESET_MS) {
      intervalSum += dt;
      count += 1;
    }
  }

  if (count === 0) {
    return { timestamps: next, bpm: null };
  }

  const avgMs = intervalSum / count;
  const rawBpm = 60000 / avgMs;
  const clampedBpm = Math.max(minBpm, Math.min(maxBpm, Math.round(rawBpm)));

  return {
    timestamps: next,
    bpm: clampedBpm,
  };
}
