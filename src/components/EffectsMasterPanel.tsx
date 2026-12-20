import React from 'react';
import { DEFAULT_CHORD_BLEND } from '../audio/chordBlend';
import { computeDelaySeconds, formatDb, formatHz, formatTimeMsOrSec } from '../audio/dsp';
import type { DelayDivision, DelayParams, MasterParams, ReverbParams } from '../audio/types';
import { ChordBlendPanel } from './ChordBlendPanel';
import { PrecisionSlider } from './PrecisionSlider';

interface EffectsMasterPanelProps {
  reverb: ReverbParams;
  delay: DelayParams;
  master: MasterParams;
  bpm: number;
  onChangeReverb: (updater: (prev: ReverbParams) => ReverbParams) => void;
  onChangeDelay: (updater: (prev: DelayParams) => DelayParams) => void;
  onChangeMaster: (updater: (prev: MasterParams) => MasterParams) => void;
}

const DIVISIONS: readonly { id: DelayDivision; label: string }[] = [
  { id: '1/8', label: '1/8' },
  { id: '1/4', label: '1/4' },
  { id: '3/8', label: '3/8 punteado' },
  { id: '1/2', label: '1/2' },
];

function formatWarmth(w: number): string {
  if (Math.abs(w) < 0.04) return 'Neutro';
  const pct = Math.round(Math.abs(w) * 100);
  return w < 0 ? `Cálido -${pct}%` : `Aireado +${pct}%`;
}

