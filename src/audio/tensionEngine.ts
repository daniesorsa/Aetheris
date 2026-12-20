import { createPrng, hashSeed } from './prng';
import type {
  EndingStyle,
  RandomBarsConfig,
  SonicRole,
  TensionArchetype,
  TensionSectionItem,
  TensionStructureState,
} from './types';

export interface TensionArchetypeMeta {
  id: TensionArchetype;
  label: string;
  shortLabel: string;
  color: string;
  energy: number;
  description: string;
  defaultBars: number;
  filterFactor: number;
  densityFactor: number;
  reverbBoost: number;
  octaveSpread: number;
  roleWeights: Record<SonicRole, number>;
}

export const TENSION_ARCHETYPES: Record<TensionArchetype, TensionArchetypeMeta> = {
  intro_suave: {
    id: 'intro_suave',
    label: 'Introducción Suave',
    shortLabel: 'Intro Suave',
    color: '#38BDF8',
    energy: 0.24,
    description: 'Pocas capas base, filtro cerrado cálido, attack largo y baja densidad',
    defaultBars: 8,
    filterFactor: 0.28,
    densityFactor: 0.42,
    reverbBoost: 0.08,
    octaveSpread: 0,
    roleWeights: { pad: 0.82, drone: 0.65, arpegio: 0.12, melodico: 0.28, textura: 0.55 },
  },
  intro_fuerte: {
    id: 'intro_fuerte',
    label: 'Introducción Fuerte',
    shortLabel: 'Intro Fuerte',
    color: '#F59E0B',
    energy: 0.62,
    description: 'Entrada presente con sub-bajo, pads amplios y brillo medio-alto desde el inicio',
    defaultBars: 8,
    filterFactor: 0.68,
    densityFactor: 0.82,
    reverbBoost: 0.1,
    octaveSpread: 0,
    roleWeights: { pad: 0.96, drone: 0.94, arpegio: 0.68, melodico: 0.72, textura: 0.68 },
  },
  interludio: {
    id: 'interludio',
    label: 'Interludio',
    shortLabel: 'Interludio',
    color: '#A78BFA',
    energy: 0.42,
    description: 'Transición atmosférica dominada por texturas, drones y notas espaciadas',
    defaultBars: 8,
    filterFactor: 0.44,
    densityFactor: 0.48,
    reverbBoost: 0.22,
    octaveSpread: 0,
    roleWeights: { pad: 0.62, drone: 0.95, arpegio: 0.2, melodico: 0.52, textura: 0.96 },
  },
  climax: {
    id: 'climax',
    label: 'Máximo (Clímax)',
    shortLabel: 'Clímax',
    color: '#FF5A1F',
    energy: 0.96,
    description: 'Todas las capas al máximo balance, filtro abierto, mayor densidad y reverb expansiva',
    defaultBars: 12,
    filterFactor: 1.0,
    densityFactor: 1.32,
    reverbBoost: 0.34,
    octaveSpread: 1,
    roleWeights: { pad: 1.0, drone: 1.0, arpegio: 1.0, melodico: 1.0, textura: 0.92 },
  },
  bajada_suave: {
    id: 'bajada_suave',
    label: 'Bajada Suave',
    shortLabel: 'Bajada',
    color: '#34D399',
    energy: 0.34,
    description: 'Retiro progresivo de arpegios y agudos cerrando el filtro hacia un ambiente íntimo',
    defaultBars: 8,
    filterFactor: 0.35,
    densityFactor: 0.44,
    reverbBoost: 0.18,
    octaveSpread: 0,
    roleWeights: { pad: 0.74, drone: 0.68, arpegio: 0.1, melodico: 0.6, textura: 0.62 },
  },
  cierre: {
    id: 'cierre',
    label: 'Cierre',
    shortLabel: 'Cierre',
    color: '#E5E7EB',
    energy: 0.14,
    description: 'Desenlace musical según el estilo de final seleccionado',
    defaultBars: 8,
    filterFactor: 0.22,
    densityFactor: 0.28,
    reverbBoost: 0.32,
    octaveSpread: 0,
    roleWeights: { pad: 0.58, drone: 0.46, arpegio: 0.0, melodico: 0.55, textura: 0.52 },
  },
};

export const TENSION_ARCHETYPE_ORDER: readonly TensionArchetype[] = [
  'intro_suave',
  'intro_fuerte',
  'interludio',
  'climax',
  'bajada_suave',
  'cierre',
];

