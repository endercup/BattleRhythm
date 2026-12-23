import assert from 'node:assert/strict';
import { BOT_PROFILES } from '../src/config/balance.ts';
import { MatchEngine } from '../src/core/match_engine.ts';
import { computeOsuManiaTimingWindows } from '../src/core/osu_judgement.ts';
import { parseOsuFile } from '../src/core/osu_parser.ts';
import { runReplay } from '../src/core/replay.ts';
import {
  clampPlaybackRate,
  computeErrorHistogram,
  computeSoloClearLamp,
  computeSoloGrade,
} from '../src/core/solo_grade.ts';
import type { ScoreBreakdown } from '../src/core/types.ts';
import { SONGS } from '../src/songs/index.ts';
import {
  computeClockResumeParams,
  computeClockSongTimeMs,
} from '../src/web/audio_clock.ts';
import {
  type StorageLike,
  getBestSoloRecordForSong,
  getSoloRecord,
  recordSoloRun,
} from '../src/web/solo_scores.ts';
import { computeSongPreviewStartMs } from '../src/web/song_preview.ts';

function makeScore(overrides: Partial<ScoreBreakdown>): ScoreBreakdown {
  return {
    originalTotal: 100,
    originalJudged: 100,
    originalPurePerfect: 90,
    originalPerfect: 100,
    originalGreat: 0,
    originalGood: 0,
    originalMeh: 0,
    originalMiss: 0,
    junkReceived: 0,
    junkJudged: 0,
    junkPurePerfect: 0,
    junkPerfect: 0,
    junkGreat: 0,
    junkGood: 0,
    junkMeh: 0,
    junkMiss: 0,
    chartScore: 100,
    exPrecision: 90,
    junkLeakagePct: 0,
    junkBonusPct: 0,
    matchScore: 100,
    meanAbsErrorMs: 8,
    meanSignedErrorMs: -2,
    stdDevErrorMs: 9,
    unstableRate: 90,
    ...overrides,
  };
}

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

Deno.test('solo_grade: computes SS/S/A/B/C/D grades and AP/FC/CLEAR lamps accurately', () => {
  assert.equal(computeSoloGrade(makeScore({ chartScore: 100, originalMiss: 0 })), 'SS');
  assert.equal(computeSoloClearLamp(makeScore({ chartScore: 100, originalMiss: 0 })), 'AP');

  const fcS = makeScore({ chartScore: 96.4, originalGreat: 5, originalMiss: 0 });
  assert.equal(computeSoloGrade(fcS), 'S');
  assert.equal(computeSoloClearLamp(fcS), 'FC');

  const clearA = makeScore({ chartScore: 91.2, originalMiss: 2 });
  assert.equal(computeSoloGrade(clearA), 'A');
  assert.equal(computeSoloClearLamp(clearA), 'CLEAR');

  assert.equal(computeSoloGrade(makeScore({ chartScore: 84.0, originalMiss: 6 })), 'B');
  assert.equal(computeSoloGrade(makeScore({ chartScore: 73.5, originalMiss: 12 })), 'C');
  assert.equal(computeSoloGrade(makeScore({ chartScore: 62.0, originalMiss: 25 })), 'D');

  assert.equal(clampPlaybackRate(0.5), 0.75);
  assert.equal(clampPlaybackRate(1.5), 1.25);
  assert.equal(clampPlaybackRate(1.15), 1.15);
});

Deno.test('solo_grade: computeErrorHistogram calculates mean, UR, split, and offset suggestion', () => {
  const timing = computeOsuManiaTimingWindows(8);
  const lateSamples = [10, 12, 14, 11, 9, 13, 12, 15, 10, 14, 11, 13];
  const hist = computeErrorHistogram(lateSamples, timing, 5);

  assert.equal(hist.sampleCount, lateSamples.length);
  assert.ok(Math.abs(hist.meanMs - 12) < 0.01);
  assert.ok(hist.unstableRate > 0);
  assert.equal(hist.latePct, 100);
  assert.equal(hist.earlyPct, 0);
  assert.equal(hist.suggestedOffsetDeltaMs, 12);

  // Small sample count or near-zero mean should NOT suggest an offset change
  const centeredSamples = [-2, -1, 0, 1, 2, -1, 1, 0, -2, 2, 1, -1];
  const centered = computeErrorHistogram(centeredSamples, timing, 5);
  assert.equal(centered.suggestedOffsetDeltaMs, null);
});

