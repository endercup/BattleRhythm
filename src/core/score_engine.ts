import type {
  BalanceConfig,
  JudgementTier,
  MatchResult,
  MatchTelemetry,
  NoteRuntimeState,
  ScoreBreakdown,
} from './types.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Tracks Original Chart Score (0..100%), EX Precision, Junk statistics,
 * and configurable Match Score models (leak_penalty | pure_pressure | junk_bonus)
 * aligned with osu!mania 6-tier judgements (MAX/300/200/100/50/Miss) + LN tails.
 */
export class ScoreEngine {
  private originalTotal: number;
  private originalJudged = 0;
  private originalPurePerfect = 0;
  private originalPerfect = 0;
  private originalGreat = 0;
  private originalGood = 0;
  private originalMeh = 0;
  private originalMiss = 0;

  private junkReceived = 0;
  private junkJudged = 0;
  private junkPurePerfect = 0;
  private junkPerfect = 0;
  private junkGreat = 0;
  private junkGood = 0;
  private junkMeh = 0;
  private junkMiss = 0;

  private absErrorSum = 0;
  private absErrorCount = 0;
  private signedErrorCount = 0;
  private signedErrorMean = 0;
  private signedErrorM2 = 0;
  private readonly hitErrorsMs: number[] = [];

  constructor(
    originalNoteCount: number,
    private readonly config: BalanceConfig,
  ) {
    this.originalTotal = Math.max(1, originalNoteCount);
  }

  registerIncomingJunk(count: number): void {
    this.junkReceived += count;
  }

  private recordTier(
    source: 'original' | 'junk',
    tier: JudgementTier,
    hitErrorMs: number | null,
  ): void {
    if (hitErrorMs !== null && tier !== 'miss') {
      this.absErrorSum += Math.abs(hitErrorMs);
      this.absErrorCount++;
      if (source === 'original') {
        this.hitErrorsMs.push(hitErrorMs);
        this.signedErrorCount++;
        const delta = hitErrorMs - this.signedErrorMean;
        this.signedErrorMean += delta / this.signedErrorCount;
        const delta2 = hitErrorMs - this.signedErrorMean;
        this.signedErrorM2 += delta * delta2;
      }
    }

    if (source === 'original') {
      this.originalJudged++;
      if (tier === 'purePerfect') {
        this.originalPurePerfect++;
        this.originalPerfect++;
      } else if (tier === 'perfect') {
        this.originalPerfect++;
      } else if (tier === 'great') {
        this.originalGreat++;
      } else if (tier === 'good') {
        this.originalGood++;
      } else if (tier === 'meh') {
        this.originalMeh++;
      } else {
        this.originalMiss++;
      }
    } else {
      this.junkJudged++;
      if (tier === 'purePerfect') {
        this.junkPurePerfect++;
        this.junkPerfect++;
      } else if (tier === 'perfect') {
        this.junkPerfect++;
      } else if (tier === 'great') {
        this.junkGreat++;
      } else if (tier === 'good') {
        this.junkGood++;
      } else if (tier === 'meh') {
        this.junkMeh++;
      } else {
        this.junkMiss++;
      }
    }
  }

  recordJudgement(state: NoteRuntimeState): void {
    const tier = state.judgement ?? 'miss';
    this.recordTier(state.note.source, tier, state.hitErrorMs);
  }

  recordTailJudgement(
    state: NoteRuntimeState,
    tailTier: JudgementTier,
    tailErrorMs: number | null,
  ): void {
    this.recordTier(state.note.source, tailTier, tailErrorMs);
  }

  recordHoldBreak(_source: 'original' | 'junk'): void {
    // Hold tail misses are recorded explicitly via recordTailJudgement
  }

  getHitErrorsMs(): number[] {
    return this.hitErrorsMs.slice();
  }

