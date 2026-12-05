import type {
  BalanceConfig,
  Lane,
  MusicalGrid,
  MusicalSlot,
  Note,
  OsuTimingSection,
  SongDefinition,
  SongSection,
} from './types.ts';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getSectionAtBar(sections: readonly SongSection[], bar: number): SongSection {
  for (const s of sections) {
    if (bar >= s.startBar && bar <= s.endBar) return s;
  }
  return sections[sections.length - 1] ?? {
    name: 'Main',
    startBar: 0,
    endBar: 999,
    intensity: 0.75,
    subdivision: 8,
  };
}

function lowerBoundTime(notes: readonly Note[], targetMs: number): number {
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
 * Pre-analyzes a SongDefinition to construct the MusicalGrid:
 * beat/bar/phrase timestamps, candidate Junk slots with musical weights,
 * original lane/hold occupancy, chartBPS, peakOriginalNPS, and attackCutoffMs.
 * Supports both constant-BPM built-in charts and multi-BPM/meter osu! charts.
 */
export class ChartAnalyzer {
  static analyze(song: SongDefinition, config: BalanceConfig): MusicalGrid {
    const notes = song.notes.slice().sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    const holdNotes = notes.filter((n) => n.kind === 'hold' && n.endMs !== null);
    const firstNoteMs = notes.length > 0 ? notes[0].timeMs : 2000;
    const lastOriginalNoteMs = notes.length > 0
      ? Math.max(...notes.map((n) => n.endMs ?? n.timeMs))
      : song.durationMs - 2000;

    const beatDurationMs = 60000 / Math.max(1, song.bpm);
    const beatsPerBar = song.timeSignature[0] || 4;
    const barDurationMs = beatDurationMs * beatsPerBar;
    const maxSlotMs = lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;

    const beatTimesMs: number[] = [];
    const barTimesMs: number[] = [];
    const phraseTimesMs: number[] = [];

    // Raw slot timing templates before filling note occupancy
    const rawSlots: Array<{
      timeMs: number;
      beat: number;
      bar: number;
      subdivision: 4 | 8 | 16;
      sectionName: string;
      sectionIntensity: number;
      baseWeight: number;
    }> = [];

    const timingSections = song.timingSections;
    if (timingSections && timingSections.length > 0) {
      ChartAnalyzer.buildMultiBpmGrid(
        timingSections,
        firstNoteMs,
        song.durationMs,
        maxSlotMs,
        beatTimesMs,
        barTimesMs,
        phraseTimesMs,
        rawSlots,
      );
    } else {
      ChartAnalyzer.buildFixedBpmGrid(
        song,
        firstNoteMs,
        beatDurationMs,
        beatsPerBar,
        barDurationMs,
        maxSlotMs,
        beatTimesMs,
        barTimesMs,
        phraseTimesMs,
        rawSlots,
      );
    }

    // Compute beat-point count & original NPS stats
    const bucketMs = config.timing.beatPointBucketMs;
    const beatBuckets = new Set<number>();
    for (const n of notes) {
      beatBuckets.add(Math.round(n.timeMs / bucketMs) * bucketMs);
    }
    const activeSpanSec = Math.max(1, (lastOriginalNoteMs - firstNoteMs) / 1000);
    const chartBPS = beatBuckets.size / activeSpanSec;
    const meanOriginalNPS = notes.length / activeSpanSec;

    let peakOriginalNPS = 0;
    for (let i = 0; i < notes.length; i++) {
      const start = notes[i].timeMs;
      let count = 0;
      for (let j = i; j < notes.length && notes[j].timeMs < start + 1000; j++) {
        count++;
      }
      if (count > peakOriginalNPS) peakOriginalNPS = count;
    }

    // Cutoff snapped to bar boundary at or before lastOriginalNoteMs - songEndCutoffLeadMs
    const rawCutoff = lastOriginalNoteMs - config.combat.songEndCutoffLeadMs;
    let attackCutoffMs = Math.max(firstNoteMs + Math.min(barDurationMs, 2000), rawCutoff);
    for (let i = barTimesMs.length - 1; i >= 0; i--) {
      if (barTimesMs[i] <= rawCutoff) {
        attackCutoffMs = barTimesMs[i];
        break;
      }
    }

    // Index drum/melody events for musicalWeight bonus (built-in tracks)
    const melodyTimes = new Set<number>();
    for (const m of song.leadEvents) {
      melodyTimes.add(Math.round(m.timeMs / 15) * 15);
    }
    const drumTimes = new Map<number, number>();
    for (const d of song.drumEvents) {
      const key = Math.round(d.timeMs / 15) * 15;
      const bonus = d.type === 'snare' || d.type === 'crash' ? 0.25 : d.type === 'kick' ? 0.2 : 0.08;
      drumTimes.set(key, Math.max(drumTimes.get(key) ?? 0, bonus));
    }

    // Fast sliding-window occupancy calculation over sorted notes
    const slots: MusicalSlot[] = [];
    const holdGuard = config.generator.holdGuardMs;

    for (let idx = 0; idx < rawSlots.length; idx++) {
      const rs = rawSlots[idx];
      const timeMs = rs.timeMs;

      const occupiedSet = new Set<Lane>();
      const holdSet = new Set<Lane>();
      let localOriginalNPS = 0;
      let leftHandCount = 0;
      let rightHandCount = 0;
      let origAccent = 0;

      // Binary search notes within [timeMs - 500, timeMs + 500)
      const startIdx = lowerBoundTime(notes, timeMs - 500);
      for (let j = startIdx; j < notes.length; j++) {
        const n = notes[j];
        if (n.timeMs >= timeMs + 500) break;
        localOriginalNPS++;
        if (Math.abs(n.timeMs - timeMs) <= 14) {
          occupiedSet.add(n.lane);
          origAccent = Math.max(origAccent, n.musicalAccent ?? 0.6);
        }
        if (n.timeMs >= timeMs - 300 && n.timeMs < timeMs + 300) {
          if (n.lane <= 1) leftHandCount++;
          else rightHandCount++;
        }
      }

      // Check active holds covering timeMs
      for (let h = 0; h < holdNotes.length; h++) {
        const hn = holdNotes[h];
        if (hn.timeMs - holdGuard > timeMs) break;
        if (hn.endMs !== null && timeMs <= hn.endMs + holdGuard) {
          holdSet.add(hn.lane);
        }
      }

      let musicalWeight = rs.baseWeight;
      if (melodyTimes.size > 0 || drumTimes.size > 0) {
        const key15 = Math.round(timeMs / 15) * 15;
        if (melodyTimes.has(key15)) musicalWeight += 0.14;
        musicalWeight += drumTimes.get(key15) ?? 0;
      }
      if (origAccent > 0) musicalWeight += 0.12;

      slots.push({
        slotIndex: idx,
        timeMs,
        beat: rs.beat,
        bar: rs.bar,
        subdivision: rs.subdivision,
        sectionName: rs.sectionName,
        sectionIntensity: rs.sectionIntensity,
        musicalWeight: clamp(musicalWeight, 0.1, 1.5),
        occupiedLanes: Array.from(occupiedSet).sort(),
        activeHoldLanes: Array.from(holdSet).sort(),
        localOriginalNPS,
        leftHandCount,
        rightHandCount,
      });
    }

    return {
      songId: song.id,
      bpm: song.bpm,
      beatDurationMs,
      barDurationMs,
      beatTimesMs,
      barTimesMs,
      phraseTimesMs,
      slots,
      chartBPS,
      peakOriginalNPS,
      meanOriginalNPS,
      firstNoteMs,
      lastOriginalNoteMs,
      attackCutoffMs,
    };
  }

  private static buildFixedBpmGrid(
    song: SongDefinition,
    firstNoteMs: number,
    beatDurationMs: number,
    beatsPerBar: number,
    barDurationMs: number,
    maxSlotMs: number,
    beatTimesMs: number[],
    barTimesMs: number[],
    phraseTimesMs: number[],
    rawSlots: Array<{
      timeMs: number;
      beat: number;
      bar: number;
      subdivision: 4 | 8 | 16;
      sectionName: string;
      sectionIntensity: number;
      baseWeight: number;
    }>,
  ): void {
    const anchorMs = firstNoteMs;
    const sixteenthMs = beatDurationMs / 4;
    const totalBeats = Math.ceil((song.durationMs - anchorMs) / beatDurationMs) + 4;

    for (let b = 0; b <= totalBeats; b++) {
      const t = Math.round(anchorMs + b * beatDurationMs);
      if (t <= song.durationMs) {
        beatTimesMs.push(t);
        if (b % beatsPerBar === 0) {
          barTimesMs.push(t);
          if ((b / beatsPerBar) % 4 === 0) {
            phraseTimesMs.push(t);
          }
        }
      }
    }

    const totalBars = Math.ceil((maxSlotMs - anchorMs) / barDurationMs);
    for (let bar = 0; bar <= totalBars; bar++) {
      const section = getSectionAtBar(song.sections, bar);
      const stepIncrement = section.subdivision === 16 ? 1 : 2;
      for (let step16 = 0; step16 < 16; step16 += stepIncrement) {
        const timeMs = Math.round(anchorMs + bar * barDurationMs + step16 * sixteenthMs);
        if (timeMs < firstNoteMs || timeMs > maxSlotMs) continue;

        const sub: 4 | 8 | 16 = step16 % 4 === 0 ? 4 : step16 % 2 === 0 ? 8 : 16;
        const beat = bar * beatsPerBar + step16 / 4;

        let baseWeight = section.intensity * 0.45;
        if (step16 === 0) baseWeight += 0.35;
        else if (sub === 4) baseWeight += 0.22;
        else if (sub === 8) baseWeight += 0.12;
        else baseWeight += 0.04;

        rawSlots.push({
          timeMs,
          beat,
          bar,
          subdivision: sub,
          sectionName: section.name,
          sectionIntensity: section.intensity,
          baseWeight,
        });
      }
    }
  }

  private static buildMultiBpmGrid(
    timingSections: readonly OsuTimingSection[],
    firstNoteMs: number,
    durationMs: number,
    maxSlotMs: number,
    beatTimesMs: number[],
    barTimesMs: number[],
    phraseTimesMs: number[],
    rawSlots: Array<{
      timeMs: number;
      beat: number;
      bar: number;
      subdivision: 4 | 8 | 16;
      sectionName: string;
      sectionIntensity: number;
      baseWeight: number;
    }>,
  ): void {
    let globalBeat = 0;
    let globalBar = 0;

    for (let s = 0; s < timingSections.length; s++) {
      const sec = timingSections[s];
      const nextTimeMs = s + 1 < timingSections.length ? timingSections[s + 1].timeMs : durationMs;
      const beatLen = Math.max(60, sec.beatLengthMs);
      const sixteenthLen = beatLen / 4;
      const meter = Math.max(1, sec.meter || 4);
      const intensity = sec.kiai ? 0.96 : 0.72;
      const sectionName = sec.kiai ? 'Kiai' : 'Main';

      // Walk beats in this timing section
      const maxSteps = Math.ceil((nextTimeMs - sec.timeMs) / beatLen) + 1;
      for (let b = 0; b < maxSteps; b++) {
        const beatTime = Math.round(sec.timeMs + b * beatLen);
        if (beatTime >= nextTimeMs - 2 || beatTime > durationMs) break;

        if (beatTime >= 0) {
          beatTimesMs.push(beatTime);
          if (b % meter === 0) {
            barTimesMs.push(beatTime);
            if (globalBar % 4 === 0) {
              phraseTimesMs.push(beatTime);
            }
            globalBar++;
          }
        }

        // Generate 1/4, 1/8, 1/16 candidate slots within this beat (cap density on ultra-fast BPM)
        const stepInc = beatLen < 230 ? 2 : 1; // avoid micro-slots < 55ms on 260+ BPM maps
        for (let q = 0; q < 4; q += stepInc) {
          const slotMs = Math.round(sec.timeMs + b * beatLen + q * sixteenthLen);
          if (slotMs < firstNoteMs || slotMs > maxSlotMs || slotMs >= nextTimeMs - 2) continue;

          const sub: 4 | 8 | 16 = q === 0 ? 4 : q === 2 ? 8 : 16;
          const isDownbeat = q === 0 && b % meter === 0;

          let baseWeight = intensity * 0.45;
          if (isDownbeat) baseWeight += 0.35;
          else if (sub === 4) baseWeight += 0.22;
          else if (sub === 8) baseWeight += 0.12;
          else baseWeight += 0.04;

          rawSlots.push({
            timeMs: slotMs,
            beat: globalBeat + q / 4,
            bar: Math.max(0, globalBar - 1),
            subdivision: sub,
            sectionName,
            sectionIntensity: intensity,
            baseWeight,
          });
        }

        globalBeat++;
      }
    }
  }
}