export const ENDING_STYLES: readonly {
  id: EndingStyle;
  label: string;
  description: string;
}[] = [
  {
    id: 'desvanecimiento_etereo',
    label: 'Desvanecimiento etéreo',
    description: 'Fade largo y progresivo envuelto en reverb expansiva',
  },
  {
    id: 'resolucion_tonica',
    label: 'Resolución en tónica larga',
    description: 'Sostiene el acorde I limpio con decaimiento lento y luminoso',
  },
  {
    id: 'final_intimo',
    label: 'Final íntimo',
    description: 'Deja solo el piano minimalista y textura suave en los últimos compases',
  },
  {
    id: 'corte_con_cola',
    label: 'Corte con cola',
    description: 'Detiene las notas en el último tiempo fuerte dejando resonar el espacio',
  },
];

export const DEFAULT_RANDOM_BARS: RandomBarsConfig = {
  enabled: false,
  minBars: 1,
  maxBars: 4,
  rollSeed: 101,
};

export function createDefaultTensionStructure(): TensionStructureState {
  return {
    enabled: false,
    linkRandomBars: false,
    endingStyle: 'desvanecimiento_etereo',
    structureSeed: 404,
    sections: [
      { id: 'sec_1', archetype: 'intro_suave', bars: 8 },
      { id: 'sec_2', archetype: 'interludio', bars: 6 },
      { id: 'sec_3', archetype: 'climax', bars: 12 },
      { id: 'sec_4', archetype: 'bajada_suave', bars: 8 },
      { id: 'sec_5', archetype: 'cierre', bars: 8 },
    ],
  };
}

/**
 * Deterministically generates a unique musical arc (intro -> development -> climax -> comedown -> ending).
 */
export function generateUniqueTensionStructure(
  seed: number,
  endingStyle?: EndingStyle,
  linkRandomBars = false,
): TensionStructureState {
  const rng = createPrng(hashSeed(seed, 909, 17));
  const endings: EndingStyle[] = [
    'desvanecimiento_etereo',
    'resolucion_tonica',
    'final_intimo',
    'corte_con_cola',
  ];
  const chosenEnding = endingStyle ?? endings[Math.floor(rng() * endings.length)];

  const templates: TensionArchetype[][] = [
    ['intro_suave', 'interludio', 'climax', 'bajada_suave', 'cierre'],
    ['intro_fuerte', 'interludio', 'climax', 'bajada_suave', 'cierre'],
    ['intro_suave', 'climax', 'interludio', 'climax', 'bajada_suave', 'cierre'],
    ['intro_suave', 'interludio', 'bajada_suave', 'climax', 'cierre'],
  ];
  const chosenTemplate = templates[Math.floor(rng() * templates.length)];

  const sections: TensionSectionItem[] = chosenTemplate.map((archetype, idx) => {
    const meta = TENSION_ARCHETYPES[archetype];
    const barChoices = [4, 6, 8, 10, 12];
    const bars =
      archetype === 'climax'
        ? barChoices[2 + Math.floor(rng() * 3)]
        : barChoices[Math.floor(rng() * 4)];
    return {
      id: `sec_${seed}_${idx}`,
      archetype,
      bars: bars || meta.defaultBars,
      randomDuration: linkRandomBars,
    };
  });

  return {
    enabled: true,
    linkRandomBars,
    endingStyle: chosenEnding,
    sections,
    structureSeed: seed,
  };
}

/**
 * Deterministically calculates bar durations for each chord step in the progression.
 * When randomBars is enabled, each step receives an irregular bar count in [minBars, maxBars].
 */
export function computeStepBarDurations(
  stepCount: number,
  fixedBarsPerChord: number,
  randomBars: RandomBarsConfig | undefined,
  seed: number,
): number[] {
  const safeCount = Math.max(1, Math.floor(stepCount));
  const safeFixed = Math.max(1, Math.min(8, Math.round(fixedBarsPerChord)));

  if (!randomBars?.enabled) {
    return Array.from({ length: safeCount }, () => safeFixed);
  }

  const minB = Math.max(1, Math.min(8, Math.round(randomBars.minBars)));
  const maxB = Math.max(minB, Math.min(8, Math.round(randomBars.maxBars)));
  const rng = createPrng(hashSeed(seed, randomBars.rollSeed, 777));

  const durations: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    const span = maxB - minB + 1;
    let val = minB + Math.floor(rng() * span);
    // Avoid monotonous identical runs if range allows variation
    if (i > 0 && span > 1 && val === durations[i - 1] && rng() < 0.65) {
      val = minB + ((val - minB + 1 + Math.floor(rng() * (span - 1))) % span);
    }
    durations.push(val);
  }
  return durations;
}

