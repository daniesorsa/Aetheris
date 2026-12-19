import { AmbientAudioEngine } from './AmbientAudioEngine';
import { encodeWavPcm16, selectSafeExportPlan } from './dsp';
import type {
  CustomSoundPatch,
  ExportOptions,
  ExportProgress,
  ExportResult,
  Mp3Bitrate,
  StudioState,
} from './types';

interface LameMp3Encoder {
  encodeBuffer(left: Int16Array, right?: Int16Array): Int8Array;
  flush(): Int8Array;
}

interface LameGlobal {
  Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameMp3Encoder;
}

declare global {
  interface Window {
    lamejs?: LameGlobal;
  }
}

const LAMEJS_CDN_URL = 'https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js';

/**
 * Ensures lamejs is available on window, dynamically loading from CDN if deferred script
 * hasn't finished yet. Returns null cleanly if offline/blocked.
 */
async function ensureLameJs(): Promise<LameGlobal | null> {
  if (typeof window === 'undefined') return null;
  if (window.lamejs?.Mp3Encoder) return window.lamejs;

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src*="lame"]`);
    if (existing) {
      let checks = 0;
      const poll = window.setInterval(() => {
        checks += 1;
        if (window.lamejs?.Mp3Encoder) {
          window.clearInterval(poll);
          resolve(window.lamejs);
        } else if (checks > 25) {
          window.clearInterval(poll);
          resolve(null);
        }
      }, 120);
      return;
    }

    const script = document.createElement('script');
    script.src = LAMEJS_CDN_URL;
    script.async = true;
    script.onload = () => resolve(window.lamejs?.Mp3Encoder ? window.lamejs : null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

function floatToInt16Chunk(floatArr: Float32Array, start: number, length: number): Int16Array {
  const out = new Int16Array(length);
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, floatArr[start + i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/**
 * Renders deterministic audio offline on OfflineAudioContext using AmbientAudioEngine.scheduleTimeline.
 */
async function renderOfflineBuffer(
  state: StudioState,
  durationSec: number,
  sampleRate: number,
  fadeInSec: number,
  fadeOutSec: number,
  customSounds: CustomSoundPatch[] = [],
): Promise<AudioBuffer> {
  const OfflineCtxCtor =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  const totalFrames = Math.max(1, Math.ceil(durationSec * sampleRate));
  const offlineCtx = new OfflineCtxCtor(2, totalFrames, sampleRate);

  AmbientAudioEngine.scheduleTimeline(
    offlineCtx,
    0,
    durationSec,
    state,
    state.harmony.seed,
    fadeInSec,
    fadeOutSec,
    customSounds,
  );

  return offlineCtx.startRendering();
}

/**
 * Encodes a rendered AudioBuffer into MP3 using lamejs in non-blocking chunks so the browser UI
 * remains responsive even on 15–30 minute ambient exports.
 */
async function encodeBufferToMp3Chunked(
  buffer: AudioBuffer,
  bitrate: Mp3Bitrate,
  lame: LameGlobal,
  onProgress: (ratio: number) => void,
): Promise<Blob> {
  const sampleRate = buffer.sampleRate;
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const left = buffer.getChannelData(0);
  const right = numChannels > 1 ? buffer.getChannelData(1) : left;

  const encoder = new lame.Mp3Encoder(numChannels, sampleRate, bitrate);
  const mp3Parts: BlobPart[] = [];

  // Process ~0.4 seconds per tick (~18,432 samples = 16 MP3 frames of 1152 samples)
  const chunkSize = 1152 * 16;
  const totalSamples = left.length;

  for (let offset = 0; offset < totalSamples; offset += chunkSize) {
    const count = Math.min(chunkSize, totalSamples - offset);
    const leftInt16 = floatToInt16Chunk(left, offset, count);
    const rightInt16 = numChannels > 1 ? floatToInt16Chunk(right, offset, count) : undefined;

    const encoded = rightInt16
      ? encoder.encodeBuffer(leftInt16, rightInt16)
      : encoder.encodeBuffer(leftInt16);

    if (encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }

    onProgress(Math.min(0.98, (offset + count) / totalSamples));
    await yieldToMainThread();
  }

  const tail = encoder.flush();
  if (tail.length > 0) {
    mp3Parts.push(new Uint8Array(tail));
  }
  onProgress(1);

  return new Blob(mp3Parts, { type: 'audio/mpeg' });
}

/**
 * Last-resort offline fallback using MediaRecorder on a fast playback capture if lamejs
 * cannot be loaded (e.g. completely offline without cache).
 */
async function encodeBufferViaMediaRecorderFallback(
  buffer: AudioBuffer,
  onProgress: (ratio: number) => void,
): Promise<{ blob: Blob; ext: 'webm' | 'ogg' }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Ni lamejs ni MediaRecorder están disponibles en este entorno.');
  }

  const AudioCtxCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtxCtor();
  const dest = ctx.createMediaStreamDestination();
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(dest);

  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
      ? 'audio/ogg;codecs=opus'
      : 'audio/webm';

  const recorder = new MediaRecorder(dest.stream, { mimeType: mime });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  return new Promise((resolve, reject) => {
    const durationMs = Math.max(200, buffer.duration * 1000);
    const startTs = performance.now();
    const timer = window.setInterval(() => {
      onProgress(Math.min(0.95, (performance.now() - startTs) / durationMs));
    }, 200);

    recorder.onstop = () => {
      window.clearInterval(timer);
      ctx.close().catch(() => {});
      onProgress(1);
      const ext: 'webm' | 'ogg' = mime.includes('ogg') ? 'ogg' : 'webm';
      resolve({ blob: new Blob(chunks, { type: mime }), ext });
    };

    recorder.onerror = () => {
      window.clearInterval(timer);
      ctx.close().catch(() => {});
      reject(new Error('Falló la captura de respaldo con MediaRecorder.'));
    };

    recorder.start(250);
    src.onended = () => {
      if (recorder.state !== 'inactive') recorder.stop();
    };
    src.start();
  });
}

function sanitizeBaseName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.(wav|mp3|webm|ogg)$/i, '')
    .replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ _-]/g, '')
    .replace(/\s+/g, '_');
  return cleaned || 'Aetheris_Paisaje';
}

export function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

/**
 * Dual WAV + MP3 exporter with proactive memory validation, automatic fallback to
 * chunked MP3 (32 kHz safe mode) if WAV fails, and MediaRecorder last-resort safety net.
 */
export async function exportAmbientTrack(
  state: StudioState,
  options: ExportOptions,
  onProgress: (progress: ExportProgress) => void,
  customSounds: CustomSoundPatch[] = [],
): Promise<ExportResult> {
  const durationMinutes = Math.max(0.1, Math.min(30, options.durationMinutes));
  const durationSec = durationMinutes * 60;
  const baseName = sanitizeBaseName(options.fileName);

  const plan = selectSafeExportPlan(durationMinutes, options.format);
  let fallbackUsed = plan.proactiveFallbackToMp3;
  let fallbackReason = plan.reason;

  // Attempt WAV if requested and memory plan allows it
  if (plan.primaryFormat === 'wav') {
    try {
      onProgress({
        stage: 'synthesizing',
        percent: 12,
        message: 'Sintetizando audio en alta fidelidad (44.1 kHz)...',
      });
      await yieldToMainThread();

      const rendered = await renderOfflineBuffer(
        state,
        durationSec,
        44100,
        options.fadeInSec,
        options.fadeOutSec,
        customSounds,
      );

      onProgress({
        stage: 'encoding',
        percent: 64,
        message: 'Codificando archivo WAV (16-bit PCM)...',
      });
      await yieldToMainThread();

      const ch0 = rendered.getChannelData(0);
      const ch1 = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : ch0;
      const wavBuffer = encodeWavPcm16([ch0, ch1], rendered.sampleRate);
      const blob = new Blob([wavBuffer], { type: 'audio/wav' });

      if (blob.size <= 44) {
        throw new Error('El buffer WAV generado resultó vacío.');
      }

      onProgress({
        stage: 'done',
        percent: 100,
        message: 'Descarga lista (WAV 16-bit PCM).',
      });

      return {
        blob,
        fileName: `${baseName}.wav`,
        format: 'wav',
        sampleRate: rendered.sampleRate,
        sizeBytes: blob.size,
        fallbackUsed: false,
      };
    } catch (wavErr) {
      fallbackUsed = true;
      const errMsg = wavErr instanceof Error ? wavErr.message : 'Límite de memoria del navegador';
      fallbackReason = `WAV superó el límite de memoria o falló al sintetizar (${errMsg}). Se activó el respaldo automático a MP3 en modo seguro (32 kHz).`;
    }
  }

  // MP3 path (explicit user choice OR automatic WAV fallback)
  const targetSampleRate = fallbackUsed ? 32000 : plan.sampleRate;
  onProgress({
    stage: fallbackUsed ? 'fallback_synthesizing' : 'synthesizing',
    percent: 14,
    message: fallbackUsed
      ? `Respaldo automático: sintetizando audio seguro a ${targetSampleRate / 1000} kHz...`
      : `Sintetizando audio (${targetSampleRate / 1000} kHz)...`,
  });
  await yieldToMainThread();

  let renderedBuffer: AudioBuffer;
  try {
    renderedBuffer = await renderOfflineBuffer(
      state,
      durationSec,
      targetSampleRate,
      options.fadeInSec,
      options.fadeOutSec,
      customSounds,
    );
  } catch {
    // Second retry at 24 kHz if 32 kHz still hit tab memory ceiling
    fallbackUsed = true;
    fallbackReason =
      fallbackReason ??
      'Se redujo la frecuencia a 24 kHz para completar la exportación dentro de la memoria disponible.';
    renderedBuffer = await renderOfflineBuffer(
      state,
      durationSec,
      24000,
      options.fadeInSec,
      options.fadeOutSec,
      customSounds,
    );
  }

  const lame = await ensureLameJs();
  if (lame) {
    onProgress({
      stage: fallbackUsed ? 'fallback_encoding' : 'encoding',
      percent: 45,
      message: `Codificando MP3 (${options.mp3Bitrate} kbps) por bloques...`,
    });

    const mp3Blob = await encodeBufferToMp3Chunked(
      renderedBuffer,
      options.mp3Bitrate,
      lame,
      (ratio) => {
        onProgress({
          stage: fallbackUsed ? 'fallback_encoding' : 'encoding',
          percent: Math.round(45 + ratio * 53),
          message: `Codificando MP3 (${options.mp3Bitrate} kbps) — ${Math.round(ratio * 100)}%`,
        });
      },
    );

    onProgress({
      stage: 'done',
      percent: 100,
      message: fallbackUsed
        ? 'Descarga lista en MP3 (respaldo automático activado).'
        : `Descarga lista (MP3 ${options.mp3Bitrate} kbps).`,
    });

    return {
      blob: mp3Blob,
      fileName: `${baseName}.mp3`,
      format: 'mp3',
      sampleRate: renderedBuffer.sampleRate,
      sizeBytes: mp3Blob.size,
      fallbackUsed,
      fallbackReason,
    };
  }

  // Final safety net if lamejs CDN is unavailable (offline)
  onProgress({
    stage: 'fallback_encoding',
    percent: 55,
    message: 'Sin conexión a lamejs: capturando audio de respaldo con MediaRecorder...',
  });

  const { blob, ext } = await encodeBufferViaMediaRecorderFallback(renderedBuffer, (ratio) => {
    onProgress({
      stage: 'fallback_encoding',
      percent: Math.round(55 + ratio * 43),
      message: `Capturando respaldo .${ext} — ${Math.round(ratio * 100)}%`,
    });
  });

  onProgress({
    stage: 'done',
    percent: 100,
    message: `Descarga lista en formato de respaldo .${ext}.`,
  });

  return {
    blob,
    fileName: `${baseName}.${ext}`,
    format: 'webm',
    sampleRate: renderedBuffer.sampleRate,
    sizeBytes: blob.size,
    fallbackUsed: true,
    fallbackReason:
      'El codificador MP3 (lamejs) no pudo cargarse (posible modo sin conexión). La pista se guardó usando MediaRecorder.',
  };
}
