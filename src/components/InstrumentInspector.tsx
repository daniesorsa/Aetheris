import React from 'react';
import { RotateCcw } from 'lucide-react';
import {
  formatHz,
  formatTimeMsOrSec,
  logFreqToNorm,
  normToLogFreq,
} from '../audio/dsp';
import type { FilterKind, LfoTarget, WorldChannelState } from '../audio/types';
import { PrecisionSlider } from './PrecisionSlider';

interface InstrumentInspectorProps {
  channel: WorldChannelState;
  defaultChannel: WorldChannelState;
  onChange: (updater: (ch: WorldChannelState) => WorldChannelState) => void;
  onResetChannel: () => void;
}

const FILTER_TYPES: readonly { id: FilterKind; label: string }[] = [
  { id: 'lowpass', label: 'Lowpass' },
  { id: 'bandpass', label: 'Bandpass' },
  { id: 'highpass', label: 'Highpass' },
];

const OCTAVES: readonly (-2 | -1 | 0 | 1 | 2)[] = [-2, -1, 0, 1, 2];

const LFO_TARGETS: readonly { id: LfoTarget; label: string }[] = [
  { id: 'filter', label: 'Filtro (Cutoff)' },
  { id: 'volume', label: 'Volumen' },
];

export const InstrumentInspector: React.FC<InstrumentInspectorProps> = ({
  channel,
  defaultChannel,
  onChange,
  onResetChannel,
}) => {
  // Compute SVG path for ADSR envelope curve preview
  const { attack, decay, sustain, release } = channel.adsr;
  const totalT = Math.max(0.5, attack + decay + 2.2 + release);
  const w = 260;
  const h = 56;
  const padY = 6;
  const usableH = h - padY * 2;

  const xA = (attack / totalT) * w;
  const xD = ((attack + decay) / totalT) * w;
  const xS = ((attack + decay + 2.2) / totalT) * w;
  const xR = w;
  const yS = padY + (1 - sustain) * usableH;

  const adsrPath = `M 0 ${h - padY} L ${xA.toFixed(1)} ${padY} L ${xD.toFixed(1)} ${yS.toFixed(1)} L ${xS.toFixed(1)} ${yS.toFixed(1)} L ${xR.toFixed(1)} ${h - padY}`;
  const adsrFill = `${adsrPath} L 0 ${h - padY} Z`;

  return (
    <section
      aria-label={`Inspector de instrumento: ${channel.name}`}
      data-testid="instrument-inspector"
      className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-5"
    >
      {/* Inspector Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#1C2130]">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="w-4 h-1 rounded-full shrink-0"
              style={{ backgroundColor: channel.color }}
            />
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              {channel.name}
            </h2>
          </div>
          <p className="text-xs text-[#8D96AC]">{channel.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onResetChannel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#161B26] border border-[#262E41] text-[#B8C1D6] hover:text-white hover:border-[#3D4761] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Restablecer timbre</span>
        </button>
      </div>

      {/* 4 Structured Sculpting Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {/* Column 1: Envolvente ADSR */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold text-[#D6DCEB]">Envolvente (ADSR)</h3>

          {/* Live SVG ADSR Curve */}
          <div className="bg-[#0B0D13] border border-[#1B202E] rounded-md p-2">
            <svg
              viewBox={`0 0 ${w} ${h}`}
              className="w-full h-14 overflow-visible"
              aria-hidden="true"
            >
              <path d={adsrFill} fill={channel.color} fillOpacity={0.14} />
              <path
                d={adsrPath}
                fill="none"
                stroke={channel.color}
                strokeWidth={1.75}
                strokeLinejoin="round"
              />
            </svg>
          </div>

          <PrecisionSlider
            label="Attack"
            value={channel.adsr.attack}
            min={0.005}
            max={6.0}
            step={0.005}
            displayValue={formatTimeMsOrSec(channel.adsr.attack)}
            defaultValue={defaultChannel.adsr.attack}
            accentColor={channel.color}
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, attack: val } }))
            }
          />
          <PrecisionSlider
            label="Decay"
            value={channel.adsr.decay}
            min={0.05}
            max={6.0}
            step={0.05}
            displayValue={formatTimeMsOrSec(channel.adsr.decay)}
            defaultValue={defaultChannel.adsr.decay}
            accentColor={channel.color}
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, decay: val } }))
            }
          />
          <PrecisionSlider
            label="Sustain"
            value={channel.adsr.sustain}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(channel.adsr.sustain * 100)}%`}
            defaultValue={defaultChannel.adsr.sustain}
            accentColor={channel.color}
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, sustain: val } }))
            }
          />
          <PrecisionSlider
            label="Release"
            value={channel.adsr.release}
            min={0.08}
            max={10.0}
            step={0.05}
            displayValue={formatTimeMsOrSec(channel.adsr.release)}
            defaultValue={defaultChannel.adsr.release}
            accentColor={channel.color}
            compact
            onChange={(val) =>
              onChange((prev) => ({ ...prev, adsr: { ...prev.adsr, release: val } }))
            }
          />
        </div>

        {/* Column 2: Filtro y Frecuencias */}
        <div className="space-y-4">
          <h3 className="text-xs font-semibold text-[#D6DCEB]">Filtro y Frecuencias</h3>

          <div className="space-y-1.5">
            <span className="text-xs text-[#9AA3B8]">Tipo de filtro</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
              {FILTER_TYPES.map((ft) => {
                const active = channel.filter.type === ft.id;
                return (
                  <button
                    key={ft.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        filter: { ...prev.filter, type: ft.id },
                      }))
                    }
                    className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#21283B] text-white'
                        : 'text-[#8992A8] hover:text-[#D5DCEB]'
                    }`}
                  >
                    {ft.label}
                  </button>
                );
              })}
            </div>
          </div>

          <PrecisionSlider
            label="Frecuencia de corte (Cutoff)"
            value={logFreqToNorm(channel.filter.cutoff)}
            min={0}
            max={1}
            step={0.002}
            displayValue={formatHz(channel.filter.cutoff)}
            defaultValue={logFreqToNorm(defaultChannel.filter.cutoff)}
            accentColor={channel.color}
            onChange={(norm) =>
              onChange((prev) => ({
                ...prev,
                filter: { ...prev.filter, cutoff: Math.round(normToLogFreq(norm)) },
              }))
            }
          />

          <PrecisionSlider
            label="Resonancia (Q)"
            value={channel.filter.resonance}
            min={0.3}
            max={14}
            step={0.1}
            displayValue={`${channel.filter.resonance.toFixed(1)} Q`}
            defaultValue={defaultChannel.filter.resonance}
            accentColor={channel.color}
            onChange={(val) =>
              onChange((prev) => ({
                ...prev,
                filter: { ...prev.filter, resonance: val },
              }))
            }
          />
        </div>

        {/* Column 3: Tono, Octava y Detune */}
        <div className="space-y-4">
          <h3 className="text-xs font-semibold text-[#D6DCEB]">Tono y Carácter Analógico</h3>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#9AA3B8]">Octava</span>
              <span className="font-mono text-xs text-[#E6E9F0]">
                {channel.pitch.octave > 0 ? `+${channel.pitch.octave}` : channel.pitch.octave}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
              {OCTAVES.map((oct) => {
                const active = channel.pitch.octave === oct;
                return (
                  <button
                    key={oct}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        pitch: { ...prev.pitch, octave: oct },
                      }))
                    }
                    className={`py-1.5 font-mono text-xs rounded transition-colors ${
                      active
                        ? 'bg-[#E5A94C] text-[#0A0C10] font-semibold'
                        : 'text-[#8F98AE] hover:text-white'
                    }`}
                  >
                    {oct > 0 ? `+${oct}` : oct}
                  </button>
                );
              })}
            </div>
          </div>

          <PrecisionSlider
            label="Detune analógico (grosor coral)"
            value={channel.pitch.detune}
            min={0}
            max={50}
            step={1}
            displayValue={`${Math.round(channel.pitch.detune)} cents`}
            defaultValue={defaultChannel.pitch.detune}
            accentColor={channel.color}
            onChange={(val) =>
              onChange((prev) => ({
                ...prev,
                pitch: { ...prev.pitch, detune: val },
              }))
            }
          />

          <div className="pt-2 border-t border-[#1C2130] space-y-3">
            <h4 className="text-xs font-semibold text-[#D6DCEB]">Envíos de Efectos (Sends)</h4>
            <PrecisionSlider
              label="Reverb Send"
              value={channel.sends.reverb}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(channel.sends.reverb * 100)}%`}
              defaultValue={defaultChannel.sends.reverb}
              accentColor={channel.color}
              compact
              onChange={(val) =>
                onChange((prev) => ({
                  ...prev,
                  sends: { ...prev.sends, reverb: val },
                }))
              }
            />
            <PrecisionSlider
              label="Delay Send"
              value={channel.sends.delay}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(channel.sends.delay * 100)}%`}
              defaultValue={defaultChannel.sends.delay}
              accentColor={channel.color}
              compact
              onChange={(val) =>
                onChange((prev) => ({
                  ...prev,
                  sends: { ...prev.sends, delay: val },
                }))
              }
            />
          </div>
        </div>

        {/* Column 4: Modulación LFO */}
        <div className="space-y-4">
          <h3 className="text-xs font-semibold text-[#D6DCEB]">Modulación LFO</h3>

          <div className="space-y-1.5">
            <span className="text-xs text-[#9AA3B8]">Destino de respiración</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
              {LFO_TARGETS.map((t) => {
                const active = channel.lfo.target === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        lfo: { ...prev.lfo, target: t.id },
                      }))
                    }
                    className={`py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#21283B] text-white'
                        : 'text-[#8992A8] hover:text-[#D5DCEB]'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <PrecisionSlider
            label="Velocidad LFO"
            value={channel.lfo.rate}
            min={0.04}
            max={6.0}
            step={0.02}
            displayValue={`${channel.lfo.rate.toFixed(2)} Hz`}
            defaultValue={defaultChannel.lfo.rate}
            accentColor={channel.color}
            onChange={(val) =>
              onChange((prev) => ({
                ...prev,
                lfo: { ...prev.lfo, rate: val },
              }))
            }
          />

          <PrecisionSlider
            label="Profundidad LFO"
            value={channel.lfo.depth}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(channel.lfo.depth * 100)}%`}
            defaultValue={defaultChannel.lfo.depth}
            accentColor={channel.color}
            onChange={(val) =>
              onChange((prev) => ({
                ...prev,
                lfo: { ...prev.lfo, depth: val },
              }))
            }
          />
        </div>
      </div>
    </section>
  );
};
