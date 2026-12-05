import { DifficultyAnalyzer } from './difficulty_analyzer.ts';
import { Mulberry32, hashSeed } from './prng.ts';
import type {
  BalanceConfig,
  BotProfileConfig,
  Lane,
  MusicalGrid,
  Note,
  NoteRuntimeState,
} from './types.ts';

interface ScheduledBotKeyAction {
  timeMs: number;
  lane: Lane;
  type: 'down' | 'up';
  noteId: string;
}

/**
 * Deterministic AI opponent / Auto-Play Bot.
 * Simulates realistic human timing variance scaled by local merged NPS, Junk presence,
 * and configurable fire strategies (burst / dribble / defensive_counter / adaptive).
 */
export class BotPlayer {
  private rng: Mulberry32;
  private scheduledNoteIds = new Set<string>();
  private actions: ScheduledBotKeyAction[] = [];
  private actionCursor = 0;

  constructor(
    readonly playerIndex: 0 | 1,
    readonly profile: BotProfileConfig,
    private readonly grid: MusicalGrid,
    private readonly config: BalanceConfig,
    seed: number,
  ) {
    this.rng = new Mulberry32(hashSeed(seed, 'bot', playerIndex, profile.id));
  }

  /** Box-Muller standard normal sample. */
  private nextGaussian(): number {
    const u1 = Math.max(1e-7, this.rng.next());
    const u2 = this.rng.next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  scheduleNotes(
    upcomingNotes: readonly NoteRuntimeState[],
    allMergedNotes: readonly Note[],
  ): void {
    for (const st of upcomingNotes) {
      const note = st.note;
      if (st.judged || this.scheduledNoteIds.has(note.id)) continue;
      this.scheduledNoteIds.add(note.id);

      // Optional ignore-junk bot mode for scoring exploit tests
      if (note.source === 'junk' && this.profile.ignoreJunkRate > 0) {
        if (this.rng.next() < this.profile.ignoreJunkRate) {
          continue;
        }
      }

      const local = DifficultyAnalyzer.evaluateWindow(allMergedNotes, note.timeMs, this.config);
      const excessNPS = Math.max(0, local.localNPS - this.profile.npsComfortCap);
      const junkStress = note.source === 'junk' ? 1.15 : 1.0;

      const missProb = Math.min(
        0.55,
        this.profile.missBaseRate +
          excessNPS * 0.018 * this.profile.pressureSensitivity * junkStress,
      );

      if (this.rng.next() < missProb) {
        // Simulated miss: don't press this note
        continue;
      }

      const sigma =
        this.profile.baseSigmaMs *
        (1 + excessNPS * 0.11 * this.profile.pressureSensitivity) *
        (note.source === 'junk' ? 1.08 : 1.0);

      let offset = this.profile.baseBiasMs + this.nextGaussian() * sigma;
      // Keep non-missed hits within mehMs (50 window) unless extreme spike
      const maxHitWindow = this.config.timing.mehMs * 0.96;
      if (Math.abs(offset) > maxHitWindow && this.rng.next() < 0.72) {
        offset = Math.sign(offset) * maxHitWindow * (0.65 + 0.3 * this.rng.next());
      }

      const pressMs = Math.max(0, Math.round(note.timeMs + offset));
      this.actions.push({
        timeMs: pressMs,
        lane: note.lane,
        type: 'down',
        noteId: note.id,
      });

      let releaseMs = pressMs + 32;
      if (note.kind === 'hold' && note.endMs !== null) {
        const tailMeh = this.config.timing.mehMs * this.config.timing.holdReleaseMultiplier;
        const maxRel = Math.min(tailMeh * 0.85, 70);
        let relOffset = this.profile.baseBiasMs + this.nextGaussian() * (sigma * 0.65);
        if (Math.abs(relOffset) > maxRel && this.rng.next() < 0.85) {
          relOffset = Math.sign(relOffset) * maxRel * (0.45 + 0.4 * this.rng.next());
        }
        releaseMs = Math.max(pressMs + 35, Math.round(note.endMs + relOffset));
      }

      this.actions.push({
        timeMs: releaseMs,
        lane: note.lane,
        type: 'up',
        noteId: note.id,
      });
    }

    this.actions.sort((a, b) => a.timeMs - b.timeMs);
  }

  popActionsUntil(timeMs: number): ScheduledBotKeyAction[] {
    const ready: ScheduledBotKeyAction[] = [];
    while (this.actionCursor < this.actions.length && this.actions[this.actionCursor].timeMs <= timeMs) {
      ready.push(this.actions[this.actionCursor]);
      this.actionCursor++;
    }
    return ready;
  }

  shouldFire(
    timeMs: number,
    attackBank: number,
    pendingIncoming: number,
    soonestSettleMs: number | null,
    canFireOff: boolean,
    canFireDef: boolean,
  ): boolean {
    if (timeMs > this.grid.attackCutoffMs) return false;
    if (!canFireOff && !canFireDef) return false;

    const strat = this.profile.fireStrategy;

    // Imminent defense check (shared across defensive/adaptive/burst)
    if (
      pendingIncoming > 0 &&
      soonestSettleMs !== null &&
      soonestSettleMs - timeMs <= 950 &&
      canFireDef
    ) {
      return true;
    }

    // Before cutoff: dump whatever is left
    if (this.grid.attackCutoffMs - timeMs <= 1200 && canFireOff) {
      return true;
    }

    if (strat === 'dribble') {
      return canFireOff && attackBank >= this.config.combat.minFireAP;
    }

    if (strat === 'defensive_counter') {
      if (pendingIncoming > 0 && canFireDef && attackBank >= Math.min(pendingIncoming, 6)) {
        return true;
      }
      return canFireOff && attackBank >= 12;
    }

    if (strat === 'burst') {
      return canFireOff && attackBank >= 11;
    }

    // 'adaptive': save for Assault/Overdrive, or fire Skirmish if opponent is empty and we're near cap
    if (pendingIncoming > 0 && attackBank >= pendingIncoming + 4 && canFireDef) {
      return true;
    }
    if (attackBank >= 11 && canFireOff) return true;
    if (attackBank >= 8 && pendingIncoming === 0 && this.rng.next() < 0.04) return true;
    return false;
  }
}
