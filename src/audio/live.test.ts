import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { selectActiveScheduledBar, type ScheduledLiveBar } from './AmbientAudioEngine';
import {
  buildBaseDroneVoicing,
  EXAMPLE_LIVE_SONG,
  getBeatsPerBar,
  parseAmericanChord,
  parseLiveSongJson,
  transposeChordSymbol,
  transposeLiveSong,
  voiceLeadChord,
} from './chordsParser';
import { applyLivePadPreset, LIVE_PAD_PRESETS } from './livePadPresets';
import { createInitialStudioState, WORLD_ORDER } from './presets';
import {
  advanceSequenceRecorderOnChordBoundary,
  createInitialRecordingStatus,
  getSequenceButtonLabel,
  transitionRecordingIdle,
  transitionRecordingSaved,
  transitionRequestStopSequence,
  transitionStartInstantRecording,
  transitionStartSequenceRecording,
} from './recordingStateMachine';
import { registerTapTempo, TAP_RESET_MS } from './tapTempo';

describe('American Chord Parser & Voice Leading', () => {
  it('parses major, minor, sus2, sus4, 7, maj7, m7, add9, and slash inversions accurately', () => {
    const g = parseAmericanChord('G');
    assert.equal(g.rootSemitone, 7);
    assert.equal(g.bassSemitone, 7);
    assert.deepEqual(g.intervals, [0, 4, 7]);

    const dOverFSharp = parseAmericanChord('D/F#');
    assert.equal(dOverFSharp.rootSemitone, 2);
    assert.equal(dOverFSharp.bassSemitone, 6);
    assert.deepEqual(dOverFSharp.intervals, [0, 4, 7]);

    const em7 = parseAmericanChord('Em7');
    assert.equal(em7.rootSemitone, 4);
    assert.deepEqual(em7.intervals, [0, 3, 7, 10]);

    const cadd9 = parseAmericanChord('Cadd9');
    assert.equal(cadd9.rootSemitone, 0);
    assert.deepEqual(cadd9.intervals, [0, 4, 7, 14]);

    const gOverB = parseAmericanChord('G/B');
    assert.equal(gOverB.rootSemitone, 7);
    assert.equal(gOverB.bassSemitone, 11);

    const bbSus4 = parseAmericanChord('Bbsus4');
    assert.equal(bbSus4.rootSemitone, 10);
    assert.deepEqual(bbSus4.intervals, [0, 5, 7]);

    const cmaj7 = parseAmericanChord('Cmaj7');
    assert.deepEqual(cmaj7.intervals, [0, 4, 7, 11]);

    const asus2 = parseAmericanChord('Asus2');
    assert.deepEqual(asus2.intervals, [0, 2, 7]);
  });

  it('produces compact voice-led chord transitions with accurate slash bass MIDI notes', () => {
    const v1 = voiceLeadChord(parseAmericanChord('G'));
    const v2 = voiceLeadChord(parseAmericanChord('D/F#'), v1.upperNotes);
    const v3 = voiceLeadChord(parseAmericanChord('Em7'), v2.upperNotes);
    const v4 = voiceLeadChord(parseAmericanChord('Cadd9'), v3.upperNotes);

    // Check slash bass pitch class (F# = 6)
    assert.equal(v2.bassMidi % 12, 6);
    assert.equal(v1.bassMidi % 12, 7);
    assert.equal(v3.bassMidi % 12, 4);
    assert.equal(v4.bassMidi % 12, 0);

    // Upper voice centroid stays smooth (no huge octave jumps)
    const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    assert.ok(Math.abs(mean(v2.upperNotes) - mean(v1.upperNotes)) < 5);
    assert.ok(Math.abs(mean(v3.upperNotes) - mean(v2.upperNotes)) < 5);
    assert.ok(Math.abs(mean(v4.upperNotes) - mean(v3.upperNotes)) < 5);
  });

  it('builds BASE tonic drone voicings for Natural, Sus2, and Sus4', () => {
    const nat = buildBaseDroneVoicing('G', 'natural');
    const sus2 = buildBaseDroneVoicing('G', 'sus2');
    const sus4 = buildBaseDroneVoicing('G', 'sus4');

    assert.equal(nat.bassMidi % 12, 7);
    assert.ok(nat.upperNotes.some((n) => n % 12 === 11)); // B (major 3rd)
    assert.ok(sus2.upperNotes.some((n) => n % 12 === 9)); // A (2nd)
    assert.ok(sus4.upperNotes.some((n) => n % 12 === 0)); // C (4th)
  });

  it('validates example live song JSON and rejects invalid JSON cleanly', () => {
    const valid = parseLiveSongJson(JSON.stringify(EXAMPLE_LIVE_SONG));
    assert.equal(valid.error, undefined);
    assert.ok(valid.song);
    assert.equal(valid.song.title, 'Ejemplo en Vivo');
    assert.equal(valid.song.sections.length, 5);
    assert.equal(getBeatsPerBar(valid.song.timeSignature), 4);

    const invalidJson = parseLiveSongJson('{ bad json');
    assert.equal(invalidJson.song, undefined);
    assert.ok(invalidJson.error);

    const emptySections = parseLiveSongJson(JSON.stringify({ title: 'Vacía', sections: [] }));
    assert.equal(emptySections.song, undefined);
    assert.ok(emptySections.error);
  });
});

