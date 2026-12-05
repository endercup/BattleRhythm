import type { Lane, SongDefinition } from '../core/types.ts';
import { SongChartBuilder } from './song_builder.ts';

/**
 * Song 2: Cyber Overdrive (152 BPM, Hard ~5.8 NPS, ~66s)
 * High-energy electro-trance / hardcore in F# minor (F#m - D - A - E).
 */
export function createCyberOverdrive(): SongDefinition {
  const bpm = 152;
  const totalBars = 40;
  const chords = [
    [54, 57, 61, 66], // F#m
    [50, 54, 57, 62], // D
    [57, 61, 64, 69], // A
    [52, 56, 59, 64], // E
  ];
  const bassRoots = [30, 26, 33, 28];

  const b = new SongChartBuilder({
    id: 'cyber_overdrive',
    title: 'Cyber Overdrive',
    subtitle: 'Hyper-Trance Protocol',
    artist: 'BattleRhythm SoundLab',
    bpm,
    difficulty: 'Hard',
    difficultyRating: 7,
    accentColor: '#a855f7',
    leadInBeats: 4,
    totalBars,
    chordProgression: chords,
    sections: [
      { name: 'Boot Sequence', startBar: 0, endBar: 3, intensity: 0.5, subdivision: 8 },
      { name: 'Drive', startBar: 4, endBar: 11, intensity: 0.72, subdivision: 8 },
      { name: 'Overdrive I', startBar: 12, endBar: 21, intensity: 0.95, subdivision: 16 },
      { name: 'Coolant Break', startBar: 22, endBar: 25, intensity: 0.58, subdivision: 8 },
      { name: 'Maximum Core', startBar: 26, endBar: 39, intensity: 1.0, subdivision: 16 },
    ],
  });

  const leadLines: number[][] = [
    [78, 81, 85, 81, 78, 81, 85, 88],
    [74, 78, 81, 78, 74, 78, 81, 86],
    [81, 85, 88, 85, 81, 85, 88, 93],
    [76, 80, 83, 80, 76, 80, 83, 88],
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const chord = chords[bar % 4];
    const root = bassRoots[bar % 4];
    const line = leadLines[bar % 4];

    b.addPadChord(bar, chord, 4, bar >= 12 ? 0.3 : 0.22);

    // Driving offbeat trance bass
    for (let s = 0; s < 16; s += 2) {
      b.addBassNote(bar, s, s % 4 === 2 ? root + 12 : root, 2, bar < 4 ? 0.42 : 0.56);
    }

    if (bar < 4) {
      b.addStandardDrums(bar, 'halftime');
    } else if (bar >= 22 && bar <= 24) {
      b.addStandardDrums(bar, 'break');
    } else if (bar === 11 || bar === 25) {
      b.addStandardDrums(bar, 'buildup');
    } else {
      b.addStandardDrums(bar, 'four_on_floor');
    }
    if (bar === 12 || bar === 26) {
      b.addDrum(bar, 0, 'crash', 0.85);
    }

    if (bar >= 4 && !(bar >= 22 && bar <= 23)) {
      for (let i = 0; i < 8; i++) {
        b.addLeadNote(bar, i * 2, line[i], 2, bar >= 12 ? 0.56 : 0.46);
      }
    }

    // 4K Chart
    if (bar < 4) {
      b.addHold(bar, 0, (bar % 2 === 0 ? 0 : 2) as Lane, 4, 0.8);
      b.addTap(bar, 8, (bar % 2 === 0 ? 1 : 3) as Lane, 0.7);
      b.addTap(bar, 12, (bar % 2 === 0 ? 3 : 0) as Lane, 0.7);
    } else if (bar < 12) {
      const p: Lane[] = bar % 2 === 0 ? [0, 2, 1, 3, 0, 2, 3, 1] : [3, 1, 2, 0, 3, 1, 0, 2];
      for (let i = 0; i < 8; i++) {
        b.addTap(bar, i * 2, p[i], i % 4 === 0 ? 0.88 : 0.72);
      }
      if (bar % 2 === 1) {
        b.addTap(bar, 15, (bar % 4 === 1 ? 0 : 3) as Lane, 0.78);
      }
    } else if (bar < 22) {
      // Overdrive I: jumps + 16th trills & staircases
      b.addChord(bar, 0, bar % 2 === 0 ? [0, 3] : [1, 2], 0.96);
      const seq: Lane[] = bar % 2 === 0 ? [1, 2, 3, 2, 1, 0, 2] : [2, 1, 0, 1, 2, 3, 1];
      for (let i = 1; i < 8; i++) {
        b.addTap(bar, i * 2, seq[i - 1], 0.76);
      }
      // 16th burst every odd bar
      if (bar % 2 === 1) {
        b.addTap(bar, 5, 3, 0.8);
        b.addTap(bar, 7, 1, 0.8);
        b.addTap(bar, 13, 0, 0.82);
        b.addTap(bar, 15, 2, 0.82);
      }
    } else if (bar < 26) {
      // Coolant Break: dual holds + buildup
      if (bar < 25) {
        b.addHold(bar, 0, (bar % 2 === 0 ? 0 : 1) as Lane, 6, 0.85);
        b.addHold(bar, 8, (bar % 2 === 0 ? 3 : 2) as Lane, 6, 0.85);
      } else {
        for (let s = 0; s < 16; s += 2) {
          b.addTap(bar, s, (s / 2 % 4) as Lane, 0.8);
        }
        b.addTap(bar, 13, 2, 0.85);
        b.addTap(bar, 15, 3, 0.9);
      }
    } else {
      // Maximum Core: full density stairs + jumps + 16th streams
      b.addChord(bar, 0, bar % 2 === 0 ? [0, 2] : [1, 3], 1.0);
      const runA: Lane[] = [1, 3, 2, 0, 1, 2, 3, 1, 0, 2, 1, 3];
      const runB: Lane[] = [2, 0, 1, 3, 2, 1, 0, 2, 3, 1, 2, 0];
      const run = bar % 2 === 0 ? runA : runB;
      const steps = [2, 4, 5, 6, 8, 9, 10, 12, 13, 14, 15];
      for (let i = 0; i < steps.length; i++) {
        if (bar === 39 && steps[i] > 12) continue;
        b.addTap(bar, steps[i], run[i], steps[i] % 4 === 0 ? 0.9 : 0.74);
      }
      if (bar === 39) {
        b.addChord(bar, 14, [0, 3], 1.0);
      }
    }
  }

  return b.build();
}
