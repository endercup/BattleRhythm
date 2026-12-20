import assert from 'node:assert/strict';
import type { CombatEffect } from '../src/core/types.ts';
import {
  ATTACK_FLIGHT_MS,
  CombatImpactManager,
  computeBoltTrajectory,
} from '../src/web/combat_impact.ts';

Deno.test('combat_impact: launch recoil precedes flight and ka-la impact triggers knockback + shake at +210ms', () => {
  const mgr = new CombatImpactManager();
  const effects: CombatEffect[] = [
    {
      id: 1,
      type: 'attack_sent',
      playerIndex: 0, // Left 1P attacks Right 2P
      amount: 12,
      tier: 'overdrive',
      timeMs: 1000,
    },
  ];

  // During early flight (t = 1040ms): attacker recoils left (-), defender unmoved, no screen shake yet
  const p0Early = mgr.getPlayerKinematics(0, effects, 1040, true, 100);
  const p1Early = mgr.getPlayerKinematics(1, effects, 1040, false, 100);
  const shakeEarly = mgr.getScreenShake(effects, 1040, 100);

  assert.ok(p0Early.offsetX < -0.5, `Expected Left 1P launch recoil < 0, got ${p0Early.offsetX}`);
  assert.equal(p1Early.offsetX, 0);
  assert.equal(shakeEarly.x, 0);
  assert.equal(shakeEarly.y, 0);

  // Immediately upon collision (t = 1000 + ATTACK_FLIGHT_MS + 4ms): defender slammed right (+), screen shakes!
  const hitTime = 1000 + ATTACK_FLIGHT_MS + 4;
  const p1RivalHit = mgr.getPlayerKinematics(1, effects, hitTime, false, 100);
  const p1YouHit = mgr.getPlayerKinematics(1, effects, hitTime, true, 100);
  const shakeHit = mgr.getScreenShake(effects, hitTime, 100);

  assert.ok(p1RivalHit.offsetX > 6, `Expected strong rightward knockback on Rival, got ${p1RivalHit.offsetX}`);
  assert.ok(p1YouHit.offsetX > 2 && p1YouHit.offsetX < p1RivalHit.offsetX, 'Expected gentler capped knockback on YOU');
  assert.equal(p1RivalHit.hitFromSide, 'left');
  assert.ok(p1RivalHit.wallFlashAlpha > 0.8);
  assert.ok(p1RivalHit.inBadgeScale > 1.15);
  assert.ok(Math.abs(shakeHit.x) > 1.5, `Expected crisp screen shake on impact, got ${shakeHit.x}`);

  // After full decay (t = 1700ms): completely settled back to 0
  const p1After = mgr.getPlayerKinematics(1, effects, 1700, false, 100);
  const shakeAfter = mgr.getScreenShake(effects, 1700, 100);
  assert.equal(p1After.offsetX, 0);
  assert.equal(shakeAfter.x, 0);
  assert.equal(shakeAfter.y, 0);
});

Deno.test('combat_impact: intensityPct = 0 cleanly disables shake and board knockback', () => {
  const mgr = new CombatImpactManager();
  const effects: CombatEffect[] = [
    { id: 2, type: 'attack_sent', playerIndex: 1, amount: 9, tier: 'assault', timeMs: 2000 },
  ];
  const hitTime = 2000 + ATTACK_FLIGHT_MS + 5;
  const kin = mgr.getPlayerKinematics(0, effects, hitTime, true, 0);
  const shake = mgr.getScreenShake(effects, hitTime, 0);

  assert.equal(kin.offsetX, 0);
  assert.equal(kin.offsetY, 0);
  assert.equal(shake.x, 0);
  assert.equal(shake.y, 0);
});

Deno.test('combat_impact: attack bolt trajectories deterministically randomize across upper and lower zones', () => {
  const geom = {
    leftAttachX: 360,
    rightAttachX: 640,
    towerCenterX: 500,
    midY: 320,
    leftInY: 160,
    rightInY: 160,
    playTop: 60,
    playH: 540,
  };

  let upperCount = 0;
  let lowerCount = 0;
  const uniqueYEnds = new Set<number>();

  for (let efId = 1; efId <= 16; efId++) {
    const boltCount = efId % 3 === 0 ? 6 : efId % 2 === 0 ? 4 : 2;
    for (let b = 0; b < boltCount; b++) {
      const traj = computeBoltTrajectory(efId, b, boltCount, geom.leftAttachX, geom.rightAttachX, geom);
      // Determinism check (replay/pause safe)
      const again = computeBoltTrajectory(efId, b, boltCount, geom.leftAttachX, geom.rightAttachX, geom);
      assert.deepEqual(traj, again);

      if (traj.yEnd < geom.midY - 30 && traj.ctrlY < geom.midY - 40) upperCount++;
      if (traj.yEnd > geom.midY + 30 && traj.ctrlY > geom.midY + 40) lowerCount++;
      uniqueYEnds.add(Math.round(traj.yEnd));
    }
  }

  assert.ok(upperCount >= 12, `Expected substantial upper-band bolts, got ${upperCount}`);
  assert.ok(lowerCount >= 12, `Expected substantial lower-band bolts, got ${lowerCount}`);
  assert.ok(uniqueYEnds.size >= 24, `Expected randomized landing heights, got ${uniqueYEnds.size} unique`);
});
