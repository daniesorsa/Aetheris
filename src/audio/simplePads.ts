import { voiceLeadChord } from './chordsParser';
import type { RootNote, SimplePadAlteration, SimplePadConfig } from './types';

export interface SimplePadKeyMeta {
  root: RootNote;
  majorLabel: string;
  minorLabel: string;
  pitchClass: number;
}

export const SIMPLE_PAD_KEYS: readonly SimplePadKeyMeta[] = [
  { root: 'C', majorLabel: 'C', minorLabel: 'Cm', pitchClass: 0 },
  { root: 'C#', majorLabel: 'C#/Db', minorLabel: 'C#m', pitchClass: 1 },
  { root: 'D', majorLabel: 'D', minorLabel: 'Dm', pitchClass: 2 },
  { root: 'D#', majorLabel: 'Eb', minorLabel: 'Ebm', pitchClass: 3 },
  { root: 'E', majorLabel: 'E', minorLabel: 'Em', pitchClass: 4 },
  { root: 'F', majorLabel: 'F', minorLabel: 'Fm', pitchClass: 5 },
  { root: 'F#', majorLabel: 'F#/Gb', minorLabel: 'F#m', pitchClass: 6 },
  { root: 'G', majorLabel: 'G', minorLabel: 'Gm', pitchClass: 7 },
  { root: 'G#', majorLabel: 'Ab', minorLabel: 'Abm', pitchClass: 8 },
  { root: 'A', majorLabel: 'A', minorLabel: 'Am', pitchClass: 9 },
  { root: 'A#', majorLabel: 'Bb', minorLabel: 'Bbm', pitchClass: 10 },
  { root: 'B', majorLabel: 'B', minorLabel: 'Bm', pitchClass: 11 },
];

export const SIMPLE_PAD_ALTERATIONS: readonly {
  id: SimplePadAlteration;
  label: string;
  shortHint: string;
}[] = [
  { id: 'natural', label: 'Natural', shortHint: 'Tríada pura' },
  { id: 'sus2', label: 'Sus2', shortHint: 'Abierto · 2da' },
  { id: 'sus4', label: 'Sus4', shortHint: 'Suspendido · 4ta' },
  { id: 'add9', label: 'Add9', shortHint: 'Color cálido · 9na' },
  { id: '7', label: '7', shortHint: 'Séptima menor' },
  { id: 'maj7', label: 'Maj7', shortHint: 'Séptima mayor' },
];

export const DEFAULT_SIMPLE_PAD_CONFIG: SimplePadConfig = {
  sourceId: 'world:puerto_nubes',
  rootNote: 'C',
  isMinor: false,
  alteration: 'natural',
};

export interface SimplePadVoicing {
  bassMidi: number;
  upperNotes: number[];
  symbol: string;
}

/**
 * Pure voicings + smooth mid-register voice leading for "Pads Simples" mode.
 * Computes exact pitch classes for Major / Minor + alterations (Natural, Sus2, Sus4, Add9, 7, Maj7)
 * and voice-leads upper notes around C4 (MIDI 60) for seamless crossfades without register jumps.
 */
export function buildSimplePadVoicing(
  root: RootNote,
  isMinor: boolean,
  alteration: SimplePadAlteration,
  prevUpperNotes?: readonly number[],
): SimplePadVoicing {
  const keyMeta = SIMPLE_PAD_KEYS.find((k) => k.root === root) ?? SIMPLE_PAD_KEYS[0];
  const pc = keyMeta.pitchClass;

  const third = isMinor ? 3 : 4;
  let intervals: number[];
  let altSuffix = '';

  switch (alteration) {
    case 'sus2':
      intervals = [0, 2, 7];
      altSuffix = 'sus2';
      break;
    case 'sus4':
      intervals = [0, 5, 7];
      altSuffix = 'sus4';
      break;
    case 'add9':
      intervals = [0, third, 7, 14];
      altSuffix = 'add9';
      break;
    case '7':
      intervals = [0, third, 7, 10];
      altSuffix = '7';
      break;
    case 'maj7':
      intervals = [0, third, 7, 11];
      altSuffix = 'maj7';
      break;
    case 'natural':
    default:
      intervals = [0, third, 7];
      altSuffix = '';
      break;
  }

  // Keep bass note warm and grounded in D2..Eb3 (38..51)
  const voiced = voiceLeadChord(
    {
      symbol: `${keyMeta.majorLabel}`,
      rootSemitone: pc,
      bassSemitone: pc,
      intervals,
      isMinor,
    },
    prevUpperNotes ? [...prevUpperNotes] : undefined,
    60,
  );

  // Format crisp musical display symbol
  const baseSymbol = isMinor
    ? alteration === 'sus2' || alteration === 'sus4'
      ? keyMeta.majorLabel.split('/')[0]
      : keyMeta.minorLabel
    : keyMeta.majorLabel.split('/')[0];

  const symbol = `${baseSymbol}${altSuffix}`;

  return {
    bassMidi: voiced.bassMidi,
    upperNotes: voiced.upperNotes,
    symbol,
  };
}
