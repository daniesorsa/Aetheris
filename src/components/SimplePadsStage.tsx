import React, { useMemo } from 'react';
import { Play, Square, Volume2 } from 'lucide-react';
import { formatHz, logFreqToNorm, normToLogFreq } from '../audio/dsp';
import { WORLD_ORDER } from '../audio/presets';
import {
  buildSimplePadVoicing,
  SIMPLE_PAD_ALTERATIONS,
  SIMPLE_PAD_KEYS,
} from '../audio/simplePads';
import type {
  CustomSoundPatch,
  SimplePadAlteration,
  SimplePadConfig,
  StudioState,
} from '../audio/types';
import { PrecisionSlider } from './PrecisionSlider';
import { TeFilterDisplay } from './SynthVisualizers';

interface SimplePadsStageProps {
  state: StudioState;
  customSounds: CustomSoundPatch[];
  config: SimplePadConfig;
  isPlaying: boolean;
  isStopping: boolean;
  onConfigChange: (patch: Partial<SimplePadConfig>, autoStart?: boolean) => void;
  onTogglePlay: () => void;
  onEmergencyStop: () => void;
  onMasterChange: (patch: Partial<StudioState['master']>) => void;
}

/**
 * STRICT MINIMALISM STAGE ("Pads Simples")
 * Designed exclusively for live stage musicians: displays ONLY the 4 essential controls:
 * 1. Single Pad Base selector (8 base worlds + user custom sounds)
 * 2. Side-by-side Major & Minor 12-key tonal subwindows
 * 3. Alteration selector (Natural, Sus2, Sus4, Add9, 7, Maj7)
 * 4. Direct LPF / HPF filters in Hz + Play/Organic Stop & Master Volume
 */
