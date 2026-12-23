import {
  classifyOsuHoldTail,
  classifyOsuTapHit,
  computeOsuManiaTailWindows,
} from './osu_judgement.ts';
import type {
  BalanceConfig,
  CombatJudgement,
  JudgementPopup,
  JudgementTier,
  Lane,
  Note,
  NoteRuntimeState,
} from './types.ts';

export interface BeatPointResolution {
  bucketMs: number;
  combatJudgement: CombatJudgement;
  composition: 'original' | 'junk' | 'merged';
  notes: NoteRuntimeState[];
}

export interface JudgementCallbacks {
  onNoteJudged?: (state: NoteRuntimeState) => void;
  onHoldTailJudged?: (
    state: NoteRuntimeState,
    tailTier: JudgementTier,
    tailErrorMs: number | null,
  ) => void;
  onBeatPointResolved?: (resolution: BeatPointResolution) => void;
  onHoldCompleted?: (state: NoteRuntimeState) => void;
  onHoldBroken?: (state: NoteRuntimeState) => void;
}

const TIER_RANK: Record<JudgementTier, number> = {
  purePerfect: 5,
  perfect: 5,
  great: 4,
  good: 3,
  meh: 2,
  miss: 1,
};

function toCombatJudgement(tier: JudgementTier): CombatJudgement {
  if (tier === 'purePerfect' || tier === 'perfect') return 'perfect';
  if (tier === 'great') return 'great';
  if (tier === 'good' || tier === 'meh') return 'good';
  return 'miss';
}

/**
 * 4K Mania Timing & Hold Judgement Engine with Beat-Point Grouping.
 * Indexes notes by unique ID so dynamic Junk insertion never invalidates references.
 */
export class JudgementEngine {
  private statesById = new Map<string, NoteRuntimeState>();
  private laneQueues: [NoteRuntimeState[], NoteRuntimeState[], NoteRuntimeState[], NoteRuntimeState[]] = [
    [],
    [],
    [],
    [],
  ];
  private beatBuckets = new Map<number, NoteRuntimeState[]>();
  private resolvedBuckets = new Set<number>();

  private heldLanes: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  private activeHoldsByLane: [
    NoteRuntimeState | null,
    NoteRuntimeState | null,
    NoteRuntimeState | null,
    NoteRuntimeState | null,
  ] = [null, null, null, null];

  chartCombo = 0;
  maxChartCombo = 0;
  lastPopup: JudgementPopup | null = null;
  private recentPopups: JudgementPopup[] = [];
  private popupSeq = 0;

  private readonly playbackRate: number;

  constructor(
    initialNotes: readonly Note[],
    private readonly config: BalanceConfig,
    private readonly callbacks: JudgementCallbacks = {},
    playbackRate = 1.0,
  ) {
    this.playbackRate = Math.max(0.5, Math.min(2.0, Number.isFinite(playbackRate) ? playbackRate : 1.0));
    this.addNotes(initialNotes);
  }

  addNotes(notes: readonly Note[]): void {
    const touchedLanes = new Set<Lane>();
    const bucketMs = this.config.timing.beatPointBucketMs;

    for (const note of notes) {
      if (this.statesById.has(note.id)) continue;
      const state: NoteRuntimeState = {
        note,
        judged: false,
        judgement: null,
        hitErrorMs: null,
        isHolding: false,
        holdCompleted: false,
        holdBroken: false,
        lastHoldTickMs: note.timeMs,
        tailJudged: false,
        tailJudgement: null,
        tailErrorMs: null,
      };
      this.statesById.set(note.id, state);
      this.laneQueues[note.lane].push(state);
      touchedLanes.add(note.lane);

      const bucket = Math.round(note.timeMs / bucketMs) * bucketMs;
      const list = this.beatBuckets.get(bucket) ?? [];
      list.push(state);
      this.beatBuckets.set(bucket, list);
    }

    for (const lane of touchedLanes) {
      this.laneQueues[lane].sort((a, b) => a.note.timeMs - b.note.timeMs);
    }
  }

  getHeldLanes(): [boolean, boolean, boolean, boolean] {
    return [...this.heldLanes] as [boolean, boolean, boolean, boolean];
  }

  getAllStates(): NoteRuntimeState[] {
    return Array.from(this.statesById.values());
  }

