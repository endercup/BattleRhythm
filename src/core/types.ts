export type Lane = 0 | 1 | 2 | 3;

export type NoteSource = 'original' | 'junk';
export type NoteKind = 'tap' | 'hold';

export type JudgementTier = 'purePerfect' | 'perfect' | 'great' | 'good' | 'meh' | 'miss';
export type CombatJudgement = 'perfect' | 'great' | 'good' | 'miss';

export type FireMode = 'manual' | 'auto_phrase' | 'hybrid';
export type ScoringMode = 'leak_penalty' | 'pure_pressure' | 'junk_bonus';
export type MatchMode = 'battle' | 'solo';
export type SoloGrade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';
export type SoloClearLamp = 'AP' | 'FC' | 'CLEAR';
export type BurstTier = 'skirmish' | 'assault' | 'overdrive';
export type SongDifficulty = 'Easy' | 'Normal' | 'Hard' | 'Insane' | 'Expert' | 'Expert+';

export type BotDifficultyId = 'novice' | 'club' | 'ace' | 'master';
export type BotFireStrategy = 'burst' | 'dribble' | 'defensive_counter' | 'adaptive';

export type JunkPatternType =
  | 'accent_single'
  | 'alternating_hand'
  | 'staircase'
  | 'mini_stream'
  | 'accent_chord'
  | 'controlled_minijack'
  | 'junk_hold';

export interface Note {
  id: string;
  lane: Lane;
  timeMs: number;
  endMs: number | null;
  kind: NoteKind;
  source: NoteSource;
  packetId?: string;
  patternType?: JunkPatternType;
  musicalAccent?: number;
}

export interface NoteRuntimeState {
  note: Note;
  judged: boolean;
  judgement: JudgementTier | null;
  hitErrorMs: number | null;
  isHolding: boolean;
  holdCompleted: boolean;
  holdBroken: boolean;
  lastHoldTickMs: number;
  tailJudged?: boolean;
  tailJudgement?: JudgementTier | null;
  tailErrorMs?: number | null;
}

export interface SongSection {
  name: string;
  startBar: number;
  endBar: number;
  intensity: number; // 0.35 (intro/break) to 1.0 (drop/finale)
  subdivision: 8 | 16; // primary rhythmic subdivision for candidate Junk slots
}

export interface TempoEvent {
  bar: number;
  bpm: number;
}

export interface OsuTimingSection {
  timeMs: number;
  beatLengthMs: number;
  bpm: number;
  meter: number;
  kiai: boolean;
}

export interface SynthTrackNote {
  timeMs: number;
  durationMs: number;
  midi: number;
  velocity: number;
}

export interface DrumHit {
  timeMs: number;
  type: 'kick' | 'snare' | 'hat' | 'crash';
  velocity: number;
}

export interface SongDefinition {
  id: string;
  title: string;
  subtitle: string;
  artist: string;
  bpm: number;
  tempoMap: TempoEvent[];
  timeSignature: [number, number];
  difficulty: SongDifficulty;
  starRating: number;
  overallDifficulty?: number;
  difficultyRating: number;
  durationMs: number;
  accentColor: string;
  sections: SongSection[];
  notes: Note[];
  // Musical synthesis blueprint
  leadEvents: SynthTrackNote[];
  bassEvents: SynthTrackNote[];
  padEvents: SynthTrackNote[];
  drumEvents: DrumHit[];
  // Optional grouping / osu! metadata
  sourceType?: 'builtin' | 'osu';
  groupId?: string;
  packId?: string;
  versionName?: string;
  creator?: string;
  audioLeadInMs?: number;
  previewTimeMs?: number;
  audioFileName?: string;
  backgroundFileName?: string;
  backgroundDataUrl?: string;
  timingSections?: OsuTimingSection[];
}

export interface SongGroup {
  groupId: string;
  title: string;
  artist: string;
  creator?: string;
  sourceType: 'builtin' | 'osu';
  packId?: string;
  backgroundDataUrl?: string;
  charts: SongDefinition[];
}

export interface MusicalSlot {
  slotIndex: number;
  timeMs: number;
  beat: number;
  bar: number;
  subdivision: 4 | 8 | 16;
  sectionName: string;
  sectionIntensity: number;
  musicalWeight: number;
  occupiedLanes: Lane[];
  activeHoldLanes: Lane[];
  localOriginalNPS: number;
  leftHandCount: number;
  rightHandCount: number;
}

