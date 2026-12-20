import type { BurstTier, CombatEffect, MatchSnapshot } from '../core/types.ts';
import { drawDiamond } from './atomic_painters.ts';
import { type Locale, t } from './i18n.ts';
import { MASTER_THEME_TOKENS } from './visual_theme.ts';

/**
 * Fixed visual & audio flight time (ms) from attack launch until the first
 * arcing prism bolt slams into the target highway wall ("KA-LA!" impact).
 */
export const ATTACK_FLIGHT_MS = 210;

const C = MASTER_THEME_TOKENS.colors;
const FONT_MONO = MASTER_THEME_TOKENS.fontMono;

export interface PlayerKinematics {
  offsetX: number;
  offsetY: number;
  wallFlashAlpha: number;
  hitFromSide: 'left' | 'right' | null;
  inBadgeScale: number;
}

export interface ScreenShakeState {
  x: number;
  y: number;
  clashFlash: number;
}

export interface ArenaImpactGeometry {
  leftAttachX: number;
  rightAttachX: number;
  towerCenterX: number;
  midY: number;
  leftInY: number;
  rightInY: number;
  playTop?: number;
  playH?: number;
}

export interface BoltTrajectory {
  yStart: number;
  yEnd: number;
  ctrlX: number;
  ctrlY: number;
  band: 'upper' | 'lower';
}

interface TierSpec {
  bolts: number;
  staggerMs: number;
  rivalKnockPx: number;
  youKnockPx: number;
  recoilPx: number;
  shakePx: number;
  shakeDurMs: number;
  shards: number;
}

const TIER_SPECS: Record<BurstTier, TierSpec> = {
  skirmish: {
    bolts: 2,
    staggerMs: 18,
    rivalKnockPx: 8.5,
    youKnockPx: 4.0,
    recoilPx: 3.0,
    shakePx: 2.2,
    shakeDurMs: 135,
    shards: 10,
  },
  assault: {
    bolts: 4,
    staggerMs: 16,
    rivalKnockPx: 11.5,
    youKnockPx: 5.5,
    recoilPx: 4.2,
    shakePx: 4.0,
    shakeDurMs: 175,
    shards: 16,
  },
  overdrive: {
    bolts: 6,
    staggerMs: 15,
    rivalKnockPx: 15.0,
    youKnockPx: 7.0,
    recoilPx: 5.5,
    shakePx: 6.2,
    shakeDurMs: 225,
    shards: 22,
  },
};

