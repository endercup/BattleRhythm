import {
  clampPlaybackRate,
  computeSoloClearLamp,
  computeSoloGrade,
} from '../core/solo_grade.ts';
import type {
  ScoreBreakdown,
  SoloClearLamp,
  SoloGrade,
} from '../core/types.ts';

export const SOLO_SCORES_STORAGE_KEY = 'battlerhythm_solo_pb_v1';

export interface SoloScoreRecord {
  songId: string;
  rate: number;
  grade: SoloGrade;
  clearLamp: SoloClearLamp;
  accuracy: number;
  exPrecision: number;
  maxCombo: number;
  meanAbsErrorMs: number;
  unstableRate: number;
  counts: {
    purePerfect: number;
    perfect: number;
    great: number;
    good: number;
    meh: number;
    miss: number;
  };
  achievedAt: number;
}

export type SoloScoreMap = Record<string, SoloScoreRecord>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function makeSoloScoreKey(songId: string, rate: number): string {
  return `${songId}@${clampPlaybackRate(rate).toFixed(2)}`;
}

function getDefaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isValidGrade(v: unknown): v is SoloGrade {
  return v === 'SS' || v === 'S' || v === 'A' || v === 'B' || v === 'C' || v === 'D';
}

function isValidLamp(v: unknown): v is SoloClearLamp {
  return v === 'AP' || v === 'FC' || v === 'CLEAR';
}

export function loadSoloScores(storage: StorageLike | null = getDefaultStorage()): SoloScoreMap {
  if (!storage) return {};
  try {
    const raw = storage.getItem(SOLO_SCORES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};

    const clean: SoloScoreMap = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || typeof v !== 'object') continue;
      const rec = v as Partial<SoloScoreRecord>;
      if (
        typeof rec.songId === 'string' &&
        typeof rec.rate === 'number' &&
        isValidGrade(rec.grade) &&
        isValidLamp(rec.clearLamp) &&
        typeof rec.accuracy === 'number' &&
        Number.isFinite(rec.accuracy)
      ) {
        clean[k] = {
          songId: rec.songId,
          rate: clampPlaybackRate(rec.rate),
          grade: rec.grade,
          clearLamp: rec.clearLamp,
          accuracy: rec.accuracy,
          exPrecision: Number.isFinite(rec.exPrecision) ? Number(rec.exPrecision) : 0,
          maxCombo: Number.isFinite(rec.maxCombo) ? Math.max(0, Math.round(Number(rec.maxCombo))) : 0,
          meanAbsErrorMs: Number.isFinite(rec.meanAbsErrorMs) ? Number(rec.meanAbsErrorMs) : 0,
          unstableRate: Number.isFinite(rec.unstableRate) ? Number(rec.unstableRate) : 0,
          counts: {
            purePerfect: Number(rec.counts?.purePerfect ?? 0) || 0,
            perfect: Number(rec.counts?.perfect ?? 0) || 0,
            great: Number(rec.counts?.great ?? 0) || 0,
            good: Number(rec.counts?.good ?? 0) || 0,
            meh: Number(rec.counts?.meh ?? 0) || 0,
            miss: Number(rec.counts?.miss ?? 0) || 0,
          },
          achievedAt: Number.isFinite(rec.achievedAt) ? Number(rec.achievedAt) : 0,
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveSoloScores(
  scores: SoloScoreMap,
  storage: StorageLike | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(SOLO_SCORES_STORAGE_KEY, JSON.stringify(scores));
  } catch {
    // ignore storage quota errors
  }
}

export function getSoloRecord(
  songId: string,
  rate: number,
  storage: StorageLike | null = getDefaultStorage(),
): SoloScoreRecord | null {
  const all = loadSoloScores(storage);
  return all[makeSoloScoreKey(songId, rate)] ?? null;
}

/**
 * Returns the headline PB record for a chart (used on Song Cards).
 * Prefers the standard 1.00x record if present; otherwise picks the highest accuracy record.
 */
export function getBestSoloRecordForSong(
  songId: string,
  storage: StorageLike | null = getDefaultStorage(),
): SoloScoreRecord | null {
  const all = loadSoloScores(storage);
  const std = all[makeSoloScoreKey(songId, 1.0)];
  if (std) return std;

  let best: SoloScoreRecord | null = null;
  for (const rec of Object.values(all)) {
    if (rec.songId !== songId) continue;
    if (!best || isBetterSoloScore(rec, best)) {
      best = rec;
    }
  }
  return best;
}

export function isBetterSoloScore(
  candidate: SoloScoreRecord,
  existing: SoloScoreRecord | null,
): boolean {
  if (!existing) return true;
  if (Math.abs(candidate.accuracy - existing.accuracy) > 1e-4) {
    return candidate.accuracy > existing.accuracy;
  }
  if (Math.abs(candidate.exPrecision - existing.exPrecision) > 1e-4) {
    return candidate.exPrecision > existing.exPrecision;
  }
  if (candidate.counts.miss !== existing.counts.miss) {
    return candidate.counts.miss < existing.counts.miss;
  }
  return candidate.maxCombo > existing.maxCombo;
}

export interface RecordSoloRunParams {
  songId: string;
  rate: number;
  score: ScoreBreakdown;
  maxCombo: number;
  isAutoPlay?: boolean;
  isReplay?: boolean;
  nowMs?: number;
}

export interface RecordSoloRunOutcome {
  record: SoloScoreRecord;
  isNewBest: boolean;
  previousBest: SoloScoreRecord | null;
}

export function recordSoloRun(
  params: RecordSoloRunParams,
  storage: StorageLike | null = getDefaultStorage(),
): RecordSoloRunOutcome {
  const rate = clampPlaybackRate(params.rate);
  const s = params.score;
  const record: SoloScoreRecord = {
    songId: params.songId,
    rate,
    grade: computeSoloGrade(s),
    clearLamp: computeSoloClearLamp(s),
    accuracy: s.chartScore,
    exPrecision: s.exPrecision,
    maxCombo: params.maxCombo,
    meanAbsErrorMs: s.meanAbsErrorMs,
    unstableRate: s.unstableRate,
    counts: {
      purePerfect: s.originalPurePerfect,
      perfect: Math.max(0, s.originalPerfect - s.originalPurePerfect),
      great: s.originalGreat,
      good: s.originalGood,
      meh: s.originalMeh,
      miss: s.originalMiss,
    },
    achievedAt: params.nowMs ?? Date.now(),
  };

  const all = loadSoloScores(storage);
  const key = makeSoloScoreKey(params.songId, rate);
  const previousBest = all[key] ?? null;

  if (params.isAutoPlay || params.isReplay || s.originalJudged === 0) {
    return { record, isNewBest: false, previousBest };
  }

  const isNewBest = isBetterSoloScore(record, previousBest);
  if (isNewBest) {
    all[key] = record;
    saveSoloScores(all, storage);
  }

  return { record, isNewBest, previousBest };
}
