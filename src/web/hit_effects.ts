import type { JudgementPopup, Lane, TimingWindowsConfig } from '../core/types.ts';
import { type Locale, t } from './i18n.ts';
import { MASTER_THEME_TOKENS } from './visual_theme.ts';

export type HitEffectStyle = 'enhanced' | 'classic';

interface ReceptorBurst {
  lane: Lane;
  startMs: number;
  durationMs: number;
  color: string;
  accentColor: string;
  isJunk: boolean;
  isMiss: boolean;
}

interface MicroSpark {
  lane: Lane;
  startMs: number;
  durationMs: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
}

interface TimingTick {
  errorMs: number;
  timeMs: number;
  color: string;
}

function getTierPalette(popup: JudgementPopup): { main: string; accent: string } {
  if (popup.source === 'junk' && popup.judgement !== 'miss') {
    return { main: '#f97316', accent: '#fef08a' };
  }
  switch (popup.judgement) {
    case 'purePerfect':
      return { main: '#e0f2fe', accent: '#38bdf8' };
    case 'perfect':
      return { main: '#fbbf24', accent: '#fef08a' };
    case 'great':
      return { main: '#4ade80', accent: '#bbf7d0' };
    case 'good':
      return { main: '#60a5fa', accent: '#bfdbfe' };
    case 'meh':
      return { main: '#c084fc', accent: '#e9d5ff' };
    case 'miss':
      return { main: '#f43f5e', accent: '#fda4af' };
  }
}

/**
 * Modular, zero-allocation-friendly Hit Effects Manager for the 4K highway.
 * Keeps enhanced receptor shockwaves, micro-sparks, hold sustain aura, and
 * Early/Late hit-error meter isolated so Classic mode can revert cleanly at any time.
 */
export class HitEffectsManager {
  private lastIdByPlayer: [number, number] = [0, 0];
  private burstsByPlayer: [ReceptorBurst[], ReceptorBurst[]] = [[], []];
  private sparksByPlayer: [MicroSpark[], MicroSpark[]] = [[], []];
  private timingTicks: TimingTick[] = [];
  private sparkSeed = 1337;

  reset(): void {
    this.lastIdByPlayer = [0, 0];
    this.burstsByPlayer = [[], []];
    this.sparksByPlayer = [[], []];
    this.timingTicks = [];
  }

  private nextRand(): number {
    this.sparkSeed = (Math.imul(this.sparkSeed, 1664525) + 1013904223) >>> 0;
    return this.sparkSeed / 4294967296;
  }

  ingest(playerIndex: 0 | 1, popups: readonly JudgementPopup[], timeMs: number, isMini: boolean): void {
    const bursts = this.burstsByPlayer[playerIndex];
    const sparks = this.sparksByPlayer[playerIndex];

    for (const p of popups) {
      if (p.id <= this.lastIdByPlayer[playerIndex]) continue;
      this.lastIdByPlayer[playerIndex] = p.id;

      const pal = getTierPalette(p);
      const isMiss = p.judgement === 'miss';
      const isJunk = p.source === 'junk';

      bursts.push({
        lane: p.lane,
        startMs: timeMs,
        durationMs: isMiss ? 160 : isJunk ? 230 : 195,
        color: pal.main,
        accentColor: pal.accent,
        isJunk,
        isMiss,
      });

      if (!isMini && !isMiss) {
        const count = p.judgement === 'purePerfect' || isJunk ? 9 : 6;
        for (let i = 0; i < count; i++) {
          const angle = (this.nextRand() - 0.5) * Math.PI * 1.1; // lateral spread
          const speed = 55 + this.nextRand() * 115;
          sparks.push({
            lane: p.lane,
            startMs: timeMs,
            durationMs: 180 + this.nextRand() * 70,
            vx: Math.sin(angle) * speed,
            vy: (this.nextRand() - 0.3) * 70,
            size: 1.8 + this.nextRand() * 2.2,
            color: i % 2 === 0 ? pal.main : pal.accent,
          });
        }
      }

      if (playerIndex === 0 && !isMini && p.hitErrorMs !== null && !isMiss) {
        this.timingTicks.push({
          errorMs: p.hitErrorMs,
          timeMs,
          color: pal.main,
        });
        if (this.timingTicks.length > 18) {
          this.timingTicks.shift();
        }
      }
    }

    // Prune expired bursts and sparks
    this.burstsByPlayer[playerIndex] = bursts.filter((b) => timeMs - b.startMs <= b.durationMs);
    this.sparksByPlayer[playerIndex] = sparks.filter((s) => timeMs - s.startMs <= s.durationMs);
  }

