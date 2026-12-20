import { PROGRESSION_PRESETS, ROOT_NOTES, SCALE_DEFINITIONS } from './harmony';
import { createPrng } from './prng';
import { createDefaultTensionStructure, DEFAULT_RANDOM_BARS } from './tensionEngine';
import type {
  PresetDefinition,
  ScaleType,
  SequencePattern,
  StudioState,
  WorldChannelState,
  WorldId,
} from './types';

export const WORLD_ORDER: readonly WorldId[] = [
  'puerto_nubes',
  'varadero_cosmico',
  'matriz_blanca',
  'abismo_gigantes',
  'bovedas_laton',
  'atrio_aero',
  'margen_tinta',
  'santuario_legado',
];

export function createBaseChannels(): Record<WorldId, WorldChannelState> {
  return {
    puerto_nubes: {
      id: 'puerto_nubes',
      name: 'Puerto de las Nubes',
      shortName: 'Nubes',
      subtitle: 'Pads analógicos cálidos',
      color: '#E5A94C',
      role: 'pad',
      enabled: true,
      volume: 0.72,
      mute: false,
      solo: false,
      pan: -0.18,
      adsr: { attack: 2.2, decay: 1.8, sustain: 0.78, release: 4.5 },
      filter: { cutoff: 1450, resonance: 1.4, type: 'lowpass' },
      pitch: { octave: 0, detune: 14 },
      sends: { reverb: 0.68, delay: 0.22 },
      lfo: { rate: 0.14, depth: 0.32, target: 'filter' },
    },
    varadero_cosmico: {
      id: 'varadero_cosmico',
      name: 'Varadero Cósmico',
      shortName: 'Cósmico',
      subtitle: 'Drones espaciales + armónicos',
      color: '#6C8CEB',
      role: 'drone',
      enabled: true,
      volume: 0.58,
      mute: false,
      solo: false,
      pan: 0.22,
      adsr: { attack: 3.1, decay: 2.4, sustain: 0.82, release: 5.8 },
      filter: { cutoff: 2600, resonance: 1.8, type: 'lowpass' },
      pitch: { octave: 0, detune: 18 },
      sends: { reverb: 0.82, delay: 0.45 },
      lfo: { rate: 0.09, depth: 0.38, target: 'filter' },
    },
    matriz_blanca: {
      id: 'matriz_blanca',
      name: 'Matriz Blanca',
      shortName: 'Matriz',
      subtitle: 'Viento ártico + pulsos radar',
      color: '#7AC4D6',
      role: 'textura',
      enabled: true,
      volume: 0.34,
      mute: false,
      solo: false,
      pan: -0.35,
      adsr: { attack: 1.4, decay: 1.2, sustain: 0.65, release: 3.2 },
      filter: { cutoff: 1850, resonance: 3.4, type: 'bandpass' },
      pitch: { octave: 1, detune: 6 },
      sends: { reverb: 0.74, delay: 0.56 },
      lfo: { rate: 0.22, depth: 0.54, target: 'filter' },
    },
    abismo_gigantes: {
      id: 'abismo_gigantes',
      name: 'Abismo de los Gigantes',
      shortName: 'Abismo',
      subtitle: 'Sub-bajos oceánicos y resonancia',
      color: '#467494',
      role: 'drone',
      enabled: true,
      volume: 0.66,
      mute: false,
      solo: false,
      pan: 0.0,
      adsr: { attack: 1.8, decay: 2.0, sustain: 0.86, release: 4.0 },
      filter: { cutoff: 340, resonance: 2.2, type: 'lowpass' },
      pitch: { octave: -1, detune: 8 },
      sends: { reverb: 0.38, delay: 0.12 },
      lfo: { rate: 0.11, depth: 0.28, target: 'filter' },
    },
    bovedas_laton: {
      id: 'bovedas_laton',
      name: 'Bóvedas de Latón',
      shortName: 'Latón',
      subtitle: 'Arpa orgánica + relojería sutil',
      color: '#C8925A',
      role: 'arpegio',
      enabled: true,
      volume: 0.52,
      mute: false,
      solo: false,
      pan: 0.32,
      adsr: { attack: 0.014, decay: 1.45, sustain: 0.18, release: 2.4 },
      filter: { cutoff: 3400, resonance: 1.3, type: 'lowpass' },
      pitch: { octave: 0, detune: 5 },
      sends: { reverb: 0.52, delay: 0.62 },
      lfo: { rate: 0.28, depth: 0.15, target: 'volume' },
    },
    atrio_aero: {
      id: 'atrio_aero',
      name: 'Atrio Aero (Y2K)',
      shortName: 'Aero Y2K',
      subtitle: 'Teclado FM Rhodes y campanas',
      color: '#52B8A6',
      role: 'melodico',
      enabled: true,
      volume: 0.56,
      mute: false,
      solo: false,
      pan: -0.26,
      adsr: { attack: 0.018, decay: 1.9, sustain: 0.35, release: 3.1 },
      filter: { cutoff: 5800, resonance: 1.0, type: 'lowpass' },
      pitch: { octave: 0, detune: 9 },
      sends: { reverb: 0.64, delay: 0.58 },
      lfo: { rate: 0.45, depth: 0.18, target: 'volume' },
    },
    margen_tinta: {
      id: 'margen_tinta',
      name: 'Margen de Tinta',
      shortName: 'Tinta',
      subtitle: 'Piano minimalista + grafito',
      color: '#B5B9C4',
      role: 'melodico',
      enabled: true,
      volume: 0.62,
      mute: false,
      solo: false,
      pan: 0.14,
      adsr: { attack: 0.012, decay: 1.85, sustain: 0.22, release: 3.4 },
      filter: { cutoff: 4200, resonance: 0.9, type: 'lowpass' },
      pitch: { octave: 0, detune: 3 },
      sends: { reverb: 0.58, delay: 0.34 },
      lfo: { rate: 0.18, depth: 0.1, target: 'filter' },
    },
    santuario_legado: {
      id: 'santuario_legado',
      name: 'Santuario del Legado',
      shortName: 'Santuario',
      subtitle: 'Cuerdas cálidas y coro etéreo',
      color: '#C77D8B',
      role: 'pad',
      enabled: true,
      volume: 0.64,
      mute: false,
      solo: false,
      pan: 0.06,
      adsr: { attack: 2.8, decay: 2.2, sustain: 0.85, release: 5.5 },
      filter: { cutoff: 2300, resonance: 1.5, type: 'lowpass' },
      pitch: { octave: 0, detune: 20 },
      sends: { reverb: 0.84, delay: 0.28 },
      lfo: { rate: 0.16, depth: 0.26, target: 'volume' },
    },
  };
}

