import { JunkGenerator } from './junk_generator.ts';
import { hashSeed } from './prng.ts';
import type {
  AttackPacket,
  BalanceConfig,
  BurstTier,
  CombatJudgement,
  JudgementTier,
  MusicalGrid,
  Note,
} from './types.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface FireOutcome {
  fired: boolean;
  reason?: string;
  canceledAmount: number;
  sentPacket: AttackPacket | null;
}

/**
 * Manages Combat Streak, continuous Attack Charge -> Attack Bank,
 * Incoming Attack Queue, FIFO cancellation, beat-quantized delay, and firing modes.
 */
export class CombatEngine {
  combatStreak = 0;
  maxCombatStreak = 0;
  attackCharge = 0;
  attackBank = 0;
  lastFireTimeMs = -99999;

  incomingQueue: AttackPacket[] = [];
  readonly densityNorm: number;

  // Telemetry counters
  totalChargeEarned = 0;
  chargeFromOriginal = 0;
  chargeFromJunk = 0;
  chargeFromMerged = 0;
  chargeFromHold = 0;
  totalAPGenerated = 0;
  totalAPSent = 0;
  totalAPCanceled = 0;
  totalAPReceived = 0;
  fireCount = 0;
  burstTierCounts: Record<BurstTier, number> = {
    skirmish: 0,
    assault: 0,
    overdrive: 0,
  };

  private packetSeq = 0;
  private lastAutoPhraseIdx = -1;

  constructor(
    readonly playerIndex: 0 | 1,
    private readonly grid: MusicalGrid,
    private readonly config: BalanceConfig,
    private readonly matchSeed: number,
  ) {
    const c = config.combat;
    const rawNorm = Math.pow(c.densityRefBPS / Math.max(1.0, grid.chartBPS), c.densityExponent);
    this.densityNorm = clamp(rawNorm, c.densityMinMult, c.densityMaxMult);
  }

  getStreakMultiplier(streak: number): number {
    for (const tier of this.config.combat.streakTiers) {
      if (streak >= tier.minStreak) return tier.multiplier;
    }
    return 1.0;
  }

  /**
   * Computes theoretical loop rebound factor per AP at given streak for balance auditing.
   */
  computeMaxLoopReboundPerAP(): number {
    const c = this.config.combat;
    const maxMult = this.config.combat.streakTiers[0]?.multiplier ?? 1.75;
    const notesPerAP = this.config.generator.junkNotesPerAP;
    // Assume ~0.85 unique pure-junk beat-points per AP on average
    return 0.85 * notesPerAP * c.baseAPPerBeat * this.densityNorm * maxMult * c.junkChargeFactor;
  }

  onBeatPointResolved(
    combatJudgement: CombatJudgement,
    composition: 'original' | 'junk' | 'merged',
  ): void {
    const c = this.config.combat;

    if (combatJudgement === 'perfect') {
      this.combatStreak++;
      if (this.combatStreak > this.maxCombatStreak) {
        this.maxCombatStreak = this.combatStreak;
      }

      const streakMult = this.getStreakMultiplier(this.combatStreak);
      const sourceFactor =
        composition === 'junk'
          ? c.junkChargeFactor
          : composition === 'merged'
          ? c.mergedChordChargeFactor
          : 1.0;

      const delta = c.baseAPPerBeat * this.densityNorm * streakMult * sourceFactor;
      this.addCharge(delta, composition);
    } else if (combatJudgement === 'great' || combatJudgement === 'good') {
      // Streak resets, but attackCharge & attackBank are preserved! (No drop-to-cash-out trap)
      this.combatStreak = 0;
    } else {
      // Miss resets streak and fractional charge, but banked integer AP is never destroyed
      this.combatStreak = 0;
      this.attackCharge = 0;
    }
  }

  onHoldComplete(note: Note, tailTier: JudgementTier = 'perfect'): void {
    if (tailTier === 'miss') {
      this.onHoldBreak();
      return;
    }
    if (tailTier === 'good' || tailTier === 'meh') {
      this.combatStreak = 0;
      return;
    }
    const c = this.config.combat;
    const durMs = Math.max(100, (note.endMs ?? note.timeMs + 250) - note.timeMs);
    const rawBonus = clamp(c.holdBonusMin + (durMs / 1000) * 0.25, c.holdBonusMin, c.holdBonusMax);
    const tierMult = tailTier === 'great' ? 0.5 : 1.0;
    const delta =
      rawBonus * this.densityNorm * 0.45 * tierMult * (note.source === 'junk' ? c.junkChargeFactor : 1.0);
    this.addCharge(delta, 'hold');
  }

