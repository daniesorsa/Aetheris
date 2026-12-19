import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  buildChordVoicing,
  CHORD_EXTENSIONS,
  getActiveChordSteps,
  PROGRESSION_PRESETS,
  ROOT_NOTES,
  SCALE_DEFINITIONS,
} from '../audio/harmony';
import type {
  BarsPerChord,
  ChordExtension,
  HarmonyState,
  RootNote,
  ScaleType,
  SequencePattern,
} from '../audio/types';
import { PrecisionSlider } from './PrecisionSlider';

interface HarmonyPanelProps {
  harmony: HarmonyState;
  activeChordIndex: number;
  isPlaying: boolean;
  onChange: (updater: (prev: HarmonyState) => HarmonyState) => void;
  onNewSeed: () => void;
}

const SCALE_KEYS: readonly ScaleType[] = [
  'natural_minor',
  'major',
  'dorian',
  'lydian',
  'pentatonic',
  'phrygian',
];

const BARS_OPTIONS: readonly BarsPerChord[] = [1, 2, 4, 8];

const PATTERNS: readonly { id: SequencePattern; label: string; desc: string }[] = [
  { id: 'ascending', label: 'Ascendente', desc: 'Flujo melódico hacia arriba' },
  { id: 'descending', label: 'Descendente', desc: 'Cascada armónica suave' },
  { id: 'ping_pong', label: 'Ping-Pong', desc: 'Ida y vuelta orgánica' },
  { id: 'generative_random', label: 'Aleatorio Generativo', desc: 'Selección probabilística con semilla' },
  { id: 'long_chords', label: 'Acordes Largos', desc: 'Bloques sostenidos contemplativos' },
  { id: 'minimal_sparse', label: 'Espaciado Minimalista', desc: 'Silencios amplios y notas aisladas' },
];

const DEGREE_LABELS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const;