export function cloneStudioState(state: StudioState): StudioState {
  return JSON.parse(JSON.stringify(state)) as StudioState;
}

export function createInitialStudioState(): StudioState {
  const prog = PROGRESSION_PRESETS[0];
  return {
    channels: createBaseChannels(),
    harmony: {
      rootNote: 'A',
      scale: 'natural_minor',
      bpm: 64,
      stepCount: 4,
      steps: prog.steps8.map((s) => ({ ...s })),
      barsPerChord: 2,
      randomBars: { ...DEFAULT_RANDOM_BARS },
      tension: createDefaultTensionStructure(),
      pattern: 'ping_pong',
      density: 0.58,
      mutation: 0.35,
      seed: 2048,
    },
    reverb: {
      decayTime: 5.4,
      tone: 4600,
      mix: 0.52,
    },
    delay: {
      sync: true,
      division: '3/8',
      timeMs: 520,
      feedback: 0.44,
      lpfCutoff: 2900,
      mix: 0.36,
      stereoWidth: 0.85,
    },
    master: {
      volume: 0.82,
      warmth: -0.08,
      lowPassHz: 18000,
      highPassHz: 24,
      eq: {
        lowDb: 0,
        midDb: 0,
        highDb: 0,
      },
      chordBlend: {
        enabled: false,
        decaySec: 3.5,
        transitionTimeSec: 2.0,
        blendPercent: 65,
      },
      limiterThreshold: -6,
      fadeInSec: 4,
      fadeOutSec: 6,
      smoothStopSec: 4.5,
    },
    roleEnabled: {
      pad: true,
      arpegio: true,
      drone: true,
      melodico: true,
      textura: true,
    },
  };
}

function makeSoloWorldPreset(
  worldId: WorldId,
  overrides?: Partial<Pick<StudioState, 'harmony' | 'reverb' | 'delay'>>,
): PresetDefinition {
  const state = createInitialStudioState();
  for (const id of WORLD_ORDER) {
    state.channels[id].volume = id === worldId ? 0.84 : 0.0;
    state.channels[id].mute = id !== worldId;
    state.channels[id].solo = false;
  }
  if (overrides?.harmony) {
    state.harmony = { ...state.harmony, ...overrides.harmony };
  }
  if (overrides?.reverb) {
    state.reverb = { ...state.reverb, ...overrides.reverb };
  }
  if (overrides?.delay) {
    state.delay = { ...state.delay, ...overrides.delay };
  }
  const ch = state.channels[worldId];
  return {
    id: `world_${worldId}`,
    name: ch.name,
    category: 'mundo',
    description: ch.subtitle,
    state,
  };
}

