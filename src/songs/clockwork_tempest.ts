import type { Lane, SongDefinition } from '../core/types.ts';
import { SongChartBuilder } from './song_builder.ts';

/**
 * Song 3: Clockwork Tempest (174 BPM, Expert ~7.1 NPS, ~66s)
 * Artcore / Drum & Bass boss track in C minor (Cm - Ab - Eb - Bb).
 */
export function createClockworkTempest(): SongDefinition {
  const bpm = 174;
  const totalBars = 46;
  const chords = [
    [48, 51, 55, 60], // Cm
    [56, 60, 63, 68], // Ab
    [51, 55, 58, 63], // Eb
    [58, 62, 65, 70], // Bb
  ];
  const bassRoots = [24, 32, 27, 34];

  const b = new SongChartBuilder({
    id: 'clockwork_tempest',
    title: 'Clockwork Tempest',
    subtitle: 'Artcore DnB Finale',
    artist: 'BattleRhythm SoundLab',
    bpm,
    difficulty: 'Expert',
    difficultyRating: 9,
    accentColor: '#f43f5e',
    leadInBeats: 4,
    totalBars,
    chordProgression: chords,
    sections: [
      { name: 'Pendulum', startBar: 0, endBar: 3, intensity: 0.55, subdivision: 8 },
      { name: 'Gearshift', startBar: 4, endBar: 13, intensity: 0.78, subdivision: 16 },
      { name: 'Tempest I', startBar: 14, endBar: 25, intensity: 0.96, subdivision: 16 },
      { name: 'Eye of Storm', startBar: 26, endBar: 29, intensity: 0.6, subdivision: 8 },
      { name: 'Tempest Finale', startBar: 30, endBar: 45, intensity: 1.0, subdivision: 16 },
    ],
  });

  const arpNotes: number[][] = [
    [72, 75, 79, 84, 79, 75, 74, 79],
    [68, 72, 75, 80, 75, 72, 75, 79],
    [75, 79, 82, 87, 82, 79, 75, 74],
    [70, 74, 77, 82, 77, 74, 77, 82],
  ];

  for (let bar = 0; bar < totalBars; bar++) {
    const chord = chords[bar % 4];
    const root = bassRoots[bar % 4];
    const arp = arpNotes[bar % 4];

    b.addPadChord(bar, chord, 4, bar >= 14 ? 0.3 : 0.22);

    // Syncopated DnB sub-bass
    b.addBassNote(bar, 0, root, 6, 0.58);
    b.addBassNote(bar, 6, root + 12, 4, 0.5);
    b.addBassNote(bar, 10, root, 4, 0.56);
    b.addBassNote(bar, 14, root + 7, 2, 0.52);

    if (bar < 4) {
      b.addStandardDrums(bar, 'halftime');
    } else if (bar >= 26 && bar <= 28) {
      b.addStandardDrums(bar, 'break');
    } else if (bar === 13 || bar === 29) {
      b.addStandardDrums(bar, 'buildup');
    } else {
      b.addStandardDrums(bar, 'dnb');
    }
    if (bar === 14 || bar === 30) {
      b.addDrum(bar, 0, 'crash', 0.88);
    }

    if (bar >= 4 && !(bar >= 26 && bar <= 27)) {
      for (let i = 0; i < 8; i++) {
        b.addLeadNote(bar, i * 2, arp[i], 2, bar >= 14 ? 0.56 : 0.45);
      }
    }

    // 4K Chart
    if (bar < 4) {
      b.addTap(bar, 0, (bar % 4) as Lane, 0.8);
      b.addTap(bar, 4, ((bar + 2) % 4) as Lane, 0.72);
      b.addTap(bar, 8, ((bar + 1) % 4) as Lane, 0.75);
      b.addTap(bar, 12, ((bar + 3) % 4) as Lane, 0.72);
    } else if (bar < 14) {
      // Gearshift: fast 8th + 16th accents
      const p: Lane[] = bar % 2 === 0 ? [0, 2, 1, 3, 2, 0, 1, 3] : [3, 1, 2, 0, 1, 3, 2, 0];
      for (let i = 0; i < 8; i++) {
        b.addTap(bar, i * 2, p[i], i % 4 === 0 ? 0.9 : 0.72);
      }
      if (bar % 2 === 0) {
        b.addTap(bar, 11, 2, 0.78);
        b.addTap(bar, 15, 1, 0.78);
      } else {
        b.addTap(bar, 7, 1, 0.78);
        b.addTap(bar, 13, 3, 0.8);
      }
    } else if (bar < 26) {
      // Tempest I: 16th staircases + jumps
      b.addChord(bar, 0, bar % 2 === 0 ? [0, 3] : [1, 2], 0.96);
      const steps = [2, 4, 5, 6, 8, 10, 11, 12, 13, 14, 15];
      const lanesA: Lane[] = [1, 2, 3, 2, 0, 2, 1, 3, 2, 1, 0];
      const lanesB: Lane[] = [2, 1, 0, 1, 3, 1, 2, 0, 1, 2, 3];
      const lanes = bar % 2 === 0 ? lanesA : lanesB;
      for (let i = 0; i < steps.length; i++) {
        b.addTap(bar, steps[i], lanes[i], steps[i] % 4 === 0 ? 0.88 : 0.74);
      }
    } else if (bar < 30) {
      // Eye of Storm: holds + buildup
      if (bar < 29) {
        b.addHold(bar, 0, (bar % 2 === 0 ? 0 : 2) as Lane, 6, 0.85);
        b.addHold(bar, 8, (bar % 2 === 0 ? 3 : 1) as Lane, 6, 0.85);
      } else {
        for (let s = 0; s < 16; s += 2) {
          b.addTap(bar, s, (s / 2 % 4) as Lane, 0.82);
        }
        b.addTap(bar, 11, 2, 0.84);
        b.addTap(bar, 13, 1, 0.86);
        b.addTap(bar, 15, 3, 0.9);
      }
    } else {
      // Tempest Finale: intense 16th streams + chords
      b.addChord(bar, 0, bar % 2 === 0 ? [0, 2] : [1, 3], 1.0);
      if (bar < 45) {
        const steps = [2, 3, 4, 6, 7, 8, 9, 10, 12, 13, 14, 15];
        const lanesA: Lane[] = [1, 3, 2, 0, 1, 3, 2, 0, 1, 2, 3, 1];
        const lanesB: Lane[] = [2, 0, 1, 3, 2, 0, 1, 3, 2, 1, 0, 2];
        const lanes = bar % 2 === 0 ? lanesA : lanesB;
        for (let i = 0; i < steps.length; i++) {
          b.addTap(bar, steps[i], lanes[i], steps[i] % 4 === 0 ? 0.9 : 0.75);
        }
      } else {
        b.addTap(bar, 2, 1, 0.8);
        b.addTap(bar, 4, 3, 0.85);
        b.addTap(bar, 6, 2, 0.82);
        b.addTap(bar, 8, 0, 0.88);
        b.addChord(bar, 12, [0, 1, 2, 3], 1.0);
      }
    }
  }

  return b.build();
}
