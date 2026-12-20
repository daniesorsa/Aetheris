export type WorldId =
  | 'puerto_nubes'
  | 'varadero_cosmico'
  | 'matriz_blanca'
  | 'abismo_gigantes'
  | 'bovedas_laton'
  | 'atrio_aero'
  | 'margen_tinta'
  | 'santuario_legado';

export type FilterKind = 'lowpass' | 'bandpass' | 'highpass';
export type LfoTarget = 'filter' | 'volume';

export interface AdsrParams {
  /** Attack time in seconds (0.005 to 6.0) */
  attack: number;
  /** Decay time in seconds (0.05 to 6.0) */
  decay: number;
  /** Sustain level (0.0 to 1.0) */
  sustain: number;
  /** Release time in seconds (0.08 to 10.0) */
  release: number;
}

export interface FilterParams {
  /** Cutoff frequency in Hz (80 to 18000) */
  cutoff: number;
  /** Resonance Q (0.3 to 14) */
  resonance: number;
  type: FilterKind;
}

export interface PitchParams {
  octave: -2 | -1 | 0 | 1 | 2;
  /** Analog detune in cents (0 to 50) */
  detune: number;
}

export interface SendsParams {
  /** Reverb send amount (0 to 1) */
  reverb: number;
  /** Delay send amount (0 to 1) */
  delay: number;
}

export interface LfoParams {
  /** Modulation speed in Hz (0.04 to 6.0) */
  rate: number;
  /** Modulation depth (0 to 1) */
  depth: number;
  target: LfoTarget;
}

export type SonicRole = 'pad' | 'arpegio' | 'drone' | 'melodico' | 'textura';

export type AppMode = 'studio' | 'live' | 'simple_pads';

export type OscillatorWave = 'sine' | 'triangle' | 'sawtooth' | 'square';
export type NoiseColor = 'none' | 'white' | 'pink';

export interface WorldChannelState {
  id: WorldId;
  name: string;
  shortName: string;
  subtitle: string;
  color: string;
  role?: SonicRole;
  /** Quick toggle on/off preserving fader volume (defaults to true) */
  enabled?: boolean;
  volume: number;
  mute: boolean;
  solo: boolean;
  pan: number;
  adsr: AdsrParams;
  filter: FilterParams;
  pitch: PitchParams;
  sends: SendsParams;
  lfo: LfoParams;
}

export interface CustomSoundPatch {
  id: string;
  name: string;
  color: string;
  role: SonicRole;
  enabled: boolean;
  volume: number;
  mute: boolean;
  solo: boolean;
  pan: number;
  osc1: {
    waveform: OscillatorWave;
    octave: -2 | -1 | 0 | 1 | 2;
    detune: number;
  };
  osc2: {
    waveform: OscillatorWave;
    octave: -2 | -1 | 0 | 1 | 2;
    detune: number;
  };
  /** Mix balance: 0 = 100% Osc 1, 0.5 = equal, 1 = 100% Osc 2 */
  oscMix: number;
  subOsc: {
    enabled: boolean;
    level: number;
  };
  noise: {
    type: NoiseColor;
    level: number;
  };
  adsr: AdsrParams;
  filter: FilterParams;
  sends: SendsParams;
  lfo: LfoParams;
}

export type SectionType = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro';

export interface LiveChordEntry {
  chord: string;
  /** Exact chord duration in musical beats (e.g. 1, 2, 3, 4, 8) */
  beats: number;
}

export type RawLiveChordInput = string | { chord: string; beats?: number };

export interface LiveSongSection {
  name: string;
  type: SectionType;
  barsPerChord: number;
  chords: LiveChordEntry[];
}

export interface LiveSong {
  title: string;
  key: string;
  bpm: number;
  timeSignature: string;
  sections: LiveSongSection[];
}

export type BaseQuality = 'natural' | 'sus2' | 'sus4';

export type SimplePadAlteration = 'natural' | 'sus2' | 'sus4' | 'add9' | '7' | 'maj7';

