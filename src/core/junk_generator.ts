import { DifficultyAnalyzer } from './difficulty_analyzer.ts';
import { GeneratorValidator } from './generator_validator.ts';
import { Mulberry32 } from './prng.ts';
import type {
  AttackPacket,
  BalanceConfig,
  BurstTier,
  JunkPatternType,
  Lane,
  MusicalGrid,
  MusicalSlot,
  Note,
} from './types.ts';

export interface JunkGenerationOutput {
  notes: Note[];
  overflowAmount: number;
  burstWindowMs: [number, number];
  averageAddedDifficulty: number;
}

const ALL_LANES: readonly Lane[] = [0, 1, 2, 3];

function getTierWindowDurationMs(tier: BurstTier, amount: number, grid: MusicalGrid): number {
  const barMs = grid.barDurationMs;
  if (tier === 'skirmish') {
    return Math.max(1800, Math.min(2600, barMs * 1.15 + amount * 130));
  }
  if (tier === 'assault') {
    return Math.max(2500, Math.min(3800, barMs * 1.55 + amount * 120));
  }
  // Overdrive: high-intensity cohesive spike
  return Math.max(3000, Math.min(4800, barMs * 1.9 + amount * 105));
}

function getPatternWeightsForTier(
  tier: BurstTier,
): Array<{ item: JunkPatternType; weight: number }> {
  if (tier === 'skirmish') {
    return [
      { item: 'alternating_hand', weight: 38 },
      { item: 'accent_single', weight: 34 },
      { item: 'staircase', weight: 16 },
      { item: 'junk_hold', weight: 12 },
    ];
  }
  if (tier === 'assault') {
    return [
      { item: 'staircase', weight: 28 },
      { item: 'alternating_hand', weight: 24 },
      { item: 'mini_stream', weight: 20 },
      { item: 'accent_chord', weight: 16 },
      { item: 'junk_hold', weight: 12 },
    ];
  }
  return [
    { item: 'mini_stream', weight: 30 },
    { item: 'staircase', weight: 25 },
    { item: 'accent_chord', weight: 22 },
    { item: 'controlled_minijack', weight: 11 },
    { item: 'junk_hold', weight: 12 },
  ];
}

/**
 * Musical Pattern-Based Junk Generator.
 * Transforms settled AttackPackets into playable, musically aligned 4K Junk patterns
 * while strictly obeying GeneratorValidator hard constraints on the merged chart.
 */
export class JunkGenerator {
  private static idCounter = 0;

  static computeEarliestAllowedMs(settleAtMs: number, config: BalanceConfig): number {
    return settleAtMs + Math.max(
      config.scrollApproachMs + config.generator.scrollBufferMs,
      config.generator.minSightReadLeadMs,
    );
  }

