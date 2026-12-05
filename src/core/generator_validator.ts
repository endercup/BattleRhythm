import { DifficultyAnalyzer } from './difficulty_analyzer.ts';
import type { BalanceConfig, BurstTier, MusicalGrid, Note } from './types.ts';

export interface ValidationContext {
  grid: MusicalGrid;
  config: BalanceConfig;
  earliestAllowedMs: number;
  tier: BurstTier;
}

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

export interface ChartAuditReport {
  valid: boolean;
  violations: string[];
  peakMergedNPS: number;
  peakMergedDifficulty: number;
  totalNotes: number;
  junkNotes: number;
}

/**
 * Enforces ALL hard physical playability constraints on the MERGED chart
 * (Original + Existing Junk + Candidate Junk).
 */
export class GeneratorValidator {
  static maxSimultaneousForTier(tier: BurstTier, config: BalanceConfig): number {
    switch (tier) {
      case 'skirmish':
        return config.generator.maxSimultaneousSkirmish;
      case 'assault':
        return config.generator.maxSimultaneousAssault;
      case 'overdrive':
        return config.generator.maxSimultaneousOverdrive;
    }
  }

  static maxMergedNPSAllowed(grid: MusicalGrid, config: BalanceConfig): number {
    if (grid.peakOriginalNPS >= 14) {
      return Math.min(24, Math.max(config.generator.hardMaxMergedNPS, grid.peakOriginalNPS + 3));
    }
    const scaled = Math.ceil(grid.peakOriginalNPS * config.generator.maxMergedNPSScale);
    return Math.min(
      config.generator.hardMaxMergedNPS,
      Math.max(config.generator.minPeakNPSAllowance, scaled),
    );
  }

  static maxMergedDifficultyAllowed(grid: MusicalGrid, config: BalanceConfig): number {
    if (grid.peakOriginalNPS >= 14) {
      return Math.max(config.generator.maxMergedDifficulty, grid.peakOriginalNPS * 1.65);
    }
    return config.generator.maxMergedDifficulty;
  }

  static maxChordsPerSecondAllowed(grid: MusicalGrid, config: BalanceConfig): number {
    if (grid.peakOriginalNPS >= 14) {
      return Math.max(config.generator.maxChordsPerSecond, 8);
    }
    return config.generator.maxChordsPerSecond;
  }

  static maxHandNotesIn600msAllowed(grid: MusicalGrid, config: BalanceConfig): number {
    if (grid.peakOriginalNPS >= 14) {
      return Math.max(config.generator.maxHandNotesIn600ms, 7);
    }
    return config.generator.maxHandNotesIn600ms;
  }

