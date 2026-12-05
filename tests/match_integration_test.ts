import assert from 'node:assert/strict';
import { BOT_PROFILES } from '../src/config/balance.ts';
import { MatchEngine } from '../src/core/match_engine.ts';
import { runReplay } from '../src/core/replay.ts';
import { SONGS } from '../src/songs/index.ts';

Deno.test('MatchEngine: full 1v1 Bot vs Bot across all 3 songs yields 0 audit violations and deterministic replay', () => {
  for (let i = 0; i < SONGS.length; i++) {
    const song = SONGS[i];
    const engine = new MatchEngine({
      song,
      matchSeed: 2026 + i * 17,
      p1: { label: 'Ace P1', botProfile: BOT_PROFILES.ace },
      p2: { label: 'Club P2', botProfile: BOT_PROFILES.club },
      config: { scoringMode: 'leak_penalty', fireMode: 'manual' },
      recordReplay: true,
    });

    const result = engine.runToCompletion(10);
    assert.equal(
      result.telemetry.auditViolations,
      0,
      `Audit violations in ${song.id}: ${result.telemetry.auditDetails.join('; ')}`,
    );
    assert.ok(result.telemetry.players[0].totalAPSent > 0, 'P1 should send attacks');
    assert.ok(result.telemetry.players[1].totalJunkSpawned > 0, 'P2 should receive Junk');

    // Replay verification
    const replay = engine.exportReplay();
    const replayed = runReplay(replay, 10);
    assert.equal(replayed.winner, result.winner);
    assert.ok(
      Math.abs(replayed.scores[0].matchScore - result.scores[0].matchScore) < 1e-6,
      'Replay P1 matchScore mismatch',
    );
    assert.ok(
      Math.abs(replayed.scores[1].matchScore - result.scores[1].matchScore) < 1e-6,
      'Replay P2 matchScore mismatch',
    );
    assert.equal(
      replayed.telemetry.players[1].totalJunkSpawned,
      result.telemetry.players[1].totalJunkSpawned,
    );
  }
});

Deno.test('MatchEngine: ignoring Junk under leak_penalty strictly hurts score vs defending Junk', () => {
  const song = SONGS[0];
  const aceNormal = { ...BOT_PROFILES.ace, missBaseRate: 0, ignoreJunkRate: 0, fireStrategy: 'burst' as const };
  const aceIgnoreJunk = { ...BOT_PROFILES.ace, missBaseRate: 0, ignoreJunkRate: 1.0, fireStrategy: 'dribble' as const };

  const match = new MatchEngine({
    song,
    matchSeed: 8888,
    p1: { label: 'Normal Ace', botProfile: aceNormal },
    p2: { label: 'Ignore-Junk Ace', botProfile: aceIgnoreJunk },
    config: { scoringMode: 'leak_penalty', fireMode: 'manual' },
  });

  const res = match.runToCompletion(10);
  assert.ok(
    res.scores[1].junkReceived > 0,
    `Expected P2 to receive Junk, got ${res.scores[1].junkReceived}`,
  );
  assert.equal(res.winner, 0, 'Normal player should beat Junk-ignoring player under leak_penalty');
  assert.ok(
    res.scores[1].junkLeakagePct >= 0.5,
    `Ignore-junk leakage should be >= 0.5%, got ${res.scores[1].junkLeakagePct}`,
  );
  assert.ok(
    res.scores[0].matchScore > res.scores[1].matchScore,
    'Normal Ace matchScore must beat Ignore-Junk Ace',
  );
});