export interface SimplePadConfig {
  /** Single active pad source: "world:<worldId>" or "custom:<patchId>" */
  sourceId: string;
  rootNote: RootNote;
  isMinor: boolean;
  alteration: SimplePadAlteration;
}

export type RecordingPhase = 'IDLE' | 'RECORDING_NOW' | 'RECORDING_SEQ' | 'FINISHING_SEQUENCE' | 'SAVED';

export interface RecordingStatus {
  phase: RecordingPhase;
  currentChordStep: number;
  totalChordSteps: number;
  elapsedSec: number;
  reverbTailSec: number;
  /** Optional real beat totals for beat-accurate sequence recording */
  completedBeats?: number;
  totalBeats?: number;
}

export type RootNote =
  | 'C'
  | 'C#'
  | 'D'
  | 'D#'
  | 'E'
  | 'F'
  | 'F#'
  | 'G'
  | 'G#'
  | 'A'
  | 'A#'
  | 'B';

export type ScaleType =
  | 'natural_minor'
  | 'major'
  | 'dorian'
  | 'lydian'
  | 'pentatonic'
  | 'phrygian';

export type ChordExtension = 'triad' | 'sus2' | 'sus4' | '7' | 'maj7' | 'add9';

export interface ChordStep {
  /** Scale degree index 0..6 corresponding to I..VII */
  degree: number;
  extension: ChordExtension;
}

export type SequencePattern =
  | 'ascending'
  | 'descending'
  | 'ping_pong'
  | 'generative_random'
  | 'long_chords'
  | 'minimal_sparse';

export type BarsPerChord = 1 | 2 | 4 | 8;

export type ProgressionStepCount = 4 | 5 | 6 | 8;

export interface RandomBarsConfig {
  enabled: boolean;
  minBars: number;
  maxBars: number;
  rollSeed: number;
}

export type TensionArchetype =
  | 'intro_suave'
  | 'intro_fuerte'
  | 'interludio'
  | 'climax'
  | 'bajada_suave'
  | 'cierre';

export type EndingStyle =
  | 'desvanecimiento_etereo'
  | 'resolucion_tonica'
  | 'final_intimo'
  | 'corte_con_cola';

export interface TensionSectionItem {
  id: string;
  archetype: TensionArchetype;
  /** Duration weight in bars (2..16) */
  bars: number;
  randomDuration?: boolean;
}

export interface TensionStructureState {
  enabled: boolean;
  linkRandomBars: boolean;
  endingStyle: EndingStyle;
  sections: TensionSectionItem[];
  structureSeed: number;
}

export interface HarmonyState {
  rootNote: RootNote;
  scale: ScaleType;
  bpm: number;
  stepCount: ProgressionStepCount;
  steps: ChordStep[];
  barsPerChord: BarsPerChord;
  randomBars?: RandomBarsConfig;
  tension?: TensionStructureState;
  pattern: SequencePattern;
  /** Note trigger probability / activity (0 to 1) */
  density: number;
  /** Evolutionary mutation intensity (0 to 1) */
  mutation: number;
  seed: number;
}

export type DelayDivision = '1/8' | '1/4' | '3/8' | '1/2';

export interface ReverbParams {
  decayTime: number;
  tone: number;
  mix: number;
}

export interface DelayParams {
  sync: boolean;
  division: DelayDivision;
  timeMs: number;
  feedback: number;
  lpfCutoff: number;
  mix: number;
  stereoWidth: number;
}

export interface MasterEqParams {
  /** Low shelf gain at 160 Hz in dB (-12 to +12) */
  lowDb: number;
  /** Mid peaking gain at 1.0 kHz in dB (-12 to +12) */
  midDb: number;
  /** High shelf gain at 4.5 kHz in dB (-12 to +12) */
  highDb: number;
}