  renderReceptorEffects(
    ctx: CanvasRenderingContext2D,
    playerIndex: 0 | 1,
    highwayX: number,
    laneW: number,
    judgeY: number,
    noteH: number,
    heldLanes: readonly boolean[],
    holdingLanes: readonly ('original' | 'junk' | null)[],
    timeMs: number,
    isMini: boolean,
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Active Hold Sustain Aura
    for (let lane = 0; lane < 4; lane++) {
      const holdSrc = holdingLanes[lane];
      if (!holdSrc && !heldLanes[lane]) continue;
      if (holdSrc) {
        const cx = highwayX + lane * laneW + laneW / 2;
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.032);
        const rad = (laneW * 0.55) * pulse;
        const grad = ctx.createRadialGradient(cx, judgeY, 2, cx, judgeY, rad);
        if (holdSrc === 'junk') {
          grad.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
          grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.38)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        } else {
          grad.addColorStop(0, 'rgba(224, 242, 254, 0.7)');
          grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.34)');
          grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, judgeY, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Receptor Bursts & Shockwaves
    for (const b of this.burstsByPlayer[playerIndex]) {
      const p = Math.max(0, Math.min(1, (timeMs - b.startMs) / b.durationMs));
      const inv = 1 - p;
      const easeOut = 1 - Math.pow(1 - p, 3);
      const cx = highwayX + b.lane * laneW + laneW / 2;

      if (b.isMiss) {
        ctx.globalAlpha = inv * 0.45;
        ctx.fillStyle = b.color;
        ctx.fillRect(highwayX + b.lane * laneW + 4, judgeY - noteH / 2, laneW - 8, noteH);
        continue;
      }

      // Soft radial core flash
      ctx.globalAlpha = inv * (isMini ? 0.5 : 0.75);
      const flashR = laneW * (0.45 + 0.38 * easeOut);
      const grad = ctx.createRadialGradient(cx, judgeY, 2, cx, judgeY, flashR);
      grad.addColorStop(0, b.accentColor);
      grad.addColorStop(0.45, b.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, judgeY, flashR, 0, Math.PI * 2);
      ctx.fill();

      // Expanding receptor shockwave box
      const expand = (isMini ? 8 : 16) * easeOut;
      const rw = laneW - 8 + expand;
      const rh = noteH + expand * 0.7;
      ctx.globalAlpha = inv * 0.85;
      ctx.strokeStyle = b.accentColor;
      ctx.lineWidth = isMini ? 1.2 : 2.2 * inv + 0.5;
      this.strokeRoundRect(ctx, cx - rw / 2, judgeY - rh / 2, rw, rh, 5);

      // Extra diagonal cross flare on Junk hits
      if (b.isJunk && !isMini) {
        const len = 18 + 20 * easeOut;
        ctx.globalAlpha = inv * 0.8;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - len, judgeY - len * 0.45);
        ctx.lineTo(cx + len, judgeY + len * 0.45);
        ctx.moveTo(cx + len, judgeY - len * 0.45);
        ctx.lineTo(cx - len, judgeY + len * 0.45);
        ctx.stroke();
      }
    }

    // 3. Micro-Spark Particles (stay near/below receptor so notes stay crystal-clear)
    if (!isMini) {
      for (const s of this.sparksByPlayer[playerIndex]) {
        const tSec = (timeMs - s.startMs) / 1000;
        const p = Math.max(0, Math.min(1, (timeMs - s.startMs) / s.durationMs));
        const cx = highwayX + s.lane * laneW + laneW / 2 + s.vx * tSec;
        const cy = judgeY + s.vy * tSec + 90 * tSec * tSec;
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(cx, cy, s.size * (1 - p * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  renderTimingBar(
    ctx: CanvasRenderingContext2D,
    centerX: number,
    y: number,
    width: number,
    timeMs: number,
    locale: Locale,
    timing?: TimingWindowsConfig,
  ): void {
    const recent = this.timingTicks.filter((tk) => timeMs - tk.timeMs <= 5000);
    if (recent.length === 0) return;

    const maxMs = timing?.mehMs ?? 127;
    const goodMs = timing?.goodMs ?? 103;
    const greatMs = timing?.greatMs ?? 73;
    const perfMs = timing?.perfectMs ?? 40;
    const pureMs = timing?.purePerfectMs ?? 16.1;
    const halfW = width / 2;

    ctx.save();
    // 50 (meh) outer band
    ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
    ctx.fillRect(centerX - halfW, y - 4, width, 8);

    // 100 (good) band
    const goodW = Math.min(1, goodMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(96, 165, 250, 0.28)';
    ctx.fillRect(centerX - goodW, y - 4, goodW * 2, 8);

    // 200 (great) band
    const greatW = Math.min(1, greatMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(74, 222, 128, 0.30)';
    ctx.fillRect(centerX - greatW, y - 4, greatW * 2, 8);

    // 300 (perfect) band
    const perfW = Math.min(1, perfMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.34)';
    ctx.fillRect(centerX - perfW, y - 4, perfW * 2, 8);

    // MAX (purePerfect) core band
    const pureW = Math.min(1, pureMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.fillRect(centerX - pureW, y - 4, pureW * 2, 8);

    // Center zero tick
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(centerX - 1, y - 7, 2, 14);

    // Individual recent hit ticks
    let sum = 0;
    for (const tk of recent) {
      sum += tk.errorMs;
      const age = timeMs - tk.timeMs;
      const alpha = Math.max(0.15, 1 - age / 5000);
      const norm = Math.max(-1, Math.min(1, tk.errorMs / maxMs));
      const tx = centerX + norm * halfW;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = tk.color;
      ctx.fillRect(tx - 1, y - 5, 2, 10);
    }

    // Moving average triangle marker
    const mean = sum / recent.length;
    const meanX = centerX + Math.max(-1, Math.min(1, mean / maxMs)) * halfW;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(meanX, y - 6);
    ctx.lineTo(meanX - 4, y - 11);
    ctx.lineTo(meanX + 4, y - 11);
    ctx.closePath();
    ctx.fill();

    // Early / Late subtle captions
    ctx.globalAlpha = 0.72;
    ctx.font = `700 9px ${MASTER_THEME_TOKENS.fontMono}`;
    ctx.fillStyle = MASTER_THEME_TOKENS.colors.muted;
    ctx.textAlign = 'left';
    ctx.fillText(t(locale, 'hud_early'), centerX - halfW, y + 14);
    ctx.textAlign = 'right';
    ctx.fillText(t(locale, 'hud_late'), centerX + halfW, y + 14);

    ctx.restore();
  }

  private strokeRoundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    ctx.stroke();
  }
}
