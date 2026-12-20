import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileJson,
  Layers,
  Play,
  Radio,
  Repeat,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Upload,
} from 'lucide-react';
import type { LiveStageTelemetry } from '../audio/AmbientAudioEngine';
import {
  EXAMPLE_LIVE_SONG,
  formatBeatCount,
  formatBeatsLabel,
  formatLiveSongJson,
  formatSectionChordsPreview,
  getSectionDefaultBeats,
  getSectionTotalBeats,
  normalizeKeyToRootNote,
  parseLiveSongJson,
} from '../audio/chordsParser';
import { formatDb, formatHz, logFreqToNorm, normToLogFreq } from '../audio/dsp';
import { ROOT_NOTES } from '../audio/harmony';
import { LIVE_PAD_PRESETS } from '../audio/livePadPresets';
import type {
  BaseQuality,
  ChordBlendParams,
  CustomSoundPatch,
  LivePadPresetId,
  LiveSong,
  MasterEqParams,
  RecordingStatus,
  RootNote,
  SectionType,
  SongLibraryItem,
  SonicRole,
  StudioState,
  WorldChannelState,
  WorldId,
} from '../audio/types';
import { ChordBlendPanel } from './ChordBlendPanel';
import { DualRecordingBar } from './DualRecordingBar';
import { InstrumentInspector } from './InstrumentInspector';
import { MixerConsole } from './MixerConsole';
import { PrecisionSlider } from './PrecisionSlider';
import { RoleSelectorBar } from './RoleSelectorBar';
import { SongLibraryPanel } from './SongLibraryPanel';

interface LiveWorshipStageProps {
  state: StudioState;
  defaultChannels: Record<WorldId, WorldChannelState>;
  customSounds: CustomSoundPatch[];
  selectedWorld: WorldId;
  activePadPreset: LivePadPresetId | null;
  song: LiveSong;
  telemetry: LiveStageTelemetry;
  isPlaying: boolean;
  isStopping: boolean;
  loopSection: boolean;
  baseActive: boolean;
  baseQuality: BaseQuality;
  baseAutoCycle: boolean;
  recordingStatus: RecordingStatus;
  onSelectWorld: (id: WorldId) => void;
  onSelectPadPreset: (id: LivePadPresetId) => void;
  onUpdateChannel: (id: WorldId, updater: (ch: WorldChannelState) => WorldChannelState) => void;
  onUpdateCustomSound: (id: string, updater: (p: CustomSoundPatch) => CustomSoundPatch) => void;
  onEditCustomSound: (patch: CustomSoundPatch) => void;
  onToggleRole: (role: SonicRole) => void;
  onPlayOrSmoothStop: () => void;
  onEmergencyStop: () => void;
  onToggleInstantRecord: () => void;
  onToggleSequenceRecord: () => void;
  onQueueSection: (sectionIdx: number) => void;
  onToggleLoopSection: () => void;
  onToggleBase: () => void;
  onChangeBaseQuality: (q: BaseQuality) => void;
  onToggleBaseAutoCycle: () => void;
  onChangeLiveKey: (key: RootNote) => void;
  onChangeLiveBpm: (bpm: number) => void;
  onLoadSong: (song: LiveSong) => void;
  onChangeMasterVolume: (vol: number) => void;
  onChangeMasterLowPassHz: (hz: number) => void;
  onChangeMasterHighPassHz: (hz: number) => void;
  onChangeMasterEq: (updater: (prev: MasterEqParams) => MasterEqParams) => void;
  onChangeChordBlend: (updater: (prev: ChordBlendParams) => ChordBlendParams) => void;
  onChangeSmoothStopSec: (sec: number) => void;
  onResetChannel: () => void;
  songLibrary: SongLibraryItem[];
  activeSongId: string | null;
  isLoadingSongs: boolean;
  isSavingSong: boolean;
  songsBackendAvailable: boolean;
  onSelectLibrarySong: (item: SongLibraryItem) => void;
  onSaveSongToFolder: (song: LiveSong, preferredId?: string) => Promise<void>;
  onDeleteLibrarySong: (item: SongLibraryItem) => Promise<void>;
  onRefreshSongs: () => void;
}

const SECTION_STYLE: Record<
  SectionType,
  { idle: string; active: string; badge: string; label: string }
