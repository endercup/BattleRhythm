import { cloneBalanceConfig } from '../config/balance.ts';
import { BotPlayer } from './bot_player.ts';
import { ChartAnalyzer } from './chart_analyzer.ts';
import { CombatEngine } from './combat_engine.ts';
import { DifficultyAnalyzer } from './difficulty_analyzer.ts';
import { GeneratorValidator } from './generator_validator.ts';
import { JudgementEngine } from './judgement_engine.ts';
import { JunkGenerator } from './junk_generator.ts';
import { computeOsuManiaTimingWindows, DEFAULT_OSU_OD } from './osu_judgement.ts';
import { hashSeed } from './prng.ts';
import { ScoreEngine } from './score_engine.ts';
import { clampPlaybackRate } from './solo_grade.ts';
import type {
  AttackPacket,
  BalanceConfig,
  BotProfileConfig,
  CombatEffect,
  JudgementPopup,
  Lane,
  MatchMode,
  MatchResult,
  MatchSnapshot,
  MatchTelemetry,
  MusicalGrid,
  Note,
  PlayerStateSnapshot,
  PlayerTelemetry,
  ReplayData,
  ReplayInputEvent,
  SongDefinition,
} from './types.ts';

export interface PlayerSetup {
  label: string;
  botProfile?: BotProfileConfig;
}

export interface MatchEngineOptions {
  song: SongDefinition;
  matchSeed: number;
  mode?: MatchMode;
  playbackRate?: number;
  p1: PlayerSetup;
  p2: PlayerSetup;
  p1PickId?: string;
  p2PickId?: string;
  config?: Partial<BalanceConfig>;
  recordReplay?: boolean;
}

class PlayerRuntime {
  readonly judgement: JudgementEngine;
  readonly score: ScoreEngine;
  readonly combat: CombatEngine;
  readonly mergedNotes: Note[];
  readonly packetEarliestById = new Map<string, number>();

  bot: BotPlayer | null = null;
  totalJunkSpawned = 0;
  totalJunkOverflow = 0;
  originalMissDuringJunkWindow = 0;
  peakLocalMergedNPS = 0;
  peakMergedDifficulty = 0;

  constructor(
    readonly playerIndex: 0 | 1,
    public label: string,
    readonly song: SongDefinition,
    readonly grid: MusicalGrid,
    readonly config: BalanceConfig,
    matchSeed: number,
    readonly playbackRate: number,
    botProfile?: BotProfileConfig,
  ) {
    this.mergedNotes = song.notes.map((n) => ({ ...n }));
    const origJudgementUnits = song.notes.reduce(
      (sum, n) => sum + (n.kind === 'hold' ? 2 : 1),
      0,
    );
    this.score = new ScoreEngine(origJudgementUnits, config);
    this.combat = new CombatEngine(playerIndex, grid, config, matchSeed);

    this.judgement = new JudgementEngine(this.mergedNotes, config, {
      onNoteJudged: (state) => {
        this.score.recordJudgement(state);
        if (state.note.source === 'original' && state.judgement === 'miss') {
          const hasNearbyJunk = this.mergedNotes.some(
            (n) => n.source === 'junk' && Math.abs(n.timeMs - state.note.timeMs) <= 600,
          );
          if (hasNearbyJunk) {
            this.originalMissDuringJunkWindow++;
          }
        }
      },
      onHoldTailJudged: (state, tailTier, tailErrorMs) => {
        this.score.recordTailJudgement(state, tailTier, tailErrorMs);
      },
      onBeatPointResolved: (res) => {
        this.combat.onBeatPointResolved(res.combatJudgement, res.composition);
      },
      onHoldCompleted: (state) => {
        this.combat.onHoldComplete(state.note, state.tailJudgement ?? 'perfect');
      },
      onHoldBroken: () => {
        this.combat.onHoldBreak();
      },
    }, playbackRate);

    if (botProfile) {
      this.bot = new BotPlayer(playerIndex, botProfile, grid, config, matchSeed);
    }
  }