describe('Global Tap Tempo', () => {
  it('averages the last 4–6 taps accurately and clamps BPM', () => {
    // 75 BPM = 800 ms per beat
    let state = registerTapTempo([], 1000);
    assert.equal(state.bpm, null);

    state = registerTapTempo(state.timestamps, 1800);
    assert.equal(state.bpm, 75);

    state = registerTapTempo(state.timestamps, 2600);
    state = registerTapTempo(state.timestamps, 3400);
    state = registerTapTempo(state.timestamps, 4200);
    assert.equal(state.bpm, 75);
    assert.equal(state.timestamps.length, 5);

    // Keeps at most 6 timestamps
    state = registerTapTempo(state.timestamps, 5000);
    state = registerTapTempo(state.timestamps, 5800);
    assert.equal(state.timestamps.length, 6);
    assert.equal(state.bpm, 75);
  });

  it('resets tap buffer if more than 2.5 seconds pass between taps', () => {
    let state = registerTapTempo([], 1000);
    state = registerTapTempo(state.timestamps, 1800);
    assert.equal(state.bpm, 75);

    // Pause > 2.5s
    state = registerTapTempo(state.timestamps, 1800 + TAP_RESET_MS + 100);
    assert.equal(state.timestamps.length, 1);
    assert.equal(state.bpm, null);

    // Next tap at 60 BPM (1000 ms)
    state = registerTapTempo(state.timestamps, 1800 + TAP_RESET_MS + 1100);
    assert.equal(state.bpm, 60);
  });
});

describe('Dual Recording State Machine', () => {
  it('handles instant recording IDLE -> RECORDING_NOW -> SAVED -> IDLE', () => {
    let status = createInitialRecordingStatus(1.5);
    assert.equal(status.phase, 'IDLE');

    status = transitionStartInstantRecording(status);
    assert.equal(status.phase, 'RECORDING_NOW');

    status = transitionRecordingSaved(status);
    assert.equal(status.phase, 'SAVED');

    status = transitionRecordingIdle(status);
    assert.equal(status.phase, 'IDLE');
  });

  it('quantizes sequence recording stop through FINISHING_SEQUENCE until chord N/N completes', () => {
    let status = createInitialRecordingStatus(1.5);
    status = transitionStartSequenceRecording(status, 0, 8);
    assert.equal(status.phase, 'RECORDING_SEQ');
    assert.equal(status.currentChordStep, 1);
    assert.equal(status.totalChordSteps, 8);

    // User clicks Stop on chord 5/8 (0-based index 4)
    status = transitionRequestStopSequence(status, 4, 8);
    assert.equal(status.phase, 'FINISHING_SEQUENCE');
    assert.equal(status.currentChordStep, 5);
    assert.equal(getSequenceButtonLabel(status), 'Terminando secuencia (5/8)...');

    // Chord advances 4 -> 5 (6/8)
    let step = advanceSequenceRecorderOnChordBoundary(status, 4, 5, 8, false);
    assert.equal(step.shouldFinalizeNow, false);
    assert.equal(step.nextStatus.currentChordStep, 6);
    assert.equal(getSequenceButtonLabel(step.nextStatus), 'Terminando secuencia (6/8)...');

    // Chord advances 5 -> 6 (7/8)
    step = advanceSequenceRecorderOnChordBoundary(step.nextStatus, 5, 6, 8, false);
    assert.equal(step.shouldFinalizeNow, false);
    assert.equal(step.nextStatus.currentChordStep, 7);

    // Chord advances 6 -> 7 (8/8)
    step = advanceSequenceRecorderOnChordBoundary(step.nextStatus, 6, 7, 8, false);
    assert.equal(step.shouldFinalizeNow, false);
    assert.equal(step.nextStatus.currentChordStep, 8);

    // Chord 8/8 finishes and wraps 7 -> 0 => finalize!
    step = advanceSequenceRecorderOnChordBoundary(step.nextStatus, 7, 0, 8, false);
    assert.equal(step.shouldFinalizeNow, true);
    assert.equal(step.nextStatus.currentChordStep, 8);
  });
});