export interface ChordBlendParams {
  /** false = cambios rígidos y estructurados; true = mezcla suave entre acordes */
  enabled: boolean;
  /** Tiempo de decay (s) de la cola del acorde anterior que se funde sobre el nuevo (0.5–10s) */
  decaySec: number;
  /** Tiempo de transición / crossfade (s) del acorde entrante (0.2–6s) */
  transitionTimeSec: number;
  /** Porcentaje del acorde anterior que se mezcla con el siguiente (0–100%) */
  blendPercent: number;
}

export interface SongLibraryItem {
  id: string;
  fileName: string;
  song: LiveSong;
  source: 'folder' | 'local';
  updatedAt?: string;
}

export interface MasterParams {
  volume: number;
  /** Global warmth (-1 dark/warm, 0 neutral, +1 airy/bright) */
  warmth: number;
  /** Master Low-Pass Filter cutoff in Hz (200 to 20000, default 18000) */
  lowPassHz?: number;
  /** Master High-Pass Filter cutoff in Hz (20 to 2000, default 24) */
  highPassHz?: number;
  /** Master 3-Band Equalizer (Low / Mid / High in dB) */
  eq?: MasterEqParams;
  /** Optional smooth chord crossfade/blend effect (off by default for rigid structured changes) */
  chordBlend?: ChordBlendParams;
  /** Anti-clipping compressor threshold in dB (-24 to -1) */
  limiterThreshold: number;
  /** Live & default Fade-In in seconds */
  fadeInSec: number;
  /** Live & default Fade-Out in seconds */
  fadeOutSec: number;
  /** Organic Smooth Stop dry fade-out duration in seconds (4 to 6, default 4.5) */
  smoothStopSec?: number;
}

export type LivePadPresetId =
  | 'sustractivo'
  | 'organo'
  | 'cuerdas'
  | 'shimmer'
  | 'drone'
  | 'coro'
  | 'piano_pad'
  | 'rhodes_pad';

export interface StudioState {
  channels: Record<WorldId, WorldChannelState>;
  harmony: HarmonyState;
  reverb: ReverbParams;
  delay: DelayParams;
  master: MasterParams;
  /** Optional quick role mute states (true = enabled) */
  roleEnabled?: Record<SonicRole, boolean>;
}

export interface PresetDefinition {
  id: string;
  name: string;
  category: 'mundo' | 'coleccion' | 'usuario';
  description: string;
  state: StudioState;
  createdAt?: string;
}

export interface PlannedChordWindow {
  chordIndex: number;
  barStart: number;
  barsLength?: number;
  startTime: number;
  duration: number;
  step: ChordStep;
  midiNotes: number[];
  symbol: string;
  roman: string;
  tensionArchetype?: TensionArchetype;
  tensionLabel?: string;
}

export interface PlannedNoteEvent {
  worldId: WorldId;
  time: number;
  duration: number;
  midi: number;
  velocity: number;
  chordIndex: number;
  isAccent: boolean;
  extraNotes?: number[];
}

export interface PlannedTimeline {
  chords: PlannedChordWindow[];
  events: PlannedNoteEvent[];
  totalBars: number;
}

export type ExportFormat = 'wav' | 'mp3';
export type Mp3Bitrate = 128 | 192;

export interface ExportOptions {
  durationMinutes: number;
  format: ExportFormat;
  mp3Bitrate: Mp3Bitrate;
  fadeInSec: number;
  fadeOutSec: number;
  fileName: string;
}

export type ExportStage =
  | 'idle'
  | 'synthesizing'
  | 'encoding'
  | 'fallback_synthesizing'
  | 'fallback_encoding'
  | 'done'
  | 'error';

export interface ExportProgress {
  stage: ExportStage;
  percent: number;
  message: string;
}

export interface ExportResult {
  blob: Blob;
  fileName: string;
  format: 'wav' | 'mp3' | 'webm';
  sampleRate: number;
  sizeBytes: number;
  fallbackUsed: boolean;
  fallbackReason?: string;
}