  getLocalNPS(timeMs: number): { original: number; merged: number; activeJunk: number } {
    let original = 0;
    let merged = 0;
    let activeJunk = 0;
    for (const n of this.mergedNotes) {
      if (n.timeMs >= timeMs - 500 && n.timeMs < timeMs + 500) {
        merged++;
        if (n.source === 'original') original++;
      }
      if (n.source === 'junk' && n.timeMs >= timeMs - 200 && n.timeMs <= timeMs + 1400) {
        activeJunk++;
      }
    }
    return { original, merged, activeJunk };
  }

  toTelemetry(): PlayerTelemetry {
    return {
      totalChargeEarned: this.combat.totalChargeEarned,
      chargeFromOriginal: this.combat.chargeFromOriginal,
      chargeFromJunk: this.combat.chargeFromJunk,
      chargeFromMerged: this.combat.chargeFromMerged,
      chargeFromHold: this.combat.chargeFromHold,
      totalAPGenerated: this.combat.totalAPGenerated,
      totalAPSent: this.combat.totalAPSent,
      totalAPCanceled: this.combat.totalAPCanceled,
      totalAPReceived: this.combat.totalAPReceived,
      totalJunkSpawned: this.totalJunkSpawned,
      totalJunkOverflow: this.totalJunkOverflow,
      originalMissDuringJunkWindow: this.originalMissDuringJunkWindow,
      peakLocalMergedNPS: this.peakLocalMergedNPS,
      peakMergedDifficulty: this.peakMergedDifficulty,
      maxCombatStreak: this.combat.maxCombatStreak,
      maxChartCombo: this.judgement.maxChartCombo,
      fireCount: this.combat.fireCount,
      burstTierCounts: { ...this.combat.burstTierCounts },
    };
  }

  toSnapshot(timeMs: number): PlayerStateSnapshot {
    const nps = this.getLocalNPS(timeMs);
    if (nps.merged > this.peakLocalMergedNPS) {
      this.peakLocalMergedNPS = nps.merged;
    }

    return {
      playerIndex: this.playerIndex,
      label: this.label,
      isBot: this.bot !== null,
      heldLanes: this.judgement.getHeldLanes(),
      chartCombo: this.judgement.chartCombo,
      combatStreak: this.combat.combatStreak,
      attackCharge: this.combat.attackCharge,
      attackBank: this.combat.attackBank,
      maxBank: this.config.combat.maxBank,
      fireCooldownRemainingMs: this.combat.getFireCooldownRemainingMs(timeMs),
      canFireOffensive: this.combat.canFireOffensive(timeMs),
      canFireDefensive: this.combat.canFireDefensive(timeMs),
      pendingIncomingTotal: this.combat.getPendingIncomingTotal(),
      incomingQueue: this.combat.incomingQueue.filter((p) => p.status === 'pending'),
      activeNotes: this.judgement.getUpcomingStates(
        timeMs,
        240 * this.playbackRate,
        2200 * this.playbackRate,
      ),
      score: this.score.getBreakdown(),
      telemetry: this.toTelemetry(),
      lastPopup: this.judgement.lastPopup,
      recentPopups: this.judgement.getRecentPopups(timeMs, 700),
      localOriginalNPS: nps.original,
      localMergedNPS: nps.merged,
      activeJunkCount: nps.activeJunk,
    };
  }
}

/**
 * Deterministic 1v1 Match Engine orchestrating both players, Junk routing,
 * combat effects, replay logging, and post-match chart auditing.
 */
export class MatchEngine {
  readonly song: SongDefinition;
  readonly config: BalanceConfig;
  readonly grid: MusicalGrid;
  readonly matchSeed: number;
  readonly mode: MatchMode;
  readonly playbackRate: number;

