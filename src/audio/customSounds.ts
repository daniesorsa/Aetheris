import type { CustomSoundPatch, SonicRole, WorldId } from './types';

export const SONIC_ROLES: readonly {
  id: SonicRole;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  { id: 'pad', label: 'Pads', shortLabel: 'Pads', description: 'Colchones cálidos y coros' },
  { id: 'arpegio', label: 'Arpegios', shortLabel: 'Arpegios', description: 'Cuerdas pulsadas y secuencias' },
  { id: 'drone', label: 'Drones / Sub', shortLabel: 'Drones', description: 'Sub-bajos y bases espaciales' },
  { id: 'melodico', label: 'Teclados / Melódico', shortLabel: 'Teclados', description: 'Rhodes FM y piano minimalista' },
  { id: 'textura', label: 'Texturas / Ambiente', shortLabel: 'Texturas', description: 'Viento, radar y atmósfera' },
];

export const DEFAULT_WORLD_ROLES: Record<WorldId, SonicRole> = {
  puerto_nubes: 'pad',
  santuario_legado: 'pad',
  bovedas_laton: 'arpegio',
  varadero_cosmico: 'drone',
  abismo_gigantes: 'drone',
  atrio_aero: 'melodico',
  margen_tinta: 'melodico',
  matriz_blanca: 'textura',
};

export function createDefaultRoleEnabled(): Record<SonicRole, boolean> {
  return {
    pad: true,
    arpegio: true,
    drone: true,
    melodico: true,
    textura: true,
  };
}

export function getWorldRole(id: WorldId): SonicRole {
  return DEFAULT_WORLD_ROLES[id];
}

const CUSTOM_SOUNDS_STORAGE_KEY = 'aetheris_custom_sounds_v1';

const CUSTOM_COLOR_PALETTE = [
  '#E0A458',
  '#5FB4C9',
  '#8C82E8',
  '#5AC29C',
  '#DE7A8B',
  '#A5B865',
] as const;

export function createNewCustomSoundDraft(index = 0): CustomSoundPatch {
  return {
    id: `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    name: `Mi Sonido ${index + 1}`,
    color: CUSTOM_COLOR_PALETTE[index % CUSTOM_COLOR_PALETTE.length],
    role: 'pad',
    enabled: true,
    volume: 0.68,
    mute: false,
    solo: false,
    pan: 0,
    osc1: {
      waveform: 'sawtooth',
      octave: 0,
      detune: -8,
    },
    osc2: {
      waveform: 'triangle',
      octave: 0,
      detune: 10,
    },
    oscMix: 0.45,
    subOsc: {
      enabled: true,
      level: 0.35,
    },
    noise: {
      type: 'pink',
      level: 0.08,
    },
    adsr: {
      attack: 1.2,
      decay: 1.4,
      sustain: 0.78,
      release: 3.4,
    },
    filter: {
      type: 'lowpass',
      cutoff: 2200,
      resonance: 1.6,
    },
    sends: {
      reverb: 0.65,
      delay: 0.25,
    },
    lfo: {
      rate: 0.2,
      depth: 0.25,
      target: 'filter',
    },
  };
}

export function loadCustomSounds(): CustomSoundPatch[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_SOUNDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomSoundPatch =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && item.osc1 && item.osc2),
    );
  } catch {
    return [];
  }
}

export function saveCustomSounds(sounds: CustomSoundPatch[]): void {
  try {
    window.localStorage.setItem(CUSTOM_SOUNDS_STORAGE_KEY, JSON.stringify(sounds));
  } catch {
    // Ignore storage quota errors
  }
}