  /**
   * Validates whether adding `candidates` to `existingMerged` preserves every physical constraint.
   */
  static validateCandidates(
    existingMerged: readonly Note[],
    candidates: readonly Note[],
    ctx: ValidationContext,
  ): ValidationResult {
    const { grid, config, earliestAllowedMs, tier } = ctx;
    const gen = config.generator;
    const maxSlotMs = grid.lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;
    const maxNPS = GeneratorValidator.maxMergedNPSAllowed(grid, config);
    const maxDiff = GeneratorValidator.maxMergedDifficultyAllowed(grid, config);
    const maxChords = GeneratorValidator.maxChordsPerSecondAllowed(grid, config);
    const maxHand600 = GeneratorValidator.maxHandNotesIn600msAllowed(grid, config);
    const maxSimul = GeneratorValidator.maxSimultaneousForTier(tier, config);

    // Check self-consistency & temporal bounds of each candidate
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.timeMs < earliestAllowedMs) {
        return { valid: false, reason: 'sight_read_lead_violation' };
      }
      if (c.timeMs > maxSlotMs) {
        return { valid: false, reason: 'song_end_boundary_violation' };
      }
      if (c.kind === 'hold') {
        if (c.endMs === null || c.endMs <= c.timeMs + 80) {
          return { valid: false, reason: 'invalid_hold_duration' };
        }
        if (c.endMs > maxSlotMs) {
          return { valid: false, reason: 'hold_exceeds_song_end' };
        }
      }
      for (let j = i + 1; j < candidates.length; j++) {
        const other = candidates[j];
        if (c.lane === other.lane && Math.abs(c.timeMs - other.timeMs) < gen.minSameLaneGapMs) {
          return { valid: false, reason: 'candidate_internal_lane_gap' };
        }
      }
    }

    const combined = existingMerged.concat(candidates).sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    const cEndMax = Math.max(...candidates.map((c) => c.endMs ?? c.timeMs));
    const cStartMin = Math.min(...candidates.map((c) => c.timeMs));

    // Check against existing notes for lane gaps, hold collisions, and simultaneous count
    for (const cand of candidates) {
      const candEnd = cand.endMs ?? cand.timeMs;

      for (const n of existingMerged) {
        // Quick range prune
        const nEnd = n.endMs ?? n.timeMs;
        if (nEnd < cand.timeMs - 1500 || n.timeMs > candEnd + 1500) continue;

        if (n.lane === cand.lane) {
          // Same-lane overlap or gap violation
          const gapStart = Math.abs(n.timeMs - cand.timeMs);
          if (gapStart < gen.minSameLaneGapMs) {
            return { valid: false, reason: 'same_lane_gap' };
          }
          // Hold collision check (either n is hold or cand is hold)
          if (n.kind === 'hold' && n.endMs !== null) {
            if (cand.timeMs >= n.timeMs - gen.holdGuardMs && candEnd <= n.endMs + gen.holdGuardMs) {
              return { valid: false, reason: 'existing_hold_occupancy' };
            }
            if (!(candEnd + gen.holdGuardMs < n.timeMs || cand.timeMs - gen.holdGuardMs > n.endMs)) {
              return { valid: false, reason: 'existing_hold_overlap' };
            }
          }
          if (cand.kind === 'hold' && cand.endMs !== null) {
            if (!(nEnd + gen.holdGuardMs < cand.timeMs || n.timeMs - gen.holdGuardMs > cand.endMs)) {
              return { valid: false, reason: 'candidate_hold_overlap' };
            }
          }
        }
      }

      // Check simultaneous note count at cand.timeMs (5ms bucket)
      const bucket = Math.round(cand.timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
      let simul = 0;
      for (const n of combined) {
        const nb = Math.round(n.timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        if (nb === bucket) simul++;
      }
      // Allow original 4-note chords untouched, only enforce cap if Junk participates
      if (simul > maxSimul || simul > 4) {
        return { valid: false, reason: 'simultaneous_cap' };
      }

      // Avoid fast jack on same hand while holding an active LN on adjacent lane
      for (const n of existingMerged) {
        if (n.kind === 'hold' && n.endMs !== null && n.lane !== cand.lane) {
          const sameHand = (n.lane <= 1 && cand.lane <= 1) || (n.lane >= 2 && cand.lane >= 2);
          if (sameHand && cand.timeMs >= n.timeMs && cand.timeMs <= n.endMs) {
            // Allow if there is only light tapping, forbid fast adjacent taps < 190ms apart
            const nearSameLane = combined.filter(
              (m) => m.lane === cand.lane && m.id !== cand.id && Math.abs(m.timeMs - cand.timeMs) < 190,
            );
            if (nearSameLane.length > 0) {
              return { valid: false, reason: 'hold_adjacent_fast_tap' };
            }
          }
        }
      }
    }

    // Sliding window checks across affected range [cStartMin - 1000, cEndMax + 1000]
    const affected = combined.filter((n) => n.timeMs >= cStartMin - 1100 && n.timeMs <= cEndMax + 1100);
    for (let i = 0; i < affected.length; i++) {
      const t = affected[i].timeMs;

      // 1) Local 1000ms NPS
      let npsCount = 0;
      const chordBuckets = new Map<number, number>();
      for (let j = i; j < affected.length && affected[j].timeMs < t + 1000; j++) {
        npsCount++;
        const b = Math.round(affected[j].timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        chordBuckets.set(b, (chordBuckets.get(b) ?? 0) + 1);
      }
      if (npsCount > maxNPS) {
        return { valid: false, reason: 'max_local_nps' };
      }

      // 2) Chords per 1000ms
      let chords1s = 0;
      for (const c of chordBuckets.values()) {
        if (c >= 2) chords1s++;
      }
      if (chords1s > maxChords) {
        return { valid: false, reason: 'max_chords_per_second' };
      }

      // 3) Single-hand load in 600ms
      let left600 = 0;
      let right600 = 0;
      for (let j = i; j < affected.length && affected[j].timeMs < t + 600; j++) {
        if (affected[j].lane <= 1) left600++;
        else right600++;
      }
      if (left600 > maxHand600 || right600 > maxHand600) {
        return { valid: false, reason: 'hand_load_cap' };
      }
    }

    // 4) Max consecutive jacks on any lane touched by candidates
    const touchedLanes = new Set(candidates.map((c) => c.lane));
    for (const lane of touchedLanes) {
      const laneNotes = combined.filter(
        (n) => n.lane === lane && n.timeMs >= cStartMin - 650 && n.timeMs <= cEndMax + 650,
      );
      let streak = 1;
      for (let i = 1; i < laneNotes.length; i++) {
        if (laneNotes[i].timeMs - laneNotes[i - 1].timeMs <= gen.jackThresholdMs) {
          streak++;
          if (streak > gen.maxConsecutiveJacks) {
            return { valid: false, reason: 'max_consecutive_jacks' };
          }
        } else {
          streak = 1;
        }
      }
    }

    // 5) Composite merged local difficulty ceiling (must match auditMergedChart window centers!)
    for (let i = 0; i < affected.length; i++) {
      const m = DifficultyAnalyzer.evaluateWindow(combined, affected[i].timeMs + 250, config);
      if (m.mergedDifficulty > maxDiff) {
        return { valid: false, reason: 'max_merged_difficulty' };
      }
    }
    for (const cand of candidates) {
      const metrics = DifficultyAnalyzer.evaluateWindow(combined, cand.timeMs, config);
      if (metrics.mergedDifficulty > maxDiff) {
        return { valid: false, reason: 'max_merged_difficulty' };
      }
    }

    return { valid: true };
  }

  /**
   * Full post-generation / post-match audit of a player's entire merged chart.
   * Ensures ZERO hard physical constraint violations exist anywhere on the timeline.
   */
  static auditMergedChart(
    mergedNotes: readonly Note[],
    grid: MusicalGrid,
    config: BalanceConfig,
    packetEarliestById?: ReadonlyMap<string, number>,
  ): ChartAuditReport {
    const violations: string[] = [];
    const gen = config.generator;
    const sorted = mergedNotes.slice().sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    const maxSlotMs = grid.lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;
    const maxNPS = GeneratorValidator.maxMergedNPSAllowed(grid, config);
    const maxDiff = GeneratorValidator.maxMergedDifficultyAllowed(grid, config);
    const maxChords = GeneratorValidator.maxChordsPerSecondAllowed(grid, config);
    const maxHand600 = GeneratorValidator.maxHandNotesIn600msAllowed(grid, config);

    let junkNotes = 0;

    // 1. Per-lane gap & hold overlap checks
    for (let lane = 0; lane < 4; lane++) {
      const laneNotes = sorted.filter((n) => n.lane === lane);
      let jackStreak = 1;
      for (let i = 0; i < laneNotes.length; i++) {
        const cur = laneNotes[i];
        if (cur.source === 'junk') {
          junkNotes++;
          if (cur.timeMs > maxSlotMs) {
            violations.push(`Junk ${cur.id} past song end boundary (${cur.timeMs} > ${maxSlotMs})`);
          }
          if (packetEarliestById && cur.packetId) {
            const earliest = packetEarliestById.get(cur.packetId);
            if (earliest !== undefined && cur.timeMs < earliest) {
              violations.push(`Junk ${cur.id} violates sight-read lead (${cur.timeMs} < ${earliest})`);
            }
          }
        }
        if (i > 0) {
          const prev = laneNotes[i - 1];
          const involvesJunk = prev.source === 'junk' || cur.source === 'junk';
          const gap = cur.timeMs - prev.timeMs;
          if (gap === 0) {
            violations.push(`Duplicate lane ${lane} note at ${cur.timeMs}ms`);
          } else if (involvesJunk && gap < gen.minSameLaneGapMs) {
            violations.push(`Lane ${lane} gap ${gap}ms < ${gen.minSameLaneGapMs}ms at ${cur.timeMs}ms`);
          }
          if (involvesJunk && prev.kind === 'hold' && prev.endMs !== null) {
            if (cur.timeMs <= prev.endMs + gen.holdGuardMs) {
              violations.push(`Note ${cur.id} collides with hold ${prev.id} on lane ${lane}`);
            }
          }
          if (involvesJunk && gap <= gen.jackThresholdMs) {
            jackStreak++;
            if (jackStreak > gen.maxConsecutiveJacks) {
              violations.push(`Consecutive jack streak ${jackStreak} > ${gen.maxConsecutiveJacks} on lane ${lane} at ${cur.timeMs}ms`);
            }
          } else {
            jackStreak = 1;
          }
        }
      }
    }

    // 2. Simultaneous & sliding window checks where Junk is present
    let peakMergedNPS = 0;
    let peakMergedDifficulty = 0;

    for (let i = 0; i < sorted.length; i++) {
      const t = sorted[i].timeMs;
      let count1s = 0;
      let hasJunkIn1s = false;
      const buckets1s = new Map<number, { count: number; hasJunk: boolean }>();

      for (let j = i; j < sorted.length && sorted[j].timeMs < t + 1000; j++) {
        count1s++;
        if (sorted[j].source === 'junk') hasJunkIn1s = true;
        const b = Math.round(sorted[j].timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        const entry = buckets1s.get(b) ?? { count: 0, hasJunk: false };
        entry.count++;
        if (sorted[j].source === 'junk') entry.hasJunk = true;
        buckets1s.set(b, entry);
      }

      if (count1s > peakMergedNPS) peakMergedNPS = count1s;
      if (hasJunkIn1s && count1s > maxNPS) {
        violations.push(`Merged NPS ${count1s} > ${maxNPS} at ${t}ms`);
      }

      let chords1s = 0;
      for (const entry of buckets1s.values()) {
        if (entry.count > 4) {
          violations.push(`Chord > 4 lanes at ${t}ms`);
        }
        if (entry.hasJunk && entry.count > config.generator.maxSimultaneousOverdrive) {
          violations.push(`Junk chord size ${entry.count} > ${config.generator.maxSimultaneousOverdrive} at ${t}ms`);
        }
        if (entry.count >= 2) chords1s++;
      }
      if (hasJunkIn1s && chords1s > maxChords) {
        violations.push(`Chords/sec ${chords1s} > ${maxChords} at ${t}ms`);
      }

      let left600 = 0;
      let right600 = 0;
      let hasJunk600 = false;
      for (let j = i; j < sorted.length && sorted[j].timeMs < t + 600; j++) {
        if (sorted[j].source === 'junk') hasJunk600 = true;
        if (sorted[j].lane <= 1) left600++;
        else right600++;
      }
      if (hasJunk600 && (left600 > maxHand600 || right600 > maxHand600)) {
        violations.push(`Hand load (${left600}/${right600}) > ${maxHand600} at ${t}ms`);
      }

      const m = DifficultyAnalyzer.evaluateWindow(sorted, t + 250, config);
      if (m.mergedDifficulty > peakMergedDifficulty) peakMergedDifficulty = m.mergedDifficulty;
      if (hasJunkIn1s && m.mergedDifficulty > maxDiff) {
        violations.push(`Merged difficulty ${m.mergedDifficulty.toFixed(1)} > ${maxDiff} at ${t}ms`);
      }
    }

    return {
      valid: violations.length === 0,
      violations,
      peakMergedNPS,
      peakMergedDifficulty,
      totalNotes: sorted.length,
      junkNotes,
    };
  }
}