> = {
  intro: {
    idle: 'bg-[#101C24] border-[#214559] text-[#A4D8EA] hover:border-[#3989AD]',
    active: 'bg-[#133344] border-[#42B8D8] text-white',
    badge: 'text-[#55CBE8]',
    label: 'Intro',
  },
  outro: {
    idle: 'bg-[#101C24] border-[#214559] text-[#A4D8EA] hover:border-[#3989AD]',
    active: 'bg-[#133344] border-[#42B8D8] text-white',
    badge: 'text-[#55CBE8]',
    label: 'Salida',
  },
  verse: {
    idle: 'bg-[#11192B] border-[#243963] text-[#AEC7F4] hover:border-[#4972C4]',
    active: 'bg-[#182B4F] border-[#5B8DEF] text-white',
    badge: 'text-[#7AA6FF]',
    label: 'Verso',
  },
  chorus: {
    idle: 'bg-[#261914] border-[#593424] text-[#F4C4A4] hover:border-[#C26A3E]',
    active: 'bg-[#452418] border-[#E87E45] text-white',
    badge: 'text-[#F5A169]',
    label: 'Coro',
  },
  bridge: {
    idle: 'bg-[#1D152B] border-[#442C66] text-[#D1B5F5] hover:border-[#8554C9]',
    active: 'bg-[#331E54] border-[#A776F2] text-white',
    badge: 'text-[#C29BFA]',
    label: 'Puente',
  },
};

const LPF_MIN_HZ = 200;
const LPF_MAX_HZ = 20000;
const HPF_MIN_HZ = 20;
const HPF_MAX_HZ = 2000;

const PULSE_GRID_COLS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
  7: 'grid-cols-7',
  8: 'grid-cols-8',
};

function formatSignedDb(db: number): string {
  const sign = db > 0.05 ? '+' : '';
  return `${sign}${db.toFixed(1)} dB`;
}

