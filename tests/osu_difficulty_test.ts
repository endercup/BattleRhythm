import assert from 'node:assert/strict';
import {
  calculateManiaStarRating,
  classifyOsuDifficulty,
  getStarRatingBorderColor,
  getStarRatingColor,
  getStarRatingTextColor,
} from '../src/core/osu_difficulty.ts';
import type { Lane, Note } from '../src/core/types.ts';
import {
  getSongGroups,
  registerImportedPack,
  unregisterImportedPack,
} from '../src/songs/index.ts';
import { SONGS } from '../src/songs/index.ts';

function makeStreamNotes(stepMs: number, count: number, chordSize = 1): Note[] {
  const out: Note[] = [];
  for (let i = 0; i < count; i++) {
    const t = 1000 + i * stepMs;
    for (let c = 0; c < chordSize; c++) {
      const lane = ((i + c * 2) % 4) as Lane;
      out.push({
        id: `n_${i}_${c}`,
        lane,
        timeMs: t,
        endMs: null,
        kind: 'tap',
        source: 'original',
      });
    }
  }
  return out;
}

Deno.test('osu_difficulty: star rating increases monotonically with density and chords', () => {
  const easy = calculateManiaStarRating(makeStreamNotes(500, 60, 1));
  const normal = calculateManiaStarRating(makeStreamNotes(250, 120, 1));
  const hard = calculateManiaStarRating(makeStreamNotes(160, 180, 1));
  const chordStream = calculateManiaStarRating(makeStreamNotes(150, 180, 2));

  assert.ok(easy < normal, `Expected easy (${easy}) < normal (${normal})`);
  assert.ok(normal < hard, `Expected normal (${normal}) < hard (${hard})`);
  assert.ok(hard < chordStream, `Expected hard (${hard}) < chordStream (${chordStream})`);
});

Deno.test('osu_difficulty: classifies all 6 official osu! tiers and returns valid hex spectrum colors', () => {
  assert.equal(classifyOsuDifficulty(1.5), 'Easy');
  assert.equal(classifyOsuDifficulty(2.0), 'Normal');
  assert.equal(classifyOsuDifficulty(2.7), 'Hard');
  assert.equal(classifyOsuDifficulty(4.0), 'Insane');
  assert.equal(classifyOsuDifficulty(5.3), 'Expert');
  assert.equal(classifyOsuDifficulty(6.5), 'Expert+');

  for (const sr of [0.5, 1.5, 2.2, 3.3, 4.5, 5.8, 6.8, 8.5]) {
    const c = getStarRatingColor(sr);
    assert.match(c, /^#[0-9a-f]{6}$/i);
    assert.match(getStarRatingBorderColor(sr), /^#[0-9a-f]{6}$/i);
  }
  assert.equal(getStarRatingTextColor(2.5), '#090d16');
  assert.equal(getStarRatingTextColor(5.8), '#ffffff');
  assert.equal(getStarRatingTextColor(6.8), '#ffd966');
});

Deno.test('songs: getSongGroups groups built-in charts (3 diffs each) and imported .osz packs into 1 card per song', () => {
  const baseGroups = getSongGroups();
  assert.equal(baseGroups.length, 3);
  for (const grp of baseGroups) {
    assert.equal(grp.charts.length, 3);
    assert.ok(grp.charts[0].starRating <= grp.charts[1].starRating);
    assert.ok(grp.charts[1].starRating <= grp.charts[2].starRating);
  }

  // Register a mock 2-difficulty imported pack
  const packId = 'test_group_pack';
  registerImportedPack(packId, [
    { ...SONGS[0], id: `${packId}_hard`, groupId: packId, packId, sourceType: 'osu', starRating: 3.4 },
    { ...SONGS[0], id: `${packId}_easy`, groupId: packId, packId, sourceType: 'osu', starRating: 1.5 },
  ]);
  try {
    const withPack = getSongGroups();
    assert.equal(withPack.length, 4);
    const importedGroup = withPack.find((g) => g.groupId === packId);
    assert.ok(importedGroup);
    assert.equal(importedGroup!.charts.length, 2);
    assert.equal(importedGroup!.charts[0].id, `${packId}_easy`);
    assert.equal(importedGroup!.charts[1].id, `${packId}_hard`);
  } finally {
    unregisterImportedPack(packId);
  }
});