describe('Live Key Transposition, Pad Sound Bank & Bar-1 Telemetry Sync', () => {
  it('transposes chords and slash inversions cleanly when changing key in Modo En Vivo', () => {
    assert.equal(transposeChordSymbol('D/F#', 2, false), 'E/G#');
    assert.equal(transposeChordSymbol('Cadd9', 2, false), 'Dadd9');
    assert.equal(transposeChordSymbol('Em7', 2, false), 'F#m7');

    const songInA = transposeLiveSong(EXAMPLE_LIVE_SONG, 'A');
    assert.equal(songInA.key, 'A');
    assert.deepEqual(songInA.sections[0].chords, ['A', 'E/G#', 'F#m7', 'Dadd9']);

    const songInF = transposeLiveSong(EXAMPLE_LIVE_SONG, 'F');
    assert.equal(songInF.key, 'F');
    assert.deepEqual(songInF.sections[0].chords, ['F', 'C/E', 'Dm7', 'Bbadd9']);
  });

  it('applies all 8 Live Pad Sound Profiles while preserving BPM, Master EQ & HPF/LPF filters', () => {
    const base = createInitialStudioState();
    base.harmony.bpm = 78;
    base.master.lowPassHz = 3200;
    base.master.highPassHz = 110;
    base.master.eq = { lowDb: 2.5, midDb: -1.5, highDb: 3.0 };

    for (const meta of LIVE_PAD_PRESETS) {
      const applied = applyLivePadPreset(base, meta.id);
      assert.equal(applied.harmony.bpm, 78);
      assert.equal(applied.master.lowPassHz, 3200);
      assert.equal(applied.master.highPassHz, 110);
      assert.deepEqual(applied.master.eq, { lowDb: 2.5, midDb: -1.5, highDb: 3.0 });

      const activeWorlds = WORLD_ORDER.filter(
        (id) => applied.channels[id].enabled && applied.channels[id].volume > 0.1,
      );
      assert.ok(activeWorlds.length >= 2, `Preset ${meta.id} should activate at least 2 layers`);
    }
  });

  it('keeps UI telemetry locked on Compás 1 (barInChord 0) during bar 1 even when bar 2 is pre-scheduled', () => {
    const barDur = 3.333; // 72 BPM 4/4
    const queue: ScheduledLiveBar[] = [
      {
        startTime: 10.0,
        endTime: 10.0 + barDur,
        sectionIndex: 0,
        chordIndex: 0,
        barInChord: 0,
        barsPerChord: 2,
        totalChordsInSection: 4,
        currentChordSymbol: 'G',
        nextChordSymbol: 'D/F#',
        sectionName: 'Intro',
        isBase: false,
        baseQuality: 'natural',
        baseLabel: 'G Natural',
        boundaryEmitted: true,
      },
      {
        startTime: 10.0 + barDur,
        endTime: 10.0 + barDur * 2,
        sectionIndex: 0,
        chordIndex: 0,
        barInChord: 1,
        barsPerChord: 2,
        totalChordsInSection: 4,
        currentChordSymbol: 'G',
        nextChordSymbol: 'D/F#',
        sectionName: 'Intro',
        isBase: false,
        baseQuality: 'natural',
        baseLabel: 'G Natural',
        boundaryEmitted: false,
      },
      {
        startTime: 10.0 + barDur * 2,
        endTime: 10.0 + barDur * 3,
        sectionIndex: 0,
        chordIndex: 1,
        barInChord: 0,
        barsPerChord: 2,
        totalChordsInSection: 4,
        currentChordSymbol: 'D/F#',
        nextChordSymbol: 'Em7',
        sectionName: 'Intro',
        isBase: false,
        baseQuality: 'natural',
        baseLabel: 'G Natural',
        boundaryEmitted: false,
      },
    ];

    // Right at start (pre-roll 10ms before bar 1) -> Compás 1, chord G
    const atPreRoll = selectActiveScheduledBar(queue, 9.99);
    assert.equal(atPreRoll?.barInChord, 0);
    assert.equal(atPreRoll?.currentChordSymbol, 'G');

    // Halfway through bar 1 (even though bar 2 is already in queue!) -> STILL Compás 1, chord G
    const atBar1Mid = selectActiveScheduledBar(queue, 11.5);
    assert.equal(atBar1Mid?.barInChord, 0);
    assert.equal(atBar1Mid?.currentChordSymbol, 'G');

    // Halfway through bar 2 -> Compás 2, STILL chord G
    const atBar2Mid = selectActiveScheduledBar(queue, 10.0 + barDur + 1.0);
    assert.equal(atBar2Mid?.barInChord, 1);
    assert.equal(atBar2Mid?.currentChordSymbol, 'G');

    // Start of bar 3 -> Compás 1, chord D/F#
    const atBar3Start = selectActiveScheduledBar(queue, 10.0 + barDur * 2 + 0.1);
    assert.equal(atBar3Start?.barInChord, 0);
    assert.equal(atBar3Start?.currentChordSymbol, 'D/F#');
  });
});