export const HarmonyPanel: React.FC<HarmonyPanelProps> = ({
  harmony,
  activeChordIndex,
  isPlaying,
  onChange,
  onNewSeed,
}) => {
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);
  const activeSteps = getActiveChordSteps(harmony);
  const safeSelectedIdx = Math.min(selectedStepIdx, activeSteps.length - 1);
  const selectedStep = activeSteps[safeSelectedIdx];

  const handleSelectProgression = (presetId: string) => {
    const preset = PROGRESSION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange((prev) => ({
      ...prev,
      rootNote: preset.recommendedRoot,
      scale: preset.recommendedScale,
      steps: preset.steps8.map((s) => ({ ...s })),
    }));
  };

  const updateSelectedStep = (patch: Partial<{ degree: number; extension: ChordExtension }>) => {
    onChange((prev) => {
      const nextSteps = [...prev.steps];
      while (nextSteps.length < 8) {
        nextSteps.push({ degree: 0, extension: 'triad' });
      }
      nextSteps[safeSelectedIdx] = {
        ...nextSteps[safeSelectedIdx],
        ...patch,
      };
      return { ...prev, steps: nextSteps };
    });
  };

  return (
    <section
      aria-label="Motor armónico: progresiones de acordes y secuenciador"
      data-testid="harmony-panel"
      className="space-y-6"
    >
      {/* Top Grid: Tonalidad, Escala, BPM y Progresiones listas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              Tonalidad, Escala y Tempo
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Gobierna los 8 mundos en sincronía armónica en tiempo real
            </p>
          </div>

          {/* Root Note Selector */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#A4ACC0]">Nota raíz</span>
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
              {ROOT_NOTES.map((note) => {
                const active = harmony.rootNote === note;
                return (
                  <button
                    key={note}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Nota raíz ${note}`}
                    onClick={() => onChange((prev) => ({ ...prev, rootNote: note as RootNote }))}
                    className={`h-9 rounded font-mono text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                      active
                        ? 'bg-[#E5A94C] border-[#E5A94C] text-[#0A0C10]'
                        : 'bg-[#121621] border-[#22283A] text-[#C8CFDF] hover:border-[#3A4460]'
                    }`}
                  >
                    {note}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scale Selector */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#A4ACC0]">Escala musical</span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SCALE_KEYS.map((scaleKey) => {
                const def = SCALE_DEFINITIONS[scaleKey];
                const active = harmony.scale === scaleKey;
                return (
                  <button
                    key={scaleKey}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChange((prev) => ({ ...prev, scale: scaleKey }))}
                    className={`text-left px-3 py-2.5 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                      active
                        ? 'bg-[#1A2030] border-[#E5A94C] text-white'
                        : 'bg-[#11151E] border-[#1F2536] text-[#B7C0D4] hover:border-[#323B54]'
                    }`}
                  >
                    <p className="text-xs font-semibold">{def.label}</p>
                    <p className="text-[11px] text-[#7E879E] mt-0.5 truncate">{def.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* BPM & Harmonic Rhythm */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-[#1C2130]">
            <PrecisionSlider
              label="Tempo global (BPM)"
              value={harmony.bpm}
              min={40}
              max={110}
              step={1}
              displayValue={`${harmony.bpm} BPM`}
              defaultValue={64}
              onChange={(val) => onChange((prev) => ({ ...prev, bpm: Math.round(val) }))}
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#A4ACC0]">Ritmo armónico</span>
                <span className="font-mono text-xs text-[#E6E9F0]">
                  {harmony.barsPerChord} {harmony.barsPerChord === 1 ? 'compás' : 'compases'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
                {BARS_OPTIONS.map((bars) => {
                  const active = harmony.barsPerChord === bars;
                  return (
                    <button
                      key={bars}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange((prev) => ({ ...prev, barsPerChord: bars }))}
                      className={`py-1.5 font-mono text-xs rounded transition-colors ${
                        active
                          ? 'bg-[#E5A94C] text-[#0A0C10] font-semibold'
                          : 'text-[#8F98AE] hover:text-white'
                      }`}
                    >
                      {bars}c
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Curated Progressions Library */}
        <div className="lg:col-span-5 bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              Progresiones Listas
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Carga estructuras armónicas probadas y ajústalas paso a paso
            </p>
          </div>

          <div className="space-y-2">
            {PROGRESSION_PRESETS.map((prog) => (
              <button
                key={prog.id}
                type="button"
                onClick={() => handleSelectProgression(prog.id)}
                className="w-full text-left px-3.5 py-3 rounded-md bg-[#121621] border border-[#202638] hover:border-[#E5A94C]/70 hover:bg-[#171C2A] transition-colors flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#EEF1F8]">{prog.name}</p>
                  <p className="font-mono text-xs text-[#E5A94C] mt-0.5">{prog.subtitle}</p>
                </div>
                <span className="text-[11px] text-[#7F889E] shrink-0">
                  {prog.recommendedRoot} {SCALE_DEFINITIONS[prog.recommendedScale].label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Chord Step Editor (4 or 8 Steps) */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1C2130]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              Editor Visual de Progresión
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Haz clic en cualquier paso para modificar su grado (I–VII) y color armónico
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1D2332]">
            {([4, 8] as const).map((cnt) => {
              const active = harmony.stepCount === cnt;
              return (
                <button
                  key={cnt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange((prev) => ({ ...prev, stepCount: cnt }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#22293D] text-white'
                      : 'text-[#8992A8] hover:text-[#D5DCEB]'
                  }`}
                >
                  {cnt} pasos
                </button>
              );
            })}
          </div>
        </div>

        {/* Chord Step Cards */}
        <div className={`grid gap-2.5 ${harmony.stepCount === 8 ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-8' : 'grid-cols-2 sm:grid-cols-4'}`}>
          {activeSteps.map((step, idx) => {
            const voicing = buildChordVoicing(harmony.rootNote, harmony.scale, step, 3);
            const isSelected = idx === safeSelectedIdx;
            const isLive = isPlaying && idx === activeChordIndex % activeSteps.length;

            return (
              <button
                key={idx}
                type="button"
                data-testid={`chord-step-${idx}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedStepIdx(idx)}
                className={`relative text-left p-3.5 rounded-md border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  isSelected
                    ? 'bg-[#1A2030] border-[#E5A94C]'
                    : isLive
                      ? 'bg-[#171D2B] border-[#6C8CEB]'
                      : 'bg-[#11151E] border-[#1F2536] hover:border-[#35405C]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-mono">
                  <span className="text-[#7E879E]">Paso {idx + 1}</span>
                  {isLive && <span className="text-[#E5A94C] font-semibold">En vivo</span>}
                </div>
                <p className="font-display text-xl font-semibold text-[#F4F6FB] mt-1.5">
                  {voicing.symbol}
                </p>
                <p className="font-mono text-xs text-[#9AA3B8] mt-0.5">{voicing.roman}</p>
              </button>
            );
          })}
        </div>

        {/* Selected Step Degree & Extension Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-[#1C2130]">
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#A4ACC0]">
              Grado del Paso {safeSelectedIdx + 1}
            </span>
            <div className="grid grid-cols-7 gap-1.5">
              {DEGREE_LABELS.map((roman, degIdx) => {
                const active = selectedStep.degree === degIdx;
                return (
                  <button
                    key={roman}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Grado ${roman}`}
                    onClick={() => updateSelectedStep({ degree: degIdx })}
                    className={`h-9 rounded font-mono text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#E5A94C] border-[#E5A94C] text-[#0A0C10]'
                        : 'bg-[#121621] border-[#232A3C] text-[#C8CFDF] hover:border-[#3D4761]'
                    }`}
                  >
                    {roman}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[#A4ACC0]">
              Color / Extensión del Paso {safeSelectedIdx + 1}
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {CHORD_EXTENSIONS.map((ext) => {
                const active = selectedStep.extension === ext.id;
                return (
                  <button
                    key={ext.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateSelectedStep({ extension: ext.id })}
                    className={`h-9 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#E5A94C] border-[#E5A94C] text-[#0A0C10] font-semibold'
                        : 'bg-[#121621] border-[#232A3C] text-[#C8CFDF] hover:border-[#3D4761]'
                    }`}
                  >
                    {ext.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Melodic Sequence Pattern, Density, Evolutionary Mutation & Seed */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1C2130]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
              Secuencia Melódica y Evolución
            </h2>
            <p className="text-xs text-[#8D96AC] mt-0.5">
              Controla el movimiento generativo y la evolución orgánica para pistas de 5 a 30 minutos
            </p>
          </div>

          <button
            type="button"
            onClick={onNewSeed}
            data-testid="new-seed-btn"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#181E2D] border border-[#2B344A] text-[#F2F5FA] hover:border-[#E5A94C] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#E5A94C]" aria-hidden="true" />
            <span>Variar Secuencia (Semilla #{harmony.seed})</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {PATTERNS.map((pat) => {
            const active = harmony.pattern === pat.id;
            return (
              <button
                key={pat.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange((prev) => ({ ...prev, pattern: pat.id }))}
                className={`text-left p-3 rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  active
                    ? 'bg-[#1A2030] border-[#E5A94C] text-white'
                    : 'bg-[#11151E] border-[#1F2536] text-[#B7C0D4] hover:border-[#323B54]'
                }`}
              >
                <p className="text-xs font-semibold">{pat.label}</p>
                <p className="text-[11px] text-[#7E879E] mt-1 leading-snug">{pat.desc}</p>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <PrecisionSlider
            label="Densidad / Actividad de notas"
            value={harmony.density}
            min={0.1}
            max={1}
            step={0.01}
            displayValue={`${Math.round(harmony.density * 100)}%`}
            defaultValue={0.58}
            onChange={(val) => onChange((prev) => ({ ...prev, density: val }))}
          />
          <PrecisionSlider
            label="Mutación Evolutiva (inversiones y notas de paso)"
            value={harmony.mutation}
            min={0}
            max={1}
            step={0.01}
            displayValue={`${Math.round(harmony.mutation * 100)}%`}
            defaultValue={0.35}
            onChange={(val) => onChange((prev) => ({ ...prev, mutation: val }))}
          />
        </div>
      </div>
    </section>
  );
};