  onHoldBreak(): void {
    this.combatStreak = 0;
    this.attackCharge = 0;
  }

  private addCharge(amount: number, bucket: 'original' | 'junk' | 'merged' | 'hold'): void {
    const maxBank = this.config.combat.maxBank;
    if (this.attackBank >= maxBank) {
      this.attackCharge = 0;
      return;
    }

    this.totalChargeEarned += amount;
    if (bucket === 'original') this.chargeFromOriginal += amount;
    else if (bucket === 'junk') this.chargeFromJunk += amount;
    else if (bucket === 'merged') this.chargeFromMerged += amount;
    else this.chargeFromHold += amount;

    this.attackCharge += amount;
    while (this.attackCharge >= 1.0 && this.attackBank < maxBank) {
      this.attackCharge -= 1.0;
      this.attackBank++;
      this.totalAPGenerated++;
    }
    if (this.attackBank >= maxBank) {
      this.attackCharge = 0;
    }
  }

  getPendingIncomingTotal(): number {
    let sum = 0;
    for (const p of this.incomingQueue) {
      if (p.status === 'pending') sum += p.remainingAmount;
    }
    return sum;
  }

  getPendingPackets(): AttackPacket[] {
    return this.incomingQueue
      .filter((p) => p.status === 'pending' && p.remainingAmount > 0)
      .sort((a, b) => a.settleAtMs - b.settleAtMs);
  }

  getFireCooldownRemainingMs(timeMs: number): number {
    return Math.max(0, this.lastFireTimeMs + this.config.combat.fireCooldownMs - timeMs);
  }

  canFireOffensive(timeMs: number): boolean {
    return (
      timeMs <= this.grid.attackCutoffMs &&
      this.getFireCooldownRemainingMs(timeMs) <= 0 &&
      this.attackBank >= this.config.combat.minFireAP
    );
  }

  canFireDefensive(timeMs: number): boolean {
    return (
      timeMs <= this.grid.attackCutoffMs &&
      this.getFireCooldownRemainingMs(timeMs) <= 0 &&
      this.getPendingIncomingTotal() > 0 &&
      this.attackBank >= 1
    );
  }

  classifyTier(amount: number): BurstTier {
    if (amount <= this.config.combat.skirmishMaxAP) return 'skirmish';
    if (amount <= this.config.combat.assaultMaxAP) return 'assault';
    return 'overdrive';
  }

  /**
   * Computes beat-quantized settlement delay snapped to next 2-beat boundary,
   * clamped within [minDelayMs, maxDelayMs].
   */
  computeSettleAtMs(nowMs: number): number {
    const c = this.config.combat;
    const rawTarget = nowMs + c.targetDelayMs;
    const twoBeatMs = this.grid.beatDurationMs * 2;
    const anchor = this.grid.firstNoteMs;
    const steps = Math.ceil((rawTarget - anchor) / twoBeatMs);
    const snapped = Math.round(anchor + steps * twoBeatMs);
    return clamp(snapped, nowMs + c.minDelayMs, nowMs + c.maxDelayMs);
  }

