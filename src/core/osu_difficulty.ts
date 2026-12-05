import { deriveOverallDifficulty } from './osu_judgement.ts';
import type { Note, SongDifficulty } from './types.ts';

/**
 * osu!mania 4K Star Rating & Official Difficulty Color Spectrum.
 * Mirrors osu.Game.Rulesets.Mania strain evaluation (individual column strain +
 * overall strain over 400ms sections, sorted descending with 0.9 peak decay) and
 * osu-web/lazer's gamma-2.2 RGB interpolated color spectrum.
 */

const SECTION_LENGTH_MS = 400;
const INDIVIDUAL_DECAY_BASE = 0.125;
const OVERALL_DECAY_BASE = 0.30;
const STAR_SCALING_FACTOR = 0.0295;

// Official osu-web / lazer difficulty color spectrum stops
const SPECTRUM_STOPS: ReadonlyArray<{ sr: number; rgb: [number, number, number] }> = [
  { sr: 0.1, rgb: [0x42, 0x90, 0xfb] }, // #4290FB (Deep Sky)
  { sr: 1.25, rgb: [0x4f, 0xc0, 0xff] }, // #4FC0FF (Light Blue - Easy)
  { sr: 2.0, rgb: [0x4f, 0xff, 0xd5] }, // #4FFFD5 (Mint - Normal)
  { sr: 2.5, rgb: [0x7c, 0xff, 0x4f] }, // #7CFF4F (Lime - Normal+)
  { sr: 3.3, rgb: [0xf6, 0xf0, 0x5c] }, // #F6F05C (Yellow - Hard)
  { sr: 4.2, rgb: [0xff, 0x80, 0x68] }, // #FF8068 (Orange/Coral - Insane)
  { sr: 4.9, rgb: [0xff, 0x4e, 0x6f] }, // #FF4E6F (Crimson/Pink - Insane+)
  { sr: 5.8, rgb: [0xc6, 0x45, 0xb8] }, // #C645B8 (Magenta - Expert)
  { sr: 6.7, rgb: [0x65, 0x63, 0xde] }, // #6563DE (Indigo/Purple - Expert+)
  { sr: 7.7, rgb: [0x18, 0x15, 0x8e] }, // #18158E (Deep Indigo)
  { sr: 9.0, rgb: [0x00, 0x00, 0x00] }, // #000000 (Black)
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function toHex(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
}

function interpolateGamma22(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): string {
  const gamma = 2.2;
  const invGamma = 1 / gamma;
  const ch = [0, 1, 2].map((i) => {
    const la = Math.pow(a[i] / 255, gamma);
    const lb = Math.pow(b[i] / 255, gamma);
    const mixed = la + (lb - la) * t;
    return Math.pow(Math.max(0, mixed), invGamma) * 255;
  });
  return `#${toHex(ch[0])}${toHex(ch[1])}${toHex(ch[2])}`;
}

/**
 * Returns the official osu! gamma-2.2 interpolated hex color for a given Star Rating.
 */
export function getStarRatingColor(starRating: number): string {
  const sr = Math.max(0, starRating);
  if (sr <= SPECTRUM_STOPS[0].sr) {
    const [r, g, b] = SPECTRUM_STOPS[0].rgb;
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }
  const last = SPECTRUM_STOPS[SPECTRUM_STOPS.length - 1];
  if (sr >= last.sr) {
    const [r, g, b] = last.rgb;
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  for (let i = 0; i < SPECTRUM_STOPS.length - 1; i++) {
    const s0 = SPECTRUM_STOPS[i];
    const s1 = SPECTRUM_STOPS[i + 1];
    if (sr >= s0.sr && sr <= s1.sr) {
      const t = (sr - s0.sr) / (s1.sr - s0.sr);
      return interpolateGamma22(s0.rgb, s1.rgb, t);
    }
  }
  return '#4fc0ff';
}

/**
 * Returns readable foreground text color for a Star Rating badge (osu! uses gold text for 6.5★+).
 */
export function getStarRatingTextColor(starRating: number): string {
  if (starRating >= 6.5) return '#ffd966';
  if (starRating >= 5.3) return '#ffffff';
  return '#090d16';
}

/**
 * Returns a visible border color on dark UI backgrounds even for ultra-high >=7.7★ dark indigo/black maps.
 */
export function getStarRatingBorderColor(starRating: number): string {
  if (starRating >= 8.2) return '#ffd966';
  if (starRating >= 7.2) return '#7c6eff';
  return getStarRatingColor(starRating);
}

/**
 * Official osu! Star Rating -> Difficulty Tier classification:
 * Easy < 2.00 | Normal < 2.70 | Hard < 4.00 | Insane < 5.30 | Expert < 6.50 | Expert+ >= 6.50
 */
export function classifyOsuDifficulty(starRating: number): SongDifficulty {
  if (starRating < 2.0) return 'Easy';
  if (starRating < 2.7) return 'Normal';
  if (starRating < 4.0) return 'Hard';
  if (starRating < 5.3) return 'Insane';
  if (starRating < 6.5) return 'Expert';
  return 'Expert+';
}

/**
 * Calculates osu!mania 4K strain-based Star Rating from chart notes.
 */
export function calculateManiaStarRating(notes: readonly Note[]): number {
  if (notes.length < 2) return notes.length === 0 ? 0 : 0.5;

  const sorted = notes.slice().sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);

  const individualStrains = [0, 0, 0, 0];
  let overallStrain = 1.0;

  const heldUntilByLane = [0, 0, 0, 0];
  const peaks: number[] = [];

  let currentSectionEnd = Math.ceil(sorted[0].timeMs / SECTION_LENGTH_MS) * SECTION_LENGTH_MS;
  if (currentSectionEnd <= sorted[0].timeMs) {
    currentSectionEnd += SECTION_LENGTH_MS;
  }
  let currentMaxStrain = 0;

  // Group simultaneous notes into timestamps for chord protection
  let idx = 0;
  let prevTimestamp = sorted[0].timeMs;

  while (idx < sorted.length) {
    const t = sorted[idx].timeMs;
    const chordGroup: Note[] = [];
    while (idx < sorted.length && Math.abs(sorted[idx].timeMs - t) <= 3) {
      chordGroup.push(sorted[idx]);
      idx++;
    }

    // Advance 400ms strain sections
    while (t > currentSectionEnd) {
      peaks.push(currentMaxStrain);
      const decaySec = (currentSectionEnd - prevTimestamp) / 1000;
      const maxInd = Math.max(...individualStrains);
      currentMaxStrain =
        maxInd * Math.pow(INDIVIDUAL_DECAY_BASE, Math.max(0, decaySec)) +
        overallStrain * Math.pow(OVERALL_DECAY_BASE, Math.max(0, decaySec));
      currentSectionEnd += SECTION_LENGTH_MS;
    }

    const deltaSec = Math.max(0.001, (t - prevTimestamp) / 1000);
    const overallDecay = Math.pow(OVERALL_DECAY_BASE, deltaSec);
    const individualDecay = Math.pow(INDIVIDUAL_DECAY_BASE, deltaSec);

    // Decay existing strains across all 4 columns
    for (let lane = 0; lane < 4; lane++) {
      individualStrains[lane] *= individualDecay;
    }
    overallStrain *= overallDecay;

    // Count active simultaneous holds across other lanes for hold factor
    let activeHoldFactor = 1.0;
    for (let lane = 0; lane < 4; lane++) {
      if (heldUntilByLane[lane] > t + 10) {
        activeHoldFactor += 0.18;
      }
    }

    let holdAddition = 0;
    const chordMult = 1 + Math.max(0, chordGroup.length - 1) * 0.42;

    for (const note of chordGroup) {
      // Individual column strain spike
      individualStrains[note.lane] += 2.0 * activeHoldFactor;
      if (note.kind === 'hold' && note.endMs !== null) {
        heldUntilByLane[note.lane] = Math.max(heldUntilByLane[note.lane], note.endMs);
        const holdDurSec = Math.max(0, (note.endMs - note.timeMs) / 1000);
        holdAddition = Math.max(holdAddition, Math.min(0.85, holdDurSec * 0.45));
      }
    }

    overallStrain += (1.0 * chordMult + holdAddition) * activeHoldFactor;

    const totalStrain = Math.max(...individualStrains) + overallStrain;
    if (totalStrain > currentMaxStrain) {
      currentMaxStrain = totalStrain;
    }

    prevTimestamp = t;
  }

  peaks.push(currentMaxStrain);

  // Descending peak summation with exponential weight 0.9 (osu!mania standard)
  peaks.sort((a, b) => b - a);
  let difficulty = 0;
  let weight = 1.0;
  for (const peak of peaks) {
    difficulty += peak * weight;
    weight *= 0.9;
  }

  const rawSr = difficulty * STAR_SCALING_FACTOR;
  return Math.round(clamp(rawSr, 0.3, 12.0) * 100) / 100;
}

export function evaluateChartDifficulty(notes: readonly Note[]): {
  starRating: number;
  overallDifficulty: number;
  difficulty: SongDifficulty;
  difficultyRating: number;
  accentColor: string;
} {
  const starRating = calculateManiaStarRating(notes);
  const overallDifficulty = deriveOverallDifficulty(starRating);
  const difficulty = classifyOsuDifficulty(starRating);
  const accentColor = getStarRatingColor(starRating);
  const difficultyRating = clamp(Math.round(starRating * 1.5), 1, 15);
  return { starRating, overallDifficulty, difficulty, difficultyRating, accentColor };
}