  private players: [PlayerRuntime, PlayerRuntime];
  private currentTimeMs = 0;
  private finished = false;
  private result: MatchResult | null = null;
  private effects: CombatEffect[] = [];
  private effectSeq = 0;
  private debugInjectSeq = 0;

  private recordReplay: boolean;
  private replayEvents: ReplayInputEvent[] = [];
  private p1PickId: string;
  private p2PickId: string;
  private p1BotProfile?: BotProfileConfig;
  private p2BotProfile?: BotProfileConfig;

  constructor(options: MatchEngineOptions) {
    this.song = options.song;
    this.matchSeed = options.matchSeed;
    this.mode = options.mode ?? 'battle';
    this.playbackRate = clampPlaybackRate(options.playbackRate ?? 1.0);
    this.config = cloneBalanceConfig(options.config);
    if (!options.config?.timing) {
      this.config.timing = computeOsuManiaTimingWindows(
        this.song.overallDifficulty ?? DEFAULT_OSU_OD,
      );
    }
    this.grid = ChartAnalyzer.analyze(this.song, this.config);
    this.recordReplay = options.recordReplay ?? true;
    this.p1PickId = options.p1PickId ?? this.song.id;
    this.p2PickId = options.p2PickId ?? this.song.id;
    this.p1BotProfile = options.p1.botProfile;
    this.p2BotProfile = this.mode === 'solo' ? undefined : options.p2.botProfile;

    this.players = [
      new PlayerRuntime(
        0,
        options.p1.label,
        this.song,
        this.grid,
        this.config,
        this.matchSeed,
        this.playbackRate,
        options.p1.botProfile,
      ),
      new PlayerRuntime(
        1,
        options.p2.label,
        this.song,
        this.grid,
        this.config,
        this.matchSeed,
        this.playbackRate,
        this.mode === 'solo' ? undefined : options.p2.botProfile,
      ),
    ];
  }

  getTimeMs(): number {
    return this.currentTimeMs;
  }

  isFinished(): boolean {
    return this.finished;
  }

  /** Allows switching P1 between manual play and Auto-Play Watch Bot dynamically. */
  setPlayerBot(playerIndex: 0 | 1, botProfile: BotProfileConfig | undefined): void {
    const p = this.players[playerIndex];
    if (botProfile) {
      p.bot = new BotPlayer(playerIndex, botProfile, this.grid, this.config, this.matchSeed);
    } else {
      p.bot = null;
    }
  }

  handleInputDown(playerIndex: 0 | 1, lane: Lane, timeMs: number): JudgementPopup | null {
    if (this.finished) return null;
    if (this.recordReplay) {
      this.replayEvents.push({ timeMs, playerIndex, type: 'lane_down', lane });
    }
    const judged = this.players[playerIndex].judgement.handleKeyDown(lane, timeMs);
    return judged ? this.players[playerIndex].judgement.lastPopup : null;
  }

  handleInputUp(playerIndex: 0 | 1, lane: Lane, timeMs: number): void {
    if (this.finished) return;
    if (this.recordReplay) {
      this.replayEvents.push({ timeMs, playerIndex, type: 'lane_up', lane });
    }
    this.players[playerIndex].judgement.handleKeyUp(lane, timeMs);
  }

  triggerFire(playerIndex: 0 | 1, timeMs: number): boolean {
    if (this.finished || this.mode === 'solo') return false;
    const player = this.players[playerIndex];
    const outcome = player.combat.fire(timeMs);
    if (!outcome.fired) return false;

    if (this.recordReplay) {
      this.replayEvents.push({ timeMs, playerIndex, type: 'fire' });
    }
    this.processFireOutcome(playerIndex, outcome.canceledAmount, outcome.sentPacket, timeMs);
    return true;
  }