export const EffectsMasterPanel: React.FC<EffectsMasterPanelProps> = ({
  reverb,
  delay,
  master,
  bpm,
  onChangeReverb,
  onChangeDelay,
  onChangeMaster,
}) => {
  const effectiveDelayMs = Math.round(
    computeDelaySeconds(delay.sync, bpm, delay.division, delay.timeMs) * 1000,
  );

  return (
    <section
      aria-label="Efectos globales y canal Master"
      data-testid="effects-master-panel"
      className="grid grid-cols-1 lg:grid-cols-3 gap-5"
    >
      {/* 1. Global Reverb Bus */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-5">
        <div className="pb-3 border-b border-[#1C2130]">
          <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
            Bus de Reverb Global
          </h2>
          <p className="text-xs text-[#8D96AC] mt-0.5">
            Convolución estéreo con Respuesta al Impulso (IR) procedural
          </p>
        </div>

        <div className="space-y-4">
          <PrecisionSlider
            label="Tamaño / Decaimiento (Decay Time)"
            value={reverb.decayTime}
            min={0.8}
            max={12.0}
            step={0.1}
            displayValue={`${reverb.decayTime.toFixed(1)} s`}
            defaultValue={5.4}
            onChange={(val) => onChangeReverb((prev) => ({ ...prev, decayTime: val }))}
          />
          <PrecisionSlider
            label="Tono / Amortiguación (LPF)"
            value={reverb.tone}
            min={800}
            max={14000}
            step={50}
            displayValue={formatHz(reverb.tone)}
            defaultValue={4600}
            onChange={(val) => onChangeReverb((prev) => ({ ...prev, tone: Math.round(val) }))}
          />
          <PrecisionSlider
            label="Retorno global de Reverb"
            value={reverb.mix}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(reverb.mix * 100)}%`}
            defaultValue={0.52}
            onChange={(val) => onChangeReverb((prev) => ({ ...prev, mix: val }))}
          />
        </div>
      </div>

      {/* 2. Global Stereo Ping-Pong Delay Bus */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-5">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#1C2130]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              Delay Estéreo Ping-Pong
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Eco cruzado L/R · Tiempo activo: <span className="font-mono text-[#D6DCEB]">{effectiveDelayMs} ms</span>
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1D2332] shrink-0">
            <button
              type="button"
              aria-pressed={delay.sync}
              onClick={() => onChangeDelay((prev) => ({ ...prev, sync: true }))}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                delay.sync ? 'bg-[#E5A94C] text-[#0A0C10] font-semibold' : 'text-[#8F98AE] hover:text-white'
              }`}
            >
              BPM
            </button>
            <button
              type="button"
              aria-pressed={!delay.sync}
              onClick={() => onChangeDelay((prev) => ({ ...prev, sync: false }))}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                !delay.sync ? 'bg-[#E5A94C] text-[#0A0C10] font-semibold' : 'text-[#8F98AE] hover:text-white'
              }`}
            >
              Libre ms
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {delay.sync ? (
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#A4ACC0]">Subdivisión sincronizada ({bpm} BPM)</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {DIVISIONS.map((div) => {
                  const active = delay.division === div.id;
                  return (
                    <button
                      key={div.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeDelay((prev) => ({ ...prev, division: div.id }))}
                      className={`py-2 px-2 rounded font-mono text-xs border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1D2436] border-[#E5A94C] text-white font-semibold'
                          : 'bg-[#11151E] border-[#202638] text-[#9AA3B8] hover:text-white'
                      }`}
                    >
                      {div.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <PrecisionSlider
              label="Tiempo libre de Delay"
              value={delay.timeMs}
              min={80}
              max={1500}
              step={5}
              displayValue={formatTimeMsOrSec(delay.timeMs / 1000)}
              defaultValue={520}
              onChange={(val) => onChangeDelay((prev) => ({ ...prev, timeMs: Math.round(val) }))}
            />
          )}

          <PrecisionSlider
            label="Feedback (Regeneración)"
            value={delay.feedback}
            min={0}
            max={0.85}
            step={0.01}
            displayValue={`${Math.round(delay.feedback * 100)}%`}
            defaultValue={0.44}
            onChange={(val) => onChangeDelay((prev) => ({ ...prev, feedback: val }))}
          />
          <PrecisionSlider
            label="Filtro de Eco (LPF)"
            value={delay.lpfCutoff}
            min={400}
            max={12000}
            step={50}
            displayValue={formatHz(delay.lpfCutoff)}
            defaultValue={2900}
            onChange={(val) => onChangeDelay((prev) => ({ ...prev, lpfCutoff: Math.round(val) }))}
          />
          <div className="grid grid-cols-2 gap-4">
            <PrecisionSlider
              label="Amplitud estéreo"
              value={delay.stereoWidth}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(delay.stereoWidth * 100)}%`}
              defaultValue={0.85}
              compact
              onChange={(val) => onChangeDelay((prev) => ({ ...prev, stereoWidth: val }))}
            />
            <PrecisionSlider
              label="Mezcla Delay"
              value={delay.mix}
              min={0}
              max={1}
              step={0.01}
              displayValue={`${Math.round(delay.mix * 100)}%`}
              defaultValue={0.36}
              compact
              onChange={(val) => onChangeDelay((prev) => ({ ...prev, mix: val }))}
            />
          </div>
        </div>
      </div>

      {/* 3. Master Bus (Warmth EQ, Soft Limiter, Fade Automation) */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-5">
        <div className="pb-3 border-b border-[#1C2130]">
          <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
            Cadena Master y Dinámica
          </h2>
          <p className="text-xs text-[#8D96AC] mt-0.5">
            Ecualización de calidez, limitador suave anti-clipping y envolventes globales
          </p>
        </div>

        <div className="space-y-4">
          <PrecisionSlider
            label="Volumen Master"
            value={master.volume}
            min={0}
            max={1}
            step={0.01}
            displayValue={formatDb(master.volume)}
            defaultValue={0.82}
            onChange={(val) => onChangeMaster((prev) => ({ ...prev, volume: val }))}
          />
          <PrecisionSlider
            label="Calidez Global (Tilt EQ / LPF)"
            value={master.warmth}
            min={-1}
            max={1}
            step={0.02}
            displayValue={formatWarmth(master.warmth)}
            defaultValue={-0.08}
            onChange={(val) => onChangeMaster((prev) => ({ ...prev, warmth: val }))}
          />
          <PrecisionSlider
            label="Umbral del Limitador (Anti-clipping)"
            value={master.limiterThreshold}
            min={-24}
            max={-1}
            step={0.5}
            displayValue={`${master.limiterThreshold.toFixed(1)} dB`}
            defaultValue={-6}
            onChange={(val) => onChangeMaster((prev) => ({ ...prev, limiterThreshold: val }))}
          />

          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#1C2130]">
            <PrecisionSlider
              label="Fade-In por defecto"
              value={master.fadeInSec}
              min={2}
              max={12}
              step={0.5}
              displayValue={`${master.fadeInSec.toFixed(1)} s`}
              defaultValue={4}
              compact
              onChange={(val) => onChangeMaster((prev) => ({ ...prev, fadeInSec: val }))}
            />
            <PrecisionSlider
              label="Fade-Out por defecto"
              value={master.fadeOutSec}
              min={2}
              max={12}
              step={0.5}
              displayValue={`${master.fadeOutSec.toFixed(1)} s`}
              defaultValue={6}
              compact
              onChange={(val) => onChangeMaster((prev) => ({ ...prev, fadeOutSec: val }))}
            />
          </div>

          <div className="pt-2 border-t border-[#1C2130]">
            <PrecisionSlider
              label="Detener orgánico ultra-suave (Organic Stop)"
              tooltip="Cierra gradualmente el brillo del filtro LPF y el bus seco mientras las colas de Reverb y Delay se desvanecen solas."
              value={Math.max(4, Math.min(6, master.smoothStopSec ?? 4.5))}
              min={4}
              max={6}
              step={0.25}
              displayValue={`${Math.max(4, Math.min(6, master.smoothStopSec ?? 4.5)).toFixed(1)} s`}
              defaultValue={4.5}
              compact
              onChange={(val) => onChangeMaster((prev) => ({ ...prev, smoothStopSec: val }))}
            />
          </div>
        </div>
      </div>

      {/* 4. Optional Smooth Chord Blend (Decay, Transition Time, Blend %) */}
      <div className="lg:col-span-3">
        <ChordBlendPanel
          chordBlend={master.chordBlend}
          onChange={(updater) =>
            onChangeMaster((prev) => ({
              ...prev,
              chordBlend: updater(prev.chordBlend ?? DEFAULT_CHORD_BLEND),
            }))
          }
        />
      </div>
    </section>
  );
};
