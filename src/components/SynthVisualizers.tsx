import React, { useMemo } from 'react';
import type { FilterKind, OscillatorWave } from '../audio/types';

const TE_BG = '#08090C';
const TE_ORANGE = '#FF5A1F';
const TE_CYAN = '#22D3EE';
const TE_WHITE = '#F4F6FA';
const TE_LIME = '#A3E635';

/* -------------------------------------------------------------------------- */
/* 1. ADSR ENVELOPE GEOMETRIC VISUALIZER (OP-1 / OP-XY style)                 */
/* -------------------------------------------------------------------------- */
export interface TeAdsrDisplayProps {
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  compact?: boolean;
}

export const TeAdsrDisplay: React.FC<TeAdsrDisplayProps> = ({
  attack,
  decay,
  sustain,
  release,
  compact = false,
}) => {
  const w = 260;
  const h = compact ? 74 : 88;
  const padX = 12;
  const padTop = 14;
  const padBot = 14;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBot;

  const { ax, dx, sxEnd, rx, sustainY } = useMemo(() => {
    const aNorm = Math.max(0.06, Math.min(0.28, (Math.sqrt(Math.max(0.01, attack)) / Math.sqrt(6)) * 0.28));
    const dNorm = Math.max(0.06, Math.min(0.26, (Math.sqrt(Math.max(0.04, decay)) / Math.sqrt(5)) * 0.26));
    const rNorm = Math.max(0.08, Math.min(0.32, (Math.sqrt(Math.max(0.08, release)) / Math.sqrt(10)) * 0.32));
    const sHold = Math.max(0.14, 1 - aNorm - dNorm - rNorm);
    const total = aNorm + dNorm + sHold + rNorm;

    const axPos = padX + (aNorm / total) * plotW;
    const dxPos = axPos + (dNorm / total) * plotW;
    const sxPos = dxPos + (sHold / total) * plotW;
    const rxPos = padX + plotW;
    const sY = padTop + (1 - Math.max(0.02, Math.min(1, sustain))) * plotH;

    return { ax: axPos, dx: dxPos, sxEnd: sxPos, rx: rxPos, sustainY: sY };
  }, [attack, decay, sustain, release, plotW, plotH]);

  const baseY = padTop + plotH;

  return (
    <div
      className="rounded-lg border border-white/10 overflow-hidden"
      style={{ backgroundColor: TE_BG }}
    >
      <div className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-white/[0.06] text-[9px] font-mono uppercase tracking-[0.1em] text-slate-400 whitespace-nowrap overflow-hidden">
        <span className="shrink-0">ADSR</span>
        <span className="tabular-nums text-slate-300 truncate">
          <span style={{ color: TE_ORANGE }}>A</span> {attack.toFixed(1)}s ·{' '}
          <span style={{ color: TE_CYAN }}>D</span> {decay.toFixed(1)}s ·{' '}
          <span style={{ color: TE_WHITE }}>S</span> {Math.round(sustain * 100)}% ·{' '}
          <span style={{ color: TE_LIME }}>R</span> {release.toFixed(1)}s
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full block"
        style={{ height: compact ? 74 : 88 }}
        aria-label="Curva envolvente ADSR"
      >
        {/* Hairline technical grid */}
        {[0.25, 0.5, 0.75].map((g) => (
          <line
            key={`h-${g}`}
            x1={padX}
            x2={w - padX}
            y1={padTop + plotH * g}
            y2={padTop + plotH * g}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="0.75"
          />
        ))}
        {[ax, dx, sxEnd].map((gx, i) => (
          <line
            key={`v-${i}`}
            x1={gx}
            x2={gx}
            y1={padTop - 2}
            y2={baseY}
            stroke="rgba(255,255,255,0.08)"
            strokeDasharray="2 3"
            strokeWidth="0.75"
          />
        ))}

        {/* Baseline */}
        <line x1={padX} x2={rx} y1={baseY} y2={baseY} stroke="rgba(255,255,255,0.14)" strokeWidth="1" />

        {/* Subtle geometric fill under curve */}
        <path
          d={`M ${padX} ${baseY} L ${ax} ${padTop} L ${dx} ${sustainY} L ${sxEnd} ${sustainY} L ${rx} ${baseY} Z`}
          fill="rgba(34,211,238,0.07)"
        />

        {/* Colored segments: A (orange), D (cyan), S (white), R (lime) */}
        <line x1={padX} y1={baseY} x2={ax} y2={padTop} stroke={TE_ORANGE} strokeWidth="2.2" strokeLinecap="round" />
        <line x1={ax} y1={padTop} x2={dx} y2={sustainY} stroke={TE_CYAN} strokeWidth="2.2" strokeLinecap="round" />
        <line
          x1={dx}
          y1={sustainY}
          x2={sxEnd}
          y2={sustainY}
          stroke={TE_WHITE}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <line x1={sxEnd} y1={sustainY} x2={rx} y2={baseY} stroke={TE_LIME} strokeWidth="2.2" strokeLinecap="round" />

        {/* Control nodes */}
        <circle cx={ax} cy={padTop} r="3" fill={TE_BG} stroke={TE_ORANGE} strokeWidth="1.8" />
        <circle cx={dx} cy={sustainY} r="3" fill={TE_BG} stroke={TE_CYAN} strokeWidth="1.8" />
        <circle cx={sxEnd} cy={sustainY} r="3" fill={TE_BG} stroke={TE_WHITE} strokeWidth="1.8" />
        <circle cx={rx} cy={baseY} r="2.6" fill={TE_BG} stroke={TE_LIME} strokeWidth="1.6" />
      </svg>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. FILTER FREQUENCY RESPONSE CURVE (LPF / BPF / HPF / DUAL BAND)           */
/* -------------------------------------------------------------------------- */
export interface TeFilterDisplayProps {
  mode: FilterKind | 'band';
  cutoffHz: number;
  highPassHz?: number;
  resonance?: number;
  height?: number;
}

const MIN_FREQ = 20;
const MAX_FREQ = 20000;

function freqToNormX(hz: number): number {
  const clamped = Math.max(MIN_FREQ, Math.min(MAX_FREQ, hz));
  return Math.log10(clamped / MIN_FREQ) / Math.log10(MAX_FREQ / MIN_FREQ);
}

function biquadMagDb(
  freq: number,
  cutoff: number,
  q: number,
  type: FilterKind,
): number {
  const w = freq / Math.max(10, cutoff);
  const w2 = w * w;
  const safeQ = Math.max(0.45, Math.min(14, q));
  const denom = Math.sqrt(Math.pow(1 - w2, 2) + Math.pow(w / safeQ, 2));
  let mag = 1;
  if (type === 'lowpass') {
    mag = 1 / Math.max(1e-5, denom);
  } else if (type === 'highpass') {
    mag = w2 / Math.max(1e-5, denom);
  } else {
    // bandpass
    mag = (w / safeQ) / Math.max(1e-5, denom);
  }
  const db = 20 * Math.log10(Math.max(1e-4, mag));
  return Math.max(-30, Math.min(15, db));
}

export const TeFilterDisplay: React.FC<TeFilterDisplayProps> = ({
  mode,
  cutoffHz,
  highPassHz = 24,
  resonance = 1.0,
  height = 88,
}) => {
  const w = 260;
  const h = height;
  const padX = 12;
  const padTop = 12;
  const padBot = 16;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBot;

  const dbToY = (db: number) => {
    // +15 dB at top, -30 dB at bottom
    const norm = (15 - db) / 45;
    return padTop + Math.max(0, Math.min(1, norm)) * plotH;
  };

  const { curvePath, fillPath, cutoffX, hpfX, peakY } = useMemo(() => {
    const steps = 64;
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const f = MIN_FREQ * Math.pow(MAX_FREQ / MIN_FREQ, t);
      let db = 0;
      if (mode === 'band') {
        const dbHp = biquadMagDb(f, highPassHz, 0.72, 'highpass');
        const dbLp = biquadMagDb(f, cutoffHz, 0.72, 'lowpass');
        db = Math.max(-30, Math.min(12, dbHp + dbLp));
      } else {
        db = biquadMagDb(f, cutoffHz, resonance, mode);
      }
      const x = padX + t * plotW;
      const y = dbToY(db);
      pts.push([x, y]);
    }
    const lineD = pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const baseY = padTop + plotH;
    const areaD = `${lineD} L ${(padX + plotW).toFixed(1)} ${baseY.toFixed(1)} L ${padX.toFixed(1)} ${baseY.toFixed(1)} Z`;

    const cX = padX + freqToNormX(cutoffHz) * plotW;
    const hX = padX + freqToNormX(highPassHz) * plotW;
    const cDb =
      mode === 'band'
        ? biquadMagDb(cutoffHz, highPassHz, 0.72, 'highpass') + biquadMagDb(cutoffHz, cutoffHz, 0.72, 'lowpass')
        : biquadMagDb(cutoffHz, cutoffHz, resonance, mode);

    return {
      curvePath: lineD,
      fillPath: areaD,
      cutoffX: cX,
      hpfX: hX,
      peakY: dbToY(Math.max(-30, Math.min(15, cDb))),
    };
  }, [mode, cutoffHz, highPassHz, resonance, plotW, plotH]);

  const zeroDbY = dbToY(0);
  const gridFreqs = [100, 1000, 10000];

  const formatHzShort = (hz: number) =>
    hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)}kHz` : `${Math.round(hz)}Hz`;

  const modeTag =
    mode === 'band'
      ? 'HPF + LPF'
      : mode === 'lowpass'
        ? 'LPF'
        : mode === 'highpass'
          ? 'HPF'
          : 'BPF';

  return (
    <div
      className="rounded-lg border border-white/10 overflow-hidden"
      style={{ backgroundColor: TE_BG }}
    >
      <div className="flex items-center justify-between px-2.5 py-1 border-b border-white/[0.06] text-[9px] font-mono uppercase tracking-[0.16em] text-slate-400">
        <span>FLT • {modeTag}</span>
        <span className="tabular-nums text-slate-300">
          {mode === 'band' ? (
            <>
              <span style={{ color: TE_CYAN }}>HP</span> {formatHzShort(highPassHz)} ·{' '}
              <span style={{ color: TE_ORANGE }}>LP</span> {formatHzShort(cutoffHz)}
            </>
          ) : (
            <>
              <span style={{ color: TE_ORANGE }}>F</span> {formatHzShort(cutoffHz)} ·{' '}
              <span style={{ color: TE_CYAN }}>Q</span> {resonance.toFixed(1)}
            </>
          )}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full block"
        style={{ height }}
        aria-label="Curva de respuesta del filtro"
      >
        {/* 0dB reference line */}
        <line
          x1={padX}
          x2={w - padX}
          y1={zeroDbY}
          y2={zeroDbY}
          stroke="rgba(255,255,255,0.12)"
          strokeDasharray="3 3"
          strokeWidth="0.75"
        />

        {/* Decade grid lines */}
        {gridFreqs.map((f) => {
          const gx = padX + freqToNormX(f) * plotW;
          return (
            <g key={f}>
              <line
                x1={gx}
                x2={gx}
                y1={padTop}
                y2={padTop + plotH}
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="0.75"
              />
              <text
                x={gx}
                y={h - 4}
                textAnchor="middle"
                fill="rgba(148,163,184,0.65)"
                fontSize="7.5"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
              >
                {f >= 1000 ? `${f / 1000}k` : f}
              </text>
            </g>
          );
        })}

        {/* Area & Curve */}
        <path d={fillPath} fill="rgba(255,90,31,0.11)" />
        <path d={curvePath} fill="none" stroke={TE_WHITE} strokeWidth="2" strokeLinejoin="round" />

        {/* HPF crosshair in dual band mode */}
        {mode === 'band' && (
          <g>
            <line
              x1={hpfX}
              x2={hpfX}
              y1={padTop}
              y2={padTop + plotH}
              stroke={TE_CYAN}
              strokeWidth="1.2"
              strokeDasharray="2 2"
            />
            <circle cx={hpfX} cy={zeroDbY + 4} r="3" fill={TE_BG} stroke={TE_CYAN} strokeWidth="1.8" />
          </g>
        )}

        {/* Cutoff crosshair & resonance peak node */}
        <line
          x1={cutoffX}
          x2={cutoffX}
          y1={padTop}
          y2={padTop + plotH}
          stroke={TE_ORANGE}
          strokeWidth="1.2"
          strokeDasharray="2 2"
        />
        <circle cx={cutoffX} cy={peakY} r="3.4" fill={TE_BG} stroke={TE_ORANGE} strokeWidth="2" />
      </svg>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. OSCILLATOR & MIX WAVEFORM VISOR (OP-1 style composite wave)             */
/* -------------------------------------------------------------------------- */
export interface TeOscMixDisplayProps {
  osc1Wave: OscillatorWave;
  osc1Octave: number;
  osc2Wave?: OscillatorWave;
  osc2Octave?: number;
  oscMix?: number; // 0..1 (0=osc1, 1=osc2)
  detuneCents: number;
  subLevel?: number;
  noiseLevel?: number;
  noiseType?: 'none' | 'white' | 'pink';
  label?: string;
}

function evalWave(wave: OscillatorWave, phaseRad: number): number {
  const p = ((phaseRad / (Math.PI * 2)) % 1 + 1) % 1;
  switch (wave) {
    case 'sine':
      return Math.sin(phaseRad);
    case 'triangle':
      return 1 - 4 * Math.abs(Math.round(p - 0.25) - (p - 0.25));
    case 'sawtooth':
      return 2 * (p - Math.floor(p + 0.5));
    case 'square':
      return p < 0.5 ? 0.85 : -0.85;
  }
}

export const TeOscMixDisplay: React.FC<TeOscMixDisplayProps> = ({
  osc1Wave,
  osc1Octave,
  osc2Wave,
  osc2Octave = 0,
  oscMix = 0.5,
  detuneCents,
  subLevel = 0,
  noiseLevel = 0,
  noiseType = 'none',
  label = 'OSC • WAVEFORM',
}) => {
  const w = 260;
  const h = 76;
  const padX = 10;
  const midY = h / 2;
  const amp = 22;

  const { mainPath, subPath } = useMemo(() => {
    const samples = 110;
    const cycles = 2.5;
    const f1 = Math.pow(2, Math.max(-1, Math.min(1, osc1Octave * 0.5)));
    const f2 = Math.pow(2, Math.max(-1, Math.min(1, osc2Octave * 0.5))) * (1 + detuneCents / 1200);
    const hasOsc2 = Boolean(osc2Wave);
    const w1Weight = hasOsc2 ? 1 - oscMix * 0.72 : 1;
    const w2Weight = hasOsc2 ? 0.28 + oscMix * 0.72 : 0;

    const mainPts: string[] = [];
    const subPts: string[] = [];

    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const x = padX + t * (w - padX * 2);
      const basePhase = t * cycles * Math.PI * 2;
      const y1 = evalWave(osc1Wave, basePhase * f1);
      const y2 = osc2Wave
        ? evalWave(osc2Wave, basePhase * f2 + 0.45)
        : evalWave(osc1Wave, basePhase * f1 * (1 + detuneCents / 900) + 0.35);
      const subSample = subLevel > 0.01 ? Math.sin(basePhase * 0.5) * subLevel * 0.65 : 0;

      // Deterministic pseudo-noise jitter for visual texture
      const noiseJitter =
        noiseType !== 'none' && noiseLevel > 0.01
          ? Math.sin(i * 47.3 + i * i * 0.13) * noiseLevel * (noiseType === 'white' ? 0.45 : 0.28)
          : 0;

      const combined = hasOsc2
        ? (y1 * w1Weight + y2 * w2Weight) / Math.max(0.6, w1Weight + w2Weight)
        : detuneCents !== 0
          ? y1 * 0.65 + y2 * 0.35
          : y1;

      const clamped = Math.max(-1.15, Math.min(1.15, combined * 0.82 + subSample * 0.45 + noiseJitter));
      const py = midY - clamped * amp;
      mainPts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${py.toFixed(1)}`);

      if (subLevel > 0.01) {
        const sy = midY - Math.sin(basePhase * 0.5) * subLevel * amp * 0.8;
        subPts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${sy.toFixed(1)}`);
      }
    }

    return { mainPath: mainPts.join(' '), subPath: subPts.join(' ') };
  }, [osc1Wave, osc1Octave, osc2Wave, osc2Octave, oscMix, detuneCents, subLevel, noiseLevel, noiseType]);

  return (
    <div
      className="rounded-lg border border-white/10 overflow-hidden"
      style={{ backgroundColor: TE_BG }}
    >
      <div className="flex items-center justify-between px-2.5 py-1 border-b border-white/[0.06] text-[9px] font-mono uppercase tracking-[0.16em] text-slate-400">
        <span>{label}</span>
        <span className="tabular-nums text-slate-300">
          {osc1Wave.slice(0, 3)}
          {osc2Wave ? ` + ${osc2Wave.slice(0, 3)}` : ''} · {detuneCents > 0 ? `+${detuneCents}` : detuneCents}c
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full block"
        style={{ height: 76 }}
        aria-label="Forma de onda resultante de osciladores"
      >
        {/* Center zero-crossing & quadrant grid */}
        <line x1={padX} x2={w - padX} y1={midY} y2={midY} stroke="rgba(255,255,255,0.12)" strokeWidth="0.75" />
        {[0.25, 0.5, 0.75].map((gx) => (
          <line
            key={gx}
            x1={padX + gx * (w - padX * 2)}
            x2={padX + gx * (w - padX * 2)}
            y1={8}
            y2={h - 8}
            stroke="rgba(255,255,255,0.05)"
            strokeWidth="0.75"
          />
        ))}

        {/* Sub-oscillator sine silhouette */}
        {subPath && (
          <path d={subPath} fill="none" stroke={TE_LIME} strokeOpacity="0.55" strokeWidth="1.2" strokeDasharray="3 2" />
        )}

        {/* Composite oscillator waveform */}
        <path d={mainPath} fill="none" stroke={TE_CYAN} strokeWidth="2" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. LFO + DELAY ECHOES + REVERB CONCENTRIC SPACE MICRO-VISOR                */
/* -------------------------------------------------------------------------- */
export interface TeLfoFxDisplayProps {
  lfoRate: number;
  lfoDepth: number;
  lfoTarget: 'filter' | 'volume';
  reverbSend: number;
  delaySend: number;
}

export const TeLfoFxDisplay: React.FC<TeLfoFxDisplayProps> = ({
  lfoRate,
  lfoDepth,
  lfoTarget,
  reverbSend,
  delaySend,
}) => {
  const lfoPath = useMemo(() => {
    const pts: string[] = [];
    const cycles = Math.max(0.8, Math.min(5, lfoRate * 1.4));
    const amp = 3 + lfoDepth * 16;
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const x = 8 + t * 92;
      const y = 32 - Math.sin(t * cycles * Math.PI * 2) * amp;
      pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [lfoRate, lfoDepth]);

  const echoBars = [0, 1, 2, 3, 4].map((i) => {
    const decay = Math.pow(0.68, i);
    const hVal = Math.max(3, Math.round(delaySend * 36 * decay));
    return { x: 122 + i * 11, h: hVal, opacity: 0.9 - i * 0.14 };
  });

  const revRings = [1, 2, 3].map((ring) => ({
    r: 4 + ring * (4.5 + reverbSend * 4.5),
    opacity: Math.max(0.15, reverbSend * (0.95 - ring * 0.24)),
  }));

  return (
    <div
      className="rounded-lg border border-white/10 overflow-hidden"
      style={{ backgroundColor: TE_BG }}
    >
      <div className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-white/[0.06] text-[9px] font-mono uppercase tracking-[0.1em] text-slate-400 whitespace-nowrap overflow-hidden">
        <span className="shrink-0">MOD•FX</span>
        <span className="tabular-nums text-slate-300 truncate">
          {lfoRate.toFixed(2)}Hz ({lfoTarget === 'filter' ? 'FLT' : 'AMP'}) · D {Math.round(delaySend * 100)}% · R{' '}
          {Math.round(reverbSend * 100)}%
        </span>
      </div>
      <svg viewBox="0 0 260 64" className="w-full block h-16" aria-label="Indicador de LFO, Delay y Reverb">
        {/* Dividers */}
        <line x1="110" x2="110" y1="8" y2="56" stroke="rgba(255,255,255,0.08)" strokeWidth="0.75" />
        <line x1="184" x2="184" y1="8" y2="56" stroke="rgba(255,255,255,0.08)" strokeWidth="0.75" />

        {/* Left: LFO wave */}
        <line x1="8" x2="100" y1="32" y2="32" stroke="rgba(255,255,255,0.1)" strokeWidth="0.75" />
        <path d={lfoPath} fill="none" stroke={TE_LIME} strokeWidth="1.8" />
        <circle
          cx={54}
          cy={32 - Math.sin(Math.PI * 0.5) * (3 + lfoDepth * 16)}
          r="2.6"
          fill={TE_LIME}
        />
        <text x="8" y="58" fill="rgba(148,163,184,0.65)" fontSize="7" fontFamily="monospace">
          LFO
        </text>

        {/* Middle: Delay stepped echo bars */}
        <line x1="118" x2="176" y1="48" y2="48" stroke="rgba(255,255,255,0.12)" strokeWidth="0.75" />
        {echoBars.map((bar, idx) => (
          <rect
            key={idx}
            x={bar.x}
            y={48 - bar.h}
            width="6"
            height={bar.h}
            rx="1"
            fill={TE_ORANGE}
            fillOpacity={Math.max(0.16, bar.opacity * Math.max(0.25, delaySend))}
          />
        ))}
        <text x="120" y="58" fill="rgba(148,163,184,0.65)" fontSize="7" fontFamily="monospace">
          ECHO
        </text>

        {/* Right: Reverb concentric rings */}
        <circle cx="222" cy="30" r="2.5" fill={TE_CYAN} />
        {revRings.map((ring, idx) => (
          <circle
            key={idx}
            cx="222"
            cy="30"
            r={ring.r}
            fill="none"
            stroke={TE_CYAN}
            strokeWidth="1.25"
            strokeOpacity={ring.opacity}
          />
        ))}
        <text x="192" y="58" fill="rgba(148,163,184,0.65)" fontSize="7" fontFamily="monospace">
          SPACE
        </text>
      </svg>
    </div>
  );
};