export function getFactoryPresets(): PresetDefinition[] {
  const laMesa = createInitialStudioState();

  const enfoqueProfundo = createInitialStudioState();
  enfoqueProfundo.harmony = {
    ...enfoqueProfundo.harmony,
    rootNote: 'D',
    scale: 'dorian',
    bpm: 56,
    barsPerChord: 4,
    pattern: 'minimal_sparse',
    density: 0.42,
    mutation: 0.48,
    steps: PROGRESSION_PRESETS[4].steps8.map((s) => ({ ...s })),
  };
  enfoqueProfundo.channels.puerto_nubes.volume = 0.72;
  enfoqueProfundo.channels.varadero_cosmico.volume = 0.42;
  enfoqueProfundo.channels.matriz_blanca.volume = 0.24;
  enfoqueProfundo.channels.abismo_gigantes.volume = 0.68;
  enfoqueProfundo.channels.bovedas_laton.volume = 0.22;
  enfoqueProfundo.channels.atrio_aero.volume = 0.0;
  enfoqueProfundo.channels.atrio_aero.mute = true;
  enfoqueProfundo.channels.margen_tinta.volume = 0.74;
  enfoqueProfundo.channels.santuario_legado.volume = 0.46;
  enfoqueProfundo.reverb = { decayTime: 6.2, tone: 3400, mix: 0.56 };
  enfoqueProfundo.master.warmth = -0.25;

  const nostalgiaY2k = createInitialStudioState();
  nostalgiaY2k.harmony = {
    ...nostalgiaY2k.harmony,
    rootNote: 'F',
    scale: 'major',
    bpm: 76,
    barsPerChord: 2,
    pattern: 'ascending',
    density: 0.66,
    mutation: 0.3,
    steps: PROGRESSION_PRESETS[2].steps8.map((s) => ({ ...s })),
  };
  nostalgiaY2k.channels.puerto_nubes.volume = 0.66;
  nostalgiaY2k.channels.varadero_cosmico.volume = 0.48;
  nostalgiaY2k.channels.matriz_blanca.volume = 0.26;
  nostalgiaY2k.channels.abismo_gigantes.volume = 0.54;
  nostalgiaY2k.channels.bovedas_laton.volume = 0.44;
  nostalgiaY2k.channels.atrio_aero.volume = 0.86;
  nostalgiaY2k.channels.atrio_aero.filter.cutoff = 7200;
  nostalgiaY2k.channels.margen_tinta.volume = 0.32;
  nostalgiaY2k.channels.santuario_legado.volume = 0.52;
  nostalgiaY2k.delay = {
    sync: true,
    division: '3/8',
    timeMs: 420,
    feedback: 0.52,
    lpfCutoff: 4200,
    mix: 0.48,
    stereoWidth: 0.92,
  };
  nostalgiaY2k.master.warmth = 0.14;

  const collections: PresetDefinition[] = [
    {
      id: 'la_mesa',
      name: 'La Mesa (Armonía Completa)',
      category: 'coleccion',
      description: 'Los 8 mundos equilibrados en un paisaje ambiental envolvente',
      state: laMesa,
    },
    {
      id: 'enfoque_profundo',
      name: 'Enfoque Profundo',
      category: 'coleccion',
      description: 'Piano minimalista, pads cálidos y sub-bajos dóricos para concentración',
      state: enfoqueProfundo,
    },
    {
      id: 'nostalgia_y2k',
      name: 'Nostalgia Y2K',
      category: 'coleccion',
      description: 'Atrio Aero cristalino con ecos ping-pong y acordes Imaj7–IVmaj7',
      state: nostalgiaY2k,
    },
  ];

  const worldPresets: PresetDefinition[] = [
    makeSoloWorldPreset('puerto_nubes', {
      harmony: { ...laMesa.harmony, rootNote: 'C', scale: 'lydian', bpm: 58 },
    }),
    makeSoloWorldPreset('varadero_cosmico', {
      harmony: {
        ...laMesa.harmony,
        rootNote: 'D',
        scale: 'natural_minor',
        bpm: 52,
        steps: PROGRESSION_PRESETS[1].steps8.map((s) => ({ ...s })),
      },
      reverb: { decayTime: 8.2, tone: 4200, mix: 0.72 },
    }),
    makeSoloWorldPreset('matriz_blanca', {
      harmony: { ...laMesa.harmony, rootNote: 'E', scale: 'phrygian', bpm: 60 },
      reverb: { decayTime: 7.4, tone: 6200, mix: 0.68 },
    }),
    makeSoloWorldPreset('abismo_gigantes', {
      harmony: { ...laMesa.harmony, rootNote: 'G', scale: 'dorian', bpm: 48, barsPerChord: 4 },
      reverb: { decayTime: 6.5, tone: 2200, mix: 0.55 },
    }),
    makeSoloWorldPreset('bovedas_laton', {
      harmony: { ...laMesa.harmony, rootNote: 'A', scale: 'dorian', bpm: 74, pattern: 'ping_pong' },
    }),
    makeSoloWorldPreset('atrio_aero', {
      harmony: {
        ...laMesa.harmony,
        rootNote: 'F',
        scale: 'major',
        bpm: 78,
        steps: PROGRESSION_PRESETS[2].steps8.map((s) => ({ ...s })),
      },
    }),
    makeSoloWorldPreset('margen_tinta', {
      harmony: { ...laMesa.harmony, rootNote: 'C', scale: 'natural_minor', bpm: 62, pattern: 'minimal_sparse' },
    }),
    makeSoloWorldPreset('santuario_legado', {
      harmony: {
        ...laMesa.harmony,
        rootNote: 'D',
        scale: 'lydian',
        bpm: 54,
        barsPerChord: 4,
        steps: PROGRESSION_PRESETS[3].steps8.map((s) => ({ ...s })),
      },
      reverb: { decayTime: 8.0, tone: 3900, mix: 0.74 },
    }),
  ];

  return [...collections, ...worldPresets];
}

