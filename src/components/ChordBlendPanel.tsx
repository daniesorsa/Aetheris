import React from 'react';
import { Blend, RotateCcw } from 'lucide-react';
import { DEFAULT_CHORD_BLEND, normalizeChordBlend } from '../audio/chordBlend';
import type { ChordBlendParams } from '../audio/types';
import { PrecisionSlider } from './PrecisionSlider';

interface ChordBlendPanelProps {
  chordBlend?: ChordBlendParams;
  onChange: (updater: (prev: ChordBlendParams) => ChordBlendParams) => void;
}

export const ChordBlendPanel: React.FC<ChordBlendPanelProps> = ({
  chordBlend,
  onChange,
}) => {
  const safe = normalizeChordBlend(chordBlend);

  return (
    <section
      aria-label="Cambios suaves entre acordes"
      data-testid="chord-blend-panel"
      className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-3.5"
    >
      {/* Header + Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-[#1C2130]">
        <div className="flex items-center gap-2.5 min-w-0">
          <Blend
            className={`w-4 h-4 shrink-0 ${safe.enabled ? 'text-[#55CBE8]' : 'text-[#7E879E]'}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="font-display text-sm md:text-base font-semibold text-[#F4F6FB]">
              Cambios Suaves (Mezcla de Acordes)
            </h2>
            <p className="text-[11px] text-[#8D96AC]">
              {safe.enabled
                ? `Mezcla activa: superpone ${safe.blendPercent}% del acorde anterior (${safe.decaySec.toFixed(1)} s decay · ${safe.transitionTimeSec.toFixed(1)} s transición)`
                : 'Desactivado: cambios rígidos y estructurados exactos al compás'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="chord-blend-toggle-btn"
            aria-pressed={safe.enabled}
            onClick={() => onChange((prev) => ({ ...normalizeChordBlend(prev), enabled: !safe.enabled }))}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B8D8] ${
              safe.enabled
                ? 'bg-[#12303D] border-[#42B8D8] text-[#B8EFFC]'
                : 'bg-[#141925] border-[#273046] text-[#C8CFDF] hover:border-[#42B8D8]/60 hover:text-white'
            }`}
          >
            <span>{safe.enabled ? 'Mezcla Suave: ON' : 'Rígido / Estructurado'}</span>
          </button>

          <button
            type="button"
            data-testid="chord-blend-reset-btn"
            aria-label="Restablecer parámetros de cambios suaves"
            onClick={() =>
              onChange((prev) => ({
                ...DEFAULT_CHORD_BLEND,
                enabled: normalizeChordBlend(prev).enabled,
              }))
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] text-[#9AA3B8] hover:text-white bg-[#141925] border border-[#232A3C] transition-colors"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* 3 Required Parameters: Decay, Transition Time, Blend Percentage */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-3 gap-4 transition-opacity ${
          safe.enabled ? 'opacity-100' : 'opacity-55'
        }`}
      >
        <PrecisionSlider
          label="Decay de mezcla"
          value={safe.decaySec}
          min={0.5}
          max={10.0}
          step={0.1}
          displayValue={`${safe.decaySec.toFixed(1)} s`}
          defaultValue={DEFAULT_CHORD_BLEND.decaySec}
          accentColor="#42B8D8"
          compact
          onChange={(val) =>
            onChange((prev) => ({
              ...normalizeChordBlend(prev),
              decaySec: Number(val.toFixed(1)),
            }))
          }
        />

        <PrecisionSlider
          label="Tiempo de transición"
          value={safe.transitionTimeSec}
          min={0.2}
          max={6.0}
          step={0.1}
          displayValue={`${safe.transitionTimeSec.toFixed(1)} s`}
          defaultValue={DEFAULT_CHORD_BLEND.transitionTimeSec}
          accentColor="#E5A94C"
          compact
          onChange={(val) =>
            onChange((prev) => ({
              ...normalizeChordBlend(prev),
              transitionTimeSec: Number(val.toFixed(1)),
            }))
          }
        />

        <PrecisionSlider
          label="Porcentaje del acorde mezclado"
          value={safe.blendPercent}
          min={0}
          max={100}
          step={1}
          displayValue={`${safe.blendPercent}%`}
          defaultValue={DEFAULT_CHORD_BLEND.blendPercent}
          accentColor="#A776F2"
          compact
          onChange={(val) =>
            onChange((prev) => ({
              ...normalizeChordBlend(prev),
              blendPercent: Math.round(val),
            }))
          }
        />
      </div>
    </section>
  );
};
