import React, { useEffect, useRef } from 'react';
import { Dices, Play, RefreshCw, Square } from 'lucide-react';
import type { LiveChordStatus } from '../audio/AmbientAudioEngine';
import { createDefaultRoleEnabled, getWorldRole } from '../audio/customSounds';
import { buildChordVoicing, getActiveChordSteps, SCALE_DEFINITIONS } from '../audio/harmony';
import { WORLD_ORDER } from '../audio/presets';
import type { RecordingStatus, StudioState } from '../audio/types';
import { DualRecordingBar } from './DualRecordingBar';

interface HorizonVisualizerProps {
  state: StudioState;
  isPlaying: boolean;
  isStopping: boolean;
  recordingStatus: RecordingStatus;
  liveChord: LiveChordStatus;
  getAnalyser: () => AnalyserNode | null;
  onTogglePlay: () => void;
  onEmergencyStop: () => void;
  onToggleInstantRecord: () => void;
  onToggleSequenceRecord: () => void;
  onNewSeed: () => void;
  onRandomLandscape: () => void;
  onOpenHarmony: () => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const HorizonVisualizer: React.FC<HorizonVisualizerProps> = ({
  state,
  isPlaying,
  isStopping,
  recordingStatus,
  liveChord,
  getAnalyser,
  onTogglePlay,
  onEmergencyStop,
  onToggleInstantRecord,
  onToggleSequenceRecord,
  onNewSeed,
  onRandomLandscape,
  onOpenHarmony,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const playingRef = useRef(isPlaying);
  const getAnalyserRef = useRef(getAnalyser);

  stateRef.current = state;
  playingRef.current = isPlaying;
  getAnalyserRef.current = getAnalyser;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let lastDrawTime = 0;
    let cachedW = 0;
    let cachedH = 0;
    let freqBuf: Uint8Array<ArrayBuffer> | null = null;
    let timeBuf: Uint8Array<ArrayBuffer> | null = null;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        cachedW = rect.width;
        cachedH = rect.height;
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };

    resizeCanvas();
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(canvas);

    const draw = (nowMs: number) => {
      rafId = window.requestAnimationFrame(draw);

      const activePlaying = playingRef.current;
      const minInterval = activePlaying ? 32 : 80;
      if (nowMs - lastDrawTime < minInterval) return;
      lastDrawTime = nowMs;

      const w = cachedW;
      const h = cachedH;
      if (w <= 0 || h <= 0) return;

      const current = stateRef.current;
      const analyser = getAnalyserRef.current();
      const roles = current.roleEnabled ?? createDefaultRoleEnabled();

      // Compute active world blended RGB palette weighted by channel volume
      const anySolo = WORLD_ORDER.some((id) => current.channels[id].solo);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let wSum = 0;
      const activeColors: string[] = [];

      for (const id of WORLD_ORDER) {
        const ch = current.channels[id];
        const roleOn = roles[ch.role ?? getWorldRole(id)] !== false;
        const chEnabled = ch.enabled !== false && roleOn;
        const audible = chEnabled && (anySolo ? ch.solo : !ch.mute);
        if (audible && ch.volume > 0.02) {
          const [r, g, b] = hexToRgb(ch.color);
          rSum += r * ch.volume;
          gSum += g * ch.volume;
          bSum += b * ch.volume;
          wSum += ch.volume;
          activeColors.push(ch.color);
        }
      }

      const avgR = wSum > 0 ? Math.round(rSum / wSum) : 229;
      const avgG = wSum > 0 ? Math.round(gSum / wSum) : 169;
      const avgB = wSum > 0 ? Math.round(bSum / wSum) : 76;

      // Measure spectral energy (bass vs treble)
      let lowEnergy = 0;
      let highEnergy = 0;
      if (analyser && activePlaying) {
        if (!freqBuf || freqBuf.length !== analyser.frequencyBinCount) {
          freqBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
          timeBuf = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        }
        analyser.getByteFrequencyData(freqBuf);
        analyser.getByteTimeDomainData(timeBuf!);

        const lowBins = Math.min(28, freqBuf.length);
        for (let i = 0; i < lowBins; i++) lowEnergy += freqBuf[i];
        lowEnergy = lowEnergy / (lowBins * 255);

        const highStart = Math.min(90, freqBuf.length - 1);
        const highEnd = Math.min(320, freqBuf.length);
        for (let i = highStart; i < highEnd; i++) highEnergy += freqBuf[i];
        highEnergy = highEnergy / (Math.max(1, highEnd - highStart) * 255);
      }

      phase += activePlaying ? 0.022 + lowEnergy * 0.04 : 0.012;

      const horizonY = h * 0.62;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, '#090B10');
      skyGrad.addColorStop(
        0.56,
        `rgba(${avgR}, ${avgG}, ${avgB}, ${(0.08 + lowEnergy * 0.16).toFixed(3)})`,
      );
      skyGrad.addColorStop(0.66, '#0E121B');
      skyGrad.addColorStop(1, '#090B10');

      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      const glowRadius = Math.max(w * 0.35, 220) * (1 + lowEnergy * 0.35);
      const radGrad = ctx.createRadialGradient(
        w * 0.5,
        horizonY,
        8,
        w * 0.5,
        horizonY,
        glowRadius,
      );
      radGrad.addColorStop(
        0,
        `rgba(${avgR}, ${avgG}, ${avgB}, ${(0.2 + lowEnergy * 0.28).toFixed(3)})`,
      );
      radGrad.addColorStop(1, 'rgba(10, 12, 16, 0)');
      ctx.fillStyle = radGrad;
      ctx.fillRect(0, 0, w, h);

      const barCount = 60;
      const stepX = w / barCount;
      for (let i = 0; i < barCount; i++) {
        let mag = 0.04 + 0.03 * Math.sin(phase * 1.4 + i * 0.24);
        if (freqBuf && activePlaying) {
          const bin = Math.min(freqBuf.length - 1, Math.floor(Math.pow(i / barCount, 1.55) * 280));
          mag = Math.max(mag, (freqBuf[bin] / 255) * 0.85);
        }
        const barH = mag * (h * 0.44);
        const x = i * stepX + stepX * 0.2;
        const barW = Math.max(1.5, stepX * 0.45);
        ctx.fillStyle = `rgba(${avgR}, ${avgG}, ${avgB}, ${(0.12 + mag * 0.36).toFixed(3)})`;
        ctx.fillRect(x, horizonY - barH, barW, barH);

        ctx.fillStyle = `rgba(${avgR}, ${avgG}, ${avgB}, ${(0.05 + mag * 0.14).toFixed(3)})`;
        ctx.fillRect(x, horizonY + 1, barW, barH * 0.35);
      }

      const layerCount = Math.min(4, Math.max(2, activeColors.length));
      for (let layer = 0; layer < layerCount; layer++) {
        const layerHex = activeColors[layer % Math.max(1, activeColors.length)] ?? '#E5A94C';
        const [lr, lg, lb] = hexToRgb(layerHex);
        ctx.beginPath();
        const amp = (activePlaying ? 10 + lowEnergy * 24 + highEnergy * 18 : 6) * (1 - layer * 0.18);
        const freqScale = 0.006 + layer * 0.0028;

        for (let x = 0; x <= w; x += 8) {
          let sampleOffset = 0;
          if (timeBuf && activePlaying) {
            const tIdx = Math.min(timeBuf.length - 1, Math.floor((x / w) * timeBuf.length));
            sampleOffset = ((timeBuf[tIdx] - 128) / 128) * (24 - layer * 4);
          }
          const y =
            horizonY +
            Math.sin(x * freqScale + phase * (1 + layer * 0.25) + layer * 1.4) * amp +
            Math.cos(x * freqScale * 0.5 - phase * 0.7) * (amp * 0.45) +
            sampleOffset;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle = `rgba(${lr}, ${lg}, ${lb}, ${(0.52 - layer * 0.1).toFixed(3)})`;
        ctx.lineWidth = layer === 0 ? 1.75 : 1.1;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(w, horizonY);
      ctx.strokeStyle = 'rgba(230, 233, 240, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const steps = getActiveChordSteps(state.harmony);
  const currentStep = steps[liveChord.chordIndex % steps.length] ?? steps[0];
  const staticVoicing = buildChordVoicing(
    state.harmony.rootNote,
    state.harmony.scale,
    currentStep,
    3,
  );
  const chordSymbol = isPlaying ? liveChord.symbol : staticVoicing.symbol;
  const chordRoman = isPlaying ? liveChord.roman : staticVoicing.roman;
  const scaleLabel = SCALE_DEFINITIONS[state.harmony.scale].label;
  const smoothStopSec = Math.max(4, Math.min(6, state.master.smoothStopSec ?? 4.5));

  return (
    <section
      aria-label="Visualizador y transporte principal"
      className="relative border-b border-[#1D2230] bg-[#0B0D13]"
    >
      <div className="relative min-h-[172px] md:min-h-[164px] w-full overflow-hidden flex flex-col justify-between">
        <canvas
          ref={canvasRef}
          data-testid="horizon-visualizer"
          className="absolute inset-0 block w-full h-full"
        />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0A0C10]/65 via-[#0A0C10]/15 to-[#0A0C10]/85" />

        {/* Top row: Key/BPM metadata, Active Chord & Clickable Progression Strip */}
        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 md:px-6 pt-3 pb-2 flex items-start justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs text-[#A1AAC0] truncate">
              {state.harmony.rootNote} {scaleLabel} · {state.harmony.bpm} BPM · Semilla #{state.harmony.seed}
            </p>
            <div className="flex items-baseline gap-2.5">
              <span
                data-testid="active-chord-symbol"
                className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-[#F5F7FC]"
              >
                {chordSymbol}
              </span>
              <span className="font-mono text-sm text-[#E5A94C]">{chordRoman}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenHarmony}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#111520]/85 border border-[#232A3B] hover:border-[#E5A94C]/60 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
            aria-label="Abrir editor de progresión de acordes"
          >
            {steps.map((step, idx) => {
              const v = buildChordVoicing(state.harmony.rootNote, state.harmony.scale, step, 3);
              const isCurrent = idx === liveChord.chordIndex % steps.length;
              return (
                <span
                  key={idx}
                  className={`px-2 py-0.5 rounded font-mono text-xs transition-colors ${
                    isCurrent
                      ? 'bg-[#E5A94C] text-[#0A0C10] font-semibold'
                      : 'text-[#8F98AE]'
                  }`}
                >
                  {v.symbol}
                </span>
              );
            })}
          </button>
        </div>

        {/* Bottom row: Master Transport Bar with Smooth Stop & Dual Recording */}
        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 md:px-6 pt-2 pb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              onDoubleClick={() => {
                if (isPlaying || isStopping) onEmergencyStop();
              }}
              data-testid="play-toggle-btn"
              title={
                isPlaying
                  ? `Clic: detención orgánica (${smoothStopSec.toFixed(1)}s + colas wet) · Doble clic o Esc: parada rápida (0.4s)`
                  : 'Reproducir estudio generativo [Espacio]'
              }
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                isStopping
                  ? 'bg-[#3A2B14] border border-[#E5A94C] text-[#FAD48E]'
                  : isPlaying
                    ? 'bg-[#F3F5FA] text-[#0A0C10] hover:bg-white'
                    : 'bg-[#E5A94C] text-[#0A0C10] hover:bg-[#EEB964]'
              }`}
            >
              {isStopping ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Descendiendo...</span>
                </>
              ) : isPlaying ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Detener ({smoothStopSec.toFixed(1)}s)</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Reproducir</span>
                </>
              )}
            </button>

            <DualRecordingBar
              status={recordingStatus}
              onToggleInstantRecord={onToggleInstantRecord}
              onToggleSequenceRecord={onToggleSequenceRecord}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNewSeed}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[#121621]/90 border border-[#262D40] text-[#C8CFDF] hover:text-white hover:border-[#3D4761] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Variar Secuencia</span>
            </button>

            <button
              type="button"
              onClick={onRandomLandscape}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-[#121621]/90 border border-[#262D40] text-[#C8CFDF] hover:text-white hover:border-[#3D4761] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
            >
              <Dices className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paisaje Aleatorio</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