  getRecentPopups(timeMs: number, maxAgeMs = 700): JudgementPopup[] {
    return this.recentPopups.filter((p) => {
      const age = timeMs - p.timeMs;
      return age >= -40 && age <= maxAgeMs;
    });
  }

  private pushPopup(popup: JudgementPopup): void {
    this.lastPopup = popup;
    this.recentPopups.push(popup);
    if (this.recentPopups.length > 32) {
      this.recentPopups.splice(0, this.recentPopups.length - 32);
    }
  }

  getUpcomingStates(timeMs: number, lookbehindMs = 260, lookaheadMs = 1800): NoteRuntimeState[] {
    const out: NoteRuntimeState[] = [];
    for (const state of this.statesById.values()) {
      const end = state.note.endMs ?? state.note.timeMs;
      if (end < timeMs - lookbehindMs) continue;
      if (state.note.timeMs > timeMs + lookaheadMs) continue;
      if (!state.judged || state.isHolding) {
        out.push(state);
      }
    }
    return out.sort((a, b) => a.note.timeMs - b.note.timeMs || a.note.lane - b.note.lane);
  }

  handleKeyDown(lane: Lane, timeMs: number): NoteRuntimeState | null {
    this.heldLanes[lane] = true;
    const queue = this.laneQueues[lane];
    const w = this.config.timing;

    // Find earliest unjudged note in this lane
    let candidate: NoteRuntimeState | null = null;
    for (const st of queue) {
      if (!st.judged) {
        candidate = st;
        break;
      }
    }
    if (!candidate) return null;

    const delta = (timeMs - candidate.note.timeMs) / this.playbackRate; // negative = early, positive = late (real ms)
    const tier = classifyOsuTapHit(delta, w);
    if (tier === 'ignore') {
      // Too early; ignore ghost press
      return null;
    }

    this.applyNoteJudgement(candidate, tier, delta, timeMs);

    if (candidate.note.kind === 'hold') {
      if (tier !== 'miss') {
        candidate.isHolding = true;
        candidate.lastHoldTickMs = timeMs;
        this.activeHoldsByLane[lane] = candidate;
      } else {
        // Early miss on Hold Head also resolves tail cleanly as miss
        this.resolveMissedHoldTail(candidate);
      }
    }

    return candidate;
  }

  handleKeyUp(lane: Lane, timeMs: number): void {
    this.heldLanes[lane] = false;
    const activeHold = this.activeHoldsByLane[lane];
    if (!activeHold || !activeHold.isHolding) return;

    const endMs = activeHold.note.endMs ?? activeHold.note.timeMs;
    const tailDelta = (timeMs - endMs) / this.playbackRate;
    const tailTier = classifyOsuHoldTail(tailDelta, this.config.timing);
    if (tailTier !== 'miss') {
      this.completeHold(activeHold, timeMs, tailTier, tailDelta);
    } else {
      this.breakHold(activeHold, timeMs, tailDelta);
    }
  }

  /**
   * Advances hold note overhold expirations and auto-misses expired notes.
   */
  update(timeMs: number): void {
    const w = this.config.timing;
    const tw = computeOsuManiaTailWindows(w);

    // 1. Overhold expiry past 1.5x 50 window -> Hold Break (Miss)
    for (let lane = 0; lane < 4; lane++) {
      const hold = this.activeHoldsByLane[lane];
      if (
        hold &&
        hold.isHolding &&
        hold.note.endMs !== null &&
        (timeMs - hold.note.endMs) / this.playbackRate > tw.mehMs
      ) {
        this.breakHold(hold, timeMs, (timeMs - hold.note.endMs) / this.playbackRate);
      }
    }

    // 2. Expire unjudged notes past 50 window (+mehMs)
    for (let lane = 0; lane < 4; lane++) {
      const queue = this.laneQueues[lane];
      for (const st of queue) {
        if (st.judged) continue;
        if ((timeMs - st.note.timeMs) / this.playbackRate > w.mehMs) {
          this.applyNoteJudgement(st, 'miss', null, timeMs);
          if (st.note.kind === 'hold') {
            this.resolveMissedHoldTail(st);
          }
        } else {
          // Queue is sorted by timeMs
          break;
        }
      }
    }
  }