export interface MusicalGrid {
  songId: string;
  bpm: number;
  beatDurationMs: number;
  barDurationMs: number;
  beatTimesMs: number[];
  barTimesMs: number[];
  phraseTimesMs: number[];
  slots: MusicalSlot[];
  chartBPS: number;
  peakOriginalNPS: number;
  meanOriginalNPS: number;
  firstNoteMs: number;
  lastOriginalNoteMs: number;
  attackCutoffMs: number;
}

export type PacketStatus = 'pending' | 'canceled' | 'settled';

export interface AttackPacket {
  id: string;
  sourcePlayer: 0 | 1;
  targetPlayer: 0 | 1;
  initialAmount: number;
  remainingAmount: number;
  tier: BurstTier;
  createdAtMs: number;
  settleAtMs: number;
  earliestNoteMs: number;
  seed: number;
  status: PacketStatus;
  canceledAmount: number;
  generatedJunkCount: number;
  overflowAmount: number;
}

export interface JudgementPopup {
  id: number;
  lane: Lane;
  noteKind: NoteKind;
  judgement: JudgementTier;
  source: NoteSource;
  hitErrorMs: number | null;
  timeMs: number;
  holdEvent?: 'hold_complete' | 'hold_break';
}

export interface CombatEffect {
  id: number;
  type: 'attack_sent' | 'attack_canceled' | 'junk_locked' | 'junk_spawned';
  playerIndex: 0 | 1;
  amount: number;
  tier?: BurstTier;
  timeMs: number;
}

export interface ScoreBreakdown {
  originalTotal: number;
  originalJudged: number;
  originalPurePerfect: number;
  originalPerfect: number;
  originalGreat: number;
  originalGood: number;
  originalMeh: number;
  originalMiss: number;
  junkReceived: number;
  junkJudged: number;
  junkPurePerfect: number;
  junkPerfect: number;
  junkGreat: number;
  junkGood: number;
  junkMeh: number;
  junkMiss: number;
  chartScore: number;       // 0..100
  exPrecision: number;      // 0..100
  junkLeakagePct: number;   // penalty % under leak_penalty
  junkBonusPct: number;     // bonus % under junk_bonus
  matchScore: number;       // 0..100+
  meanAbsErrorMs: number;
  meanSignedErrorMs: number;
  stdDevErrorMs: number;
  unstableRate: number;
}

export interface PlayerTelemetry {
  totalChargeEarned: number;
  chargeFromOriginal: number;
  chargeFromJunk: number;
  chargeFromMerged: number;
  chargeFromHold: number;
  totalAPGenerated: number;
  totalAPSent: number;
  totalAPCanceled: number;
  totalAPReceived: number;
  totalJunkSpawned: number;
  totalJunkOverflow: number;
  originalMissDuringJunkWindow: number;
  peakLocalMergedNPS: number;
  peakMergedDifficulty: number;
  maxCombatStreak: number;
  maxChartCombo: number;
  fireCount: number;
  burstTierCounts: Record<BurstTier, number>;
}

export interface PlayerStateSnapshot {
  playerIndex: 0 | 1;
  label: string;
  isBot: boolean;
  heldLanes: [boolean, boolean, boolean, boolean];
  chartCombo: number;
  combatStreak: number;
  attackCharge: number;
  attackBank: number;
  maxBank: number;
  fireCooldownRemainingMs: number;
  canFireOffensive: boolean;
  canFireDefensive: boolean;
  pendingIncomingTotal: number;
  incomingQueue: AttackPacket[];
  activeNotes: NoteRuntimeState[];
  score: ScoreBreakdown;
  telemetry: PlayerTelemetry;
  lastPopup: JudgementPopup | null;
  recentPopups: JudgementPopup[];
  localOriginalNPS: number;
  localMergedNPS: number;
  activeJunkCount: number;
}

export interface MatchTelemetry {
  songId: string;
  durationMs: number;
  mode?: MatchMode;
  playbackRate?: number;
  scoringMode: ScoringMode;
  fireMode: FireMode;
  auditViolations: number;
  auditDetails: string[];
  players: [PlayerTelemetry, PlayerTelemetry];
}

export interface MatchResult {
  winner: 0 | 1 | 'draw';
  winReason: 'match_score' | 'ex_precision' | 'attack_sent' | 'timing_error' | 'draw';
  scores: [ScoreBreakdown, ScoreBreakdown];
  telemetry: MatchTelemetry;
  hitErrors?: [number[], number[]];
}