export interface EvaluatedTensionFrame {
  active: boolean;
  sectionIndex: number;
  archetype: TensionArchetype;
  label: string;
  energy: number;
  /** 0..1 progress within this section */
  sectionProgress: number;
  /** Master LPF frequency multiplier (0.18 .. 1.0) */
  filterFactor: number;
  /** Note density multiplier (0.2 .. 1.35) */
  densityFactor: number;
  /** Additional reverb wet mix (0 .. 0.36) */
  reverbBoost: number;
  /** +1 octave harmonic shimmer boost at climax */
  octaveSpread: number;
  /** Per-role smooth dynamic gain weight (0 .. 1) */
  roleWeights: Record<SonicRole, number>;
  /** Ending behavior overrides */
  forceTonicChord: boolean;
  suppressNewNotes: boolean;
  endingGainScale: number;
  endingStyle: EndingStyle;
}

export interface ResolvedTensionSpan {
  index: number;
  id: string;
  archetype: TensionArchetype;
  label: string;
  startBar: number;
  endBar: number;
  bars: number;
  energy: number;
}

/**
 * Resolves section bar boundaries. When `targetTotalBars` is provided (e.g. OfflineAudioContext
 * export of X minutes), proportionally distributes the tension arc across the entire duration!
 */
export function resolveTensionSpans(
  structure: TensionStructureState | undefined,
  seed: number,
  randomBars?: RandomBarsConfig,
  targetTotalBars?: number,
): ResolvedTensionSpan[] {
  if (!structure || structure.sections.length === 0) return [];

  const rawBars = structure.sections.map((sec, idx) => {
    const shouldRandomize = structure.linkRandomBars || sec.randomDuration;
    if (shouldRandomize) {
      const rng = createPrng(hashSeed(seed, structure.structureSeed, idx + 31));
      const minW = Math.max(2, (randomBars?.minBars ?? 2) * 2);
      const maxW = Math.max(minW + 2, (randomBars?.maxBars ?? 4) * 3);
      return minW + Math.floor(rng() * (maxW - minW + 1));
    }
    return Math.max(2, Math.round(sec.bars || TENSION_ARCHETYPES[sec.archetype].defaultBars));
  });

  const rawSum = rawBars.reduce((acc, b) => acc + b, 0);
  const scale = targetTotalBars && targetTotalBars > 0 ? targetTotalBars / Math.max(1, rawSum) : 1;

  const spans: ResolvedTensionSpan[] = [];
  let cursor = 0;

  structure.sections.forEach((sec, idx) => {
    const meta = TENSION_ARCHETYPES[sec.archetype];
    const scaled =
      idx === structure.sections.length - 1 && targetTotalBars
        ? Math.max(1, targetTotalBars - cursor)
        : Math.max(1, Math.round(rawBars[idx] * scale));
    const endBar = cursor + scaled;
    spans.push({
      index: idx,
      id: sec.id,
      archetype: sec.archetype,
      label: meta.label,
      startBar: cursor,
      endBar,
      bars: scaled,
      energy: meta.energy,
    });
    cursor = endBar;
  });

  return spans;
}

function lerp(a: number, b: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return a + (b - a) * clamped;
}

function smoothstep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Evaluates smooth musical tension parameters at a given bar index.
 * Smoothly blends boundaries between consecutive sections so brightness, density,
 * and active sonic layers evolve organically without sudden jumps.
 */