export const LiveWorshipStage: React.FC<LiveWorshipStageProps> = ({
  state,
  defaultChannels,
  customSounds,
  selectedWorld,
  activePadPreset,
  song,
  telemetry,
  isPlaying,
  isStopping,
  loopSection,
  baseActive,
  baseQuality,
  baseAutoCycle,
  recordingStatus,
  onSelectWorld,
  onSelectPadPreset,
  onUpdateChannel,
  onUpdateCustomSound,
  onEditCustomSound,
  onToggleRole,
  onPlayOrSmoothStop,
  onEmergencyStop,
  onToggleInstantRecord,
  onToggleSequenceRecord,
  onQueueSection,
  onToggleLoopSection,
  onToggleBase,
  onChangeBaseQuality,
  onToggleBaseAutoCycle,
  onChangeLiveKey,
  onChangeLiveBpm,
  onLoadSong,
  onChangeMasterVolume,
  onChangeMasterLowPassHz,
  onChangeMasterHighPassHz,
  onChangeMasterEq,
  onChangeChordBlend,
  onChangeSmoothStopSec,
  onResetChannel,
  songLibrary,
  activeSongId,
  isLoadingSongs,
  isSavingSong,
  songsBackendAvailable,
  onSelectLibrarySong,
  onSaveSongToFolder,
  onDeleteLibrarySong,
  onRefreshSongs,
}) => {
  const [openDrawer, setOpenDrawer] = useState<'none' | 'json' | 'mixer'>('none');
  const [jsonDraft, setJsonDraft] = useState<string>(() => formatLiveSongJson(song));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonSuccess, setJsonSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Keep JSON editor synchronized when key, BPM, or song changes live
  useEffect(() => {
    setJsonDraft(formatLiveSongJson(song));
  }, [song]);

  const pulseCount = Math.max(1, Math.min(8, telemetry.displayBeatCount || telemetry.beatsPerBar));
  const beats = Array.from({ length: pulseCount }, (_, i) => i + 1);
  const pulseGridClass = PULSE_GRID_COLS[pulseCount] ?? 'grid-cols-4';
  const isCurrentCustomBeats =
    !baseActive && Math.abs(telemetry.chordBeats - telemetry.sectionDefaultBeats) > 0.001;
  const isNextCustomBeats =
    !baseActive && Math.abs(telemetry.nextChordBeats - telemetry.nextSectionDefaultBeats) > 0.001;
  const isSplitBarChord = !baseActive && telemetry.chordBeats < telemetry.beatsPerBar - 0.001;
  const smoothStopSec = Math.max(4, Math.min(6, state.master.smoothStopSec ?? 4.5));
  const lowPassHz = state.master.lowPassHz ?? 18000;
  const highPassHz = state.master.highPassHz ?? 24;
  const eq = state.master.eq ?? { lowDb: 0, midDb: 0, highDb: 0 };
  const activeKeyRoot = normalizeKeyToRootNote(song.key);

  const handleApplyJson = () => {
    const { song: parsed, error } = parseLiveSongJson(jsonDraft);
    if (error || !parsed) {
      setJsonError(error ?? 'JSON inválido');
      setJsonSuccess(null);
      return;
    }
    setJsonError(null);
    onLoadSong(parsed);
    setJsonSuccess(`Canción "${parsed.title}" cargada (${parsed.key} · ${parsed.bpm} BPM · ${parsed.timeSignature}).`);
  };

  const handleSaveJsonToFolder = async () => {
    const { song: parsed, error } = parseLiveSongJson(jsonDraft);
    if (error || !parsed) {
      setJsonError(error ?? 'JSON inválido');
      setJsonSuccess(null);
      return;
    }
    setJsonError(null);
    onLoadSong(parsed);
    await onSaveSongToFolder(parsed);
    setJsonSuccess(`Canción "${parsed.title}" guardada en la carpeta /songs.`);
  };

  const handleLoadExample = () => {
    const formatted = formatLiveSongJson(EXAMPLE_LIVE_SONG);
    setJsonDraft(formatted);
    setJsonError(null);
    onLoadSong(EXAMPLE_LIVE_SONG);
    setJsonSuccess('Canción de ejemplo cargada (incluye compases divididos en Coro y Puente).');
  };

  const handleUploadJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setJsonDraft(text);
      const { song: parsed, error } = parseLiveSongJson(text);
      if (error || !parsed) {
        setJsonError(error ?? 'Archivo JSON inválido.');
      } else {
        setJsonError(null);
        onLoadSong(parsed);
        setJsonSuccess(`Archivo "${file.name}" cargado en escenario.`);
      }
    } finally {
      e.target.value = '';
    }
  };

  return (
    <section
      aria-label="Escenario Modo En Vivo"
      data-testid="live-worship-stage"
      className="space-y-4"
    >
      {/* 1. Top Stage Cockpit: Current/Next Chord, Beat Bar, Key & Tempo + BASE Drone */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left 8 cols: Chord & Beat Telemetry + Key & Tempo Controls */}
        <div className="lg:col-span-8 bg-[#0E1118] border border-[#22293A] rounded-lg p-5 md:p-6 flex flex-col justify-between gap-4">
          {/* Song Header & Transport Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#1B202E]">
            <div className="min-w-0">
              <h1 className="font-display text-xl md:text-2xl font-semibold text-[#F5F7FC] truncate">
                {song.title}
              </h1>
              <p className="font-mono text-xs text-[#9AA3B8] mt-0.5">
                Tonalidad {song.key} · {state.harmony.bpm} BPM · Compás {song.timeSignature}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="live-play-stop-btn"
                onClick={onPlayOrSmoothStop}
                onDoubleClick={() => {
                  if (isPlaying || isStopping) onEmergencyStop();
                }}
                title={
                  isPlaying
                    ? `Clic: detención orgánica (${smoothStopSec.toFixed(1)}s + colas wet) · Doble clic o Esc: parada rápida (0.4s)`
                    : 'Iniciar ejecución en vivo [Espacio]'
                }
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-md text-sm font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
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
                    <span>Descendiendo... (2x: rápido)</span>
                  </>
                ) : isPlaying ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Detener ({smoothStopSec.toFixed(1)}s)</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Iniciar En Vivo</span>
                  </>
                )}
              </button>

              <DualRecordingBar
                status={recordingStatus}
                onToggleInstantRecord={onToggleInstantRecord}
                onToggleSequenceRecord={onToggleSequenceRecord}
              />
            </div>
          </div>

          {/* Live Key (Tonalidad) Selector & Tempo (BPM) Slider */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 pb-3.5 border-b border-[#1B202E] items-center">
            <div className="xl:col-span-8 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#9AA3B8]">
                  Tonalidad En Vivo (transpone acordes y BASE)
                </span>
                <span
                  data-testid="live-active-key"
                  className="font-mono text-xs font-semibold text-[#55CBE8]"
                >
                  {song.key}
                </span>
              </div>
              <div
                role="group"
                aria-label="Selector de tonalidad en vivo"
                className="grid grid-cols-6 sm:grid-cols-12 gap-1"
              >
                {ROOT_NOTES.map((note) => {
                  const isActive = activeKeyRoot === note;
                  return (
                    <button
                      key={note}
                      type="button"
                      data-testid={`live-key-${note}`}
                      aria-pressed={isActive}
                      onClick={() => onChangeLiveKey(note)}
                      className={`h-8 rounded font-mono text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B8D8] ${
                        isActive
                          ? 'bg-[#42B8D8] border-[#42B8D8] text-[#071117]'
                          : 'bg-[#121621] border-[#22293A] text-[#C8CFDF] hover:border-[#42B8D8]/70 hover:text-white'
                      }`}
                    >
                      {note}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="xl:col-span-4 xl:border-l xl:border-[#1B202E] xl:pl-4">
              <PrecisionSlider
                label="Tempo (BPM)"
                value={state.harmony.bpm}
                min={40}
                max={140}
                step={1}
                displayValue={`${state.harmony.bpm} BPM`}
                defaultValue={72}
                accentColor="#E5A94C"
                compact
                onChange={(val) => onChangeLiveBpm(Math.round(val))}
              />
            </div>
          </div>

          {/* Giant Stage-Legible Current & Next Chord */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-7 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-[#8F98AE]">
                  {baseActive ? 'Modo BASE activo (Pedal de Tónica)' : 'Acorde Actual'}
                </p>
                {isCurrentCustomBeats && (
                  <span
                    data-testid="live-current-chord-beats-badge"
                    className="px-1.5 py-0.5 rounded bg-[#231E14] border border-[#E5A94C]/60 font-mono text-[11px] font-semibold text-[#F6CE82]"
                  >
                    {formatBeatsLabel(telemetry.chordBeats)}
                  </span>
                )}
              </div>
              <div
                data-testid="live-current-chord"
                className={`font-display text-5xl md:text-7xl font-bold tracking-tight leading-none ${
                  baseActive ? 'text-[#55CBE8]' : 'text-[#F6F8FC]'
                }`}
              >
                {telemetry.currentChordSymbol}
              </div>
              {!baseActive && (
                <p data-testid="live-bar-readout" className="font-mono text-xs text-[#9AA3B8] pt-1">
                  {isSplitBarChord
                    ? `Compás dividido · Tiempo ${telemetry.beatInChord} de ${formatBeatCount(telemetry.chordBeats)}`
                    : `Compás ${telemetry.barInChord} de ${telemetry.barsPerChord}`}{' '}
                  · Acorde {telemetry.chordIndex + 1}/{telemetry.totalChordsInSection}
                </p>
              )}
            </div>

            <div className="sm:col-span-5 sm:text-right space-y-1 sm:border-l sm:border-[#1D2332] sm:pl-5">
              <div className="flex flex-wrap items-center sm:justify-end gap-2">
                <p className="text-xs font-medium text-[#8F98AE]">Siguiente</p>
                {isNextCustomBeats && (
                  <span
                    data-testid="live-next-chord-beats-badge"
                    className="px-1.5 py-0.5 rounded bg-[#142029] border border-[#42B8D8]/55 font-mono text-[11px] font-semibold text-[#89DDF2]"
                  >
                    {formatBeatsLabel(telemetry.nextChordBeats)}
                  </span>
                )}
              </div>
              <div
                data-testid="live-next-chord"
                className="font-display text-3xl md:text-4xl font-semibold text-[#E5A94C] leading-tight"
              >
                {telemetry.nextChordSymbol}
              </div>
              {telemetry.queuedSectionIndex !== null && song.sections[telemetry.queuedSectionIndex] && (
                <p className="font-mono text-xs text-[#7AC4D6]">
                  En cola → {song.sections[telemetry.queuedSectionIndex].name}
                </p>
              )}
            </div>
          </div>

          {/* Dynamic Beat Pulse Bar matching exact beats of the sounding chord (e.g. 1-2 for 2t, 1-2-3-4 for 4t) */}
          <div className="pt-1 space-y-2">
            <div
              data-testid="live-beat-cells"
              className={`grid ${pulseGridClass} gap-2`}
            >
              {beats.map((b) => {
                const isCurrentBeat = isPlaying && telemetry.displayBeatIndex === b;
                const isPassed = isPlaying && telemetry.displayBeatIndex > b;
                return (
                  <div
                    key={b}
                    data-testid={`live-beat-cell-${b}`}
                    className={`h-10 rounded-md border flex items-center justify-center font-mono text-sm font-semibold transition-colors ${
                      isCurrentBeat
                        ? b === 1
                          ? 'bg-[#E5A94C] border-[#E5A94C] text-[#0A0C10]'
                          : 'bg-[#253048] border-[#6C8CEB] text-white'
                        : isPassed
                          ? 'bg-[#151A26] border-[#263046] text-[#9AA3B8]'
                          : 'bg-[#0B0D13] border-[#1A202E] text-[#5B647A]'
                    }`}
                  >
                    {b}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-3">
              <progress
                aria-label="Progreso de tiempos del acorde actual"
                value={isPlaying ? Math.round(telemetry.chordProgress * 100) : 0}
                max={100}
                className="w-full h-1.5 appearance-none rounded-full overflow-hidden bg-[#141925] [&::-webkit-progress-bar]:bg-[#141925] [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-value]:bg-[#E5A94C] [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:bg-[#E5A94C] [&::-moz-progress-bar]:rounded-full"
              />
              <span className="font-mono text-[11px] text-[#7E879E] whitespace-nowrap shrink-0">
                {baseActive
                  ? `${telemetry.beatInBar}/${telemetry.beatsPerBar}t`
                  : `${telemetry.beatInChord}/${formatBeatCount(telemetry.chordBeats)}t`}
              </span>
            </div>
          </div>
        </div>

        {/* Right 4 cols: BASE (Tónica) Drone Panel + Master Level & Smooth Stop */}
        <div className="lg:col-span-4 bg-[#0E1118] border border-[#22293A] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#D6DCEB]">Pedal Atmosférico</span>
              <span className="font-mono text-[11px] text-[#7E879E]">Atajo [B]</span>
            </div>

            <button
              type="button"
              data-testid="base-mode-btn"
              aria-pressed={baseActive}
              onClick={onToggleBase}
              className={`w-full py-4 px-4 rounded-lg border text-left transition-all flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B8D8] ${
                baseActive
                  ? 'bg-[#12303D] border-[#42B8D8] text-white'
                  : 'bg-[#131722] border-[#252D40] text-[#E6E9F0] hover:border-[#42B8D8]/70'
              }`}
            >
              <div>
                <p className="font-display text-lg font-bold tracking-tight">
                  BASE (Tónica {song.key})
                </p>
                <p className="text-xs opacity-80 mt-0.5">
                  {baseActive
                    ? `Sosteniendo ${telemetry.baseLabel}`
                    : 'Suspende progresión y sostiene pad continuo'}
                </p>
              </div>
              <Radio
                className={`w-6 h-6 shrink-0 ${baseActive ? 'text-[#55CBE8]' : 'text-[#6D768E]'}`}
                aria-hidden="true"
              />
            </button>

            {/* Immediate Crossfade Quality Controls: Natural <-> Sus2 <-> Sus4 */}
            <div className="space-y-1.5">
              <span className="text-xs text-[#9AA3B8]">Cualidad de BASE (crossfade suave)</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['natural', 'sus2', 'sus4'] as BaseQuality[]).map((q) => {
                  const active = baseQuality === q;
                  const label = q === 'natural' ? 'Natural' : q === 'sus2' ? 'Sus2' : 'Sus4';
                  return (
                    <button
                      key={q}
                      type="button"
                      data-testid={`base-quality-${q}`}
                      aria-pressed={active}
                      onClick={() => onChangeBaseQuality(q)}
                      className={`h-10 rounded-md font-mono text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#42B8D8] border-[#42B8D8] text-[#081217]'
                          : 'bg-[#121621] border-[#232B3D] text-[#C8CFDF] hover:border-[#3E4C6A]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              data-testid="base-autocycle-btn"
              aria-pressed={baseAutoCycle}
              onClick={onToggleBaseAutoCycle}
              className={`w-full py-2 px-3 rounded-md text-xs font-medium border flex items-center justify-between gap-2 transition-colors ${
                baseAutoCycle
                  ? 'bg-[#172834] border-[#42B8D8]/75 text-[#B4E8F5]'
                  : 'bg-[#11151E] border-[#1F2536] text-[#9AA3B8] hover:text-white'
              }`}
            >
              <span>Ciclo automático (Sus2 → Sus4 → Natural)</span>
              <span className="font-mono text-[11px]">{baseAutoCycle ? 'ACTIVO' : 'OFF'}</span>
            </button>
          </div>

          {/* Master Level & Smooth Stop */}
          <div className="space-y-3 pt-3 border-t border-[#1C2130]">
            <PrecisionSlider
              label="Volumen Master En Vivo"
              value={state.master.volume}
              min={0}
              max={1}
              step={0.01}
              displayValue={formatDb(state.master.volume)}
              defaultValue={0.82}
              compact
              onChange={onChangeMasterVolume}
            />
            <PrecisionSlider
              label="Organic Stop (4–6s)"
              value={smoothStopSec}
              min={4}
              max={6}
              step={0.25}
              displayValue={`${smoothStopSec.toFixed(1)} s`}
              defaultValue={4.5}
              compact
              onChange={onChangeSmoothStopSec}
            />
          </div>
        </div>
      </div>

      {/* 2. Live Master Filters (Low-Pass & High-Pass in Hz) + 3-Band Equalizer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Dual Filters in Hz */}
        <div
          data-testid="live-filters-panel"
          className="lg:col-span-6 bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1C2130]">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4F6FB]">
                Filtros Master (Hz)
              </h2>
              <p className="text-[11px] text-[#8D96AC]">
                Barrido logarítmico en tiempo real sin clics
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onChangeMasterLowPassHz(18000);
                onChangeMasterHighPassHz(24);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] text-[#9AA3B8] hover:text-white bg-[#141925] border border-[#232A3C] transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Abrir filtros</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <PrecisionSlider
              label="Low-Pass Filter (LPF)"
              value={logFreqToNorm(lowPassHz, LPF_MIN_HZ, LPF_MAX_HZ)}
              min={0}
              max={1}
              step={0.002}
              displayValue={formatHz(lowPassHz)}
              defaultValue={logFreqToNorm(18000, LPF_MIN_HZ, LPF_MAX_HZ)}
              accentColor="#E5A94C"
              compact
              onChange={(norm) =>
                onChangeMasterLowPassHz(Math.round(normToLogFreq(norm, LPF_MIN_HZ, LPF_MAX_HZ)))
              }
            />
            <PrecisionSlider
              label="High-Pass Filter (HPF)"
              value={logFreqToNorm(highPassHz, HPF_MIN_HZ, HPF_MAX_HZ)}
              min={0}
              max={1}
              step={0.002}
              displayValue={formatHz(highPassHz)}
              defaultValue={logFreqToNorm(24, HPF_MIN_HZ, HPF_MAX_HZ)}
              accentColor="#42B8D8"
              compact
              onChange={(norm) =>
                onChangeMasterHighPassHz(Math.round(normToLogFreq(norm, HPF_MIN_HZ, HPF_MAX_HZ)))
              }
            />
          </div>
        </div>

        {/* 3-Band Master Equalizer */}
        <div
          data-testid="live-eq-panel"
          className="lg:col-span-6 bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1C2130]">
            <div>
              <h2 className="font-display text-sm font-semibold text-[#F4F6FB]">
                Ecualizador Master (3 Bandas)
              </h2>
              <p className="text-[11px] text-[#8D96AC]">
                Moldea graves (160 Hz), medios (1 kHz) y agudos (4.5 kHz) en vivo
              </p>
            </div>
            <button
              type="button"
              data-testid="live-eq-reset-btn"
              onClick={() => onChangeMasterEq(() => ({ lowDb: 0, midDb: 0, highDb: 0 }))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] text-[#9AA3B8] hover:text-white bg-[#141925] border border-[#232A3C] transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Plano (0 dB)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <PrecisionSlider
              label="Graves (160 Hz)"
              value={eq.lowDb}
              min={-12}
              max={12}
              step={0.5}
              displayValue={formatSignedDb(eq.lowDb)}
              defaultValue={0}
              accentColor="#5B8DEF"
              compact
              onChange={(val) => onChangeMasterEq((prev) => ({ ...prev, lowDb: val }))}
            />
            <PrecisionSlider
              label="Medios (1.0 kHz)"
              value={eq.midDb}
              min={-12}
              max={12}
              step={0.5}
              displayValue={formatSignedDb(eq.midDb)}
              defaultValue={0}
              accentColor="#E5A94C"
              compact
              onChange={(val) => onChangeMasterEq((prev) => ({ ...prev, midDb: val }))}
            />
            <PrecisionSlider
              label="Agudos (4.5 kHz)"
              value={eq.highDb}
              min={-12}
              max={12}
              step={0.5}
              displayValue={formatSignedDb(eq.highDb)}
              defaultValue={0}
              accentColor="#55CBE8"
              compact
              onChange={(val) => onChangeMasterEq((prev) => ({ ...prev, highDb: val }))}
            />
          </div>
        </div>
      </div>

      {/* 2B. Optional Smooth Chord Blend Effect (Decay, Transition Time, Blend %) */}
      <ChordBlendPanel
        chordBlend={state.master.chordBlend}
        onChange={onChangeChordBlend}
      />

      {/* 3. Specialized Live Pad Sound Bank (Órgano, Cuerdas, Sustractivo, Shimmer, Drone, Coro...) */}
      <div
        data-testid="live-pad-bank"
        className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#E5A94C]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#F4F6FB]">
                Tipos de Sonidos y Pads En Vivo
              </h2>
              <p className="text-xs text-[#8D96AC]">
                Cambia de timbre instantáneamente sin cortar el audio ni alterar tu tonalidad, EQ o BPM
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
          {LIVE_PAD_PRESETS.map((preset) => {
            const isSelected = activePadPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`live-pad-preset-${preset.id}`}
                aria-pressed={isSelected}
                onClick={() => onSelectPadPreset(preset.id)}
                title={preset.description}
                className={`text-left p-3 rounded-md border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  isSelected
                    ? 'bg-[#192132] border-[#E5A94C] text-white'
                    : 'bg-[#11151E] border-[#1F2536] text-[#C8CFDF] hover:border-[#3A4663] hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="font-mono text-[10px] text-[#8F98AE] truncate">
                    {preset.tag}
                  </span>
                  <span
                    aria-hidden="true"
                    className="w-3.5 h-1 rounded-full shrink-0"
                    style={{
                      backgroundColor: preset.accent,
                      opacity: isSelected ? 1 : 0.45,
                    }}
                  />
                </div>
                <p className="text-xs font-semibold leading-snug truncate">{preset.name}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Color-Coded Song Section Launcher + Loop Toggle */}
      <div className="bg-[#0F1219] border border-[#1E2433] rounded-lg p-4 md:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F4F6FB]">
              Secciones de la Canción (Teclas 1–9)
            </h2>
            <p className="text-xs text-[#8D96AC]">
              Haz clic en cualquier sección para ponerla en cola al finalizar el compás actual
            </p>
          </div>

          <button
            type="button"
            data-testid="loop-section-toggle"
            aria-pressed={loopSection}
            onClick={onToggleLoopSection}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              loopSection
                ? 'bg-[#2E2412] border-[#E5A94C] text-[#FAD68F]'
                : 'bg-[#121621] border-[#252D40] text-[#C8CFDF] hover:border-[#3D4761]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loopSection ? 'Loop en sección actual' : 'Avance continuo de canción'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {song.sections.map((sec, idx) => {
            const palette = SECTION_STYLE[sec.type] ?? SECTION_STYLE.verse;
            const isActive = !baseActive && telemetry.sectionIndex === idx;
            const isQueued = telemetry.queuedSectionIndex === idx;
            const defBeats = getSectionDefaultBeats(sec, song.timeSignature);
            const hasMixedBeats = sec.chords.some((c) => Math.abs(c.beats - defBeats) > 0.001);
            const totalBeats = getSectionTotalBeats(sec);

            return (
              <button
                key={`${sec.name}_${idx}`}
                type="button"
                data-testid={`live-section-${idx}`}
                aria-pressed={isActive}
                onClick={() => onQueueSection(idx)}
                className={`text-left p-3.5 rounded-lg border-2 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A94C] ${
                  isActive ? palette.active : palette.idle
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="opacity-75">[{idx + 1}] {palette.label}</span>
                  {isQueued ? (
                    <span className="text-[#E5A94C] font-semibold">En cola</span>
                  ) : isActive ? (
                    <span className="font-semibold">Activa</span>
                  ) : (
                    <span className="opacity-65">
                      {hasMixedBeats ? `${formatBeatCount(totalBeats)}t` : `${sec.barsPerChord}c/ac`}
                    </span>
                  )}
                </div>
                <p className="font-display text-lg font-semibold mt-1 truncate">{sec.name}</p>
                <p className="font-mono text-xs opacity-80 truncate mt-1">
                  {formatSectionChordsPreview(sec, song.timeSignature)}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Quick Sonic Role Toggles */}
      <RoleSelectorBar
        state={state}
        customSounds={customSounds}
        onToggleRole={onToggleRole}
      />

      {/* 5B. Songs JSON Folder Browser & Search (/songs/*.json) */}
      <SongLibraryPanel
        songs={songLibrary}
        activeSongId={activeSongId}
        currentSong={song}
        isLoading={isLoadingSongs}
        isSaving={isSavingSong}
        backendAvailable={songsBackendAvailable}
        onSelectSong={onSelectLibrarySong}
        onSaveCurrentSong={() => void onSaveSongToFolder(song)}
        onDeleteSong={(item) => void onDeleteLibrarySong(item)}
        onRefresh={onRefreshSongs}
      />

      {/* 6. Collapsible Stage Drawers: JSON Editor & Live Mixer/Inspector */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="toggle-json-drawer-btn"
          aria-expanded={openDrawer === 'json'}
          onClick={() => setOpenDrawer((curr) => (curr === 'json' ? 'none' : 'json'))}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold border transition-colors ${
            openDrawer === 'json'
              ? 'bg-[#1B2232] border-[#E5A94C] text-white'
              : 'bg-[#0F1219] border-[#22293A] text-[#C8CFDF] hover:border-[#3A4562]'
          }`}
        >
          <FileJson className="w-4 h-4 text-[#E5A94C]" aria-hidden="true" />
          <span>Estructura de Canción (JSON)</span>
          {openDrawer === 'json' ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          data-testid="toggle-live-mixer-drawer-btn"
          aria-expanded={openDrawer === 'mixer'}
          onClick={() => setOpenDrawer((curr) => (curr === 'mixer' ? 'none' : 'mixer'))}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold border transition-colors ${
            openDrawer === 'mixer'
              ? 'bg-[#1B2232] border-[#E5A94C] text-white'
              : 'bg-[#0F1219] border-[#22293A] text-[#C8CFDF] hover:border-[#3A4562]'
          }`}
        >
          <Sliders className="w-4 h-4 text-[#E5A94C]" aria-hidden="true" />
          <span>Mezclador e Inspector en Vivo</span>
          {openDrawer === 'mixer' ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <span className="text-xs text-[#737C93] ml-auto hidden md:inline">
          Atajos: [Espacio] Play/Stop · [T] Tap Tempo · [B] BASE · [1–9] Secciones · [Esc] Parada rápida
        </span>
      </div>

      {/* Collapsible Drawer 1: Song JSON Editor */}
      {openDrawer === 'json' && (
        <div
          data-testid="live-json-drawer"
          className="bg-[#0F1219] border border-[#22293A] rounded-lg p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[#F4F6FB]">
                Editor JSON de Canción en Vivo
              </h3>
              <p className="text-xs text-[#8D96AC]">
                Soporta acordes con voice leading (m, sus2/sus4, 7/maj7, add9, bajos D/F#) y duración individual en tiempos (beats) para compases divididos
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="load-example-song-btn"
                onClick={handleLoadExample}
                className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#161C29] border border-[#2A3348] text-[#D6DCEB] hover:border-[#E5A94C]"
              >
                Cargar canción de ejemplo
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#161C29] border border-[#2A3348] text-[#D6DCEB] hover:border-[#3F4D6B]"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cargar .json</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleUploadJsonFile}
                className="hidden"
                aria-label="Subir archivo JSON de canción en vivo"
              />
            </div>
          </div>

          <div
            data-testid="live-json-format-help"
            className="grid grid-cols-1 md:grid-cols-3 gap-2 p-3 rounded-md bg-[#0B0E14] border border-[#1E2535] text-xs"
          >
            <div>
              <p className="text-[11px] font-medium text-[#8F98AE]">1. Estándar de sección</p>
              <code className="font-mono text-[#E6E9F0]">&quot;Em&quot;</code>
              <span className="text-[11px] text-[#788299] ml-1.5">(barsPerChord × compás)</span>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#8F98AE]">2. Objeto explícito (beats &gt; 0)</p>
              <code className="font-mono text-[#F6CE82]">
                {`{ "chord": "D", "beats": 2 }`}
              </code>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#8F98AE]">3. Atajo rápido de texto</p>
              <code className="font-mono text-[#89DDF2]">&quot;D:2&quot;</code>
              <span className="text-[11px] text-[#788299] ml-1.5">(4/4=4t, 3/4=3t, 6/8=6t)</span>
            </div>
          </div>

          <textarea
            aria-label="JSON de estructura de canción"
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            rows={12}
            spellCheck={false}
            className="w-full p-3.5 rounded-md bg-[#0A0C10] border border-[#232A3C] font-mono text-xs text-[#E6E9F0] leading-relaxed focus:outline-none focus:border-[#E5A94C]"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              {jsonError && <p role="alert" className="text-xs text-[#F5A8B5]">{jsonError}</p>}
              {jsonSuccess && <p role="status" className="text-xs text-[#9EE3C0]">{jsonSuccess}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="save-json-to-folder-btn"
                disabled={isSavingSong}
                onClick={() => void handleSaveJsonToFolder()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold bg-[#12303D] border border-[#42B8D8] text-[#B8EFFC] hover:bg-[#163D4E] disabled:opacity-60 transition-colors"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSavingSong ? 'Guardando...' : 'Guardar en /songs'}</span>
              </button>
              <button
                type="button"
                data-testid="apply-song-json-btn"
                onClick={handleApplyJson}
                className="px-4 py-2 rounded-md text-xs font-semibold bg-[#E5A94C] text-[#0A0C10] hover:bg-[#EEB964] transition-colors"
              >
                Aplicar JSON a la canción
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Drawer 2: Live Mixer & Deep Synthesis Inspector */}
      {openDrawer === 'mixer' && (
        <div data-testid="live-mixer-drawer" className="space-y-4">
          <MixerConsole
            channels={state.channels}
            customSounds={customSounds}
            roleEnabled={state.roleEnabled}
            selectedWorld={selectedWorld}
            onSelectWorld={onSelectWorld}
            onUpdateChannel={onUpdateChannel}
            onUpdateCustomSound={onUpdateCustomSound}
            onEditCustomSound={onEditCustomSound}
          />
          <InstrumentInspector
            channel={state.channels[selectedWorld]}
            defaultChannel={defaultChannels[selectedWorld]}
            onChange={(updater) => onUpdateChannel(selectedWorld, updater)}
            onResetChannel={onResetChannel}
          />
        </div>
      )}
    </section>
  );
};
