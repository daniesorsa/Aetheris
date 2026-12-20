import {
  computeChordBlendEnvelope,
  normalizeChordBlend,
  selectBlendedPrevNotes,
} from './chordBlend';
import {
  buildBaseDroneVoicing,
  EXAMPLE_LIVE_SONG,
  getBeatsPerBar,
  getSectionDefaultBeats,
  parseAmericanChord,
  voiceLeadChord,
} from './chordsParser';
import { createDefaultRoleEnabled, getWorldRole } from './customSounds';
import {
  computeDelaySeconds,
  encodeWavPcm16,
  generatePinkNoiseSamples,
  generateStereoImpulseSamples,
  generateWhiteNoiseSamples,
} from './dsp';
import {
  buildChordVoicing,
  getActiveChordSteps,
  midiToFreq,
  planTimelineEvents,
  resolveBarToProgressionStep,
  secondsPerBar,
} from './harmony';
import { WORLD_ORDER } from './presets';
import { buildSimplePadVoicing, DEFAULT_SIMPLE_PAD_CONFIG } from './simplePads';
import { evaluateTensionAtBar } from './tensionEngine';
import type {
  AppMode,
  BaseQuality,
  ChordBlendParams,
  CustomSoundPatch,
  LiveSong,
  PlannedNoteEvent,
  SimplePadConfig,
  StudioState,
  WorldChannelState,
  WorldId,
} from './types';

interface ChannelNodes {
  input: GainNode;
  filter: BiquadFilterNode;
  lfoOsc: OscillatorNode;
  lfoFilterGain: GainNode;
  lfoVolGain: GainNode;
  lfoVolStage: GainNode;
  panner: StereoPannerNode;
  fader: GainNode;
  reverbSend: GainNode;
  delaySend: GainNode;
}

interface EngineGraph {
  ctx: BaseAudioContext;
  channels: Record<WorldId, ChannelNodes>;
  customChannels: Map<string, ChannelNodes>;
  reverbInput: GainNode;
  convolver: ConvolverNode;
  reverbTone: BiquadFilterNode;
  reverbReturn: GainNode;
  delayInput: GainNode;
  delayLeft: DelayNode;
  delayRight: DelayNode;
  delayFeedbackL: GainNode;
  delayFeedbackR: GainNode;
  delayLpfL: BiquadFilterNode;
  delayLpfR: BiquadFilterNode;
  delayPanL: StereoPannerNode;
  delayPanR: StereoPannerNode;
  delayReturn: GainNode;
  dryBus: GainNode;
  masterSum: GainNode;
  warmthLow: BiquadFilterNode;
  warmthHigh: BiquadFilterNode;
  warmthLpf: BiquadFilterNode;
  masterHpf: BiquadFilterNode;
  masterLpf: BiquadFilterNode;
  eqLow: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  masterGain: GainNode;
  analyser?: AnalyserNode;
  recorderDest?: MediaStreamAudioDestinationNode;
  pinkNoiseBuffer: AudioBuffer;
  whiteNoiseBuffer: AudioBuffer;
  irSignature: string;
  activeVoiceEnvelopes: Set<{
    gain: GainNode;
    endTime: number;
    releaseSec: number;
    isSimplePad?: boolean;
  }>;
}

export interface ScheduledLiveBar {
  startTime: number;
  endTime: number;
  sectionIndex: number;
  chordIndex: number;
  /** Zero-based bar index within this chord (kept for backward compatibility) */
  barInChord: number;
  barsPerChord: number;
  /** Beat offset inside this chord at start of this scheduled segment (0-based) */
  beatOffsetInChord?: number;
  /** Duration of this scheduled segment in beats */
  segmentBeats?: number;
  /** Total beats of this sounding chord */
  chordBeats?: number;
  /** Default beats of the current section (barsPerChord * beatsPerBar) */
  sectionDefaultBeats?: number;
  /** Beats of the upcoming chord */
  nextChordBeats?: number;
  /** Default beats of the upcoming chord's section */
  nextSectionDefaultBeats?: number;
  /** Global beat position within the bar at start of this segment (0-based) */
  globalBeatInBar?: number;
  /** Beats per bar from song timeSignature */
  beatsPerBar?: number;
  totalChordsInSection: number;
  currentChordSymbol: string;
  nextChordSymbol: string;
  sectionName: string;
  isBase: boolean;
  baseQuality: BaseQuality;
  baseLabel: string;
  chordBoundary?: {
    prevChordIdx: number;
    nextChordIdx: number;
    prevTotalChords: number;
    sectionChanged: boolean;
    prevChordBeats?: number;
    prevSectionIndex?: number;
    nextSectionIndex?: number;
  };
  boundaryEmitted: boolean;
}

/**
 * Pure adaptive attack calculator for Live Worship pads.
 * When a chord is short (beats <= 2), temporarily caps attack to <= 30% of the chord's
 * real duration in seconds (at current BPM) so the chord speaks clearly before the next
 * change, without mutating the user's stored ADSR Attack setting.
 */
export function computeAdaptiveAttackSec(
  userAttackSec: number,
  chordBeats: number,
  chordDurSec: number,
): number {
  const safeUser = Math.max(0.005, Math.min(6, userAttackSec));
  if (chordBeats <= 2) {
    const shortCap = Math.max(0.012, chordDurSec * 0.3);
    return Math.min(safeUser, shortCap);
  }
  return Math.min(safeUser, Math.max(0.008, chordDurSec * 0.65));
}

/**
 * Pure adaptive release calculator so short passing chords (beats <= 2) stay defined
 * while global Reverb & Delay buses naturally carry the ambient tail.
 */
export function computeAdaptiveReleaseSec(
  userReleaseSec: number,
  chordBeats: number,
  chordDurSec: number,
): number {
  const safeUser = Math.max(0.06, Math.min(10, userReleaseSec));
  if (chordBeats <= 2) {
    const shortReleaseCap = Math.max(0.28, chordDurSec * 0.9);
    return Math.min(safeUser, shortReleaseCap);
  }
  return safeUser;
}

/**
 * Pure Organic Stop timing planner.
 * Separates dry-bus exponential decay + master LPF closing sweep from natural wet Reverb/Delay
 * tail decay, while providing a crisp 0.4s emergency stop when requested.
 */
export function computeOrganicStopPlan(
  requestedFadeSec: number,
  reverbDecayTime: number,
  isEmergency = false,
): {
  isEmergency: boolean;
  dryFadeSec: number;
  lpfSweepSec: number;
  targetLpfHz: number;
  wetTailExtraSec: number;
  totalTeardownSec: number;
} {
  if (isEmergency || requestedFadeSec <= 0.55) {
    const quick = Math.max(0.15, Math.min(0.55, requestedFadeSec));
    return {
      isEmergency: true,
      dryFadeSec: quick,
      lpfSweepSec: quick * 0.85,
      targetLpfHz: 320,
      wetTailExtraSec: 0.08,
      totalTeardownSec: quick + 0.08,
    };
  }
  const dryFadeSec = Math.max(4, Math.min(6, requestedFadeSec));
  const lpfSweepSec = dryFadeSec * 0.92;
  const wetTailExtraSec = Math.max(1.4, Math.min(4.2, reverbDecayTime * 0.55));
  return {
    isEmergency: false,
    dryFadeSec,
    lpfSweepSec,
    targetLpfHz: 240,
    wetTailExtraSec,
    totalTeardownSec: dryFadeSec + wetTailExtraSec,
  };
}

/**
 * Pure pulse-indicator calculator: maps a chord's duration in beats and elapsed beat offset
 * to the exact pulse cells displayed on stage (`1-2` for 2-beat chord, `1-2-3-4` for 4-beat, etc.).
 */
export function computeDisplayBeatMetrics(
  chordBeats: number,
  beatsPerBar: number,
  elapsedBeatsInChord: number,
): {
  displayBeatCount: number;
  displayBeatIndex: number;
  beatInChord: number;
  chordProgress: number;
} {
  const safeChordBeats = Math.max(0.25, chordBeats);
  const safeBeatsPerBar = Math.max(2, beatsPerBar);
  const clampedElapsed = Math.max(0, Math.min(safeChordBeats - 0.0001, elapsedBeatsInChord));
  const chordProgress = Math.max(0, Math.min(0.999, clampedElapsed / safeChordBeats));
  const beatInChord = Math.min(Math.max(1, Math.ceil(safeChordBeats)), Math.floor(clampedElapsed) + 1);

  if (safeChordBeats <= safeBeatsPerBar) {
    const count = Math.max(1, Math.ceil(safeChordBeats));
    return {
      displayBeatCount: count,
      displayBeatIndex: Math.min(count, Math.floor(clampedElapsed) + 1),
      beatInChord,
      chordProgress,
    };
  }

  const isExactMultiBar = Math.abs(safeChordBeats % safeBeatsPerBar) < 0.001;
  if (!isExactMultiBar && safeChordBeats <= 8) {
    const count = Math.ceil(safeChordBeats);
    return {
      displayBeatCount: count,
      displayBeatIndex: Math.min(count, Math.floor(clampedElapsed) + 1),
      beatInChord,
      chordProgress,
    };
  }

  return {
    displayBeatCount: safeBeatsPerBar,
    displayBeatIndex: Math.min(safeBeatsPerBar, Math.floor(clampedElapsed % safeBeatsPerBar) + 1),
    beatInChord,
    chordProgress,
  };
}

/**
 * Pure selector returning the currently audible bar/segment for timestamp `now`.
 * Keeps UI telemetry strictly locked to the sounding segment (Compás 1 -> 2 -> ...),
 * never jumping ahead to the lookahead scheduling cursor.
 */
export function selectActiveScheduledBar(
  bars: readonly ScheduledLiveBar[],
  now: number,
): ScheduledLiveBar | null {
  if (bars.length === 0) return null;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    if (now >= b.startTime && now < b.endTime) {
      return b;
    }
  }
  if (now < bars[0].startTime) {
    return bars[0];
  }
  return bars[bars.length - 1];
}

export interface LiveChordStatus {
  chordIndex: number;
  totalChords: number;
  barIndex: number;
  symbol: string;
  roman: string;
  elapsedSec: number;
  currentChordBars?: number;
  tensionLabel?: string;
  tensionIntensity?: number;
}

export interface LiveStageTelemetry {
  sectionIndex: number;
  queuedSectionIndex: number | null;
  chordIndex: number;
  totalChordsInSection: number;
  currentChordSymbol: string;
  nextChordSymbol: string;
  beatInBar: number;
  beatsPerBar: number;
  barInChord: number;
  barsPerChord: number;
  /** Exact sounding chord duration in beats */
  chordBeats: number;
  /** Default beats of the sounding chord's section (barsPerChord * beatsPerBar) */
  sectionDefaultBeats: number;
  /** 1-based current beat inside the sounding chord */
  beatInChord: number;
  /** Number of pulse cells to show for the sounding chord (e.g. 2 for 2t, 4 for 4t) */
  displayBeatCount: number;
  /** 1-based active pulse cell inside displayBeatCount */
  displayBeatIndex: number;
  /** Continuous 0..1 progress across the sounding chord */
  chordProgress: number;
  /** Upcoming chord duration in beats */
  nextChordBeats: number;
  /** Upcoming chord's section default duration in beats */
  nextSectionDefaultBeats: number;
  beatProgress: number;
  baseActive: boolean;
  baseQuality: BaseQuality;
  baseLabel: string;
}

export interface LivePerformanceConfig {
  mode: AppMode;
  song: LiveSong;
  loopSection: boolean;
  baseActive: boolean;
  baseQuality: BaseQuality;
  baseAutoCycle: boolean;
}

export interface ChordBoundaryMeta {
  prevChordBeats: number;
  prevSectionIndex: number;
  nextSectionIndex: number;
}

export interface AmbientEngineCallbacks {
  onChordChange?: (status: LiveChordStatus) => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
  onStoppingChange?: (isStopping: boolean) => void;
  onLiveTelemetry?: (telemetry: LiveStageTelemetry) => void;
  onChordBoundary?: (
    prevChordIndex: number,
    nextChordIndex: number,
    totalChords: number,
    sectionChanged: boolean,
    meta?: ChordBoundaryMeta,
  ) => void;
}

const BASE_AUTO_CYCLE_ORDER: readonly BaseQuality[] = ['sus2', 'sus4', 'natural'];

/**
 * Encapsulated procedural ambient & live worship audio engine decoupled from AudioContext.
 * Accepts any BaseAudioContext so real-time playback (AudioContext) and deterministic
 * fast export (OfflineAudioContext) share identical synthesis, custom patches & DSP.
 */
export class AmbientAudioEngine {
  private liveCtx: AudioContext | null = null;
  private graph: EngineGraph | null = null;
  private currentState: StudioState;
  private customSounds: CustomSoundPatch[] = [];
  private callbacks: AmbientEngineCallbacks;

  private isPlaying = false;
  private isStopping = false;
  private schedulerTimer: number | null = null;
  private stopTeardownTimer: number | null = null;
  private playStartTime = 0;
  private nextBarIndex = 0;
  private lastReportedStudioChord = -1;
  private irRebuildTimeout: number | null = null;
  private activeNodes: Set<AudioScheduledSourceNode> = new Set();

  // Live Worship / Performance state
  private liveConfig: LivePerformanceConfig = {
    mode: 'studio',
    song: EXAMPLE_LIVE_SONG,
    loopSection: false,
    baseActive: false,
    baseQuality: 'natural',
    baseAutoCycle: false,
  };
  private liveSectionIndex = 0;
  private liveQueuedSectionIndex: number | null = null;
  private liveChordIndex = 0;
  private liveBeatInChord = 0;
  private liveGlobalBeatInBar = 0;
  private liveNextBarTime = 0;
  private livePrevUpperNotes: number[] | undefined = undefined;
  private liveBaseBarCounter = 0;
  private liveActiveBaseQuality: BaseQuality = 'natural';
  private liveScheduledBars: ScheduledLiveBar[] = [];
  private liveLastScheduledChordIdx = -1;
  private liveLastScheduledSectionIdx = -1;
  private liveLastScheduledTotalChords = 1;
  private liveLastScheduledChordBeats = 4;

  // Simple Pads (Stage Minimalist) state
  private simplePadConfig: SimplePadConfig = { ...DEFAULT_SIMPLE_PAD_CONFIG };
  private simplePadNextSustainTime = 0;
  private simplePadPrevNotes: number[] | undefined = undefined;

  // Live MediaRecorder state
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private isRecording = false;

  // Standalone preview context when main transport is stopped
  private previewCtx: AudioContext | null = null;

