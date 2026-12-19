import { createPrng, hashSeed } from './prng';
import type {
  ChordExtension,
  ChordStep,
  HarmonyState,
  PlannedChordWindow,
  PlannedNoteEvent,
  PlannedTimeline,
  RootNote,
  ScaleType,
  StudioState,
  WorldId,
} from './types';

export const ROOT_NOTES: readonly RootNote[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export const SCALE_DEFINITIONS: Record<
  ScaleType,
  { label: string; intervals: readonly number[]; description: string }
> = {
  natural_minor: {
    label: 'Menor Natural',
    intervals: [0, 2, 3, 5, 7, 8, 10],
    description: 'Melancólica, íntima y cinematográfica',
  },
  major: {
    label: 'Mayor',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    description: 'Luminosa, estable y abierta',
  },
  dorian: {
    label: 'Dórica',
    intervals: [0, 2, 3, 5, 7, 9, 10],
    description: 'Nostálgica, suspendida y contemplativa',
  },
  lydian: {
    label: 'Lidia',
    intervals: [0, 2, 4, 6, 7, 9, 11],
    description: 'Onírica, flotante y celestial',
  },
  pentatonic: {
    label: 'Pentatónica',
    intervals: [0, 2, 4, 7, 9, 12, 14],
    description: 'Pura, sin tensiones y meditativa',
  },
  phrygian: {
    label: 'Frigia',
    intervals: [0, 1, 3, 5, 7, 8, 10],
    description: 'Oscura, hipnótica y misteriosa',
  },
};

export const CHORD_EXTENSIONS: readonly { id: ChordExtension; label: string; suffix: string }[] = [
  { id: 'triad', label: 'Tríada', suffix: '' },
  { id: 'sus2', label: 'Sus2', suffix: 'sus2' },
  { id: 'sus4', label: 'Sus4', suffix: 'sus4' },
  { id: '7', label: '7ma', suffix: '7' },
  { id: 'maj7', label: 'Maj7', suffix: 'maj7' },
  { id: 'add9', label: 'Add9', suffix: 'add9' },
];

export interface ProgressionPreset {
  id: string;
  name: string;
  subtitle: string;
  recommendedScale: ScaleType;
  recommendedRoot: RootNote;
  steps4: ChordStep[];
  steps8: ChordStep[];
}

export const PROGRESSION_PRESETS: readonly ProgressionPreset[] = [
  {
    id: 'contemplativa',
    name: 'Contemplativa',
    subtitle: 'i - VI - III - VII',
    recommendedScale: 'natural_minor',
    recommendedRoot: 'A',
    steps4: [
      { degree: 0, extension: 'triad' },
      { degree: 5, extension: 'maj7' },
      { degree: 2, extension: 'add9' },
      { degree: 6, extension: 'sus2' },
    ],
    steps8: [
      { degree: 0, extension: 'triad' },
      { degree: 5, extension: 'maj7' },
      { degree: 2, extension: 'add9' },
      { degree: 6, extension: 'sus2' },
      { degree: 0, extension: '7' },
      { degree: 3, extension: 'triad' },
      { degree: 5, extension: 'maj7' },
      { degree: 6, extension: 'sus4' },
    ],
  },
  {
    id: 'espacial_epica',
    name: 'Espacial / Épica',
    subtitle: 'i - VII - iv - v',
    recommendedScale: 'natural_minor',
    recommendedRoot: 'D',
    steps4: [
      { degree: 0, extension: 'sus2' },
      { degree: 6, extension: 'add9' },
      { degree: 3, extension: '7' },
      { degree: 4, extension: 'triad' },
    ],
    steps8: [
      { degree: 0, extension: 'sus2' },
      { degree: 6, extension: 'add9' },
      { degree: 3, extension: '7' },
      { degree: 4, extension: 'triad' },
      { degree: 5, extension: 'maj7' },
      { degree: 2, extension: 'sus2' },
      { degree: 3, extension: '7' },
      { degree: 0, extension: 'add9' },
    ],
  },
  {
    id: 'nostalgia_aero',
    name: 'Nostalgia Aero Y2K',
    subtitle: 'Imaj7 - IVmaj7 - vi7 - Vadd9',
    recommendedScale: 'major',
    recommendedRoot: 'F',
    steps4: [
      { degree: 0, extension: 'maj7' },
      { degree: 3, extension: 'maj7' },
      { degree: 5, extension: '7' },
      { degree: 4, extension: 'add9' },
    ],
    steps8: [
      { degree: 0, extension: 'maj7' },
      { degree: 3, extension: 'maj7' },
      { degree: 5, extension: '7' },
      { degree: 4, extension: 'add9' },
      { degree: 1, extension: '7' },
      { degree: 3, extension: 'maj7' },
      { degree: 2, extension: '7' },
      { degree: 4, extension: 'sus2' },
    ],
  },
  {
    id: 'onirica_lidia',
    name: 'Onírica Lidia',
    subtitle: 'I - II - vii - I',
    recommendedScale: 'lydian',
    recommendedRoot: 'C',
    steps4: [
      { degree: 0, extension: 'maj7' },
      { degree: 1, extension: 'add9' },
      { degree: 6, extension: '7' },
      { degree: 0, extension: 'sus2' },
    ],
    steps8: [
      { degree: 0, extension: 'maj7' },
      { degree: 1, extension: 'add9' },
      { degree: 6, extension: '7' },
      { degree: 0, extension: 'sus2' },
      { degree: 4, extension: 'add9' },
      { degree: 1, extension: 'triad' },
      { degree: 5, extension: '7' },
      { degree: 0, extension: 'maj7' },
    ],
  },
  {
    id: 'minimalista_drone',
    name: 'Minimalista / Drone',
    subtitle: 'i - iv - i - VI',
    recommendedScale: 'dorian',
    recommendedRoot: 'E',
    steps4: [
      { degree: 0, extension: 'sus2' },
      { degree: 3, extension: 'sus4' },
      { degree: 0, extension: 'triad' },
      { degree: 5, extension: 'maj7' },
    ],
    steps8: [
      { degree: 0, extension: 'sus2' },
      { degree: 0, extension: 'triad' },
      { degree: 3, extension: 'sus4' },
      { degree: 3, extension: '7' },
      { degree: 0, extension: 'sus2' },
      { degree: 5, extension: 'maj7' },
      { degree: 6, extension: 'sus2' },
      { degree: 0, extension: 'add9' },
    ],
  },
];

const ROMAN_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;
const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'] as const;

export function rootNoteToMidi(root: RootNote, octave = 3): number {
  const index = ROOT_NOTES.indexOf(root);
  const safeIndex = index >= 0 ? index : 0;
  return (octave + 1) * 12 + safeIndex;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function getScaleMidiNote(root: RootNote, scale: ScaleType, degreeOffset: number, baseOctave = 3): number {
  const intervals = SCALE_DEFINITIONS[scale].intervals;
  const len = 7;
  const normalizedDegree = ((degreeOffset % len) + len) % len;
  const octaveShift = Math.floor(degreeOffset / len);
  const rootMidi = rootNoteToMidi(root, baseOctave);
  return rootMidi + intervals[normalizedDegree] + octaveShift * 12;
}

/**
 * Builds voiced MIDI notes for a diatonic chord degree + color extension,
 * returning sorted MIDI note numbers plus human-readable symbol and Roman numeral.
 */
export function buildChordVoicing(
  root: RootNote,
  scale: ScaleType,
  step: ChordStep,
  baseOctave = 3,
): { midiNotes: number[]; symbol: string; roman: string; quality: 'maj' | 'min' | 'dim' | 'sus' } {
  const deg = Math.max(0, Math.min(6, Math.floor(step.degree)));
  const rootMidi = getScaleMidiNote(root, scale, deg, baseOctave);
  const secondMidi = getScaleMidiNote(root, scale, deg + 1, baseOctave);
  const thirdMidi = getScaleMidiNote(root, scale, deg + 2, baseOctave);
  const fourthMidi = getScaleMidiNote(root, scale, deg + 3, baseOctave);
  const fifthMidi = getScaleMidiNote(root, scale, deg + 4, baseOctave);
  const seventhMidi = getScaleMidiNote(root, scale, deg + 6, baseOctave);
  const ninthMidi = getScaleMidiNote(root, scale, deg + 8, baseOctave);

  const thirdInterval = thirdMidi - rootMidi;
  const fifthInterval = fifthMidi - rootMidi;

  let quality: 'maj' | 'min' | 'dim' | 'sus' = 'maj';
  if (thirdInterval === 3 && fifthInterval === 6) {
    quality = 'dim';
  } else if (thirdInterval <= 3) {
    quality = 'min';
  }

  let notes: number[];
  switch (step.extension) {
    case 'sus2':
      notes = [rootMidi, secondMidi, fifthMidi];
      quality = 'sus';
      break;
    case 'sus4':
      notes = [rootMidi, fourthMidi, fifthMidi];
      quality = 'sus';
      break;
    case '7':
      notes = [rootMidi, thirdMidi, fifthMidi, seventhMidi];
      break;
    case 'maj7':
      notes = [rootMidi, thirdMidi, fifthMidi, rootMidi + 11];
      break;
    case 'add9':
      notes = [rootMidi, thirdMidi, fifthMidi, ninthMidi];
      break;
    case 'triad':
    default:
      notes = [rootMidi, thirdMidi, fifthMidi];
      break;
  }

  // Ensure strictly ascending order & deduplication
  const uniqueSorted = Array.from(new Set(notes)).sort((a, b) => a - b);

  const noteName = ROOT_NOTES[((rootMidi % 12) + 12) % 12];
  const extSuffix = CHORD_EXTENSIONS.find((e) => e.id === step.extension)?.suffix ?? '';

  let qualitySuffix = '';
  if (quality === 'min') qualitySuffix = 'm';
  else if (quality === 'dim') qualitySuffix = 'dim';

  const symbol = `${noteName}${qualitySuffix}${extSuffix}`;

  const romanBase = quality === 'min' || quality === 'dim' ? ROMAN_LOWER[deg] : ROMAN_UPPER[deg];
  const romanDim = quality === 'dim' ? '°' : '';
  const roman = `${romanBase}${romanDim}${extSuffix}`;

  return {
    midiNotes: uniqueSorted,
    symbol,
    roman,
    quality,
  };
}

export function getActiveChordSteps(harmony: HarmonyState): ChordStep[] {
  const count = harmony.stepCount === 8 ? 8 : 4;
  const result: ChordStep[] = [];
  for (let i = 0; i < count; i++) {
    result.push(harmony.steps[i] ?? harmony.steps[i % harmony.steps.length] ?? { degree: 0, extension: 'triad' });
  }
  return result;
}

export function secondsPerBeat(bpm: number): number {
  const clamped = Math.max(40, Math.min(110, bpm));
  return 60 / clamped;
}

export function secondsPerBar(bpm: number): number {
  return secondsPerBeat(bpm) * 4;
}

/**
 * Applies evolutionary mutations to a chord voicing over long tracks:
 * inversions, drop-2 open spacing, or tasteful scale passing tones.
 */
function evolveVoicing(
  baseNotes: number[],
  root: RootNote,
  scale: ScaleType,
  barIndex: number,
  mutation: number,
  rng: () => number,
): number[] {
  const notes = [...baseNotes];
  if (mutation <= 0.02 || barIndex < 2) return notes;

  // Cycle evolution smoothly every 4-8 bars
  const cycleIntensity = mutation * (0.55 + 0.45 * Math.sin(barIndex * 0.35));

  if (rng() < cycleIntensity * 0.65 && notes.length >= 3) {
    // Smooth inversion: lift lowest non-bass voice up an octave or drop highest down
    const idx = rng() < 0.5 ? 0 : 1;
    notes[idx] += 12;
  }

  if (rng() < cycleIntensity * 0.5) {
    // Add an upper color / passing tone from the scale
    const passingDeg = Math.floor(rng() * 7);
    const passingMidi = getScaleMidiNote(root, scale, passingDeg, 4);
    if (!notes.includes(passingMidi)) {
      notes.push(passingMidi);
    }
  }

  return notes.sort((a, b) => a - b);
}

/**
 * Selects the note index for a melodic sequence step according to the active pattern.
 */
function selectPatternNote(
  pool: number[],
  stepIndex: number,
  pattern: HarmonyState['pattern'],
  rng: () => number,
): number {
  if (pool.length === 0) return 60;
  const len = pool.length;
  switch (pattern) {
    case 'ascending':
      return pool[stepIndex % len];
    case 'descending':
      return pool[(len - 1 - (stepIndex % len) + len) % len];
    case 'ping_pong': {
      if (len <= 1) return pool[0];
      const period = (len - 1) * 2;
      const pos = stepIndex % period;
      const idx = pos < len ? pos : period - pos;
      return pool[idx];
    }
    case 'generative_random':
      return pool[Math.floor(rng() * len)];
    case 'minimal_sparse':
      return pool[(stepIndex * 2) % len];
    case 'long_chords':
    default:
      return pool[stepIndex % len];
  }
}

/**
 * Deterministically plans chord windows and per-world note events over
 * [startTime, startTime + duration] using only the AudioContext clock and seed.
 */
export function planTimelineEvents(
  startTime: number,
  duration: number,
  state: StudioState,
  seed: number,
  startBarOffset = 0,
): PlannedTimeline {
  const { harmony, channels } = state;
  const beatDur = secondsPerBeat(harmony.bpm);
  const barDur = beatDur * 4;
  const steps = getActiveChordSteps(harmony);
  const barsPerChord = harmony.barsPerChord;
  const chordDur = barDur * barsPerChord;

  const endTime = startTime + Math.max(0.1, duration);
  const totalBars = Math.max(1, Math.ceil(duration / barDur));

  const chords: PlannedChordWindow[] = [];
  const events: PlannedNoteEvent[] = [];

  // Determine Solo/Mute effective audibility per world
  const worldIds = Object.keys(channels) as WorldId[];
  const anySolo = worldIds.some((id) => channels[id].solo);
  const isWorldAudible = (id: WorldId): boolean => {
    const ch = channels[id];
    if (ch.volume <= 0.001) return false;
    if (anySolo) return ch.solo;
    return !ch.mute;
  };

  // Generate chord windows covering the requested duration
  const firstChordIndex = Math.floor(startBarOffset / barsPerChord);
  const chordCount = Math.ceil((startBarOffset + totalBars) / barsPerChord) - firstChordIndex + 1;

  for (let i = 0; i < chordCount; i++) {
    const globalChordIdx = firstChordIndex + i;
    const stepIdx = ((globalChordIdx % steps.length) + steps.length) % steps.length;
    const barStart = globalChordIdx * barsPerChord;
    const relativeBar = barStart - startBarOffset;
    const chordStart = startTime + relativeBar * barDur;

    if (chordStart >= endTime) break;
    if (chordStart + chordDur <= startTime) continue;

    const step = steps[stepIdx];
    const baseVoicing = buildChordVoicing(harmony.rootNote, harmony.scale, step, 3);
    const chordRng = createPrng(hashSeed(seed, globalChordIdx, 101));
    const evolvedNotes = evolveVoicing(
      baseVoicing.midiNotes,
      harmony.rootNote,
      harmony.scale,
      barStart,
      harmony.mutation,
      chordRng,
    );

    const clippedStart = Math.max(startTime, chordStart);
    const clippedEnd = Math.min(endTime, chordStart + chordDur);
    const windowDuration = Math.max(0.05, clippedEnd - clippedStart);

    chords.push({
      chordIndex: stepIdx,
      barStart,
      startTime: clippedStart,
      duration: windowDuration,
      step,
      midiNotes: evolvedNotes,
      symbol: baseVoicing.symbol,
      roman: baseVoicing.roman,
    });

    // Build melodic note pool across 2 octaves for arpeggio / melodic worlds
    const melodicPool = [
      ...evolvedNotes,
      ...evolvedNotes.map((n) => n + 12),
    ].sort((a, b) => a - b);

    const bassMidi = baseVoicing.midiNotes[0] - 12;

    // 1. Puerto de las Nubes — Warm detuned analog pad swells (once per chord)
    if (isWorldAudible('puerto_nubes') && chordStart >= startTime - 0.01) {
      events.push({
        worldId: 'puerto_nubes',
        time: Math.max(startTime, chordStart),
        duration: Math.min(windowDuration * 0.96, endTime - Math.max(startTime, chordStart)),
        midi: evolvedNotes[0],
        extraNotes: evolvedNotes.slice(1, 4),
        velocity: 0.72,
        chordIndex: stepIdx,
        isAccent: true,
      });
    }

    // 2. Varadero Cósmico — Deep space drone + high crystalline overtone shimmers
    if (isWorldAudible('varadero_cosmico')) {
      if (chordStart >= startTime - 0.01) {
        events.push({
          worldId: 'varadero_cosmico',
          time: Math.max(startTime, chordStart),
          duration: Math.min(windowDuration * 1.02, endTime - Math.max(startTime, chordStart)),
          midi: bassMidi,
          extraNotes: [bassMidi + 7, evolvedNotes[evolvedNotes.length - 1] + 12],
          velocity: 0.68,
          chordIndex: stepIdx,
          isAccent: true,
        });
      }
      // High crystalline harmonics mid-chord
      const crystalRng = createPrng(hashSeed(seed, globalChordIdx, 202));
      const shimmerCount = Math.max(1, Math.round(barsPerChord * (0.6 + harmony.density)));
      for (let s = 0; s < shimmerCount; s++) {
        const t = chordStart + ((s + 0.5) / shimmerCount) * chordDur;
        if (t < startTime || t >= endTime - 0.2) continue;
        if (crystalRng() > 0.35 + harmony.density * 0.65) continue;
        const note = selectPatternNote(melodicPool, globalChordIdx * 3 + s, harmony.pattern, crystalRng) + 12;
        events.push({
          worldId: 'varadero_cosmico',
          time: t,
          duration: Math.min(beatDur * 3.5, endTime - t),
          midi: note,
          velocity: 0.36 + crystalRng() * 0.22,
          chordIndex: stepIdx,
          isAccent: false,
        });
      }
    }

    // 3. Matriz Blanca — Arctic wind swells + metallic radar pulses
    if (isWorldAudible('matriz_blanca')) {
      const windRng = createPrng(hashSeed(seed, globalChordIdx, 303));
      if (chordStart >= startTime - 0.01) {
        // Continuous wind breath for chord window
        events.push({
          worldId: 'matriz_blanca',
          time: Math.max(startTime, chordStart),
          duration: Math.min(windowDuration, endTime - Math.max(startTime, chordStart)),
          midi: evolvedNotes[0] + 12,
          velocity: 0.55,
          chordIndex: stepIdx,
          isAccent: true, // marks wind bed
        });
      }
      // Metallic radar pulses synced to beat grid
      const pulseStep = harmony.pattern === 'minimal_sparse' ? beatDur * 3 : beatDur * 1.5;
      for (let offset = beatDur * 0.5; offset < chordDur; offset += pulseStep) {
        const t = chordStart + offset;
        if (t < startTime || t >= endTime - 0.1) continue;
        if (windRng() > 0.22 + harmony.density * 0.55) continue;
        const radarMidi = selectPatternNote(melodicPool, Math.floor(offset / beatDur) + globalChordIdx, harmony.pattern, windRng) + 12;
        events.push({
          worldId: 'matriz_blanca',
          time: t,
          duration: Math.min(beatDur * 1.8, endTime - t),
          midi: radarMidi,
          velocity: 0.28 + windRng() * 0.24,
          chordIndex: stepIdx,
          isAccent: false, // marks metallic radar ping
        });
      }
    }

    // 4. Abismo de los Gigantes — Warm oceanic sub-bass + liquid resonant swells
    if (isWorldAudible('abismo_gigantes')) {
      const abyssRng = createPrng(hashSeed(seed, globalChordIdx, 404));
      if (chordStart >= startTime - 0.01) {
        events.push({
          worldId: 'abismo_gigantes',
          time: Math.max(startTime, chordStart),
          duration: Math.min(windowDuration * 0.98, endTime - Math.max(startTime, chordStart)),
          midi: Math.max(28, bassMidi),
          extraNotes: [Math.max(35, bassMidi + 7)],
          velocity: 0.82,
          chordIndex: stepIdx,
          isAccent: true,
        });
      }
      // Occasional resonant liquid swell on beat 3
      if (barsPerChord >= 2 && abyssRng() < 0.45 + harmony.density * 0.4) {
        const swellTime = chordStart + chordDur * 0.5;
        if (swellTime >= startTime && swellTime < endTime - 0.3) {
          events.push({
            worldId: 'abismo_gigantes',
            time: swellTime,
            duration: Math.min(beatDur * 4, endTime - swellTime),
            midi: Math.max(33, bassMidi + 5),
            velocity: 0.5,
            chordIndex: stepIdx,
            isAccent: false,
          });
        }
      }
    }

    // 5. Bóvedas de Latón — Organic harp arpeggios + subtle clockwork pulse
    if (isWorldAudible('bovedas_laton')) {
      const brassRng = createPrng(hashSeed(seed, globalChordIdx, 505));
      const subdiv =
        harmony.pattern === 'long_chords'
          ? beatDur * 2
          : harmony.pattern === 'minimal_sparse'
            ? beatDur * 1.5
            : beatDur * 0.5;
      const totalSubsteps = Math.floor(chordDur / subdiv);
      for (let s = 0; s < totalSubsteps; s++) {
        const jitter = harmony.mutation > 0.3 ? (brassRng() - 0.5) * 0.012 : 0;
        const t = chordStart + s * subdiv + jitter;
        if (t < startTime || t >= endTime - 0.05) continue;

        // Subtle clockwork tick on even beats
        if (s % 2 === 0 && brassRng() < 0.55 + harmony.density * 0.35) {
          events.push({
            worldId: 'bovedas_laton',
            time: t,
            duration: 0.08,
            midi: evolvedNotes[0] + 24,
            velocity: 0.16 + (s % 4 === 0 ? 0.08 : 0),
            chordIndex: stepIdx,
            isAccent: false, // clockwork tick
          });
        }

        // Organic plucked harp note
        const triggerProb =
          harmony.pattern === 'minimal_sparse'
            ? 0.2 + harmony.density * 0.45
            : 0.28 + harmony.density * 0.68;
        if (brassRng() <= triggerProb) {
          let note = selectPatternNote(melodicPool, globalChordIdx * 8 + s, harmony.pattern, brassRng);
          // Evolutionary passing note
          if (harmony.mutation > 0.25 && brassRng() < harmony.mutation * 0.25) {
            const passDeg = Math.floor(brassRng() * 7);
            note = getScaleMidiNote(harmony.rootNote, harmony.scale, passDeg, 4);
          }
          events.push({
            worldId: 'bovedas_laton',
            time: t,
            duration: Math.min(beatDur * 2.4, endTime - t),
            midi: note,
            velocity: 0.42 + brassRng() * 0.32,
            chordIndex: stepIdx,
            isAccent: true, // harp pluck
          });
        }
      }
    }

    // 6. Atrio Aero (Y2K) — Crystalline FM electric piano / watery 2000s bells
    if (isWorldAudible('atrio_aero')) {
      const aeroRng = createPrng(hashSeed(seed, globalChordIdx, 606));
      const stepDur = harmony.pattern === 'long_chords' ? beatDur * 4 : beatDur;
      const stepsInChord = Math.floor(chordDur / stepDur);

      for (let s = 0; s < stepsInChord; s++) {
        const t = chordStart + s * stepDur;
        if (t < startTime || t >= endTime - 0.1) continue;

        if (s === 0 && harmony.pattern === 'long_chords') {
          events.push({
            worldId: 'atrio_aero',
            time: t,
            duration: Math.min(chordDur * 0.85, endTime - t),
            midi: evolvedNotes[0] + 12,
            extraNotes: evolvedNotes.slice(1, 4).map((n) => n + 12),
            velocity: 0.56,
            chordIndex: stepIdx,
            isAccent: true,
          });
          continue;
        }

        const prob = s === 0 ? 0.85 : 0.18 + harmony.density * 0.58;
        if (aeroRng() <= prob) {
          const note = selectPatternNote(melodicPool, globalChordIdx * 5 + s, harmony.pattern, aeroRng);
          const dyad = s === 0 || aeroRng() < 0.3 ? [evolvedNotes[(s + 1) % evolvedNotes.length] + 12] : undefined;
          events.push({
            worldId: 'atrio_aero',
            time: t,
            duration: Math.min(beatDur * 3.0, endTime - t),
            midi: note,
            extraNotes: dyad,
            velocity: 0.44 + aeroRng() * 0.28,
            chordIndex: stepIdx,
            isAccent: s === 0,
          });
        }
      }
    }

    // 7. Margen de Tinta — Minimalist felt piano + graphite-on-paper texture
    if (isWorldAudible('margen_tinta')) {
      const inkRng = createPrng(hashSeed(seed, globalChordIdx, 707));
      // Subtle paper/graphite breath bed per chord
      if (chordStart >= startTime - 0.01) {
        events.push({
          worldId: 'margen_tinta',
          time: Math.max(startTime, chordStart),
          duration: Math.min(windowDuration, endTime - Math.max(startTime, chordStart)),
          midi: evolvedNotes[0],
          velocity: 0.22,
          chordIndex: stepIdx,
          isAccent: false, // marks graphite paper texture
        });
      }

      // Sparse, expressive piano phrases
      const pianoGrid = beatDur * (harmony.pattern === 'minimal_sparse' ? 2 : 1);
      const count = Math.floor(chordDur / pianoGrid);
      for (let s = 0; s < count; s++) {
        const t = chordStart + s * pianoGrid;
        if (t < startTime || t >= endTime - 0.1) continue;
        const prob = s === 0 ? 0.82 : 0.14 + harmony.density * 0.48;
        if (inkRng() <= prob) {
          const note = selectPatternNote(melodicPool, globalChordIdx * 4 + s, harmony.pattern, inkRng);
          const extra = s === 0 && evolvedNotes.length > 2 ? [evolvedNotes[0] - 12] : undefined;
          events.push({
            worldId: 'margen_tinta',
            time: t,
            duration: Math.min(beatDur * 3.6, endTime - t),
            midi: note,
            extraNotes: extra,
            velocity: 0.48 + inkRng() * 0.26,
            chordIndex: stepIdx,
            isAccent: true, // marks piano key strike
          });
        }
      }
    }

    // 8. Santuario del Legado — Warm strings & ethereal synth choir swells
    if (isWorldAudible('santuario_legado') && chordStart >= startTime - 0.01) {
      const choirNotes = evolvedNotes.map((n, idx) => (idx === evolvedNotes.length - 1 ? n + 12 : n));
      events.push({
        worldId: 'santuario_legado',
        time: Math.max(startTime, chordStart),
        duration: Math.min(windowDuration * 0.98, endTime - Math.max(startTime, chordStart)),
        midi: choirNotes[0],
        extraNotes: choirNotes.slice(1, 4),
        velocity: 0.74,
        chordIndex: stepIdx,
        isAccent: true,
      });
    }
  }

  events.sort((a, b) => a.time - b.time);

  return {
    chords,
    events,
    totalBars,
  };
}