  /**
   * Debug / Balance Sandbox helper: injects a synthetic Junk burst directly into target player's queue.
   */
  injectDebugAttack(targetPlayer: 0 | 1, amount: number, timeMs = this.currentTimeMs): AttackPacket {
    const sourcePlayer: 0 | 1 = targetPlayer === 0 ? 1 : 0;
    const target = this.players[targetPlayer];
    const settleAtMs = target.combat.computeSettleAtMs(timeMs);
    const earliestNoteMs = JunkGenerator.computeEarliestAllowedMs(settleAtMs, this.config);
    const tier = target.combat.classifyTier(amount);
    const seq = ++this.debugInjectSeq;
    const pkt: AttackPacket = {
      id: `dbg_p${targetPlayer}_${seq}`,
      sourcePlayer,
      targetPlayer,
      initialAmount: amount,
      remainingAmount: this.mode === 'solo' ? 0 : amount,
      tier,
      createdAtMs: timeMs,
      settleAtMs,
      earliestNoteMs,
      seed: hashSeed(this.matchSeed, 'debug', targetPlayer, seq, Math.round(timeMs)),
      status: this.mode === 'solo' ? 'canceled' : 'pending',
      canceledAmount: this.mode === 'solo' ? amount : 0,
      generatedJunkCount: 0,
      overflowAmount: 0,
    };
    if (this.mode === 'solo') return pkt;
    target.combat.enqueueIncoming(pkt);
    this.pushEffect({
      type: 'attack_sent',
      playerIndex: sourcePlayer,
      amount,
      tier,
      timeMs,
    });
    return pkt;
  }

  private processFireOutcome(
    sourceIndex: 0 | 1,
    canceledAmount: number,
    sentPacket: AttackPacket | null,
    timeMs: number,
  ): void {
    if (canceledAmount > 0) {
      this.pushEffect({
        type: 'attack_canceled',
        playerIndex: sourceIndex,
        amount: canceledAmount,
        timeMs,
      });
    }
    if (sentPacket) {
      const target = this.players[sentPacket.targetPlayer];
      target.combat.enqueueIncoming(sentPacket);
      this.pushEffect({
        type: 'attack_sent',
        playerIndex: sourceIndex,
        amount: sentPacket.initialAmount,
        tier: sentPacket.tier,
        timeMs,
      });
    }
  }

  private pushEffect(partial: Omit<CombatEffect, 'id'>): void {
    this.effects.push({ id: ++this.effectSeq, ...partial });
    if (this.effects.length > 30) {
      this.effects.splice(0, this.effects.length - 30);
    }
  }

