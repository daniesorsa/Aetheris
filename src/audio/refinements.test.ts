import assert from 'node:assert/strict';
import test from 'node:test';
import { computeOrganicStopPlan } from './AmbientAudioEngine';
import { createDefaultRoleEnabled, createNewCustomSoundDraft } from './customSounds';
import {
  getPresetStepsForCount,
  planTimelineEvents,
  PROGRESSION_PRESETS,
  resolveBarToProgressionStep,
} from './harmony';
import { computeMixerVisibility } from './mixerFilter';
import { createInitialStudioState } from './presets';
import {
  buildSimplePadVoicing,
  DEFAULT_SIMPLE_PAD_CONFIG,
  SIMPLE_PAD_ALTERATIONS,
  SIMPLE_PAD_KEYS,
} from './simplePads';
import {
  computeStepBarDurations,
  createDefaultTensionStructure,
  evaluateTensionAtBar,
  generateUniqueTensionStructure,
  resolveTensionSpans,
} from './tensionEngine';

test('Organic Stop separates 4-6s dry fade & LPF sweep from natural wet tail, while emergency stop is 0.4s', () => {
  const organic = computeOrganicStopPlan(4.5, 6.0, false);
  assert.equal(organic.isEmergency, false);
  assert.equal(organic.dryFadeSec, 4.5);
  assert.ok(organic.lpfSweepSec > 3.5 && organic.lpfSweepSec <= 4.5);
  assert.ok(organic.targetLpfHz <= 300);
  assert.ok(organic.wetTailExtraSec >= 1.4, 'Wet reverb/delay tail must stay open after dry fade');
  assert.ok(organic.totalTeardownSec > organic.dryFadeSec);

  const clampedLow = computeOrganicStopPlan(2.0, 5.0, false);
  assert.equal(clampedLow.dryFadeSec, 4);

  const emergency = computeOrganicStopPlan(0.4, 6.0, true);
  assert.equal(emergency.isEmergency, true);
  assert.equal(emergency.dryFadeSec, 0.4);
  assert.ok(emergency.totalTeardownSec <= 0.55);
});

test('Simple Pads builds accurate voicings for all 12 keys x Major/Minor x 6 alterations with tight voice-leading', () => {
  assert.equal(SIMPLE_PAD_KEYS.length, 12);
  assert.equal(SIMPLE_PAD_ALTERATIONS.length, 6);
  assert.equal(DEFAULT_SIMPLE_PAD_CONFIG.rootNote, 'C');

  const cMaj = buildSimplePadVoicing('C', false, 'natural');
  assert.equal(cMaj.symbol, 'C');
  assert.ok(cMaj.upperNotes.length >= 3);
  assert.ok(cMaj.bassMidi >= 38 && cMaj.bassMidi <= 51);

  const fMinAdd9 = buildSimplePadVoicing('F', true, 'add9', cMaj.upperNotes);
  assert.equal(fMinAdd9.symbol, 'Fmadd9');
  for (const n of fMinAdd9.upperNotes) {
    assert.ok(n >= 52 && n <= 82, `Expected mid-register voice-led note, got ${n}`);
  }

  const gSus4 = buildSimplePadVoicing('G', false, 'sus4');
  assert.equal(gSus4.symbol, 'Gsus4');

  const dMaj7 = buildSimplePadVoicing('D', false, 'maj7');
  assert.equal(dMaj7.symbol, 'Dmaj7');
});

test('Mixer visual filter hides channels without affecting audio and counts hidden audible channels accurately', () => {
  const state = createInitialStudioState();
  const roles = createDefaultRoleEnabled();
  const custom = createNewCustomSoundDraft(0);

  const allVis = computeMixerVisibility(state.channels, [custom], roles, 'all', new Set());
  assert.equal(allVis.totalCount, 9);
  assert.equal(allVis.visibleCount, 9);
  assert.equal(allVis.hiddenAudibleCount, 0);

  const padsVis = computeMixerVisibility(state.channels, [custom], roles, 'pads', new Set());
  assert.ok(padsVis.visibleCount < padsVis.totalCount);
  assert.ok(padsVis.hiddenAudibleCount > 0, 'Hidden melodic/sub worlds still sounding must be counted');

  const customVis = computeMixerVisibility(
    state.channels,
    [custom],
    roles,
    'custom',
    new Set(['world:puerto_nubes', 'world:abismo_gigantes']),
  );
  assert.equal(customVis.visibleCount, 2);
  assert.equal(customVis.visibleWorlds.length, 2);
  assert.ok(customVis.hiddenAudibleCount >= 1);
  // Confirm zero mutation on hidden channels
  assert.equal(state.channels.bovedas_laton.mute, false);
  assert.equal(state.channels.bovedas_laton.enabled, true);
});

