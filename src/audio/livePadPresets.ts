import { cloneStudioState, createBaseChannels, WORLD_ORDER } from './presets';
import type { LivePadPresetId, StudioState, WorldId } from './types';

export interface LivePadPresetMeta {
  id: LivePadPresetId;
  name: string;
  tag: string;
  description: string;
  accent: string;
}

export const LIVE_PAD_PRESETS: readonly LivePadPresetMeta[] = [
  {
    id: 'sustractivo',
    name: 'Pad Sustractivo',
    tag: 'Analógico',
    description: 'Calidez clásica tipo Juno/Prophet con filtro paso bajo sedoso',
    accent: '#E5A94C',
  },
  {
    id: 'organo',
    name: 'Órgano Catedral',
    tag: 'Órgano',
    description: 'Armónicos de tubos y Leslie suave con pedal grave firme',
    accent: '#D98B5F',
  },
  {
    id: 'cuerdas',
    name: 'Cuerdas Sinfónicas',
    tag: 'Strings',
    description: 'Ensamble de cuerdas con ataque lento y cuerpo envolvente',
    accent: '#C47E96',
  },
  {
    id: 'shimmer',
    name: 'Shimmer Etéreo',
    tag: '+1 Octava',
    description: 'Destello cristalino en octava alta sobre cama de pad cálido',
    accent: '#55CBE8',
  },
  {
    id: 'drone',
    name: 'Drone Profundo',
    tag: 'Sub / Pedal',
    description: 'Sub-bajos oceánicos y quintas espaciales sostenidas',
    accent: '#5B8DEF',
  },
  {
    id: 'coro',
    name: 'Coro Celestial',
    tag: 'Choir',
    description: 'Voces etéreas con formantes suaves y cola de catedral',
    accent: '#A776F2',
  },
  {
    id: 'piano_pad',
    name: 'Piano + Pad',
    tag: 'Worship',
    description: 'Piano limpio minimalista arropado por pad analógico suave',
    accent: '#D8DCE6',
  },
  {
    id: 'rhodes_pad',
    name: 'Rhodes / Bell',
    tag: 'FM Keys',
    description: 'Teclado eléctrico cristalino con delay ping-pong y halo',
    accent: '#4DC4AE',
  },
];

/**
 * Applies a specialized Live Worship Pad sound profile directly onto the existing
 * StudioState while preserving the musician's current BPM, key, master EQ/filters,
 * master volume, and smooth stop timing.
 */