  /**
   * Advances simulation up to `timeMs` (ms since song start, can be < 0 during countdown).
   */
  step(timeMs: number): void {
    this.currentTimeMs = timeMs;
    if (this.finished) return;

    if (this.mode === 'solo') {
      const p0 = this.players[0];
      if (p0.bot) {
        const upcoming = p0.judgement.getUpcomingStates(
          timeMs,
          0,
          2200 * this.playbackRate,
        );
        p0.bot.scheduleNotes(upcoming, p0.mergedNotes);
        const actions = p0.bot.popActionsUntil(timeMs);
        for (const act of actions) {
          if (act.type === 'down') {
            this.handleInputDown(0, act.lane, act.timeMs);
          } else {
            this.handleInputUp(0, act.lane, act.timeMs);
          }
        }
      }
      p0.judgement.update(timeMs);
      if (timeMs >= this.song.durationMs) {
        this.finalizeMatch();
      }
      return;
    }

    // 1. Settle ready incoming packets & materialize Junk notes
    for (const player of this.players) {
      const ready = player.combat.popReadyPackets(timeMs);
      for (const pkt of ready) {
        const gen = JunkGenerator.generateForPacket(pkt, player.mergedNotes, this.grid, this.config);
        pkt.generatedJunkCount = gen.notes.length;
        pkt.overflowAmount = gen.overflowAmount;
        player.totalJunkSpawned += gen.notes.length;
        player.totalJunkOverflow += gen.overflowAmount;
        player.packetEarliestById.set(pkt.id, pkt.earliestNoteMs);

        if (gen.notes.length > 0) {
          player.mergedNotes.push(...gen.notes);
          player.mergedNotes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
          player.judgement.addNotes(gen.notes);
          const junkUnits = gen.notes.reduce((sum, n) => sum + (n.kind === 'hold' ? 2 : 1), 0);
          player.score.registerIncomingJunk(junkUnits);

          this.pushEffect({
            type: 'junk_spawned',
            playerIndex: player.playerIndex,
            amount: gen.notes.length,
            tier: pkt.tier,
            timeMs,
          });
        }
      }
    }

    // 2. Drive Bot players (if attached)
    for (const player of this.players) {
      if (!player.bot) continue;
      const upcoming = player.judgement.getUpcomingStates(timeMs, 0, 2200);
      player.bot.scheduleNotes(upcoming, player.mergedNotes);
      const actions = player.bot.popActionsUntil(timeMs);
      for (const act of actions) {
        if (act.type === 'down') {
          this.handleInputDown(player.playerIndex, act.lane, act.timeMs);
        } else {
          this.handleInputUp(player.playerIndex, act.lane, act.timeMs);
        }
      }

      if (this.config.fireMode === 'manual' || this.config.fireMode === 'hybrid') {
        const pending = player.combat.getPendingPackets();
        const soonest = pending.length > 0 ? pending[0].settleAtMs : null;
        if (
          player.bot.shouldFire(
            timeMs,
            player.combat.attackBank,
            player.combat.getPendingIncomingTotal(),
            soonest,
            player.combat.canFireOffensive(timeMs),
            player.combat.canFireDefensive(timeMs),
          )
        ) {
          this.triggerFire(player.playerIndex, timeMs);
        }
      }
    }

    // 3. Evaluate automatic fire modes ('auto_phrase' / 'hybrid')
    for (const player of this.players) {
      const autoOutcome = player.combat.evaluateAutoFire(timeMs);
      if (autoOutcome && autoOutcome.fired) {
        this.processFireOutcome(
          player.playerIndex,
          autoOutcome.canceledAmount,
          autoOutcome.sentPacket,
          timeMs,
        );
      }
    }

    // 4. Advance note expirations & hold completions
    for (const player of this.players) {
      player.judgement.update(timeMs);
    }

    // 5. Check song completion
    if (timeMs >= this.song.durationMs) {
      this.finalizeMatch();
    }
  }

  /**
   * Runs the entire match headlessly at fixed `stepMs` (default 10ms) for simulation/testing.
   */
  runToCompletion(stepMs = 10): MatchResult {
    for (let t = 0; t <= this.song.durationMs + stepMs; t += stepMs) {
      this.step(t);
      if (this.finished) break;
    }
    if (!this.finished) {
      this.finalizeMatch();
    }
    return this.result!;
  }