  constructor(
    initialState: StudioState,
    callbacks: AmbientEngineCallbacks = {},
    initialCustomSounds: CustomSoundPatch[] = [],
  ) {
    this.currentState = initialState;
    this.callbacks = callbacks;
    this.customSounds = initialCustomSounds;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getIsStopping(): boolean {
    return this.isStopping;
  }

  public getIsRecording(): boolean {
    return this.isRecording;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.graph?.analyser ?? null;
  }

  public getCompressorReduction(): number {
    return this.graph?.compressor.reduction ?? 0;
  }

  private static createChannelStrip(
    ctx: BaseAudioContext,
    masterSum: GainNode,
    reverbInput: GainNode,
    delayInput: GainNode,
  ): ChannelNodes {
    const now = ctx.currentTime;
    const input = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const lfoOsc = ctx.createOscillator();
    lfoOsc.type = 'sine';
    const lfoFilterGain = ctx.createGain();
    const lfoVolGain = ctx.createGain();
    const lfoVolStage = ctx.createGain();
    lfoVolStage.gain.setValueAtTime(1.0, now);

    const panner = ctx.createStereoPanner();
    const fader = ctx.createGain();
    const reverbSend = ctx.createGain();
    const delaySend = ctx.createGain();

    input.connect(filter);
    filter.connect(lfoVolStage);
    lfoVolStage.connect(panner);
    panner.connect(fader);

    fader.connect(masterSum);
    fader.connect(reverbSend);
    reverbSend.connect(reverbInput);
    fader.connect(delaySend);
    delaySend.connect(delayInput);

    lfoOsc.connect(lfoFilterGain);
    lfoFilterGain.connect(filter.frequency);
    lfoOsc.connect(lfoVolGain);
    lfoVolGain.connect(lfoVolStage.gain);
    lfoOsc.start(now);

    return {
      input,
      filter,
      lfoOsc,
      lfoFilterGain,
      lfoVolGain,
      lfoVolStage,
      panner,
      fader,
      reverbSend,
      delaySend,
    };
  }

  /**
   * Builds the full 8-world + custom channels mixer, global Reverb, Ping-Pong Delay,
   * and Master Bus on ANY BaseAudioContext (AudioContext or OfflineAudioContext).
   */
  public static buildGraph(
    ctx: BaseAudioContext,
    state: StudioState,
    options: {
      enableAnalyser?: boolean;
      enableRecorderDest?: boolean;
      customSounds?: CustomSoundPatch[];
    } = {},
  ): EngineGraph {
    const now = ctx.currentTime;

    const masterSum = ctx.createGain();
    masterSum.gain.setValueAtTime(0.9, now);

    // Dry bus allows Organic Stop to gently fade dry synth output while wet Reverb/Delay tails finish naturally
    const dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(1.0, now);
    dryBus.connect(masterSum);

    const warmthLow = ctx.createBiquadFilter();
    warmthLow.type = 'lowshelf';
    warmthLow.frequency.setValueAtTime(180, now);

    const warmthHigh = ctx.createBiquadFilter();
    warmthHigh.type = 'highshelf';
    warmthHigh.frequency.setValueAtTime(3400, now);

    const warmthLpf = ctx.createBiquadFilter();
    warmthLpf.type = 'lowpass';
    warmthLpf.Q.setValueAtTime(0.6, now);

    // Dedicated Master High-Pass & Low-Pass Filters (in Hz, live sweepable)
    const masterHpf = ctx.createBiquadFilter();
    masterHpf.type = 'highpass';
    masterHpf.frequency.setValueAtTime(Math.max(20, Math.min(2000, state.master.highPassHz ?? 24)), now);
    masterHpf.Q.setValueAtTime(0.7, now);

    const masterLpf = ctx.createBiquadFilter();
    masterLpf.type = 'lowpass';
    masterLpf.frequency.setValueAtTime(Math.max(200, Math.min(20000, state.master.lowPassHz ?? 18000)), now);
    masterLpf.Q.setValueAtTime(0.7, now);

    // Master 3-Band Equalizer (Low Shelf 160 Hz, Mid Peaking 1 kHz, High Shelf 4.5 kHz)
    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.setValueAtTime(160, now);
    eqLow.gain.setValueAtTime(state.master.eq?.lowDb ?? 0, now);

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.setValueAtTime(1000, now);
    eqMid.Q.setValueAtTime(0.9, now);
    eqMid.gain.setValueAtTime(state.master.eq?.midDb ?? 0, now);

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.setValueAtTime(4500, now);
    eqHigh.gain.setValueAtTime(state.master.eq?.highDb ?? 0, now);

    const compressor = ctx.createDynamicsCompressor();
    compressor.knee.setValueAtTime(14, now);
    compressor.ratio.setValueAtTime(4.5, now);
    compressor.attack.setValueAtTime(0.012, now);
    compressor.release.setValueAtTime(0.22, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.max(0.0001, state.master.volume), now);

    masterSum.connect(warmthLow);
    warmthLow.connect(warmthHigh);
    warmthHigh.connect(warmthLpf);
    warmthLpf.connect(masterHpf);
    masterHpf.connect(masterLpf);
    masterLpf.connect(eqLow);
    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(compressor);
    compressor.connect(masterGain);

    let analyser: AnalyserNode | undefined;
    if (options.enableAnalyser) {
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.84;
      masterGain.connect(analyser);
      analyser.connect(ctx.destination);
    } else {
      masterGain.connect(ctx.destination);
    }

    let recorderDest: MediaStreamAudioDestinationNode | undefined;
    if (options.enableRecorderDest && 'createMediaStreamDestination' in ctx) {
      recorderDest = (ctx as AudioContext).createMediaStreamDestination();
      masterGain.connect(recorderDest);
    }

    // Global Reverb Bus (Procedural Stereo Convolver)
    const reverbInput = ctx.createGain();
    const convolver = ctx.createConvolver();
    const irSig = AmbientAudioEngine.populateConvolverIR(
      ctx,
      convolver,
      state.reverb.decayTime,
      state.reverb.tone,
    );

    const reverbTone = ctx.createBiquadFilter();
    reverbTone.type = 'lowpass';
    reverbTone.frequency.setValueAtTime(state.reverb.tone, now);
    reverbTone.Q.setValueAtTime(0.5, now);

    const reverbReturn = ctx.createGain();
    reverbReturn.gain.setValueAtTime(state.reverb.mix * 0.72, now);

    reverbInput.connect(convolver);
    convolver.connect(reverbTone);
    reverbTone.connect(reverbReturn);
    reverbReturn.connect(masterSum);

    // Global Stereo Ping-Pong Delay Bus
    const delayInput = ctx.createGain();
    const delayLeft = ctx.createDelay(2.5);
    const delayRight = ctx.createDelay(2.5);
    const delayFeedbackL = ctx.createGain();
    const delayFeedbackR = ctx.createGain();
    const delayLpfL = ctx.createBiquadFilter();
    const delayLpfR = ctx.createBiquadFilter();
    delayLpfL.type = 'lowpass';
    delayLpfR.type = 'lowpass';

    const delayPanL = ctx.createStereoPanner();
    const delayPanR = ctx.createStereoPanner();
    const delayReturn = ctx.createGain();

    delayInput.connect(delayLeft);
    delayLeft.connect(delayLpfL);
    delayLpfL.connect(delayPanL);
    delayPanL.connect(delayReturn);

    delayLpfL.connect(delayFeedbackL);
    delayFeedbackL.connect(delayRight);

    delayRight.connect(delayLpfR);
    delayLpfR.connect(delayPanR);
    delayPanR.connect(delayReturn);

    delayLpfR.connect(delayFeedbackR);
    delayFeedbackR.connect(delayLeft);

    delayReturn.connect(masterSum);

    // Shared deterministic Pink & White Noise Buffers
    const noiseLen = Math.floor(ctx.sampleRate * 4);
    const pinkNoiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    pinkNoiseBuffer.copyToChannel(generatePinkNoiseSamples(noiseLen, 4242), 0);

    const whiteNoiseBuffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    whiteNoiseBuffer.copyToChannel(generateWhiteNoiseSamples(noiseLen, 8888), 0);

    const channels = {} as Record<WorldId, ChannelNodes>;
    for (const worldId of WORLD_ORDER) {
      channels[worldId] = AmbientAudioEngine.createChannelStrip(
        ctx,
        dryBus,
        reverbInput,
        delayInput,
      );
    }

    const customChannels = new Map<string, ChannelNodes>();
    for (const patch of options.customSounds ?? []) {
      customChannels.set(
        patch.id,
        AmbientAudioEngine.createChannelStrip(ctx, dryBus, reverbInput, delayInput),
      );
    }

    const graph: EngineGraph = {
      ctx,
      channels,
      customChannels,
      reverbInput,
      convolver,
      reverbTone,
      reverbReturn,
      delayInput,
      delayLeft,
      delayRight,
      delayFeedbackL,
      delayFeedbackR,
      delayLpfL,
      delayLpfR,
      delayPanL,
      delayPanR,
      delayReturn,
      dryBus,
      masterSum,
      warmthLow,
      warmthHigh,
      warmthLpf,
      masterHpf,
      masterLpf,
      eqLow,
      eqMid,
      eqHigh,
      compressor,
      masterGain,
      analyser,
      recorderDest,
      pinkNoiseBuffer,
      whiteNoiseBuffer,
      irSignature: irSig,
      activeVoiceEnvelopes: new Set(),
    };

    AmbientAudioEngine.applyStateToGraph(graph, state, options.customSounds ?? [], true);
    return graph;
  }

  private static populateConvolverIR(
    ctx: BaseAudioContext,
    convolver: ConvolverNode,
    decayTime: number,
    toneHz: number,
  ): string {
    const signature = `${decayTime.toFixed(1)}_${Math.round(toneHz / 100)}`;
    const { left, right } = generateStereoImpulseSamples(ctx.sampleRate, decayTime, toneHz, 1337);
    const irBuffer = ctx.createBuffer(2, left.length, ctx.sampleRate);
    irBuffer.copyToChannel(left, 0);
    irBuffer.copyToChannel(right, 1);
    convolver.buffer = irBuffer;
    return signature;
  }

  /**
   * Smoothly applies all mixer, role toggle micro-fades (0.4s-0.8s), channel filter,
   * LFO, FX, custom sound channels, and master parameters without clicks.
   */
  public static applyStateToGraph(
    graph: EngineGraph,
    state: StudioState,
    customSounds: CustomSoundPatch[] = [],
    immediate = false,
    skipMasterGain = false,
    simplePadSourceId: string | null = null,
  ): void {
    const { ctx } = graph;
    const now = ctx.currentTime;
    const paramTc = immediate ? 0.001 : 0.035;
    // Gentle 0.55s micro-fade for role/channel on-off toggles (timeConstant 0.16s -> ~95% in 0.5s)
    const toggleFadeTc = immediate ? 0.001 : 0.16;

    const setSmooth = (param: AudioParam, value: number, tc = paramTc) => {
      if (immediate) {
        param.setValueAtTime(value, now);
      } else {
        param.setTargetAtTime(value, now, tc);
      }
    };

    const roleMap = state.roleEnabled ?? createDefaultRoleEnabled();

    const anyWorldSolo = WORLD_ORDER.some((id) => state.channels[id].solo);
    const anyCustomSolo = customSounds.some((p) => p.solo);
    const anySolo = anyWorldSolo || anyCustomSolo;
    const isSimpleMode = Boolean(simplePadSourceId);

    for (const worldId of WORLD_ORDER) {
      const chState = state.channels[worldId];
      const nodes = graph.channels[worldId];
      const role = chState.role ?? getWorldRole(worldId);
      const isRoleOn = roleMap[role] !== false;
      const isChannelOn = chState.enabled !== false;

      let effectiveGain: number;
      if (isSimpleMode) {
        effectiveGain = simplePadSourceId === `world:${worldId}` ? Math.max(0.75, chState.volume) * 0.72 : 0.0;
      } else {
        const isAudible = isRoleOn && isChannelOn && (anySolo ? chState.solo : !chState.mute);
        effectiveGain = isAudible ? chState.volume * 0.65 : 0.0;
      }

      nodes.filter.type = chState.filter.type;
      setSmooth(nodes.filter.frequency, Math.max(80, Math.min(18000, chState.filter.cutoff)));
      setSmooth(nodes.filter.Q, Math.max(0.3, Math.min(14, chState.filter.resonance)));

      setSmooth(nodes.panner.pan, Math.max(-1, Math.min(1, chState.pan)));
      // Use micro-fade time constant on fader so role/enable toggles glide smoothly without cuts
      setSmooth(nodes.fader.gain, effectiveGain, toggleFadeTc);
      setSmooth(nodes.reverbSend.gain, chState.sends.reverb);
      setSmooth(nodes.delaySend.gain, chState.sends.delay);

      setSmooth(nodes.lfoOsc.frequency, Math.max(0.04, Math.min(6, chState.lfo.rate)));
      if (chState.lfo.target === 'filter') {
        const filterSwing = chState.filter.cutoff * 0.45 * chState.lfo.depth;
        setSmooth(nodes.lfoFilterGain.gain, filterSwing);
        setSmooth(nodes.lfoVolGain.gain, 0);
        setSmooth(nodes.lfoVolStage.gain, 1.0);
      } else {
        const volSwing = 0.42 * chState.lfo.depth;
        setSmooth(nodes.lfoFilterGain.gain, 0);
        setSmooth(nodes.lfoVolGain.gain, volSwing);
        setSmooth(nodes.lfoVolStage.gain, 1.0 - volSwing * 0.5);
      }
    }

    // Sync custom sound channel strips (create missing, remove deleted)
    const activeCustomIds = new Set(customSounds.map((p) => p.id));
    for (const [id, oldNodes] of graph.customChannels.entries()) {
      if (!activeCustomIds.has(id)) {
        try {
          oldNodes.fader.gain.setTargetAtTime(0, now, 0.05);
          oldNodes.lfoOsc.stop(now + 0.2);
        } catch {
          // ignore
        }
        graph.customChannels.delete(id);
      }
    }

    for (const patch of customSounds) {
      let nodes = graph.customChannels.get(patch.id);
      if (!nodes) {
        nodes = AmbientAudioEngine.createChannelStrip(
          ctx,
          graph.dryBus,
          graph.reverbInput,
          graph.delayInput,
        );
        graph.customChannels.set(patch.id, nodes);
      }

      let effectiveGain: number;
      if (isSimpleMode) {
        effectiveGain = simplePadSourceId === `custom:${patch.id}` ? Math.max(0.75, patch.volume) * 0.72 : 0.0;
      } else {
        const isRoleOn = roleMap[patch.role] !== false;
        const isAudible = isRoleOn && patch.enabled && (anySolo ? patch.solo : !patch.mute);
        effectiveGain = isAudible ? patch.volume * 0.65 : 0.0;
      }

      nodes.filter.type = patch.filter.type;
      setSmooth(nodes.filter.frequency, Math.max(80, Math.min(18000, patch.filter.cutoff)));
      setSmooth(nodes.filter.Q, Math.max(0.3, Math.min(14, patch.filter.resonance)));
      setSmooth(nodes.panner.pan, Math.max(-1, Math.min(1, patch.pan)));
      setSmooth(nodes.fader.gain, effectiveGain, toggleFadeTc);
      setSmooth(nodes.reverbSend.gain, patch.sends.reverb);
      setSmooth(nodes.delaySend.gain, patch.sends.delay);

      setSmooth(nodes.lfoOsc.frequency, Math.max(0.04, Math.min(6, patch.lfo.rate)));
      if (patch.lfo.target === 'filter') {
        const filterSwing = patch.filter.cutoff * 0.45 * patch.lfo.depth;
        setSmooth(nodes.lfoFilterGain.gain, filterSwing);
        setSmooth(nodes.lfoVolGain.gain, 0);
        setSmooth(nodes.lfoVolStage.gain, 1.0);
      } else {
        const volSwing = 0.42 * patch.lfo.depth;
        setSmooth(nodes.lfoFilterGain.gain, 0);
        setSmooth(nodes.lfoVolGain.gain, volSwing);
        setSmooth(nodes.lfoVolStage.gain, 1.0 - volSwing * 0.5);
      }
    }

    // Reverb Bus parameters
    setSmooth(graph.reverbTone.frequency, Math.max(600, Math.min(16000, state.reverb.tone)));
    setSmooth(graph.reverbReturn.gain, state.reverb.mix * 0.72);

    // Ping-Pong Delay Bus parameters (fluid BPM update without clicks)
    const delaySec = computeDelaySeconds(
      state.delay.sync,
      state.harmony.bpm,
      state.delay.division,
      state.delay.timeMs,
    );
    setSmooth(graph.delayLeft.delayTime, delaySec, immediate ? 0.001 : 0.08);
    setSmooth(graph.delayRight.delayTime, Math.min(2.4, delaySec * 1.0), immediate ? 0.001 : 0.08);

    const safeFeedback = Math.max(0, Math.min(0.86, state.delay.feedback));
    setSmooth(graph.delayFeedbackL.gain, safeFeedback);
    setSmooth(graph.delayFeedbackR.gain, safeFeedback);

    const echoLpf = Math.max(350, Math.min(14000, state.delay.lpfCutoff));
    setSmooth(graph.delayLpfL.frequency, echoLpf);
    setSmooth(graph.delayLpfR.frequency, echoLpf);

    const width = Math.max(0, Math.min(1, state.delay.stereoWidth));
    setSmooth(graph.delayPanL.pan, -width);
    setSmooth(graph.delayPanR.pan, width);
    setSmooth(graph.delayReturn.gain, state.delay.mix * 0.62);

    // Master Bus Warmth EQ, Dedicated HPF/LPF (Hz), 3-Band EQ & Anti-Clipping Limiter
    const warmth = Math.max(-1, Math.min(1, state.master.warmth));
    setSmooth(graph.warmthLow.gain, -warmth * 3.8);
    setSmooth(graph.warmthHigh.gain, warmth * 4.2);
    const warmthLpfHz = warmth < 0 ? 16000 + warmth * 9500 : 18500;
    setSmooth(graph.warmthLpf.frequency, Math.max(4500, warmthLpfHz));

    const hpfHz = Math.max(20, Math.min(2000, state.master.highPassHz ?? 24));
    const lpfHz = Math.max(200, Math.min(20000, state.master.lowPassHz ?? 18000));
    setSmooth(graph.masterHpf.frequency, hpfHz);
    if (!skipMasterGain) {
      setSmooth(graph.masterLpf.frequency, lpfHz);
    }

    const eq = state.master.eq ?? { lowDb: 0, midDb: 0, highDb: 0 };
    setSmooth(graph.eqLow.gain, Math.max(-12, Math.min(12, eq.lowDb)));
    setSmooth(graph.eqMid.gain, Math.max(-12, Math.min(12, eq.midDb)));
    setSmooth(graph.eqHigh.gain, Math.max(-12, Math.min(12, eq.highDb)));

    setSmooth(graph.compressor.threshold, Math.max(-24, Math.min(-1, state.master.limiterThreshold)));
    if (!skipMasterGain) {
      if (immediate) {
        graph.masterGain.gain.setValueAtTime(Math.max(0.0001, state.master.volume), now);
      } else {
        setSmooth(graph.masterGain.gain, Math.max(0.0001, state.master.volume));
      }
    }
  }

  /**
   * Synthesizes a Custom Sound Patch voice (Dual Oscillators + Sub-Osc + White/Pink Noise + ADSR)
   * routed into the custom channel strip's filter, LFO, pan, and FX sends.
   */
  public static triggerCustomVoice(
    graph: EngineGraph,
    patch: CustomSoundPatch,
    midiNotes: number[],
    startTime: number,
    duration: number,
    velocity = 0.72,
    trackActiveNode?: (node: AudioScheduledSourceNode) => void,
    envelopeCaps?: {
      maxAttackSec?: number;
      maxReleaseSec?: number;
      overrideAttackSec?: number;
      overrideReleaseSec?: number;
      isSimplePad?: boolean;
    },
  ): void {
    const strip = graph.customChannels.get(patch.id);
    if (!strip || midiNotes.length === 0) return;

    const { ctx } = graph;
    const start = Math.max(ctx.currentTime, startTime);
    const { adsr } = patch;
    const voiceGain = ctx.createGain();
    voiceGain.connect(strip.input);

    const a = Math.max(0.005, Math.min(6, envelopeCaps?.overrideAttackSec ?? adsr.attack));
    const d = Math.max(0.03, Math.min(6, adsr.decay));
    const s = Math.max(0.001, Math.min(1, adsr.sustain));
    const rawR = Math.max(0.06, Math.min(10, envelopeCaps?.overrideReleaseSec ?? adsr.release));
    const r =
      envelopeCaps?.maxReleaseSec !== undefined
        ? Math.min(rawR, Math.max(0.06, envelopeCaps.maxReleaseSec))
        : rawR;

    const attackCapRatio = envelopeCaps?.overrideAttackSec !== undefined ? 0.92 : 0.65;
    const uncappedAttack = Math.min(a, Math.max(0.008, duration * attackCapRatio));
    const effectiveAttack =
      envelopeCaps?.maxAttackSec !== undefined
        ? Math.min(uncappedAttack, Math.max(0.008, envelopeCaps.maxAttackSec))
        : uncappedAttack;
    const attackEnd = start + effectiveAttack;
    const decayEnd = Math.min(start + duration, attackEnd + d);
    const releaseStart = Math.max(attackEnd + 0.01, start + duration);
    const releaseEnd = releaseStart + r;
    const stopAt = releaseEnd + 0.04;

    const peak = (0.18 * velocity) / Math.sqrt(midiNotes.length);
    voiceGain.gain.setValueAtTime(0.0001, start);
    voiceGain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), attackEnd);
    if (decayEnd > attackEnd + 0.005) {
      voiceGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * s), decayEnd);
    }
    voiceGain.gain.setValueAtTime(Math.max(0.0002, peak * s), releaseStart);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);

    if (graph.activeVoiceEnvelopes.size > 120) {
      const nowT = ctx.currentTime;
      for (const entry of graph.activeVoiceEnvelopes) {
        if (entry.endTime < nowT) graph.activeVoiceEnvelopes.delete(entry);
      }
    }
    graph.activeVoiceEnvelopes.add({
      gain: voiceGain,
      endTime: releaseEnd,
      releaseSec: r,
      isSimplePad: envelopeCaps?.isSimplePad,
    });

    const register = (node: AudioScheduledSourceNode) => {
      if (trackActiveNode) trackActiveNode(node);
    };

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const mix = Math.max(0, Math.min(1, patch.oscMix));
    g1.gain.setValueAtTime(1 - mix * 0.75, start);
    g2.gain.setValueAtTime(0.25 + mix * 0.75, start);
    g1.connect(voiceGain);
    g2.connect(voiceGain);

    for (const midi of midiNotes) {
      const m1 = Math.max(24, Math.min(108, midi + patch.osc1.octave * 12));
      const m2 = Math.max(24, Math.min(108, midi + patch.osc2.octave * 12));

      const osc1 = ctx.createOscillator();
      osc1.type = patch.osc1.waveform;
      osc1.frequency.setValueAtTime(midiToFreq(m1), start);
      osc1.detune.setValueAtTime(patch.osc1.detune, start);
      osc1.connect(g1);
      osc1.start(start);
      osc1.stop(stopAt);
      register(osc1);

      const osc2 = ctx.createOscillator();
      osc2.type = patch.osc2.waveform;
      osc2.frequency.setValueAtTime(midiToFreq(m2), start);
      osc2.detune.setValueAtTime(patch.osc2.detune, start);
      osc2.connect(g2);
      osc2.start(start);
      osc2.stop(stopAt);
      register(osc2);
    }

    // Optional Sub-Oscillator on root note
    if (patch.subOsc.enabled && patch.subOsc.level > 0.01) {
      const subMidi = Math.max(24, midiNotes[0] - 12);
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(midiToFreq(subMidi), start);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(patch.subOsc.level * 0.7, start);
      subOsc.connect(subGain);
      subGain.connect(voiceGain);
      subOsc.start(start);
      subOsc.stop(stopAt);
      register(subOsc);
    }

    // Optional White/Pink Noise Layer for atmospheric air/texture
    if (patch.noise.type !== 'none' && patch.noise.level > 0.005) {
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer =
        patch.noise.type === 'white' ? graph.whiteNoiseBuffer : graph.pinkNoiseBuffer;
      noiseSrc.loop = true;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(patch.noise.level * 0.45, start);
      noiseSrc.connect(noiseGain);
      noiseGain.connect(voiceGain);
      noiseSrc.start(start);
      noiseSrc.stop(stopAt);
      register(noiseSrc);
    }
  }

  /**
   * Triggers a single synthesized voice for one of the 8 ambient worlds at an exact
   * BaseAudioContext timestamp. Used identically by live playback and offline rendering.
   */
  public static triggerWorldVoice(
    graph: EngineGraph,
    event: PlannedNoteEvent,
    channelState: WorldChannelState,
    trackActiveNode?: (node: AudioScheduledSourceNode) => void,
    envelopeCaps?: {
      maxAttackSec?: number;
      maxReleaseSec?: number;
      overrideAttackSec?: number;
      overrideReleaseSec?: number;
      isSimplePad?: boolean;
    },
  ): void {
    const { ctx } = graph;
    const targetInput = graph.channels[event.worldId].input;
    const { adsr, pitch } = channelState;

    const start = Math.max(ctx.currentTime, event.time);
    const octaveShift = pitch.octave * 12;
    const detuneCents = pitch.detune;
    const notes = [event.midi, ...(event.extraNotes ?? [])].map((m) =>
      Math.max(24, Math.min(108, m + octaveShift)),
    );

    const register = (node: AudioScheduledSourceNode) => {
      if (trackActiveNode) trackActiveNode(node);
    };

    const applyAdsr = (
      envGain: GainNode,
      peak: number,
      dur: number,
      customAttack?: number,
      customRelease?: number,
    ): number => {
      const a = Math.max(
        0.005,
        Math.min(6, envelopeCaps?.overrideAttackSec ?? customAttack ?? adsr.attack),
      );
      const d = Math.max(0.03, Math.min(6, adsr.decay));
      const s = Math.max(0.001, Math.min(1, adsr.sustain));
      const rawR = Math.max(
        0.06,
        Math.min(10, envelopeCaps?.overrideReleaseSec ?? customRelease ?? adsr.release),
      );
      const r =
        envelopeCaps?.maxReleaseSec !== undefined
          ? Math.min(rawR, Math.max(0.06, envelopeCaps.maxReleaseSec))
          : rawR;

      const attackCapRatio = envelopeCaps?.overrideAttackSec !== undefined ? 0.92 : 0.65;
      const uncappedAttack = Math.min(a, Math.max(0.008, dur * attackCapRatio));
      const effectiveAttack =
        envelopeCaps?.maxAttackSec !== undefined
          ? Math.min(uncappedAttack, Math.max(0.008, envelopeCaps.maxAttackSec))
          : uncappedAttack;
      const attackEnd = start + effectiveAttack;
      const decayEnd = Math.min(start + dur, attackEnd + d);
      const releaseStart = Math.max(attackEnd + 0.01, start + dur);
      const releaseEnd = releaseStart + r;

      envGain.gain.setValueAtTime(0.0001, start);
      envGain.gain.linearRampToValueAtTime(Math.max(0.0002, peak), attackEnd);
      if (decayEnd > attackEnd + 0.005) {
        envGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * s), decayEnd);
      }
      envGain.gain.setValueAtTime(Math.max(0.0002, peak * s), releaseStart);
      envGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);

      if (graph.activeVoiceEnvelopes.size > 120) {
        const nowT = ctx.currentTime;
        for (const entry of graph.activeVoiceEnvelopes) {
          if (entry.endTime < nowT) graph.activeVoiceEnvelopes.delete(entry);
        }
      }
      graph.activeVoiceEnvelopes.add({
        gain: envGain,
        endTime: releaseEnd,
        releaseSec: r,
        isSimplePad: envelopeCaps?.isSimplePad,
      });

      return releaseEnd + 0.04;
    };

    switch (event.worldId) {
      case 'puerto_nubes': {
        const voiceGain = ctx.createGain();
        const padWarmth = ctx.createBiquadFilter();
        padWarmth.type = 'lowpass';
        padWarmth.frequency.setValueAtTime(1600, start);
        voiceGain.connect(padWarmth);
        padWarmth.connect(targetInput);

        const peak = (0.14 * event.velocity) / Math.sqrt(notes.length);
        const stopAt = applyAdsr(voiceGain, peak, event.duration);

        for (const midi of notes) {
          const freq = midiToFreq(midi);
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = 'sawtooth';
          osc2.type = 'triangle';
          osc1.frequency.setValueAtTime(freq, start);
          osc2.frequency.setValueAtTime(freq, start);
          osc1.detune.setValueAtTime(-detuneCents * 0.65, start);
          osc2.detune.setValueAtTime(detuneCents * 0.65 + 4, start);

          osc1.connect(voiceGain);
          osc2.connect(voiceGain);
          osc1.start(start);
          osc2.start(start);
          osc1.stop(stopAt);
          osc2.stop(stopAt);
          register(osc1);
          register(osc2);
        }
        break;
      }

      case 'varadero_cosmico': {
        const voiceGain = ctx.createGain();
        voiceGain.connect(targetInput);

        if (event.isAccent) {
          const peak = (0.16 * event.velocity) / Math.sqrt(notes.length);
          const stopAt = applyAdsr(voiceGain, peak, event.duration);

          notes.forEach((midi, idx) => {
            const freq = midiToFreq(midi);
            const osc = ctx.createOscillator();
            osc.type = idx === 0 ? 'sine' : 'triangle';
            osc.frequency.setValueAtTime(freq, start);
            osc.detune.setValueAtTime((idx % 2 === 0 ? -1 : 1) * detuneCents * 0.5, start);
            osc.connect(voiceGain);
            osc.start(start);
            osc.stop(stopAt);
            register(osc);
          });
        } else {
          const peak = 0.085 * event.velocity;
          const stopAt = applyAdsr(voiceGain, peak, event.duration, Math.max(0.25, adsr.attack * 0.4));
          const freq = midiToFreq(notes[0]);

          const oscMain = ctx.createOscillator();
          const oscShimmer = ctx.createOscillator();
          oscMain.type = 'sine';
          oscShimmer.type = 'sine';
          oscMain.frequency.setValueAtTime(freq, start);
          oscShimmer.frequency.setValueAtTime(freq * 2.002, start);
          oscShimmer.detune.setValueAtTime(detuneCents, start);

          const shimmerGain = ctx.createGain();
          shimmerGain.gain.setValueAtTime(0.35, start);

          oscMain.connect(voiceGain);
          oscShimmer.connect(shimmerGain);
          shimmerGain.connect(voiceGain);

          oscMain.start(start);
          oscShimmer.start(start);
          oscMain.stop(stopAt);
          oscShimmer.stop(stopAt);
          register(oscMain);
          register(oscShimmer);
        }
        break;
      }

      case 'matriz_blanca': {
        if (event.isAccent) {
          const noise = ctx.createBufferSource();
          noise.buffer = graph.pinkNoiseBuffer;
          noise.loop = true;

          const windFilter = ctx.createBiquadFilter();
          windFilter.type = 'bandpass';
          const baseFreq = Math.min(3600, Math.max(320, midiToFreq(notes[0])));
          windFilter.frequency.setValueAtTime(baseFreq * 0.75, start);
          windFilter.frequency.linearRampToValueAtTime(baseFreq * 1.4, start + event.duration * 0.5);
          windFilter.frequency.linearRampToValueAtTime(baseFreq * 0.8, start + event.duration);
          windFilter.Q.setValueAtTime(3.2, start);

          const env = ctx.createGain();
          const stopAt = applyAdsr(env, 0.22 * event.velocity, event.duration);

          noise.connect(windFilter);
          windFilter.connect(env);
          env.connect(targetInput);

          noise.start(start);
          noise.stop(stopAt);
          register(noise);
        } else {
          const carrier = ctx.createOscillator();
          const mod = ctx.createOscillator();
          const modGain = ctx.createGain();
          const env = ctx.createGain();

          const freq = midiToFreq(notes[0]);
          carrier.type = 'sine';
          mod.type = 'sine';
          carrier.frequency.setValueAtTime(freq, start);
          mod.frequency.setValueAtTime(freq * 2.756, start);
          carrier.detune.setValueAtTime(detuneCents * 0.4, start);

          modGain.gain.setValueAtTime(freq * 0.8, start);
          modGain.gain.exponentialRampToValueAtTime(1, start + 0.35);

          const stopAt = applyAdsr(
            env,
            0.095 * event.velocity,
            Math.min(0.6, event.duration),
            0.008,
            Math.max(0.8, adsr.release * 0.6),
          );

          mod.connect(modGain);
          modGain.connect(carrier.frequency);
          carrier.connect(env);
          env.connect(targetInput);

          carrier.start(start);
          mod.start(start);
          carrier.stop(stopAt);
          mod.stop(stopAt);
          register(carrier);
          register(mod);
        }
        break;
      }

      case 'abismo_gigantes': {
        const env = ctx.createGain();
        const liquidFilter = ctx.createBiquadFilter();
        liquidFilter.type = 'lowpass';
        liquidFilter.Q.setValueAtTime(event.isAccent ? 2.4 : 5.2, start);
        liquidFilter.frequency.setValueAtTime(event.isAccent ? 180 : 280, start);
        liquidFilter.frequency.exponentialRampToValueAtTime(
          event.isAccent ? 460 : 880,
          start + event.duration * 0.45,
        );
        liquidFilter.frequency.exponentialRampToValueAtTime(190, start + event.duration);

        liquidFilter.connect(env);
        env.connect(targetInput);

        const peak = event.isAccent ? 0.32 * event.velocity : 0.14 * event.velocity;
        const stopAt = applyAdsr(env, peak, event.duration);

        const freq = midiToFreq(notes[0]);
        const subOsc = ctx.createOscillator();
        const bodyOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        bodyOsc.type = 'triangle';
        subOsc.frequency.setValueAtTime(freq, start);
        bodyOsc.frequency.setValueAtTime(freq * 2, start);
        bodyOsc.detune.setValueAtTime(detuneCents, start);

        const bodyGain = ctx.createGain();
        bodyGain.gain.setValueAtTime(0.32, start);

        subOsc.connect(liquidFilter);
        bodyOsc.connect(bodyGain);
        bodyGain.connect(liquidFilter);

        subOsc.start(start);
        bodyOsc.start(start);
        subOsc.stop(stopAt);
        bodyOsc.stop(stopAt);
        register(subOsc);
        register(bodyOsc);
        break;
      }

      case 'bovedas_laton': {
        if (event.isAccent) {
          const freq = midiToFreq(notes[0]);
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = 'triangle';
          osc2.type = 'sawtooth';
          osc1.frequency.setValueAtTime(freq, start);
          osc2.frequency.setValueAtTime(freq, start);
          osc2.detune.setValueAtTime(detuneCents * 0.7 + 2, start);

          const osc2Mix = ctx.createGain();
          osc2Mix.gain.setValueAtTime(0.26, start);

          const pluckFilter = ctx.createBiquadFilter();
          pluckFilter.type = 'lowpass';
          pluckFilter.Q.setValueAtTime(1.5, start);
          pluckFilter.frequency.setValueAtTime(Math.min(9500, freq * 7), start);
          pluckFilter.frequency.exponentialRampToValueAtTime(Math.max(240, freq * 1.4), start + 0.55);

          const env = ctx.createGain();
          const stopAt = applyAdsr(env, 0.18 * event.velocity, event.duration);

          osc1.connect(pluckFilter);
          osc2.connect(osc2Mix);
          osc2Mix.connect(pluckFilter);
          pluckFilter.connect(env);
          env.connect(targetInput);

          osc1.start(start);
          osc2.start(start);
          osc1.stop(stopAt);
          osc2.stop(stopAt);
          register(osc1);
          register(osc2);
        } else {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          const tickFreq = 1600 + (notes[0] % 7) * 140;
          osc.frequency.setValueAtTime(tickFreq, start);
          osc.frequency.exponentialRampToValueAtTime(tickFreq * 0.45, start + 0.025);

          const env = ctx.createGain();
          env.gain.setValueAtTime(0.0001, start);
          env.gain.linearRampToValueAtTime(0.065 * event.velocity, start + 0.003);
          env.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

          osc.connect(env);
          env.connect(targetInput);
          osc.start(start);
          osc.stop(start + 0.055);
          register(osc);
        }
        break;
      }

      case 'atrio_aero': {
        const peak = (0.17 * event.velocity) / Math.sqrt(notes.length);

        for (const midi of notes) {
          const freq = midiToFreq(midi);
          const carrier = ctx.createOscillator();
          const mod = ctx.createOscillator();
          const bellMod = ctx.createOscillator();
          const modGain = ctx.createGain();
          const bellGain = ctx.createGain();
          const env = ctx.createGain();

          carrier.type = 'sine';
          mod.type = 'sine';
          bellMod.type = 'sine';

          carrier.frequency.setValueAtTime(freq, start);
          carrier.detune.setValueAtTime((midi % 2 === 0 ? -1 : 1) * detuneCents * 0.45, start);
          mod.frequency.setValueAtTime(freq * 2.0, start);
          bellMod.frequency.setValueAtTime(freq * 3.5, start);

          modGain.gain.setValueAtTime(freq * 1.65, start);
          modGain.gain.exponentialRampToValueAtTime(freq * 0.12, start + 0.45);

          bellGain.gain.setValueAtTime(freq * 0.65, start);
          bellGain.gain.exponentialRampToValueAtTime(0.5, start + 0.22);

          const stopAt = applyAdsr(env, peak, event.duration);

          mod.connect(modGain);
          bellMod.connect(bellGain);
          modGain.connect(carrier.frequency);
          bellGain.connect(carrier.frequency);
          carrier.connect(env);
          env.connect(targetInput);

          carrier.start(start);
          mod.start(start);
          bellMod.start(start);
          carrier.stop(stopAt);
          mod.stop(stopAt);
          bellMod.stop(stopAt);
          register(carrier);
          register(mod);
          register(bellMod);
        }
        break;
      }

      case 'margen_tinta': {
        if (event.isAccent) {
          const peak = (0.19 * event.velocity) / Math.sqrt(notes.length);

          for (const midi of notes) {
            const freq = midiToFreq(midi);
            const env = ctx.createGain();
            const pianoTone = ctx.createBiquadFilter();
            pianoTone.type = 'lowpass';
            pianoTone.frequency.setValueAtTime(Math.min(5200, freq * 6), start);
            pianoTone.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.1), start + 0.9);

            pianoTone.connect(env);
            env.connect(targetInput);

            const stopAt = applyAdsr(env, peak, event.duration);

            const f1 = ctx.createOscillator();
            const f2 = ctx.createOscillator();
            const f3 = ctx.createOscillator();
            f1.type = 'sine';
            f2.type = 'triangle';
            f3.type = 'sine';

            f1.frequency.setValueAtTime(freq, start);
            f2.frequency.setValueAtTime(freq * 2, start);
            f3.frequency.setValueAtTime(freq * 3, start);
            f2.detune.setValueAtTime(detuneCents * 0.3, start);

            const g2 = ctx.createGain();
            const g3 = ctx.createGain();
            g2.gain.setValueAtTime(0.28, start);
            g3.gain.setValueAtTime(0.08, start);

            f1.connect(pianoTone);
            f2.connect(g2);
            g2.connect(pianoTone);
            f3.connect(g3);
            g3.connect(pianoTone);

            f1.start(start);
            f2.start(start);
            f3.start(start);
            f1.stop(stopAt);
            f2.stop(stopAt);
            f3.stop(stopAt);
            register(f1);
            register(f2);
            register(f3);
          }
        } else {
          const noise = ctx.createBufferSource();
          noise.buffer = graph.pinkNoiseBuffer;
          noise.loop = true;

          const paperHp = ctx.createBiquadFilter();
          paperHp.type = 'bandpass';
          paperHp.frequency.setValueAtTime(2900, start);
          paperHp.Q.setValueAtTime(1.1, start);

          const env = ctx.createGain();
          const stopAt = applyAdsr(env, 0.045 * event.velocity, event.duration, 0.4, 0.8);

          noise.connect(paperHp);
          paperHp.connect(env);
          env.connect(targetInput);

          noise.start(start);
          noise.stop(stopAt);
          register(noise);
        }
        break;
      }

      case 'santuario_legado': {
        const voiceBus = ctx.createGain();
        const peak = (0.15 * event.velocity) / Math.sqrt(notes.length);
        const stopAt = applyAdsr(voiceBus, peak, event.duration);

        const formants = [
          { freq: 430, q: 4.5, gain: 0.72 },
          { freq: 980, q: 5.2, gain: 0.52 },
          { freq: 2450, q: 6.0, gain: 0.28 },
        ];

        for (const f of formants) {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(f.freq, start);
          bp.Q.setValueAtTime(f.q, start);
          const fg = ctx.createGain();
          fg.gain.setValueAtTime(f.gain, start);
          voiceBus.connect(bp);
          bp.connect(fg);
          fg.connect(targetInput);
        }

        const stringLp = ctx.createBiquadFilter();
        stringLp.type = 'lowpass';
        stringLp.frequency.setValueAtTime(1500, start);
        const stringMix = ctx.createGain();
        stringMix.gain.setValueAtTime(0.42, start);
        voiceBus.connect(stringLp);
        stringLp.connect(stringMix);
        stringMix.connect(targetInput);

        for (const midi of notes) {
          const freq = midiToFreq(midi);
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = 'sawtooth';
          osc2.type = 'triangle';
          osc1.frequency.setValueAtTime(freq, start);
          osc2.frequency.setValueAtTime(freq, start);
          osc1.detune.setValueAtTime(-detuneCents * 0.7, start);
          osc2.detune.setValueAtTime(detuneCents * 0.7, start);

          osc1.connect(voiceBus);
          osc2.connect(voiceBus);
          osc1.start(start);
          osc2.start(start);
          osc1.stop(stopAt);
          osc2.stop(stopAt);
          register(osc1);
          register(osc2);
        }
        break;
      }
    }
  }

  /**
   * Optional Smooth Chord Blend bridge: carries the selected harmonic proportion (`blendPercent`)
   * of the PREVIOUS chord's upper voices across the chord boundary, gently sweeping a warm
   * low-pass filter downward over `decaySec` so chord changes melt almost imperceptibly.
   */
  public static triggerHarmonicBlendBridge(
    graph: EngineGraph,
    state: StudioState,
    prevUpperNotes: readonly number[] | undefined,
    nextUpperNotes: readonly number[],
    blend: ChordBlendParams,
    startTime: number,
    trackActiveNode?: (node: AudioScheduledSourceNode) => void,
  ): void {
    const selection = selectBlendedPrevNotes(prevUpperNotes, nextUpperNotes, blend);
    if (selection.notes.length === 0 || selection.gainScale <= 0.005) return;

    const { ctx } = graph;
    const start = Math.max(ctx.currentTime, startTime);
    const decaySec = Math.max(0.5, Math.min(10, selection.decaySec));
    const stopAt = start + decaySec + 0.06;

    // Route through the loudest currently active sustained pad channel so the blend bridge
    // inherits live pad tone, filters, EQ, and reverb sends seamlessly.
    const roleMap = state.roleEnabled ?? createDefaultRoleEnabled();
    const candidateWorlds: WorldId[] = [
      'puerto_nubes',
      'santuario_legado',
      'varadero_cosmico',
      'atrio_aero',
    ];
    let targetWorld: WorldId = 'puerto_nubes';
    let bestVol = -1;
    for (const wid of candidateWorlds) {
      const ch = state.channels[wid];
      const role = ch.role ?? getWorldRole(wid);
      if (ch.enabled !== false && !ch.mute && roleMap[role] !== false && ch.volume > bestVol) {
        bestVol = ch.volume;
        targetWorld = wid;
      }
    }

    const targetNode = bestVol > 0.05 ? graph.channels[targetWorld].input : graph.reverbInput;

    const bridgeFilter = ctx.createBiquadFilter();
    bridgeFilter.type = 'lowpass';
    bridgeFilter.Q.setValueAtTime(0.65, start);
    bridgeFilter.frequency.setValueAtTime(1950, start);
    bridgeFilter.frequency.exponentialRampToValueAtTime(480, start + decaySec);

    const bridgeGain = ctx.createGain();
    const peak = (0.16 * selection.gainScale) / Math.sqrt(selection.notes.length);
    bridgeGain.gain.setValueAtTime(0.0001, start);
    bridgeGain.gain.linearRampToValueAtTime(Math.max(0.0003, peak), start + 0.045);
    bridgeGain.gain.exponentialRampToValueAtTime(0.0001, start + decaySec);

    bridgeFilter.connect(bridgeGain);
    bridgeGain.connect(targetNode);

    for (const midi of selection.notes) {
      const freq = midiToFreq(Math.max(36, Math.min(96, midi)));
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = 'triangle';
      oscB.type = 'sine';
      oscA.frequency.setValueAtTime(freq, start);
      oscB.frequency.setValueAtTime(freq, start);
      oscA.detune.setValueAtTime(-6, start);
      oscB.detune.setValueAtTime(6, start);

      oscA.connect(bridgeFilter);
      oscB.connect(bridgeFilter);
      oscA.start(start);
      oscB.start(start);
      oscA.stop(stopAt);
      oscB.stop(stopAt);
      if (trackActiveNode) {
        trackActiveNode(oscA);
        trackActiveNode(oscB);
      }
    }
  }

  /**
   * 100% deterministic timeline scheduler for OfflineAudioContext export.
   */
  public static scheduleTimeline(
    ctx: BaseAudioContext,
    startTime: number,
    duration: number,
    state: StudioState,
    seed: number,
    fadeInSec = state.master.fadeInSec,
    fadeOutSec = state.master.fadeOutSec,
    customSounds: CustomSoundPatch[] = [],
  ): EngineGraph {
    const graph = AmbientAudioEngine.buildGraph(ctx, state, {
      enableAnalyser: false,
      enableRecorderDest: false,
      customSounds,
    });

    const blend = normalizeChordBlend(state.master.chordBlend);
    const barDur = secondsPerBar(state.harmony.bpm);
    const exportTotalBars = Math.max(1, Math.ceil(duration / barDur));
    const timeline = planTimelineEvents(startTime, duration, state, seed, 0, exportTotalBars);
    const sustainedWorlds = new Set<WorldId>([
      'puerto_nubes',
      'santuario_legado',
      'varadero_cosmico',
      'abismo_gigantes',
      'matriz_blanca',
    ]);

    for (const event of timeline.events) {
      const ch = state.channels[event.worldId];
      if (blend.enabled && blend.blendPercent > 0 && sustainedWorlds.has(event.worldId)) {
        const plan = computeChordBlendEnvelope(
          blend,
          ch.adsr.attack,
          ch.adsr.release,
          state.harmony.barsPerChord * 4,
          event.duration,
        );
        if (plan) {
          const isSub = event.worldId === 'abismo_gigantes';
          AmbientAudioEngine.triggerWorldVoice(
            graph,
            {
              ...event,
              duration: event.duration + (isSub ? Math.min(0.35, plan.overlapHoldSec) : plan.overlapHoldSec),
            },
            ch,
            undefined,
            {
              overrideAttackSec: plan.attackSec,
              overrideReleaseSec: isSub ? Math.min(plan.releaseSec, 1.8) : plan.releaseSec,
            },
          );
          continue;
        }
      }
      AmbientAudioEngine.triggerWorldVoice(graph, event, ch);
    }

    if (blend.enabled && blend.blendPercent > 0 && timeline.chords.length > 1) {
      for (let i = 1; i < timeline.chords.length; i++) {
        AmbientAudioEngine.triggerHarmonicBlendBridge(
          graph,
          state,
          timeline.chords[i - 1].midiNotes,
          timeline.chords[i].midiNotes,
          blend,
          timeline.chords[i].startTime,
        );
      }
    }

    // Also include enabled custom patches in offline renders!
    const roleMap = state.roleEnabled ?? createDefaultRoleEnabled();
    for (const patch of customSounds) {
      if (!patch.enabled || patch.mute || roleMap[patch.role] === false) continue;
      for (const cw of timeline.chords) {
        if (patch.role === 'arpegio' || patch.role === 'melodico') {
          const stepDur = Math.max(0.4, cw.duration / 4);
          for (let i = 0; i < 4; i++) {
            const note = cw.midiNotes[i % cw.midiNotes.length];
            AmbientAudioEngine.triggerCustomVoice(
              graph,
              patch,
              [note],
              cw.startTime + i * stepDur,
              stepDur * 1.4,
              0.6,
            );
          }
        } else {
          const plan = computeChordBlendEnvelope(
            blend,
            patch.adsr.attack,
            patch.adsr.release,
            (cw.barsLength ?? state.harmony.barsPerChord) * 4,
            cw.duration,
          );
          AmbientAudioEngine.triggerCustomVoice(
            graph,
            patch,
            cw.midiNotes,
            cw.startTime,
            plan ? cw.duration + plan.overlapHoldSec : cw.duration * 0.96,
            0.7,
            undefined,
            plan
              ? { overrideAttackSec: plan.attackSec, overrideReleaseSec: plan.releaseSec }
              : undefined,
          );
        }
      }
    }

    // Schedule Tension / Section master filter & reverb automation proportionally across the entire export
    const tension = state.harmony.tension;
    if (tension?.enabled && tension.sections.length > 0) {
      const baseLpf = Math.max(200, Math.min(20000, state.master.lowPassHz ?? 18000));
      const baseRevMix = state.reverb.mix * 0.72;
      const sampleBars = Math.min(exportTotalBars, 480);
      const stride = Math.max(1, Math.floor(exportTotalBars / sampleBars));

      graph.masterLpf.frequency.cancelScheduledValues(startTime);
      graph.reverbReturn.gain.cancelScheduledValues(startTime);

      const firstEval = evaluateTensionAtBar(
        tension,
        0,
        seed,
        state.harmony.randomBars,
        exportTotalBars,
      );
      const firstLpf = Math.max(480, Math.min(baseLpf, 480 + (baseLpf - 480) * firstEval.filterFactor));
      graph.masterLpf.frequency.setValueAtTime(firstLpf, startTime);
      graph.reverbReturn.gain.setValueAtTime(
        Math.min(0.95, baseRevMix * (1 + firstEval.reverbBoost)),
        startTime,
      );

      for (let b = stride; b <= exportTotalBars; b += stride) {
        const t = Math.min(startTime + duration, startTime + b * barDur);
        const ev = evaluateTensionAtBar(
          tension,
          Math.min(b, exportTotalBars - 1),
          seed,
          state.harmony.randomBars,
          exportTotalBars,
        );
        const targetLpf = Math.max(480, Math.min(baseLpf, 480 + (baseLpf - 480) * ev.filterFactor));
        const targetRev = Math.min(0.95, baseRevMix * (1 + ev.reverbBoost));
        graph.masterLpf.frequency.linearRampToValueAtTime(targetLpf, t);
        graph.reverbReturn.gain.linearRampToValueAtTime(targetRev, t);
      }
    }

    const targetVol = Math.max(0.0001, state.master.volume);
    const safeFadeIn = Math.max(0.05, Math.min(fadeInSec, duration * 0.45));
    let safeFadeOut = Math.max(0.05, Math.min(fadeOutSec, duration * 0.45));

    // Shape export ending according to Tension Ending Style when enabled
    const endingStyle = tension?.enabled ? tension.endingStyle : undefined;
    if (endingStyle === 'desvanecimiento_etereo') {
      safeFadeOut = Math.min(duration * 0.45, Math.max(safeFadeOut, Math.min(12, duration * 0.14)));
      const dryFadeStart = Math.max(startTime + safeFadeIn, startTime + duration - safeFadeOut * 1.15);
      const dryFadeEnd = Math.max(dryFadeStart + 0.2, startTime + duration - safeFadeOut * 0.28);
      graph.dryBus.gain.setValueAtTime(1.0, dryFadeStart);
      graph.dryBus.gain.exponentialRampToValueAtTime(0.0001, dryFadeEnd);
      graph.masterLpf.frequency.setValueAtTime(
        Math.max(400, state.master.lowPassHz ?? 18000),
        dryFadeStart,
      );
      graph.masterLpf.frequency.exponentialRampToValueAtTime(320, startTime + duration);
    } else if (endingStyle === 'final_intimo') {
      safeFadeOut = Math.min(duration * 0.45, Math.max(safeFadeOut, Math.min(10, duration * 0.12)));
    } else if (endingStyle === 'corte_con_cola') {
      // Notes already stopped cleanly in planTimelineEvents; keep tail open until very last 1.5s
      safeFadeOut = Math.min(safeFadeOut, Math.max(0.8, Math.min(2.2, duration * 0.08)));
    }

    const fadeOutStart = Math.max(startTime + safeFadeIn, startTime + duration - safeFadeOut);

    graph.masterGain.gain.cancelScheduledValues(startTime);
    graph.masterGain.gain.setValueAtTime(0.0001, startTime);
    graph.masterGain.gain.linearRampToValueAtTime(targetVol, startTime + safeFadeIn);
    graph.masterGain.gain.setValueAtTime(targetVol, fadeOutStart);
    graph.masterGain.gain.linearRampToValueAtTime(0.0001, startTime + duration);

    return graph;
  }

  /**
   * Starts real-time AudioContext playback with clean Fade-In and clock-accurate lookahead.
   */
  public async startLive(state?: StudioState, customSounds?: CustomSoundPatch[]): Promise<void> {
    if (state) this.currentState = state;
    if (customSounds) this.customSounds = customSounds;

    // Cancel any in-progress smooth stop teardown
    if (this.stopTeardownTimer !== null) {
      window.clearTimeout(this.stopTeardownTimer);
      this.stopTeardownTimer = null;
      this.isStopping = false;
      this.callbacks.onStoppingChange?.(false);
    }

    if (!this.liveCtx) {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.liveCtx = new AudioCtxCtor();
    }

    if (this.liveCtx.state === 'suspended') {
      await this.liveCtx.resume();
    }

    if (this.isPlaying && this.graph) {
      // Recover smoothly if user clicked Play mid-organic-stop
      const now = this.liveCtx.currentTime;
      this.graph.dryBus.gain.cancelScheduledValues(now);
      this.graph.dryBus.gain.setTargetAtTime(1.0, now, 0.14);
      this.graph.masterGain.gain.cancelScheduledValues(now);
      this.graph.masterGain.gain.setTargetAtTime(
        Math.max(0.0001, this.currentState.master.volume),
        now,
        0.15,
      );
      this.graph.masterLpf.frequency.cancelScheduledValues(now);
      this.graph.masterLpf.frequency.setTargetAtTime(
        Math.max(200, Math.min(20000, this.currentState.master.lowPassHz ?? 18000)),
        now,
        0.18,
      );
      if (this.liveConfig.mode === 'simple_pads') {
        this.simplePadNextSustainTime = now + 0.03;
      }
      if (this.schedulerTimer === null) {
        this.tickScheduler();
        this.schedulerTimer = window.setInterval(() => {
          this.tickScheduler();
        }, 50);
      }
      return;
    }

    this.graph = AmbientAudioEngine.buildGraph(this.liveCtx, this.currentState, {
      enableAnalyser: true,
      enableRecorderDest: true,
      customSounds: this.customSounds,
    });

    if (this.liveConfig.mode === 'simple_pads') {
      AmbientAudioEngine.applyStateToGraph(
        this.graph,
        this.currentState,
        this.customSounds,
        true,
        false,
        this.simplePadConfig.sourceId,
      );
    }

    const now = this.liveCtx.currentTime;
    const fadeIn = Math.max(0.2, Math.min(12, this.currentState.master.fadeInSec));
    this.graph.masterGain.gain.cancelScheduledValues(now);
    this.graph.masterGain.gain.setValueAtTime(0.0001, now);
    this.graph.masterGain.gain.linearRampToValueAtTime(
      Math.max(0.0001, this.currentState.master.volume),
      now + Math.min(fadeIn, 2.2),
    );

    this.playStartTime = now + 0.05;
    this.nextBarIndex = 0;
    this.lastReportedStudioChord = -1;

    // Reset Simple Pads sustain clock
    this.simplePadNextSustainTime = now + 0.04;
    this.simplePadPrevNotes = undefined;

    // Reset Live mode beat clock cleanly so Compás always starts at 1, Beat 1
    this.liveNextBarTime = now + 0.05;
    this.liveChordIndex = 0;
    this.liveBeatInChord = 0;
    this.liveGlobalBeatInBar = 0;
    this.livePrevUpperNotes = undefined;
    this.liveBaseBarCounter = 0;
    this.liveActiveBaseQuality = this.liveConfig.baseQuality;
    this.liveScheduledBars = [];
    this.liveLastScheduledChordIdx = -1;
    this.liveLastScheduledSectionIdx = -1;
    this.liveLastScheduledTotalChords = 1;
    this.liveLastScheduledChordBeats = 4;

    this.isPlaying = true;
    this.isStopping = false;
    this.callbacks.onPlayStateChange?.(true);
    this.callbacks.onStoppingChange?.(false);

    this.tickScheduler();
    this.schedulerTimer = window.setInterval(() => {
      this.tickScheduler();
    }, 50);
  }

  /**
   * Organic Stop (Ultra-Smooth Stop):
   * 1. Immediately stops scheduling new notes.
   * 2. Releases active voices with an extended natural release (no oscillator cuts).
   * 3. Simultaneously sweeps the Master Low-Pass Filter gently downward and fades the Dry Bus
   *    with a slow exponential curve (4s-6s, configurable).
   * 4. Lets wet Reverb & Delay tails breathe and decay naturally to silence before teardown.
   * Double-clicking Stop or pressing [Esc] triggers an emergency 0.4s stop.
   */
  public stopLive(overrideFadeSec?: number): void {
    if (!this.isPlaying && !this.isStopping) return;

    const requestedFade = overrideFadeSec ?? this.currentState.master.smoothStopSec ?? 4.5;
    const isEmergency = overrideFadeSec !== undefined && overrideFadeSec <= 0.55;
    const plan = computeOrganicStopPlan(
      requestedFade,
      this.currentState.reverb.decayTime,
      isEmergency,
    );

    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }

    if (this.irRebuildTimeout !== null) {
      window.clearTimeout(this.irRebuildTimeout);
      this.irRebuildTimeout = null;
    }

    if (this.stopTeardownTimer !== null) {
      window.clearTimeout(this.stopTeardownTimer);
      this.stopTeardownTimer = null;
    }

    this.isStopping = true;
    this.callbacks.onStoppingChange?.(true);

    if (this.liveCtx && this.graph) {
      const now = this.liveCtx.currentTime;

      // Step 2: Gently release active voice envelopes with extended natural release
      const voiceReleaseWindow = plan.isEmergency
        ? Math.max(0.14, plan.dryFadeSec * 0.85)
        : Math.max(2.2, plan.dryFadeSec * 0.85);
      for (const entry of this.graph.activeVoiceEnvelopes) {
        if (entry.endTime > now) {
          const curVal = Math.max(0.0002, entry.gain.gain.value);
          const relDur = plan.isEmergency
            ? voiceReleaseWindow
            : Math.min(plan.dryFadeSec, Math.max(voiceReleaseWindow, entry.releaseSec * 1.25));
          try {
            entry.gain.gain.cancelScheduledValues(now);
            entry.gain.gain.setValueAtTime(curVal, now);
            entry.gain.gain.exponentialRampToValueAtTime(0.0001, now + relDur);
          } catch {
            try {
              entry.gain.gain.linearRampToValueAtTime(0.0001, now + relDur);
            } catch {
              // ignore
            }
          }
        }
      }

      // Step 3A: Progressive smooth downward sweep on Master Low-Pass Filter
      const curLpf = Math.max(260, Math.min(20000, this.graph.masterLpf.frequency.value));
      try {
        this.graph.masterLpf.frequency.cancelScheduledValues(now);
        this.graph.masterLpf.frequency.setValueAtTime(curLpf, now);
        this.graph.masterLpf.frequency.exponentialRampToValueAtTime(
          plan.targetLpfHz,
          now + plan.lpfSweepSec,
        );
      } catch {
        this.graph.masterLpf.frequency.linearRampToValueAtTime(
          plan.targetLpfHz,
          now + plan.lpfSweepSec,
        );
      }

      // Step 3B: Slow exponential attenuation on Dry Bus (4s-6s) so wet Reverb/Delay tails breathe naturally
      const curDry = Math.max(0.0002, this.graph.dryBus.gain.value);
      try {
        this.graph.dryBus.gain.cancelScheduledValues(now);
        this.graph.dryBus.gain.setValueAtTime(curDry, now);
        this.graph.dryBus.gain.exponentialRampToValueAtTime(0.0001, now + plan.dryFadeSec);
      } catch {
        this.graph.dryBus.gain.linearRampToValueAtTime(0.0001, now + plan.dryFadeSec);
      }

      // Step 4: Let wet Reverb & Delay tails finish naturally, then apply a gentle final master floor fade
      const curMaster = Math.max(0.0002, this.graph.masterGain.gain.value);
      try {
        this.graph.masterGain.gain.cancelScheduledValues(now);
        this.graph.masterGain.gain.setValueAtTime(curMaster, now);
        if (plan.isEmergency) {
          this.graph.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + plan.dryFadeSec);
        } else {
          // Hold wet path open while dry fades, then finish wet tail smoothly to absolute silence
          const tailStart = now + plan.dryFadeSec * 0.72;
          this.graph.masterGain.gain.setValueAtTime(curMaster, tailStart);
          this.graph.masterGain.gain.exponentialRampToValueAtTime(
            0.0001,
            now + plan.totalTeardownSec - 0.05,
          );
        }
      } catch {
        this.graph.masterGain.gain.linearRampToValueAtTime(
          0.0001,
          now + plan.totalTeardownSec - 0.05,
        );
      }

      const oldGraph = this.graph;
      const teardownDelayMs = Math.round(plan.totalTeardownSec * 1000) + 120;

      this.stopTeardownTimer = window.setTimeout(() => {
        this.stopTeardownTimer = null;
        const nodesToStop = Array.from(this.activeNodes);
        this.activeNodes.clear();
        oldGraph.activeVoiceEnvelopes.clear();

        for (const node of nodesToStop) {
          try {
            node.stop();
            node.disconnect();
          } catch {
            // Node already ended
          }
        }
        for (const id of WORLD_ORDER) {
          try {
            oldGraph.channels[id].lfoOsc.stop();
          } catch {
            // ignore
          }
        }
        for (const strip of oldGraph.customChannels.values()) {
          try {
            strip.lfoOsc.stop();
          } catch {
            // ignore
          }
        }

        if (this.graph === oldGraph) {
          this.graph = null;
        }
        this.isPlaying = false;
        this.isStopping = false;
        this.liveScheduledBars = [];
        this.liveChordIndex = 0;
        this.liveBeatInChord = 0;
        this.liveGlobalBeatInBar = 0;
        this.liveLastScheduledChordIdx = -1;
        this.liveLastScheduledSectionIdx = -1;
        this.liveLastScheduledChordBeats = 4;
        this.callbacks.onStoppingChange?.(false);
        this.callbacks.onPlayStateChange?.(false);
        this.emitLiveTelemetrySnapshot();

        if (!this.isPlaying && this.liveCtx && this.liveCtx.state === 'running') {
          this.liveCtx.suspend().catch(() => {});
        }
      }, teardownDelayMs);
    } else {
      this.isPlaying = false;
      this.isStopping = false;
      this.liveScheduledBars = [];
      this.liveChordIndex = 0;
      this.liveBeatInChord = 0;
      this.liveGlobalBeatInBar = 0;
      this.callbacks.onStoppingChange?.(false);
      this.callbacks.onPlayStateChange?.(false);
      this.emitLiveTelemetrySnapshot();
    }
  }

  /**
   * Updates real-time Studio parameters and custom sound channels without clicks.
   */
  public updateState(nextState: StudioState, customSounds?: CustomSoundPatch[]): void {
    const prevState = this.currentState;
    this.currentState = nextState;
    if (customSounds) {
      this.customSounds = customSounds;
    }

    if (!this.graph || !this.isPlaying) return;

    AmbientAudioEngine.applyStateToGraph(
      this.graph,
      nextState,
      this.customSounds,
      false,
      this.isStopping,
      this.liveConfig.mode === 'simple_pads' ? this.simplePadConfig.sourceId : null,
    );

    const nextSig = `${nextState.reverb.decayTime.toFixed(1)}_${Math.round(nextState.reverb.tone / 100)}`;
    if (nextSig !== this.graph.irSignature) {
      if (this.irRebuildTimeout !== null) {
        window.clearTimeout(this.irRebuildTimeout);
      }
      const targetGraph = this.graph;
      this.irRebuildTimeout = window.setTimeout(() => {
        if (this.graph === targetGraph && this.liveCtx) {
          targetGraph.irSignature = AmbientAudioEngine.populateConvolverIR(
            this.liveCtx,
            targetGraph.convolver,
            this.currentState.reverb.decayTime,
            this.currentState.reverb.tone,
          );
        }
      }, 150);
    }

    // Fluid BPM update (Tap Tempo or Tempo Slider) without clicks or restarts
    if (prevState.harmony.bpm !== nextState.harmony.bpm && this.liveCtx) {
      const now = this.liveCtx.currentTime;
      const oldBarDur = secondsPerBar(prevState.harmony.bpm);
      const newBarDur = secondsPerBar(nextState.harmony.bpm);
      const elapsed = Math.max(0, now - this.playStartTime);
      const barFraction = (elapsed % oldBarDur) / oldBarDur;
      this.playStartTime = now - (this.nextBarIndex - 1 + barFraction) * newBarDur;

      // Also adjust active Live beat segment smoothly so phase stays locked at the new BPM
      const activeBar = selectActiveScheduledBar(this.liveScheduledBars, now);
      if (activeBar && activeBar.endTime > now) {
        const oldDur = Math.max(0.08, activeBar.endTime - activeBar.startTime);
        const segBeats = activeBar.segmentBeats ?? getBeatsPerBar(this.liveConfig.song.timeSignature);
        const newSegDur = (60 / Math.max(40, Math.min(160, nextState.harmony.bpm))) * segBeats;
        const frac = Math.max(0, Math.min(0.99, (now - activeBar.startTime) / oldDur));
        const newStart = now - frac * newSegDur;
        activeBar.startTime = newStart;
        activeBar.endTime = newStart + newSegDur;
        this.liveNextBarTime = activeBar.endTime;
        // Trim any future lookahead segments so they re-schedule at the new BPM
        this.liveScheduledBars = this.liveScheduledBars.filter((b) => b === activeBar);
      }
    }
  }

  /**
   * Configures Live Worship / Performance mode (song, section looping, BASE drone mode).
   * Supports immediate smooth crossfade when switching BASE quality (Natural / Sus2 / Sus4)
   * and live key transposition without resetting the active section/chord cursor.
   */
  public updateLiveConfig(patch: Partial<LivePerformanceConfig>): void {
    const prev = this.liveConfig;
    this.liveConfig = { ...prev, ...patch };

    // Handle transitions between Studio / Live / Simple Pads smoothly while playing
    if (patch.mode && patch.mode !== prev.mode && this.isPlaying && this.liveCtx && this.graph) {
      const now = this.liveCtx.currentTime;
      AmbientAudioEngine.applyStateToGraph(
        this.graph,
        this.currentState,
        this.customSounds,
        false,
        this.isStopping,
        patch.mode === 'simple_pads' ? this.simplePadConfig.sourceId : null,
      );

      if (patch.mode === 'live') {
        this.liveNextBarTime = now + 0.05;
        this.liveScheduledBars = [];
        this.liveBeatInChord = 0;
        this.liveGlobalBeatInBar = 0;
        this.liveLastScheduledChordIdx = -1;
        this.liveLastScheduledSectionIdx = -1;
      } else if (patch.mode === 'simple_pads') {
        this.simplePadNextSustainTime = now + 0.04;
        this.crossfadeSimplePadNow();
      }
    }

    if (patch.song && patch.song !== prev.song) {
      const sameStructure =
        patch.song.title === prev.song.title &&
        patch.song.timeSignature === prev.song.timeSignature &&
        patch.song.sections.length === prev.song.sections.length &&
        patch.song.sections.every((sec, idx) => {
          const prevSec = prev.song.sections[idx];
          if (!prevSec || sec.chords.length !== prevSec.chords.length) return false;
          return sec.chords.every(
            (c, cIdx) => Math.abs(c.beats - (prevSec.chords[cIdx]?.beats ?? -1)) < 0.001,
          );
        });

      if (!sameStructure) {
        this.liveSectionIndex = 0;
        this.liveQueuedSectionIndex = null;
        this.liveChordIndex = 0;
        this.liveBeatInChord = 0;
        this.liveGlobalBeatInBar = 0;
        this.livePrevUpperNotes = undefined;
        this.liveScheduledBars = [];
        this.liveLastScheduledChordIdx = -1;
        this.liveLastScheduledSectionIdx = -1;
        if (this.isPlaying && this.liveCtx) {
          this.liveNextBarTime = this.liveCtx.currentTime + 0.04;
        }
      } else {
        // Live key transposition: refresh chord symbols on active scheduled segments in-place
        for (const bar of this.liveScheduledBars) {
          const sec = patch.song.sections[bar.sectionIndex];
          if (sec) {
            const curEntry = sec.chords[bar.chordIndex % sec.chords.length];
            bar.currentChordSymbol = curEntry?.chord ?? patch.song.key;
            const nextIdx = (bar.chordIndex + 1) % sec.chords.length;
            let nextEntry = sec.chords[nextIdx];
            if (
              !this.liveConfig.loopSection &&
              bar.chordIndex === sec.chords.length - 1 &&
              patch.song.sections.length > 1
            ) {
              const nextSec = patch.song.sections[(bar.sectionIndex + 1) % patch.song.sections.length];
              if (nextSec?.chords[0]) nextEntry = nextSec.chords[0];
            }
            bar.nextChordSymbol = nextEntry?.chord ?? bar.currentChordSymbol;
          }
          if (bar.isBase) {
            const baseV = buildBaseDroneVoicing(patch.song.key, bar.baseQuality);
            bar.baseLabel = baseV.label;
            bar.currentChordSymbol = baseV.label;
          }
        }
        // If BASE mode is actively playing while key changes, crossfade immediately into new tonic!
        if (
          this.isPlaying &&
          !this.isStopping &&
          this.liveConfig.mode === 'live' &&
          this.liveConfig.baseActive &&
          this.liveCtx
        ) {
          this.triggerBaseDroneBar(this.liveCtx.currentTime + 0.03, 5.2, this.liveActiveBaseQuality);
        }
      }
    }

    if (patch.baseQuality && patch.baseQuality !== prev.baseQuality) {
      this.liveActiveBaseQuality = patch.baseQuality;
      if (this.isPlaying && !this.isStopping && this.liveConfig.mode === 'live' && this.liveConfig.baseActive) {
        this.triggerBaseDroneBar(this.liveCtx!.currentTime + 0.03, 5.2, patch.baseQuality);
      }
    }

    if (patch.baseActive !== undefined && patch.baseActive !== prev.baseActive) {
      this.liveBaseBarCounter = 0;
      this.liveActiveBaseQuality = this.liveConfig.baseQuality;
      if (patch.baseActive && this.isPlaying && !this.isStopping && this.liveConfig.mode === 'live') {
        this.triggerBaseDroneBar(this.liveCtx!.currentTime + 0.03, 5.2, this.liveActiveBaseQuality);
      }
    }
  }

  /**
   * Configures "Pads Simples" (minimalist single-pad stage mode).
   * Switching source, Major/Minor key, or alteration triggers an immediate ultra-smooth
   * voice-led crossfade in mid-register without clicks or gaps.
   */
  public updateSimplePadConfig(patch: Partial<SimplePadConfig>): void {
    const prev = this.simplePadConfig;
    this.simplePadConfig = { ...prev, ...patch };
    const changed =
      prev.sourceId !== this.simplePadConfig.sourceId ||
      prev.rootNote !== this.simplePadConfig.rootNote ||
      prev.isMinor !== this.simplePadConfig.isMinor ||
      prev.alteration !== this.simplePadConfig.alteration;

    if (!changed) return;

    if (this.graph && this.isPlaying && this.liveConfig.mode === 'simple_pads') {
      if (prev.sourceId !== this.simplePadConfig.sourceId) {
        AmbientAudioEngine.applyStateToGraph(
          this.graph,
          this.currentState,
          this.customSounds,
          false,
          this.isStopping,
          this.simplePadConfig.sourceId,
        );
      }
      if (!this.isStopping) {
        this.crossfadeSimplePadNow();
      }
    }
  }

  private crossfadeSimplePadNow(): void {
    if (!this.liveCtx || !this.graph || this.isStopping) return;
    const now = this.liveCtx.currentTime;

    // Gracefully crossfade out previous Simple Pad voices over ~2.2s
    for (const entry of this.graph.activeVoiceEnvelopes) {
      if (entry.isSimplePad && entry.endTime > now) {
        const curVal = Math.max(0.0002, entry.gain.gain.value);
        try {
          entry.gain.gain.cancelScheduledValues(now);
          entry.gain.gain.setValueAtTime(curVal, now);
          entry.gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
          entry.endTime = now + 2.2;
        } catch {
          // ignore
        }
      }
    }

    const startAt = now + 0.03;
    this.triggerSimplePadCycle(startAt, 7.6, 1.35, 3.4);
    this.simplePadNextSustainTime = startAt + 4.8;
  }

  private scheduleSimplePadsLookahead(): void {
    if (!this.liveCtx || !this.graph) return;
    const now = this.liveCtx.currentTime;
    if (this.simplePadNextSustainTime < now + 0.6) {
      const startAt = Math.max(now + 0.03, this.simplePadNextSustainTime);
      this.triggerSimplePadCycle(startAt, 7.8, 2.0, 3.8);
      this.simplePadNextSustainTime = startAt + 4.8;
    }
  }

  private triggerSimplePadCycle(
    start: number,
    duration: number,
    attackSec: number,
    releaseSec: number,
  ): void {
    if (!this.graph) return;
    const voicing = buildSimplePadVoicing(
      this.simplePadConfig.rootNote,
      this.simplePadConfig.isMinor,
      this.simplePadConfig.alteration,
      this.simplePadPrevNotes,
    );
    this.simplePadPrevNotes = voicing.upperNotes;
    const allNotes = [voicing.bassMidi, ...voicing.upperNotes];

    const track = (node: AudioScheduledSourceNode) => {
      this.activeNodes.add(node);
      node.onended = () => this.activeNodes.delete(node);
    };

    const sourceId = this.simplePadConfig.sourceId;
    if (sourceId.startsWith('custom:')) {
      const customId = sourceId.slice('custom:'.length);
      const patch = this.customSounds.find((p) => p.id === customId);
      if (patch) {
        AmbientAudioEngine.triggerCustomVoice(
          this.graph,
          patch,
          allNotes,
          start,
          duration,
          0.74,
          track,
          {
            overrideAttackSec: attackSec,
            overrideReleaseSec: releaseSec,
            isSimplePad: true,
          },
        );
        return;
      }
    }

    const worldId = (sourceId.startsWith('world:') ? sourceId.slice('world:'.length) : 'puerto_nubes') as WorldId;
    const ch = this.currentState.channels[worldId] ?? this.currentState.channels.puerto_nubes;
    const effectiveWorldId = this.currentState.channels[worldId] ? worldId : 'puerto_nubes';

    AmbientAudioEngine.triggerWorldVoice(
      this.graph,
      {
        worldId: effectiveWorldId,
        time: start,
        duration,
        midi: voicing.bassMidi,
        extraNotes: voicing.upperNotes,
        velocity: 0.72,
        chordIndex: 0,
        isAccent: true,
      },
      ch,
      track,
      {
        overrideAttackSec: attackSec,
        overrideReleaseSec: releaseSec,
        isSimplePad: true,
      },
    );
  }

  /**
   * Queues a jump to another song section; transitions cleanly at the end of the current
   * global bar (or end of a split-bar chord finishing a section) so it never enters off-beat.
   */
  public queueLiveSection(sectionIndex: number): void {
    const total = this.liveConfig.song.sections.length;
    if (sectionIndex < 0 || sectionIndex >= total) return;

    if (!this.isPlaying || this.liveConfig.mode !== 'live') {
      this.liveSectionIndex = sectionIndex;
      this.liveQueuedSectionIndex = null;
      this.liveChordIndex = 0;
      this.liveBeatInChord = 0;
      this.liveGlobalBeatInBar = 0;
      this.liveScheduledBars = [];
      this.emitLiveTelemetrySnapshot();
      return;
    }

    this.liveQueuedSectionIndex = sectionIndex;
    this.emitLiveTelemetrySnapshot();
  }

  public getLiveTelemetrySnapshot(): LiveStageTelemetry {
    const song = this.liveConfig.song;
    const sections = song.sections;
    const beatsPerBar = getBeatsPerBar(song.timeSignature);
    const now = this.liveCtx?.currentTime ?? 0;

    // When playing, read strictly from the currently audible scheduled segment (never lookahead!)
    const activeBar = this.isPlaying
      ? selectActiveScheduledBar(this.liveScheduledBars, now)
      : null;

    if (activeBar) {
      const segDur = Math.max(0.08, activeBar.endTime - activeBar.startTime);
      const segBeats = activeBar.segmentBeats ?? beatsPerBar;
      const elapsedInSeg = Math.max(0, now - activeBar.startTime);
      const segFrac = Math.max(0, Math.min(0.999, elapsedInSeg / segDur));
      const elapsedBeatsInSeg = segFrac * segBeats;

      const globalBeatFloat = (activeBar.globalBeatInBar ?? 0) + elapsedBeatsInSeg;
      const beatInBar = Math.min(beatsPerBar, Math.floor(globalBeatFloat % beatsPerBar) + 1);
      const beatProgress = Math.max(0, Math.min(0.999, (globalBeatFloat % beatsPerBar) / beatsPerBar));

      const chordBeats = activeBar.chordBeats ?? activeBar.barsPerChord * beatsPerBar;
      const sectionDefaultBeats =
        activeBar.sectionDefaultBeats ?? activeBar.barsPerChord * beatsPerBar;
      const elapsedBeatsInChord = (activeBar.beatOffsetInChord ?? 0) + elapsedBeatsInSeg;
      const displayMetrics = computeDisplayBeatMetrics(
        activeBar.isBase ? beatsPerBar : chordBeats,
        beatsPerBar,
        activeBar.isBase ? globalBeatFloat % beatsPerBar : elapsedBeatsInChord,
      );

      const baseVoicing = buildBaseDroneVoicing(song.key, this.liveActiveBaseQuality);

      let nextSymbol = activeBar.nextChordSymbol;
      let nextChordBeats = activeBar.nextChordBeats ?? sectionDefaultBeats;
      let nextSectionDefaultBeats = activeBar.nextSectionDefaultBeats ?? sectionDefaultBeats;

      if (this.liveQueuedSectionIndex !== null && sections[this.liveQueuedSectionIndex]) {
        const qSec = sections[this.liveQueuedSectionIndex];
        const qFirst = qSec.chords[0];
        if (qFirst) {
          nextSymbol = qFirst.chord;
          nextChordBeats = qFirst.beats;
          nextSectionDefaultBeats = getSectionDefaultBeats(qSec, song.timeSignature);
        }
      }

      return {
        sectionIndex: activeBar.sectionIndex,
        queuedSectionIndex: this.liveQueuedSectionIndex,
        chordIndex: activeBar.chordIndex,
        totalChordsInSection: activeBar.totalChordsInSection,
        currentChordSymbol: this.liveConfig.baseActive
          ? baseVoicing.label
          : activeBar.currentChordSymbol,
        nextChordSymbol: this.liveConfig.baseActive
          ? this.liveConfig.baseAutoCycle
            ? `Ciclo (${BASE_AUTO_CYCLE_ORDER[(BASE_AUTO_CYCLE_ORDER.indexOf(this.liveActiveBaseQuality) + 1) % BASE_AUTO_CYCLE_ORDER.length].toUpperCase()})`
            : 'Pedal sostenido'
          : nextSymbol,
        beatInBar,
        beatsPerBar,
        barInChord: activeBar.barInChord + 1,
        barsPerChord: Math.max(1, Math.ceil(chordBeats / beatsPerBar)),
        chordBeats,
        sectionDefaultBeats,
        beatInChord: displayMetrics.beatInChord,
        displayBeatCount: displayMetrics.displayBeatCount,
        displayBeatIndex: displayMetrics.displayBeatIndex,
        chordProgress: displayMetrics.chordProgress,
        nextChordBeats,
        nextSectionDefaultBeats,
        beatProgress,
        baseActive: this.liveConfig.baseActive,
        baseQuality: this.liveActiveBaseQuality,
        baseLabel: baseVoicing.label,
      };
    }

    // Stopped / static telemetry
    const secIdx = Math.min(this.liveSectionIndex, Math.max(0, sections.length - 1));
    const section = sections[secIdx] ?? EXAMPLE_LIVE_SONG.sections[0];
    const chords = section.chords;
    const cIdx = Math.min(this.liveChordIndex, Math.max(0, chords.length - 1));
    const sectionDefaultBeats = getSectionDefaultBeats(section, song.timeSignature);
    const currentEntry = chords[cIdx] ?? { chord: song.key, beats: sectionDefaultBeats };

    let nextEntry = chords[(cIdx + 1) % chords.length] ?? currentEntry;
    let nextSectionDefaultBeats = sectionDefaultBeats;

    if (this.liveQueuedSectionIndex !== null && sections[this.liveQueuedSectionIndex]) {
      const qSec = sections[this.liveQueuedSectionIndex];
      if (qSec.chords[0]) {
        nextEntry = qSec.chords[0];
        nextSectionDefaultBeats = getSectionDefaultBeats(qSec, song.timeSignature);
      }
    } else if (!this.liveConfig.loopSection && cIdx === chords.length - 1 && sections.length > 1) {
      const nextSec = sections[(secIdx + 1) % sections.length];
      if (nextSec?.chords[0]) {
        nextEntry = nextSec.chords[0];
        nextSectionDefaultBeats = getSectionDefaultBeats(nextSec, song.timeSignature);
      }
    }

    const displayMetrics = computeDisplayBeatMetrics(
      this.liveConfig.baseActive ? beatsPerBar : currentEntry.beats,
      beatsPerBar,
      0,
    );
    const baseVoicing = buildBaseDroneVoicing(song.key, this.liveActiveBaseQuality);

    return {
      sectionIndex: secIdx,
      queuedSectionIndex: this.liveQueuedSectionIndex,
      chordIndex: cIdx,
      totalChordsInSection: chords.length,
      currentChordSymbol: this.liveConfig.baseActive ? baseVoicing.label : currentEntry.chord,
      nextChordSymbol: this.liveConfig.baseActive
        ? this.liveConfig.baseAutoCycle
          ? `Ciclo (${BASE_AUTO_CYCLE_ORDER[(BASE_AUTO_CYCLE_ORDER.indexOf(this.liveActiveBaseQuality) + 1) % BASE_AUTO_CYCLE_ORDER.length].toUpperCase()})`
          : 'Pedal sostenido'
        : nextEntry.chord,
      beatInBar: 1,
      beatsPerBar,
      barInChord: 1,
      barsPerChord: Math.max(1, Math.ceil(currentEntry.beats / beatsPerBar)),
      chordBeats: currentEntry.beats,
      sectionDefaultBeats,
      beatInChord: 1,
      displayBeatCount: displayMetrics.displayBeatCount,
      displayBeatIndex: 1,
      chordProgress: 0,
      nextChordBeats: nextEntry.beats,
      nextSectionDefaultBeats,
      beatProgress: 0,
      baseActive: this.liveConfig.baseActive,
      baseQuality: this.liveActiveBaseQuality,
      baseLabel: baseVoicing.label,
    };
  }

  private emitLiveTelemetrySnapshot(): void {
    this.callbacks.onLiveTelemetry?.(this.getLiveTelemetrySnapshot());
  }

  private tickScheduler(): void {
    if (!this.isPlaying || this.isStopping || !this.liveCtx || !this.graph) return;

    if (this.liveConfig.mode === 'live') {
      this.scheduleLivePerformanceLookahead();
    } else if (this.liveConfig.mode === 'simple_pads') {
      this.scheduleSimplePadsLookahead();
    } else {
      this.scheduleStudioLookahead();
    }
  }

  private scheduleStudioLookahead(): void {
    if (!this.liveCtx || !this.graph) return;

    const now = this.liveCtx.currentTime;
    const barDur = secondsPerBar(this.currentState.harmony.bpm);
    const elapsed = Math.max(0, now - this.playStartTime);

    const currentBar = Math.floor(elapsed / barDur);
    const steps = getActiveChordSteps(this.currentState.harmony);
    const curMapping = resolveBarToProgressionStep(this.currentState.harmony, currentBar);
    const chordIdx = curMapping.stepIndex;
    const activeStep = steps[chordIdx];
    const tensionNow = evaluateTensionAtBar(
      this.currentState.harmony.tension,
      currentBar,
      this.currentState.harmony.seed,
      this.currentState.harmony.randomBars,
    );
    const effectiveStep =
      tensionNow.active && tensionNow.forceTonicChord ? { ...activeStep, degree: 0 } : activeStep;

    const voicing = buildChordVoicing(
      this.currentState.harmony.rootNote,
      this.currentState.harmony.scale,
      effectiveStep,
      3,
    );

    // Smooth live Tension automation on Master LPF & Reverb Return when Tension Structure is enabled
    if (tensionNow.active && !this.isStopping) {
      const baseLpf = Math.max(200, Math.min(20000, this.currentState.master.lowPassHz ?? 18000));
      const modulatedLpf = Math.max(480, Math.min(baseLpf, 480 + (baseLpf - 480) * tensionNow.filterFactor));
      this.graph.masterLpf.frequency.setTargetAtTime(modulatedLpf, now, 0.45);
      const baseRev = this.currentState.reverb.mix * 0.72;
      this.graph.reverbReturn.gain.setTargetAtTime(
        Math.min(0.95, baseRev * (1 + tensionNow.reverbBoost)),
        now,
        0.5,
      );
    }

    if (this.lastReportedStudioChord !== -1 && chordIdx !== this.lastReportedStudioChord) {
      this.callbacks.onChordBoundary?.(
        this.lastReportedStudioChord,
        chordIdx,
        steps.length,
        false,
        {
          prevChordBeats: curMapping.barsLength * 4,
          prevSectionIndex: 0,
          nextSectionIndex: 0,
        },
      );
    }
    this.lastReportedStudioChord = chordIdx;

    this.callbacks.onChordChange?.({
      chordIndex: chordIdx,
      totalChords: steps.length,
      barIndex: currentBar,
      symbol: voicing.symbol,
      roman: voicing.roman,
      elapsedSec: elapsed,
      currentChordBars: curMapping.barsLength,
      tensionLabel: tensionNow.active ? tensionNow.label : undefined,
      tensionIntensity: tensionNow.active ? tensionNow.energy : undefined,
    });

    const lookaheadSec = Math.max(0.35, barDur * 0.35);
    const blend = normalizeChordBlend(this.currentState.master.chordBlend);
    const sustainedWorlds = new Set<WorldId>([
      'puerto_nubes',
      'santuario_legado',
      'varadero_cosmico',
      'abismo_gigantes',
      'matriz_blanca',
    ]);

    while (this.playStartTime + this.nextBarIndex * barDur < now + lookaheadSec) {
      const barStartTime = this.playStartTime + this.nextBarIndex * barDur;
      const barMapping = resolveBarToProgressionStep(this.currentState.harmony, this.nextBarIndex);
      const barTension = evaluateTensionAtBar(
        this.currentState.harmony.tension,
        this.nextBarIndex,
        this.currentState.harmony.seed,
        this.currentState.harmony.randomBars,
      );
      const timeline = planTimelineEvents(
        barStartTime,
        barDur,
        this.currentState,
        this.currentState.harmony.seed,
        this.nextBarIndex,
      );

      for (const ev of timeline.events) {
        if (ev.time >= barStartTime - 0.005 && ev.time < barStartTime + barDur - 0.005) {
          const ch = this.currentState.channels[ev.worldId];
          const plan =
            blend.enabled && blend.blendPercent > 0 && sustainedWorlds.has(ev.worldId)
              ? computeChordBlendEnvelope(
                  blend,
                  ch.adsr.attack,
                  ch.adsr.release,
                  barMapping.barsLength * 4,
                  ev.duration,
                )
              : null;
          const isSub = ev.worldId === 'abismo_gigantes';
          AmbientAudioEngine.triggerWorldVoice(
            this.graph,
            plan
              ? {
                  ...ev,
                  duration:
                    ev.duration + (isSub ? Math.min(0.35, plan.overlapHoldSec) : plan.overlapHoldSec),
                }
              : ev,
            ch,
            (node) => {
              this.activeNodes.add(node);
              node.onended = () => this.activeNodes.delete(node);
            },
            plan
              ? {
                  overrideAttackSec: plan.attackSec,
                  overrideReleaseSec: isSub ? Math.min(plan.releaseSec, 1.8) : plan.releaseSec,
                }
              : undefined,
          );
        }
      }

      // Trigger custom sound patches & optional harmonic chord blend bridge in Studio mode
      if (!barTension.suppressNewNotes) {
        const barStep =
          barTension.active && barTension.forceTonicChord
            ? { ...steps[barMapping.stepIndex], degree: 0 }
            : steps[barMapping.stepIndex];
        const barVoicing = buildChordVoicing(
          this.currentState.harmony.rootNote,
          this.currentState.harmony.scale,
          barStep,
          3,
        );
        if (blend.enabled && blend.blendPercent > 0 && this.nextBarIndex > 0 && barMapping.isChordDownbeat) {
          const prevMapping = resolveBarToProgressionStep(this.currentState.harmony, this.nextBarIndex - 1);
          const prevVoicing = buildChordVoicing(
            this.currentState.harmony.rootNote,
            this.currentState.harmony.scale,
            steps[prevMapping.stepIndex],
            3,
          );
          AmbientAudioEngine.triggerHarmonicBlendBridge(
            this.graph,
            this.currentState,
            prevVoicing.midiNotes,
            barVoicing.midiNotes,
            blend,
            barStartTime,
            (node) => {
              this.activeNodes.add(node);
              node.onended = () => this.activeNodes.delete(node);
            },
          );
        }
        this.scheduleCustomPatchesForBar(
          barStartTime,
          barDur,
          barDur * barMapping.barsLength,
          barVoicing.midiNotes,
          barMapping.isChordDownbeat,
          barMapping.barsLength * 4,
        );
      }

      this.nextBarIndex += 1;
    }
  }

  private scheduleLivePerformanceLookahead(): void {
    if (!this.liveCtx || !this.graph) return;

    const now = this.liveCtx.currentTime;
    const song = this.liveConfig.song;
    const beatsPerBar = getBeatsPerBar(song.timeSignature);
    const beatDur = 60 / Math.max(40, Math.min(160, this.currentState.harmony.bpm));
    const barDur = beatDur * beatsPerBar;

    // Tight beat-aware lookahead so short 1-beat or 2-beat chords and queued sections respond accurately
    const lookaheadSec = Math.max(0.18, beatDur * 0.35);
    while (this.liveNextBarTime < now + lookaheadSec) {
      const segStart = this.liveNextBarTime;

      if (this.liveConfig.baseActive) {
        const barEnd = segStart + barDur;
        if (
          this.liveConfig.baseAutoCycle &&
          this.liveBaseBarCounter > 0 &&
          this.liveBaseBarCounter % 4 === 0
        ) {
          const nextIdx =
            (BASE_AUTO_CYCLE_ORDER.indexOf(this.liveActiveBaseQuality) + 1) %
            BASE_AUTO_CYCLE_ORDER.length;
          this.liveActiveBaseQuality = BASE_AUTO_CYCLE_ORDER[nextIdx];
        }
        if (this.liveBaseBarCounter % 2 === 0) {
          this.triggerBaseDroneBar(segStart, barDur * 2.25, this.liveActiveBaseQuality);
        }
        const baseVoicing = buildBaseDroneVoicing(song.key, this.liveActiveBaseQuality);
        this.liveScheduledBars.push({
          startTime: segStart,
          endTime: barEnd,
          sectionIndex: this.liveSectionIndex,
          chordIndex: this.liveChordIndex,
          barInChord: 0,
          barsPerChord: 1,
          beatOffsetInChord: 0,
          segmentBeats: beatsPerBar,
          chordBeats: beatsPerBar,
          sectionDefaultBeats: beatsPerBar,
          nextChordBeats: beatsPerBar,
          nextSectionDefaultBeats: beatsPerBar,
          globalBeatInBar: 0,
          beatsPerBar,
          totalChordsInSection: 1,
          currentChordSymbol: baseVoicing.label,
          nextChordSymbol: 'Pedal sostenido',
          sectionName: 'BASE',
          isBase: true,
          baseQuality: this.liveActiveBaseQuality,
          baseLabel: baseVoicing.label,
          boundaryEmitted: true,
        });
        this.liveBaseBarCounter += 1;
        this.liveGlobalBeatInBar = 0;
        this.liveNextBarTime = barEnd;
        continue;
      }

      const sections = song.sections;
      let sectionChanged = false;

      // Quantize queued section transitions cleanly to the end of the global bar
      // (or chord boundary after a split-bar section finishes) so it never enters off-beat
      if (this.liveQueuedSectionIndex !== null && this.liveGlobalBeatInBar < 0.001) {
        this.liveSectionIndex = this.liveQueuedSectionIndex;
        this.liveQueuedSectionIndex = null;
        this.liveChordIndex = 0;
        this.liveBeatInChord = 0;
        this.liveGlobalBeatInBar = 0;
        sectionChanged = true;
      }

      const activeSecIdx = Math.min(this.liveSectionIndex, Math.max(0, sections.length - 1));
      const section = sections[activeSecIdx] ?? sections[0];
      const chords = section.chords;
      const activeChordIdx = this.liveChordIndex % chords.length;
      const sectionDefaultBeats = getSectionDefaultBeats(section, song.timeSignature);
      const chordEntry = chords[activeChordIdx] ?? { chord: song.key, beats: sectionDefaultBeats };
      const chordBeats = Math.max(0.25, chordEntry.beats);

      const beatOffsetInChord = this.liveBeatInChord;
      const globalBeatInBar = this.liveGlobalBeatInBar;
      const remainingInChord = Math.max(0.25, chordBeats - beatOffsetInChord);
      const remainingInBar = Math.max(0.25, beatsPerBar - globalBeatInBar);

      // Slice cleanly at the earlier of: chord end OR global bar end
      const segmentBeats = Number(Math.min(remainingInChord, remainingInBar).toFixed(4));
      const segDur = segmentBeats * beatDur;
      const segEnd = segStart + segDur;
      const chordDuration = chordBeats * beatDur;
      const isChordDownbeat = beatOffsetInChord < 0.001;
      const activeBarInChord = Math.floor((beatOffsetInChord + 0.001) / beatsPerBar);

      const parsed = parseAmericanChord(chordEntry.chord);
      const prevUpperForBlend = this.livePrevUpperNotes ? [...this.livePrevUpperNotes] : undefined;
      const voiced = voiceLeadChord(parsed, this.livePrevUpperNotes, 60);
      if (isChordDownbeat) {
        this.livePrevUpperNotes = voiced.upperNotes;
      }

      // Determine upcoming chord & duration for Stage Next Chord card
      let nextEntry = chords[(activeChordIdx + 1) % chords.length] ?? chordEntry;
      let nextSectionDefaultBeats = sectionDefaultBeats;
      if (!this.liveConfig.loopSection && activeChordIdx === chords.length - 1 && sections.length > 1) {
        const nextSec = sections[(activeSecIdx + 1) % sections.length];
        if (nextSec?.chords[0]) {
          nextEntry = nextSec.chords[0];
          nextSectionDefaultBeats = getSectionDefaultBeats(nextSec, song.timeSignature);
        }
      }

      // Schedule lush voice-led voices with optional Smooth Chord Blend OR rigid structured changes
      this.scheduleLiveChordVoices(
        segStart,
        segDur,
        chordDuration,
        beatDur,
        voiced.bassMidi,
        voiced.upperNotes,
        isChordDownbeat,
        chordBeats,
        segmentBeats,
        globalBeatInBar,
        beatsPerBar,
        prevUpperForBlend,
      );

      // Detect chord or section boundary (supports multi-chord AND 1-chord sections)
      const isNewChordBoundary =
        this.liveLastScheduledChordIdx !== -1 &&
        (isChordDownbeat ||
          activeChordIdx !== this.liveLastScheduledChordIdx ||
          activeSecIdx !== this.liveLastScheduledSectionIdx ||
          sectionChanged);

      const baseVoicing = buildBaseDroneVoicing(song.key, this.liveActiveBaseQuality);
      this.liveScheduledBars.push({
        startTime: segStart,
        endTime: segEnd,
        sectionIndex: activeSecIdx,
        chordIndex: activeChordIdx,
        barInChord: activeBarInChord,
        barsPerChord: Math.max(1, Math.ceil(chordBeats / beatsPerBar)),
        beatOffsetInChord,
        segmentBeats,
        chordBeats,
        sectionDefaultBeats,
        nextChordBeats: nextEntry.beats,
        nextSectionDefaultBeats,
        globalBeatInBar,
        beatsPerBar,
        totalChordsInSection: chords.length,
        currentChordSymbol: chordEntry.chord,
        nextChordSymbol: nextEntry.chord,
        sectionName: section.name,
        isBase: false,
        baseQuality: this.liveActiveBaseQuality,
        baseLabel: baseVoicing.label,
        chordBoundary: isNewChordBoundary
          ? {
              prevChordIdx: this.liveLastScheduledChordIdx,
              nextChordIdx: activeChordIdx,
              prevTotalChords: this.liveLastScheduledTotalChords,
              sectionChanged: sectionChanged || activeSecIdx !== this.liveLastScheduledSectionIdx,
              prevChordBeats: this.liveLastScheduledChordBeats,
              prevSectionIndex: this.liveLastScheduledSectionIdx,
              nextSectionIndex: activeSecIdx,
            }
          : undefined,
        boundaryEmitted: false,
      });

      this.liveLastScheduledChordIdx = activeChordIdx;
      this.liveLastScheduledSectionIdx = activeSecIdx;
      this.liveLastScheduledTotalChords = chords.length;
      this.liveLastScheduledChordBeats = chordBeats;

      // Advance beat-based lookahead scheduling cursors for the NEXT segment
      const nextBeatInChord = Number((beatOffsetInChord + segmentBeats).toFixed(4));
      let nextGlobalBeat = Number(((globalBeatInBar + segmentBeats) % beatsPerBar).toFixed(4));
      if (nextGlobalBeat >= beatsPerBar - 0.001 || nextGlobalBeat < 0.001) {
        nextGlobalBeat = 0;
      }

      if (nextBeatInChord >= chordBeats - 0.001) {
        this.liveBeatInChord = 0;
        this.liveChordIndex = activeChordIdx + 1;

        if (this.liveChordIndex >= chords.length) {
          this.liveChordIndex = 0;
          // Section finished: align next section/loop cleanly to beat 1
          nextGlobalBeat = 0;
          if (!this.liveConfig.loopSection && sections.length > 1) {
            this.liveSectionIndex = (activeSecIdx + 1) % sections.length;
          }
        }
      } else {
        this.liveBeatInChord = nextBeatInChord;
      }

      this.liveGlobalBeatInBar = nextGlobalBeat;
      this.liveNextBarTime = segEnd;
    }

    // Fire chord change & boundary callbacks at the EXACT audible segment start time
    for (const bar of this.liveScheduledBars) {
      if (!bar.boundaryEmitted && now >= bar.startTime - 0.015) {
        bar.boundaryEmitted = true;
        if (bar.chordBoundary) {
          this.callbacks.onChordBoundary?.(
            bar.chordBoundary.prevChordIdx,
            bar.chordBoundary.nextChordIdx,
            bar.chordBoundary.prevTotalChords,
            bar.chordBoundary.sectionChanged,
            {
              prevChordBeats: bar.chordBoundary.prevChordBeats ?? bar.chordBeats ?? beatsPerBar,
              prevSectionIndex: bar.chordBoundary.prevSectionIndex ?? bar.sectionIndex,
              nextSectionIndex: bar.chordBoundary.nextSectionIndex ?? bar.sectionIndex,
            },
          );
        }
        this.callbacks.onChordChange?.({
          chordIndex: bar.chordIndex,
          totalChords: bar.totalChordsInSection,
          barIndex: bar.barInChord,
          symbol: bar.currentChordSymbol,
          roman: bar.sectionName,
          elapsedSec: Math.max(0, bar.startTime - this.playStartTime),
        });
      }
    }

    // Prune expired segments safely
    if (this.liveScheduledBars.length > 12) {
      this.liveScheduledBars = this.liveScheduledBars.filter((b) => b.endTime >= now - 1.0);
    }

    this.emitLiveTelemetrySnapshot();
  }

  private triggerBaseDroneBar(start: number, duration: number, quality: BaseQuality): void {
    if (!this.graph) return;
    const voicing = buildBaseDroneVoicing(this.liveConfig.song.key, quality);
    const track = (node: AudioScheduledSourceNode) => {
      this.activeNodes.add(node);
      node.onended = () => this.activeNodes.delete(node);
    };

    // Warm pads & drones carry the continuous tonic pedal with overlapping release crossfade
    const droneWorlds: { id: WorldId; midi: number; extra: number[]; vel: number }[] = [
      { id: 'puerto_nubes', midi: voicing.upperNotes[0], extra: voicing.upperNotes.slice(1), vel: 0.72 },
      { id: 'santuario_legado', midi: voicing.upperNotes[0], extra: voicing.upperNotes.slice(1), vel: 0.68 },
      { id: 'varadero_cosmico', midi: voicing.bassMidi, extra: [voicing.bassMidi + 7, voicing.upperNotes[voicing.upperNotes.length - 1]], vel: 0.66 },
      { id: 'abismo_gigantes', midi: voicing.bassMidi, extra: [voicing.bassMidi + 7], vel: 0.78 },
      { id: 'matriz_blanca', midi: voicing.upperNotes[0] + 12, extra: [], vel: 0.42 },
    ];

    for (const item of droneWorlds) {
      AmbientAudioEngine.triggerWorldVoice(
        this.graph,
        {
          worldId: item.id,
          time: start,
          duration,
          midi: item.midi,
          extraNotes: item.extra,
          velocity: item.vel,
          chordIndex: 0,
          isAccent: true,
        },
        this.currentState.channels[item.id],
        track,
      );
    }

    // Custom Pad/Drone/Texture sounds also sustain the BASE pedal seamlessly
    for (const patch of this.customSounds) {
      if (patch.role === 'pad' || patch.role === 'drone' || patch.role === 'textura') {
        AmbientAudioEngine.triggerCustomVoice(
          this.graph,
          patch,
          [voicing.bassMidi, ...voicing.upperNotes],
          start,
          duration,
          0.7,
          track,
        );
      }
    }
  }

  private scheduleLiveChordVoices(
    segStart: number,
    segDur: number,
    chordDur: number,
    beatDur: number,
    bassMidi: number,
    upperNotes: number[],
    isChordDownbeat: boolean,
    chordBeats: number,
    segmentBeats: number,
    globalBeatInBar: number,
    beatsPerBar: number,
    prevUpperNotes?: number[],
  ): void {
    if (!this.graph) return;
    const track = (node: AudioScheduledSourceNode) => {
      this.activeNodes.add(node);
      node.onended = () => this.activeNodes.delete(node);
    };

    const blend = normalizeChordBlend(this.currentState.master.chordBlend);
    const isBlendActive = blend.enabled && blend.blendPercent > 0;
    const isShortChord = chordBeats <= 2;
    const fullPool = [...upperNotes, ...upperNotes.map((n) => n + 12)];

    if (isChordDownbeat) {
      // Sustained pad, choir, drone & sub layers trigger once per chord.
      // When Smooth Chord Blend is ON, chords melt seamlessly using decay, transition time,
      // and blend %. When OFF, changes stay crisp, rigid, and structured (with adaptive short-chord caps).
      const padLayers: { id: WorldId; midi: number; extra: number[]; vel: number }[] = [
        { id: 'puerto_nubes', midi: upperNotes[0], extra: upperNotes.slice(1, 4), vel: 0.74 },
        { id: 'santuario_legado', midi: upperNotes[0], extra: upperNotes.slice(1, 4), vel: 0.72 },
        { id: 'varadero_cosmico', midi: bassMidi, extra: [bassMidi + 7, upperNotes[upperNotes.length - 1] + 12], vel: 0.68 },
        { id: 'abismo_gigantes', midi: bassMidi, extra: [bassMidi + 7], vel: 0.82 },
        { id: 'matriz_blanca', midi: upperNotes[0] + 12, extra: [], vel: 0.45 },
      ];

      for (const layer of padLayers) {
        const ch = this.currentState.channels[layer.id];
        const isSub = layer.id === 'abismo_gigantes';
        const blendPlan = isBlendActive
          ? computeChordBlendEnvelope(blend, ch.adsr.attack, ch.adsr.release, chordBeats, chordDur)
          : null;

        const caps = blendPlan
          ? {
              overrideAttackSec: blendPlan.attackSec,
              overrideReleaseSec: isSub
                ? Math.min(blendPlan.releaseSec, 1.8)
                : blendPlan.releaseSec,
            }
          : isShortChord
            ? {
                maxAttackSec: computeAdaptiveAttackSec(ch.adsr.attack, chordBeats, chordDur),
                maxReleaseSec: computeAdaptiveReleaseSec(ch.adsr.release, chordBeats, chordDur),
              }
            : undefined;

        const voiceDur = blendPlan
          ? chordDur + (isSub ? Math.min(0.35, blendPlan.overlapHoldSec) : blendPlan.overlapHoldSec)
          : chordDur * (isShortChord ? 1.0 : 1.02);

        AmbientAudioEngine.triggerWorldVoice(
          this.graph,
          {
            worldId: layer.id,
            time: segStart,
            duration: voiceDur,
            midi: layer.midi,
            extraNotes: layer.extra,
            velocity: layer.vel,
            chordIndex: this.liveChordIndex,
            isAccent: true,
          },
          ch,
          track,
          caps,
        );
      }

      if (isBlendActive && prevUpperNotes && prevUpperNotes.length > 0) {
        AmbientAudioEngine.triggerHarmonicBlendBridge(
          this.graph,
          this.currentState,
          prevUpperNotes,
          upperNotes,
          blend,
          segStart,
          track,
        );
      }
    }

    // Rhythmic / Arpeggio / Keyboard layers respond accurately to each beat in the segment
    const beatCount = Math.max(1, Math.ceil(segmentBeats - 0.001));
    for (let b = 0; b < beatCount; b++) {
      const t = segStart + b * beatDur;
      const remainingBeatDur = Math.min(beatDur, Math.max(0.08, segDur - b * beatDur));
      const barPos = Math.floor(globalBeatInBar + b) % beatsPerBar;
      const isDownbeat = isChordDownbeat && b === 0;
      const arpNote = fullPool[(barPos + b) % fullPool.length] ?? upperNotes[0];

      // Bóvedas de Latón (Arpegio)
      AmbientAudioEngine.triggerWorldVoice(
        this.graph,
        {
          worldId: 'bovedas_laton',
          time: t,
          duration: remainingBeatDur * (isShortChord ? 1.15 : 1.6),
          midi: arpNote,
          velocity: isDownbeat || barPos === 0 ? 0.62 : 0.45,
          chordIndex: this.liveChordIndex,
          isAccent: true,
        },
        this.currentState.channels.bovedas_laton,
        track,
      );

      // Atrio Aero (Y2K Rhodes) on chord downbeat & bar beats 1 / 3
      if (isDownbeat || barPos === 0 || barPos === 2) {
        const ch = this.currentState.channels.atrio_aero;
        const caps = isShortChord && !isBlendActive
          ? { maxAttackSec: computeAdaptiveAttackSec(ch.adsr.attack, chordBeats, chordDur) }
          : isBlendActive
            ? {
                overrideAttackSec: Math.min(0.45, Math.max(ch.adsr.attack, blend.transitionTimeSec * 0.14 * (blend.blendPercent / 100))),
                overrideReleaseSec: Math.max(ch.adsr.release, blend.decaySec * 0.65),
              }
            : undefined;
        AmbientAudioEngine.triggerWorldVoice(
          this.graph,
          {
            worldId: 'atrio_aero',
            time: t,
            duration: Math.min(chordDur, beatDur * (isShortChord ? 1.3 : 2.2)),
            midi: upperNotes[b % upperNotes.length],
            extraNotes: isDownbeat || barPos === 0 ? upperNotes.slice(1, 3) : undefined,
            velocity: isDownbeat || barPos === 0 ? 0.56 : 0.42,
            chordIndex: this.liveChordIndex,
            isAccent: isDownbeat || barPos === 0,
          },
          ch,
          track,
          caps,
        );
      }

      // Margen de Tinta (Minimalist Piano) on chord downbeat or bar downbeat
      if (isDownbeat || barPos === 0) {
        const ch = this.currentState.channels.margen_tinta;
        const caps = isShortChord && !isBlendActive
          ? { maxAttackSec: computeAdaptiveAttackSec(ch.adsr.attack, chordBeats, chordDur) }
          : isBlendActive
            ? {
                overrideAttackSec: Math.min(0.32, Math.max(ch.adsr.attack, blend.transitionTimeSec * 0.1 * (blend.blendPercent / 100))),
                overrideReleaseSec: Math.max(ch.adsr.release, blend.decaySec * 0.7),
              }
            : undefined;
        AmbientAudioEngine.triggerWorldVoice(
          this.graph,
          {
            worldId: 'margen_tinta',
            time: t,
            duration: Math.min(chordDur * 1.15, beatDur * 3.0),
            midi: upperNotes[0],
            extraNotes: [bassMidi + 12, upperNotes[upperNotes.length - 1]],
            velocity: 0.58,
            chordIndex: this.liveChordIndex,
            isAccent: true,
          },
          ch,
          track,
          caps,
        );
      }
    }

    this.scheduleCustomPatchesForBar(
      segStart,
      segDur,
      chordDur,
      [bassMidi, ...upperNotes],
      isChordDownbeat,
      chordBeats,
    );
  }

  private scheduleCustomPatchesForBar(
    segStart: number,
    segDur: number,
    chordDur: number,
    chordNotes: number[],
    isChordDownbeat: boolean,
    chordBeats: number,
  ): void {
    if (!this.graph || this.customSounds.length === 0) return;
    const track = (node: AudioScheduledSourceNode) => {
      this.activeNodes.add(node);
      node.onended = () => this.activeNodes.delete(node);
    };
    const isShortChord = chordBeats <= 2;
    const blend = normalizeChordBlend(this.currentState.master.chordBlend);
    const isBlendActive = blend.enabled && blend.blendPercent > 0;

    for (const patch of this.customSounds) {
      if (patch.role === 'arpegio' || patch.role === 'melodico') {
        const caps = isShortChord
          ? {
              maxAttackSec: computeAdaptiveAttackSec(patch.adsr.attack, chordBeats, chordDur),
              maxReleaseSec: computeAdaptiveReleaseSec(patch.adsr.release, chordBeats, chordDur),
            }
          : undefined;
        const steps = Math.max(1, Math.min(4, Math.round(chordBeats)));
        const subDur = segDur / steps;
        for (let i = 0; i < steps; i++) {
          const note = chordNotes[i % chordNotes.length] ?? 60;
          AmbientAudioEngine.triggerCustomVoice(
            this.graph,
            patch,
            [note],
            segStart + i * subDur,
            subDur * 1.35,
            i === 0 ? 0.68 : 0.48,
            track,
            caps,
          );
        }
      } else if (isChordDownbeat) {
        const blendPlan = isBlendActive
          ? computeChordBlendEnvelope(blend, patch.adsr.attack, patch.adsr.release, chordBeats, chordDur)
          : null;
        const caps = blendPlan
          ? {
              overrideAttackSec: blendPlan.attackSec,
              overrideReleaseSec: blendPlan.releaseSec,
            }
          : isShortChord
            ? {
                maxAttackSec: computeAdaptiveAttackSec(patch.adsr.attack, chordBeats, chordDur),
                maxReleaseSec: computeAdaptiveReleaseSec(patch.adsr.release, chordBeats, chordDur),
              }
            : undefined;
        AmbientAudioEngine.triggerCustomVoice(
          this.graph,
          patch,
          chordNotes,
          segStart,
          blendPlan ? chordDur + blendPlan.overlapHoldSec : chordDur * (isShortChord ? 1.0 : 1.02),
          0.7,
          track,
          caps,
        );
      }
    }
  }

  /**
   * Instant live audition for Custom Sound Designer modal ("Probar acorde" & mini-keyboard).
   * Works seamlessly whether the main transport is playing or stopped.
   */
  public async previewCustomSound(
    patch: CustomSoundPatch,
    midiNotes: number[],
    durationSec = 1.4,
  ): Promise<void> {
    let ctx = this.liveCtx;
    if (!ctx) {
      if (!this.previewCtx) {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.previewCtx = new AudioCtxCtor();
      }
      ctx = this.previewCtx;
    }
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const now = ctx.currentTime + 0.01;
    const filter = ctx.createBiquadFilter();
    filter.type = patch.filter.type;
    filter.frequency.setValueAtTime(Math.max(80, Math.min(18000, patch.filter.cutoff)), now);
    filter.Q.setValueAtTime(Math.max(0.3, Math.min(14, patch.filter.resonance)), now);

    const outGain = ctx.createGain();
    const peak = (0.28 * Math.max(0.25, patch.volume)) / Math.sqrt(Math.max(1, midiNotes.length));

    const a = Math.max(0.005, Math.min(3.5, patch.adsr.attack));
    const d = Math.max(0.03, Math.min(3.5, patch.adsr.decay));
    const s = Math.max(0.001, Math.min(1, patch.adsr.sustain));
    const r = Math.max(0.08, Math.min(4.0, patch.adsr.release));

    const effAttack = Math.min(a, durationSec * 0.65);
    const attackEnd = now + effAttack;
    const decayEnd = Math.min(now + durationSec, attackEnd + d);
    const releaseStart = Math.max(attackEnd + 0.02, now + durationSec);
    const releaseEnd = releaseStart + r;
    const stopAt = releaseEnd + 0.06;

    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.linearRampToValueAtTime(peak, attackEnd);
    if (decayEnd > attackEnd + 0.005) {
      outGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * s), decayEnd);
    }
    outGain.gain.setValueAtTime(Math.max(0.0002, peak * s), releaseStart);
    outGain.gain.exponentialRampToValueAtTime(0.0001, releaseEnd);

    // Subtle LFO modulation on preview
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(Math.max(0.04, Math.min(6, patch.lfo.rate)), now);
    if (patch.lfo.target === 'filter') {
      lfoGain.gain.setValueAtTime(patch.filter.cutoff * 0.4 * patch.lfo.depth, now);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
    } else {
      lfoGain.gain.setValueAtTime(0.3 * patch.lfo.depth * peak, now);
      lfo.connect(lfoGain);
      lfoGain.connect(outGain.gain);
    }
    lfo.start(now);
    lfo.stop(stopAt);

    filter.connect(outGain);
    outGain.connect(ctx.destination);

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    const mix = Math.max(0, Math.min(1, patch.oscMix));
    g1.gain.setValueAtTime(1 - mix * 0.75, now);
    g2.gain.setValueAtTime(0.25 + mix * 0.75, now);
    g1.connect(filter);
    g2.connect(filter);

    for (const midi of midiNotes) {
      const osc1 = ctx.createOscillator();
      osc1.type = patch.osc1.waveform;
      osc1.frequency.setValueAtTime(midiToFreq(Math.max(24, Math.min(108, midi + patch.osc1.octave * 12))), now);
      osc1.detune.setValueAtTime(patch.osc1.detune, now);
      osc1.connect(g1);
      osc1.start(now);
      osc1.stop(stopAt);

      const osc2 = ctx.createOscillator();
      osc2.type = patch.osc2.waveform;
      osc2.frequency.setValueAtTime(midiToFreq(Math.max(24, Math.min(108, midi + patch.osc2.octave * 12))), now);
      osc2.detune.setValueAtTime(patch.osc2.detune, now);
      osc2.connect(g2);
      osc2.start(now);
      osc2.stop(stopAt);
    }

    if (patch.subOsc.enabled && patch.subOsc.level > 0.01) {
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(midiToFreq(Math.max(24, midiNotes[0] - 12)), now);
      const subG = ctx.createGain();
      subG.gain.setValueAtTime(patch.subOsc.level * 0.7, now);
      subOsc.connect(subG);
      subG.connect(filter);
      subOsc.start(now);
      subOsc.stop(stopAt);
    }

    if (patch.noise.type !== 'none' && patch.noise.level > 0.005) {
      const nLen = Math.floor(ctx.sampleRate * 2);
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      nBuf.copyToChannel(
        patch.noise.type === 'white'
          ? generateWhiteNoiseSamples(nLen, 8888)
          : generatePinkNoiseSamples(nLen, 4242),
        0,
      );
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = nBuf;
      nSrc.loop = true;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(patch.noise.level * 0.4, now);
      nSrc.connect(nGain);
      nGain.connect(filter);
      nSrc.start(now);
      nSrc.stop(stopAt);
    }
  }

  /**
   * Starts real-time audio capture via MediaRecorder.
   */
  public async startLiveRecording(): Promise<void> {
    if (!this.isPlaying) {
      await this.startLive();
    }
    if (!this.graph?.recorderDest) {
      throw new Error('La grabación en vivo no está disponible en este navegador.');
    }
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder no es compatible en este navegador.');
    }

    const mimeCandidates = [
      'audio/webm;codecs=opus',
      'audio/ogg;codecs=opus',
      'audio/webm',
      'audio/ogg',
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

    this.recordedChunks = [];
    this.mediaRecorder = mimeType
      ? new MediaRecorder(this.graph.recorderDest.stream, { mimeType })
      : new MediaRecorder(this.graph.recorderDest.stream);

    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) {
        this.recordedChunks.push(ev.data);
      }
    };

    this.mediaRecorder.start(250);
    this.isRecording = true;
  }

  /**
   * Stops live recording cleanly, attempting lossless WAV conversion via decodeAudioData
   * and falling back gracefully to .webm/.ogg if decoding isn't supported.
   */
  public async stopLiveRecording(convertToWav = true): Promise<{ blob: Blob; extension: string }> {
    const rawResult = await new Promise<{ blob: Blob; extension: string }>((resolve, reject) => {
      if (!this.mediaRecorder || !this.isRecording) {
        reject(new Error('No hay una grabación activa.'));
        return;
      }

      const recorder = this.mediaRecorder;
      recorder.onstop = () => {
        const mime = recorder.mimeType || 'audio/webm';
        const ext = mime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(this.recordedChunks, { type: mime });
        this.recordedChunks = [];
        this.mediaRecorder = null;
        this.isRecording = false;
        resolve({ blob, extension: ext });
      };

      recorder.onerror = () => {
        this.isRecording = false;
        reject(new Error('Ocurrió un error al finalizar la grabación en vivo.'));
      };

      recorder.stop();
    });

    if (convertToWav && this.liveCtx && rawResult.blob.size > 0) {
      try {
        const arrayBuf = await rawResult.blob.arrayBuffer();
        const decoded = await this.liveCtx.decodeAudioData(arrayBuf.slice(0));
        const ch0 = decoded.getChannelData(0);
        const ch1 = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0;
        // Apply brief clean 40ms fade-out on end of recorded buffer to prevent click
        const fadeSamples = Math.min(ch0.length, Math.floor(decoded.sampleRate * 0.04));
        const out0 = new Float32Array(ch0);
        const out1 = new Float32Array(ch1);
        for (let i = 0; i < fadeSamples; i++) {
          const gain = 1 - i / fadeSamples;
          const idx = out0.length - fadeSamples + i;
          out0[idx] *= gain;
          out1[idx] *= gain;
        }
        const wavAb = encodeWavPcm16([out0, out1], decoded.sampleRate);
        return { blob: new Blob([wavAb], { type: 'audio/wav' }), extension: 'wav' };
      } catch {
        // Fallback cleanly to recorded WebM/Ogg if browser cannot decode its own MediaRecorder stream
        return rawResult;
      }
    }

    return rawResult;
  }

  public dispose(): void {
    if (this.stopTeardownTimer !== null) {
      window.clearTimeout(this.stopTeardownTimer);
      this.stopTeardownTimer = null;
    }
    if (this.isRecording && this.mediaRecorder) {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.stopLive(0.15);
    if (this.liveCtx) {
      this.liveCtx.close().catch(() => {});
      this.liveCtx = null;
    }
    if (this.previewCtx) {
      this.previewCtx.close().catch(() => {});
      this.previewCtx = null;
    }
  }
}