  static generateForPacket(
    packet: AttackPacket,
    existingMergedNotes: readonly Note[],
    grid: MusicalGrid,
    config: BalanceConfig,
  ): JunkGenerationOutput {
    const rng = new Mulberry32(packet.seed);
    const earliestAllowedMs = JunkGenerator.computeEarliestAllowedMs(packet.settleAtMs, config);
    const maxSlotMs = grid.lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;

    const targetNoteCount = Math.max(
      1,
      Math.round(packet.remainingAmount * config.generator.junkNotesPerAP),
    );

    if (earliestAllowedMs >= maxSlotMs) {
      return {
        notes: [],
        overflowAmount: packet.remainingAmount,
        burstWindowMs: [earliestAllowedMs, earliestAllowedMs],
        averageAddedDifficulty: 0,
      };
    }

    const baseWindowMs = getTierWindowDurationMs(packet.tier, packet.remainingAmount, grid);
    const initialWindowEnd = Math.min(maxSlotMs, earliestAllowedMs + baseWindowMs);
    const extendedWindowEnd = Math.min(maxSlotMs, initialWindowEnd + grid.barDurationMs * 4.0);

    const workingMerged = existingMergedNotes.slice();
    const generated: Note[] = [];
    const ctx = {
      grid,
      config,
      earliestAllowedMs,
      tier: packet.tier,
    };

    const pickSlots = (winStart: number, winEnd: number): MusicalSlot[] => {
      return grid.slots
        .filter((s) => s.timeMs >= winStart && s.timeMs <= winEnd)
        .sort((a, b) => b.musicalWeight - a.musicalWeight || a.timeMs - b.timeMs);
    };

    // Phase 1: Musical pattern placement inside the primary burst window
    const primarySlots = pickSlots(earliestAllowedMs, initialWindowEnd);
    const extendedSlots = pickSlots(earliestAllowedMs, extendedWindowEnd);

    let remainingNotes = targetNoteCount;
    let lastPlacedLane: Lane = rng.pick(ALL_LANES);
    let lastPlacedHand: 'L' | 'R' = lastPlacedLane <= 1 ? 'L' : 'R';

    const patternWeights = getPatternWeightsForTier(packet.tier);
    const usedSlotIndices = new Set<number>();

    const tryCommit = (candidates: Note[]): boolean => {
      if (candidates.length === 0 || candidates.length > remainingNotes) return false;
      const check = GeneratorValidator.validateCandidates(workingMerged, candidates, ctx);
      if (!check.valid) return false;
      for (const c of candidates) {
        workingMerged.push(c);
        generated.push(c);
        lastPlacedLane = c.lane;
        lastPlacedHand = c.lane <= 1 ? 'L' : 'R';
      }
      remainingNotes -= candidates.length;
      return true;
    };

    const nextId = () => `junk_${packet.id}_${++JunkGenerator.idCounter}`;

    const tryPatternAtAnchor = (
      anchor: MusicalSlot,
      pool: MusicalSlot[],
      pattern: JunkPatternType,
    ): boolean => {
      const idxInPool = pool.findIndex((s) => s.slotIndex === anchor.slotIndex);
      if (idxInPool < 0) return false;

      // Chronological view of pool starting from anchor
      const chrono = pool
        .filter((s) => s.timeMs >= anchor.timeMs)
        .sort((a, b) => a.timeMs - b.timeMs);
      if (chrono.length === 0) return false;

      const freeLanesAt = (s: MusicalSlot): Lane[] => {
        const blocked = new Set([...s.occupiedLanes, ...s.activeHoldLanes]);
        return ALL_LANES.filter((l) => !blocked.has(l));
      };

      if (pattern === 'accent_single' || pattern === 'alternating_hand') {
        const free = freeLanesAt(anchor);
        if (free.length === 0) return false;
        const targetHand: 'L' | 'R' = lastPlacedHand === 'L' ? 'R' : 'L';
        const handPreferred = free.filter((l) => (targetHand === 'L' ? l <= 1 : l >= 2));
        const choices = handPreferred.length > 0 ? handPreferred : free;
        const lane = rng.pick(choices.filter((l) => l !== lastPlacedLane).length > 0
          ? choices.filter((l) => l !== lastPlacedLane)
          : choices);
        const note: Note = {
          id: nextId(),
          lane,
          timeMs: anchor.timeMs,
          endMs: null,
          kind: 'tap',
          source: 'junk',
          packetId: packet.id,
          patternType: pattern,
          musicalAccent: anchor.musicalWeight,
        };
        if (tryCommit([note])) {
          usedSlotIndices.add(anchor.slotIndex);
          return true;
        }
        return false;
      }

      if (pattern === 'staircase' || pattern === 'mini_stream') {
        const desiredLen = Math.min(remainingNotes, pattern === 'mini_stream' ? rng.int(3, 5) : rng.int(3, 4));
        if (desiredLen < 2 || chrono.length < desiredLen) return false;

        const dir = rng.next() < 0.5 ? 1 : -1;
        const startLane: Lane = dir === 1 ? (rng.next() < 0.6 ? 0 : 1) : (rng.next() < 0.6 ? 3 : 2);
        const stepSlots = chrono.slice(0, desiredLen);
        const candidates: Note[] = [];

        for (let k = 0; k < stepSlots.length; k++) {
          const slot = stepSlots[k];
          if (usedSlotIndices.has(slot.slotIndex)) break;
          const free = freeLanesAt(slot);
          if (free.length === 0) break;

          let desiredLane: Lane;
          if (pattern === 'staircase') {
            desiredLane = (((startLane + dir * k) % 4 + 4) % 4) as Lane;
          } else {
            // Alternating-hand stream
            const wantLeft = (k + (lastPlacedHand === 'L' ? 1 : 0)) % 2 === 0;
            const handLanes = free.filter((l) => (wantLeft ? l <= 1 : l >= 2));
            desiredLane = handLanes.length > 0 ? rng.pick(handLanes) : rng.pick(free);
          }

          const chosenLane = free.includes(desiredLane)
            ? desiredLane
            : rng.pick(free);

          candidates.push({
            id: nextId(),
            lane: chosenLane,
            timeMs: slot.timeMs,
            endMs: null,
            kind: 'tap',
            source: 'junk',
            packetId: packet.id,
            patternType: pattern,
            musicalAccent: slot.musicalWeight,
          });
        }

        if (candidates.length >= 2 && tryCommit(candidates)) {
          for (let k = 0; k < candidates.length; k++) {
            usedSlotIndices.add(stepSlots[k].slotIndex);
          }
          return true;
        }
        return false;
      }

      if (pattern === 'accent_chord') {
        if (remainingNotes < 2 || anchor.subdivision === 16) return false;
        const free = freeLanesAt(anchor);
        if (free.length < 2) return false;
        // Prefer symmetric 1-hand+1-hand jump (e.g. [0,2], [1,3], [0,3], [1,2])
        const leftFree = free.filter((l) => l <= 1);
        const rightFree = free.filter((l) => l >= 2);
        let lanes: Lane[];
        if (leftFree.length > 0 && rightFree.length > 0) {
          lanes = [rng.pick(leftFree), rng.pick(rightFree)];
        } else {
          const shuf = rng.shuffle(free);
          lanes = [shuf[0], shuf[1]];
        }
        const cands: Note[] = lanes.map((lane) => ({
          id: nextId(),
          lane,
          timeMs: anchor.timeMs,
          endMs: null,
          kind: 'tap',
          source: 'junk',
          packetId: packet.id,
          patternType: 'accent_chord',
          musicalAccent: anchor.musicalWeight,
        }));
        if (tryCommit(cands)) {
          usedSlotIndices.add(anchor.slotIndex);
          return true;
        }
        return false;
      }

      if (pattern === 'controlled_minijack') {
        if (remainingNotes < 2) return false;
        // Pick two slots ~125-185ms apart on the same lane
        const secondSlot = chrono.find(
          (s) =>
            !usedSlotIndices.has(s.slotIndex) &&
            s.timeMs - anchor.timeMs >= config.generator.minSameLaneGapMs &&
            s.timeMs - anchor.timeMs <= config.generator.jackThresholdMs - 15,
        );
        if (!secondSlot) return false;
        const free1 = new Set(freeLanesAt(anchor));
        const commonFree = freeLanesAt(secondSlot).filter((l) => free1.has(l));
        if (commonFree.length === 0) return false;
        const lane = rng.pick(commonFree);
        const cands: Note[] = [anchor, secondSlot].map((s) => ({
          id: nextId(),
          lane,
          timeMs: s.timeMs,
          endMs: null,
          kind: 'tap',
          source: 'junk',
          packetId: packet.id,
          patternType: 'controlled_minijack',
          musicalAccent: s.musicalWeight,
        }));
        if (tryCommit(cands)) {
          usedSlotIndices.add(anchor.slotIndex);
          usedSlotIndices.add(secondSlot.slotIndex);
          return true;
        }
        return false;
      }

      if (pattern === 'junk_hold') {
        if (anchor.subdivision === 16) return false;
        const free = freeLanesAt(anchor);
        if (free.length === 0) return false;
        const holdDurMs = Math.round(grid.beatDurationMs * (rng.next() < 0.6 ? 0.5 : 1.0));
        const endMs = Math.min(maxSlotMs, anchor.timeMs + holdDurMs);
        if (endMs - anchor.timeMs < 140) return false;

        // Try lanes that aren't immediately occupied in original notes
        const shuffled = rng.shuffle(free);
        for (const lane of shuffled) {
          const cand: Note = {
            id: nextId(),
            lane,
            timeMs: anchor.timeMs,
            endMs,
            kind: 'hold',
            source: 'junk',
            packetId: packet.id,
            patternType: 'junk_hold',
            musicalAccent: anchor.musicalWeight,
          };
          if (tryCommit([cand])) {
            usedSlotIndices.add(anchor.slotIndex);
            return true;
          }
        }
        return false;
      }

      return false;
    };

    // Execute patterned passes on primary window, then extended window if capacity needed
    const runPass = (slotsPool: MusicalSlot[], maxAttempts: number) => {
      if (slotsPool.length === 0 || remainingNotes <= 0) return;
      // Bias slightly toward musical weight while preserving burst spread
      const orderedAnchors = slotsPool.slice();
      let attempts = 0;

      while (remainingNotes > 0 && attempts < maxAttempts) {
        attempts++;
        const available = orderedAnchors.filter((s) => !usedSlotIndices.has(s.slotIndex));
        if (available.length === 0) break;

        // Pick from top weighted subset with slight randomness for variety across seeds
        const topSlice = available.slice(0, Math.min(available.length, 10));
        const anchor = rng.pick(topSlice);
        const pattern = rng.weightedPick(patternWeights);

        const ok = tryPatternAtAnchor(anchor, slotsPool, pattern);
        if (!ok) {
          // Fallback to single alternating tap at that anchor
          const okSingle = tryPatternAtAnchor(anchor, slotsPool, 'alternating_hand');
          if (!okSingle) {
            usedSlotIndices.add(anchor.slotIndex);
          }
        }
      }
    };

    runPass(primarySlots, targetNoteCount * 4 + 12);

    // Overflow Step 1: extend burst window up to +2.5 bars if primary window hit physical caps
    if (remainingNotes > 0 && extendedSlots.length > primarySlots.length) {
      runPass(extendedSlots, remainingNotes * 4 + 10);
    }

    // Overflow Step 2: sweep any remaining valid slots across extended window deterministically
    if (remainingNotes > 0) {
      const sweep = extendedSlots
        .filter((s) => !usedSlotIndices.has(s.slotIndex))
        .sort((a, b) => a.timeMs - b.timeMs);
      for (const s of sweep) {
        if (remainingNotes <= 0) break;
        const ok = tryPatternAtAnchor(s, extendedSlots, 'alternating_hand');
        if (!ok) {
          // Last attempt: any free lane single tap
          for (const lane of rng.shuffle(ALL_LANES)) {
            const tap: Note = {
              id: nextId(),
              lane,
              timeMs: s.timeMs,
              endMs: null,
              kind: 'tap',
              source: 'junk',
              packetId: packet.id,
              patternType: 'accent_single',
              musicalAccent: s.musicalWeight,
            };
            if (tryCommit([tap])) break;
          }
        }
      }
    }

    const placedRatio = generated.length / Math.max(1, targetNoteCount);
    const overflowAmount = Math.max(
      0,
      Math.round((1 - placedRatio) * packet.remainingAmount * 100) / 100,
    );

    const avgDiff = generated.length === 0
      ? 0
      : generated.reduce(
        (sum, n) => sum + DifficultyAnalyzer.evaluateWindow(workingMerged, n.timeMs, config).mergedDifficulty,
        0,
      ) / generated.length;

    const minGen = generated.length > 0 ? Math.min(...generated.map((n) => n.timeMs)) : earliestAllowedMs;
    const maxGen = generated.length > 0 ? Math.max(...generated.map((n) => n.endMs ?? n.timeMs)) : initialWindowEnd;

    return {
      notes: generated.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane),
      overflowAmount,
      burstWindowMs: [minGen, maxGen],
      averageAddedDifficulty: avgDiff,
    };
  }
}
