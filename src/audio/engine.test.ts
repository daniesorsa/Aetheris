import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDelaySeconds,
  encodeWavPcm16,
  estimateFileSizeBytes,
  generatePinkNoiseSamples,
  generateStereoImpulseSamples,
  logFreqToNorm,
  normToLogFreq,
  selectSafeExportPlan,
} from './dsp';
import {
  buildChordVoicing,
  midiToFreq,
  planTimelineEvents,
  PROGRESSION_PRESETS,
} from './harmony';
import {
  createInitialStudioState,
  createRandomLandscapeState,
  getFactoryPresets,
  WORLD_ORDER,
} from './presets';
import { createPrng } from './prng';
import { normalizeStudioState, parseStudioConfigJson, serializeStudioConfigToJson } from './storage';

test('seeded PRNG produces identical deterministic sequences for identical seeds', () => {
  const a = createPrng(98765);
  const b = createPrng(98765);
  const seqA = Array.from({ length: 12 }, () => a());
  const seqB = Array.from({ length: 12 }, () => b());
  assert.deepEqual(seqA, seqB);
});

test('chord voicing generates musical symbols, roman numerals, and sorted MIDI pitches', () => {
  const am = buildChordVoicing('A', 'natural_minor', { degree: 0, extension: 'triad' }, 3);
  assert.equal(am.symbol, 'Am');
  assert.equal(am.roman, 'i');
  assert.equal(am.midiNotes.length, 3);
  assert.ok(am.midiNotes[0] < am.midiNotes[1] && am.midiNotes[1] < am.midiNotes[2]);

  const fmaj7 = buildChordVoicing('F', 'major', { degree: 0, extension: 'maj7' }, 3);
  assert.equal(fmaj7.symbol, 'Fmaj7');
  assert.equal(fmaj7.roman, 'Imaj7');
  assert.equal(fmaj7.midiNotes.length, 4);
  assert.equal(fmaj7.midiNotes[3] - fmaj7.midiNotes[0], 11);

  assert.ok(Math.abs(midiToFreq(69) - 440) < 0.001);
});

test('planTimelineEvents is 100% deterministic for the same state and seed', () => {
  const state = createInitialStudioState();
  const t1 = planTimelineEvents(0, 30, state, 2048);
  const t2 = planTimelineEvents(0, 30, state, 2048);
  const t3 = planTimelineEvents(0, 30, state, 9999);

  assert.ok(t1.chords.length >= 3);
  assert.ok(t1.events.length > 20);
  assert.deepEqual(t1, t2);
  assert.notDeepEqual(t1.events, t3.events);
});

test('planTimelineEvents respects Solo and Mute isolation rules', () => {
  const state = createInitialStudioState();
  state.channels.atrio_aero.solo = true;
  const timeline = planTimelineEvents(0, 20, state, 1234);

  assert.ok(timeline.events.length > 0);
  assert.ok(timeline.events.every((ev) => ev.worldId === 'atrio_aero'));
});

test('logarithmic cutoff frequency mapping round-trips cleanly from 80 Hz to 18 kHz', () => {
  assert.ok(Math.abs(normToLogFreq(0) - 80) < 0.01);
  assert.ok(Math.abs(normToLogFreq(1) - 18000) < 0.01);
  const sampleHz = 2400;
  const restored = normToLogFreq(logFreqToNorm(sampleHz));
  assert.ok(Math.abs(restored - sampleHz) < 0.5);
});

test('synced ping-pong delay computes accurate BPM subdivisions and free ms', () => {
  // At 60 BPM, 1 beat = 1.0s
  assert.ok(Math.abs(computeDelaySeconds(true, 60, '1/4', 500) - 1.0) < 0.001);
  assert.ok(Math.abs(computeDelaySeconds(true, 60, '3/8', 500) - 1.5) < 0.001);
  assert.ok(Math.abs(computeDelaySeconds(true, 60, '1/2', 500) - 2.0) < 0.001);
  assert.ok(Math.abs(computeDelaySeconds(false, 60, '1/4', 420) - 0.42) < 0.001);
});

test('procedural stereo IR and pink noise generate finite bounded buffers that decay', () => {
  const ir = generateStereoImpulseSamples(44100, 2.0, 4200, 1337);
  assert.equal(ir.left.length, 88200);
  assert.equal(ir.right.length, 88200);
  assert.ok(ir.left.every((v) => Number.isFinite(v) && Math.abs(v) <= 1.2));

  // Verify tail amplitude is much smaller than early energy
  let earlyEnergy = 0;
  let tailEnergy = 0;
  for (let i = 1000; i < 6000; i++) earlyEnergy += Math.abs(ir.left[i]);
  for (let i = 80000; i < 85000; i++) tailEnergy += Math.abs(ir.left[i]);
  assert.ok(tailEnergy < earlyEnergy * 0.1);

  const pink = generatePinkNoiseSamples(4096, 4242);
  assert.equal(pink.length, 4096);
  assert.ok(pink.every((v) => Number.isFinite(v) && v >= -1 && v <= 1));
});

test('encodeWavPcm16 writes valid RIFF/WAVE PCM16 header and clamps clipping samples', () => {
  const left = new Float32Array([0, 0.5, 1.8, -1.5]);
  const right = new Float32Array([0, -0.5, -1.2, 0.9]);
  const ab = encodeWavPcm16([left, right], 44100);
  assert.equal(ab.byteLength, 44 + 4 * 2 * 2);

  const view = new DataView(ab);
  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3),
  );
  const wave = String.fromCharCode(
    view.getUint8(8),
    view.getUint8(9),
    view.getUint8(10),
    view.getUint8(11),
  );
  assert.equal(magic, 'RIFF');
  assert.equal(wave, 'WAVE');
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 2); // Stereo
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint16(34, true), 16);
  // Clamped +1.8 sample -> +32767
  assert.equal(view.getInt16(44 + 8, true), 32767);
});

test('export memory plan selects WAV for short tracks and proactively falls back to MP3 32kHz for very long tracks', () => {
  const shortPlan = selectSafeExportPlan(5, 'wav');
  assert.equal(shortPlan.primaryFormat, 'wav');
  assert.equal(shortPlan.sampleRate, 44100);
  assert.equal(shortPlan.proactiveFallbackToMp3, false);

  const longPlan = selectSafeExportPlan(28, 'wav');
  assert.equal(longPlan.primaryFormat, 'mp3');
  assert.equal(longPlan.sampleRate, 32000);
  assert.equal(longPlan.proactiveFallbackToMp3, true);
  assert.ok(longPlan.reason && longPlan.reason.includes('MP3'));

  const wavBytes = estimateFileSizeBytes(3, 'wav', 192, 44100);
  const mp3Bytes = estimateFileSizeBytes(3, 'mp3', 192, 44100);
  assert.ok(wavBytes > mp3Bytes * 5);
});

test('factory presets, random landscape, and JSON serialization preserve all 8 worlds', () => {
  const presets = getFactoryPresets();
  assert.equal(presets.length, 11); // 3 collections + 8 individual worlds
  assert.equal(PROGRESSION_PRESETS.length, 5);

  const random = createRandomLandscapeState(54321);
  assert.equal(Object.keys(random.channels).length, WORLD_ORDER.length);

  const json = serializeStudioConfigToJson(random, 'Prueba');
  const parsed = parseStudioConfigJson(json);
  assert.ok(parsed);
  assert.equal(parsed?.name, 'Prueba');
  assert.equal(parsed?.state.harmony.bpm, random.harmony.bpm);
  assert.equal(normalizeStudioState({ invalid: true }), null);
});
