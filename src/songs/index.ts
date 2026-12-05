import { evaluateChartDifficulty } from '../core/osu_difficulty.ts';
import { Mulberry32 } from '../core/prng.ts';
import type { Lane, Note, SongDefinition, SongGroup } from '../core/types.ts';
import { createClockworkTempest } from './clockwork_tempest.ts';
import { createCyberOverdrive } from './cyber_overdrive.ts';
import { createNeonPulse } from './neon_pulse.ts';

function deriveLightVariant(base: SongDefinition): SongDefinition {
  const seenBuckets = new Set<number>();
  const lightNotes: Note[] = [];
  const beatMs = 60000 / base.bpm;
  const minGapMs = Math.max(270, beatMs * 0.85);
  let lastAcceptedMs = -9999;

  for (const n of base.notes) {
    const bucket = Math.round(n.timeMs / 10) * 10;
    // Simplify chords to 1 note per timestamp
    if (seenBuckets.has(bucket)) continue;
    // Thin dense streams while preserving holds and strong beats
    if (n.kind === 'tap' && n.timeMs - lastAcceptedMs < minGapMs) {
      continue;
    }
    seenBuckets.add(bucket);
    lastAcceptedMs = n.timeMs;
    lightNotes.push({
      ...n,
      id: `${base.id}_light_${lightNotes.length + 1}`,
    });
  }

  const diff = evaluateChartDifficulty(lightNotes);
  return {
    ...base,
    id: `${base.id}_light`,
    groupId: base.groupId ?? `builtin_${base.id}`,
    versionName: `4K ${diff.difficulty}`,
    difficulty: diff.difficulty,
    starRating: diff.starRating,
    overallDifficulty: diff.overallDifficulty,
    difficultyRating: diff.difficultyRating,
    accentColor: diff.accentColor,
    notes: lightNotes,
  };
}

function deriveHeavyVariant(base: SongDefinition): SongDefinition {
  const heavyNotes: Note[] = base.notes.map((n, i) => ({
    ...n,
    id: `${base.id}_heavy_orig_${i + 1}`,
  }));

  const beatMs = 60000 / base.bpm;
  const eighthMs = Math.round(beatMs / 2);
  const sixteenthMs = Math.round(beatMs / 4);
  const occupied = new Set<string>(heavyNotes.map((n) => `${n.lane}:${Math.round(n.timeMs / 12) * 12}`));

  const isLaneBlocked = (lane: Lane, tMs: number): boolean => {
    for (const n of heavyNotes) {
      if (n.lane !== lane) continue;
      if (Math.abs(n.timeMs - tMs) < 115) return true;
      if (n.kind === 'hold' && n.endMs !== null && tMs >= n.timeMs - 90 && tMs <= n.endMs + 90) {
        return true;
      }
    }
    return false;
  };

  let extraSeq = 0;
  // Add clean jump chords on accented notes and 16th passing notes on later bars
  const origLen = base.notes.length;
  for (let i = 0; i < origLen; i++) {
    const n = base.notes[i];
    if (n.kind === 'hold') continue;

    // 1. Add complementary hand jump on accented beats
    if ((n.musicalAccent ?? 0) >= 0.78) {
      const oppLane = ((n.lane + 2) % 4) as Lane;
      const key = `${oppLane}:${Math.round(n.timeMs / 12) * 12}`;
      if (!occupied.has(key) && !isLaneBlocked(oppLane, n.timeMs)) {
        occupied.add(key);
        heavyNotes.push({
          id: `${base.id}_heavy_x_${++extraSeq}`,
          lane: oppLane,
          timeMs: n.timeMs,
          endMs: null,
          kind: 'tap',
          source: 'original',
          musicalAccent: 0.88,
        });
      }
    }

    // 2. Add melodic passing stream note halfway to next note
    if (i + 1 < origLen) {
      const gap = base.notes[i + 1].timeMs - n.timeMs;
      const passStep = gap >= eighthMs * 1.4 ? eighthMs : gap >= sixteenthMs * 1.65 ? sixteenthMs : 0;
      if (passStep > 0) {
        const passTime = n.timeMs + passStep;
        const passLane = (((n.lane <= 1 ? 2 : 1) + (extraSeq % 2)) % 4) as Lane;
        const key = `${passLane}:${Math.round(passTime / 12) * 12}`;
        if (!occupied.has(key) && !isLaneBlocked(passLane, passTime)) {
          occupied.add(key);
          heavyNotes.push({
            id: `${base.id}_heavy_x_${++extraSeq}`,
            lane: passLane,
            timeMs: passTime,
            endMs: null,
            kind: 'tap',
            source: 'original',
            musicalAccent: 0.72,
          });
        }
      }
    }
  }

  heavyNotes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  const diff = evaluateChartDifficulty(heavyNotes);
  return {
    ...base,
    id: `${base.id}_heavy`,
    groupId: base.groupId ?? `builtin_${base.id}`,
    versionName: `4K ${diff.difficulty}`,
    difficulty: diff.difficulty,
    starRating: diff.starRating,
    overallDifficulty: diff.overallDifficulty,
    difficultyRating: diff.difficultyRating,
    accentColor: diff.accentColor,
    notes: heavyNotes,
  };
}

/** Primary 3 flagship charts preserved untouched for balance & test parity. */
export const SONGS: readonly SongDefinition[] = [
  createNeonPulse(),
  createCyberOverdrive(),
  createClockworkTempest(),
];

const BUILTIN_VARIANTS: readonly SongDefinition[] = SONGS.flatMap((base) => [
  deriveLightVariant(base),
  base,
  deriveHeavyVariant(base),
]);

const importedPacks = new Map<string, SongDefinition[]>();

export function getAllSongs(): SongDefinition[] {
  const imported: SongDefinition[] = [];
  for (const list of importedPacks.values()) {
    imported.push(...list);
  }
  return [...BUILTIN_VARIANTS, ...imported];
}

export function getSongGroups(): SongGroup[] {
  const groupsMap = new Map<string, SongGroup>();
  for (const song of getAllSongs()) {
    const gid = song.groupId ?? song.packId ?? song.id;
    let grp = groupsMap.get(gid);
    if (!grp) {
      grp = {
        groupId: gid,
        title: song.title,
        artist: song.sourceType === 'osu' ? song.artist : song.subtitle,
        creator: song.creator,
        sourceType: song.sourceType ?? 'builtin',
        packId: song.packId,
        backgroundDataUrl: song.backgroundDataUrl,
        charts: [],
      };
      groupsMap.set(gid, grp);
    }
    grp.charts.push(song);
  }

  for (const grp of groupsMap.values()) {
    grp.charts.sort((a, b) => a.starRating - b.starRating || a.notes.length - b.notes.length);
  }
  return Array.from(groupsMap.values());
}

export function registerImportedPack(packId: string, songs: SongDefinition[]): void {
  importedPacks.set(packId, songs);
}

export function unregisterImportedPack(packId: string): void {
  importedPacks.delete(packId);
}

export function getSongById(id: string): SongDefinition {
  const all = getAllSongs();
  const found = all.find((s) => s.id === id);
  if (!found) {
    return SONGS[0];
  }
  return found;
}

export function pickMatchSong(
  p1PickId: string,
  p2PickId: string,
  seed: number,
): { song: SongDefinition; pickedFrom: 1 | 2 } {
  const rng = new Mulberry32(seed);
  const pickedFrom: 1 | 2 = rng.next() < 0.5 ? 1 : 2;
  const chosenId = pickedFrom === 1 ? p1PickId : p2PickId;
  return { song: getSongById(chosenId), pickedFrom };
}
