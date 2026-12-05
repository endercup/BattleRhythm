import { BOT_PROFILES, cloneBalanceConfig } from '../config/balance.ts';
import { MatchEngine } from '../core/match_engine.ts';
import { SONGS } from '../songs/index.ts';
import type { BalanceConfig, BotProfileConfig, SongDefinition } from '../core/types.ts';

export interface SimScenario {
  name: string;
  song?: SongDefinition;
  p1: BotProfileConfig;
  p2: BotProfileConfig;
  config?: Partial<BalanceConfig>;
  seedsCount?: number;
}

export interface SimSummary {
  name: string;
  matches: number;
  p1Wins: number;
  p2Wins: number;
  draws: number;
  p1WinRatePct: number;
  p1AvgMatchScore: number;
  p2AvgMatchScore: number;
  p1AvgChartScore: number;
  p2AvgChartScore: number;
  avgAPPerSec: number;
  cancelRatioPct: number;
  avgJunkSpawnedPerPlayer: number;
  junkClearRatePct: number;
  avgPeakMergedNPS: number;
  avgOrigMissNearJunk: number;
  reboundChargeRatioPct: number;
  overflowRatePct: number;
  auditViolations: number;
}

export function runSimScenario(scenario: SimScenario): SimSummary {
  const seeds = scenario.seedsCount ?? 12;
  const songsToUse = scenario.song ? [scenario.song] : SONGS;

  let matches = 0;
  let p1Wins = 0;
  let p2Wins = 0;
  let draws = 0;

  let sumP1Match = 0;
  let sumP2Match = 0;
  let sumP1Chart = 0;
  let sumP2Chart = 0;

  let sumAPGen = 0;
  let sumAPSent = 0;
  let sumAPCanceled = 0;
  let sumDurationSec = 0;
  let sumJunkSpawned = 0;
  let sumJunkOverflow = 0;
  let sumJunkJudged = 0;
  let sumJunkCleared = 0;
  let sumPeakMergedNPS = 0;
  let sumOrigMissNearJunk = 0;
  let sumChargeTotal = 0;
  let sumChargeJunkAndMerged = 0;
  let auditViolations = 0;

  for (let s = 0; s < seeds; s++) {
    for (let k = 0; k < songsToUse.length; k++) {
      const song = songsToUse[k];
      const seed = 10000 + s * 131 + k * 17;
      const engine = new MatchEngine({
        song,
        matchSeed: seed,
        p1: { label: scenario.p1.name, botProfile: scenario.p1 },
        p2: { label: scenario.p2.name, botProfile: scenario.p2 },
        config: cloneBalanceConfig(scenario.config),
        recordReplay: false,
      });
      const res = engine.runToCompletion(10);
      matches++;

      if (res.winner === 0) p1Wins++;
      else if (res.winner === 1) p2Wins++;
      else draws++;

      sumP1Match += res.scores[0].matchScore;
      sumP2Match += res.scores[1].matchScore;
      sumP1Chart += res.scores[0].chartScore;
      sumP2Chart += res.scores[1].chartScore;

      const durSec = res.telemetry.durationMs / 1000;
      sumDurationSec += durSec * 2; // 2 players

      for (let pi = 0; pi < 2; pi++) {
        const pt = res.telemetry.players[pi];
        const sc = res.scores[pi];
        sumAPGen += pt.totalAPGenerated;
        sumAPSent += pt.totalAPSent;
        sumAPCanceled += pt.totalAPCanceled;
        sumJunkSpawned += pt.totalJunkSpawned;
        sumJunkOverflow += pt.totalJunkOverflow;
        sumJunkJudged += sc.junkJudged;
        sumJunkCleared += sc.junkPerfect + sc.junkGreat;
        sumPeakMergedNPS += pt.peakLocalMergedNPS;
        sumOrigMissNearJunk += pt.originalMissDuringJunkWindow;
        sumChargeTotal += pt.totalChargeEarned;
        sumChargeJunkAndMerged += pt.chargeFromJunk + pt.chargeFromMerged;
      }

      auditViolations += res.telemetry.auditViolations;
    }
  }

  const totalPlayerMatches = matches * 2;
  const totalIncomingAP = sumAPSent;
  const expectedJunkFromAP = Math.max(1, sumJunkSpawned + sumJunkOverflow);

  return {
    name: scenario.name,
    matches,
    p1Wins,
    p2Wins,
    draws,
    p1WinRatePct: (p1Wins / matches) * 100,
    p1AvgMatchScore: sumP1Match / matches,
    p2AvgMatchScore: sumP2Match / matches,
    p1AvgChartScore: sumP1Chart / matches,
    p2AvgChartScore: sumP2Chart / matches,
    avgAPPerSec: sumAPGen / Math.max(1, sumDurationSec),
    cancelRatioPct: totalIncomingAP === 0 ? 0 : (sumAPCanceled / totalIncomingAP) * 100,
    avgJunkSpawnedPerPlayer: sumJunkSpawned / totalPlayerMatches,
    junkClearRatePct: sumJunkJudged === 0 ? 100 : (sumJunkCleared / sumJunkJudged) * 100,
    avgPeakMergedNPS: sumPeakMergedNPS / totalPlayerMatches,
    avgOrigMissNearJunk: sumOrigMissNearJunk / totalPlayerMatches,
    reboundChargeRatioPct: sumChargeTotal === 0 ? 0 : (sumChargeJunkAndMerged / sumChargeTotal) * 100,
    overflowRatePct: (sumJunkOverflow / expectedJunkFromAP) * 100,
    auditViolations,
  };
}