  getBreakdown(): ScoreBreakdown {
    const sc = this.config.scoring;
    const denom = Math.max(1, this.originalJudged > 0 ? this.originalJudged : 1);
    const earned = Math.max(
      0,
      this.originalPerfect * sc.perfectWeight +
        this.originalGreat * sc.greatWeight +
        this.originalGood * sc.goodWeight +
        this.originalMeh * sc.mehWeight +
        this.originalMiss * sc.missWeight,
    );

    const chartScore = this.originalJudged === 0
      ? 100
      : clamp((earned / denom) * 100, 0, 100);

    const totalJudgedAll = this.originalJudged + this.junkJudged;
    const totalPure = this.originalPurePerfect + this.junkPurePerfect;
    const exPrecision = totalJudgedAll === 0 ? 100 : (totalPure / totalJudgedAll) * 100;

    const junkLeakagePct =
      this.junkGreat * sc.leakPenaltyGreatPct +
      this.junkGood * sc.leakPenaltyGoodPct +
      this.junkMeh * sc.leakPenaltyMehPct +
      this.junkMiss * sc.leakPenaltyMissPct;

    const junkBonusPct =
      this.junkPerfect * sc.junkBonusPerfectPct -
      this.junkMiss * sc.junkBonusMissPct;

    let matchScore = chartScore;
    if (this.config.scoringMode === 'leak_penalty') {
      matchScore = clamp(chartScore - junkLeakagePct, 0, 100);
    } else if (this.config.scoringMode === 'junk_bonus') {
      matchScore = clamp(chartScore + junkBonusPct, 0, 125);
    }

    const meanAbsErrorMs = this.absErrorCount === 0 ? 0 : this.absErrorSum / this.absErrorCount;
    const meanSignedErrorMs = this.signedErrorCount === 0 ? 0 : this.signedErrorMean;
    const stdDevErrorMs = this.signedErrorCount === 0
      ? 0
      : Math.sqrt(this.signedErrorM2 / this.signedErrorCount);
    const unstableRate = stdDevErrorMs * 10;

    return {
      originalTotal: this.originalTotal,
      originalJudged: this.originalJudged,
      originalPurePerfect: this.originalPurePerfect,
      originalPerfect: this.originalPerfect,
      originalGreat: this.originalGreat,
      originalGood: this.originalGood,
      originalMeh: this.originalMeh,
      originalMiss: this.originalMiss,
      junkReceived: this.junkReceived,
      junkJudged: this.junkJudged,
      junkPurePerfect: this.junkPurePerfect,
      junkPerfect: this.junkPerfect,
      junkGreat: this.junkGreat,
      junkGood: this.junkGood,
      junkMeh: this.junkMeh,
      junkMiss: this.junkMiss,
      chartScore,
      exPrecision,
      junkLeakagePct,
      junkBonusPct,
      matchScore,
      meanAbsErrorMs,
      meanSignedErrorMs,
      stdDevErrorMs,
      unstableRate,
    };
  }

  static resolveMatchWinner(
    scores: [ScoreBreakdown, ScoreBreakdown],
    telemetry: MatchTelemetry,
  ): MatchResult {
    const [s0, s1] = scores;
    const eps = 1e-4;

    let winner: 0 | 1 | 'draw' = 'draw';
    let winReason: MatchResult['winReason'] = 'draw';

    if (Math.abs(s0.matchScore - s1.matchScore) > eps) {
      winner = s0.matchScore > s1.matchScore ? 0 : 1;
      winReason = 'match_score';
    } else if (Math.abs(s0.exPrecision - s1.exPrecision) > eps) {
      winner = s0.exPrecision > s1.exPrecision ? 0 : 1;
      winReason = 'ex_precision';
    } else if (telemetry.players[0].totalAPSent !== telemetry.players[1].totalAPSent) {
      winner = telemetry.players[0].totalAPSent > telemetry.players[1].totalAPSent ? 0 : 1;
      winReason = 'attack_sent';
    } else if (Math.abs(s0.meanAbsErrorMs - s1.meanAbsErrorMs) > 0.01) {
      winner = s0.meanAbsErrorMs < s1.meanAbsErrorMs ? 0 : 1;
      winReason = 'timing_error';
    }

    return {
      winner,
      winReason,
      scores,
      telemetry,
    };
  }
}
