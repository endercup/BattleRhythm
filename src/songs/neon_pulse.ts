import type { Lane, SongDefinition } from '../core/types.ts';
import { SongChartBuilder } from './song_builder.ts';

/**
 * Song 1: Neon Pulse (128 BPM, Normal ~4.1 NPS, ~64s)
 * Synthwave / Electro-House groove in A minor (Am - F - C - G).
 */
export function createNeonPulse(): SongDefinition {
  const bpm = 128;
  const totalBars = 32;
  // Am7, Fmaj7, C, G
  const chords = [
    [57, 60, 64, 67],
    [53, 57, 60, 64],
    [48, 52, 55, 60],
    [55, 59, 62, 67],
  ];
  const bassRoots = [33, 29, 36, 31]; // A1, F1, C2, G1

  const b = new SongChartBuilder({
    id: 'neon_pulse',
    title: 'Neon Pulse',
    subtitle: 'Synthwave Circuit',
    artist: 'BattleRhythm SoundLab',
    bpm,
    difficulty: 'Normal',
    difficultyRating: 4,
    accentColor: '#38bdf8',
    leadInBeats: 4,
    totalBars,
    chordProgression: chords,
    sections: [
      { name: 'Intro', startBar: 0, endBar: 3, intensity: 0.45, subdivision: 8 },
      { name: 'Verse', startBar: 4, endBar: 11, intensity: 0.65, subdivision: 8 },
      { name: 'Chorus A', startBar: 12, endBar: 19, intensity: 0.92, subdivision: 16 },
      { name: 'Bridge', startBar: 20, endBar: 23, intensity: 0.55, subdivision: 8 },
      { name: 'Final Drop', startBar: 24, endBar: 31, intensity: 1.0, subdivision: 16 },
    ],
  });

  const melodyPhrases: number[][] = [
    [69, 72, 76, 72, 79, 76, 72, 74],
    [69, 72, 77, 72, 76, 72, 69, 72],
    [72, 76, 79, 76, 84, 79, 76, 72],
    [71, 74, 79, 74, 76, 74, 71, 67],
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const chord = chords[bar % 4];
    const root = bassRoots[bar % 4];
    const phrase = melodyPhrases[bar % 4];

    b.addPadChord(bar, chord, 4, bar >= 12 ? 0.3 : 0.22);

    // Bass groove
    if (bar < 4) {
      b.addBassNote(bar, 0, root, 6, 0.45);
      b.addBassNote(bar, 8, root + 12, 4, 0.4);
    } else {
      for (let s = 0; s < 16; s += 2) {
        const pitch = s % 4 === 2 ? root + 12 : root;
        b.addBassNote(bar, s, pitch, 2, 0.52);
      }
    }

    // Drums
    if (bar < 4) {
      b.addStandardDrums(bar, 'halftime');
    } else if (bar >= 20 && bar <= 22) {
      b.addStandardDrums(bar, 'break');
    } else if (bar === 23 || bar === 11) {
      b.addStandardDrums(bar, 'buildup');
    } else {
      b.addStandardDrums(bar, 'four_on_floor');
    }
    if (bar === 12 || bar === 24) {
      b.addDrum(bar, 0, 'crash', 0.8);
    }

    // Lead melody
    if (bar >= 4 && !(bar >= 20 && bar <= 21)) {
      for (let i = 0; i < 8; i++) {
        b.addLeadNote(bar, i * 2, phrase[i], 2, bar >= 12 ? 0.55 : 0.44);
      }
    }

    // Original 4K Chart Notes synchronized to sections
    if (bar < 4) {
      // Intro: clean quarter-beat holds & taps
      b.addHold(bar, 0, (bar % 2 === 0 ? 0 : 3) as Lane, 6, 0.8);
      b.addTap(bar, 8, (bar % 2 === 0 ? 2 : 1) as Lane, 0.7);
      b.addTap(bar, 12, (bar % 2 === 0 ? 3 : 0) as Lane, 0.7);
    } else if (bar < 12) {
      // Verse: comfortable 8th-note alternating groove
      const lanes: Lane[] = bar % 2 === 0 ? [0, 2, 1, 3, 2, 0, 1, 2] : [3, 1, 2, 0, 1, 3, 2, 1];
      for (let i = 0; i < 8; i++) {
        if (bar === 11 && i >= 6) continue;
        b.addTap(bar, i * 2, lanes[i], i % 2 === 0 ? 0.85 : 0.65);
      }
      if (bar === 11) {
        b.addChord(bar, 12, [0, 3], 0.95);
        b.addChord(bar, 14, [1, 2], 0.95);
      }
    } else if (bar < 20) {
      // Chorus A: energetic 8th stairs + beat-1/3 jumps
      const stair: Lane[] = bar % 2 === 0 ? [0, 1, 2, 3, 2, 1, 0, 2] : [3, 2, 1, 0, 1, 2, 3, 1];
      b.addChord(bar, 0, bar % 2 === 0 ? [0, 2] : [1, 3], 0.95);
      for (let i = 1; i < 8; i++) {
        b.addTap(bar, i * 2, stair[i], i === 4 ? 0.9 : 0.72);
      }
      if (bar % 4 === 3) {
        b.addTap(bar, 15, (bar % 2 === 0 ? 3 : 0) as Lane, 0.75);
      }
    } else if (bar < 24) {
      // Bridge: atmospheric long holds + buildup
      if (bar < 23) {
        b.addHold(bar, 0, (bar % 2 === 0 ? 0 : 1) as Lane, 6, 0.85);
        b.addHold(bar, 8, (bar % 2 === 0 ? 3 : 2) as Lane, 6, 0.85);
      } else {
        for (let s = 0; s < 16; s += 2) {
          b.addTap(bar, s, (s / 2 % 4) as Lane, 0.78);
        }
        b.addTap(bar, 15, 2, 0.85);
      }
    } else {
      // Final Drop: higher intensity with 16th-note turnarounds & jumps
      const pat: Lane[] = bar % 2 === 0 ? [0, 2, 1, 3, 2, 1, 0, 2] : [3, 1, 2, 0, 1, 2, 3, 1];
      b.addChord(bar, 0, [0, 3], 1.0);
      for (let i = 1; i < 8; i++) {
        b.addTap(bar, i * 2, pat[i], i === 4 ? 0.9 : 0.75);
      }
      // 16th accent on beat 3.5 & 4.5 in drop climax
      if (bar >= 26 && bar < 31) {
        b.addTap(bar, 7, pat[3] === 3 ? 2 : 3, 0.8);
        b.addTap(bar, 13, pat[6] === 0 ? 1 : 0, 0.8);
      }
      if (bar === 31) {
        b.addChord(bar, 12, [1, 2], 1.0);
      }
    }
  }

  return b.build();
}
