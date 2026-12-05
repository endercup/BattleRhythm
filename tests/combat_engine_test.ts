import assert from 'node:assert/strict';
import { cloneBalanceConfig } from '../src/config/balance.ts';
import { ChartAnalyzer } from '../src/core/chart_analyzer.ts';
import { CombatEngine } from '../src/core/combat_engine.ts';
import { SONGS } from '../src/songs/index.ts';

Deno.test('CombatEngine: continuous banking avoids drop-to-cash-out trap and preserves banked AP', () => {
  const config = cloneBalanceConfig();
  const grid = ChartAnalyzer.analyze(SONGS[0], config);
  const combat = new CombatEngine(0, grid, config, 42);

  // Feed consecutive perfect original beat points until >= 2 AP banked
  for (let i = 0; i < 12; i++) {
    combat.onBeatPointResolved('perfect', 'original');
  }
  const bankedBeforeGreat = combat.attackBank;
  const chargeBeforeGreat = combat.attackCharge;
  assert.ok(bankedBeforeGreat >= 2, `Expected >= 2 AP banked, got ${bankedBeforeGreat}`);

  // Great resets streak, preserves both attackBank AND attackCharge
  combat.onBeatPointResolved('great', 'original');
  assert.equal(combat.combatStreak, 0);
  assert.equal(combat.attackBank, bankedBeforeGreat);
  assert.equal(combat.attackCharge, chargeBeforeGreat);

  // Miss resets streak and fractional charge, but NEVER destroys banked AP
  combat.onBeatPointResolved('miss', 'original');
  assert.equal(combat.combatStreak, 0);
  assert.equal(combat.attackCharge, 0);
  assert.equal(combat.attackBank, bankedBeforeGreat);
});

Deno.test('CombatEngine: FIFO cancellation, residual counter-attack, and beat-quantized delay bounds', () => {
  const config = cloneBalanceConfig();
  const grid = ChartAnalyzer.analyze(SONGS[0], config);
  const p0 = new CombatEngine(0, grid, config, 99);
  const p1 = new CombatEngine(1, grid, config, 99);

  // Give P1 10 AP (assault tier -> 10 + assaultLaunchBonusAP = 12), fire at t = 10000ms -> enters P0 queue
  p1.attackBank = 10;
  const out1 = p1.fire(10000);
  assert.equal(out1.fired, true);
  assert.ok(out1.sentPacket !== null);
  const pkt1 = out1.sentPacket!;
  assert.equal(pkt1.initialAmount, 10 + config.combat.assaultLaunchBonusAP);
  assert.ok(
    pkt1.settleAtMs >= 10000 + config.combat.minDelayMs &&
      pkt1.settleAtMs <= 10000 + config.combat.maxDelayMs,
  );
  p0.enqueueIncoming(pkt1);

  // Give P0 4 AP -> partial cancel (leaves 8 AP pending on pkt1, sends nothing)
  p0.attackBank = 4;
  const def1 = p0.fire(10500);
  assert.equal(def1.fired, true);
  assert.equal(def1.canceledAmount, 4);
  assert.equal(def1.sentPacket, null);
  assert.equal(p0.getPendingIncomingTotal(), 8);

  // Give P0 11 AP later (past 900ms cooldown) -> cancels remaining 8 AP and sends 3 AP counter!
  p0.attackBank = 11;
  const def2 = p0.fire(11600);
  assert.equal(def2.fired, true);
  assert.equal(def2.canceledAmount, 8);
  assert.equal(p0.getPendingIncomingTotal(), 0);
  assert.equal(pkt1.status, 'canceled');
  assert.ok(def2.sentPacket !== null);
  assert.equal(def2.sentPacket!.initialAmount, 3);
});

Deno.test('CombatEngine: song-end cutoff blocks late attacks and loop rebound gain < 1.0 on all songs', () => {
  const config = cloneBalanceConfig();
  for (const song of SONGS) {
    const grid = ChartAnalyzer.analyze(song, config);
    const combat = new CombatEngine(0, grid, config, 123);

    // Loop rebound strictly < 1.0 (damped feedback)
    const rebound = combat.computeMaxLoopReboundPerAP();
    assert.ok(
      rebound < 0.65,
      `Song ${song.id} rebound gain too high: ${rebound.toFixed(3)}`,
    );

    // Fire past attackCutoffMs is rejected
    combat.attackBank = 12;
    const late = combat.fire(grid.attackCutoffMs + 10);
    assert.equal(late.fired, false);
    assert.equal(late.reason, 'past_cutoff');
  }
});