  /**
   * Executes an attack / defense dispatch from this player's Attack Bank.
   * Priority 1: Cancel own pending incoming packets FIFO.
   * Priority 2: Send remaining AP (up to maxSingleBurstAP) to opponent.
   */
  fire(timeMs: number, forceBypassMin = false): FireOutcome {
    const c = this.config.combat;
    if (timeMs > this.grid.attackCutoffMs) {
      return { fired: false, reason: 'past_cutoff', canceledAmount: 0, sentPacket: null };
    }
    if (this.getFireCooldownRemainingMs(timeMs) > 0) {
      return { fired: false, reason: 'cooldown', canceledAmount: 0, sentPacket: null };
    }

    const pendingTotal = this.getPendingIncomingTotal();
    const minNeeded = pendingTotal > 0 ? 1 : c.minFireAP;
    if (!forceBypassMin && this.attackBank < minNeeded) {
      return { fired: false, reason: 'insufficient_ap', canceledAmount: 0, sentPacket: null };
    }
    if (this.attackBank <= 0) {
      return { fired: false, reason: 'empty_bank', canceledAmount: 0, sentPacket: null };
    }

    let availableToSpend = Math.min(this.attackBank, c.maxSingleBurstAP);
    this.attackBank -= availableToSpend;
    this.lastFireTimeMs = timeMs;
    this.fireCount++;

    // Step 1: FIFO cancellation of own pending incoming attacks
    let canceledAmount = 0;
    for (const pkt of this.getPendingPackets()) {
      if (availableToSpend <= 0) break;
      const cancel = Math.min(availableToSpend, pkt.remainingAmount);
      pkt.remainingAmount -= cancel;
      pkt.canceledAmount += cancel;
      availableToSpend -= cancel;
      canceledAmount += cancel;
      if (pkt.remainingAmount <= 0) {
        pkt.status = 'canceled';
      }
    }
    this.totalAPCanceled += canceledAmount;

    // Step 2: Send leftover AP to opponent (with tier initiative launch bonus!)
    let sentPacket: AttackPacket | null = null;
    if (availableToSpend > 0) {
      const targetPlayer: 0 | 1 = this.playerIndex === 0 ? 1 : 0;
      const settleAtMs = this.computeSettleAtMs(timeMs);
      const earliestNoteMs = JunkGenerator.computeEarliestAllowedMs(settleAtMs, this.config);
      const tier = this.classifyTier(availableToSpend);
      const launchBonus =
        tier === 'overdrive'
          ? c.overdriveLaunchBonusAP
          : tier === 'assault'
          ? c.assaultLaunchBonusAP
          : 0;
      const launchedAmount = availableToSpend + launchBonus;
      const seq = ++this.packetSeq;
      const id = `pkt_p${this.playerIndex}_${seq}`;

      sentPacket = {
        id,
        sourcePlayer: this.playerIndex,
        targetPlayer,
        initialAmount: launchedAmount,
        remainingAmount: launchedAmount,
        tier,
        createdAtMs: timeMs,
        settleAtMs,
        earliestNoteMs,
        seed: hashSeed(this.matchSeed, this.playerIndex, seq, Math.round(timeMs)),
        status: 'pending',
        canceledAmount: 0,
        generatedJunkCount: 0,
        overflowAmount: 0,
      };
      this.totalAPSent += launchedAmount;
      this.burstTierCounts[tier]++;
    }

    return {
      fired: true,
      canceledAmount,
      sentPacket,
    };
  }

  enqueueIncoming(packet: AttackPacket): void {
    this.incomingQueue.push(packet);
    this.totalAPReceived += packet.initialAmount;
  }

  /**
   * Pops all incoming packets whose settleAtMs <= timeMs.
   */
  popReadyPackets(timeMs: number): AttackPacket[] {
    const ready: AttackPacket[] = [];
    for (const pkt of this.incomingQueue) {
      if (pkt.status === 'pending' && timeMs >= pkt.settleAtMs) {
        pkt.status = 'settled';
        if (pkt.remainingAmount > 0) {
          ready.push(pkt);
        } else {
          pkt.status = 'canceled';
        }
      }
    }
    return ready;
  }

  /**
   * Handles automatic fire modes ('auto_phrase' and 'hybrid') during match ticks.
   */
  evaluateAutoFire(timeMs: number): FireOutcome | null {
    if (timeMs > this.grid.attackCutoffMs) return null;
    if (this.getFireCooldownRemainingMs(timeMs) > 0) return null;
    if (this.attackBank <= 0) return null;

    const mode = this.config.fireMode;
    if (mode === 'manual') return null;

    // Both auto_phrase and hybrid auto-cancel imminent incoming packets
    const pending = this.getPendingPackets();
    if (pending.length > 0) {
      const soonest = pending[0];
      if (soonest.settleAtMs - timeMs <= this.config.combat.autoCancelImminentMs) {
        return this.fire(timeMs);
      }
    }

    if (mode === 'auto_phrase') {
      // Fire on 4-bar phrase boundaries when bank >= autoPhraseMinAP
      const phrases = this.grid.phraseTimesMs;
      for (let i = 0; i < phrases.length; i++) {
        if (i > this.lastAutoPhraseIdx && timeMs >= phrases[i] && timeMs <= phrases[i] + 120) {
          this.lastAutoPhraseIdx = i;
          if (this.attackBank >= this.config.combat.autoPhraseMinAP) {
            return this.fire(timeMs);
          }
        }
      }
    }

    return null;
  }
}