export function applyLivePadPreset(
  currentState: StudioState,
  presetId: LivePadPresetId,
): StudioState {
  const next = cloneStudioState(currentState);
  const freshBase = createBaseChannels();

  // Start from clean base channel synthesis parameters, keeping all worlds unmuted/unsoloed
  for (const id of WORLD_ORDER) {
    next.channels[id] = {
      ...freshBase[id],
      adsr: { ...freshBase[id].adsr },
      filter: { ...freshBase[id].filter },
      pitch: { ...freshBase[id].pitch },
      sends: { ...freshBase[id].sends },
      lfo: { ...freshBase[id].lfo },
      mute: false,
      solo: false,
      enabled: false,
      volume: 0.0,
    };
  }

  // Ensure all sonic roles are enabled when selecting a live sound bank
  next.roleEnabled = {
    pad: true,
    arpegio: true,
    drone: true,
    melodico: true,
    textura: true,
  };

  const setLayer = (
    id: WorldId,
    volume: number,
    patch?: {
      cutoff?: number;
      resonance?: number;
      octave?: -2 | -1 | 0 | 1 | 2;
      detune?: number;
      attack?: number;
      release?: number;
      reverb?: number;
      delay?: number;
      lfoRate?: number;
      lfoDepth?: number;
      lfoTarget?: 'filter' | 'volume';
    },
  ) => {
    const ch = next.channels[id];
    ch.enabled = true;
    ch.volume = volume;
    if (!patch) return;
    if (patch.cutoff !== undefined) ch.filter.cutoff = patch.cutoff;
    if (patch.resonance !== undefined) ch.filter.resonance = patch.resonance;
    if (patch.octave !== undefined) ch.pitch.octave = patch.octave;
    if (patch.detune !== undefined) ch.pitch.detune = patch.detune;
    if (patch.attack !== undefined) ch.adsr.attack = patch.attack;
    if (patch.release !== undefined) ch.adsr.release = patch.release;
    if (patch.reverb !== undefined) ch.sends.reverb = patch.reverb;
    if (patch.delay !== undefined) ch.sends.delay = patch.delay;
    if (patch.lfoRate !== undefined) ch.lfo.rate = patch.lfoRate;
    if (patch.lfoDepth !== undefined) ch.lfo.depth = patch.lfoDepth;
    if (patch.lfoTarget !== undefined) ch.lfo.target = patch.lfoTarget;
  };

  switch (presetId) {
    case 'sustractivo':
      setLayer('puerto_nubes', 0.84, {
        cutoff: 1350,
        resonance: 2.4,
        detune: 20,
        attack: 1.8,
        release: 4.5,
        reverb: 0.68,
        delay: 0.18,
        lfoRate: 0.16,
        lfoDepth: 0.36,
      });
      setLayer('abismo_gigantes', 0.56, {
        cutoff: 360,
        attack: 1.9,
        release: 4.4,
        reverb: 0.35,
      });
      next.reverb = { decayTime: 5.8, tone: 4200, mix: 0.54 };
      next.delay = { ...next.delay, mix: 0.24 };
      break;

    case 'organo':
      // Drawbar organ character: fast attack, rich mid harmonics, gentle Leslie volume swirl
      setLayer('puerto_nubes', 0.76, {
        cutoff: 3200,
        resonance: 1.2,
        octave: 0,
        detune: 6,
        attack: 0.12,
        release: 1.8,
        reverb: 0.62,
        delay: 0.12,
        lfoRate: 3.4,
        lfoDepth: 0.16,
        lfoTarget: 'volume',
      });
      setLayer('varadero_cosmico', 0.62, {
        cutoff: 4400,
        resonance: 1.1,
        octave: 1,
        detune: 4,
        attack: 0.15,
        release: 2.0,
        reverb: 0.64,
        lfoRate: 3.2,
        lfoDepth: 0.14,
        lfoTarget: 'volume',
      });
      setLayer('abismo_gigantes', 0.68, {
        cutoff: 520,
        attack: 0.18,
        release: 2.2,
        reverb: 0.42,
      });
      next.reverb = { decayTime: 4.8, tone: 5400, mix: 0.52 };
      next.delay = { ...next.delay, mix: 0.14 };
      break;

    case 'cuerdas':
      setLayer('santuario_legado', 0.86, {
        cutoff: 3800,
        resonance: 1.2,
        detune: 18,
        attack: 2.6,
        release: 5.4,
        reverb: 0.78,
        delay: 0.16,
        lfoRate: 0.24,
        lfoDepth: 0.22,
      });
      setLayer('puerto_nubes', 0.48, {
        cutoff: 1650,
        octave: -1,
        attack: 2.8,
        release: 5.0,
        reverb: 0.66,
      });
      setLayer('abismo_gigantes', 0.44, {
        cutoff: 320,
        attack: 2.4,
        release: 4.8,
      });
      next.reverb = { decayTime: 6.8, tone: 4600, mix: 0.62 };
      next.delay = { ...next.delay, mix: 0.2 };
      break;

    case 'shimmer':
      setLayer('puerto_nubes', 0.72, {
        cutoff: 1900,
        detune: 16,
        attack: 2.2,
        release: 5.5,
        reverb: 0.82,
        delay: 0.34,
      });
      setLayer('varadero_cosmico', 0.74, {
        cutoff: 8800,
        resonance: 2.1,
        octave: 1,
        detune: 12,
        attack: 2.4,
        release: 6.4,
        reverb: 0.92,
        delay: 0.45,
      });
      setLayer('atrio_aero', 0.46, {
        cutoff: 7600,
        octave: 1,
        attack: 0.6,
        release: 4.2,
        reverb: 0.88,
        delay: 0.52,
      });
      setLayer('santuario_legado', 0.54, {
        cutoff: 5200,
        octave: 1,
        attack: 2.6,
        release: 6.2,
        reverb: 0.9,
      });
      next.reverb = { decayTime: 9.2, tone: 7600, mix: 0.76 };
      next.delay = { ...next.delay, mix: 0.42, feedback: 0.52 };
      break;

    case 'drone':
      setLayer('abismo_gigantes', 0.88, {
        cutoff: 440,
        resonance: 2.0,
        attack: 2.6,
        release: 6.2,
        reverb: 0.58,
      });
      setLayer('varadero_cosmico', 0.78, {
        cutoff: 1600,
        resonance: 2.4,
        octave: -1,
        detune: 14,
        attack: 3.2,
        release: 7.0,
        reverb: 0.8,
        delay: 0.26,
      });
      setLayer('matriz_blanca', 0.38, {
        cutoff: 1850,
        resonance: 2.8,
        reverb: 0.78,
        delay: 0.32,
      });
      setLayer('puerto_nubes', 0.42, {
        cutoff: 920,
        attack: 3.4,
        release: 6.4,
        reverb: 0.72,
      });
      next.reverb = { decayTime: 8.6, tone: 3400, mix: 0.68 };
      next.delay = { ...next.delay, mix: 0.28 };
      break;

    case 'coro':
      setLayer('santuario_legado', 0.88, {
        cutoff: 2600,
        resonance: 3.2,
        detune: 24,
        attack: 2.8,
        release: 6.0,
        reverb: 0.88,
        delay: 0.22,
        lfoRate: 0.18,
        lfoDepth: 0.26,
      });
      setLayer('puerto_nubes', 0.52, {
        cutoff: 1400,
        detune: 18,
        attack: 2.8,
        release: 5.5,
        reverb: 0.78,
      });
      setLayer('matriz_blanca', 0.24, {
        cutoff: 2800,
        reverb: 0.82,
      });
      next.reverb = { decayTime: 8.4, tone: 4200, mix: 0.74 };
      next.delay = { ...next.delay, mix: 0.22 };
      break;

    case 'piano_pad':
      setLayer('margen_tinta', 0.82, {
        cutoff: 5200,
        attack: 0.014,
        release: 3.2,
        reverb: 0.62,
        delay: 0.34,
      });
      setLayer('puerto_nubes', 0.66, {
        cutoff: 1300,
        detune: 16,
        attack: 2.2,
        release: 4.8,
        reverb: 0.74,
      });
      setLayer('abismo_gigantes', 0.42, {
        cutoff: 320,
        attack: 2.0,
        release: 4.6,
      });
      next.reverb = { decayTime: 6.0, tone: 4500, mix: 0.58 };
      next.delay = { ...next.delay, mix: 0.34, division: '3/8' };
      break;

    case 'rhodes_pad':
      setLayer('atrio_aero', 0.78, {
        cutoff: 4400,
        attack: 0.025,
        release: 3.0,
        reverb: 0.64,
        delay: 0.48,
      });
      setLayer('santuario_legado', 0.6, {
        cutoff: 2200,
        attack: 2.4,
        release: 5.0,
        reverb: 0.76,
      });
      setLayer('abismo_gigantes', 0.44, {
        cutoff: 350,
        attack: 1.8,
        release: 4.2,
      });
      next.reverb = { decayTime: 5.6, tone: 4900, mix: 0.56 };
      next.delay = { ...next.delay, mix: 0.4, division: '3/8', feedback: 0.46 };
      break;
  }

  return next;
}
