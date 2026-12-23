import { evaluateChartDifficulty } from './osu_difficulty.ts';
import { hashSeed } from './prng.ts';
import type {
  Lane,
  Note,
  OsuTimingSection,
  SongDefinition,
  SongSection,
} from './types.ts';

export type OsuParseResult =
  | {
      ok: true;
      song: SongDefinition;
      audioFileName: string;
      backgroundFileName?: string;
    }
  | {
      ok: false;
      reason: 'not_mania' | 'not_4k' | 'empty_chart';
      mode: number;
      keyCount: number;
      versionName: string;
    };

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function splitKeyValue(line: string): [string, string] | null {
  const idx = line.indexOf(':');
  if (idx < 0) return null;
  return [line.slice(0, idx).trim(), line.slice(idx + 1).trim()];
}

function unquote(s: string): string {
  const trimmed = s.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function getSectionMeta(notes: readonly Note[], timingSections: readonly OsuTimingSection[]) {
  const evalDiff = evaluateChartDifficulty(notes);
  if (notes.length === 0) {
    return {
      ...evalDiff,
      sections: [{ name: 'Main', startBar: 0, endBar: 999, intensity: 0.75, subdivision: 8 as const }],
    };
  }
  const firstMs = notes[0].timeMs;
  const lastMs = notes[notes.length - 1].endMs ?? notes[notes.length - 1].timeMs;
  const spanSec = Math.max(1, (lastMs - firstMs) / 1000);
  const meanNPS = notes.length / spanSec;

  const hasKiai = timingSections.some((s) => s.kiai);
  const sections: SongSection[] = hasKiai
    ? [{ name: 'Standard', startBar: 0, endBar: 999, intensity: 0.72, subdivision: 16 }]
    : [{ name: 'Main', startBar: 0, endBar: 999, intensity: clamp(meanNPS / 8, 0.5, 0.95), subdivision: 16 }];

  return { ...evalDiff, sections };
}

/**
 * Parses an osu! beatmap (.osu) text file (format v5..v14) into a 4K Mania SongDefinition.
 * Rejects non-mania (Mode !== 3) and non-4K (CircleSize !== 4) charts cleanly.
 */
export function parseOsuFile(
  rawText: string,
  options: { packId: string; fileName: string; songIdPrefix?: string },
): OsuParseResult {
  const text = rawText.replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);

  let section = '';
  let mode = 0; // osu! defaults Mode to 0 if omitted in older formats
  let circleSize = 4;
  let overallDifficulty = 5; // osu! default OverallDifficulty when omitted
  let audioFileName = '';
  let audioLeadInMs = 0;
  let previewTimeMs: number | undefined;
  let title = '';
  let titleUnicode = '';
  let artist = '';
  let artistUnicode = '';
  let creator = '';
  let version = '';
  let beatmapId = '';
  let backgroundFileName: string | undefined;

  const rawTimingLines: string[] = [];
  const rawHitLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//')) continue;

    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1).trim();
      continue;
    }

    if (section === 'General') {
      const kv = splitKeyValue(line);
      if (!kv) continue;
      const [k, v] = kv;
      if (k === 'AudioFilename') audioFileName = v;
      else if (k === 'AudioLeadIn') audioLeadInMs = Math.max(0, Number(v) || 0);
      else if (k === 'PreviewTime') {
        const parsedPreview = Number(v);
        if (Number.isFinite(parsedPreview) && parsedPreview >= 0) {
          previewTimeMs = Math.round(parsedPreview);
        }
      } else if (k === 'Mode') mode = Math.round(Number(v) || 0);
    } else if (section === 'Metadata') {
      const kv = splitKeyValue(line);
      if (!kv) continue;
      const [k, v] = kv;
      if (k === 'Title') title = v;
      else if (k === 'TitleUnicode') titleUnicode = v;
      else if (k === 'Artist') artist = v;
      else if (k === 'ArtistUnicode') artistUnicode = v;
      else if (k === 'Creator') creator = v;
      else if (k === 'Version') version = v;
      else if (k === 'BeatmapID') beatmapId = v;
    } else if (section === 'Difficulty') {
      const kv = splitKeyValue(line);
      if (!kv) continue;
      const [k, v] = kv;
      if (k === 'CircleSize') circleSize = Number(v) || 4;
      else if (k === 'OverallDifficulty') {
        const parsedOd = Number(v);
        if (Number.isFinite(parsedOd)) {
          overallDifficulty = Math.round(clamp(parsedOd, 0, 10) * 10) / 10;
        }
      }
    } else if (section === 'Events') {
      // Background event: 0,0,"bg.jpg",0,0
      if (line.startsWith('0,')) {
        const parts = line.split(',');
        if (parts.length >= 3) {
          const candidate = unquote(parts[2]);
          if (/\.(jpe?g|png|webp|bmp)$/i.test(candidate)) {
            backgroundFileName = candidate;
          }
        }
      }
    } else if (section === 'TimingPoints') {
      rawTimingLines.push(line);
    } else if (section === 'HitObjects') {
      rawHitLines.push(line);
    }
  }

  const keyCount = Math.round(circleSize);
  if (mode !== 3) {
    return {
      ok: false,
      reason: 'not_mania',
      mode,
      keyCount,
      versionName: version || options.fileName,
    };
  }
  if (keyCount !== 4) {
    return {
      ok: false,
      reason: 'not_4k',
      mode,
      keyCount,
      versionName: version || options.fileName,
    };
  }

  // Parse [TimingPoints] -> build chronological OsuTimingSection[] (BPM, meter, kiai)
  const timingSections: OsuTimingSection[] = [];
  let curBeatLengthMs = 500; // fallback 120 BPM
  let curBpm = 120;
  let curMeter = 4;
  let curKiai = false;

  const parsedTiming = rawTimingLines
    .map((line) => {
      const p = line.split(',');
      if (p.length < 2) return null;
      const timeMs = Math.round(Number(p[0]) || 0);
      const beatLength = Number(p[1]);
      const meter = Math.max(1, Math.round(Number(p[2]) || 4));
      // Older v5 maps lack uninherited column; positive beatLength means uninherited
      const uninherited = p.length >= 7 ? Number(p[6]) === 1 : beatLength > 0;
      const effects = p.length >= 8 ? Number(p[7]) || 0 : 0;
      const kiai = (effects & 1) !== 0;
      return { timeMs, beatLength, meter, uninherited, kiai };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.timeMs - b.timeMs || (a.uninherited === b.uninherited ? 0 : a.uninherited ? -1 : 1));

  for (const tp of parsedTiming) {
    if (tp.uninherited && tp.beatLength > 0) {
      curBeatLengthMs = clamp(tp.beatLength, 30, 5000);
      curBpm = 60000 / curBeatLengthMs;
      curMeter = tp.meter;
      curKiai = tp.kiai;
      timingSections.push({
        timeMs: tp.timeMs,
        beatLengthMs: curBeatLengthMs,
        bpm: curBpm,
        meter: curMeter,
        kiai: curKiai,
      });
    } else if (tp.kiai !== curKiai) {
      curKiai = tp.kiai;
      if (timingSections.length === 0) {
        timingSections.push({
          timeMs: tp.timeMs,
          beatLengthMs: curBeatLengthMs,
          bpm: curBpm,
          meter: curMeter,
          kiai: curKiai,
        });
      } else {
        const last = timingSections[timingSections.length - 1];
        if (Math.abs(last.timeMs - tp.timeMs) <= 2) {
          last.kiai = curKiai;
        } else {
          timingSections.push({
            timeMs: tp.timeMs,
            beatLengthMs: curBeatLengthMs,
            bpm: curBpm,
            meter: curMeter,
            kiai: curKiai,
          });
        }
      }
    }
  }

  // Parse [HitObjects] -> 4K taps & holds
  const fileHash = hashSeed(options.fileName, version).toString(36);
  const songIdBase = `${options.packId}_${beatmapId || '0'}_${fileHash}`;
  const rawNotes: Note[] = [];
  let seq = 0;

  for (const line of rawHitLines) {
    const parts = line.split(',');
    if (parts.length < 5) continue;
    const x = Number(parts[0]);
    const timeMs = Math.round(Number(parts[2]));
    const type = Number(parts[3]) || 0;
    const hitSound = Number(parts[4]) || 0;
    if (!Number.isFinite(x) || !Number.isFinite(timeMs)) continue;

    const lane = clamp(Math.floor((x * 4) / 512), 0, 3) as Lane;
    const isHoldType = (type & 128) !== 0;
    let kind: 'tap' | 'hold' = 'tap';
    let endMs: number | null = null;

    if (isHoldType && parts.length >= 6) {
      const endPart = parts[5].split(':')[0];
      const parsedEnd = Math.round(Number(endPart));
      if (Number.isFinite(parsedEnd) && parsedEnd > timeMs + 30) {
        kind = 'hold';
        endMs = parsedEnd;
      }
    }

    // Accent weighting from osu! hitSound bitmask (whistle=2, finish=4, clap=8)
    let accent = 0.72;
    if ((hitSound & 4) !== 0) accent = 0.96;
    else if ((hitSound & 8) !== 0 || (hitSound & 2) !== 0) accent = 0.85;

    rawNotes.push({
      id: `${songIdBase}_n_${++seq}`,
      lane,
      timeMs: Math.max(0, timeMs),
      endMs,
      kind,
      source: 'original',
      musicalAccent: accent,
    });
  }

  if (rawNotes.length === 0) {
    return {
      ok: false,
      reason: 'empty_chart',
      mode,
      keyCount,
      versionName: version || options.fileName,
    };
  }

  // Sort chronologically, deduplicate same-lane/same-time, and sanitize hold overlaps
  rawNotes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  const notes: Note[] = [];
  const lastByLane: [Note | null, Note | null, Note | null, Note | null] = [null, null, null, null];

  for (const n of rawNotes) {
    const prev = lastByLane[n.lane];
    if (prev) {
      if (Math.abs(n.timeMs - prev.timeMs) <= 4) {
        // Duplicate note on same lane & timestamp
        continue;
      }
      if (prev.kind === 'hold' && prev.endMs !== null && prev.endMs >= n.timeMs - 10) {
        const clampedEnd = n.timeMs - 15;
        if (clampedEnd > prev.timeMs + 40) {
          prev.endMs = clampedEnd;
        } else {
          prev.kind = 'tap';
          prev.endMs = null;
        }
      }
    }
    notes.push(n);
    lastByLane[n.lane] = n;
  }

  const lastNoteEndMs = Math.max(...notes.map((n) => n.endMs ?? n.timeMs));
  const durationMs = lastNoteEndMs + 2500;

  // Compute duration-weighted modal BPM
  let modalBpm = 120;
  if (timingSections.length === 1) {
    modalBpm = timingSections[0].bpm;
  } else if (timingSections.length > 1) {
    const bpmDurations = new Map<number, number>();
    for (let i = 0; i < timingSections.length; i++) {
      const start = timingSections[i].timeMs;
      const end = i + 1 < timingSections.length ? timingSections[i + 1].timeMs : lastNoteEndMs;
      const dur = Math.max(100, end - start);
      const roundedBpm = Math.round(timingSections[i].bpm * 10) / 10;
      bpmDurations.set(roundedBpm, (bpmDurations.get(roundedBpm) ?? 0) + dur);
    }
    let bestDur = -1;
    for (const [b, d] of bpmDurations.entries()) {
      if (d > bestDur) {
        bestDur = d;
        modalBpm = b;
      }
    }
  }

  const displayTitle = titleUnicode || title || options.fileName.replace(/\.osu$/i, '');
  const displayArtist = artistUnicode || artist || 'Unknown Artist';
  const versionName = version || '4K';
  const meta = getSectionMeta(notes, timingSections);

  const song: SongDefinition = {
    id: songIdBase,
    title: displayTitle,
    subtitle: `[${versionName}] ${displayArtist}${creator ? ` // ${creator}` : ''}`,
    artist: displayArtist,
    bpm: Math.round(modalBpm * 10) / 10,
    tempoMap: [{ bar: 0, bpm: Math.round(modalBpm * 10) / 10 }],
    timeSignature: [timingSections[0]?.meter ?? 4, 4],
    difficulty: meta.difficulty,
    starRating: meta.starRating,
    overallDifficulty,
    difficultyRating: meta.difficultyRating,
    durationMs,
    accentColor: meta.accentColor,
    sections: meta.sections,
    notes,
    leadEvents: [],
    bassEvents: [],
    padEvents: [],
    drumEvents: [],
    sourceType: 'osu',
    groupId: options.packId,
    packId: options.packId,
    versionName,
    creator,
    audioLeadInMs,
    previewTimeMs,
    audioFileName,
    backgroundFileName,
    timingSections: timingSections.length > 0
      ? timingSections
      : [{ timeMs: 0, beatLengthMs: 60000 / modalBpm, bpm: modalBpm, meter: 4, kiai: false }],
  };

  return {
    ok: true,
    song,
    audioFileName,
    backgroundFileName,
  };
}