export const SimplePadsStage: React.FC<SimplePadsStageProps> = ({
  state,
  customSounds,
  config,
  isPlaying,
  isStopping,
  onConfigChange,
  onTogglePlay,
  onEmergencyStop,
  onMasterChange,
}) => {
  const activeVoicing = useMemo(
    () => buildSimplePadVoicing(config.rootNote, config.isMinor, config.alteration),
    [config.rootNote, config.isMinor, config.alteration],
  );

  const hpfHz = state.master.highPassHz ?? 24;
  const lpfHz = state.master.lowPassHz ?? 18000;

  const hpfToNorm = (hz: number) => logFreqToNorm(hz, 20, 2000);
  const normToHpf = (norm: number) => Math.round(normToLogFreq(norm, 20, 2000));
  const lpfToNorm = (hz: number) => logFreqToNorm(hz, 200, 20000);
  const normToLpf = (norm: number) => Math.round(normToLogFreq(norm, 200, 20000));

  return (
    <section
      aria-label="Pads Simples — Modo Minimalista de Escenario"
      data-testid="simple-pads-stage"
      className="max-w-5xl mx-auto space-y-5 py-2"
    >
      {/* 1. Top Strip: Single Pad Base Selector + Active Chord Readout + Play / Organic Stop */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        {/* Single Pad Base Selector */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <label
            htmlFor="simple-pad-source-select"
            className="block text-[11px] font-mono uppercase tracking-[0.16em] text-[#8D96AC]"
          >
            Pad Base Activo
          </label>
          <select
            id="simple-pad-source-select"
            data-testid="simple-pad-source-select"
            value={config.sourceId}
            onChange={(e) => onConfigChange({ sourceId: e.target.value })}
            className="w-full h-11 px-3.5 rounded-lg bg-[#08090C] border border-[#252D40] text-sm font-medium text-[#F4F6FB] focus:outline-none focus:border-[#FF5A1F] transition-colors"
          >
            <optgroup label="Mundos Base">
              {WORLD_ORDER.map((worldId) => {
                const ch = state.channels[worldId];
                return (
                  <option key={worldId} value={`world:${worldId}`}>
                    {ch.name} — {ch.subtitle}
                  </option>
                );
              })}
            </optgroup>
            {customSounds.length > 0 && (
              <optgroup label="Mis Sonidos Personalizados">
                {customSounds.map((patch) => (
                  <option key={patch.id} value={`custom:${patch.id}`}>
                    {patch.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>

        {/* Active Chord Readout + Transport */}
        <div className="flex items-stretch justify-between lg:justify-end gap-3 shrink-0 w-full lg:w-auto">
          <div className="px-4 py-2 rounded-lg bg-[#08090C] border border-[#1E2433] min-w-[116px] text-center flex flex-col justify-center">
            <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#7D879E]">
              Sonando
            </div>
            <div
              data-testid="simple-pad-active-chord"
              className="font-mono text-2xl font-semibold text-[#F4F6FA] tabular-nums leading-tight"
            >
              {activeVoicing.symbol}
            </div>
          </div>

          <button
            type="button"
            data-testid="simple-pad-play-btn"
            onClick={onTogglePlay}
            onDoubleClick={() => {
              if (isPlaying || isStopping) onEmergencyStop();
            }}
            title={
              isPlaying
                ? 'Detener orgánico suave (doble clic o Esc = parada rápida 0.4s)'
                : 'Iniciar pad continuo'
            }
            className={`flex-1 lg:flex-none min-h-12 px-5 sm:px-6 rounded-lg font-medium text-sm inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isStopping
                ? 'bg-[#2B1F16] border border-[#FF5A1F]/70 text-[#FFB394]'
                : isPlaying
                  ? 'bg-[#2A151B] border border-[#FF5A1F] text-[#FFD0BE] hover:bg-[#3A1C24]'
                  : 'bg-[#FF5A1F] text-[#08090C] hover:bg-[#FF703B] font-semibold'
            }`}
          >
            {isPlaying ? (
              <>
                <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>{isStopping ? 'Desvaneciendo...' : 'Detener Suave'}</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Iniciar Pad</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Side-by-Side Tonal Subwindows: Tonos Mayores & Tonos Menores */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Major Keys Subwindow */}
        <div
          data-testid="simple-pads-major-grid"
          className="bg-[#0F1219] border border-[#1E2433] rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-mono uppercase tracking-[0.18em] text-[#F4F6FA]">
              Tonos Mayores
            </h2>
            <span className="text-[11px] font-mono text-[#7D879E] tabular-nums">12 tonos</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {SIMPLE_PAD_KEYS.map((k) => {
              const active = !config.isMinor && config.rootNote === k.root;
              return (
                <button
                  key={`maj-${k.root}`}
                  type="button"
                  data-testid={`simple-key-major-${k.pitchClass}`}
                  aria-pressed={active}
                  onClick={() =>
                    onConfigChange({ rootNote: k.root, isMinor: false }, true)
                  }
                  className={`h-14 sm:h-16 rounded-lg font-mono text-base sm:text-lg font-semibold border transition-colors cursor-pointer select-none ${
                    active
                      ? 'bg-[#FF5A1F] border-[#FF5A1F] text-[#08090C] shadow-lg'
                      : 'bg-[#08090C] border-[#22293A] text-[#E6E9F0] hover:border-[#495570] hover:bg-[#141925]'
                  }`}
                >
                  {k.majorLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Minor Keys Subwindow */}
        <div
          data-testid="simple-pads-minor-grid"
          className="bg-[#0F1219] border border-[#1E2433] rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-mono uppercase tracking-[0.18em] text-[#22D3EE]">
              Tonos Menores
            </h2>
            <span className="text-[11px] font-mono text-[#7D879E] tabular-nums">12 tonos</span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {SIMPLE_PAD_KEYS.map((k) => {
              const active = config.isMinor && config.rootNote === k.root;
              return (
                <button
                  key={`min-${k.root}`}
                  type="button"
                  data-testid={`simple-key-minor-${k.pitchClass}`}
                  aria-pressed={active}
                  onClick={() =>
                    onConfigChange({ rootNote: k.root, isMinor: true }, true)
                  }
                  className={`h-14 sm:h-16 rounded-lg font-mono text-base sm:text-lg font-semibold border transition-colors cursor-pointer select-none ${
                    active
                      ? 'bg-[#22D3EE] border-[#22D3EE] text-[#08090C] shadow-lg'
                      : 'bg-[#08090C] border-[#22293A] text-[#E6E9F0] hover:border-[#495570] hover:bg-[#141925]'
                  }`}
                >
                  {k.minorLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Alteration Selector */}
      <div
        data-testid="simple-pads-alterations"
        className="bg-[#0F1219] border border-[#1E2433] rounded-xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-mono uppercase tracking-[0.18em] text-[#A4ACC0]">
            Alteración del Acorde
          </h2>
          <span className="text-[11px] font-mono text-[#7D879E]">
            Crossfade suave con conducción de voces
          </span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {SIMPLE_PAD_ALTERATIONS.map((alt) => {
            const active = config.alteration === alt.id;
            return (
              <button
                key={alt.id}
                type="button"
                data-testid={`simple-alt-${alt.id}`}
                aria-pressed={active}
                onClick={() =>
                  onConfigChange({ alteration: alt.id as SimplePadAlteration })
                }
                className={`h-12 rounded-lg font-mono text-sm font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F4F6FA] border-[#F4F6FA] text-[#08090C]'
                    : 'bg-[#08090C] border-[#22293A] text-[#CBD3E4] hover:border-[#4B5875]'
                }`}
              >
                {alt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Direct Filters (LPF & HPF ONLY) + Master Volume */}
      <div
        data-testid="simple-pads-filters"
        className="bg-[#0F1219] border border-[#1E2433] rounded-xl p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
      >
        <div className="lg:col-span-5">
          <TeFilterDisplay
            mode="band"
            cutoffHz={lpfHz}
            highPassHz={hpfHz}
            height={98}
          />
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
          <PrecisionSlider
            label="Low-Pass (LPF)"
            value={lpfToNorm(lpfHz)}
            min={0}
            max={1}
            step={0.002}
            displayValue={formatHz(lpfHz)}
            defaultValue={lpfToNorm(18000)}
            accentColor="#FF5A1F"
            onChange={(norm) => onMasterChange({ lowPassHz: normToLpf(norm) })}
          />

          <PrecisionSlider
            label="High-Pass (HPF)"
            value={hpfToNorm(hpfHz)}
            min={0}
            max={1}
            step={0.002}
            displayValue={formatHz(hpfHz)}
            defaultValue={hpfToNorm(24)}
            accentColor="#22D3EE"
            onChange={(norm) => onMasterChange({ highPassHz: normToHpf(norm) })}
          />

          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-[#A4ACC0]">
              <Volume2 className="w-3.5 h-3.5 text-[#A3E635]" aria-hidden="true" />
              <span className="sr-only">Volumen Master</span>
            </div>
            <PrecisionSlider
              label="Volumen Master"
              value={state.master.volume}
              min={0.05}
              max={1}
              step={0.01}
              displayValue={`${Math.round(state.master.volume * 100)}%`}
              defaultValue={0.82}
              accentColor="#A3E635"
              onChange={(val) => onMasterChange({ volume: val })}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
