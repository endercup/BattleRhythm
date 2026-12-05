import assert from 'node:assert/strict';
import { cloneBalanceConfig } from '../src/config/balance.ts';
import { ChartAnalyzer } from '../src/core/chart_analyzer.ts';
import { DifficultyAnalyzer } from '../src/core/difficulty_analyzer.ts';
import { GeneratorValidator } from '../src/core/generator_validator.ts';
import { JunkGenerator } from '../src/core/junk_generator.ts';
import { SONGS } from '../src/songs/index.ts';
import type { AttackPacket, BurstTier } from '../src/core/types.ts';

function makeTestPacket(
  id: string,
  amount: number,
  tier: BurstTier,
  settleAtMs: number,
  seed: number,
  config = cloneBalanceConfig(),
): AttackPacket {
  return {
    id,
    sourcePlayer: 1,
    targetPlayer: 0,
    initialAmount: amount,
    remainingAmount: amount,
    tier,
    createdAtMs: settleAtMs - 2400,
    settleAtMs,
    earliestNoteMs: JunkGenerator.computeEarliestAllowedMs(settleAtMs, config),
    seed,
    status: 'pending',
    canceledAmount: 0,
    generatedJunkCount: 0,
    overflowAmount: 0,
  };
}

Deno.test('JunkGenerator: zero physical constraint violations across all 3 songs and all burst tiers', () => {
  const config = cloneBalanceConfig();

  for (const song of SONGS) {
    const grid = ChartAnalyzer.analyze(song, config);
    const merged = song.notes.map((n) => ({ ...n }));
    const earliestById = new Map<string, number>();

    const tiers: Array<[BurstTier, number, number]> = [
      ['skirmish', 4, grid.firstNoteMs + 6000],
      ['assault', 9, grid.firstNoteMs + 16000],
      ['overdrive', 15, grid.firstNoteMs + 28000],
      ['overdrive', 16, grid.firstNoteMs + 42000],
    ];

    for (let i = 0; i < tiers.length; i++) {
      const [tier, amount, settleAt] = tiers[i];
      if (settleAt > grid.attackCutoffMs) continue;

      const pkt = makeTestPacket(`pkt_${song.id}_${i}`, amount, tier, settleAt, 700 + i * 31, config);
      earliestById.set(pkt.id, pkt.earliestNoteMs);

      const out = JunkGenerator.generateForPacket(pkt, merged, grid, config);
      assert.ok(out.notes.length > 0, `Expected Junk notes for ${song.id} ${tier}`);
      merged.push(...out.notes);
      merged.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    }

    const audit = GeneratorValidator.auditMergedChart(merged, grid, config, earliestById);
    assert.equal(
      audit.violations.length,
      0,
      `Audit violations on ${song.id}:\n${audit.violations.join('\n')}`,
    );
  }
});

Deno.test('JunkGenerator: deterministic output for identical seed and bounded difficulty variance across seeds', () => {
  const config = cloneBalanceConfig();
  const song = SONGS[1]; // Cyber Overdrive
  const grid = ChartAnalyzer.analyze(song, config);
  const settleAt = grid.firstNoteMs + 18000;

  const pktA = makeTestPacket('det_a', 12, 'overdrive', settleAt, 12345, config);
  const pktB = makeTestPacket('det_b', 12, 'overdrive', settleAt, 12345, config);

  const outA = JunkGenerator.generateForPacket(pktA, song.notes, grid, config);
  const outB = JunkGenerator.generateForPacket(pktB, song.notes, grid, config);

  assert.equal(outA.notes.length, outB.notes.length);
  for (let i = 0; i < outA.notes.length; i++) {
    assert.equal(outA.notes[i].lane, outB.notes[i].lane);
    assert.equal(outA.notes[i].timeMs, outB.notes[i].timeMs);
    assert.equal(outA.notes[i].kind, outB.notes[i].kind);
  }

  // Check peak difficulty consistency across 10 different seeds
  const peakDiffs: number[] = [];
  for (let s = 1; s <= 10; s++) {
    const pkt = makeTestPacket(`var_${s}`, 10, 'assault', settleAt, 5000 + s * 97, config);
    const out = JunkGenerator.generateForPacket(pkt, song.notes, grid, config);
    const combined = song.notes.concat(out.notes).sort((a, b) => a.timeMs - b.timeMs);
    const peak = DifficultyAnalyzer.computePeakMetrics(
      combined.filter((n) => n.timeMs >= settleAt && n.timeMs <= settleAt + 7000),
      config,
    );
    peakDiffs.push(peak.peakDifficulty);
  }
  const minD = Math.min(...peakDiffs);
  const maxD = Math.max(...peakDiffs);
  assert.ok(maxD - minD < 6.0, `Difficulty variance too wide: ${minD.toFixed(2)}..${maxD.toFixed(2)}`);
});
