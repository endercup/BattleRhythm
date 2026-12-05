import { parseOsuFile } from './osu_parser.ts';
import type { SongDefinition } from './types.ts';
import { readZipArchive } from './zip_reader.ts';

export interface OszImportResult {
  packId: string;
  fileName: string;
  songs: SongDefinition[];
  audioFiles: Map<string, Uint8Array>;
  backgroundDataUrls: Map<string, string>;
  skippedCount: number;
  skippedDetails: string[];
}

export class OszImportError extends Error {
  constructor(
    readonly code: 'invalid_zip' | 'no_osu_files' | 'no_4k_charts' | 'missing_audio',
    message: string,
  ) {
    super(message);
  }
}

function mimeFromFileName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    bin += String.fromCharCode(...slice);
  }
  return btoa(bin);
}

/**
 * Unpacks an osu! .osz ZIP archive, extracts all 4K Mania (.osu) charts,
 * deduplicates and loads required audio files and optional background images.
 */
export async function parseOszPackage(
  bytes: Uint8Array,
  fileName: string,
  packId: string,
): Promise<OszImportResult> {
  let archive;
  try {
    archive = readZipArchive(bytes);
  } catch (err) {
    throw new OszImportError(
      'invalid_zip',
      err instanceof Error ? err.message : 'Invalid .osz archive',
    );
  }

  const osuEntries = archive.findByExtension('.osu');
  if (osuEntries.length === 0) {
    throw new OszImportError('no_osu_files', 'No .osu beatmap files found inside .osz package');
  }

  const parsedSongs: SongDefinition[] = [];
  const skippedDetails: string[] = [];

  for (const entry of osuEntries) {
    const text = await entry.readText();
    const res = parseOsuFile(text, { packId, fileName: entry.name });
    if (res.ok) {
      parsedSongs.push(res.song);
    } else {
      skippedDetails.push(`${res.versionName} (${res.reason === 'not_4k' ? `${res.keyCount}K` : 'non-mania'})`);
    }
  }

  if (parsedSongs.length === 0) {
    throw new OszImportError(
      'no_4k_charts',
      `No 4K osu!mania charts found (skipped: ${skippedDetails.join(', ')})`,
    );
  }

  // Extract referenced audio files (deduplicated)
  const audioFiles = new Map<string, Uint8Array>();
  const backgroundDataUrls = new Map<string, string>();
  const validSongs: SongDefinition[] = [];

  for (const song of parsedSongs) {
    const audioName = song.audioFileName ?? '';
    const audioKey = audioName.toLowerCase();
    if (!audioFiles.has(audioKey)) {
      const audioEntry = audioName ? archive.findEntry(audioName) : undefined;
      if (audioEntry) {
        audioFiles.set(audioKey, await audioEntry.readBytes());
      } else {
        // Fallback: look for any mp3/ogg/wav if AudioFilename had mismatch
        const fallback = archive.entries.find((e) => /\.(mp3|ogg|wav|m4a)$/i.test(e.normalizedName));
        if (fallback) {
          song.audioFileName = fallback.name;
          audioFiles.set(fallback.name.toLowerCase(), await fallback.readBytes());
        }
      }
    }

    const resolvedAudioKey = (song.audioFileName ?? '').toLowerCase();
    if (!audioFiles.has(resolvedAudioKey)) {
      skippedDetails.push(`${song.versionName ?? song.title} (missing audio: ${audioName})`);
      continue;
    }

    if (song.backgroundFileName) {
      const bgKey = song.backgroundFileName.toLowerCase();
      if (!backgroundDataUrls.has(bgKey)) {
        const bgEntry = archive.findEntry(song.backgroundFileName);
        if (bgEntry) {
          const bgBytes = await bgEntry.readBytes();
          const dataUrl = `data:${mimeFromFileName(bgEntry.name)};base64,${uint8ToBase64(bgBytes)}`;
          backgroundDataUrls.set(bgKey, dataUrl);
        }
      }
      const url = backgroundDataUrls.get(bgKey);
      if (url) {
        song.backgroundDataUrl = url;
      }
    }

    validSongs.push(song);
  }

  if (validSongs.length === 0) {
    throw new OszImportError('missing_audio', 'Audio file referenced by .osu chart could not be found in .osz');
  }

  // Sort difficulties ascending by note count & rating
  validSongs.sort((a, b) => a.notes.length - b.notes.length || a.difficultyRating - b.difficultyRating);

  return {
    packId,
    fileName,
    songs: validSongs,
    audioFiles,
    backgroundDataUrls,
    skippedCount: skippedDetails.length,
    skippedDetails,
  };
}
