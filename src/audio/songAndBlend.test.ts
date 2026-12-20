import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeChordBlendEnvelope,
  DEFAULT_CHORD_BLEND,
  normalizeChordBlend,
  selectBlendedPrevNotes,
} from './chordBlend';
import { parseLiveSongJson } from './chordsParser';
import { filterSongLibrary, slugifySongFileName } from './songLibrary';
import type { SongLibraryItem } from './types';

test('DEFAULT_CHORD_BLEND defaults to disabled (rigid structured changes)', () => {
  assert.equal(DEFAULT_CHORD_BLEND.enabled, false);
  const plan = computeChordBlendEnvelope(DEFAULT_CHORD_BLEND, 2.2, 4.5, 4, 3.33);
  assert.equal(plan, null);
});

test('computeChordBlendEnvelope applies decaySec, transitionTimeSec, and blendPercent when enabled', () => {
  const lowBlend = computeChordBlendEnvelope(
    { enabled: true, decaySec: 4.0, transitionTimeSec: 2.5, blendPercent: 25 },
    0.5,
    1.2,
    4,
    3.5,
  );
  const highBlend = computeChordBlendEnvelope(
    { enabled: true, decaySec: 7.0, transitionTimeSec: 4.0, blendPercent: 95 },
    0.5,
    1.2,
    4,
    3.5,
  );

  assert.ok(lowBlend !== null);
  assert.ok(highBlend !== null);
  assert.ok(highBlend.attackSec > lowBlend.attackSec);
  assert.ok(highBlend.releaseSec > lowBlend.releaseSec);
  assert.ok(highBlend.overlapHoldSec > lowBlend.overlapHoldSec);
  assert.ok(highBlend.releaseSec >= 6.5);
  assert.ok(highBlend.attackSec <= 3.5 * 0.85 + 0.01);

  // Disabled or 0% returns null (keeps rigid changes)
  assert.equal(
    computeChordBlendEnvelope(
      { enabled: true, decaySec: 5, transitionTimeSec: 2, blendPercent: 0 },
      1.0,
      2.0,
      4,
      3.5,
    ),
    null,
  );
});

test('selectBlendedPrevNotes selects proportional voice-led notes prioritizing common tones', () => {
  const prev = [60, 64, 67, 71]; // Cmaj7
  const next = [60, 62, 67, 69]; // shares 60 and 67 as common tones

  const off = selectBlendedPrevNotes(prev, next, { ...DEFAULT_CHORD_BLEND, enabled: false });
  assert.deepEqual(off.notes, []);
  assert.equal(off.gainScale, 0);

  const half = selectBlendedPrevNotes(prev, next, {
    enabled: true,
    decaySec: 4.0,
    transitionTimeSec: 2.0,
    blendPercent: 50,
  });
  assert.equal(half.notes.length, 2);
  // Common tones 60 and 67 must be prioritized!
  assert.deepEqual(half.notes, [60, 67]);
  assert.ok(half.gainScale > 0.2);

  const full = selectBlendedPrevNotes(prev, next, {
    enabled: true,
    decaySec: 4.0,
    transitionTimeSec: 2.0,
    blendPercent: 100,
  });
  assert.equal(full.notes.length, 4);
  assert.ok(full.gainScale > half.gainScale);
});

test('normalizeChordBlend clamps out-of-range inputs safely', () => {
  const clamped = normalizeChordBlend({
    enabled: true,
    decaySec: 99,
    transitionTimeSec: -5,
    blendPercent: 180,
  });
  assert.equal(clamped.enabled, true);
  assert.equal(clamped.decaySec, 10);
  assert.equal(clamped.transitionTimeSec, 0.2);
  assert.equal(clamped.blendPercent, 100);
});

test('slugifySongFileName strips accents, extensions, and unsafe path traversal chars', () => {
  assert.equal(slugifySongFileName('Océano de Paz'), 'oceano-de-paz');
  assert.equal(slugifySongFileName('Adoración Íntima.json'), 'adoracion-intima');
  assert.equal(slugifySongFileName('../../etc/passwd'), 'etc-passwd');
  assert.equal(slugifySongFileName('   '), 'cancion');
});

test('all bundled JSON files inside /songs folder parse cleanly and are searchable', () => {
  const songsDir = path.resolve(process.cwd(), 'songs');
  const files = fs.readdirSync(songsDir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 5, 'Expected at least 5 JSON song files in /songs');

  const library: SongLibraryItem[] = files.map((fileName) => {
    const raw = fs.readFileSync(path.join(songsDir, fileName), 'utf-8');
    const { song, error } = parseLiveSongJson(raw);
    assert.equal(error, undefined, `Song file ${fileName} should parse cleanly`);
    assert.ok(song, `Song file ${fileName} must produce a LiveSong`);
    return {
      id: fileName.replace(/\.json$/i, ''),
      fileName,
      song,
      source: 'folder',
    };
  });

  // Accent-insensitive title search
  const oceanoMatches = filterSongLibrary(library, 'oceano');
  assert.equal(oceanoMatches.length, 1);
  assert.equal(oceanoMatches[0].song.title, 'Océano de Paz');

  // Time signature search
  const sixEight = filterSongLibrary(library, '6/8');
  assert.equal(sixEight.length, 1);
  assert.equal(sixEight[0].id, 'oceano-de-paz');

  // Chord symbol search
  const slashMatches = filterSongLibrary(library, 'D/F#');
  assert.ok(slashMatches.some((item) => item.id === 'ejemplo-en-vivo'));

  // Key filter
  const keyD = filterSongLibrary(library, '', 'D');
  assert.equal(keyD.length, 1);
  assert.equal(keyD[0].song.key, 'D');
});