  finalizeMatch(): MatchResult {
    if (this.result) return this.result;
    this.finished = true;

    if (this.mode === 'solo') {
      const p0 = this.players[0];
      p0.judgement.update(this.song.durationMs + 1000 * this.playbackRate);
      const peak = DifficultyAnalyzer.computePeakMetrics(p0.mergedNotes, this.config);
      p0.peakLocalMergedNPS = Math.max(p0.peakLocalMergedNPS, peak.peakNPS);
      p0.peakMergedDifficulty = Math.max(p0.peakMergedDifficulty, peak.peakDifficulty);

      const telemetry: MatchTelemetry = {
        songId: this.song.id,
        durationMs: this.song.durationMs,
        mode: this.mode,
        playbackRate: this.playbackRate,
        scoringMode: this.config.scoringMode,
        fireMode: this.config.fireMode,
        auditViolations: 0,
        auditDetails: [],
        players: [p0.toTelemetry(), this.players[1].toTelemetry()],
      };
      const scores: [ReturnType<ScoreEngine['getBreakdown']>, ReturnType<ScoreEngine['getBreakdown']>] = [
        p0.score.getBreakdown(),
        this.players[1].score.getBreakdown(),
      ];
      this.result = {
        winner: 0,
        winReason: 'match_score',
        scores,
        telemetry,
        hitErrors: [p0.score.getHitErrorsMs(), []],
      };
      return this.result;
    }

    // Ensure any lingering notes are closed cleanly
    for (const p of this.players) {
      p.judgement.update(this.song.durationMs + 1000);
      const peak = DifficultyAnalyzer.computePeakMetrics(p.mergedNotes, this.config);
      p.peakLocalMergedNPS = Math.max(p.peakLocalMergedNPS, peak.peakNPS);
      p.peakMergedDifficulty = Math.max(p.peakMergedDifficulty, peak.peakDifficulty);
    }

    const audit0 = GeneratorValidator.auditMergedChart(
      this.players[0].mergedNotes,
      this.grid,
      this.config,
      this.players[0].packetEarliestById,
    );
    const audit1 = GeneratorValidator.auditMergedChart(
      this.players[1].mergedNotes,
      this.grid,
      this.config,
      this.players[1].packetEarliestById,
    );
    const auditDetails = [
      ...audit0.violations.map((v) => `[P1] ${v}`),
      ...audit1.violations.map((v) => `[P2] ${v}`),
    ];

    const telemetry: MatchTelemetry = {
      songId: this.song.id,
      durationMs: this.song.durationMs,
      mode: this.mode,
      playbackRate: this.playbackRate,
      scoringMode: this.config.scoringMode,
      fireMode: this.config.fireMode,
      auditViolations: auditDetails.length,
      auditDetails,
      players: [this.players[0].toTelemetry(), this.players[1].toTelemetry()],
    };

    const scores: [ReturnType<ScoreEngine['getBreakdown']>, ReturnType<ScoreEngine['getBreakdown']>] = [
      this.players[0].score.getBreakdown(),
      this.players[1].score.getBreakdown(),
    ];

    this.result = {
      ...ScoreEngine.resolveMatchWinner(scores, telemetry),
      hitErrors: [
        this.players[0].score.getHitErrorsMs(),
        this.players[1].score.getHitErrorsMs(),
      ],
    };
    return this.result;
  }

  getSnapshot(): MatchSnapshot {
    // Prune visual effects older than 1200ms
    const recentEffects = this.effects.filter((e) => this.currentTimeMs - e.timeMs <= 1200);
    return {
      timeMs: this.currentTimeMs,
      durationMs: this.song.durationMs,
      mode: this.mode,
      playbackRate: this.playbackRate,
      song: this.song,
      attackCutoffMs: this.grid.attackCutoffMs,
      attacksLocked: this.currentTimeMs > this.grid.attackCutoffMs,
      finished: this.finished,
      players: [
        this.players[0].toSnapshot(this.currentTimeMs),
        this.players[1].toSnapshot(this.currentTimeMs),
      ],
      effects: recentEffects,
      result: this.result,
      beatTimesMs: this.grid.beatTimesMs,
      barTimesMs: this.grid.barTimesMs,
      timing: this.config.timing,
    };
  }

  exportReplay(): ReplayData {
    return {
      version: 1,
      mode: this.mode,
      playbackRate: this.playbackRate,
      matchSeed: this.matchSeed,
      songId: this.song.id,
      p1PickId: this.p1PickId,
      p2PickId: this.p2PickId,
      balanceSnapshot: cloneBalanceConfig(this.config),
      p1IsBot: this.p1BotProfile !== undefined,
      p2IsBot: this.p2BotProfile !== undefined,
      p1BotProfile: this.p1BotProfile,
      p2BotProfile: this.p2BotProfile,
      events: this.replayEvents.slice().sort((a, b) => a.timeMs - b.timeMs),
    };
  }
}
