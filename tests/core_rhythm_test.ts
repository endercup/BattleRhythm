import assert from 'node:assert/strict';
import { cloneBalanceConfig } from '../src/config/balance.ts';
import { BeatPointResolution, JudgementEngine } from '../src/core/judgement_engine.ts';
import { MatchEngine } from '../src/core/match_engine.ts';
import { ScoreEngine } from '../src/core/score_engine.ts';
import { SONGS } from '../src/songs/index.ts';
import type { Note } from '../src/core/types.ts';

Deno.test('JudgementEngine: timing tiers and chord Beat-Point grouping', () => {
  const config = cloneBalanceConfig();
  const notes: Note[] = [
    { id: 'n1', lane: 0, timeMs: 1000, endMs: null, kind: 'tap', source: 'original' },
    { id: 'n2', lane: 3, timeMs: 1002, endMs: null, kind: 'tap', source: 'original' }, // same 5ms beat bucket
    { id: 'n3', lane: 1, timeMs: 1500, endMs: null, kind: 'tap', source: 'original' },
    { id: 'n4', lane: 2, timeMs: 1500, endMs: null, kind: 'tap', source: 'junk', packetId: 'p1' },
  ];

  const resolutions: BeatPointResolution[] = [];
  const score = new ScoreEngine(3, config);
  const engine = new JudgementEngine(notes, config, {
    onNoteJudged: (st) => score.recordJudgement(st),
    onBeatPointResolved: (res) => resolutions.push(res),
  });

  // Hit n1 PurePerfect (MAX), n2 Great (200: 40 < |55| <= 73ms at OD8) -> whole beat-point resolves as 'great' (worst)
  const st1 = engine.handleKeyDown(0, 1005);
  assert.equal(st1?.judgement, 'purePerfect');
  assert.equal(resolutions.length, 0); // waiting for n2

  const st2 = engine.handleKeyDown(3, 1057); // +55ms = great (200) at OD8
  assert.equal(st2?.judgement, 'great');
  assert.equal(resolutions.length, 1);
  assert.equal(resolutions[0].combatJudgement, 'great');
  assert.equal(resolutions[0].composition, 'original');
  assert.equal(engine.chartCombo, 2);

  // Hit merged original + junk chord both within 300 window (±40ms at OD8) -> resolves as 'merged' & 'perfect'
  engine.handleKeyDown(1, 1510);
  engine.handleKeyDown(2, 1485);
  assert.equal(resolutions.length, 2);
  assert.equal(resolutions[1].combatJudgement, 'perfect');
  assert.equal(resolutions[1].composition, 'merged');

  // Original chart combo is 3 (junk n4 doesn't inflate original combo!)
  assert.equal(engine.chartCombo, 3);
  const bd = score.getBreakdown();
  assert.equal(bd.originalJudged, 3);
  assert.equal(bd.junkJudged, 1);
  assert.equal(bd.junkPerfect, 1);
});

Deno.test('JudgementEngine: hold note completion and early drop break (osu!mania 1.5x tail)', () => {
  const config = cloneBalanceConfig();
  const notes: Note[] = [
    { id: 'h1', lane: 0, timeMs: 1000, endMs: 1600, kind: 'hold', source: 'original' },
    { id: 'h2', lane: 1, timeMs: 2000, endMs: 2600, kind: 'hold', source: 'junk', packetId: 'p1' },
  ];

  let completed = 0;
  let broken = 0;
  const engine = new JudgementEngine(notes, config, {
    onHoldCompleted: () => completed++,
    onHoldBroken: () => broken++,
  });

  // Hit h1 cleanly and release within OD8 1.5x MAX/300 window (endMs - 20ms = 1580ms)
  engine.handleKeyDown(0, 1010);
  engine.handleKeyUp(0, 1580);
  assert.equal(completed, 1);
  assert.equal(broken, 0);
  assert.equal(engine.chartCombo, 2); // head + tail both add combo in osu!mania

  // Hit h2 cleanly, drop way too early at 2200ms -> hold break
  engine.handleKeyDown(1, 2005);
  engine.handleKeyUp(1, 2200);
  assert.equal(broken, 1);
});

Deno.test('ScoreEngine: Junk miss leaves Original Chart Score 100% intact and penalizes matchScore in leak_penalty', () => {
  const config = cloneBalanceConfig({ scoringMode: 'leak_penalty' });
  const notes: Note[] = [
    { id: 'o1', lane: 0, timeMs: 1000, endMs: null, kind: 'tap', source: 'original' },
    { id: 'j1', lane: 1, timeMs: 1200, endMs: null, kind: 'tap', source: 'junk', packetId: 'p1' },
  ];
  const score = new ScoreEngine(1, config);
  const j = new JudgementEngine(notes, config, {
    onNoteJudged: (s) => score.recordJudgement(s),
  });
  score.registerIncomingJunk(1);

  j.handleKeyDown(0, 1000);
  j.update(1500); // auto-miss j1

  const bd = score.getBreakdown();
  assert.equal(bd.chartScore, 100);
  assert.equal(bd.junkMiss, 1);
  assert.equal(bd.junkLeakagePct, config.scoring.leakPenaltyMissPct);
  assert.equal(bd.matchScore, 100 - config.scoring.leakPenaltyMissPct);
});

Deno.test('MatchEngine: original chart notes remain identical and unmutated across different match seeds', () => {
  for (const song of SONGS) {
    const m1 = new MatchEngine({
      song,
      matchSeed: 11111,
      p1: { label: 'P1' },
      p2: { label: 'P2' },
    });
    const m2 = new MatchEngine({
      song,
      matchSeed: 99999,
      p1: { label: 'P1' },
      p2: { label: 'P2' },
    });

    m1.step(0);
    m2.step(0);
    const snap1 = m1.getSnapshot().players[0].activeNotes.map((s) => s.note);
    const snap2 = m2.getSnapshot().players[0].activeNotes.map((s) => s.note);

    assert.equal(snap1.length, snap2.length);
    for (let i = 0; i < snap1.length; i++) {
      assert.equal(snap1[i].timeMs, snap2[i].timeMs);
      assert.equal(snap1[i].lane, snap2[i].lane);
      assert.equal(snap1[i].kind, snap2[i].kind);
      assert.equal(snap1[i].source, 'original');
    }
  }
});

Deno.test('JudgementEngine & MatchEngine: recentPopups tracks per-lane chord hits and handleInputDown returns popup', () => {
  const config = cloneBalanceConfig();
  const notes: Note[] = [
    { id: 'c1', lane: 0, timeMs: 1000, endMs: null, kind: 'tap', source: 'original' },
    { id: 'c2', lane: 3, timeMs: 1000, endMs: null, kind: 'tap', source: 'original' },
  ];
  const engine = new JudgementEngine(notes, config);
  engine.handleKeyDown(0, 1002);
  engine.handleKeyDown(3, 1008);

  const recent = engine.getRecentPopups(1050, 700);
  assert.equal(recent.length, 2);
  assert.equal(recent[0].lane, 0);
  assert.equal(recent[1].lane, 3);

  const song = SONGS[0];
  const m = new MatchEngine({
    song,
    matchSeed: 4242,
    p1: { label: 'P1' },
    p2: { label: 'P2' },
  });
  const first = song.notes[0];
  m.step(first.timeMs + 4);
  const popup = m.handleInputDown(0, first.lane, first.timeMs + 4);
  assert.ok(popup !== null);
  assert.equal(popup!.lane, first.lane);
  assert.equal(popup!.judgement, 'purePerfect');
  assert.equal(m.getSnapshot().players[0].recentPopups.length, 1);
});