function tierSpec(tier?: BurstTier): TierSpec {
  return TIER_SPECS[tier ?? 'skirmish'];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Deterministic pseudo-random in [0, 1) keyed by effect ID & index (pause/replay safe). */
function detRand(seedA: number, seedB: number): number {
  let h = (Math.imul(seedA ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(seedB + 1, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Deterministically computes a randomized upper/lower Bezier trajectory for each
 * attack bolt around `geom.midY` so consecutive attacks spread organically above
 * and below the center line while staying bit-exact on Pause & Replay.
 */
export function computeBoltTrajectory(
  efId: number,
  boltIndex: number,
  boltCount: number,
  x0: number,
  x1: number,
  geom: ArenaImpactGeometry,
): BoltTrajectory {
  const halfSpan = geom.playH !== undefined ? clamp(geom.playH * 0.36, 90, 210) : 155;
  const minY = geom.playTop !== undefined ? geom.playTop + 34 : geom.midY - halfSpan;
  const maxY = geom.playTop !== undefined && geom.playH !== undefined
    ? geom.playTop + geom.playH - 34
    : geom.midY + halfSpan;

  const basePolarity: -1 | 1 = efId % 2 === 0 ? 1 : -1;
  const primarySide: -1 | 1 = detRand(efId, 911) < 0.25 ? (-basePolarity as -1 | 1) : basePolarity;
  const modeRand = detRand(efId, 977);

  let side: -1 | 1 = primarySide;
  if (boltIndex > 0) {
    if (modeRand < 0.65) {
      side = detRand(efId, boltIndex * 19 + 3) < 0.8 ? primarySide : (-primarySide as -1 | 1);
    } else {
      side = (boltIndex % 2 === 0 ? primarySide : -primarySide) as -1 | 1;
    }
  }

  const slotFrac = boltCount > 1 ? boltIndex / (boltCount - 1) : 0.5;
  const startMag = clamp(
    (0.18 + slotFrac * 0.42 + detRand(efId, boltIndex * 17 + 5) * 0.32) * halfSpan,
    24,
    halfSpan * 0.94,
  );
  const endMag = clamp(
    (0.20 + (1 - slotFrac) * 0.36 + detRand(efId, boltIndex * 17 + 7) * 0.36) * halfSpan,
    26,
    halfSpan * 0.95,
  );
  const tilt = (detRand(efId, boltIndex * 17 + 9) - 0.5) * 0.22 * halfSpan;

  const yStart = clamp(geom.midY + side * startMag + tilt, minY, maxY);
  const yEnd = clamp(geom.midY + side * endMag - tilt * 0.5, minY, maxY);
  const arcLift = side * (32 + detRand(efId, boltIndex * 17 + 11) * 0.44 * halfSpan);
  const ctrlY = clamp((yStart + yEnd) / 2 + arcLift, minY - 22, maxY + 22);
  const ctrlX = x0 + (x1 - x0) * (0.40 + detRand(efId, boltIndex * 17 + 13) * 0.20);

  return {
    yStart,
    yEnd,
    ctrlX,
    ctrlY,
    band: side < 0 ? 'upper' : 'lower',
  };
}

/**
 * Deterministic Tetris-inspired Kinetic Attack Impact Engine.
 * Evaluates launch recoil, staggered quadratic-Bezier prism bolts,
 * directional target highway knockback, shrapnel bursts, IN-badge pop,
 * and crisp damped stage micro-vibration directly from MatchSnapshot.effects.
 */
export class CombatImpactManager {
  reset(): void {
    // Purely driven by MatchSnapshot.effects & timeMs so Pause & Replay stay bit-exact.
  }

  getPlayerKinematics(
    playerIndex: 0 | 1,
    effects: readonly CombatEffect[],
    timeMs: number,
    isYou: boolean,
    intensityPct: number,
  ): PlayerKinematics {
    const scale = clamp(intensityPct, 0, 150) / 100;
    if (scale <= 0) {
      return { offsetX: 0, offsetY: 0, wallFlashAlpha: 0, hitFromSide: null, inBadgeScale: 1 };
    }

    let offsetX = 0;
    let offsetY = 0;
    let wallFlashAlpha = 0;
    let hitFromSide: 'left' | 'right' | null = null;
    let inBadgeScale = 1;

    for (const ef of effects) {
      if (ef.type === 'attack_sent') {
        const spec = tierSpec(ef.tier);
        const age = timeMs - ef.timeMs;
        if (age < 0) continue;

        // 1. Attacker launch recoil (0..120ms): kicks away from rival and snaps back
        if (ef.playerIndex === playerIndex && age <= 120) {
          const p = age / 120;
          const recoilDir = playerIndex === 0 ? -1 : 1;
          const env = Math.sin(p * Math.PI) * Math.exp(-p * 2.8);
          offsetX += recoilDir * spec.recoilPx * env * scale;
        }

        // 2. Defender collision knockback (at t = +ATTACK_FLIGHT_MS, 0..195ms)
        if (ef.playerIndex !== playerIndex) {
          const hitAge = age - ATTACK_FLIGHT_MS;
          if (hitAge >= 0 && hitAge <= 220) {
            const p = hitAge / 220;
            // Blow direction: fromLeft -> push right (+1); fromRight -> push left (-1)
            const blowDir = ef.playerIndex === 0 ? 1 : -1;
            const maxKnock = isYou ? spec.youKnockPx : spec.rivalKnockPx;
            const spring = Math.cos(p * Math.PI * 2.6) * Math.exp(-p * 5.0);
            offsetX += blowDir * maxKnock * spring * scale;

            const flash = Math.max(0, 1 - hitAge / 170);
            if (flash > wallFlashAlpha) {
              wallFlashAlpha = flash;
              hitFromSide = ef.playerIndex === 0 ? 'left' : 'right';
            }

            const pop = hitAge < 150 ? 1 + 0.28 * Math.exp(-hitAge / 55) * scale : 1;
            if (pop > inBadgeScale) inBadgeScale = pop;
          }
        }
      } else if (ef.type === 'junk_spawned' && ef.playerIndex === playerIndex) {
        // 3. Garbage rack-lock downward thud when Junk notes materialize into lanes
        const age = timeMs - ef.timeMs;
        if (age >= 0 && age <= 135) {
          const p = age / 135;
          const thud = Math.cos(p * Math.PI * 2.2) * Math.exp(-p * 5.4);
          offsetY += (isYou ? 3.8 : 5.2) * thud * scale;
        }
      }
    }

    const capX = (isYou ? 7.5 : 16.0) * scale;
    const capY = 6.0 * scale;
    return {
      offsetX: clamp(offsetX, -capX, capX),
      offsetY: clamp(offsetY, -capY, capY),
      wallFlashAlpha: clamp(wallFlashAlpha, 0, 1),
      hitFromSide,
      inBadgeScale: clamp(inBadgeScale, 1, 1.32),
    };
  }

  getScreenShake(
    effects: readonly CombatEffect[],
    timeMs: number,
    intensityPct: number,
  ): ScreenShakeState {
    const scale = clamp(intensityPct, 0, 150) / 100;
    if (scale <= 0) return { x: 0, y: 0, clashFlash: 0 };

    let sx = 0;
    let sy = 0;
    let clashFlash = 0;

    for (const ef of effects) {
      if (ef.type === 'attack_sent') {
        const spec = tierSpec(ef.tier);
        const hitAge = timeMs - (ef.timeMs + ATTACK_FLIGHT_MS);
        if (hitAge >= 0 && hitAge <= spec.shakeDurMs) {
          const p = hitAge / spec.shakeDurMs;
          const decay = Math.exp(-p * 4.6);
          const dir = ef.playerIndex === 0 ? 1 : -1;
          const tSec = hitAge / 1000;
          // Crisp initial directional jolt + high-frequency mechanical rattle (~43Hz)
          sx += dir * spec.shakePx * decay * Math.cos(2 * Math.PI * 43 * tSec) * scale;
          sy += spec.shakePx * 0.52 * decay * Math.sin(2 * Math.PI * 37 * tSec + ef.id) * scale;
          const cf = Math.max(0, 1 - hitAge / 120) * (ef.tier === 'overdrive' ? 1 : 0.55);
          if (cf > clashFlash) clashFlash = cf;
        }
      } else if (ef.type === 'attack_canceled') {
        const age = timeMs - (ef.timeMs + 45);
        if (age >= 0 && age <= 140) {
          const p = age / 140;
          const decay = Math.exp(-p * 5.0);
          const tSec = age / 1000;
          sx += 2.6 * decay * Math.sin(2 * Math.PI * 48 * tSec) * scale;
          sy += 1.1 * decay * Math.cos(2 * Math.PI * 39 * tSec) * scale;
          const cf = Math.max(0, 1 - age / 130) * 0.85;
          if (cf > clashFlash) clashFlash = cf;
        }
      } else if (ef.type === 'junk_spawned') {
        const age = timeMs - ef.timeMs;
        if (age >= 0 && age <= 120) {
          const p = age / 120;
          const decay = Math.exp(-p * 5.2);
          const tSec = age / 1000;
          sy += 2.2 * decay * Math.cos(2 * Math.PI * 41 * tSec) * scale;
        }
      }
    }

    const maxShake = 7.5 * scale;
    return {
      x: clamp(sx, -maxShake, maxShake),
      y: clamp(sy, -maxShake * 0.8, maxShake * 0.8),
      clashFlash: clamp(clashFlash, 0, 1),
    };
  }

  renderProjectilesAndImpacts(
    ctx: CanvasRenderingContext2D,
    snapshot: MatchSnapshot,
    geom: ArenaImpactGeometry,
    locale: Locale,
  ): void {
    const timeMs = snapshot.timeMs;

    for (const ef of snapshot.effects) {
      const age = timeMs - ef.timeMs;
      if (age < 0 || age > 1050) continue;

      if (ef.type === 'attack_canceled') {
        this.drawCancelClash(ctx, ef, age, geom, locale);
      } else if (ef.type === 'attack_sent') {
        this.drawAttackVolleyAndImpact(ctx, ef, age, geom);
      }
    }
  }

  private drawCancelClash(
    ctx: CanvasRenderingContext2D,
    ef: CombatEffect,
    age: number,
    geom: ArenaImpactGeometry,
    locale: Locale,
  ): void {
    if (age > 780) return;
    const p = age / 780;
    const inv = 1 - p;
    const cx = geom.towerCenterX;
    const cy = geom.midY;

    ctx.save();
    ctx.globalAlpha = inv;
    // Dual opposing shockwave rings + Volt diamond parry flash
    ctx.strokeStyle = C.volt;
    ctx.lineWidth = 2.8 * inv + 0.8;
    drawDiamond(ctx, cx, cy, 14 + p * 54, false, true);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6 * inv;
    drawDiamond(ctx, cx, cy, 8 + p * 34, false, true);

    // Parry spark rays
    if (age < 260) {
      const sp = age / 260;
      ctx.strokeStyle = C.volt;
      ctx.lineWidth = 2 * (1 - sp);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + 0.3;
        const r0 = 10 + sp * 18;
        const r1 = 22 + sp * 46;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
    }

    ctx.font = `900 12px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.volt;
    ctx.fillText(
      t(locale, 'hud_shield_cancel', { amount: ef.amount }),
      cx,
      cy - 22 - p * 22,
    );
    ctx.restore();
  }

  private drawAttackVolleyAndImpact(
    ctx: CanvasRenderingContext2D,
    ef: CombatEffect,
    age: number,
    geom: ArenaImpactGeometry,
  ): void {
    const spec = tierSpec(ef.tier);
    const fromLeft = ef.playerIndex === 0;
    const x0 = fromLeft ? geom.leftAttachX : geom.rightAttachX;
    const x1 = fromLeft ? geom.rightAttachX : geom.leftAttachX;
    const mainCol = fromLeft ? C.blue1P : C.red2P;
    const accentCol = ef.tier === 'overdrive' ? C.volt : '#ffffff';
    const leadBolt = computeBoltTrajectory(ef.id, 0, spec.bolts, x0, x1, geom);
    const minImpactY = geom.playTop !== undefined ? geom.playTop + 34 : geom.midY - 155;

    ctx.save();

    // 1. Launch Muzzle Flash at Attacker Edge (0..120ms)
    if (age <= 120) {
      const mp = age / 120;
      ctx.globalAlpha = 1 - mp;
      ctx.fillStyle = mainCol;
      drawDiamond(ctx, x0, leadBolt.yStart, 10 + mp * 18, false, true);
      ctx.fillStyle = '#ffffff';
      drawDiamond(ctx, x0, leadBolt.yStart, 6 * (1 - mp), true, false);
    }

    // 2. Staggered Multi-Bolt Arcing Prism Projectiles (0 -> ATTACK_FLIGHT_MS)
    for (let b = 0; b < spec.bolts; b++) {
      const bDelay = b * spec.staggerMs;
      const bAge = age - bDelay;
      if (bAge < 0 || bAge > ATTACK_FLIGHT_MS) continue;

      const u = clamp(bAge / ATTACK_FLIGHT_MS, 0, 1);
      // Gather slightly then whip hard into the target wall!
      const prog = Math.pow(u, 1.85);

      const { yStart, yEnd, ctrlX, ctrlY } = b === 0
        ? leadBolt
        : computeBoltTrajectory(ef.id, b, spec.bolts, x0, x1, geom);

      const evalPos = (tVal: number): [number, number] => {
        const inv = 1 - tVal;
        return [
          inv * inv * x0 + 2 * inv * tVal * ctrlX + tVal * tVal * x1,
          inv * inv * yStart + 2 * inv * tVal * ctrlY + tVal * tVal * yEnd,
        ];
      };

      // Tapered luminous comet wake
      const tailLen = 0.28;
      const steps = 6;
      for (let s = 0; s < steps; s++) {
        const tA = Math.max(0, prog - tailLen * (1 - s / steps));
        const tB = Math.max(0, prog - tailLen * (1 - (s + 1) / steps));
        const [ax, ay] = evalPos(tA);
        const [bx, by] = evalPos(tB);
        ctx.globalAlpha = ((s + 1) / steps) * 0.85;
        ctx.strokeStyle = s >= steps - 2 ? accentCol : mainCol;
        ctx.lineWidth = (ef.tier === 'overdrive' ? 6.5 : ef.tier === 'assault' ? 5 : 3.8) * ((s + 1) / steps);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }

      // Prism bolt head
      const [hx, hy] = evalPos(prog);
      ctx.globalAlpha = 1;
      ctx.fillStyle = mainCol;
      drawDiamond(ctx, hx, hy, ef.tier === 'overdrive' ? 9 : 7, true, false);
      ctx.fillStyle = '#ffffff';
      drawDiamond(ctx, hx, hy, ef.tier === 'overdrive' ? 4.5 : 3.5, true, false);
    }

    // 3. Collision Crunch Explosion at Target Wall (t >= ATTACK_FLIGHT_MS)
    const hitAge = age - ATTACK_FLIGHT_MS;
    if (hitAge >= 0 && hitAge <= 460) {
      const hp = hitAge / 460;
      const inv = 1 - hp;
      const impactY = leadBolt.yEnd;
      const dir = fromLeft ? 1 : -1;

      // Vertical armor-wall impact flare & angled shockwave bracket
      if (hitAge <= 200) {
        const fp = hitAge / 200;
        ctx.globalAlpha = (1 - fp) * 0.95;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x1 - 2.5, impactY - (36 + fp * 56), 5, (36 + fp * 56) * 2);

        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 2.6 * (1 - fp);
        drawDiamond(ctx, x1, impactY, 12 + fp * (ef.tier === 'overdrive' ? 46 : 30), false, true);
      }

      // Ricocheting prism shrapnel shards bouncing off the struck armor wall
      if (hitAge <= 320) {
        const sp = hitAge / 320;
        const tSec = hitAge / 1000;
        for (let i = 0; i < spec.shards; i++) {
          const r1 = detRand(ef.id, i * 3 + 1);
          const r2 = detRand(ef.id, i * 3 + 2);
          const r3 = detRand(ef.id, i * 3 + 3);
          const spreadAng = (r1 - 0.5) * Math.PI * 0.88;
          const speed = 130 + r2 * (ef.tier === 'overdrive' ? 280 : 195);
          // Ricochet outward & slightly across impact wall
          const vx = Math.cos(spreadAng) * speed * (i % 3 === 0 ? dir * 0.55 : -dir * 0.85);
          const vy = Math.sin(spreadAng) * speed;
          const sx = x1 + vx * tSec;
          const sy = impactY + vy * tSec + 220 * tSec * tSec;
          const sz = (2.4 + r3 * 3.4) * (1 - sp * 0.55);

          ctx.globalAlpha = (1 - sp) * 0.95;
          ctx.fillStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? accentCol : mainCol;
          drawDiamond(ctx, sx, sy, sz, true, false);
        }
      }

      // Punchy "+X AP!" Impact Callout popping off collision point
      ctx.globalAlpha = inv;
      ctx.textAlign = 'center';
      ctx.font = `900 ${ef.tier === 'overdrive' ? 16 : 13}px ${FONT_MONO}`;
      ctx.fillStyle = accentCol;
      const popX = x1 - dir * 24;
      const popY = Math.max(minImpactY + 14, impactY - 18 - hp * 30);
      ctx.fillText(`+${ef.amount} AP!`, popX, popY);
    }

    ctx.restore();
  }
}
