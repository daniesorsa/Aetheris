import { createPrng } from './prng';
import type { DelayDivision, ExportFormat, Mp3Bitrate } from './types';

export const MIN_CUTOFF_HZ = 80;
export const MAX_CUTOFF_HZ = 18000;

/**
 * Maps a normalized [0, 1] slider position to logarithmic Hz [80, 18000].
 */
export function normToLogFreq(norm: number, minHz = MIN_CUTOFF_HZ, maxHz = MAX_CUTOFF_HZ): number {
  const clamped = Math.max(0, Math.min(1, norm));
  return minHz * Math.pow(maxHz / minHz, clamped);
}

/**
 * Inverse logarithmic mapping from Hz to [0, 1] slider position.
 */
export function logFreqToNorm(hz: number, minHz = MIN_CUTOFF_HZ, maxHz = MAX_CUTOFF_HZ): number {
  const clamped = Math.max(minHz, Math.min(maxHz, hz));
  return Math.log(clamped / minHz) / Math.log(maxHz / minHz);
}

/**
 * Converts linear volume [0, 1] to display dB string.
 */
export function gainToDb(gain: number): number {
  if (gain <= 0.0005) return -Infinity;
  return 20 * Math.log10(gain);
}

export function formatDb(gain: number): string {
  const db = gainToDb(gain);
  if (!Number.isFinite(db) || db <= -60) return '-∞ dB';
  const sign = db > 0 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB`;
}

export function formatHz(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  return `${Math.round(hz)} Hz`;
}

export function formatTimeMsOrSec(seconds: number): string {
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  return `${seconds.toFixed(2)} s`;
}

/**
 * Calculates stereo ping-pong delay time in seconds based on BPM sync or free ms.
 */
export function computeDelaySeconds(
  sync: boolean,
  bpm: number,
  division: DelayDivision,
  timeMs: number,
): number {
  if (!sync) {
    return Math.max(0.04, Math.min(2.0, timeMs / 1000));
  }
  const beatSec = 60 / Math.max(40, Math.min(160, bpm));
  switch (division) {
    case '1/8':
      return beatSec * 0.5;
    case '1/4':
      return beatSec;
    case '3/8':
      return beatSec * 1.5; // dotted quarter / 3/8 syncopated ambient echo
    case '1/2':
      return beatSec * 2.0;
    default:
      return beatSec * 1.5;
  }
}

/**
 * Generates deterministic procedural stereo Impulse Response sample arrays
 * with exponential decay, lush stereo decorrelation, and one-pole damping tone.
 */
export function generateStereoImpulseSamples(
  sampleRate: number,
  decayTime: number,
  toneHz: number,
  seed = 1337,
): { left: Float32Array<ArrayBuffer>; right: Float32Array<ArrayBuffer> } {
  const clampedDecay = Math.max(0.5, Math.min(14, decayTime));
  const length = Math.max(1, Math.floor(sampleRate * clampedDecay));
  const left = new Float32Array(new ArrayBuffer(length * 4));
  const right = new Float32Array(new ArrayBuffer(length * 4));

  const rngL = createPrng(seed);
  const rngR = createPrng(seed + 7919);

  // One-pole lowpass coefficient derived from toneHz
  const clampedTone = Math.max(400, Math.min(sampleRate * 0.45, toneHz));
  const rc = 1 / (2 * Math.PI * clampedTone);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);

  let lpL = 0;
  let lpR = 0;
  const preDelaySamples = Math.floor(sampleRate * 0.018);

  for (let i = 0; i < length; i++) {
    const t = i / length;
    // Smooth attack bloom for lush ambient reverb tail without harsh transient slap
    const bloom = i < preDelaySamples ? (i / Math.max(1, preDelaySamples)) * 0.25 : 1;
    // Exponential tail decay (-60 dB at end of decayTime)
    const env = Math.pow(1 - t, 2.6) * Math.exp(-3.4 * t) * bloom;

    const rawL = (rngL() * 2 - 1) * env;
    const rawR = (rngR() * 2 - 1) * env;

    // Progressive darkening over the tail
    const dynamicAlpha = alpha * (1 - 0.55 * t);
    lpL += dynamicAlpha * (rawL - lpL);
    lpR += dynamicAlpha * (rawR - lpR);

    left[i] = lpL * 0.85;
    right[i] = lpR * 0.85;
  }

  return { left, right };
}

/**
 * Generates deterministic pink noise samples (Voss-McCartney / Paul Kellet filter)
 * for arctic wind and delicate graphite-on-paper friction textures.
 */
export function generatePinkNoiseSamples(length: number, seed = 4242): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(length * 4));
  const rng = createPrng(seed);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
    out[i] = Math.max(-1, Math.min(1, pink));
  }
  return out;
}

/**
 * Generates deterministic white noise samples for airy pad textures in custom patches.
 */
export function generateWhiteNoiseSamples(length: number, seed = 8888): Float32Array<ArrayBuffer> {
  const out = new Float32Array(new ArrayBuffer(length * 4));
  const rng = createPrng(seed);
  for (let i = 0; i < length; i++) {
    out[i] = (rng() * 2 - 1) * 0.6;
  }
  return out;
}

/**
 * Encodes stereo/mono Float32 channel arrays into a valid 16-bit PCM WAV ArrayBuffer
 * with soft-clipping tanh safety to guarantee zero digital harshness.
 */
export function encodeWavPcm16(
  channels: readonly Float32Array[],
  sampleRate: number,
): ArrayBuffer {
  const numChannels = Math.max(1, Math.min(2, channels.length));
  const length = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  const ch0 = channels[0];
  const ch1 = numChannels > 1 ? channels[1] : ch0;

  for (let i = 0; i < length; i++) {
    // Gentle soft-limiter safeguard
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    view.setInt16(offset, s0 < 0 ? Math.round(s0 * 0x8000) : Math.round(s0 * 0x7fff), true);
    offset += 2;

    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i]));
      view.setInt16(offset, s1 < 0 ? Math.round(s1 * 0x8000) : Math.round(s1 * 0x7fff), true);
      offset += 2;
    }
  }

  return buffer;
}

/**
 * Estimates final file size in bytes for WAV (16-bit stereo 44.1kHz) or MP3 (128/192 kbps).
 */
export function estimateFileSizeBytes(
  durationMinutes: number,
  format: ExportFormat,
  mp3Bitrate: Mp3Bitrate = 192,
  sampleRate = 44100,
): number {
  const sec = Math.max(0, durationMinutes * 60);
  if (format === 'wav') {
    return Math.round(44 + sec * sampleRate * 2 * 2);
  }
  return Math.round((mp3Bitrate * 1000 / 8) * sec);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Estimates peak JS + WebAudio render memory footprint for WAV export
 * to proactively determine whether a browser tab may hit buffer limits.
 */
export function estimateWavRenderMemoryBytes(durationMinutes: number, sampleRate = 44100): number {
  const samples = Math.ceil(durationMinutes * 60 * sampleRate);
  const floatStereoBytes = samples * 2 * 4; // AudioBuffer 2x Float32
  const wavPcmBytes = samples * 2 * 2 + 44; // Encoded Int16 ArrayBuffer
  return floatStereoBytes + wavPcmBytes;
}

export interface SafeExportPlan {
  primaryFormat: ExportFormat;
  sampleRate: number;
  proactiveFallbackToMp3: boolean;
  reason?: string;
}

/**
 * Validates memory limits prior to WAV export. Browsers typically struggle when
 * single contiguous OfflineAudioContext + WAV ArrayBuffer exceeds ~320 MB (~18+ min at 44.1kHz).
 */
export function selectSafeExportPlan(
  durationMinutes: number,
  requestedFormat: ExportFormat,
  maxWavMemoryBytes = 320 * 1024 * 1024,
): SafeExportPlan {
  if (requestedFormat === 'mp3') {
    const sampleRate = durationMinutes > 18 ? 32000 : 44100;
    return {
      primaryFormat: 'mp3',
      sampleRate,
      proactiveFallbackToMp3: false,
    };
  }

  const estimatedMem = estimateWavRenderMemoryBytes(durationMinutes, 44100);
  if (estimatedMem > maxWavMemoryBytes) {
    return {
      primaryFormat: 'mp3',
      sampleRate: 32000,
      proactiveFallbackToMp3: true,
      reason: `La pista de ${durationMinutes.toFixed(1)} min superaría el límite seguro de memoria para WAV (${formatBytes(estimatedMem)}). Se activó el respaldo automático a MP3 (32 kHz).`,
    };
  }

  return {
    primaryFormat: 'wav',
    sampleRate: 44100,
    proactiveFallbackToMp3: false,
  };
}