Deno.test('MatchEngine solo mode: disables Junk/fire, scales timing by playbackRate, and replays deterministically', () => {
  const song = SONGS[0];
  for (const rate of [0.75, 1.0, 1.25]) {
    const engine = new MatchEngine({
      song,
      matchSeed: 4242,
      mode: 'solo',
      playbackRate: rate,
      p1: { label: 'Solo Auto', botProfile: BOT_PROFILES.ace },
      p2: { label: '—' },
      recordReplay: true,
    });

    assert.equal(engine.triggerFire(0, 1000), false, 'Solo mode must disable attack firing');
    const dbgPkt = engine.injectDebugAttack(0, 10, 1000);
    assert.equal(dbgPkt.status, 'canceled', 'Solo mode must not enqueue debug Junk');

    const result = engine.runToCompletion(10);
    assert.equal(result.telemetry.mode, 'solo');
    assert.equal(result.telemetry.playbackRate, rate);
    assert.equal(result.telemetry.auditViolations, 0);
    assert.equal(result.scores[0].junkReceived, 0);
    assert.ok((result.hitErrors?.[0].length ?? 0) > 20, 'Hit errors should be collected');
    assert.ok(result.scores[0].chartScore > 70, `Expected solid solo accuracy at ${rate}x`);

    const replay = engine.exportReplay();
    assert.equal(replay.mode, 'solo');
    assert.equal(replay.playbackRate, rate);

    const replayed = runReplay(replay, 10);
    assert.ok(
      Math.abs(replayed.scores[0].chartScore - result.scores[0].chartScore) < 1e-6,
      `Solo replay chartScore mismatch at ${rate}x`,
    );
    assert.ok(
      Math.abs(replayed.scores[0].unstableRate - result.scores[0].unstableRate) < 1e-6,
      `Solo replay UR mismatch at ${rate}x`,
    );
    assert.deepEqual(replayed.hitErrors?.[0], result.hitErrors?.[0]);
  }
});

Deno.test('MatchEngine solo mode: converts song-timeline hit deltas into real-ms timing windows', () => {
  const song = SONGS[0];
  const firstNote = song.notes[0];
  const rate = 1.25;
  const engine = new MatchEngine({
    song,
    matchSeed: 99,
    mode: 'solo',
    playbackRate: rate,
    p1: { label: 'Player 1' },
    p2: { label: '—' },
    recordReplay: false,
  });

  // +10ms in real time corresponds to +12.5ms in song timeline at 1.25x
  const popup = engine.handleInputDown(0, firstNote.lane, firstNote.timeMs + 10 * rate);
  assert.ok(popup !== null);
  assert.equal(popup.judgement, 'purePerfect');
  assert.ok(popup.hitErrorMs !== null && Math.abs(popup.hitErrorMs - 10) < 0.01);
});

Deno.test('AudioClock pure rate math: zero-drift songTime and pause/resume continuity at 0.75x and 1.25x', () => {
  for (const rate of [0.75, 1.0, 1.25]) {
    const latencySec = 0.012;
    const userOffsetMs = 15;
    const pausedAtSongMs = 18500;
    const resumeNowSec = 42.3;

    const resume = computeClockResumeParams(
      resumeNowSec,
      pausedAtSongMs,
      latencySec,
      userOffsetMs,
      rate,
    );
    const immediateSongMs = computeClockSongTimeMs(
      resumeNowSec,
      resume.anchorCtxSec,
      latencySec,
      userOffsetMs,
      rate,
    );
    assert.ok(
      Math.abs(immediateSongMs - pausedAtSongMs) < 1e-6,
      `Resume discontinuity at ${rate}x: got ${immediateSongMs}`,
    );

    const afterOneRealSec = computeClockSongTimeMs(
      resumeNowSec + 1.0,
      resume.anchorCtxSec,
      latencySec,
      userOffsetMs,
      rate,
    );
    assert.ok(
      Math.abs(afterOneRealSec - (pausedAtSongMs + 1000 * rate)) < 1e-6,
      `Playback progression mismatch at ${rate}x`,
    );

    // Negative lead-in pause/resume continuity
    const leadResume = computeClockResumeParams(resumeNowSec, -1200, latencySec, userOffsetMs, rate);
    assert.equal(leadResume.bufferOffsetSec, 0);
    const immediateLeadMs = computeClockSongTimeMs(
      resumeNowSec,
      leadResume.anchorCtxSec,
      latencySec,
      userOffsetMs,
      rate,
    );
    assert.ok(Math.abs(immediateLeadMs - -1200) < 1e-6);
  }
});

