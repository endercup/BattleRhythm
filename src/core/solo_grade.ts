import { classifyOsuTapHit } from './osu_judgement.ts';
import type {
  JudgementTier,
  ScoreBreakdown,
  SoloClearLamp,
  SoloGrade,
  TimingWindowsConfig,
} from './types.ts';

export const SOLO_RATE_MIN = 0.75;
export const SOLO_RATE_MAX = 1.25;
export const SOLO_RATE_STEP = 0.05;
export const SOLO_RATE_PRESETS = [0.75, 0.85, 0.9, 1.0, 1.1, 1.2, 1.25] as const;

export function clampPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1.0;
  const clamped = Math.max(SOLO_RATE_MIN, Math.min(SOLO_RATE_MAX, rate));
  return Math.round(clamped * 100) / 100;
}

export function computeSoloGrade(score: ScoreBreakdown): SoloGrade {
  const acc = score.chartScore;
  if (score.originalJudged > 0 && score.originalMiss === 0 && acc >= 99.995) {
    return 'SS';
  }
  if (acc >= 95.0) return 'S';
  if (acc >= 90.0) return 'A';
  if (acc >= 80.0) return 'B';
  if (acc >= 70.0) return 'C';
  return 'D';
}

export function computeSoloClearLamp(score: ScoreBreakdown): SoloClearLamp {
  if (score.originalJudged === 0) return 'CLEAR';
  if (
    score.originalMiss === 0 &&
    score.originalMeh === 0 &&
    score.originalGood === 0 &&
    score.originalGreat === 0
  ) {
    return 'AP';
  }
  if (score.originalMiss === 0) return 'FC';
  return 'CLEAR';
}

export function getSoloGradeColor(grade: SoloGrade): string {
  switch (grade) {
    case 'SS':
      return '#D4FF33';
    case 'S':
      return '#38BDF8';
    case 'A':
      return '#4ADE80';
    case 'B':
      return '#FBBF24';
    case 'C':
      return '#FB923C';
    case 'D':
      return '#FF3355';
  }
}

export interface ErrorHistogramBin {
  centerMs: number;
  count: number;
  tier: JudgementTier;
}

export interface ErrorHistogramSummary {
  bins: ErrorHistogramBin[];
  maxCount: number;
  rangeMs: number;
  sampleCount: number;
  meanMs: number;
  stdDevMs: number;
  unstableRate: number;
  earlyCount: number;
  lateCount: number;
  exactCount: number;
  earlyPct: number;
  latePct: number;
  suggestedOffsetDeltaMs: number | null;
}

export function computeErrorHistogram(
  hitErrorsMs: readonly number[],
  timing: TimingWindowsConfig,
  binSizeMs = 5,
): ErrorHistogramSummary {
  const safeBin = Math.max(1, Math.round(binSizeMs));
  const rawRange = Math.max(timing.mehMs, 100);
  const halfSteps = Math.ceil(rawRange / safeBin);
  const rangeMs = halfSteps * safeBin;
  const binCount = halfSteps * 2 + 1;

  const bins: ErrorHistogramBin[] = [];
  for (let i = 0; i < binCount; i++) {
    const centerMs = (i - halfSteps) * safeBin;
    const rawTier = classifyOsuTapHit(centerMs, timing);
    const tier: JudgementTier = rawTier === 'ignore' ? 'miss' : rawTier;
    bins.push({ centerMs, count: 0, tier });
  }

  let sampleCount = 0;
  let mean = 0;
  let m2 = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let exactCount = 0;

  for (const err of hitErrorsMs) {
    if (!Number.isFinite(err)) continue;
    sampleCount++;
    const delta = err - mean;
    mean += delta / sampleCount;
    m2 += delta * (err - mean);

    if (err < -0.5) earlyCount++;
    else if (err > 0.5) lateCount++;
    else exactCount++;

    const idx = Math.max(0, Math.min(binCount - 1, Math.round(err / safeBin) + halfSteps));
    bins[idx].count++;
  }

  let maxCount = 0;
  for (const b of bins) {
    if (b.count > maxCount) maxCount = b.count;
  }

  const stdDevMs = sampleCount === 0 ? 0 : Math.sqrt(m2 / sampleCount);
  const unstableRate = stdDevMs * 10;
  const nonExact = earlyCount + lateCount;
  const earlyPct = nonExact === 0 ? 50 : (earlyCount / nonExact) * 100;
  const latePct = nonExact === 0 ? 50 : (lateCount / nonExact) * 100;
  const suggestedOffsetDeltaMs =
    sampleCount >= 10 && Math.abs(mean) >= 3 ? Math.round(mean) : null;

  return {
    bins,
    maxCount,
    rangeMs,
    sampleCount,
    meanMs: mean,
    stdDevMs,
    unstableRate,
    earlyCount,
    lateCount,
    exactCount,
    earlyPct,
    latePct,
    suggestedOffsetDeltaMs,
  };
}