export function getDefaultSimScenarios(): SimScenario[] {
  return [
    {
      name: 'Mirror Symmetry: Ace vs Ace',
      p1: BOT_PROFILES.ace,
      p2: BOT_PROFILES.ace,
      seedsCount: 8,
    },
    {
      name: 'Skill Gap: Master vs Ace',
      p1: BOT_PROFILES.master,
      p2: BOT_PROFILES.ace,
      seedsCount: 6,
    },
    {
      name: 'Skill Gap: Ace vs Club',
      p1: BOT_PROFILES.ace,
      p2: BOT_PROFILES.club,
      seedsCount: 6,
    },
    {
      name: 'Skill Gap: Club vs Novice',
      p1: BOT_PROFILES.club,
      p2: BOT_PROFILES.novice,
      seedsCount: 6,
    },
    {
      name: 'Strategy: Burst (11+ AP) vs Dribble (3 AP)',
      p1: { ...BOT_PROFILES.ace, fireStrategy: 'burst' },
      p2: { ...BOT_PROFILES.ace, fireStrategy: 'dribble' },
      seedsCount: 8,
    },
    {
      name: 'Strategy: Burst vs Defensive Counter',
      p1: { ...BOT_PROFILES.ace, fireStrategy: 'burst' },
      p2: { ...BOT_PROFILES.ace, fireStrategy: 'defensive_counter' },
      seedsCount: 8,
    },
    {
      name: 'Scoring (C1 leak_penalty): Normal vs Ignore-Junk',
      p1: { ...BOT_PROFILES.club, missBaseRate: 0.005, ignoreJunkRate: 0, fireStrategy: 'burst' },
      p2: { ...BOT_PROFILES.club, missBaseRate: 0.005, ignoreJunkRate: 1.0, fireStrategy: 'dribble' },
      config: { scoringMode: 'leak_penalty' },
      seedsCount: 6,
    },
    {
      name: 'Scoring (A pure_pressure): Normal vs Ignore-Junk',
      p1: { ...BOT_PROFILES.club, missBaseRate: 0.005, ignoreJunkRate: 0, fireStrategy: 'burst' },
      p2: { ...BOT_PROFILES.club, missBaseRate: 0.005, ignoreJunkRate: 1.0, fireStrategy: 'dribble' },
      config: { scoringMode: 'pure_pressure' },
      seedsCount: 6,
    },
    {
      name: 'Scoring (B junk_bonus): Master vs Ace (Feed Check)',
      p1: BOT_PROFILES.master,
      p2: BOT_PROFILES.ace,
      config: { scoringMode: 'junk_bonus' },
      seedsCount: 6,
    },
    {
      name: 'Fire Mode: auto_phrase (Ace vs Ace)',
      p1: BOT_PROFILES.ace,
      p2: BOT_PROFILES.ace,
      config: { fireMode: 'auto_phrase' },
      seedsCount: 6,
    },
    {
      name: 'Fire Mode: hybrid (Ace vs Ace)',
      p1: BOT_PROFILES.ace,
      p2: BOT_PROFILES.ace,
      config: { fireMode: 'hybrid' },
      seedsCount: 6,
    },
  ];
}
