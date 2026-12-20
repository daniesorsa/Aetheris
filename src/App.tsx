import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AmbientAudioEngine,
  computeDisplayBeatMetrics,
  type LiveChordStatus,
  type LiveStageTelemetry,
} from './audio/AmbientAudioEngine';
import {
  EXAMPLE_LIVE_SONG,
  formatBeatCount,
  getBeatsPerBar,
  getSectionDefaultBeats,
  getSectionTotalBeats,
  getSongTotalBeats,
  normalizeKeyToRootNote,
  parseLiveSongJson,
  transposeLiveSong,
} from './audio/chordsParser';
import {
  createDefaultRoleEnabled,
  loadCustomSounds,
  saveCustomSounds,
} from './audio/customSounds';
import { triggerBrowserDownload } from './audio/exporter';
import { buildChordVoicing, getActiveChordSteps } from './audio/harmony';
import { applyLivePadPreset, LIVE_PAD_PRESETS } from './audio/livePadPresets';
import {
  cloneStudioState,
  createBaseChannels,
  createRandomLandscapeState,
  getFactoryPresets,
} from './audio/presets';
import {
  advanceSequenceRecorderOnChordBoundary,
  createInitialRecordingStatus,
  transitionRecordingIdle,
  transitionRecordingSaved,
  transitionRequestStopSequence,
  transitionStartInstantRecording,
  transitionStartSequenceRecording,
} from './audio/recordingStateMachine';
import { DEFAULT_CHORD_BLEND } from './audio/chordBlend';
import { DEFAULT_SIMPLE_PAD_CONFIG } from './audio/simplePads';
import {
  deleteSongFromLibrary,
  fetchSongLibrary,
  saveSongToLibrary,
} from './audio/songLibrary';
import {
  deleteUserPreset,
  loadLastStudioState,
  loadUserPresets,
  saveLastStudioState,
  saveUserPreset,
} from './audio/storage';
import { registerTapTempo } from './audio/tapTempo';
import type {
  AppMode,
  BaseQuality,
  ChordBlendParams,
  CustomSoundPatch,
  LivePadPresetId,
  LiveSong,
  MasterEqParams,
  PresetDefinition,
  RecordingStatus,
  RootNote,
  SimplePadConfig,
  SongLibraryItem,
  SonicRole,
  StudioState,
  WorldChannelState,
  WorldId,
} from './audio/types';
import { CustomSoundModal } from './components/CustomSoundModal';
import { EffectsMasterPanel } from './components/EffectsMasterPanel';
import { ExportModal } from './components/ExportModal';
import { HarmonyPanel } from './components/HarmonyPanel';
import { HorizonVisualizer } from './components/HorizonVisualizer';
import { InstrumentInspector } from './components/InstrumentInspector';
import { LiveWorshipStage } from './components/LiveWorshipStage';
import { MixerConsole } from './components/MixerConsole';
import { PresetsPanel } from './components/PresetsPanel';
import { RoleSelectorBar } from './components/RoleSelectorBar';
import { SimplePadsStage } from './components/SimplePadsStage';
import { StudioHeader, type StudioView } from './components/StudioHeader';

const LIVE_SONG_STORAGE_KEY = 'aetheris_live_song_v1';

function loadSavedLiveSong(): LiveSong {
  try {
    const raw = window.localStorage.getItem(LIVE_SONG_STORAGE_KEY);
    if (!raw) return EXAMPLE_LIVE_SONG;
    const { song } = parseLiveSongJson(raw);
    return song ?? EXAMPLE_LIVE_SONG;
  } catch {
    return EXAMPLE_LIVE_SONG;
  }
}

function buildStaticTelemetry(
  song: LiveSong,
  baseActive: boolean,
  baseQuality: BaseQuality,
): LiveStageTelemetry {
  const sec = song.sections[0] ?? EXAMPLE_LIVE_SONG.sections[0];
  const beatsPerBar = getBeatsPerBar(song.timeSignature);
  const sectionDefaultBeats = getSectionDefaultBeats(sec, song.timeSignature);
  const currentEntry = sec.chords[0] ?? { chord: song.key, beats: sectionDefaultBeats };
  const nextSec = sec.chords.length > 1 ? sec : song.sections[1] ?? sec;
  const nextEntry = sec.chords[1] ?? song.sections[1]?.chords[0] ?? currentEntry;
  const nextSectionDefaultBeats = getSectionDefaultBeats(nextSec, song.timeSignature);
  const displayMetrics = computeDisplayBeatMetrics(
    baseActive ? beatsPerBar : currentEntry.beats,
    beatsPerBar,
    0,
  );
  const qualLabel =
    baseQuality === 'natural' ? song.key : `${song.key}${baseQuality}`;

  return {
    sectionIndex: 0,
    queuedSectionIndex: null,
    chordIndex: 0,
    totalChordsInSection: sec.chords.length,
    currentChordSymbol: baseActive ? `BASE (${qualLabel})` : currentEntry.chord,
    nextChordSymbol: baseActive ? qualLabel : nextEntry.chord,
    beatInBar: 1,
    beatsPerBar,
    barInChord: 1,
    barsPerChord: Math.max(1, Math.ceil(currentEntry.beats / beatsPerBar)),
    chordBeats: currentEntry.beats,
    sectionDefaultBeats,
    beatInChord: 1,
    displayBeatCount: displayMetrics.displayBeatCount,
    displayBeatIndex: 1,
    chordProgress: 0,
    nextChordBeats: nextEntry.beats,
    nextSectionDefaultBeats,
    beatProgress: 0,
    baseActive,
    baseQuality,
    baseLabel: qualLabel,
  };
}

