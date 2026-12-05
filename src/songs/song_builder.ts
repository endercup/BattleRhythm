import { evaluateChartDifficulty } from '../core/osu_difficulty.ts';
import type {
  DrumHit,
  Lane,
  Note,
  SongDefinition,
  SongDifficulty,
  SongSection,
  SynthTrackNote,
} from '../core/types.ts';

export interface SongBlueprint {
  id: string;
  title: string;
  subtitle: string;
  artist: string;
  bpm: number;
  difficulty: SongDifficulty;
  difficultyRating: number;
  accentColor: string;
  leadInBeats?: number; // default 4 beats (1 bar count-in)
  totalBars: number;
  sections: SongSection[];
  /** Chord progression: array of chord MIDI arrays per bar (cycles if shorter than totalBars) */
  chordProgression: number[][];
}

export class SongChartBuilder {
  readonly bpm: number;
  readonly beatMs: number;
  readonly sixteenthMs: number;
  readonly barMs: number;
  readonly leadInMs: number;

  private notes: Note[] = [];
  private leadEvents: SynthTrackNote[] = [];
  private bassEvents: SynthTrackNote[] = [];
  private padEvents: SynthTrackNote[] = [];
  private drumEvents: DrumHit[] = [];
  private noteCounter = 0;

  constructor(private readonly bp: SongBlueprint) {
    this.bpm = bp.bpm;
    this.beatMs = 60000 / bp.bpm;
    this.sixteenthMs = this.beatMs / 4;
    this.barMs = this.beatMs * 4;
    this.leadInMs = (bp.leadInBeats ?? 4) * this.beatMs;
  }

  /** Converts bar (0-indexed) and 16th-step (0..15) to song time in ms. */
  stepMs(bar: number, step16: number): number {
    return Math.round(this.leadInMs + bar * this.barMs + step16 * this.sixteenthMs);
  }

  addPadChord(bar: number, midiChord: number[], durationBeats = 4, velocity = 0.28): void {
    const timeMs = this.stepMs(bar, 0);
    const durationMs = Math.round(durationBeats * this.beatMs);
    for (const midi of midiChord) {
      this.padEvents.push({ timeMs, durationMs, midi, velocity });
    }
  }

  addLeadNote(
    bar: number,
    step16: number,
    midi: number,
    duration16ths: number,
    velocity = 0.52,
  ): void {
    this.leadEvents.push({
      timeMs: this.stepMs(bar, step16),
      durationMs: Math.round(duration16ths * this.sixteenthMs * 0.92),
      midi,
      velocity,
    });
  }

  addBassNote(
    bar: number,
    step16: number,
    midi: number,
    duration16ths: number,
    velocity = 0.56,
  ): void {
    this.bassEvents.push({
      timeMs: this.stepMs(bar, step16),
      durationMs: Math.round(duration16ths * this.sixteenthMs * 0.9),
      midi,
      velocity,
    });
  }

  addDrum(
    bar: number,
    step16: number,
    type: DrumHit['type'],
    velocity = 0.7,
  ): void {
    this.drumEvents.push({
      timeMs: this.stepMs(bar, step16),
      type,
      velocity,
    });
  }

  addTap(bar: number, step16: number, lane: Lane, musicalAccent = 0.75): void {
    const timeMs = this.stepMs(bar, step16);
    this.notes.push({
      id: `${this.bp.id}_orig_${++this.noteCounter}`,
      lane,
      timeMs,
      endMs: null,
      kind: 'tap',
      source: 'original',
      musicalAccent,
    });
  }

  addHold(
    bar: number,
    step16: number,
    lane: Lane,
    duration16ths: number,
    musicalAccent = 0.85,
  ): void {
    const timeMs = this.stepMs(bar, step16);
    const endMs = this.stepMs(bar, step16 + duration16ths);
    this.notes.push({
      id: `${this.bp.id}_orig_${++this.noteCounter}`,
      lane,
      timeMs,
      endMs,
      kind: 'hold',
      source: 'original',
      musicalAccent,
    });
  }