export interface MatchSnapshot {
  timeMs: number;
  durationMs: number;
  mode?: MatchMode;
  playbackRate?: number;
  song: SongDefinition;
  attackCutoffMs: number;
  attacksLocked: boolean;
  finished: boolean;
  players: [PlayerStateSnapshot, PlayerStateSnapshot];
  effects: CombatEffect[];
  result: MatchResult | null;
  beatTimesMs?: number[];
  barTimesMs?: number[];
  timing?: TimingWindowsConfig;
}

export interface ReplayInputEvent {
  timeMs: number;
  playerIndex: 0 | 1;
  type: 'lane_down' | 'lane_up' | 'fire';
  lane?: Lane;
}

export interface ReplayData {
  version: 1;
  mode?: MatchMode;
  playbackRate?: number;
  matchSeed: number;
  songId: string;
  p1PickId: string;
  p2PickId: string;
  balanceSnapshot: BalanceConfig;
  p1IsBot: boolean;
  p2IsBot: boolean;
  p1BotProfile?: BotProfileConfig;
  p2BotProfile?: BotProfileConfig;
  events: ReplayInputEvent[];
}

export interface BotProfileConfig {
  id: BotDifficultyId;
  name: string;
  baseSigmaMs: number;       // timing std dev
  baseBiasMs: number;
  missBaseRate: number;      // baseline miss rate on relaxed patterns
  npsComfortCap: number;     // local NPS where error scales up
  pressureSensitivity: number; // extra timing jitter under high NPS / Junk
  ignoreJunkRate: number;    // 0..1 (for testing ignore-junk exploits)
  fireStrategy: BotFireStrategy;
}

export interface TimingWindowsConfig {
  overallDifficulty: number;
  purePerfectMs: number;
  perfectMs: number;
  greatMs: number;
  goodMs: number;
  mehMs: number;
  missCutoffMs: number;
  holdReleaseMultiplier: number;
  beatPointBucketMs: number;
}

export interface CombatBalanceConfig {
  maxBank: number;
  minFireAP: number;
  maxSingleBurstAP: number;
  fireCooldownMs: number;
  baseAPPerBeat: number;
  densityRefBPS: number;
  densityExponent: number;
  densityMinMult: number;
  densityMaxMult: number;
  junkChargeFactor: number;
  mergedChordChargeFactor: number;
  holdBonusMin: number;
  holdBonusMax: number;
  streakTiers: ReadonlyArray<{ minStreak: number; multiplier: number }>;
  targetDelayMs: number;
  minDelayMs: number;
  maxDelayMs: number;
  songEndCutoffLeadMs: number;
  songEndLastNoteMarginMs: number;
  skirmishMaxAP: number;
  assaultMaxAP: number;
  assaultLaunchBonusAP: number;
  overdriveLaunchBonusAP: number;
  autoPhraseMinAP: number;
  autoCancelImminentMs: number;
}

export interface GeneratorConstraintsConfig {
  minSameLaneGapMs: number;
  holdGuardMs: number;
  maxSimultaneousSkirmish: number;
  maxSimultaneousAssault: number;
  maxSimultaneousOverdrive: number;
  maxMergedNPSScale: number;
  minPeakNPSAllowance: number;
  hardMaxMergedNPS: number;
  maxConsecutiveJacks: number;
  jackThresholdMs: number;
  maxChordsPerSecond: number;
  maxHandNotesIn600ms: number;
  minSightReadLeadMs: number;
  scrollBufferMs: number;
  maxMergedDifficulty: number;
  junkNotesPerAP: number;
}

export interface ScoringBalanceConfig {
  perfectWeight: number;
  greatWeight: number;
  goodWeight: number;
  mehWeight: number;
  missWeight: number;
  leakPenaltyGreatPct: number;
  leakPenaltyGoodPct: number;
  leakPenaltyMehPct: number;
  leakPenaltyMissPct: number;
  junkBonusPerfectPct: number;
  junkBonusMissPct: number;
}

export interface BalanceConfig {
  timing: TimingWindowsConfig;
  combat: CombatBalanceConfig;
  generator: GeneratorConstraintsConfig;
  scoring: ScoringBalanceConfig;
  fireMode: FireMode;
  scoringMode: ScoringMode;
  scrollApproachMs: number;
}