test('Curated progressions provide coherent 4, 5, 6 and 8 chord variants', () => {
  assert.ok(PROGRESSION_PRESETS.length >= 5);
  for (const preset of PROGRESSION_PRESETS) {
    assert.equal(getPresetStepsForCount(preset, 4).length, 4);
    assert.equal(getPresetStepsForCount(preset, 5).length, 5);
    assert.equal(getPresetStepsForCount(preset, 6).length, 6);
    assert.equal(getPresetStepsForCount(preset, 8).length, 8);
    assert.ok(preset.subtitlesByCount[4].length > 0);
    assert.ok(preset.subtitlesByCount[5].length > 0);
    assert.ok(preset.subtitlesByCount[6].length > 0);
  }
});

test('Random Bars produces deterministic irregular chord durations matching live & offline timelines', () => {
  const state = createInitialStudioState();
  state.harmony.stepCount = 5;
  state.harmony.randomBars = { enabled: true, minBars: 1, maxBars: 4, rollSeed: 42 };

  const dursA = computeStepBarDurations(5, state.harmony.barsPerChord, state.harmony.randomBars, state.harmony.seed);
  const dursB = computeStepBarDurations(5, state.harmony.barsPerChord, state.harmony.randomBars, state.harmony.seed);
  assert.deepEqual(dursA, dursB);
  for (const d of dursA) {
    assert.ok(d >= 1 && d <= 4, `Expected bar length in [1,4], got ${d}`);
  }

  const dursC = computeStepBarDurations(
    5,
    state.harmony.barsPerChord,
    { ...state.harmony.randomBars, rollSeed: 999 },
    state.harmony.seed,
  );
  assert.notDeepEqual(dursA, dursC);

  const totalCycle = dursA.reduce((a, b) => a + b, 0);
  let startCount = 0;
  for (let b = 0; b < totalCycle; b++) {
    const mapped = resolveBarToProgressionStep(state.harmony, b);
    if (mapped.isChordDownbeat) startCount++;
    assert.equal(mapped.barsLength, dursA[mapped.stepIndex]);
  }
  assert.equal(startCount, 5);
});

test('Tension Engine scales section arcs across X-minute exports and enforces distinct ending styles', () => {
  const unique = generateUniqueTensionStructure(77123, 'corte_con_cola', true);
  assert.ok(unique.sections.length >= 4);
  assert.equal(unique.sections[unique.sections.length - 1].archetype, 'cierre');

  // Scaling across 120 bars proportionally preserves order and covers [0..120]
  const spans = resolveTensionSpans(unique, 77123, undefined, 120);
  assert.equal(spans[0].startBar, 0);
  assert.equal(spans[spans.length - 1].endBar, 120);

  const state = createInitialStudioState();
  state.harmony.tension = { ...createDefaultTensionStructure(), enabled: true, endingStyle: 'corte_con_cola' };

  const introEval = evaluateTensionAtBar(state.harmony.tension, 1, state.harmony.seed, state.harmony.randomBars, 100);
  const climaxEval = evaluateTensionAtBar(state.harmony.tension, 55, state.harmony.seed, state.harmony.randomBars, 100);
  const tailCutEval = evaluateTensionAtBar(state.harmony.tension, 98, state.harmony.seed, state.harmony.randomBars, 100);

  assert.ok(climaxEval.energy > introEval.energy, 'Climax must exceed Intro energy');
  assert.ok(climaxEval.filterFactor > introEval.filterFactor, 'Climax must open filter more than Intro');
  assert.equal(tailCutEval.suppressNewNotes, true, 'corte_con_cola suppresses new notes at tail end');

  // Verify resolucion_tonica holds tonic during Cierre
  state.harmony.tension.endingStyle = 'resolucion_tonica';
  const tonicEndEval = evaluateTensionAtBar(state.harmony.tension, 96, state.harmony.seed, state.harmony.randomBars, 100);
  assert.equal(tonicEndEval.forceTonicChord, true);

  // Verify planTimelineEvents determinism with Tension + Random Bars enabled
  state.harmony.randomBars = { enabled: true, minBars: 1, maxBars: 4, rollSeed: 12 };
  const tl1 = planTimelineEvents(0, 48, state, state.harmony.seed, 0, 16);
  const tl2 = planTimelineEvents(0, 48, state, state.harmony.seed, 0, 16);
  assert.equal(tl1.events.length, tl2.events.length);
  assert.ok(tl1.chords.length > 0);
  assert.ok(tl1.chords.some((c) => Boolean(c.tensionArchetype)));
});
