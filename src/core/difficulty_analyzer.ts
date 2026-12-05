import type { BalanceConfig, Note } from './types.ts';

export interface LocalDifficultyMetrics {
  localNPS: number;
  chordCount1s: number;
  maxConsecutiveJacks: number;
  leftHandLoad600ms: number;
  rightHandLoad600ms: number;
  handImbalanceRatio: number;
  mergedDifficulty: number;
}

function lowerBound(notes: readonly Note[], targetMs: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (notes[mid].timeMs < targetMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Evaluates merged (Original + Junk) note difficulty in a local window or across an entire chart.
 */
export class DifficultyAnalyzer {
  static evaluateWindow(
    mergedNotes: readonly Note[],
    centerMs: number,
    config: BalanceConfig,
  ): LocalDifficultyMetrics {
    const start1s = centerMs - 500;
    const end1s = centerMs + 500;
    const start700 = centerMs - 700;
    const end700 = centerMs + 700;
    const start300 = centerMs - 300;
    const end300 = centerMs + 300;

    // Fast binary-search window scan (falls back to full scan if array is small/unsorted)
    const isSorted =
      mergedNotes.length < 2 ||
      mergedNotes[0].timeMs <= mergedNotes[mergedNotes.length - 1].timeMs;
    const scanStart = isSorted ? lowerBound(mergedNotes, start700) : 0;

    let localNPS = 0;
    const buckets = new Map<number, number>();
    const laneTimes: [number[], number[], number[], number[]] = [[], [], [], []];
    let leftHandLoad600ms = 0;
    let rightHandLoad600ms = 0;

    for (let i = scanStart; i < mergedNotes.length; i++) {
      const n = mergedNotes[i];
      if (isSorted && n.timeMs > end700) break;
      if (n.timeMs < start700 || n.timeMs > end700) continue;

      laneTimes[n.lane].push(n.timeMs);

      if (n.timeMs >= start1s && n.timeMs < end1s) {
        localNPS++;
        const b = Math.round(n.timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        buckets.set(b, (buckets.get(b) ?? 0) + 1);
      }

      if (n.timeMs >= start300 && n.timeMs < end300) {
        if (n.lane <= 1) leftHandLoad600ms++;
        else rightHandLoad600ms++;
      }
    }

    let chordCount1s = 0;
    for (const count of buckets.values()) {
      if (count >= 2) chordCount1s++;
    }

    // Max consecutive jacks per lane inside [centerMs - 700, centerMs + 700]
    let maxConsecutiveJacks = 1;
    const jackThresh = config.generator.jackThresholdMs;
    for (let lane = 0; lane < 4; lane++) {
      const times = laneTimes[lane];
      if (!isSorted && times.length > 1) times.sort((a, b) => a - b);
      let streak = 1;
      for (let i = 1; i < times.length; i++) {
        if (times[i] - times[i - 1] <= jackThresh) {
          streak++;
          if (streak > maxConsecutiveJacks) maxConsecutiveJacks = streak;
        } else {
          streak = 1;
        }
      }
    }

    const maxHand = Math.max(leftHandLoad600ms, rightHandLoad600ms);
    const minHand = Math.min(leftHandLoad600ms, rightHandLoad600ms);
    const handImbalanceRatio = maxHand === 0 ? 0 : (maxHand - minHand) / Math.max(1, maxHand);

    // Composite merged difficulty formula calibrated to ~[1..20]
    const mergedDifficulty =
      localNPS * 1.0 +
      chordCount1s * 0.65 +
      Math.max(0, maxConsecutiveJacks - 1) * 1.35 +
      Math.max(0, maxHand - 2) * 0.75;

    return {
      localNPS,
      chordCount1s,
      maxConsecutiveJacks,
      leftHandLoad600ms,
      rightHandLoad600ms,
      handImbalanceRatio,
      mergedDifficulty,
    };
  }

  static computePeakMetrics(
    mergedNotes: readonly Note[],
    config: BalanceConfig,
  ): { peakNPS: number; peakDifficulty: number } {
    if (mergedNotes.length === 0) return { peakNPS: 0, peakDifficulty: 0 };
    const sorted = mergedNotes.slice().sort((a, b) => a.timeMs - b.timeMs);
    let peakNPS = 0;
    let peakDifficulty = 0;

    // Evaluate sliding 1000ms windows anchored at each note
    for (let i = 0; i < sorted.length; i++) {
      const t = sorted[i].timeMs;
      let count = 0;
      for (let j = i; j < sorted.length && sorted[j].timeMs < t + 1000; j++) {
        count++;
      }
      if (count > peakNPS) peakNPS = count;

      const metrics = DifficultyAnalyzer.evaluateWindow(sorted, t + 250, config);
      if (metrics.mergedDifficulty > peakDifficulty) {
        peakDifficulty = metrics.mergedDifficulty;
      }
    }

    return { peakNPS, peakDifficulty };
  }
}
