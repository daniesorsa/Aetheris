import type { ChordBlendParams } from './types';

export const DEFAULT_CHORD_BLEND: ChordBlendParams = {
  enabled: false,
  decaySec: 3.5,
  transitionTimeSec: 2.0,
  blendPercent: 65,
};

export function normalizeChordBlend(input?: Partial<ChordBlendParams> | null): ChordBlendParams {
  if (!input) return { ...DEFAULT_CHORD_BLEND };
  const decaySec = Number.isFinite(input.decaySec)
    ? Math.max(0.5, Math.min(10, Number(input.decaySec)))
    : DEFAULT_CHORD_BLEND.decaySec;
  const transitionTimeSec = Number.isFinite(input.transitionTimeSec)
    ? Math.max(0.2, Math.min(6, Number(input.transitionTimeSec)))
    : DEFAULT_CHORD_BLEND.transitionTimeSec;
  const blendPercent = Number.isFinite(input.blendPercent)
    ? Math.max(0, Math.min(100, Math.round(Number(input.blendPercent))))
    : DEFAULT_CHORD_BLEND.blendPercent;

  return {
    enabled: Boolean(input.enabled),
    decaySec: Number(decaySec.toFixed(2)),
    transitionTimeSec: Number(transitionTimeSec.toFixed(2)),
    blendPercent,
  };
}

export interface BlendVoiceEnvelopePlan {
  /** Override attack in seconds for the incoming chord voice */
  attackSec: number;
  /** Override release in seconds for the voice tail */
  releaseSec: number;
  /** Extra hold duration past chord boundary so the outgoing chord melts into the next */
  overlapHoldSec: number;
  /** Gentle attack multiplier for rhythmic/keyboard layers when blend is active */
  softnessFactor: number;
}

/**
 * Pure DSP envelope planner for Smooth Chord Blend vs Rigid Structured transitions.
 * - When `blend.enabled === false`: returns null so the engine preserves crisp, exact
 *   structured changes (including adaptive short-chord caps).
 * - When `blend.enabled === true`: computes seamless velvet entrance (`transitionTimeSec`),
 *   extended harmonic tail (`decaySec`), and cross-boundary overlap weighted by `blendPercent`.
 */
export function computeChordBlendEnvelope(
  blend: ChordBlendParams,
  userAttackSec: number,
  userReleaseSec: number,
  chordBeats: number,
  chordDurSec: number,
): BlendVoiceEnvelopePlan | null {
  const safe = normalizeChordBlend(blend);
  if (!safe.enabled || safe.blendPercent <= 0) {
    return null;
  }

  const ratio = safe.blendPercent / 100;
  const safeUserAttack = Math.max(0.005, Math.min(6, userAttackSec));
  const safeUserRelease = Math.max(0.06, Math.min(10, userReleaseSec));

  // Incoming chord blooms smoothly over `transitionTimeSec` weighted by blendPercent,
  // capped proportionally to chordDurSec so even 2-beat chords still reach clear bloom.
  const maxAttackForChord =
    chordBeats <= 2
      ? Math.max(0.18, chordDurSec * (0.45 + 0.35 * ratio))
      : Math.max(0.25, chordDurSec * 0.85);
  const desiredAttack = safeUserAttack + (safe.transitionTimeSec - safeUserAttack) * ratio;
  const attackSec = Math.max(
    0.04,
    Math.min(6.0, Math.max(safeUserAttack * 0.65, Math.min(desiredAttack, maxAttackForChord))),
  );

  // Outgoing chord tail persists over `decaySec` scaled by blendPercent so changes feel liquid.
  const desiredRelease = Math.max(safeUserRelease, safe.decaySec * (0.45 + 0.55 * ratio));
  const releaseSec = Math.max(0.15, Math.min(10.0, desiredRelease));

  // Overlap hold extends the sustained body slightly past the chord boundary into the next chord.
  const overlapHoldSec = Number(
    Math.min(safe.decaySec * 0.45, safe.transitionTimeSec * 0.55 * ratio).toFixed(3),
  );

  return {
    attackSec: Number(attackSec.toFixed(3)),
    releaseSec: Number(releaseSec.toFixed(3)),
    overlapHoldSec,
    softnessFactor: Number(ratio.toFixed(3)),
  };
}

/**
 * Selects the harmonic subset of the PREVIOUS chord's upper voices to carry over and
 * crossfade into the NEW chord, prioritizing common tones and close voice-led neighbors
 * so the harmonic smear sounds lush and cinematic rather than muddy.
 */
export function selectBlendedPrevNotes(
  prevUpperNotes: readonly number[] | undefined,
  nextUpperNotes: readonly number[],
  blend: ChordBlendParams,
): { notes: number[]; gainScale: number; decaySec: number } {
  const safe = normalizeChordBlend(blend);
  if (
    !safe.enabled ||
    safe.blendPercent <= 0 ||
    !prevUpperNotes ||
    prevUpperNotes.length === 0
  ) {
    return { notes: [], gainScale: 0, decaySec: safe.decaySec };
  }

  const ratio = safe.blendPercent / 100;
  const targetCount = Math.max(
    1,
    Math.min(prevUpperNotes.length, Math.round(prevUpperNotes.length * ratio)),
  );

  // Score each previous upper voice by minimum semitone distance to the incoming chord
  // (common tones = 0 distance come first, then closest smooth neighbor pitches).
  const scored = prevUpperNotes.map((note) => {
    const minDist =
      nextUpperNotes.length > 0
        ? Math.min(...nextUpperNotes.map((n) => Math.abs(n - note)))
        : 0;
    return { note, minDist };
  });

  scored.sort((a, b) => a.minDist - b.minDist || b.note - a.note);

  const selected = scored
    .slice(0, targetCount)
    .map((item) => item.note)
    .sort((a, b) => a - b);

  // Smooth equal-power-inspired gain scaling (0..0.52) so blended bridge stays musical
  const gainScale = Number((Math.pow(ratio, 0.85) * 0.52).toFixed(3));

  return {
    notes: selected,
    gainScale,
    decaySec: safe.decaySec,
  };
}
