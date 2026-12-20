import type {
  BaseQuality,
  LiveChordEntry,
  LiveSong,
  LiveSongSection,
  RootNote,
  SectionType,
} from './types';

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  'B#': 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  'E#': 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

const SEMITONE_TO_ROOT: readonly RootNote[] = [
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

export interface ParsedChord {
  symbol: string;
  rootSemitone: number;
  bassSemitone: number;
  /** Pitch-class intervals relative to rootSemitone (excluding bass duplication) */
  intervals: number[];
  isMinor: boolean;
}

export const EXAMPLE_LIVE_SONG: LiveSong = {
  title: 'Ejemplo en Vivo',
  key: 'G',
  bpm: 72,
  timeSignature: '4/4',
  sections: [
    {
      name: 'Intro',
      type: 'intro',
      barsPerChord: 2,
      chords: [
        { chord: 'G', beats: 8 },
        { chord: 'D/F#', beats: 8 },
        { chord: 'Em7', beats: 8 },
        { chord: 'Cadd9', beats: 8 },
      ],
    },
    {
      name: 'Verso 1',
      type: 'verse',
      barsPerChord: 2,
      chords: [
        { chord: 'G', beats: 8 },
        { chord: 'Em7', beats: 8 },
        { chord: 'Cadd9', beats: 8 },
        { chord: 'D', beats: 8 },
      ],
    },
    {
      name: 'Coro',
      type: 'chorus',
      barsPerChord: 1,
      chords: [
        { chord: 'Cadd9', beats: 4 },
        { chord: 'G', beats: 4 },
        { chord: 'D', beats: 2 },
        { chord: 'Em7', beats: 2 },
      ],
    },
    {
      name: 'Puente',
      type: 'bridge',
      barsPerChord: 2,
      chords: [
        { chord: 'Cadd9', beats: 8 },
        { chord: 'D', beats: 4 },
        { chord: 'Em7', beats: 2 },
        { chord: 'G/B', beats: 2 },
      ],
    },
    {
      name: 'Salida',
      type: 'outro',
      barsPerChord: 4,
      chords: [
        { chord: 'Cadd9', beats: 16 },
        { chord: 'G', beats: 16 },
      ],
    },
  ],
};

export function normalizeKeyToRootNote(keyStr: string): RootNote {
  const match = keyStr.trim().match(/^([A-Ga-g])([#b])?/);
  if (!match) return 'G';
  const noteName = match[1].toUpperCase() + (match[2] ?? '');
  const semi = NOTE_TO_SEMITONE[noteName] ?? 7;
  return SEMITONE_TO_ROOT[semi];
}

/**
 * Parses American chord notation including majors, minors (m), suspended (sus2, sus4),
 * sevenths (7, maj7, m7), added tones (add9, add2), diminished/augmented, and slash bass
 * inversions (D/F#, G/B, C/E).
 */
export function parseAmericanChord(rawSymbol: string): ParsedChord {
  const trimmed = rawSymbol.trim();
  const slashParts = trimmed.split('/');
  const mainPart = (slashParts[0] ?? 'C').trim();
  const bassPart = slashParts[1]?.trim();

  const rootMatch = mainPart.match(/^([A-Ga-g])([#b])?(.*)$/);
  if (!rootMatch) {
    return {
      symbol: trimmed || 'C',
      rootSemitone: 0,
      bassSemitone: 0,
      intervals: [0, 4, 7],
      isMinor: false,
    };
  }

  const rootName = rootMatch[1].toUpperCase() + (rootMatch[2] ?? '');
  const qualityRaw = (rootMatch[3] ?? '').trim();
  const qLower = qualityRaw.toLowerCase();

  const rootSemitone = NOTE_TO_SEMITONE[rootName] ?? 0;
  let bassSemitone = rootSemitone;
  if (bassPart) {
    const bassMatch = bassPart.match(/^([A-Ga-g])([#b])?/);
    if (bassMatch) {
      const bassName = bassMatch[1].toUpperCase() + (bassMatch[2] ?? '');
      if (bassName in NOTE_TO_SEMITONE) {
        bassSemitone = NOTE_TO_SEMITONE[bassName];
      }
    }
  }

  // Determine triad quality
  const isMaj7 = qLower.includes('maj7') || qualityRaw.includes('M7') || qLower.includes('Δ');
  const isSus2 = qLower.includes('sus2');
  const isSus4 = qLower.includes('sus4') || (qLower.includes('sus') && !isSus2);
  const isDim = qLower.includes('dim') || qLower.includes('°');
  const isAug = qLower.includes('aug') || qLower.includes('+');
  // Minor if starts with 'm' or 'min' (but NOT 'maj')
  const isMinor =
    !isSus2 &&
    !isSus4 &&
    !isDim &&
    ((qLower.startsWith('m') && !qLower.startsWith('maj')) || qLower.startsWith('-'));

  const intervals = new Set<number>([0]);

  if (isSus2) {
    intervals.add(2);
    intervals.add(7);
  } else if (isSus4) {
    intervals.add(5);
    intervals.add(7);
  } else if (isDim) {
    intervals.add(3);
    intervals.add(6);
  } else if (isAug) {
    intervals.add(4);
    intervals.add(8);
  } else if (isMinor) {
    intervals.add(3);
    intervals.add(7);
  } else {
    intervals.add(4);
    intervals.add(7);
  }

  // Extensions
  if (isMaj7) {
    intervals.add(11);
  } else if (qLower.includes('7')) {
    intervals.add(10);
  }

  if (qLower.includes('add9') || qLower.includes('add2') || qLower.includes('9')) {
    intervals.add(14);
    if (qLower.includes('9') && !qLower.includes('add9') && !isMaj7 && !intervals.has(10)) {
      intervals.add(10);
    }
  }

  if (qLower.includes('6') && !qLower.includes('b6')) {
    intervals.add(9);
  }

  return {
    symbol: trimmed,
    rootSemitone,
    bassSemitone,
    intervals: Array.from(intervals).sort((a, b) => a - b),
    isMinor,
  };
}

/**
 * Generates smooth voice-led MIDI notes for a parsed chord, keeping upper voices compact
 * around `prevUpperNotes` (or a warm register around C4 = 60) while placing the exact
 * slash/root bass cleanly in the bass register (E2 = 40 .. Eb3 = 51).
 */
export function voiceLeadChord(
  chord: ParsedChord,
  prevUpperNotes?: number[],
  centerMidi = 60,
): { bassMidi: number; upperNotes: number[]; allNotes: number[] } {
  // Bass note placed cleanly between D2 (38) and C#3 (49)
  let bassMidi = 36 + chord.bassSemitone;
  if (bassMidi < 38) bassMidi += 12;
  if (bassMidi > 51) bassMidi -= 12;

  // Determine target center for upper pad cluster
  const targetCenter =
    prevUpperNotes && prevUpperNotes.length > 0
      ? prevUpperNotes.reduce((acc, n) => acc + n, 0) / prevUpperNotes.length
      : centerMidi;

  const pitchClasses = Array.from(
    new Set(chord.intervals.map((iv) => (chord.rootSemitone + iv) % 12)),
  );

  // Place each pitch class in the octave closest to targetCenter (or closest previous voice)
  const placed: number[] = [];
  for (const pc of pitchClasses) {
    let bestMidi = 48 + pc;
    let bestDist = Infinity;

    for (let oct = 3; oct <= 5; oct++) {
      const candidate = (oct + 1) * 12 + pc;
      if (candidate < 52 || candidate > 76) continue;

      let dist = Math.abs(candidate - targetCenter);
      if (prevUpperNotes && prevUpperNotes.length > 0) {
        // Favor minimal voice movement from nearest voice in previous chord
        const nearestPrevDist = Math.min(...prevUpperNotes.map((p) => Math.abs(candidate - p)));
        dist = nearestPrevDist * 0.72 + Math.abs(candidate - targetCenter) * 0.28;
      }
      if (dist < bestDist) {
        bestDist = dist;
        bestMidi = candidate;
      }
    }
    placed.push(bestMidi);
  }

  const upperNotes = Array.from(new Set(placed)).sort((a, b) => a - b);
  return {
    bassMidi,
    upperNotes,
    allNotes: [bassMidi, ...upperNotes],
  };
}

/**
 * Builds lush continuous drone MIDI notes for BASE (Tónica) mode supporting
 * smooth crossfades between Natural (1-5-8-10), Sus2 (1-2-5-8-9), and Sus4 (1-4-5-8-11).
 */
export function buildBaseDroneVoicing(
  keyStr: string,
  quality: BaseQuality,
): { bassMidi: number; upperNotes: number[]; label: string } {
  const rootNote = normalizeKeyToRootNote(keyStr);
  const rootSemi = NOTE_TO_SEMITONE[rootNote] ?? 7;
  let bassMidi = 36 + rootSemi;
  if (bassMidi < 38) bassMidi += 12;
  if (bassMidi > 50) bassMidi -= 12;

  const midRoot = bassMidi + 12;
  switch (quality) {
    case 'sus2':
      return {
        bassMidi,
        upperNotes: [midRoot, midRoot + 2, midRoot + 7, midRoot + 14],
        label: `${rootNote}sus2`,
      };
    case 'sus4':
      return {
        bassMidi,
        upperNotes: [midRoot, midRoot + 5, midRoot + 7, midRoot + 12],
        label: `${rootNote}sus4`,
      };
    case 'natural':
    default:
      return {
        bassMidi,
        upperNotes: [midRoot, midRoot + 4, midRoot + 7, midRoot + 12],
        label: `${rootNote} Natural`,
      };
  }
}

const VALID_SECTION_TYPES = new Set<SectionType>(['intro', 'verse', 'chorus', 'bridge', 'outro']);

export function getBeatsPerBar(timeSignature: string): number {
  const num = parseInt(timeSignature.split('/')[0] ?? '4', 10);
  if (!Number.isFinite(num) || num < 2 || num > 12) return 4;
  return num;
}

export function getSectionDefaultBeats(
  section: Pick<LiveSongSection, 'barsPerChord'>,
  timeSignature: string,
): number {
  const beatsPerBar = getBeatsPerBar(timeSignature);
  const bars = Number.isFinite(section.barsPerChord) && section.barsPerChord > 0 ? section.barsPerChord : 2;
  return Number((bars * beatsPerBar).toFixed(4));
}

export function getSectionTotalBeats(section: LiveSongSection): number {
  return section.chords.reduce((sum, entry) => sum + entry.beats, 0);
}

export function getSongTotalBeats(song: LiveSong): number {
  return song.sections.reduce((sum, sec) => sum + getSectionTotalBeats(sec), 0);
}

export function formatBeatCount(beats: number): string {
  const rounded = Number(beats.toFixed(2));
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function formatBeatsLabel(beats: number): string {
  const numStr = formatBeatCount(beats);
  return numStr === '1' ? '1 tiempo' : `${numStr} tiempos`;
}

export function parseLiveChordEntry(
  raw: unknown,
  defaultBeats: number,
  sectionLabel: string,
  chordIndex: number,
): { entry?: LiveChordEntry; error?: string } {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return {
        error: `Acorde #${chordIndex + 1} vacío en la sección "${sectionLabel}".`,
      };
    }

    const colonIdx = trimmed.indexOf(':');
    if (colonIdx !== -1) {
      const chordPart = trimmed.slice(0, colonIdx).trim();
      const beatsPart = trimmed.slice(colonIdx + 1).trim();
      if (!chordPart) {
        return {
          error: `Falta el nombre del acorde antes de ":" en "${trimmed}" (sección "${sectionLabel}").`,
        };
      }
      const parsedBeats = Number(beatsPart);
      if (!beatsPart || !Number.isFinite(parsedBeats) || parsedBeats <= 0 || parsedBeats > 64) {
        return {
          error: `Duración inválida en "${trimmed}" (sección "${sectionLabel}"): los tiempos (beats) deben ser un número positivo (ej. "D:2").`,
        };
      }
      return { entry: { chord: chordPart, beats: Number(parsedBeats.toFixed(4)) } };
    }

    return { entry: { chord: trimmed, beats: defaultBeats } };
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as { chord?: unknown; beats?: unknown };
    if (typeof obj.chord !== 'string' || !obj.chord.trim()) {
      return {
        error: `El acorde #${chordIndex + 1} en "${sectionLabel}" debe incluir una propiedad "chord" válida.`,
      };
    }

    if (obj.beats === undefined) {
      return parseLiveChordEntry(obj.chord, defaultBeats, sectionLabel, chordIndex);
    }

    const parsedBeats = typeof obj.beats === 'number' ? obj.beats : Number(obj.beats);
    if (
      typeof obj.beats === 'boolean' ||
      obj.beats === null ||
      obj.beats === '' ||
      !Number.isFinite(parsedBeats) ||
      parsedBeats <= 0 ||
      parsedBeats > 64
    ) {
      return {
        error: `Duración inválida en acorde "${obj.chord.trim()}" (sección "${sectionLabel}"): "beats" debe ser un número positivo mayor a 0.`,
      };
    }

    return {
      entry: {
        chord: obj.chord.trim(),
        beats: Number(parsedBeats.toFixed(4)),
      },
    };
  }

  return {
    error: `El acorde #${chordIndex + 1} en "${sectionLabel}" debe ser texto ("Em", "D:2") u objeto ({ "chord": "D", "beats": 2 }).`,
  };
}

/**
 * Parses and validates a Live Song JSON string against the extended Worship Live contract.
 * Accepts 3 interchangeable chord formats per element:
 *   1) Simple string: "Em" -> barsPerChord * beatsPerBar
 *   2) Explicit object: { "chord": "D", "beats": 2 }
 *   3) Quick shorthand: "D:2"
 * Normalizes all chords internally to `{ chord: string, beats: number }`.
 */
export function parseLiveSongJson(rawJson: string): { song?: LiveSong; error?: string } {
  try {
    const parsed = JSON.parse(rawJson) as {
      title?: unknown;
      key?: unknown;
      bpm?: unknown;
      timeSignature?: unknown;
      sections?: unknown;
    };
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'El JSON debe ser un objeto con título, tonalidad, BPM y secciones.' };
    }
    if (!Array.isArray(parsed.sections) || parsed.sections.length === 0) {
      return { error: 'La canción debe incluir al menos una sección en "sections".' };
    }

    const timeSignature =
      typeof parsed.timeSignature === 'string' && parsed.timeSignature.includes('/')
        ? parsed.timeSignature.trim()
        : '4/4';
    const beatsPerBar = getBeatsPerBar(timeSignature);

    const sections: LiveSongSection[] = [];
    for (let i = 0; i < parsed.sections.length; i++) {
      const s = parsed.sections[i] as {
        name?: unknown;
        type?: unknown;
        barsPerChord?: unknown;
        chords?: unknown;
      };
      if (!s || typeof s !== 'object' || Array.isArray(s)) {
        return { error: `La sección #${i + 1} no tiene un formato válido.` };
      }
      const sectionName = String(s.name || `Sección ${i + 1}`).trim();

      if (s.barsPerChord !== undefined) {
        const rawBars = Number(s.barsPerChord);
        if (!Number.isFinite(rawBars) || rawBars <= 0 || rawBars > 16) {
          return {
            error: `Valor inválido de "barsPerChord" en "${sectionName}": debe ser un número positivo.`,
          };
        }
      }
      const barsPerChord = Math.max(0.25, Math.min(16, Number(s.barsPerChord) || 2));
      const defaultBeats = Number((barsPerChord * beatsPerBar).toFixed(4));

      if (!Array.isArray(s.chords) || s.chords.length === 0) {
        return { error: `La sección "${sectionName}" no tiene acordes.` };
      }

      const chords: LiveChordEntry[] = [];
      for (let cIdx = 0; cIdx < s.chords.length; cIdx++) {
        const res = parseLiveChordEntry(s.chords[cIdx], defaultBeats, sectionName, cIdx);
        if (res.error || !res.entry) {
          return { error: res.error ?? `Acorde inválido en "${sectionName}".` };
        }
        chords.push(res.entry);
      }

      const rawType = String(s.type ?? 'verse').toLowerCase() as SectionType;
      const type: SectionType = VALID_SECTION_TYPES.has(rawType) ? rawType : 'verse';

      sections.push({
        name: sectionName,
        type,
        barsPerChord,
        chords,
      });
    }

    const bpm = Math.max(40, Math.min(160, Math.round(Number(parsed.bpm) || 72)));

    return {
      song: {
        title: String(parsed.title || 'Canción en Vivo').trim(),
        key: String(parsed.key || 'G').trim(),
        bpm,
        timeSignature,
        sections,
      },
    };
  } catch (err) {
    return {
      error: `JSON inválido: ${err instanceof Error ? err.message : 'verifica la sintaxis'}`,
    };
  }
}

/**
 * Formats a normalized LiveSong into clean, human-readable JSON for the editor:
 * chords matching the section default stay concise strings ("G"), while custom-beat
 * chords serialize explicitly as `{ "chord": "D", "beats": 2 }`.
 */
export function formatLiveSongJson(song: LiveSong): string {
  const serializable = {
    title: song.title,
    key: song.key,
    bpm: song.bpm,
    timeSignature: song.timeSignature,
    sections: song.sections.map((sec) => {
      const defBeats = getSectionDefaultBeats(sec, song.timeSignature);
      return {
        name: sec.name,
        type: sec.type,
        barsPerChord: sec.barsPerChord,
        chords: sec.chords.map((c) =>
          Math.abs(c.beats - defBeats) < 0.001 ? c.chord : { chord: c.chord, beats: c.beats },
        ),
      };
    }),
  };
  return JSON.stringify(serializable, null, 2);
}

/**
 * Formats a section's chord progression concisely for stage launcher cards,
 * showing `:N` suffixes only on chords that deviate from the section default duration.
 */
export function formatSectionChordsPreview(
  section: LiveSongSection,
  timeSignature: string,
): string {
  const defBeats = getSectionDefaultBeats(section, timeSignature);
  return section.chords
    .map((c) =>
      Math.abs(c.beats - defBeats) < 0.001
        ? c.chord
        : `${c.chord}:${formatBeatCount(c.beats)}`,
    )
    .join(' · ');
}

const FLAT_ROOTS: readonly string[] = [
  'C',
  'Db',
  'D',
  'Eb',
  'E',
  'F',
  'Gb',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
];

const FLAT_KEY_PREF = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'D#', 'A#', 'G#', 'C#']);

function semitoneToSpelling(semi: number, useFlats: boolean): string {
  const idx = ((semi % 12) + 12) % 12;
  return useFlats ? FLAT_ROOTS[idx] : SEMITONE_TO_ROOT[idx];
}

/**
 * Transposes an American chord symbol (including slash inversions like D/F#, G/B)
 * cleanly by `semitones`.
 */
export function transposeChordSymbol(
  symbol: string,
  semitones: number,
  useFlats = false,
): string {
  const clean = symbol.trim();
  if (!clean || semitones % 12 === 0) return clean;

  const [mainPart, slashPart] = clean.split('/');
  const mainMatch = mainPart.match(/^([A-Ga-g])([#b])?(.*)$/);
  if (!mainMatch) return clean;

  const rootName = mainMatch[1].toUpperCase() + (mainMatch[2] ?? '');
  const quality = mainMatch[3] ?? '';
  const rootSemi = NOTE_TO_SEMITONE[rootName];
  if (rootSemi === undefined) return clean;

  const nextRoot = semitoneToSpelling(rootSemi + semitones, useFlats);
  let result = `${nextRoot}${quality}`;

  if (slashPart) {
    const bassMatch = slashPart.trim().match(/^([A-Ga-g])([#b])?$/);
    if (bassMatch) {
      const bassName = bassMatch[1].toUpperCase() + (bassMatch[2] ?? '');
      const bassSemi = NOTE_TO_SEMITONE[bassName];
      if (bassSemi !== undefined) {
        result += `/${semitoneToSpelling(bassSemi + semitones, useFlats)}`;
      }
    }
  }

  return result;
}

/**
 * Transposes an entire LiveSong (key + every section chord + slash basses) to `targetKey`
 * while strictly preserving each chord's per-chord beat duration.
 */
export function transposeLiveSong(song: LiveSong, targetKey: RootNote): LiveSong {
  const currentRoot = normalizeKeyToRootNote(song.key);
  const fromSemi = NOTE_TO_SEMITONE[currentRoot] ?? 7;
  const toSemi = NOTE_TO_SEMITONE[targetKey] ?? 7;
  const delta = ((toSemi - fromSemi) % 12 + 12) % 12;
  if (delta === 0) {
    return { ...song, key: targetKey };
  }
  const useFlats = FLAT_KEY_PREF.has(targetKey);
  return {
    ...song,
    key: targetKey,
    sections: song.sections.map((sec) => ({
      ...sec,
      chords: sec.chords.map((c) => ({
        chord: transposeChordSymbol(c.chord, delta, useFlats),
        beats: c.beats,
      })),
    })),
  };
}