  private applyNoteJudgement(
    state: NoteRuntimeState,
    tier: JudgementTier,
    hitErrorMs: number | null,
    eventTimeMs: number,
  ): void {
    state.judged = true;
    state.judgement = tier;
    state.hitErrorMs = hitErrorMs;

    if (state.note.source === 'original') {
      if (tier !== 'miss') {
        this.chartCombo++;
        if (this.chartCombo > this.maxChartCombo) this.maxChartCombo = this.chartCombo;
      } else {
        this.chartCombo = 0;
      }
    }

    this.pushPopup({
      id: ++this.popupSeq,
      lane: state.note.lane,
      noteKind: state.note.kind,
      judgement: tier,
      source: state.note.source,
      hitErrorMs,
      timeMs: eventTimeMs,
    });

    this.callbacks.onNoteJudged?.(state);
    this.tryResolveBeatBucket(state.note.timeMs);
  }

  private resolveMissedHoldTail(state: NoteRuntimeState): void {
    if (state.tailJudged) return;
    state.isHolding = false;
    state.holdBroken = true;
    state.tailJudged = true;
    state.tailJudgement = 'miss';
    state.tailErrorMs = null;
    this.callbacks.onHoldTailJudged?.(state, 'miss', null);
    this.callbacks.onHoldBroken?.(state);
  }

  private completeHold(
    state: NoteRuntimeState,
    timeMs: number,
    tailTier: JudgementTier,
    tailErrorMs: number,
  ): void {
    state.isHolding = false;
    state.holdCompleted = true;
    state.tailJudged = true;
    state.tailJudgement = tailTier;
    state.tailErrorMs = tailErrorMs;
    this.activeHoldsByLane[state.note.lane] = null;

    if (state.note.source === 'original') {
      this.chartCombo++;
      if (this.chartCombo > this.maxChartCombo) this.maxChartCombo = this.chartCombo;
    }

    this.pushPopup({
      id: ++this.popupSeq,
      lane: state.note.lane,
      noteKind: state.note.kind,
      judgement: tailTier,
      source: state.note.source,
      hitErrorMs: tailErrorMs,
      timeMs,
      holdEvent: 'hold_complete',
    });
    this.callbacks.onHoldTailJudged?.(state, tailTier, tailErrorMs);
    this.callbacks.onHoldCompleted?.(state);
  }

  private breakHold(
    state: NoteRuntimeState,
    timeMs: number,
    tailErrorMs: number | null,
  ): void {
    state.isHolding = false;
    state.holdBroken = true;
    state.tailJudged = true;
    state.tailJudgement = 'miss';
    state.tailErrorMs = tailErrorMs;
    this.activeHoldsByLane[state.note.lane] = null;
    if (state.note.source === 'original') {
      this.chartCombo = 0;
    }
    this.pushPopup({
      id: ++this.popupSeq,
      lane: state.note.lane,
      noteKind: state.note.kind,
      judgement: 'miss',
      source: state.note.source,
      hitErrorMs: tailErrorMs,
      timeMs,
      holdEvent: 'hold_break',
    });
    this.callbacks.onHoldTailJudged?.(state, 'miss', tailErrorMs);
    this.callbacks.onHoldBroken?.(state);
  }

  private tryResolveBeatBucket(noteTimeMs: number): void {
    const bucketMs = this.config.timing.beatPointBucketMs;
    const bucket = Math.round(noteTimeMs / bucketMs) * bucketMs;
    if (this.resolvedBuckets.has(bucket)) return;

    const group = this.beatBuckets.get(bucket);
    if (!group || group.length === 0) return;

    for (const st of group) {
      if (!st.judged) return; // wait for all simultaneous notes
    }

    this.resolvedBuckets.add(bucket);
    let worstRank = 99;
    let worstTier: JudgementTier = 'purePerfect';
    let hasOriginal = false;
    let hasJunk = false;

    for (const st of group) {
      const t = st.judgement ?? 'miss';
      const rank = TIER_RANK[t];
      if (rank < worstRank) {
        worstRank = rank;
        worstTier = t;
      }
      if (st.note.source === 'original') hasOriginal = true;
      else hasJunk = true;
    }

    const composition: BeatPointResolution['composition'] =
      hasOriginal && hasJunk ? 'merged' : hasJunk ? 'junk' : 'original';

    this.callbacks.onBeatPointResolved?.({
      bucketMs: bucket,
      combatJudgement: toCombatJudgement(worstTier),
      composition,
      notes: group,
    });
  }
}