function getLiveSequenceMetrics(
  song: LiveSong,
  sectionIndex: number,
  chordIndex: number,
  loopSection: boolean,
): {
  currentIdx: number;
  totalChords: number;
  completedBeats: number;
  totalBeats: number;
} {
  const safeSecIdx = Math.max(0, Math.min(sectionIndex, song.sections.length - 1));
  const sec = song.sections[safeSecIdx] ?? EXAMPLE_LIVE_SONG.sections[0];
  const safeChordIdx = Math.max(0, Math.min(chordIndex, Math.max(0, sec.chords.length - 1)));

  if (loopSection || song.sections.length <= 1) {
    const totalBeats = getSectionTotalBeats(sec);
    const completedBeats = sec.chords
      .slice(0, safeChordIdx)
      .reduce((sum, c) => sum + c.beats, 0);
    return {
      currentIdx: safeChordIdx,
      totalChords: Math.max(1, sec.chords.length),
      completedBeats,
      totalBeats,
    };
  }

  let currentIdx = safeChordIdx;
  let completedBeats = sec.chords
    .slice(0, safeChordIdx)
    .reduce((sum, c) => sum + c.beats, 0);
  for (let i = 0; i < safeSecIdx; i++) {
    currentIdx += song.sections[i].chords.length;
    completedBeats += getSectionTotalBeats(song.sections[i]);
  }
  const totalChords = Math.max(
    1,
    song.sections.reduce((sum, s) => sum + s.chords.length, 0),
  );
  const totalBeats = getSongTotalBeats(song);
  return {
    currentIdx,
    totalChords,
    completedBeats,
    totalBeats,
  };
}

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>('studio');
  const [studioState, setStudioState] = useState<StudioState>(() => loadLastStudioState());
  const [customSounds, setCustomSounds] = useState<CustomSoundPatch[]>(() => loadCustomSounds());
  const [selectedWorld, setSelectedWorld] = useState<WorldId>('puerto_nubes');
  const [activeView, setActiveView] = useState<StudioView>('estudio');

  // Modals
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isCustomModalOpen, setIsCustomModalOpen] = useState(false);
  const [editingCustomPatch, setEditingCustomPatch] = useState<CustomSoundPatch | null>(null);

  // Playback & Smooth Stop state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  // Tap Tempo state
  const tapHistoryRef = useRef<number[]>([]);
  const [tapFlash, setTapFlash] = useState(false);

  // Dual Recording FSM state
  const [recordingStatus, setRecordingStatus] = useState<RecordingStatus>(() =>
    createInitialRecordingStatus(1.5),
  );
  const recordingStatusRef = useRef<RecordingStatus>(recordingStatus);
  recordingStatusRef.current = recordingStatus;
  const seqTailTimeoutRef = useRef<number | null>(null);

  // Live Worship Performance state
  const [liveSong, setLiveSong] = useState<LiveSong>(() => loadSavedLiveSong());
  const [songLibrary, setSongLibrary] = useState<SongLibraryItem[]>([]);
  const [activeSongId, setActiveSongId] = useState<string | null>(null);
  const [isLoadingSongs, setIsLoadingSongs] = useState(false);
  const [isSavingSong, setIsSavingSong] = useState(false);
  const [songsBackendAvailable, setSongsBackendAvailable] = useState(true);
  const [activePadPreset, setActivePadPreset] = useState<LivePadPresetId | null>('sustractivo');
  const [loopSection, setLoopSection] = useState(false);
  const [baseActive, setBaseActive] = useState(false);
  const [baseQuality, setBaseQuality] = useState<BaseQuality>('natural');
  const [baseAutoCycle, setBaseAutoCycle] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState<LiveStageTelemetry>(() =>
    buildStaticTelemetry(loadSavedLiveSong(), false, 'natural'),
  );

  // Minimalist "Pads Simples" stage state
  const [simplePadConfig, setSimplePadConfig] = useState<SimplePadConfig>(() => ({
    ...DEFAULT_SIMPLE_PAD_CONFIG,
  }));

  // Presets
  const [activePresetId, setActivePresetId] = useState<string | null>('la_mesa');
  const [userPresets, setUserPresets] = useState<PresetDefinition[]>(() => loadUserPresets());
  const factoryPresets = useMemo(() => getFactoryPresets(), []);
  const defaultChannels = useMemo(() => createBaseChannels(), []);

  const initialVoicing = useMemo(() => {
    const steps = getActiveChordSteps(studioState.harmony);
    return buildChordVoicing(studioState.harmony.rootNote, studioState.harmony.scale, steps[0], 3);
  }, []);

  const [liveChord, setLiveChord] = useState<LiveChordStatus>({
    chordIndex: 0,
    totalChords: getActiveChordSteps(studioState.harmony).length,
    barIndex: 0,
    symbol: initialVoicing.symbol,
    roman: initialVoicing.roman,
    elapsedSec: 0,
  });

  const engineRef = useRef<AmbientAudioEngine | null>(null);
  const studioStateRef = useRef<StudioState>(studioState);
  studioStateRef.current = studioState;
  const customSoundsRef = useRef<CustomSoundPatch[]>(customSounds);
  customSoundsRef.current = customSounds;
  const appModeRef = useRef<AppMode>(appMode);
  appModeRef.current = appMode;
  const liveTelemetryRef = useRef<LiveStageTelemetry>(liveTelemetry);
  liveTelemetryRef.current = liveTelemetry;
  const liveChordRef = useRef<LiveChordStatus>(liveChord);
  liveChordRef.current = liveChord;
  const liveSongRef = useRef<LiveSong>(liveSong);
  liveSongRef.current = liveSong;
  const loopSectionRef = useRef<boolean>(loopSection);
  loopSectionRef.current = loopSection;

  const showNotice = useCallback((msg: string) => {
    setLiveNotice(msg);
    window.setTimeout(() => {
      setLiveNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const finalizeAndDownloadRecording = useCallback(
    async (prefix: string) => {
      const engine = engineRef.current;
      if (!engine || !engine.getIsRecording()) {
        setRecordingStatus((prev) => transitionRecordingIdle(prev));
        return;
      }
      try {
        const { blob, extension } = await engine.stopLiveRecording(true);
        const fileName = `${prefix}_${Date.now()}.${extension}`;
        triggerBrowserDownload(blob, fileName);
        setRecordingStatus((prev) => transitionRecordingSaved(prev));
        showNotice(`Grabación guardada como ${fileName}.`);
        window.setTimeout(() => {
          setRecordingStatus((curr) =>
            curr.phase === 'SAVED' ? transitionRecordingIdle(curr) : curr,
          );
        }, 2500);
      } catch (err) {
        setRecordingStatus((prev) => transitionRecordingIdle(prev));
        showNotice(
          err instanceof Error ? err.message : 'No se pudo finalizar la grabación.',
        );
      }
    },
    [showNotice],
  );

  // Initialize decoupled AmbientAudioEngine once
  useEffect(() => {
    const engine = new AmbientAudioEngine(
      studioStateRef.current,
      {
        onChordChange: (status) => {
          setLiveChord((prev) =>
            prev.chordIndex === status.chordIndex &&
            prev.symbol === status.symbol &&
            prev.totalChords === status.totalChords
              ? prev
              : status,
          );
        },
        onPlayStateChange: (playing) => {
          setIsPlaying(playing);
        },
        onStoppingChange: (stopping) => {
          setIsStopping(stopping);
        },
        onLiveTelemetry: (telemetry) => {
          setLiveTelemetry(telemetry);
        },
        onChordBoundary: (prevIdx, nextIdx, totalChords, sectionChanged, meta) => {
          const currStatus = recordingStatusRef.current;
          if (
            currStatus.phase !== 'RECORDING_SEQ' &&
            currStatus.phase !== 'FINISHING_SEQUENCE'
          ) {
            return;
          }

          const deltaBeats = meta?.prevChordBeats ?? 0;
          let effPrevIdx = prevIdx;
          let effNextIdx = nextIdx;
          let effTotal = totalChords;
          let effBoundaryFinished = sectionChanged;
          let effTotalBeats = currStatus.totalBeats;

          if (appModeRef.current === 'live') {
            const song = liveSongRef.current;
            const prevSecIdx = meta?.prevSectionIndex ?? liveTelemetryRef.current.sectionIndex;
            const nextSecIdx = meta?.nextSectionIndex ?? liveTelemetryRef.current.sectionIndex;
            const isLoop = loopSectionRef.current || song.sections.length <= 1;

            if (isLoop) {
              const sec = song.sections[prevSecIdx] ?? song.sections[0];
              effTotal = Math.max(1, sec.chords.length);
              effTotalBeats = getSectionTotalBeats(sec);
              effBoundaryFinished = sectionChanged || prevIdx >= effTotal - 1 || nextIdx === 0;
            } else {
              const prevMetrics = getLiveSequenceMetrics(song, prevSecIdx, prevIdx, false);
              const nextMetrics = getLiveSequenceMetrics(song, nextSecIdx, nextIdx, false);
              effPrevIdx = prevMetrics.currentIdx;
              effNextIdx = nextMetrics.currentIdx;
              effTotal = nextMetrics.totalChords;
              effTotalBeats = nextMetrics.totalBeats;
              const wrappedFullSong =
                prevSecIdx === song.sections.length - 1 &&
                nextSecIdx === 0 &&
                nextIdx === 0;
              effBoundaryFinished = wrappedFullSong || effPrevIdx >= effTotal - 1;
            }
          }

          const { nextStatus, shouldFinalizeNow } =
            advanceSequenceRecorderOnChordBoundary(
              currStatus,
              effPrevIdx,
              effNextIdx,
              effTotal,
              effBoundaryFinished,
              deltaBeats,
              effTotalBeats,
            );
          recordingStatusRef.current = nextStatus;
          setRecordingStatus(nextStatus);

          if (shouldFinalizeNow && seqTailTimeoutRef.current === null) {
            const tailMs = Math.round((nextStatus.reverbTailSec || 1.5) * 1000);
            seqTailTimeoutRef.current = window.setTimeout(() => {
              seqTailTimeoutRef.current = null;
              void finalizeAndDownloadRecording('Aetheris_Secuencia');
            }, tailMs);
          }
        },
      },
      customSoundsRef.current,
    );
    engineRef.current = engine;

    return () => {
      if (seqTailTimeoutRef.current !== null) {
        window.clearTimeout(seqTailTimeoutRef.current);
        seqTailTimeoutRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [finalizeAndDownloadRecording]);

  // Push Studio + Custom Sound changes smoothly to engine & persist
  useEffect(() => {
    engineRef.current?.updateState(studioState, customSounds);
    saveLastStudioState(studioState);
    saveCustomSounds(customSounds);
  }, [studioState, customSounds]);

  // Push Live Worship config smoothly to engine & sync static telemetry when stopped
  useEffect(() => {
    engineRef.current?.updateLiveConfig({
      mode: appMode,
      song: liveSong,
      loopSection,
      baseActive,
      baseQuality,
      baseAutoCycle,
    });
    if (engineRef.current) {
      setLiveTelemetry(engineRef.current.getLiveTelemetrySnapshot());
    }
    try {
      window.localStorage.setItem(LIVE_SONG_STORAGE_KEY, JSON.stringify(liveSong));
    } catch {
      // Ignore quota errors
    }
  }, [appMode, liveSong, loopSection, baseActive, baseQuality, baseAutoCycle]);

  // Push Simple Pads config smoothly to engine
  useEffect(() => {
    engineRef.current?.updateSimplePadConfig(simplePadConfig);
  }, [simplePadConfig]);

  // Elapsed timer for active recording phases
  useEffect(() => {
    const active =
      recordingStatus.phase === 'RECORDING_NOW' ||
      recordingStatus.phase === 'RECORDING_SEQ' ||
      recordingStatus.phase === 'FINISHING_SEQUENCE';
    if (!active) return;
    const timer = window.setInterval(() => {
      setRecordingStatus((prev) => ({ ...prev, elapsedSec: prev.elapsedSec + 1 }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recordingStatus.phase]);

  // Smooth Stop / Play toggle
  const handlePlayOrSmoothStop = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getIsPlaying()) {
      if (engine.getIsStopping()) return;
      if (engine.getIsRecording()) {
        if (seqTailTimeoutRef.current !== null) {
          window.clearTimeout(seqTailTimeoutRef.current);
          seqTailTimeoutRef.current = null;
        }
        await finalizeAndDownloadRecording('Aetheris_EnVivo');
      }
      engine.stopLive();
    } else {
      await engine.startLive(studioStateRef.current, customSoundsRef.current);
    }
  }, [finalizeAndDownloadRecording]);

  // Emergency fast stop (0.4s) — double-click Stop or Esc
  const handleEmergencyStop = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getIsRecording()) {
      if (seqTailTimeoutRef.current !== null) {
        window.clearTimeout(seqTailTimeoutRef.current);
        seqTailTimeoutRef.current = null;
      }
      await finalizeAndDownloadRecording('Aetheris_EnVivo');
    }
    engine.stopLive(0.4);
    showNotice('Parada rápida activada (0.4 s).');
  }, [finalizeAndDownloadRecording, showNotice]);

  // Simple Pads config updater (auto-starts pad smoothly when user taps a key while stopped)
  const handleSimplePadConfigChange = useCallback(
    (patch: Partial<SimplePadConfig>, autoStart = false) => {
      setSimplePadConfig((prev) => {
        const next = { ...prev, ...patch };
        engineRef.current?.updateSimplePadConfig(next);
        return next;
      });
      if (autoStart && engineRef.current && !engineRef.current.getIsPlaying()) {
        void engineRef.current.startLive(studioStateRef.current, customSoundsRef.current);
      }
    },
    [],
  );

  // Instant Recording ("Grabar Ahora")
  const handleToggleInstantRecord = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const phase = recordingStatusRef.current.phase;

    if (phase === 'RECORDING_NOW') {
      await finalizeAndDownloadRecording('Aetheris_Grabacion');
      return;
    }

    if (phase === 'RECORDING_SEQ' || phase === 'FINISHING_SEQUENCE') {
      return;
    }

    try {
      if (!engine.getIsPlaying()) {
        await engine.startLive(studioStateRef.current, customSoundsRef.current);
      }
      await engine.startLiveRecording();
      const next = transitionStartInstantRecording(recordingStatusRef.current);
      recordingStatusRef.current = next;
      setRecordingStatus(next);
      showNotice('Grabación instantánea iniciada. Mueve filtros y capas libremente.');
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo iniciar la grabación en vivo.',
      );
    }
  }, [finalizeAndDownloadRecording, showNotice]);

  // Quantized Sequence Recording ("Grabar Secuencia" FSM)
  const handleToggleSequenceRecord = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const curr = recordingStatusRef.current;

    const getChordMeta = () => {
      if (appModeRef.current === 'live') {
        const tel = liveTelemetryRef.current;
        const m = getLiveSequenceMetrics(
          liveSongRef.current,
          tel.sectionIndex,
          tel.chordIndex,
          loopSectionRef.current,
        );
        return {
          idx: m.currentIdx,
          total: m.totalChords,
          totalBeats: m.totalBeats,
          completedBeats: m.completedBeats,
        };
      }
      const steps = getActiveChordSteps(studioStateRef.current.harmony);
      const barsPerChord = studioStateRef.current.harmony.barsPerChord;
      const idx = liveChordRef.current.chordIndex % Math.max(1, steps.length);
      return {
        idx,
        total: Math.max(1, steps.length),
        totalBeats: steps.length * barsPerChord * 4,
        completedBeats: idx * barsPerChord * 4,
      };
    };

    if (curr.phase === 'RECORDING_NOW' || curr.phase === 'FINISHING_SEQUENCE') {
      return;
    }

    if (curr.phase === 'RECORDING_SEQ') {
      const { idx, total, totalBeats, completedBeats } = getChordMeta();
      const next = transitionRequestStopSequence(curr, idx, total, totalBeats, completedBeats);
      recordingStatusRef.current = next;
      setRecordingStatus(next);
      showNotice(
        `Terminando secuencia (${next.currentChordStep}/${next.totalChordSteps} · ${formatBeatCount(totalBeats)} tiempos)... se guardará al completar el último tiempo del último acorde y su cola de reverb.`,
      );
      return;
    }

    try {
      if (!engine.getIsPlaying()) {
        await engine.startLive(studioStateRef.current, customSoundsRef.current);
      }
      await engine.startLiveRecording();
      const { idx, total, totalBeats, completedBeats } = getChordMeta();
      const next = transitionStartSequenceRecording(curr, idx, total, totalBeats, completedBeats);
      recordingStatusRef.current = next;
      setRecordingStatus(next);
      showNotice(
        `Grabando secuencia (${next.currentChordStep}/${next.totalChordSteps} · ${formatBeatCount(totalBeats)} tiempos totales). Pulsa de nuevo para cerrar al finalizar el último acorde.`,
      );
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo iniciar la grabación de secuencia.',
      );
    }
  }, [showNotice]);

  // Global Tap Tempo [T]
  const handleTapTempo = useCallback(() => {
    const now = performance.now();
    const res = registerTapTempo(tapHistoryRef.current, now, 40, 140);
    tapHistoryRef.current = res.timestamps;

    setTapFlash(true);
    window.setTimeout(() => setTapFlash(false), 160);

    if (res.bpm !== null) {
      const newBpm = res.bpm;
      setStudioState((prev) => ({
        ...prev,
        harmony: {
          ...prev.harmony,
          bpm: newBpm,
        },
      }));
      setLiveSong((prev) => ({ ...prev, bpm: newBpm }));
    }
  }, []);

  // Quick Sonic Role Toggle (micro-fade preserving faders)
  const handleToggleRole = useCallback((role: SonicRole) => {
    setActivePresetId(null);
    setStudioState((prev) => {
      const baseRoles = prev.roleEnabled ?? createDefaultRoleEnabled();
      return {
        ...prev,
        roleEnabled: {
          ...baseRoles,
          [role]: baseRoles[role] === false ? true : false,
        },
      };
    });
  }, []);

  // Channel & Custom Sound updaters
  const handleUpdateChannel = useCallback(
    (id: WorldId, updater: (ch: WorldChannelState) => WorldChannelState) => {
      setActivePresetId(null);
      setStudioState((prev) => ({
        ...prev,
        channels: {
          ...prev.channels,
          [id]: updater(prev.channels[id]),
        },
      }));
    },
    [],
  );

  const handleUpdateCustomSound = useCallback(
    (id: string, updater: (p: CustomSoundPatch) => CustomSoundPatch) => {
      setCustomSounds((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
    },
    [],
  );

  const handleSaveCustomSound = useCallback(
    (patch: CustomSoundPatch) => {
      setCustomSounds((prev) => {
        const exists = prev.some((item) => item.id === patch.id);
        return exists
          ? prev.map((item) => (item.id === patch.id ? patch : item))
          : [...prev, patch];
      });
      showNotice(`Sonido personalizado "${patch.name}" guardado en el mezclador.`);
    },
    [showNotice],
  );

  const handleDeleteCustomSound = useCallback(
    (id: string) => {
      setCustomSounds((prev) => prev.filter((item) => item.id !== id));
      showNotice('Sonido personalizado eliminado del mezclador.');
    },
    [showNotice],
  );

  const handlePreviewCustomSound = useCallback(
    (patch: CustomSoundPatch, midiNotes: number[], durationSec = 1.4) => {
      void engineRef.current?.previewCustomSound(patch, midiNotes, durationSec);
    },
    [],
  );

  // Live Worship controls
  const handleQueueSection = useCallback((sectionIdx: number) => {
    setBaseActive(false);
    engineRef.current?.queueLiveSection(sectionIdx);
    if (engineRef.current) {
      setLiveTelemetry(engineRef.current.getLiveTelemetrySnapshot());
    }
  }, []);

  const handleLoadLiveSong = useCallback(
    (song: LiveSong, songId?: string | null) => {
      setLiveSong(song);
      if (songId !== undefined) {
        setActiveSongId(songId);
      }
      setBaseActive(false);
      // Sync global studio BPM & rootNote smoothly with loaded song
      setStudioState((prev) => ({
        ...prev,
        harmony: {
          ...prev.harmony,
          bpm: song.bpm,
          rootNote: normalizeKeyToRootNote(song.key),
        },
      }));
      showNotice(`Canción en vivo cargada: "${song.title}" (${song.key} · ${song.bpm} BPM).`);
    },
    [showNotice],
  );

  // Songs JSON Folder Library (/songs/*.json)
  const refreshSongLibrary = useCallback(async () => {
    setIsLoadingSongs(true);
    try {
      const { songs, backendAvailable } = await fetchSongLibrary();
      setSongLibrary(songs);
      setSongsBackendAvailable(backendAvailable);
    } finally {
      setIsLoadingSongs(false);
    }
  }, []);

  useEffect(() => {
    void refreshSongLibrary();
  }, [refreshSongLibrary]);

  const handleSelectLibrarySong = useCallback(
    (item: SongLibraryItem) => {
      handleLoadLiveSong(item.song, item.id);
    },
    [handleLoadLiveSong],
  );

  const handleSaveSongToFolder = useCallback(
    async (song: LiveSong, preferredId?: string) => {
      setIsSavingSong(true);
      try {
        const { item, persistedToDisk } = await saveSongToLibrary(song, preferredId);
        setSongLibrary((prev) => {
          const next = [item, ...prev.filter((x) => x.id !== item.id)];
          return next.sort((a, b) => a.song.title.localeCompare(b.song.title, 'es'));
        });
        setActiveSongId(item.id);
        setSongsBackendAvailable(persistedToDisk);
        showNotice(
          persistedToDisk
            ? `Guardado en carpeta: songs/${item.fileName}.`
            : `Guardado en biblioteca local: ${item.fileName}.`,
        );
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : 'No se pudo guardar la canción en /songs.',
        );
      } finally {
        setIsSavingSong(false);
      }
    },
    [showNotice],
  );

  const handleDeleteLibrarySong = useCallback(
    async (item: SongLibraryItem) => {
      const { deleted, persistedToDisk } = await deleteSongFromLibrary(item.id);
      if (deleted || !persistedToDisk) {
        setSongLibrary((prev) => prev.filter((x) => x.id !== item.id));
        setActiveSongId((curr) => (curr === item.id ? null : curr));
        showNotice(`Canción eliminada: songs/${item.fileName}.`);
      }
    },
    [showNotice],
  );

  const handleChangeLiveKey = useCallback(
    (nextKey: RootNote) => {
      setLiveSong((prev) => transposeLiveSong(prev, nextKey));
      setStudioState((prev) => ({
        ...prev,
        harmony: {
          ...prev.harmony,
          rootNote: nextKey,
        },
      }));
      showNotice(`Tonalidad cambiada a ${nextKey} (acordes y BASE transpuestos).`);
    },
    [showNotice],
  );

  const handleChangeLiveBpm = useCallback((nextBpm: number) => {
    const safe = Math.max(40, Math.min(140, Math.round(nextBpm)));
    setStudioState((prev) => ({
      ...prev,
      harmony: {
        ...prev.harmony,
        bpm: safe,
      },
    }));
    setLiveSong((prev) => ({ ...prev, bpm: safe }));
  }, []);

  const handleSelectPadPreset = useCallback(
    (presetId: LivePadPresetId) => {
      setActivePadPreset(presetId);
      setActivePresetId(null);
      setStudioState((prev) => applyLivePadPreset(prev, presetId));
      const meta = LIVE_PAD_PRESETS.find((p) => p.id === presetId);
      if (meta) {
        showNotice(`Sonido En Vivo: ${meta.name} (${meta.tag}).`);
      }
    },
    [showNotice],
  );

  // Studio Harmony / Preset helpers
  const handleNewSeed = useCallback(() => {
    const nextSeed = Math.floor(Math.random() * 900000) + 100000;
    setStudioState((prev) => ({
      ...prev,
      harmony: {
        ...prev.harmony,
        seed: nextSeed,
      },
    }));
    showNotice(`Secuencia variada con nueva semilla #${nextSeed}.`);
  }, [showNotice]);

  const handleRandomLandscape = useCallback(() => {
    const randomState = createRandomLandscapeState(Date.now());
    setStudioState(randomState);
    setActivePresetId(null);
    showNotice(
      `Paisaje aleatorio generado en ${randomState.harmony.rootNote} · ${randomState.harmony.bpm} BPM.`,
    );
  }, [showNotice]);

  const handleApplyPreset = useCallback(
    (preset: PresetDefinition) => {
      setStudioState(cloneStudioState(preset.state));
      setActivePresetId(preset.id);
      if (preset.category === 'mundo') {
        const worldId = preset.id.replace('world_', '') as WorldId;
        if (worldId in preset.state.channels) {
          setSelectedWorld(worldId);
        }
      }
      showNotice(`Preset cargado: ${preset.name}.`);
    },
    [showNotice],
  );

  const handleSaveUserPreset = useCallback(
    (name: string, description: string) => {
      const updated = saveUserPreset(name, description, studioState);
      setUserPresets(updated);
      if (updated[0]) {
        setActivePresetId(updated[0].id);
      }
    },
    [studioState],
  );

  const handleDeleteUserPreset = useCallback((id: string) => {
    const updated = deleteUserPreset(id);
    setUserPresets(updated);
    setActivePresetId((curr) => (curr === id ? null : curr));
  }, []);

  const handleImportState = useCallback(
    (state: StudioState, name?: string) => {
      setStudioState(cloneStudioState(state));
      setActivePresetId(null);
      if (name) {
        showNotice(`Configuración "${name}" aplicada.`);
      }
    },
    [showNotice],
  );

  const handleResetSelectedChannel = useCallback(() => {
    handleUpdateChannel(selectedWorld, () => ({
      ...defaultChannels[selectedWorld],
      adsr: { ...defaultChannels[selectedWorld].adsr },
      filter: { ...defaultChannels[selectedWorld].filter },
      pitch: { ...defaultChannels[selectedWorld].pitch },
      sends: { ...defaultChannels[selectedWorld].sends },
      lfo: { ...defaultChannels[selectedWorld].lfo },
    }));
  }, [defaultChannels, handleUpdateChannel, selectedWorld]);

  // Global Keyboard Shortcuts: [Space], [T], [B], [1-9], [Esc]
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (isCustomModalOpen) {
          setIsCustomModalOpen(false);
          setEditingCustomPatch(null);
          return;
        }
        if (isExportOpen) {
          setIsExportOpen(false);
          return;
        }
        if (engineRef.current?.getIsPlaying() || engineRef.current?.getIsStopping()) {
          e.preventDefault();
          void handleEmergencyStop();
        }
        return;
      }

      if (isTextInput || isCustomModalOpen || isExportOpen || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        void handlePlayOrSmoothStop();
        return;
      }

      if (appModeRef.current !== 'simple_pads' && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        handleTapTempo();
        return;
      }

      if (appModeRef.current !== 'simple_pads' && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        if (appModeRef.current !== 'live') {
          setAppMode('live');
          setBaseActive(true);
        } else {
          setBaseActive((prev) => !prev);
        }
        return;
      }

      if (appModeRef.current === 'live' && /^[1-9]$/.test(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < liveSong.sections.length) {
          e.preventDefault();
          handleQueueSection(idx);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isCustomModalOpen,
    isExportOpen,
    liveSong.sections.length,
    handleEmergencyStop,
    handlePlayOrSmoothStop,
    handleTapTempo,
    handleQueueSection,
  ]);

  const getAnalyser = useCallback(() => engineRef.current?.getAnalyser() ?? null, []);

  return (
    <div className="min-h-screen bg-[#0A0C10] text-[#E6E9F0] flex flex-col">
      <StudioHeader
        appMode={appMode}
        activeView={activeView}
        bpm={studioState.harmony.bpm}
        tapFlash={tapFlash}
        onChangeMode={setAppMode}
        onSelectView={setActiveView}
        onTapTempo={handleTapTempo}
        onOpenCustomSound={() => {
          setEditingCustomPatch(null);
          setIsCustomModalOpen(true);
        }}
        onOpenExport={() => setIsExportOpen(true)}
      />

      {appMode === 'studio' && (
        <HorizonVisualizer
          state={studioState}
          isPlaying={isPlaying}
          isStopping={isStopping}
          recordingStatus={recordingStatus}
          liveChord={liveChord}
          getAnalyser={getAnalyser}
          onTogglePlay={() => void handlePlayOrSmoothStop()}
          onEmergencyStop={() => void handleEmergencyStop()}
          onToggleInstantRecord={() => void handleToggleInstantRecord()}
          onToggleSequenceRecord={() => void handleToggleSequenceRecord()}
          onNewSeed={handleNewSeed}
          onRandomLandscape={handleRandomLandscape}
          onOpenHarmony={() => setActiveView('armonia')}
        />
      )}

      {liveNotice && (
        <div
          role="status"
          className="bg-[#141A27] border-b border-[#263047] px-4 py-2 text-center text-xs text-[#E8C587]"
        >
          {liveNotice}
        </div>
      )}

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-6 py-5 space-y-5">
        {appMode === 'simple_pads' ? (
          <SimplePadsStage
            state={studioState}
            customSounds={customSounds}
            config={simplePadConfig}
            isPlaying={isPlaying}
            isStopping={isStopping}
            onConfigChange={handleSimplePadConfigChange}
            onTogglePlay={() => void handlePlayOrSmoothStop()}
            onEmergencyStop={() => void handleEmergencyStop()}
            onMasterChange={(patch) =>
              setStudioState((prev) => ({
                ...prev,
                master: { ...prev.master, ...patch },
              }))
            }
          />
        ) : appMode === 'live' ? (
          <LiveWorshipStage
            state={studioState}
            defaultChannels={defaultChannels}
            customSounds={customSounds}
            selectedWorld={selectedWorld}
            activePadPreset={activePadPreset}
            song={liveSong}
            telemetry={liveTelemetry}
            isPlaying={isPlaying}
            isStopping={isStopping}
            loopSection={loopSection}
            baseActive={baseActive}
            baseQuality={baseQuality}
            baseAutoCycle={baseAutoCycle}
            recordingStatus={recordingStatus}
            onSelectWorld={setSelectedWorld}
            onSelectPadPreset={handleSelectPadPreset}
            onUpdateChannel={(id, updater) => {
              setActivePadPreset(null);
              handleUpdateChannel(id, updater);
            }}
            onUpdateCustomSound={handleUpdateCustomSound}
            onEditCustomSound={(patch) => {
              setEditingCustomPatch(patch);
              setIsCustomModalOpen(true);
            }}
            onToggleRole={handleToggleRole}
            onPlayOrSmoothStop={() => void handlePlayOrSmoothStop()}
            onEmergencyStop={() => void handleEmergencyStop()}
            onToggleInstantRecord={() => void handleToggleInstantRecord()}
            onToggleSequenceRecord={() => void handleToggleSequenceRecord()}
            onQueueSection={handleQueueSection}
            onToggleLoopSection={() => setLoopSection((prev) => !prev)}
            onToggleBase={() => setBaseActive((prev) => !prev)}
            onChangeBaseQuality={setBaseQuality}
            onToggleBaseAutoCycle={() => setBaseAutoCycle((prev) => !prev)}
            onChangeLiveKey={handleChangeLiveKey}
            onChangeLiveBpm={handleChangeLiveBpm}
            onLoadSong={handleLoadLiveSong}
            onChangeMasterVolume={(vol) =>
              setStudioState((prev) => ({ ...prev, master: { ...prev.master, volume: vol } }))
            }
            onChangeMasterLowPassHz={(hz) =>
              setStudioState((prev) => ({
                ...prev,
                master: { ...prev.master, lowPassHz: hz },
              }))
            }
            onChangeMasterHighPassHz={(hz) =>
              setStudioState((prev) => ({
                ...prev,
                master: { ...prev.master, highPassHz: hz },
              }))
            }
            onChangeMasterEq={(updater: (prev: MasterEqParams) => MasterEqParams) =>
              setStudioState((prev) => ({
                ...prev,
                master: {
                  ...prev.master,
                  eq: updater(prev.master.eq ?? { lowDb: 0, midDb: 0, highDb: 0 }),
                },
              }))
            }
            onChangeChordBlend={(updater: (prev: ChordBlendParams) => ChordBlendParams) =>
              setStudioState((prev) => ({
                ...prev,
                master: {
                  ...prev.master,
                  chordBlend: updater(prev.master.chordBlend ?? DEFAULT_CHORD_BLEND),
                },
              }))
            }
            onChangeSmoothStopSec={(sec) =>
              setStudioState((prev) => ({
                ...prev,
                master: { ...prev.master, smoothStopSec: sec },
              }))
            }
            onResetChannel={handleResetSelectedChannel}
            songLibrary={songLibrary}
            activeSongId={activeSongId}
            isLoadingSongs={isLoadingSongs}
            isSavingSong={isSavingSong}
            songsBackendAvailable={songsBackendAvailable}
            onSelectLibrarySong={handleSelectLibrarySong}
            onSaveSongToFolder={handleSaveSongToFolder}
            onDeleteLibrarySong={handleDeleteLibrarySong}
            onRefreshSongs={() => void refreshSongLibrary()}
          />
        ) : (
          <>
            {activeView === 'estudio' && (
              <>
                <RoleSelectorBar
                  state={studioState}
                  customSounds={customSounds}
                  onToggleRole={handleToggleRole}
                />
                <MixerConsole
                  channels={studioState.channels}
                  customSounds={customSounds}
                  roleEnabled={studioState.roleEnabled}
                  selectedWorld={selectedWorld}
                  onSelectWorld={setSelectedWorld}
                  onUpdateChannel={handleUpdateChannel}
                  onUpdateCustomSound={handleUpdateCustomSound}
                  onEditCustomSound={(patch) => {
                    setEditingCustomPatch(patch);
                    setIsCustomModalOpen(true);
                  }}
                />
                <InstrumentInspector
                  channel={studioState.channels[selectedWorld]}
                  defaultChannel={defaultChannels[selectedWorld]}
                  onChange={(updater) => handleUpdateChannel(selectedWorld, updater)}
                  onResetChannel={handleResetSelectedChannel}
                />
              </>
            )}

            {activeView === 'armonia' && (
              <HarmonyPanel
                harmony={studioState.harmony}
                activeChordIndex={liveChord.chordIndex}
                isPlaying={isPlaying}
                onChange={(updater) => {
                  setActivePresetId(null);
                  setStudioState((prev) => ({ ...prev, harmony: updater(prev.harmony) }));
                }}
                onNewSeed={handleNewSeed}
              />
            )}

            {activeView === 'efectos' && (
              <EffectsMasterPanel
                reverb={studioState.reverb}
                delay={studioState.delay}
                master={studioState.master}
                bpm={studioState.harmony.bpm}
                onChangeReverb={(updater) => {
                  setActivePresetId(null);
                  setStudioState((prev) => ({ ...prev, reverb: updater(prev.reverb) }));
                }}
                onChangeDelay={(updater) => {
                  setActivePresetId(null);
                  setStudioState((prev) => ({ ...prev, delay: updater(prev.delay) }));
                }}
                onChangeMaster={(updater) => {
                  setActivePresetId(null);
                  setStudioState((prev) => ({ ...prev, master: updater(prev.master) }));
                }}
              />
            )}

            {activeView === 'presets' && (
              <PresetsPanel
                currentState={studioState}
                factoryPresets={factoryPresets}
                userPresets={userPresets}
                activePresetId={activePresetId}
                onApplyPreset={handleApplyPreset}
                onRandomLandscape={handleRandomLandscape}
                onSaveUserPreset={handleSaveUserPreset}
                onDeleteUserPreset={handleDeleteUserPreset}
                onImportState={handleImportState}
              />
            )}
          </>
        )}
      </main>

      <ExportModal
        isOpen={isExportOpen}
        state={studioState}
        customSounds={customSounds}
        onClose={() => setIsExportOpen(false)}
      />

      <CustomSoundModal
        isOpen={isCustomModalOpen}
        editingPatch={editingCustomPatch}
        existingCount={customSounds.length}
        onClose={() => {
          setIsCustomModalOpen(false);
          setEditingCustomPatch(null);
        }}
        onPreview={handlePreviewCustomSound}
        onSave={handleSaveCustomSound}
        onDelete={handleDeleteCustomSound}
      />
    </div>
  );
}
