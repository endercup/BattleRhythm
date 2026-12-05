import assert from 'node:assert/strict';
import { cloneBalanceConfig } from '../src/config/balance.ts';
import { JudgementEngine } from '../src/core/judgement_engine.ts';
import { MatchEngine } from '../src/core/match_engine.ts';
import {
  classifyOsuHoldTail,
  classifyOsuTapHit,
  computeOsuManiaTailWindows,
  computeOsuManiaTimingWindows,
} from '../src/core/osu_judgement.ts';
import { parseOsuFile } from '../src/core/osu_parser.ts';
import { ScoreEngine } from '../src/core/score_engine.ts';
import type { Note, SongDefinition } from '../src/core/types.ts';

Deno.test('osu_judgement: dynamic OD 0 / 5 / 8 / 10 tap and 1.5x LN tail formulas', () => {
  const od0 = computeOsuManiaTimingWindows(0);
  assert.equal(od0.purePerfectMs, 22.4);
  assert.equal(od0.perfectMs, 64);
  assert.equal(od0.greatMs, 97);
  assert.equal(od0.goodMs, 127);
  assert.equal(od0.mehMs, 151);
  assert.equal(od0.missCutoffMs, 188);

  const od5 = computeOsuManiaTimingWindows(5);
  assert.equal(od5.purePerfectMs, 19.4);
  assert.equal(od5.perfectMs, 49);
  assert.equal(od5.greatMs, 82);
  assert.equal(od5.goodMs, 112);
  assert.equal(od5.mehMs, 136);
  assert.equal(od5.missCutoffMs, 173);

  const od8 = computeOsuManiaTimingWindows(8);
  assert.equal(od8.purePerfectMs, 16.1);
  assert.equal(od8.perfectMs, 40);
  assert.equal(od8.greatMs, 73);
  assert.equal(od8.goodMs, 103);
  assert.equal(od8.mehMs, 127);
  assert.equal(od8.missCutoffMs, 164);

  const od10 = computeOsuManiaTimingWindows(10);
  assert.equal(od10.purePerfectMs, 13.9);
  assert.equal(od10.perfectMs, 34);
  assert.equal(od10.greatMs, 67);
  assert.equal(od10.goodMs, 97);
  assert.equal(od10.mehMs, 121);
  assert.equal(od10.missCutoffMs, 158);

  // 1.5x LN tail scaling at OD 8
  const od8Tail = computeOsuManiaTailWindows(od8);
  assert.equal(od8Tail.purePerfectMs, 24.2);
  assert.equal(od8Tail.perfectMs, 60);
  assert.equal(od8Tail.greatMs, 109.5);
  assert.equal(od8Tail.goodMs, 154.5);
  assert.equal(od8Tail.mehMs, 190.5);

  // Early miss vs ghost ignore
  assert.equal(classifyOsuTapHit(-170, od8), 'ignore');
  assert.equal(classifyOsuTapHit(-140, od8), 'miss');
  assert.equal(classifyOsuTapHit(-120, od8), 'meh');
  assert.equal(classifyOsuTapHit(15, od8), 'purePerfect');

  // Tail classification at OD 8 (±24.2 MAX, ±60 300, ±109.5 200)
  assert.equal(classifyOsuHoldTail(22, od8), 'purePerfect');
  assert.equal(classifyOsuHoldTail(-55, od8), 'perfect');
  assert.equal(classifyOsuHoldTail(90, od8), 'great');
  assert.equal(classifyOsuHoldTail(-195, od8), 'miss');
});

Deno.test('JudgementEngine + ScoreEngine: osu!mania LN head/tail scoring, overhold miss, and missed head cascade', () => {
  const config = cloneBalanceConfig({ timing: computeOsuManiaTimingWindows(8) });
  const notes: Note[] = [
    { id: 't_meh', lane: 0, timeMs: 1000, endMs: null, kind: 'tap', source: 'original' },
    { id: 'ln_ok', lane: 1, timeMs: 2000, endMs: 2600, kind: 'hold', source: 'original' },
    { id: 'ln_over', lane: 2, timeMs: 3000, endMs: 3500, kind: 'hold', source: 'original' },
    { id: 'ln_misshead', lane: 3, timeMs: 4000, endMs: 4600, kind: 'hold', source: 'original' },
  ];

  // 1 tap + 3 LNs (2 units each) = 7 judgement units
  const score = new ScoreEngine(7, config);
  const engine = new JudgementEngine(notes, config, {
    onNoteJudged: (s) => score.recordJudgement(s),
    onHoldTailJudged: (s, tier, err) => score.recordTailJudgement(s, tier, err),
  });

  // 1. Tap hit at +120ms -> 'meh' (50), combo kept in osu!mania!
  const t1 = engine.handleKeyDown(0, 1120);
  assert.equal(t1?.judgement, 'meh');
  assert.equal(engine.chartCombo, 1);

  // 2. LN ok: head MAX (+5ms), tail 200 (-85ms within 1.5x 200 window 109.5ms) -> combo reaches 3
  engine.handleKeyDown(1, 2005);
  engine.handleKeyUp(1, 2515);
  assert.equal(engine.chartCombo, 3);

  // 3. LN overhold: head 300 (+25ms -> combo 4), held past endMs + 190.5ms -> auto hold break!
  engine.handleKeyDown(2, 3025);
  assert.equal(engine.chartCombo, 4);
  engine.update(3700);
  assert.equal(engine.chartCombo, 0);

  // 4. LN missed head: expire past 4000 + 127ms -> both head & tail resolve as miss (2 miss units)
  engine.update(4200);

  const bd = score.getBreakdown();
  assert.equal(bd.originalTotal, 7);
  assert.equal(bd.originalJudged, 7);
  assert.equal(bd.originalPurePerfect, 1); // ln_ok head
  assert.equal(bd.originalPerfect, 2);     // ln_ok head + ln_over head
  assert.equal(bd.originalGreat, 1);       // ln_ok tail
  assert.equal(bd.originalGood, 0);
  assert.equal(bd.originalMeh, 1);         // t_meh
  assert.equal(bd.originalMiss, 3);        // ln_over tail + ln_misshead (head+tail)
});

Deno.test('osu_parser + MatchEngine: propagates .osu OverallDifficulty dynamically into MatchSnapshot timing', () => {
  const rawOsu = [
    'osu file format v14',
    '[General]',
    'AudioFilename: audio.wav',
    'Mode: 3',
    '[Metadata]',
    'Title:OD Test Map',
    'Artist:Lab',
    'Version:4K OD9.5',
    '[Difficulty]',
    'CircleSize:4',
    'OverallDifficulty:9.5',
    '[TimingPoints]',
    '1000,400,4,1,0,80,1,0',
    '[HitObjects]',
    '64,192,1800,1,0,0:0:0:0:',
    '192,192,2200,1,0,0:0:0:0:',
  ].join('\r\n');

  const parsed = parseOsuFile(rawOsu, { packId: 'odpack', fileName: 'od95.osu' });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.song.overallDifficulty, 9.5);
  const song: SongDefinition = parsed.song;
  const match = new MatchEngine({
    song,
    matchSeed: 1234,
    p1: { label: 'P1' },
    p2: { label: 'P2' },
  });

  const snap = match.getSnapshot();
  assert.equal(snap.timing?.overallDifficulty, 9.5);
  // OD 9.5 -> 300 = 64 - 3*9.5 = 35.5ms
  assert.equal(snap.timing?.perfectMs, 35.5);
  assert.equal(snap.timing?.purePerfectMs, 14.5); // 24.9 - 1.1*9.5 = 14.45 -> 14.5
});
