import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Dices,
  Plus,
  RefreshCw,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  buildChordVoicing,
  CHORD_EXTENSIONS,
  getActiveChordSteps,
  getPresetStepsForCount,
  PROGRESSION_PRESETS,
  ROOT_NOTES,
  SCALE_DEFINITIONS,
} from '../audio/harmony';
import {
  computeStepBarDurations,
  createDefaultTensionStructure,
  DEFAULT_RANDOM_BARS,
  ENDING_STYLES,
  generateUniqueTensionStructure,
  resolveTensionSpans,
  TENSION_ARCHETYPE_ORDER,
  TENSION_ARCHETYPES,
} from '../audio/tensionEngine';
import type {
  BarsPerChord,
  ChordExtension,
  EndingStyle,
  HarmonyState,
  ProgressionStepCount,
  RootNote,
  ScaleType,
  SequencePattern,
  TensionArchetype,
  TensionSectionItem,
} from '../audio/types';
import { InfoTooltip } from './InfoTooltip';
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
const STEP_COUNT_OPTIONS: readonly ProgressionStepCount[] = [4, 5, 6, 8];
const PROG_LENGTH_OPTIONS: readonly (4 | 5 | 6)[] = [4, 5, 6];
const RANDOM_BAR_RANGES: readonly { id: string; min: 1 | 2; max: 4 | 6; label: string }[] = [
  { id: '1-4', min: 1, max: 4, label: '1–4c' },
  { id: '2-6', min: 2, max: 6, label: '2–6c' },
  { id: '1-6', min: 1, max: 6, label: '1–6c' },
];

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
  const [progLength, setProgLength] = useState<4 | 5 | 6>(
    harmony.stepCount === 5 || harmony.stepCount === 6 ? harmony.stepCount : 4,
  );
  const [tensionOpen, setTensionOpen] = useState<boolean>(Boolean(harmony.tension?.enabled));

  const activeSteps = getActiveChordSteps(harmony);
  const safeSelectedIdx = Math.min(selectedStepIdx, activeSteps.length - 1);
  const selectedStep = activeSteps[safeSelectedIdx];

  const randomBars = harmony.randomBars ?? DEFAULT_RANDOM_BARS;
  const tension = harmony.tension ?? createDefaultTensionStructure();

  const stepBarDurations = useMemo(
    () =>
      computeStepBarDurations(
        activeSteps.length,
        harmony.barsPerChord,
        randomBars,
        harmony.seed,
      ),
    [activeSteps.length, harmony.barsPerChord, randomBars, harmony.seed],
  );

  const tensionSpans = useMemo(
    () => resolveTensionSpans(tension, harmony.seed, randomBars),
    [tension, harmony.seed, randomBars],
  );
  const totalTensionBars = useMemo(
    () => tensionSpans.reduce((acc, s) => acc + s.bars, 0),
    [tensionSpans],
  );

  const handleSelectProgression = (presetId: string) => {
    const preset = PROGRESSION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const chosen = getPresetStepsForCount(preset, progLength);
    onChange((prev) => {
      const nextSteps = preset.steps8.map((s) => ({ ...s }));
      for (let i = 0; i < chosen.length; i++) {
        nextSteps[i] = { ...chosen[i] };
      }
      return {
        ...prev,
        rootNote: preset.recommendedRoot,
        scale: preset.recommendedScale,
        stepCount: progLength,
        steps: nextSteps,
      };
    });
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

  const updateRandomBars = (patch: Partial<typeof randomBars>) => {
    onChange((prev) => ({
      ...prev,
      randomBars: {
        ...(prev.randomBars ?? DEFAULT_RANDOM_BARS),
        ...patch,
      },
    }));
  };

  const updateTension = (updater: (prev: typeof tension) => typeof tension) => {
    onChange((prev) => ({
      ...prev,
      tension: updater(prev.tension ?? createDefaultTensionStructure()),
    }));
  };

  const handleGenerateUniqueStructure = () => {
    const nextSeed = Math.floor(Math.random() * 900000) + 100000;
    const generated = generateUniqueTensionStructure(
      nextSeed,
      tension.endingStyle,
      tension.linkRandomBars,
    );
    setTensionOpen(true);
    onChange((prev) => ({
      ...prev,
      tension: { ...generated, enabled: true },
      randomBars: tension.linkRandomBars
        ? {
            ...(prev.randomBars ?? DEFAULT_RANDOM_BARS),
            enabled: true,
            rollSeed: ((prev.randomBars?.rollSeed ?? 1) + 1) % 999999,
          }
        : prev.randomBars,
    }));
  };

  const addTensionSection = () => {
    const nextId = `sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    updateTension((prev) => ({
      ...prev,
      enabled: true,
      sections: [...prev.sections, { id: nextId, archetype: 'interludio', bars: 8 }],
    }));
  };

  const updateSectionItem = (idx: number, patch: Partial<TensionSectionItem>) => {
    updateTension((prev) => ({
      ...prev,
      sections: prev.sections.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const moveSectionItem = (idx: number, dir: -1 | 1) => {
    updateTension((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.sections.length) return prev;
      const copy = [...prev.sections];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return { ...prev, sections: copy };
    });
  };

  const removeSectionItem = (idx: number) => {
    updateTension((prev) => {
      if (prev.sections.length <= 1) return prev;
      return {
        ...prev,
        sections: prev.sections.filter((_, i) => i !== idx),
      };
    });
  };

  // Build TE Tension Curve SVG points
  const curveSvg = useMemo(() => {
    const w = 1000;
    const h = 72;
    const padX = 10;
    const padY = 10;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;
    if (tensionSpans.length === 0) return { line: '', fill: '', blocks: [] };

    const total = Math.max(1, tensionSpans[tensionSpans.length - 1].endBar);
    const pts: Array<[number, number]> = [];
    const blocks = tensionSpans.map((span) => {
      const x1 = padX + (span.startBar / total) * plotW;
      const x2 = padX + (span.endBar / total) * plotW;
      const midX = (x1 + x2) / 2;
      const y = padY + (1 - span.energy) * plotH;
      pts.push([x1, y], [x2, y]);
      return {
        id: span.id,
        x1,
        x2,
        midX,
        y,
        widthPct: ((span.endBar - span.startBar) / total) * 100,
        label: TENSION_ARCHETYPES[span.archetype].shortLabel,
        bars: span.bars,
        energy: span.energy,
        archetype: span.archetype,
      };
    });

    const line = pts
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(' ');
    const baseY = padY + plotH;
    const fill = `${line} L ${(padX + plotW).toFixed(1)} ${baseY.toFixed(1)} L ${padX.toFixed(1)} ${baseY.toFixed(1)} Z`;

    return { line, fill, blocks };
  }, [tensionSpans]);

  const stepGridClass =
    harmony.stepCount === 8
      ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-8'
      : harmony.stepCount === 6
        ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
        : harmony.stepCount === 5
          ? 'grid-cols-2 sm:grid-cols-5'
          : 'grid-cols-2 sm:grid-cols-4';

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
              Gobierna los 8 mundos en sincronía armónica en tiempo real y en la exportación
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

          {/* BPM, Harmonic Rhythm & Random Bars */}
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

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#A4ACC0]">Ritmo armónico</span>
                <span className="font-mono text-xs text-[#E6E9F0] tabular-nums">
                  {randomBars.enabled
                    ? `Aleatorio (${randomBars.minBars}–${randomBars.maxBars}c)`
                    : `${harmony.barsPerChord} ${harmony.barsPerChord === 1 ? 'compás' : 'compases'}`}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-[#0B0D13] border border-[#1B202E]">
                {BARS_OPTIONS.map((bars) => {
                  const active = !randomBars.enabled && harmony.barsPerChord === bars;
                  return (
                    <button
                      key={bars}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          barsPerChord: bars,
                          randomBars: {
                            ...(prev.randomBars ?? DEFAULT_RANDOM_BARS),
                            enabled: false,
                          },
                        }))
                      }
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

              {/* Random Bars ("Compases Aleatorios") Toggle + Range + Re-roll */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="random-bars-toggle"
                    aria-pressed={randomBars.enabled}
                    onClick={() => updateRandomBars({ enabled: !randomBars.enabled })}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                      randomBars.enabled
                        ? 'bg-[#1D283A] border-[#22D3EE] text-[#E6F8FC]'
                        : 'bg-[#11151E] border-[#232A3C] text-[#A4ACC0] hover:text-white'
                    }`}
                  >
                    <Dices className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
                    <span>Compases Aleatorios</span>
                  </button>
                  <InfoTooltip
                    label="Ayuda sobre Compases Aleatorios"
                    text="Asigna duraciones irregulares distintas a cada acorde (ej. 3c, 1c, 4c) manteniendo determinismo en la exportación."
                  />
                </div>

                {randomBars.enabled && (
                  <div className="flex items-center gap-1">
                    {RANDOM_BAR_RANGES.map((rng) => {
                      const active =
                        randomBars.minBars === rng.min && randomBars.maxBars === rng.max;
                      return (
                        <button
                          key={rng.id}
                          type="button"
                          onClick={() =>
                            updateRandomBars({ minBars: rng.min, maxBars: rng.max })
                          }
                          className={`px-2 py-1 rounded font-mono text-[11px] border ${
                            active
                              ? 'bg-[#22D3EE] border-[#22D3EE] text-[#08090C] font-semibold'
                              : 'bg-[#0B0D13] border-[#232A3C] text-[#9AA3B8] hover:text-white'
                          }`}
                        >
                          {rng.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      data-testid="random-bars-reroll"
                      onClick={() =>
                        updateRandomBars({
                          rollSeed: (randomBars.rollSeed + 17) % 999999,
                        })
                      }
                      title="Re-sortear duración en compases por acorde"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-[#182032] border border-[#2C3752] text-[#E6E9F0] hover:border-[#22D3EE]"
                    >
                      <Shuffle className="w-3 h-3" aria-hidden="true" />
                      <span>Re-sortear</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Curated Progressions Library with [4 acordes | 5 acordes | 6 acordes] selector */}
        <div className="lg:col-span-5 bg-[#0F1219] border border-[#1E2433] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F6FB]">
                Progresiones Listas
              </h2>
              <p className="text-xs text-[#8D96AC] mt-0.5">
                Elige longitud y carga estructuras coherentes paso a paso
              </p>
            </div>

            <div
              role="group"
              aria-label="Longitud de progresión"
              className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#08090C] border border-[#1F2638]"
            >
              {PROG_LENGTH_OPTIONS.map((len) => {
                const active = progLength === len;
                return (
                  <button
                    key={len}
                    type="button"
                    data-testid={`prog-length-${len}`}
                    aria-pressed={active}
                    onClick={() => setProgLength(len)}
                    className={`px-2 py-1 rounded text-[11px] font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#E5A94C] text-[#08090C]'
                        : 'text-[#8F98AE] hover:text-white'
                    }`}
                  >
                    {len} acordes
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            {PROGRESSION_PRESETS.map((prog) => (
              <button
                key={prog.id}
                type="button"
                data-testid={`progression-preset-${prog.id}`}
                onClick={() => handleSelectProgression(prog.id)}
                className="w-full text-left px-3.5 py-3 rounded-md bg-[#121621] border border-[#202638] hover:border-[#E5A94C]/70 hover:bg-[#171C2A] transition-colors flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#EEF1F8]">{prog.name}</p>
                  <p className="font-mono text-xs text-[#E5A94C] mt-0.5 truncate">
                    {prog.subtitlesByCount[progLength]}
                  </p>
                </div>
                <span className="text-[11px] text-[#7F889E] shrink-0">
                  {prog.recommendedRoot} {SCALE_DEFINITIONS[prog.recommendedScale].label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Chord Step Editor (4, 5, 6 or 8 Steps) */}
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
            {STEP_COUNT_OPTIONS.map((cnt) => {
              const active = harmony.stepCount === cnt;
              return (
                <button
                  key={cnt}
                  type="button"
                  data-testid={`step-count-${cnt}`}
                  aria-pressed={active}
                  onClick={() => onChange((prev) => ({ ...prev, stepCount: cnt }))}
                  className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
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

        {/* Chord Step Cards with Per-Chord Bar Count Badge */}
        <div className={`grid gap-2.5 ${stepGridClass}`}>
          {activeSteps.map((step, idx) => {
            const voicing = buildChordVoicing(harmony.rootNote, harmony.scale, step, 3);
            const isSelected = idx === safeSelectedIdx;
            const isLive = isPlaying && idx === activeChordIndex % activeSteps.length;
            const barLen = stepBarDurations[idx] ?? harmony.barsPerChord;

            return (
              <button
                key={idx}
                type="button"
                data-testid={`chord-step-${idx}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedStepIdx(idx)}
                className={`relative text-left p-3.5 rounded-md border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] cursor-pointer ${
                  isSelected
                    ? 'bg-[#1A2030] border-[#E5A94C]'
                    : isLive
                      ? 'bg-[#171D2B] border-[#6C8CEB]'
                      : 'bg-[#11151E] border-[#1F2536] hover:border-[#35405C]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px] font-mono">
                  <span className="text-[#7E879E]">Paso {idx + 1}</span>
                  <span
                    data-testid={`chord-step-bars-${idx}`}
                    className={`tabular-nums ${
                      randomBars.enabled ? 'text-[#22D3EE] font-semibold' : 'text-[#8F98AE]'
                    }`}
                  >
                    {barLen}c
                  </span>
                </div>
                <p className="font-display text-xl font-semibold text-[#F4F6FB] mt-1.5">
                  {voicing.symbol}
                </p>
                <div className="flex items-center justify-between mt-0.5">
                  <span className="font-mono text-xs text-[#9AA3B8]">{voicing.roman}</span>
                  {isLive && <span className="font-mono text-[10px] text-[#E5A94C] font-semibold">EN VIVO</span>}
                </div>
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

      {/* Collapsible Dynamic Tension & Section Structure Panel */}
      <div
        data-testid="tension-structure-panel"
        className="bg-[#0F1219] border border-[#1E2433] rounded-lg overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-start gap-2">
            <button
              type="button"
              data-testid="tension-panel-toggle"
              aria-expanded={tensionOpen}
              onClick={() => setTensionOpen((o) => !o)}
              className="flex items-center gap-2.5 text-left group cursor-pointer"
            >
              <ChevronDown
                className={`w-4 h-4 text-[#8D96AC] transition-transform ${
                  tensionOpen ? 'rotate-0' : '-rotate-90'
                }`}
                aria-hidden="true"
              />
              <div>
                <h2 className="font-display text-base font-semibold text-[#F4F6FB] group-hover:text-white">
                  Estructura y Tensión (Secciones)
                </h2>
                <p className="text-xs text-[#8D96AC] mt-0.5">
                  {tension.sections.length} secciones ({totalTensionBars} compases base) · Se distribuye proporcionalmente en exportaciones WAV/MP3
                </p>
              </div>
            </button>
            <div className="pt-1">
              <InfoTooltip
                label="Ayuda sobre Estructura y Tensión"
                text="Crea arcos musicales (Intro, Interludio, Clímax, Bajada, Cierre) que automatizan filtros, densidad y capas en vivo y al exportar."
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="generate-tension-structure-btn"
              onClick={handleGenerateUniqueStructure}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#182032] border border-[#22D3EE]/60 text-[#E6F8FC] hover:bg-[#1E2B42] transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#22D3EE]" aria-hidden="true" />
              <span>Generar estructura única</span>
            </button>

            <button
              type="button"
              data-testid="tension-enable-toggle"
              aria-pressed={tension.enabled}
              onClick={() => {
                const next = !tension.enabled;
                if (next) setTensionOpen(true);
                updateTension((prev) => ({ ...prev, enabled: next }));
              }}
              className={`px-3 py-1.5 rounded-md font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                tension.enabled
                  ? 'bg-[#FF5A1F] border-[#FF5A1F] text-[#08090C]'
                  : 'bg-[#11151E] border-[#252D40] text-[#8F98AE] hover:text-white'
              }`}
            >
              {tension.enabled ? 'ACTIVO' : 'APAGADO'}
            </button>
          </div>
        </div>

        {tensionOpen && (
          <div className="px-5 pb-5 pt-3 border-t border-[#1C2130] space-y-5">
            {/* TE-Style Tension Arc Visualizer */}
            <div className="rounded-lg border border-white/10 bg-[#08090C] overflow-hidden">
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/[0.06] text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400">
                <span>ARC • CURVA DE TENSIÓN DINÁMICA</span>
                <span className="tabular-nums text-slate-300">
                  {tension.enabled ? 'AUTOMATIZACIÓN EN VIVO + EXPORT' : 'VISTA PREVIA (APAGADO)'}
                </span>
              </div>
              <svg
                viewBox="0 0 1000 72"
                preserveAspectRatio="none"
                className="w-full h-20 block"
                aria-label="Curva de tensión por secciones"
              >
                {[0.25, 0.5, 0.75].map((g) => (
                  <line
                    key={g}
                    x1="10"
                    x2="990"
                    y1={10 + g * 52}
                    y2={10 + g * 52}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {curveSvg.blocks.map((blk) => (
                  <line
                    key={blk.id}
                    x1={blk.x1}
                    x2={blk.x1}
                    y1={8}
                    y2={64}
                    stroke="rgba(255,255,255,0.09)"
                    strokeDasharray="2 3"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {curveSvg.fill && <path d={curveSvg.fill} fill="rgba(255,90,31,0.14)" />}
                {curveSvg.line && (
                  <path
                    d={curveSvg.line}
                    fill="none"
                    stroke="#FF5A1F"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>
              {/* Proportional section timeline caption strip */}
              <div className="flex border-t border-white/[0.06] bg-[#0B0D12] px-2 py-1.5 gap-1 overflow-x-auto">
                {curveSvg.blocks.map((blk) => (
                  <div
                    key={`cap-${blk.id}`}
                    style={{ width: `${Math.max(10, blk.widthPct)}%` }}
                    className="min-w-[74px] flex items-center justify-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.03] border border-white/[0.05] text-[10px] font-mono text-slate-300 truncate"
                    title={`${blk.label} (${blk.bars} compases · ${Math.round(blk.energy * 100)}%)`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: blk.archetype === 'climax' ? '#FF5A1F' : '#22D3EE',
                      }}
                    />
                    <span className="truncate">{blk.label}</span>
                    <span className="text-slate-500 tabular-nums shrink-0">{blk.bars}c</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Section Blocks List & Builder */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#A4ACC0]">
                  Bloques de sección (ordenados en el tiempo)
                </span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-[#A4ACC0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tension.linkRandomBars}
                      onChange={(e) =>
                        updateTension((prev) => ({
                          ...prev,
                          linkRandomBars: e.target.checked,
                        }))
                      }
                      className="rounded accent-[#22D3EE]"
                    />
                    <span>Vincular con Compases Aleatorios</span>
                  </label>
                  <button
                    type="button"
                    data-testid="add-tension-section-btn"
                    onClick={addTensionSection}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-[#141925] border border-[#28324A] text-[#E6E9F0] hover:border-[#E5A94C]"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#E5A94C]" aria-hidden="true" />
                    <span>Agregar sección</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {tension.sections.map((sec, idx) => {
                  const prof = TENSION_ARCHETYPES[sec.archetype];
                  return (
                    <div
                      key={sec.id}
                      data-testid={`tension-section-row-${idx}`}
                      className="flex items-center gap-2 p-2.5 rounded-md bg-[#0B0D13] border border-[#1E2536]"
                    >
                      <span className="font-mono text-[11px] text-[#7E879E] w-5 text-center shrink-0">
                        {idx + 1}
                      </span>
                      <select
                        aria-label={`Tipo de sección ${idx + 1}`}
                        value={sec.archetype}
                        onChange={(e) =>
                          updateSectionItem(idx, {
                            archetype: e.target.value as TensionArchetype,
                          })
                        }
                        className="flex-1 min-w-0 h-8 px-2 rounded bg-[#121621] border border-[#252D40] text-xs text-[#F2F5FA] focus:outline-none focus:border-[#FF5A1F]"
                      >
                        {TENSION_ARCHETYPE_ORDER.map((arch) => (
                          <option key={arch} value={arch}>
                            {TENSION_ARCHETYPES[arch].label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="number"
                          aria-label={`Compases de sección ${idx + 1}`}
                          min={2}
                          max={32}
                          step={2}
                          value={sec.bars}
                          onChange={(e) =>
                            updateSectionItem(idx, {
                              bars: Math.max(2, Math.min(32, parseInt(e.target.value, 10) || 4)),
                            })
                          }
                          className="w-14 h-8 px-2 rounded bg-[#121621] border border-[#252D40] font-mono text-xs text-center text-[#F2F5FA] tabular-nums"
                        />
                        <span className="text-[11px] font-mono text-[#7E879E]">c</span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Subir sección ${idx + 1}`}
                          disabled={idx === 0}
                          onClick={() => moveSectionItem(idx, -1)}
                          className="p-1 rounded text-[#8F98AE] hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Bajar sección ${idx + 1}`}
                          disabled={idx === tension.sections.length - 1}
                          onClick={() => moveSectionItem(idx, 1)}
                          className="p-1 rounded text-[#8F98AE] hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Eliminar sección ${idx + 1}`}
                          disabled={tension.sections.length <= 1}
                          onClick={() => removeSectionItem(idx)}
                          className="p-1 rounded text-[#8F98AE] hover:text-[#F28B9C] disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <span className="hidden xl:inline font-mono text-[10px] text-[#7E879E] w-9 text-right tabular-nums">
                        {Math.round(prof.energy * 100)}%
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4 Distinct Ending Styles ("Cierres Distintos") */}
            <div className="space-y-2 pt-3 border-t border-[#1C2130]">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-[#A4ACC0]">
                  Tipo de Cierre (al finalizar la pieza / exportación)
                </span>
                <InfoTooltip
                  label="Ayuda sobre Tipo de Cierre"
                  text="Define el comportamiento musical y de mezcla del bloque final para que cada pista tenga un final intencional."
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {ENDING_STYLES.map((style) => {
                  const active = tension.endingStyle === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      data-testid={`ending-style-${style.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        updateTension((prev) => ({
                          ...prev,
                          endingStyle: style.id as EndingStyle,
                        }))
                      }
                      className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1A2030] border-[#FF5A1F] text-white'
                          : 'bg-[#0B0D13] border-[#1F2536] text-[#B7C0D4] hover:border-[#35405C]'
                      }`}
                    >
                      <p className="text-xs font-semibold">{style.label}</p>
                      <p className="text-[11px] text-[#838DA5] mt-1 leading-snug">
                        {style.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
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
