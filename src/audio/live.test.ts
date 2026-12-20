import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  computeAdaptiveAttackSec,
  computeAdaptiveReleaseSec,
  computeDisplayBeatMetrics,
  selectActiveScheduledBar,
  type ScheduledLiveBar,
} from './AmbientAudioEngine';
import {
  buildBaseDroneVoicing,
  EXAMPLE_LIVE_SONG,
  formatLiveSongJson,
  getBeatsPerBar,
  getSectionTotalBeats,
  getSongTotalBeats,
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
    assert.deepEqual(
      songInA.sections[0].chords,
      [
        { chord: 'A', beats: 8 },
        { chord: 'E/G#', beats: 8 },
        { chord: 'F#m7', beats: 8 },
        { chord: 'Dadd9', beats: 8 },
      ],
    );
    // Split-bar chord beats in Coro are strictly preserved on key transposition
    assert.deepEqual(songInA.sections[2].chords, [
      { chord: 'Dadd9', beats: 4 },
      { chord: 'A', beats: 4 },
      { chord: 'E', beats: 2 },
      { chord: 'F#m7', beats: 2 },
    ]);

    const songInF = transposeLiveSong(EXAMPLE_LIVE_SONG, 'F');
    assert.equal(songInF.key, 'F');
    assert.deepEqual(
      songInF.sections[0].chords.map((c) => c.chord),
      ['F', 'C/E', 'Dm7', 'Bbadd9'],
    );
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

describe('Per-Chord Beat Durations, 3-Format JSON Parser & Adaptive Short-Chord Attack', () => {
  it('normalizes legacy strings, explicit objects, and D:2 shorthand dynamically by timeSignature', () => {
    const raw44 = JSON.stringify({
      title: 'Split Bar Worship',
      key: 'G',
      bpm: 74,
      timeSignature: '4/4',
      sections: [
        {
          name: 'Coro',
          type: 'chorus',
          barsPerChord: 1,
          chords: ['Cadd9', { chord: 'D/F#', beats: 2 }, 'Em7:2', 'G:1', { chord: 'D', beats: 3 }],
        },
      ],
    });
    const res44 = parseLiveSongJson(raw44);
    assert.equal(res44.error, undefined);
    assert.ok(res44.song);
    assert.deepEqual(res44.song.sections[0].chords, [
      { chord: 'Cadd9', beats: 4 },
      { chord: 'D/F#', beats: 2 },
      { chord: 'Em7', beats: 2 },
      { chord: 'G', beats: 1 },
      { chord: 'D', beats: 3 },
    ]);
    assert.equal(getSectionTotalBeats(res44.song.sections[0]), 12);
    assert.equal(getSongTotalBeats(res44.song), 12);

    // 3/4 timeSignature -> default barsPerChord(2) * 3 = 6 beats
    const raw34 = JSON.stringify({
      title: 'Vals 3/4',
      key: 'D',
      bpm: 84,
      timeSignature: '3/4',
      sections: [{ name: 'Verso', type: 'verse', barsPerChord: 2, chords: ['D', 'A/C#:1', 'Bm7:2'] }],
    });
    const res34 = parseLiveSongJson(raw34);
    assert.equal(res34.error, undefined);
    assert.deepEqual(res34.song?.sections[0].chords, [
      { chord: 'D', beats: 6 },
      { chord: 'A/C#', beats: 1 },
      { chord: 'Bm7', beats: 2 },
    ]);
    assert.equal(getSectionTotalBeats(res34.song!.sections[0]), 9);

    // 6/8 timeSignature -> default barsPerChord(1) * 6 = 6 beats
    const raw68 = JSON.stringify({
      title: 'Hino 6/8',
      key: 'C',
      bpm: 66,
      timeSignature: '6/8',
      sections: [{ name: 'Intro', type: 'intro', barsPerChord: 1, chords: ['C', 'G/B:3', 'Am7:3'] }],
    });
    const res68 = parseLiveSongJson(raw68);
    assert.equal(res68.error, undefined);
    assert.deepEqual(res68.song?.sections[0].chords, [
      { chord: 'C', beats: 6 },
      { chord: 'G/B', beats: 3 },
      { chord: 'Am7', beats: 3 },
    ]);

    // Round-trip via formatLiveSongJson preserves exact normalized chords & beats
    const reparsed = parseLiveSongJson(formatLiveSongJson(res44.song));
    assert.equal(reparsed.error, undefined);
    assert.deepEqual(reparsed.song?.sections[0].chords, res44.song.sections[0].chords);
  });

  it('rejects non-positive or malformed beats in both object and shorthand formats', () => {
    const cases = [
      JSON.stringify({
        title: 'Bad 0',
        sections: [{ name: 'Intro', chords: [{ chord: 'D', beats: 0 }] }],
      }),
      JSON.stringify({
        title: 'Bad Neg',
        sections: [{ name: 'Intro', chords: [{ chord: 'D', beats: -2 }] }],
      }),
      JSON.stringify({
        title: 'Bad Shorthand 0',
        sections: [{ name: 'Intro', chords: ['D:0'] }],
      }),
      JSON.stringify({
        title: 'Bad Shorthand Text',
        sections: [{ name: 'Intro', chords: ['D:dos'] }],
      }),
      JSON.stringify({
        title: 'Bad Empty Chord',
        sections: [{ name: 'Intro', chords: [{ chord: '  ', beats: 2 }] }],
      }),
    ];

    for (const bad of cases) {
      const res = parseLiveSongJson(bad);
      assert.equal(res.song, undefined);
      assert.ok(res.error && res.error.length > 0, `Expected validation error for ${bad}`);
    }
  });

  it('caps temporary pad attack to <= 30% of real chord duration when beats <= 2 without altering long chords', () => {
    // At 72 BPM, 1 beat = 0.8333s, 2 beats = 1.6667s -> 30% cap = 0.5s
    const beatDur = 60 / 72;
    const twoBeatDur = beatDur * 2;
    const oneBeatDur = beatDur * 1;
    const fourBeatDur = beatDur * 4;

    // User has slow pad attack = 2.8s
    const short2Attack = computeAdaptiveAttackSec(2.8, 2, twoBeatDur);
    assert.ok(short2Attack <= twoBeatDur * 0.3 + 0.0001);
    assert.ok(Math.abs(short2Attack - twoBeatDur * 0.3) < 0.001);

    const short1Attack = computeAdaptiveAttackSec(2.8, 1, oneBeatDur);
    assert.ok(short1Attack <= oneBeatDur * 0.3 + 0.0001);

    // If user already has fast attack (0.04s), keep 0.04s
    assert.equal(computeAdaptiveAttackSec(0.04, 2, twoBeatDur), 0.04);

    // Longer chord (4 beats = 3.333s) uses normal 65% ceiling (not 30%)
    const long4Attack = computeAdaptiveAttackSec(1.8, 4, fourBeatDur);
    assert.equal(long4Attack, 1.8);

    // Adaptive release keeps short passing chords clear while leaving long chords untouched
    const shortRelease = computeAdaptiveReleaseSec(6.0, 2, twoBeatDur);
    assert.ok(shortRelease <= twoBeatDur * 0.9 + 0.001);
    assert.equal(computeAdaptiveReleaseSec(6.0, 4, fourBeatDur), 6.0);
  });

  it('computes exact pulse cell counts matching the sounding chord beats (1-2 for 2t, 1-2-3-4 for 4t)', () => {
    const m2a = computeDisplayBeatMetrics(2, 4, 0.2);
    assert.equal(m2a.displayBeatCount, 2);
    assert.equal(m2a.displayBeatIndex, 1);

    const m2b = computeDisplayBeatMetrics(2, 4, 1.3);
    assert.equal(m2b.displayBeatCount, 2);
    assert.equal(m2b.displayBeatIndex, 2);

    const m1 = computeDisplayBeatMetrics(1, 4, 0.5);
    assert.equal(m1.displayBeatCount, 1);
    assert.equal(m1.displayBeatIndex, 1);

    const m4 = computeDisplayBeatMetrics(4, 4, 2.5);
    assert.equal(m4.displayBeatCount, 4);
    assert.equal(m4.displayBeatIndex, 3);

    const m6In68 = computeDisplayBeatMetrics(6, 6, 4.1);
    assert.equal(m6In68.displayBeatCount, 6);
    assert.equal(m6In68.displayBeatIndex, 5);

    const m8In44 = computeDisplayBeatMetrics(8, 4, 5.1);
    assert.equal(m8In44.displayBeatCount, 4);
    assert.equal(m8In44.displayBeatIndex, 2);
    assert.equal(m8In44.beatInChord, 6);
  });

  it('tracks real summed beats accurately through beat-based sequence recording finalization', () => {
    // Section with Cadd9(4t), G(4t), D(2t), Em7(2t) = 12 real beats
    let status = createInitialRecordingStatus(1.5);
    status = transitionStartSequenceRecording(status, 0, 4, 12, 0);
    assert.equal(status.totalBeats, 12);
    assert.equal(status.completedBeats, 0);

    status = transitionRequestStopSequence(status, 1, 4, 12, 4);
    assert.equal(status.phase, 'FINISHING_SEQUENCE');

    // Finish G (4t) -> enter D (2t)
    let res = advanceSequenceRecorderOnChordBoundary(status, 1, 2, 4, false, 4, 12);
    assert.equal(res.shouldFinalizeNow, false);
    assert.equal(res.nextStatus.completedBeats, 8);

    // Finish D (2t) -> enter Em7 (2t)
    res = advanceSequenceRecorderOnChordBoundary(res.nextStatus, 2, 3, 4, false, 2, 12);
    assert.equal(res.shouldFinalizeNow, false);
    assert.equal(res.nextStatus.completedBeats, 10);

    // Finish Em7 (2t) -> wrap to 0 => finalize right at beat 12/12!
    res = advanceSequenceRecorderOnChordBoundary(res.nextStatus, 3, 0, 4, false, 2, 12);
    assert.equal(res.shouldFinalizeNow, true);
    assert.equal(res.nextStatus.completedBeats, 12);
  });
});

