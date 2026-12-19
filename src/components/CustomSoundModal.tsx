import React, { useEffect, useState } from 'react';
import { Music, Save, Trash2, Volume2, X } from 'lucide-react';
import { createNewCustomSoundDraft, SONIC_ROLES } from '../audio/customSounds';
import { formatHz, formatTimeMsOrSec, logFreqToNorm, normToLogFreq } from '../audio/dsp';
import type {
  CustomSoundPatch,
  FilterKind,
  LfoTarget,
  NoiseColor,
  OscillatorWave,
  SonicRole,
} from '../audio/types';
import { PrecisionSlider } from './PrecisionSlider';

interface CustomSoundModalProps {
  isOpen: boolean;
  editingPatch: CustomSoundPatch | null;
  existingCount: number;
  onClose: () => void;
  onPreview: (patch: CustomSoundPatch, midiNotes: number[], durationSec?: number) => void;
  onSave: (patch: CustomSoundPatch) => void;
  onDelete?: (id: string) => void;
}

const WAVEFORMS: readonly { id: OscillatorWave; label: string }[] = [
  { id: 'sine', label: 'Sine' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'sawtooth', label: 'Saw' },
  { id: 'square', label: 'Square' },
];

const OCTAVES: readonly (-2 | -1 | 0 | 1 | 2)[] = [-2, -1, 0, 1, 2];

const FILTER_TYPES: readonly { id: FilterKind; label: string }[] = [
  { id: 'lowpass', label: 'Lowpass' },
  { id: 'bandpass', label: 'Bandpass' },
  { id: 'highpass', label: 'Highpass' },
];

const NOISE_TYPES: readonly { id: NoiseColor; label: string }[] = [
  { id: 'none', label: 'Apagado' },
  { id: 'white', label: 'Blanco' },
  { id: 'pink', label: 'Rosa' },
];

const MINI_KEYBOARD: readonly { label: string; midi: number; isSharp: boolean }[] = [
  { label: 'C4', midi: 60, isSharp: false },
  { label: 'C#', midi: 61, isSharp: true },
  { label: 'D', midi: 62, isSharp: false },
  { label: 'D#', midi: 63, isSharp: true },
  { label: 'E', midi: 64, isSharp: false },
  { label: 'F', midi: 65, isSharp: false },
  { label: 'F#', midi: 66, isSharp: true },
  { label: 'G', midi: 67, isSharp: false },
  { label: 'G#', midi: 68, isSharp: true },
  { label: 'A', midi: 69, isSharp: false },
  { label: 'A#', midi: 70, isSharp: true },
  { label: 'B', midi: 71, isSharp: false },
  { label: 'C5', midi: 72, isSharp: false },
];