  addChord(bar: number, step16: number, lanes: Lane[], musicalAccent = 0.95): void {
    for (const lane of lanes) {
      this.addTap(bar, step16, lane, musicalAccent);
    }
  }

  /** Helper: fills standard 4-on-the-floor or DnB drum groove for a bar. */
  addStandardDrums(
    bar: number,
    style: 'four_on_floor' | 'halftime' | 'dnb' | 'buildup' | 'break',
  ): void {
    if (style === 'break') {
      this.addDrum(bar, 0, 'hat', 0.35);
      this.addDrum(bar, 8, 'hat', 0.35);
      return;
    }
    if (style === 'four_on_floor') {
      for (const s of [0, 4, 8, 12]) {
        this.addDrum(bar, s, 'kick', 0.82);
        this.addDrum(bar, s + 2, 'hat', 0.45);
      }
      this.addDrum(bar, 4, 'snare', 0.68);
      this.addDrum(bar, 12, 'snare', 0.72);
    } else if (style === 'halftime') {
      this.addDrum(bar, 0, 'kick', 0.82);
      this.addDrum(bar, 8, 'snare', 0.75);
      for (let s = 0; s < 16; s += 2) {
        this.addDrum(bar, s, 'hat', s % 4 === 0 ? 0.48 : 0.32);
      }
    } else if (style === 'dnb') {
      this.addDrum(bar, 0, 'kick', 0.86);
      this.addDrum(bar, 10, 'kick', 0.78);
      this.addDrum(bar, 4, 'snare', 0.8);
      this.addDrum(bar, 12, 'snare', 0.82);
      for (let s = 0; s < 16; s += 2) {
        this.addDrum(bar, s, 'hat', s % 4 === 2 ? 0.5 : 0.36);
      }
    } else if (style === 'buildup') {
      for (let s = 0; s < 16; s += 2) {
        this.addDrum(bar, s, 'snare', 0.45 + (s / 16) * 0.42);
      }
      this.addDrum(bar, 0, 'kick', 0.76);
      this.addDrum(bar, 8, 'kick', 0.8);
    }
  }

  build(): SongDefinition {
    // Deduplicate accidental identical lane+time notes and sort chronologically
    const seen = new Set<string>();
    const cleanNotes = this.notes
      .slice()
      .sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane)
      .filter((n) => {
        const key = `${n.lane}:${n.timeMs}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

    const totalSongMs = Math.round(
      this.leadInMs + this.bp.totalBars * this.barMs + this.beatMs * 4,
    );
    const evalDiff = evaluateChartDifficulty(cleanNotes);

    return {
      id: this.bp.id,
      title: this.bp.title,
      subtitle: this.bp.subtitle,
      artist: this.bp.artist,
      bpm: this.bp.bpm,
      tempoMap: [{ bar: 0, bpm: this.bp.bpm }],
      timeSignature: [4, 4],
      difficulty: evalDiff.difficulty,
      starRating: evalDiff.starRating,
      overallDifficulty: evalDiff.overallDifficulty,
      difficultyRating: evalDiff.difficultyRating,
      durationMs: totalSongMs,
      accentColor: evalDiff.accentColor,
      sections: this.bp.sections,
      notes: cleanNotes,
      leadEvents: this.leadEvents.sort((a, b) => a.timeMs - b.timeMs),
      bassEvents: this.bassEvents.sort((a, b) => a.timeMs - b.timeMs),
      padEvents: this.padEvents.sort((a, b) => a.timeMs - b.timeMs),
      drumEvents: this.drumEvents.sort((a, b) => a.timeMs - b.timeMs),
      sourceType: 'builtin',
      groupId: `builtin_${this.bp.id}`,
      versionName: `4K ${evalDiff.difficulty}`,
    };
  }
}
