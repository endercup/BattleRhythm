import {
  type ErrorHistogramSummary,
  computeErrorHistogram,
} from '../core/solo_grade.ts';
import type { JudgementTier, TimingWindowsConfig } from '../core/types.ts';
import { MASTER_THEME_TOKENS } from './visual_theme.ts';

const C = MASTER_THEME_TOKENS.colors;
const FONT_MONO = MASTER_THEME_TOKENS.fontMono;

const TIER_BAR_COLORS: Record<JudgementTier, string> = {
  purePerfect: '#38bdf8',
  perfect: '#fbbf24',
  great: '#4ade80',
  good: '#60a5fa',
  meh: '#c084fc',
  miss: '#ff3355',
};

export interface HistogramLabels {
  early: string;
  late: string;
  noData: string;
  meanPrefix: string;
}

/**
 * Renders a crisp HiDPI Chrono-Prism Hit Error Distribution Histogram onto a 2D Canvas.
 */
export function drawHitErrorHistogram(
  canvas: HTMLCanvasElement,
  hitErrorsMs: readonly number[],
  timing: TimingWindowsConfig,
  labels: HistogramLabels = {
    early: 'EARLY',
    late: 'LATE',
    noData: 'No timing samples recorded.',
    meanPrefix: 'MEAN',
  },
): ErrorHistogramSummary {
  const summary = computeErrorHistogram(hitErrorsMs, timing, 5);
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(280, Math.floor(rect.width || 440));
  const h = Math.max(150, Math.floor(rect.height || 184));

  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return summary;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Obsidian chart well
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, w, h);

  const padL = 16;
  const padR = 16;
  const padT = 24;
  const padB = 30;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const baseY = padT + plotH;
  const centerX = padL + plotW / 2;
  const rangeMs = summary.rangeMs;

  const msToX = (ms: number): number => {
    const norm = (ms + rangeMs) / (rangeMs * 2);
    return padL + Math.max(0, Math.min(1, norm)) * plotW;
  };

  // Subtle OD judgement zone bands behind histogram
  const zones: Array<{ ms: number; color: string }> = [
    { ms: timing.mehMs, color: 'rgba(192, 132, 252, 0.05)' },
    { ms: timing.goodMs, color: 'rgba(96, 165, 250, 0.06)' },
    { ms: timing.greatMs, color: 'rgba(74, 222, 128, 0.07)' },
    { ms: timing.perfectMs, color: 'rgba(251, 191, 36, 0.08)' },
    { ms: timing.purePerfectMs, color: 'rgba(56, 189, 248, 0.12)' },
  ];
  for (const z of zones) {
    const x0 = msToX(-z.ms);
    const x1 = msToX(z.ms);
    ctx.fillStyle = z.color;
    ctx.fillRect(x0, padT, x1 - x0, plotH);
  }

  // Horizontal baseline + subtle mid grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, baseY);
  ctx.lineTo(padL + plotW, baseY);
  ctx.moveTo(padL, padT + plotH * 0.5);
  ctx.lineTo(padL + plotW, padT + plotH * 0.5);
  ctx.stroke();

  // Center 0ms vertical axis
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerX, padT - 4);
  ctx.lineTo(centerX, baseY + 4);
  ctx.stroke();

  // Top Early / Late directional captions
  ctx.font = `700 10px ${FONT_MONO}`;
  ctx.fillStyle = '#38bdf8';
  ctx.textAlign = 'left';
  ctx.fillText(`◀ ${labels.early}`, padL, 14);
  ctx.fillStyle = '#fb923c';
  ctx.textAlign = 'right';
  ctx.fillText(`${labels.late} ▶`, padL + plotW, 14);

  if (summary.sampleCount === 0 || summary.maxCount === 0) {
    ctx.textAlign = 'center';
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(labels.noData, centerX, padT + plotH * 0.52);
  } else {
    const binCount = summary.bins.length;
    const slotW = plotW / binCount;
    const barW = Math.max(2, slotW - 1.2);

    for (let i = 0; i < binCount; i++) {
      const bin = summary.bins[i];
      if (bin.count === 0) continue;
      const barH = Math.max(3, (bin.count / summary.maxCount) * (plotH - 8));
      const bx = padL + i * slotW + (slotW - barW) / 2;
      const by = baseY - barH;
      ctx.fillStyle = TIER_BAR_COLORS[bin.tier];
      ctx.fillRect(bx, by, barW, barH);
    }

    // Dashed Mean Offset marker (μ)
    const meanX = msToX(summary.meanMs);
    ctx.save();
    ctx.strokeStyle = C.volt;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(meanX, padT - 2);
    ctx.lineTo(meanX, baseY);
    ctx.stroke();
    ctx.restore();

    const sign = summary.meanMs >= 0 ? '+' : '';
    const meanTag = `${labels.meanPrefix} ${sign}${summary.meanMs.toFixed(1)}ms`;
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.fillStyle = C.volt;
    ctx.textAlign = 'center';
    const clampedTagX = Math.max(padL + 46, Math.min(padL + plotW - 46, meanX));
    ctx.fillText(meanTag, clampedTagX, 14);
  }

  // Bottom ms scale ticks
  const tickStep = rangeMs >= 140 ? 50 : 25;
  ctx.font = `700 10px ${FONT_MONO}`;
  ctx.fillStyle = C.muted;
  ctx.textAlign = 'center';
  ctx.fillText('0ms', centerX, h - 10);

  for (let ms = tickStep; ms <= rangeMs; ms += tickStep) {
    const lx = msToX(-ms);
    const rx = msToX(ms);
    if (lx > padL + 14) {
      ctx.fillText(`-${ms}`, lx, h - 10);
    }
    if (rx < padL + plotW - 14) {
      ctx.fillText(`+${ms}`, rx, h - 10);
    }
  }

  return summary;
}