export const CustomSoundModal: React.FC<CustomSoundModalProps> = ({
  isOpen,
  editingPatch,
  existingCount,
  onClose,
  onPreview,
  onSave,
  onDelete,
}) => {
  const [draft, setDraft] = useState<CustomSoundPatch>(() =>
    editingPatch ? JSON.parse(JSON.stringify(editingPatch)) : createNewCustomSoundDraft(existingCount),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setDraft(
      editingPatch
        ? JSON.parse(JSON.stringify(editingPatch))
        : createNewCustomSoundDraft(existingCount),
    );
  }, [isOpen, editingPatch, existingCount]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.name.trim();
    if (!trimmed) {
      setError('Escribe un nombre para tu sonido personalizado.');
      return;
    }
    onSave({ ...draft, name: trimmed });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-sound-title"
      data-testid="custom-sound-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#05070B]/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-lg bg-[#0F1219] border border-[#252D40] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#1C2130]">
          <div>
            <h2 id="custom-sound-title" className="font-display text-xl font-semibold text-[#F4F6FB]">
              {editingPatch ? `Editar Sonido: ${editingPatch.name}` : 'Editor de Sonidos Personalizados'}
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Diseña un sintetizador dual desde cero y agrégalo como capa activa al mezclador
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor de sonidos"
            className="p-1.5 rounded text-[#8D96AC] hover:text-white hover:bg-[#1A2030] transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Identity & Role Row */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-5 space-y-1.5">
              <label htmlFor="custom-sound-name" className="text-xs font-medium text-[#A4ACC0]">
                Nombre del sonido
              </label>
              <input
                id="custom-sound-name"
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ej. Pad Cálido Catedral"
                className="w-full h-10 px-3 rounded-md bg-[#0B0D13] border border-[#242B3D] text-sm text-[#F2F5FA] focus:outline-none focus:border-[#E5A94C]"
              />
            </div>

            <div className="md:col-span-7 space-y-1.5">
              <span className="text-xs font-medium text-[#A4ACC0]">
                Categoría / Rol (vinculado al Selector de Sonidos)
              </span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {SONIC_ROLES.map((r) => {
                  const active = draft.role === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDraft((p) => ({ ...p, role: r.id as SonicRole }))}
                      className={`h-10 px-2 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#E5A94C] border-[#E5A94C] text-[#0A0C10] font-semibold'
                          : 'bg-[#121621] border-[#232A3C] text-[#C8CFDF] hover:border-[#3D4761]'
                      }`}
                    >
                      {r.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Oscillators + Sub + Noise */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 pt-4 border-t border-[#1C2130]">
            {/* Osc 1 */}
            <div className="space-y-3 bg-[#0B0D13] border border-[#1B202E] rounded-md p-4">
              <h3 className="text-xs font-semibold text-[#E5A94C]">Oscilador 1</h3>
              <div className="grid grid-cols-4 gap-1">
                {WAVEFORMS.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    aria-pressed={draft.osc1.waveform === wf.id}
                    onClick={() =>
                      setDraft((p) => ({ ...p, osc1: { ...p.osc1, waveform: wf.id } }))
                    }
                    className={`py-1.5 text-[11px] rounded font-medium border transition-colors ${
                      draft.osc1.waveform === wf.id
                        ? 'bg-[#21283B] border-[#E5A94C] text-white'
                        : 'bg-[#11151E] border-[#1F2536] text-[#8F98AE] hover:text-white'
                    }`}
                  >
                    {wf.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-[#9AA3B8]">Octava Osc 1</span>
                <div className="grid grid-cols-5 gap-1">
                  {OCTAVES.map((oct) => (
                    <button
                      key={oct}
                      type="button"
                      aria-pressed={draft.osc1.octave === oct}
                      onClick={() =>
                        setDraft((p) => ({ ...p, osc1: { ...p.osc1, octave: oct } }))
                      }
                      className={`py-1 font-mono text-[11px] rounded border ${
                        draft.osc1.octave === oct
                          ? 'bg-[#E5A94C] border-[#E5A94C] text-[#0A0C10] font-semibold'
                          : 'bg-[#11151E] border-[#1F2536] text-[#8F98AE]'
                      }`}
                    >
                      {oct > 0 ? `+${oct}` : oct}
                    </button>
                  ))}
                </div>
              </div>

              <PrecisionSlider
                label="Detune Osc 1"
                value={draft.osc1.detune}
                min={-50}
                max={50}
                step={1}
                displayValue={`${draft.osc1.detune} c`}
                defaultValue={-8}
                compact
                onChange={(val) =>
                  setDraft((p) => ({ ...p, osc1: { ...p.osc1, detune: Math.round(val) } }))
                }
              />
            </div>

            {/* Osc 2 */}
            <div className="space-y-3 bg-[#0B0D13] border border-[#1B202E] rounded-md p-4">
              <h3 className="text-xs font-semibold text-[#6C8CEB]">Oscilador 2</h3>
              <div className="grid grid-cols-4 gap-1">
                {WAVEFORMS.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    aria-pressed={draft.osc2.waveform === wf.id}
                    onClick={() =>
                      setDraft((p) => ({ ...p, osc2: { ...p.osc2, waveform: wf.id } }))
                    }
                    className={`py-1.5 text-[11px] rounded font-medium border transition-colors ${
                      draft.osc2.waveform === wf.id
                        ? 'bg-[#21283B] border-[#6C8CEB] text-white'
                        : 'bg-[#11151E] border-[#1F2536] text-[#8F98AE] hover:text-white'
                    }`}
                  >
                    {wf.label}
                  </button>
                ))}
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-[#9AA3B8]">Octava Osc 2</span>
                <div className="grid grid-cols-5 gap-1">
                  {OCTAVES.map((oct) => (
                    <button
                      key={oct}
                      type="button"
                      aria-pressed={draft.osc2.octave === oct}
                      onClick={() =>
                        setDraft((p) => ({ ...p, osc2: { ...p.osc2, octave: oct } }))
                      }
                      className={`py-1 font-mono text-[11px] rounded border ${
                        draft.osc2.octave === oct
                          ? 'bg-[#6C8CEB] border-[#6C8CEB] text-[#0A0C10] font-semibold'
                          : 'bg-[#11151E] border-[#1F2536] text-[#8F98AE]'
                      }`}
                    >
                      {oct > 0 ? `+${oct}` : oct}
                    </button>
                  ))}
                </div>
              </div>

              <PrecisionSlider
                label="Detune Osc 2"
                value={draft.osc2.detune}
                min={-50}
                max={50}
                step={1}
                displayValue={`${draft.osc2.detune} c`}
                defaultValue={10}
                accentColor="#6C8CEB"
                compact
                onChange={(val) =>
                  setDraft((p) => ({ ...p, osc2: { ...p.osc2, detune: Math.round(val) } }))
                }
              />
            </div>

            {/* Balance, Sub-Osc & Noise Layer */}
            <div className="space-y-3 bg-[#0B0D13] border border-[#1B202E] rounded-md p-4">
              <h3 className="text-xs font-semibold text-[#D6DCEB]">Mezcla, Sub y Aire</h3>

              <PrecisionSlider
                label="Mezcla Osc 1 / Osc 2"
                value={draft.oscMix}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round((1 - draft.oscMix) * 100)}/${Math.round(draft.oscMix * 100)}`}
                defaultValue={0.45}
                compact
                onChange={(val) => setDraft((p) => ({ ...p, oscMix: val }))}
              />

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#A4ACC0]">Sub-oscilador (-1 oct)</span>
                <button
                  type="button"
                  aria-pressed={draft.subOsc.enabled}
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      subOsc: { ...p.subOsc, enabled: !p.subOsc.enabled },
                    }))
                  }
                  className={`px-2.5 py-1 rounded text-[11px] font-mono border ${
                    draft.subOsc.enabled
                      ? 'bg-[#1F293B] border-[#E5A94C] text-[#F4D18B]'
                      : 'bg-[#11151E] border-[#22283A] text-[#7D869C]'
                  }`}
                >
                  {draft.subOsc.enabled ? 'ON' : 'OFF'}
                </button>
              </div>
              {draft.subOsc.enabled && (
                <PrecisionSlider
                  label="Nivel Sub"
                  value={draft.subOsc.level}
                  min={0}
                  max={1}
                  step={0.01}
                  displayValue={`${Math.round(draft.subOsc.level * 100)}%`}
                  defaultValue={0.35}
                  compact
                  onChange={(val) =>
                    setDraft((p) => ({ ...p, subOsc: { ...p.subOsc, level: val } }))
                  }
                />
              )}

              <div className="space-y-1.5 pt-1 border-t border-[#1A202E]">
                <span className="text-[11px] text-[#9AA3B8]">Capa de Ruido (Aire / Textura)</span>
                <div className="grid grid-cols-3 gap-1">
                  {NOISE_TYPES.map((nt) => (
                    <button
                      key={nt.id}
                      type="button"
                      aria-pressed={draft.noise.type === nt.id}
                      onClick={() =>
                        setDraft((p) => ({ ...p, noise: { ...p.noise, type: nt.id } }))
                      }
                      className={`py-1 text-[11px] rounded border ${
                        draft.noise.type === nt.id
                          ? 'bg-[#21283B] border-[#E5A94C] text-white'
                          : 'bg-[#11151E] border-[#1F2536] text-[#8F98AE]'
                      }`}
                    >
                      {nt.label}
                    </button>
                  ))}
                </div>
                {draft.noise.type !== 'none' && (
                  <PrecisionSlider
                    label="Nivel Ruido"
                    value={draft.noise.level}
                    min={0}
                    max={0.6}
                    step={0.01}
                    displayValue={`${Math.round(draft.noise.level * 100)}%`}
                    defaultValue={0.08}
                    compact
                    onChange={(val) =>
                      setDraft((p) => ({ ...p, noise: { ...p.noise, level: val } }))
                    }
                  />
                )}
              </div>
            </div>
          </div>

          {/* Filter, ADSR & Movement/Space */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-[#1C2130]">
            {/* Filter */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#D6DCEB]">Filtro</h3>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
                {FILTER_TYPES.map((ft) => (
                  <button
                    key={ft.id}
                    type="button"
                    aria-pressed={draft.filter.type === ft.id}
                    onClick={() =>
                      setDraft((p) => ({ ...p, filter: { ...p.filter, type: ft.id } }))
                    }
                    className={`py-1.5 text-xs rounded ${
                      draft.filter.type === ft.id
                        ? 'bg-[#21283B] text-white font-medium'
                        : 'text-[#8992A8]'
                    }`}
                  >
                    {ft.label}
                  </button>
                ))}
              </div>
              <PrecisionSlider
                label="Cutoff (Hz)"
                value={logFreqToNorm(draft.filter.cutoff)}
                min={0}
                max={1}
                step={0.002}
                displayValue={formatHz(draft.filter.cutoff)}
                defaultValue={logFreqToNorm(2200)}
                compact
                onChange={(norm) =>
                  setDraft((p) => ({
                    ...p,
                    filter: { ...p.filter, cutoff: Math.round(normToLogFreq(norm)) },
                  }))
                }
              />
              <PrecisionSlider
                label="Resonancia (Q)"
                value={draft.filter.resonance}
                min={0.3}
                max={14}
                step={0.1}
                displayValue={`${draft.filter.resonance.toFixed(1)} Q`}
                defaultValue={1.6}
                compact
                onChange={(val) =>
                  setDraft((p) => ({ ...p, filter: { ...p.filter, resonance: val } }))
                }
              />
            </div>

            {/* ADSR */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#D6DCEB]">Envolvente ADSR</h3>
              <PrecisionSlider
                label="Attack"
                value={draft.adsr.attack}
                min={0.005}
                max={6}
                step={0.01}
                displayValue={formatTimeMsOrSec(draft.adsr.attack)}
                defaultValue={1.2}
                compact
                onChange={(val) =>
                  setDraft((p) => ({ ...p, adsr: { ...p.adsr, attack: val } }))
                }
              />
              <PrecisionSlider
                label="Decay"
                value={draft.adsr.decay}
                min={0.05}
                max={6}
                step={0.05}
                displayValue={formatTimeMsOrSec(draft.adsr.decay)}
                defaultValue={1.4}
                compact
                onChange={(val) =>
                  setDraft((p) => ({ ...p, adsr: { ...p.adsr, decay: val } }))
                }
              />
              <PrecisionSlider
                label="Sustain"
                value={draft.adsr.sustain}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(draft.adsr.sustain * 100)}%`}
                defaultValue={0.78}
                compact
                onChange={(val) =>
                  setDraft((p) => ({ ...p, adsr: { ...p.adsr, sustain: val } }))
                }
              />
              <PrecisionSlider
                label="Release"
                value={draft.adsr.release}
                min={0.08}
                max={10}
                step={0.05}
                displayValue={formatTimeMsOrSec(draft.adsr.release)}
                defaultValue={3.4}
                compact
                onChange={(val) =>
                  setDraft((p) => ({ ...p, adsr: { ...p.adsr, release: val } }))
                }
              />
            </div>

            {/* Movement & Space */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#D6DCEB]">Movimiento y Espacio</h3>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
                {(['filter', 'volume'] as LfoTarget[]).map((tgt) => (
                  <button
                    key={tgt}
                    type="button"
                    aria-pressed={draft.lfo.target === tgt}
                    onClick={() =>
                      setDraft((p) => ({ ...p, lfo: { ...p.lfo, target: tgt } }))
                    }
                    className={`py-1 text-xs rounded ${
                      draft.lfo.target === tgt ? 'bg-[#21283B] text-white' : 'text-[#8992A8]'
                    }`}
                  >
                    LFO {tgt === 'filter' ? 'Cutoff' : 'Volumen'}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <PrecisionSlider
                  label="Velocidad"
                  value={draft.lfo.rate}
                  min={0.04}
                  max={6}
                  step={0.02}
                  displayValue={`${draft.lfo.rate.toFixed(2)} Hz`}
                  defaultValue={0.2}
                  compact
                  onChange={(val) =>
                    setDraft((p) => ({ ...p, lfo: { ...p.lfo, rate: val } }))
                  }
                />
                <PrecisionSlider
                  label="Profundidad"
                  value={draft.lfo.depth}
                  min={0}
                  max={1}
                  step={0.01}
                  displayValue={`${Math.round(draft.lfo.depth * 100)}%`}
                  defaultValue={0.25}
                  compact
                  onChange={(val) =>
                    setDraft((p) => ({ ...p, lfo: { ...p.lfo, depth: val } }))
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <PrecisionSlider
                  label="Reverb Send"
                  value={draft.sends.reverb}
                  min={0}
                  max={1}
                  step={0.01}
                  displayValue={`${Math.round(draft.sends.reverb * 100)}%`}
                  defaultValue={0.65}
                  compact
                  onChange={(val) =>
                    setDraft((p) => ({ ...p, sends: { ...p.sends, reverb: val } }))
                  }
                />
                <PrecisionSlider
                  label="Delay Send"
                  value={draft.sends.delay}
                  min={0}
                  max={1}
                  step={0.01}
                  displayValue={`${Math.round(draft.sends.delay * 100)}%`}
                  defaultValue={0.25}
                  compact
                  onChange={(val) =>
                    setDraft((p) => ({ ...p, sends: { ...p.sends, delay: val } }))
                  }
                />
              </div>
            </div>
          </div>

          {/* Live Audition: Probar Acorde + Mini 1-Octave Keyboard */}
          <div className="bg-[#0B0D13] border border-[#1E2536] rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[#E5A94C]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#E6E9F0]">
                  Prueba en vivo (1 octava)
                </span>
              </div>
              <button
                type="button"
                data-testid="preview-chord-btn"
                onClick={() => onPreview(draft, [48, 60, 64, 67, 74], 1.8)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-[#1A2233] border border-[#E5A94C]/70 text-[#F4D18B] hover:bg-[#232D42] transition-colors"
              >
                <Music className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Probar acorde (Cadd9)</span>
              </button>
            </div>

            <div className="grid grid-cols-13 gap-1">
              {MINI_KEYBOARD.map((key) => (
                <button
                  key={key.midi}
                  type="button"
                  onClick={() => onPreview(draft, [key.midi], 0.9)}
                  className={`h-12 rounded font-mono text-[10px] font-semibold border transition-colors active:scale-95 ${
                    key.isSharp
                      ? 'bg-[#0E1118] border-[#262E41] text-[#9AA3B8] hover:border-[#E5A94C]'
                      : 'bg-[#1A202F] border-[#2B344A] text-[#E6E9F0] hover:bg-[#242C40]'
                  }`}
                >
                  {key.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[#F8B4C0] bg-[#2E141A] border border-[#7E3140] px-3 py-2 rounded">
              {error}
            </p>
          )}

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#1C2130]">
            <div>
              {editingPatch && onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(editingPatch.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium text-[#F28B9C] hover:bg-[#2A151A] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Eliminar sonido</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md text-xs font-medium text-[#A4ACC0] hover:text-white transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-testid="save-custom-sound-btn"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-xs font-semibold bg-[#E5A94C] text-[#0A0C10] hover:bg-[#EEB964] transition-colors"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>
                  {editingPatch ? 'Guardar cambios' : 'Guardar y añadir al mezclador'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