/**
 * Generates a musical, balanced random ambient landscape ("Paisaje Aleatorio")
 * ensuring cohesive harmony, complementary active worlds, and non-clipping levels.
 */
export function createRandomLandscapeState(seed = Date.now()): StudioState {
  const rng = createPrng(seed);
  const state = createInitialStudioState();

  const scales = Object.keys(SCALE_DEFINITIONS) as ScaleType[];
  const patterns: SequencePattern[] = [
    'ascending',
    'descending',
    'ping_pong',
    'generative_random',
    'long_chords',
    'minimal_sparse',
  ];

  const chosenProg = PROGRESSION_PRESETS[Math.floor(rng() * PROGRESSION_PRESETS.length)];
  const chosenScale = rng() < 0.65 ? chosenProg.recommendedScale : scales[Math.floor(rng() * scales.length)];
  const chosenRoot = ROOT_NOTES[Math.floor(rng() * ROOT_NOTES.length)];
  const stepCount = rng() < 0.45 ? 8 : 4;

  state.harmony = {
    rootNote: chosenRoot,
    scale: chosenScale,
    bpm: Math.round(48 + rng() * 44),
    stepCount,
    steps: chosenProg.steps8.map((s) => ({ ...s })),
    barsPerChord: rng() < 0.5 ? 2 : rng() < 0.8 ? 4 : 1,
    pattern: patterns[Math.floor(rng() * patterns.length)],
    density: Number((0.35 + rng() * 0.48).toFixed(2)),
    mutation: Number((0.2 + rng() * 0.65).toFixed(2)),
    seed: Math.floor(rng() * 999999) + 1,
  };

  // Pick 3 to 6 complementary worlds to feature
  const activeCount = 3 + Math.floor(rng() * 4);
  const shuffled = [...WORLD_ORDER].sort(() => rng() - 0.5);
  const activeSet = new Set(shuffled.slice(0, activeCount));

  for (const id of WORLD_ORDER) {
    const ch = state.channels[id];
    const isActive = activeSet.has(id);
    ch.mute = !isActive;
    ch.solo = false;
    ch.volume = isActive ? Number((0.38 + rng() * 0.44).toFixed(2)) : 0.25;
    ch.pan = Number(((rng() - 0.5) * 0.8).toFixed(2));
    ch.filter.cutoff = Math.round(
      Math.max(220, Math.min(11000, ch.filter.cutoff * (0.65 + rng() * 0.85))),
    );
    ch.pitch.detune = Math.round(Math.min(36, Math.max(2, ch.pitch.detune + (rng() - 0.5) * 14)));
    ch.sends.reverb = Number(Math.min(0.95, Math.max(0.2, ch.sends.reverb + (rng() - 0.5) * 0.25)).toFixed(2));
    ch.sends.delay = Number(Math.min(0.85, Math.max(0.08, ch.sends.delay + (rng() - 0.5) * 0.3)).toFixed(2));
  }

  state.reverb = {
    decayTime: Number((3.4 + rng() * 5.6).toFixed(1)),
    tone: Math.round(2400 + rng() * 4800),
    mix: Number((0.38 + rng() * 0.36).toFixed(2)),
  };

  state.delay = {
    ...state.delay,
    sync: true,
    division: rng() < 0.5 ? '3/8' : rng() < 0.8 ? '1/4' : '1/2',
    feedback: Number((0.28 + rng() * 0.36).toFixed(2)),
    lpfCutoff: Math.round(1600 + rng() * 3800),
    mix: Number((0.22 + rng() * 0.34).toFixed(2)),
  };

  return state;
}