export function evaluateTensionAtBar(
  structure: TensionStructureState | undefined,
  barIndex: number,
  seed: number,
  randomBars?: RandomBarsConfig,
  targetTotalBars?: number,
): EvaluatedTensionFrame {
  const neutralRoles: Record<SonicRole, number> = {
    pad: 1,
    arpegio: 1,
    drone: 1,
    melodico: 1,
    textura: 1,
  };

  if (!structure?.enabled || structure.sections.length === 0) {
    return {
      active: false,
      sectionIndex: 0,
      archetype: 'climax',
      label: 'Continuo',
      energy: 0.7,
      sectionProgress: 0,
      filterFactor: 1,
      densityFactor: 1,
      reverbBoost: 0,
      octaveSpread: 0,
      roleWeights: neutralRoles,
      forceTonicChord: false,
      suppressNewNotes: false,
      endingGainScale: 1,
      endingStyle: structure?.endingStyle ?? 'desvanecimiento_etereo',
    };
  }

  const spans = resolveTensionSpans(structure, seed, randomBars, targetTotalBars);
  const totalSpanBars = spans[spans.length - 1]?.endBar ?? 1;

  // In live studio loop, wrap cyclically; in fixed offline export, clamp to final section
  const effectiveBar = targetTotalBars
    ? Math.max(0, Math.min(totalSpanBars - 0.001, barIndex))
    : ((barIndex % totalSpanBars) + totalSpanBars) % totalSpanBars;

  let activeIdx = spans.length - 1;
  for (let i = 0; i < spans.length; i++) {
    if (effectiveBar >= spans[i].startBar && effectiveBar < spans[i].endBar) {
      activeIdx = i;
      break;
    }
  }

  const span = spans[activeIdx];
  const prevSpan = spans[Math.max(0, activeIdx - 1)];
  const meta = TENSION_ARCHETYPES[span.archetype];
  const prevMeta = TENSION_ARCHETYPES[prevSpan.archetype];

  const barInSection = Math.max(0, effectiveBar - span.startBar);
  const sectionProgress = Math.max(0, Math.min(1, barInSection / Math.max(1, span.bars)));

  // Smooth crossfade over the first 35% of each section from previous section's values
  const blendT = activeIdx === 0 ? 1 : smoothstep(Math.min(1, sectionProgress / 0.35));

  let filterFactor = lerp(prevMeta.filterFactor, meta.filterFactor, blendT);
  let densityFactor = lerp(prevMeta.densityFactor, meta.densityFactor, blendT);
  let reverbBoost = lerp(prevMeta.reverbBoost, meta.reverbBoost, blendT);
  let energy = lerp(prevMeta.energy, meta.energy, blendT);
  const octaveSpread = sectionProgress > 0.25 ? meta.octaveSpread : prevMeta.octaveSpread;

  const roleWeights: Record<SonicRole, number> = {
    pad: lerp(prevMeta.roleWeights.pad, meta.roleWeights.pad, blendT),
    arpegio: lerp(prevMeta.roleWeights.arpegio, meta.roleWeights.arpegio, blendT),
    drone: lerp(prevMeta.roleWeights.drone, meta.roleWeights.drone, blendT),
    melodico: lerp(prevMeta.roleWeights.melodico, meta.roleWeights.melodico, blendT),
    textura: lerp(prevMeta.roleWeights.textura, meta.roleWeights.textura, blendT),
  };

  let forceTonicChord = false;
  let suppressNewNotes = false;
  let endingGainScale = 1;

  // Apply progressive shaping inside Bajada Suave
  if (span.archetype === 'bajada_suave') {
    const down = smoothstep(sectionProgress);
    filterFactor *= lerp(1.0, 0.55, down);
    roleWeights.arpegio *= lerp(1.0, 0.0, down);
    energy = lerp(energy, 0.2, down * 0.7);
  }

  // Apply distinct musical ending styles during Cierre
  if (span.archetype === 'cierre') {
    const endT = smoothstep(sectionProgress);
    switch (structure.endingStyle) {
      case 'desvanecimiento_etereo':
        filterFactor *= lerp(1.0, 0.35, endT);
        reverbBoost = Math.min(0.42, reverbBoost + 0.16 * endT);
        densityFactor *= lerp(0.7, 0.12, endT);
        endingGainScale = lerp(1.0, 0.18, endT);
        break;
      case 'resolucion_tonica':
        forceTonicChord = true;
        filterFactor *= lerp(1.0, 0.52, endT);
        densityFactor *= lerp(0.55, 0.15, endT);
        roleWeights.arpegio = 0;
        roleWeights.pad = Math.max(0.6, lerp(0.85, 0.35, endT));
        roleWeights.drone = Math.max(0.45, lerp(0.75, 0.25, endT));
        endingGainScale = lerp(1.0, 0.32, endT);
        break;
      case 'final_intimo':
        filterFactor *= lerp(0.85, 0.42, endT);
        roleWeights.pad *= lerp(0.55, 0.08, endT);
        roleWeights.drone *= lerp(0.45, 0.0, endT);
        roleWeights.arpegio = 0;
        roleWeights.melodico = Math.max(0.65, lerp(0.95, 0.65, endT));
        roleWeights.textura = Math.max(0.5, lerp(0.75, 0.45, endT));
        densityFactor *= lerp(0.6, 0.28, endT);
        endingGainScale = lerp(1.0, 0.42, endT);
        break;
      case 'corte_con_cola':
        if (sectionProgress >= 0.42) {
          suppressNewNotes = true;
          densityFactor = 0;
          reverbBoost = Math.min(0.44, reverbBoost + 0.18);
        } else {
          forceTonicChord = sectionProgress >= 0.2;
        }
        break;
    }
  }

  return {
    active: true,
    sectionIndex: activeIdx,
    archetype: span.archetype,
    label: span.label,
    energy,
    sectionProgress,
    filterFactor,
    densityFactor,
    reverbBoost,
    octaveSpread,
    roleWeights,
    forceTonicChord,
    suppressNewNotes,
    endingGainScale,
    endingStyle: structure.endingStyle,
  };
}
