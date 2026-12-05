import type { JudgementTier, TimingWindowsConfig } from './types.ts';

export const DEFAULT_OSU_OD = 8;
export const HOLD_RELEASE_WINDOW_MULTIPLIER = 1.5;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round((v + 1e-9) * 10) / 10;
}

/**
 * Derives a realistic osu!mania Overall Difficulty (OD 5.0..9.5) from Star Rating
 * for built-in charts that don't originate from a .osu file.
 */
export function deriveOverallDifficulty(starRating: number): number {
  return round1(clamp(5.0 + starRating * 0.72, 5.0, 9.5));
}

/**
 * Computes official osu!mania dynamic Tap hit windows (±ms) from Overall Difficulty (OD 0..10).
 * MAX (purePerfect): 22.4 - 0.6*OD (OD < 5) or 24.9 - 1.1*OD (OD >= 5)
 * 300 (perfect):     64 - 3*OD
 * 200 (great):       97 - 3*OD
 * 100 (good):       127 - 3*OD
 * 50  (meh):        151 - 3*OD
 * Miss cutoff:      188 - 3*OD
 */
export function computeOsuManiaTimingWindows(
  overallDifficulty: number = DEFAULT_OSU_OD,
): TimingWindowsConfig {
  const od = round1(clamp(overallDifficulty, 0, 10));
  const purePerfectMs = round1(od < 5 ? 22.4 - 0.6 * od : 24.9 - 1.1 * od);
  return {
    overallDifficulty: od,
    purePerfectMs,
    perfectMs: round1(64 - 3 * od),
    greatMs: round1(97 - 3 * od),
    goodMs: round1(127 - 3 * od),
    mehMs: round1(151 - 3 * od),
    missCutoffMs: round1(188 - 3 * od),
    holdReleaseMultiplier: HOLD_RELEASE_WINDOW_MULTIPLIER,
    beatPointBucketMs: 5,
  };
}

/**
 * Computes osu!mania Long Note (Hold) tail release windows by scaling Tap windows
 * by `holdReleaseMultiplier` (1.5x).
 */
export function computeOsuManiaTailWindows(
  tap: TimingWindowsConfig,
): Pick<
  TimingWindowsConfig,
  'purePerfectMs' | 'perfectMs' | 'greatMs' | 'goodMs' | 'mehMs' | 'missCutoffMs'
> {
  const mult = tap.holdReleaseMultiplier || HOLD_RELEASE_WINDOW_MULTIPLIER;
  return {
    purePerfectMs: round1(tap.purePerfectMs * mult),
    perfectMs: round1(tap.perfectMs * mult),
    greatMs: round1(tap.greatMs * mult),
    goodMs: round1(tap.goodMs * mult),
    mehMs: round1(tap.mehMs * mult),
    missCutoffMs: round1(tap.missCutoffMs * mult),
  };
}

/**
 * Classifies a Tap (or Hold Head) hit error (`deltaMs = hitTimeMs - noteTimeMs`).
 * Returns `'ignore'` if pressed earlier than `-missCutoffMs` (ghost press protection).
 */
export function classifyOsuTapHit(
  deltaMs: number,
  w: TimingWindowsConfig,
): JudgementTier | 'ignore' {
  if (deltaMs < -w.missCutoffMs) return 'ignore';
  if (deltaMs < -w.mehMs) return 'miss';
  const abs = Math.abs(deltaMs);
  if (abs <= w.purePerfectMs) return 'purePerfect';
  if (abs <= w.perfectMs) return 'perfect';
  if (abs <= w.greatMs) return 'great';
  if (abs <= w.goodMs) return 'good';
  if (abs <= w.mehMs) return 'meh';
  return 'miss';
}

/**
 * Classifies a Long Note (Hold) tail release error (`deltaMs = releaseTimeMs - endTimeMs`)
 * using the 1.5x scaled release windows.
 */
export function classifyOsuHoldTail(
  deltaMs: number,
  w: TimingWindowsConfig,
): JudgementTier {
  const tw = computeOsuManiaTailWindows(w);
  const abs = Math.abs(deltaMs);
  if (abs <= tw.purePerfectMs) return 'purePerfect';
  if (abs <= tw.perfectMs) return 'perfect';
  if (abs <= tw.greatMs) return 'great';
  if (abs <= tw.goodMs) return 'good';
  if (abs <= tw.mehMs) return 'meh';
  return 'miss';
}