Deno.test('solo_scores: persists per-rate PBs, ignores Auto-Play/Replay, and prefers 1.00x headline PB', () => {
  const storage = makeMemoryStorage();

  // Auto-Play must not save
  const autoOut = recordSoloRun({
    songId: 'neon_pulse',
    rate: 1.0,
    score: makeScore({ chartScore: 99.9, exPrecision: 98 }),
    maxCombo: 200,
    isAutoPlay: true,
  }, storage);
  assert.equal(autoOut.isNewBest, false);
  assert.equal(getSoloRecord('neon_pulse', 1.0, storage), null);

  // First real run at 1.25x saves
  const r1 = recordSoloRun({
    songId: 'neon_pulse',
    rate: 1.25,
    score: makeScore({ chartScore: 94.5, originalMiss: 2 }),
    maxCombo: 140,
  }, storage);
  assert.equal(r1.isNewBest, true);
  assert.equal(r1.record.grade, 'A');
  assert.equal(getBestSoloRecordForSong('neon_pulse', storage)?.rate, 1.25);

  // Lower score at 1.25x does not overwrite
  const r2 = recordSoloRun({
    songId: 'neon_pulse',
    rate: 1.25,
    score: makeScore({ chartScore: 91.0, originalMiss: 4 }),
    maxCombo: 100,
  }, storage);
  assert.equal(r2.isNewBest, false);
  assert.equal(getSoloRecord('neon_pulse', 1.25, storage)?.accuracy, 94.5);

  // Run at 1.00x becomes the headline PB for song cards
  const r3 = recordSoloRun({
    songId: 'neon_pulse',
    rate: 1.0,
    score: makeScore({ chartScore: 97.2, originalGreat: 4, originalMiss: 0 }),
    maxCombo: 220,
  }, storage);
  assert.equal(r3.isNewBest, true);
  assert.equal(r3.record.clearLamp, 'FC');
  assert.equal(getBestSoloRecordForSong('neon_pulse', storage)?.rate, 1.0);
  assert.equal(getBestSoloRecordForSong('neon_pulse', storage)?.grade, 'S');
});

Deno.test('osu_parser & song_preview: parses PreviewTime and computes valid highlight start offsets', () => {
  const sampleOsu = `osu file format v14
[General]
AudioFilename: audio.mp3
PreviewTime: 42500
Mode: 3
[Metadata]
Title: Preview Test
Artist: Synth
Version: 4K Normal
[Difficulty]
CircleSize: 4
OverallDifficulty: 7
[TimingPoints]
0,500,4,2,1,100,1,0
[HitObjects]
64,192,1000,1,0,0:0:0:0:
192,192,60000,1,0,0:0:0:0:
`;
  const parsed = parseOsuFile(sampleOsu, { packId: 'p1', fileName: 'test.osu' });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.song.previewTimeMs, 42500);
    assert.equal(computeSongPreviewStartMs(parsed.song), 42500);
  }

  // Built-in songs also resolve a positive preview highlight offset within bounds
  for (const s of SONGS) {
    const startMs = computeSongPreviewStartMs(s);
    assert.ok(startMs >= 0 && startMs <= Math.max(0, s.durationMs - 4000));
  }
});
