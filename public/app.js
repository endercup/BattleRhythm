// src/core/osu_judgement.ts
var DEFAULT_OSU_OD = 8;
var HOLD_RELEASE_WINDOW_MULTIPLIER = 1.5;
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function round1(v) {
  return Math.round((v + 1e-9) * 10) / 10;
}
function deriveOverallDifficulty(starRating) {
  return round1(clamp(5 + starRating * 0.72, 5, 9.5));
}
function computeOsuManiaTimingWindows(overallDifficulty = DEFAULT_OSU_OD) {
  const od = round1(clamp(overallDifficulty, 0, 10));
  const purePerfectMs = round1(od < 5 ? 22.4 - 0.6 * od : 24.9 - 1.1 * od);
  return {
    overallDifficulty: od,
    purePerfectMs,
    perfectMs: round1(64 - 3 * od),
    greatMs: round1(97 - 3 * od),
    goodMs: round1(127 - 3 * od),
    mehMs: round1(151 - 3 * od),
    missCutoffMs: round1(188 - 3 * od),
    holdReleaseMultiplier: HOLD_RELEASE_WINDOW_MULTIPLIER,
    beatPointBucketMs: 5
  };
}
function computeOsuManiaTailWindows(tap) {
  const mult = tap.holdReleaseMultiplier || HOLD_RELEASE_WINDOW_MULTIPLIER;
  return {
    purePerfectMs: round1(tap.purePerfectMs * mult),
    perfectMs: round1(tap.perfectMs * mult),
    greatMs: round1(tap.greatMs * mult),
    goodMs: round1(tap.goodMs * mult),
    mehMs: round1(tap.mehMs * mult),
    missCutoffMs: round1(tap.missCutoffMs * mult)
  };
}
function classifyOsuTapHit(deltaMs, w) {
  if (deltaMs < -w.missCutoffMs) return "ignore";
  if (deltaMs < -w.mehMs) return "miss";
  const abs = Math.abs(deltaMs);
  if (abs <= w.purePerfectMs) return "purePerfect";
  if (abs <= w.perfectMs) return "perfect";
  if (abs <= w.greatMs) return "great";
  if (abs <= w.goodMs) return "good";
  if (abs <= w.mehMs) return "meh";
  return "miss";
}
function classifyOsuHoldTail(deltaMs, w) {
  const tw = computeOsuManiaTailWindows(w);
  const abs = Math.abs(deltaMs);
  if (abs <= tw.purePerfectMs) return "purePerfect";
  if (abs <= tw.perfectMs) return "perfect";
  if (abs <= tw.greatMs) return "great";
  if (abs <= tw.goodMs) return "good";
  if (abs <= tw.mehMs) return "meh";
  return "miss";
}

// src/config/balance.ts
var DEFAULT_BALANCE_CONFIG = {
  timing: computeOsuManiaTimingWindows(DEFAULT_OSU_OD),
  combat: {
    maxBank: 20,
    minFireAP: 3,
    maxSingleBurstAP: 14,
    fireCooldownMs: 900,
    baseAPPerBeat: 0.19,
    densityRefBPS: 4.5,
    densityExponent: 0.65,
    densityMinMult: 0.55,
    densityMaxMult: 1.65,
    junkChargeFactor: 0.72,
    mergedChordChargeFactor: 1.2,
    holdBonusMin: 0.5,
    holdBonusMax: 0.9,
    streakTiers: [
      {
        minStreak: 45,
        multiplier: 1.75
      },
      {
        minStreak: 28,
        multiplier: 1.6
      },
      {
        minStreak: 16,
        multiplier: 1.4
      },
      {
        minStreak: 8,
        multiplier: 1.2
      },
      {
        minStreak: 1,
        multiplier: 1
      }
    ],
    targetDelayMs: 2200,
    minDelayMs: 1700,
    maxDelayMs: 3200,
    songEndCutoffLeadMs: 7e3,
    songEndLastNoteMarginMs: 500,
    skirmishMaxAP: 5,
    assaultMaxAP: 10,
    assaultLaunchBonusAP: 2,
    overdriveLaunchBonusAP: 3,
    autoPhraseMinAP: 4,
    autoCancelImminentMs: 1050
  },
  generator: {
    minSameLaneGapMs: 115,
    holdGuardMs: 90,
    maxSimultaneousSkirmish: 2,
    maxSimultaneousAssault: 3,
    maxSimultaneousOverdrive: 3,
    maxMergedNPSScale: 1.5,
    minPeakNPSAllowance: 12.5,
    hardMaxMergedNPS: 16.5,
    maxConsecutiveJacks: 2,
    jackThresholdMs: 210,
    maxChordsPerSecond: 4,
    maxHandNotesIn600ms: 4,
    minSightReadLeadMs: 1100,
    scrollBufferMs: 250,
    maxMergedDifficulty: 20,
    junkNotesPerAP: 1.05
  },
  scoring: {
    perfectWeight: 1,
    greatWeight: 2 / 3,
    goodWeight: 1 / 3,
    mehWeight: 1 / 6,
    missWeight: 0,
    leakPenaltyGreatPct: 0.02,
    leakPenaltyGoodPct: 0.08,
    leakPenaltyMehPct: 0.14,
    leakPenaltyMissPct: 0.25,
    junkBonusPerfectPct: 0.04,
    junkBonusMissPct: 0.25
  },
  fireMode: "manual",
  scoringMode: "leak_penalty",
  scrollApproachMs: 650
};
function cloneBalanceConfig(overrides) {
  const base = {
    timing: {
      ...DEFAULT_BALANCE_CONFIG.timing
    },
    combat: {
      ...DEFAULT_BALANCE_CONFIG.combat,
      streakTiers: DEFAULT_BALANCE_CONFIG.combat.streakTiers.map((t2) => ({
        ...t2
      }))
    },
    generator: {
      ...DEFAULT_BALANCE_CONFIG.generator
    },
    scoring: {
      ...DEFAULT_BALANCE_CONFIG.scoring
    },
    fireMode: DEFAULT_BALANCE_CONFIG.fireMode,
    scoringMode: DEFAULT_BALANCE_CONFIG.scoringMode,
    scrollApproachMs: DEFAULT_BALANCE_CONFIG.scrollApproachMs
  };
  if (!overrides) return base;
  return {
    ...base,
    ...overrides,
    timing: {
      ...base.timing,
      ...overrides.timing ?? {}
    },
    combat: {
      ...base.combat,
      ...overrides.combat ?? {},
      streakTiers: overrides.combat?.streakTiers ? overrides.combat.streakTiers.map((t2) => ({
        ...t2
      })) : base.combat.streakTiers
    },
    generator: {
      ...base.generator,
      ...overrides.generator ?? {}
    },
    scoring: {
      ...base.scoring,
      ...overrides.scoring ?? {}
    }
  };
}
var BOT_PROFILES = {
  novice: {
    id: "novice",
    name: "Novice Bot",
    baseSigmaMs: 42,
    baseBiasMs: 6,
    missBaseRate: 0.045,
    npsComfortCap: 5.2,
    pressureSensitivity: 1.65,
    ignoreJunkRate: 0,
    fireStrategy: "dribble"
  },
  club: {
    id: "club",
    name: "Club Bot",
    baseSigmaMs: 28,
    baseBiasMs: 2,
    missBaseRate: 0.015,
    npsComfortCap: 7.4,
    pressureSensitivity: 1.25,
    ignoreJunkRate: 0,
    fireStrategy: "adaptive"
  },
  ace: {
    id: "ace",
    name: "Ace Bot",
    baseSigmaMs: 19,
    baseBiasMs: 0,
    missBaseRate: 4e-3,
    npsComfortCap: 10.2,
    pressureSensitivity: 0.85,
    ignoreJunkRate: 0,
    fireStrategy: "adaptive"
  },
  master: {
    id: "master",
    name: "Master Bot",
    baseSigmaMs: 12,
    baseBiasMs: 0,
    missBaseRate: 1e-3,
    npsComfortCap: 13.5,
    pressureSensitivity: 0.5,
    ignoreJunkRate: 0,
    fireStrategy: "burst"
  }
};

// src/core/difficulty_analyzer.ts
function lowerBound(notes, targetMs) {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = lo + hi >>> 1;
    if (notes[mid].timeMs < targetMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
var DifficultyAnalyzer = class _DifficultyAnalyzer {
  static evaluateWindow(mergedNotes, centerMs, config) {
    const start1s = centerMs - 500;
    const end1s = centerMs + 500;
    const start700 = centerMs - 700;
    const end700 = centerMs + 700;
    const start300 = centerMs - 300;
    const end300 = centerMs + 300;
    const isSorted = mergedNotes.length < 2 || mergedNotes[0].timeMs <= mergedNotes[mergedNotes.length - 1].timeMs;
    const scanStart = isSorted ? lowerBound(mergedNotes, start700) : 0;
    let localNPS = 0;
    const buckets = /* @__PURE__ */ new Map();
    const laneTimes = [
      [],
      [],
      [],
      []
    ];
    let leftHandLoad600ms = 0;
    let rightHandLoad600ms = 0;
    for (let i = scanStart; i < mergedNotes.length; i++) {
      const n = mergedNotes[i];
      if (isSorted && n.timeMs > end700) break;
      if (n.timeMs < start700 || n.timeMs > end700) continue;
      laneTimes[n.lane].push(n.timeMs);
      if (n.timeMs >= start1s && n.timeMs < end1s) {
        localNPS++;
        const b = Math.round(n.timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        buckets.set(b, (buckets.get(b) ?? 0) + 1);
      }
      if (n.timeMs >= start300 && n.timeMs < end300) {
        if (n.lane <= 1) leftHandLoad600ms++;
        else rightHandLoad600ms++;
      }
    }
    let chordCount1s = 0;
    for (const count of buckets.values()) {
      if (count >= 2) chordCount1s++;
    }
    let maxConsecutiveJacks = 1;
    const jackThresh = config.generator.jackThresholdMs;
    for (let lane = 0; lane < 4; lane++) {
      const times = laneTimes[lane];
      if (!isSorted && times.length > 1) times.sort((a, b) => a - b);
      let streak = 1;
      for (let i = 1; i < times.length; i++) {
        if (times[i] - times[i - 1] <= jackThresh) {
          streak++;
          if (streak > maxConsecutiveJacks) maxConsecutiveJacks = streak;
        } else {
          streak = 1;
        }
      }
    }
    const maxHand = Math.max(leftHandLoad600ms, rightHandLoad600ms);
    const minHand = Math.min(leftHandLoad600ms, rightHandLoad600ms);
    const handImbalanceRatio = maxHand === 0 ? 0 : (maxHand - minHand) / Math.max(1, maxHand);
    const mergedDifficulty = localNPS * 1 + chordCount1s * 0.65 + Math.max(0, maxConsecutiveJacks - 1) * 1.35 + Math.max(0, maxHand - 2) * 0.75;
    return {
      localNPS,
      chordCount1s,
      maxConsecutiveJacks,
      leftHandLoad600ms,
      rightHandLoad600ms,
      handImbalanceRatio,
      mergedDifficulty
    };
  }
  static computePeakMetrics(mergedNotes, config) {
    if (mergedNotes.length === 0) return {
      peakNPS: 0,
      peakDifficulty: 0
    };
    const sorted = mergedNotes.slice().sort((a, b) => a.timeMs - b.timeMs);
    let peakNPS = 0;
    let peakDifficulty = 0;
    for (let i = 0; i < sorted.length; i++) {
      const t2 = sorted[i].timeMs;
      let count = 0;
      for (let j = i; j < sorted.length && sorted[j].timeMs < t2 + 1e3; j++) {
        count++;
      }
      if (count > peakNPS) peakNPS = count;
      const metrics = _DifficultyAnalyzer.evaluateWindow(sorted, t2 + 250, config);
      if (metrics.mergedDifficulty > peakDifficulty) {
        peakDifficulty = metrics.mergedDifficulty;
      }
    }
    return {
      peakNPS,
      peakDifficulty
    };
  }
};

// src/core/prng.ts
var Mulberry32 = class {
  state;
  constructor(seed) {
    this.state = seed >>> 0;
    if (this.state === 0) {
      this.state = 1831565813;
    }
  }
  /** Returns float in [0, 1). */
  next() {
    let t2 = this.state += 1831565813;
    t2 = Math.imul(t2 ^ t2 >>> 15, t2 | 1);
    t2 ^= t2 + Math.imul(t2 ^ t2 >>> 7, t2 | 61);
    return ((t2 ^ t2 >>> 14) >>> 0) / 4294967296;
  }
  /** Returns integer in [min, max] inclusive. */
  int(min, max) {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }
  /** Picks one element from a non-empty array. */
  pick(items) {
    return items[Math.floor(this.next() * items.length)];
  }
  /** Weighted random pick. */
  weightedPick(items) {
    let total = 0;
    for (const entry of items) {
      if (entry.weight > 0) total += entry.weight;
    }
    if (total <= 0) return items[0].item;
    let r = this.next() * total;
    for (const entry of items) {
      if (entry.weight <= 0) continue;
      r -= entry.weight;
      if (r <= 0) return entry.item;
    }
    return items[items.length - 1].item;
  }
  /** Returns a new shuffled copy of an array. */
  shuffle(items) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }
};
function hashSeed(...parts) {
  let h = 2166136261 >>> 0;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 255;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// src/core/bot_player.ts
var BotPlayer = class {
  playerIndex;
  profile;
  grid;
  config;
  rng;
  scheduledNoteIds;
  actions;
  actionCursor;
  constructor(playerIndex, profile, grid, config, seed) {
    this.playerIndex = playerIndex;
    this.profile = profile;
    this.grid = grid;
    this.config = config;
    this.scheduledNoteIds = /* @__PURE__ */ new Set();
    this.actions = [];
    this.actionCursor = 0;
    this.rng = new Mulberry32(hashSeed(seed, "bot", playerIndex, profile.id));
  }
  /** Box-Muller standard normal sample. */
  nextGaussian() {
    const u1 = Math.max(1e-7, this.rng.next());
    const u2 = this.rng.next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
  scheduleNotes(upcomingNotes, allMergedNotes) {
    for (const st of upcomingNotes) {
      const note = st.note;
      if (st.judged || this.scheduledNoteIds.has(note.id)) continue;
      this.scheduledNoteIds.add(note.id);
      if (note.source === "junk" && this.profile.ignoreJunkRate > 0) {
        if (this.rng.next() < this.profile.ignoreJunkRate) {
          continue;
        }
      }
      const local = DifficultyAnalyzer.evaluateWindow(allMergedNotes, note.timeMs, this.config);
      const excessNPS = Math.max(0, local.localNPS - this.profile.npsComfortCap);
      const junkStress = note.source === "junk" ? 1.15 : 1;
      const missProb = Math.min(0.55, this.profile.missBaseRate + excessNPS * 0.018 * this.profile.pressureSensitivity * junkStress);
      if (this.rng.next() < missProb) {
        continue;
      }
      const sigma = this.profile.baseSigmaMs * (1 + excessNPS * 0.11 * this.profile.pressureSensitivity) * (note.source === "junk" ? 1.08 : 1);
      let offset = this.profile.baseBiasMs + this.nextGaussian() * sigma;
      const maxHitWindow = this.config.timing.mehMs * 0.96;
      if (Math.abs(offset) > maxHitWindow && this.rng.next() < 0.72) {
        offset = Math.sign(offset) * maxHitWindow * (0.65 + 0.3 * this.rng.next());
      }
      const pressMs = Math.max(0, Math.round(note.timeMs + offset));
      this.actions.push({
        timeMs: pressMs,
        lane: note.lane,
        type: "down",
        noteId: note.id
      });
      let releaseMs = pressMs + 32;
      if (note.kind === "hold" && note.endMs !== null) {
        const tailMeh = this.config.timing.mehMs * this.config.timing.holdReleaseMultiplier;
        const maxRel = Math.min(tailMeh * 0.85, 70);
        let relOffset = this.profile.baseBiasMs + this.nextGaussian() * (sigma * 0.65);
        if (Math.abs(relOffset) > maxRel && this.rng.next() < 0.85) {
          relOffset = Math.sign(relOffset) * maxRel * (0.45 + 0.4 * this.rng.next());
        }
        releaseMs = Math.max(pressMs + 35, Math.round(note.endMs + relOffset));
      }
      this.actions.push({
        timeMs: releaseMs,
        lane: note.lane,
        type: "up",
        noteId: note.id
      });
    }
    this.actions.sort((a, b) => a.timeMs - b.timeMs);
  }
  popActionsUntil(timeMs) {
    const ready = [];
    while (this.actionCursor < this.actions.length && this.actions[this.actionCursor].timeMs <= timeMs) {
      ready.push(this.actions[this.actionCursor]);
      this.actionCursor++;
    }
    return ready;
  }
  shouldFire(timeMs, attackBank, pendingIncoming, soonestSettleMs, canFireOff, canFireDef) {
    if (timeMs > this.grid.attackCutoffMs) return false;
    if (!canFireOff && !canFireDef) return false;
    const strat = this.profile.fireStrategy;
    if (pendingIncoming > 0 && soonestSettleMs !== null && soonestSettleMs - timeMs <= 950 && canFireDef) {
      return true;
    }
    if (this.grid.attackCutoffMs - timeMs <= 1200 && canFireOff) {
      return true;
    }
    if (strat === "dribble") {
      return canFireOff && attackBank >= this.config.combat.minFireAP;
    }
    if (strat === "defensive_counter") {
      if (pendingIncoming > 0 && canFireDef && attackBank >= Math.min(pendingIncoming, 6)) {
        return true;
      }
      return canFireOff && attackBank >= 12;
    }
    if (strat === "burst") {
      return canFireOff && attackBank >= 11;
    }
    if (pendingIncoming > 0 && attackBank >= pendingIncoming + 4 && canFireDef) {
      return true;
    }
    if (attackBank >= 11 && canFireOff) return true;
    if (attackBank >= 8 && pendingIncoming === 0 && this.rng.next() < 0.04) return true;
    return false;
  }
};

// src/core/chart_analyzer.ts
function clamp2(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function getSectionAtBar(sections, bar) {
  for (const s of sections) {
    if (bar >= s.startBar && bar <= s.endBar) return s;
  }
  return sections[sections.length - 1] ?? {
    name: "Main",
    startBar: 0,
    endBar: 999,
    intensity: 0.75,
    subdivision: 8
  };
}
function lowerBoundTime(notes, targetMs) {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = lo + hi >>> 1;
    if (notes[mid].timeMs < targetMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
var ChartAnalyzer = class _ChartAnalyzer {
  static analyze(song, config) {
    const notes = song.notes.slice().sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    const holdNotes = notes.filter((n) => n.kind === "hold" && n.endMs !== null);
    const firstNoteMs = notes.length > 0 ? notes[0].timeMs : 2e3;
    const lastOriginalNoteMs = notes.length > 0 ? Math.max(...notes.map((n) => n.endMs ?? n.timeMs)) : song.durationMs - 2e3;
    const beatDurationMs = 6e4 / Math.max(1, song.bpm);
    const beatsPerBar = song.timeSignature[0] || 4;
    const barDurationMs = beatDurationMs * beatsPerBar;
    const maxSlotMs = lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;
    const beatTimesMs = [];
    const barTimesMs = [];
    const phraseTimesMs = [];
    const rawSlots = [];
    const timingSections = song.timingSections;
    if (timingSections && timingSections.length > 0) {
      _ChartAnalyzer.buildMultiBpmGrid(timingSections, firstNoteMs, song.durationMs, maxSlotMs, beatTimesMs, barTimesMs, phraseTimesMs, rawSlots);
    } else {
      _ChartAnalyzer.buildFixedBpmGrid(song, firstNoteMs, beatDurationMs, beatsPerBar, barDurationMs, maxSlotMs, beatTimesMs, barTimesMs, phraseTimesMs, rawSlots);
    }
    const bucketMs = config.timing.beatPointBucketMs;
    const beatBuckets = /* @__PURE__ */ new Set();
    for (const n of notes) {
      beatBuckets.add(Math.round(n.timeMs / bucketMs) * bucketMs);
    }
    const activeSpanSec = Math.max(1, (lastOriginalNoteMs - firstNoteMs) / 1e3);
    const chartBPS = beatBuckets.size / activeSpanSec;
    const meanOriginalNPS = notes.length / activeSpanSec;
    let peakOriginalNPS = 0;
    for (let i = 0; i < notes.length; i++) {
      const start = notes[i].timeMs;
      let count = 0;
      for (let j = i; j < notes.length && notes[j].timeMs < start + 1e3; j++) {
        count++;
      }
      if (count > peakOriginalNPS) peakOriginalNPS = count;
    }
    const rawCutoff = lastOriginalNoteMs - config.combat.songEndCutoffLeadMs;
    let attackCutoffMs = Math.max(firstNoteMs + Math.min(barDurationMs, 2e3), rawCutoff);
    for (let i = barTimesMs.length - 1; i >= 0; i--) {
      if (barTimesMs[i] <= rawCutoff) {
        attackCutoffMs = barTimesMs[i];
        break;
      }
    }
    const melodyTimes = /* @__PURE__ */ new Set();
    for (const m of song.leadEvents) {
      melodyTimes.add(Math.round(m.timeMs / 15) * 15);
    }
    const drumTimes = /* @__PURE__ */ new Map();
    for (const d of song.drumEvents) {
      const key = Math.round(d.timeMs / 15) * 15;
      const bonus = d.type === "snare" || d.type === "crash" ? 0.25 : d.type === "kick" ? 0.2 : 0.08;
      drumTimes.set(key, Math.max(drumTimes.get(key) ?? 0, bonus));
    }
    const slots = [];
    const holdGuard = config.generator.holdGuardMs;
    for (let idx = 0; idx < rawSlots.length; idx++) {
      const rs = rawSlots[idx];
      const timeMs = rs.timeMs;
      const occupiedSet = /* @__PURE__ */ new Set();
      const holdSet = /* @__PURE__ */ new Set();
      let localOriginalNPS = 0;
      let leftHandCount = 0;
      let rightHandCount = 0;
      let origAccent = 0;
      const startIdx = lowerBoundTime(notes, timeMs - 500);
      for (let j = startIdx; j < notes.length; j++) {
        const n = notes[j];
        if (n.timeMs >= timeMs + 500) break;
        localOriginalNPS++;
        if (Math.abs(n.timeMs - timeMs) <= 14) {
          occupiedSet.add(n.lane);
          origAccent = Math.max(origAccent, n.musicalAccent ?? 0.6);
        }
        if (n.timeMs >= timeMs - 300 && n.timeMs < timeMs + 300) {
          if (n.lane <= 1) leftHandCount++;
          else rightHandCount++;
        }
      }
      for (let h = 0; h < holdNotes.length; h++) {
        const hn = holdNotes[h];
        if (hn.timeMs - holdGuard > timeMs) break;
        if (hn.endMs !== null && timeMs <= hn.endMs + holdGuard) {
          holdSet.add(hn.lane);
        }
      }
      let musicalWeight = rs.baseWeight;
      if (melodyTimes.size > 0 || drumTimes.size > 0) {
        const key15 = Math.round(timeMs / 15) * 15;
        if (melodyTimes.has(key15)) musicalWeight += 0.14;
        musicalWeight += drumTimes.get(key15) ?? 0;
      }
      if (origAccent > 0) musicalWeight += 0.12;
      slots.push({
        slotIndex: idx,
        timeMs,
        beat: rs.beat,
        bar: rs.bar,
        subdivision: rs.subdivision,
        sectionName: rs.sectionName,
        sectionIntensity: rs.sectionIntensity,
        musicalWeight: clamp2(musicalWeight, 0.1, 1.5),
        occupiedLanes: Array.from(occupiedSet).sort(),
        activeHoldLanes: Array.from(holdSet).sort(),
        localOriginalNPS,
        leftHandCount,
        rightHandCount
      });
    }
    return {
      songId: song.id,
      bpm: song.bpm,
      beatDurationMs,
      barDurationMs,
      beatTimesMs,
      barTimesMs,
      phraseTimesMs,
      slots,
      chartBPS,
      peakOriginalNPS,
      meanOriginalNPS,
      firstNoteMs,
      lastOriginalNoteMs,
      attackCutoffMs
    };
  }
  static buildFixedBpmGrid(song, firstNoteMs, beatDurationMs, beatsPerBar, barDurationMs, maxSlotMs, beatTimesMs, barTimesMs, phraseTimesMs, rawSlots) {
    const anchorMs = firstNoteMs;
    const sixteenthMs = beatDurationMs / 4;
    const totalBeats = Math.ceil((song.durationMs - anchorMs) / beatDurationMs) + 4;
    for (let b = 0; b <= totalBeats; b++) {
      const t2 = Math.round(anchorMs + b * beatDurationMs);
      if (t2 <= song.durationMs) {
        beatTimesMs.push(t2);
        if (b % beatsPerBar === 0) {
          barTimesMs.push(t2);
          if (b / beatsPerBar % 4 === 0) {
            phraseTimesMs.push(t2);
          }
        }
      }
    }
    const totalBars = Math.ceil((maxSlotMs - anchorMs) / barDurationMs);
    for (let bar = 0; bar <= totalBars; bar++) {
      const section = getSectionAtBar(song.sections, bar);
      const stepIncrement = section.subdivision === 16 ? 1 : 2;
      for (let step16 = 0; step16 < 16; step16 += stepIncrement) {
        const timeMs = Math.round(anchorMs + bar * barDurationMs + step16 * sixteenthMs);
        if (timeMs < firstNoteMs || timeMs > maxSlotMs) continue;
        const sub = step16 % 4 === 0 ? 4 : step16 % 2 === 0 ? 8 : 16;
        const beat = bar * beatsPerBar + step16 / 4;
        let baseWeight = section.intensity * 0.45;
        if (step16 === 0) baseWeight += 0.35;
        else if (sub === 4) baseWeight += 0.22;
        else if (sub === 8) baseWeight += 0.12;
        else baseWeight += 0.04;
        rawSlots.push({
          timeMs,
          beat,
          bar,
          subdivision: sub,
          sectionName: section.name,
          sectionIntensity: section.intensity,
          baseWeight
        });
      }
    }
  }
  static buildMultiBpmGrid(timingSections, firstNoteMs, durationMs, maxSlotMs, beatTimesMs, barTimesMs, phraseTimesMs, rawSlots) {
    let globalBeat = 0;
    let globalBar = 0;
    for (let s = 0; s < timingSections.length; s++) {
      const sec = timingSections[s];
      const nextTimeMs = s + 1 < timingSections.length ? timingSections[s + 1].timeMs : durationMs;
      const beatLen = Math.max(60, sec.beatLengthMs);
      const sixteenthLen = beatLen / 4;
      const meter = Math.max(1, sec.meter || 4);
      const intensity = sec.kiai ? 0.96 : 0.72;
      const sectionName = sec.kiai ? "Kiai" : "Main";
      const maxSteps = Math.ceil((nextTimeMs - sec.timeMs) / beatLen) + 1;
      for (let b = 0; b < maxSteps; b++) {
        const beatTime = Math.round(sec.timeMs + b * beatLen);
        if (beatTime >= nextTimeMs - 2 || beatTime > durationMs) break;
        if (beatTime >= 0) {
          beatTimesMs.push(beatTime);
          if (b % meter === 0) {
            barTimesMs.push(beatTime);
            if (globalBar % 4 === 0) {
              phraseTimesMs.push(beatTime);
            }
            globalBar++;
          }
        }
        const stepInc = beatLen < 230 ? 2 : 1;
        for (let q = 0; q < 4; q += stepInc) {
          const slotMs = Math.round(sec.timeMs + b * beatLen + q * sixteenthLen);
          if (slotMs < firstNoteMs || slotMs > maxSlotMs || slotMs >= nextTimeMs - 2) continue;
          const sub = q === 0 ? 4 : q === 2 ? 8 : 16;
          const isDownbeat = q === 0 && b % meter === 0;
          let baseWeight = intensity * 0.45;
          if (isDownbeat) baseWeight += 0.35;
          else if (sub === 4) baseWeight += 0.22;
          else if (sub === 8) baseWeight += 0.12;
          else baseWeight += 0.04;
          rawSlots.push({
            timeMs: slotMs,
            beat: globalBeat + q / 4,
            bar: Math.max(0, globalBar - 1),
            subdivision: sub,
            sectionName,
            sectionIntensity: intensity,
            baseWeight
          });
        }
        globalBeat++;
      }
    }
  }
};

// src/core/generator_validator.ts
var GeneratorValidator = class _GeneratorValidator {
  static maxSimultaneousForTier(tier, config) {
    switch (tier) {
      case "skirmish":
        return config.generator.maxSimultaneousSkirmish;
      case "assault":
        return config.generator.maxSimultaneousAssault;
      case "overdrive":
        return config.generator.maxSimultaneousOverdrive;
    }
  }
  static maxMergedNPSAllowed(grid, config) {
    if (grid.peakOriginalNPS >= 14) {
      return Math.min(24, Math.max(config.generator.hardMaxMergedNPS, grid.peakOriginalNPS + 3));
    }
    const scaled = Math.ceil(grid.peakOriginalNPS * config.generator.maxMergedNPSScale);
    return Math.min(config.generator.hardMaxMergedNPS, Math.max(config.generator.minPeakNPSAllowance, scaled));
  }
  static maxMergedDifficultyAllowed(grid, config) {
    if (grid.peakOriginalNPS >= 14) {
      return Math.max(config.generator.maxMergedDifficulty, grid.peakOriginalNPS * 1.65);
    }
    return config.generator.maxMergedDifficulty;
  }
  static maxChordsPerSecondAllowed(grid, config) {
    if (grid.peakOriginalNPS >= 14) {
      return Math.max(config.generator.maxChordsPerSecond, 8);
    }
    return config.generator.maxChordsPerSecond;
  }
  static maxHandNotesIn600msAllowed(grid, config) {
    if (grid.peakOriginalNPS >= 14) {
      return Math.max(config.generator.maxHandNotesIn600ms, 7);
    }
    return config.generator.maxHandNotesIn600ms;
  }
  /**
   * Validates whether adding `candidates` to `existingMerged` preserves every physical constraint.
   */
  static validateCandidates(existingMerged, candidates, ctx) {
    const { grid, config, earliestAllowedMs, tier } = ctx;
    const gen = config.generator;
    const maxSlotMs = grid.lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;
    const maxNPS = _GeneratorValidator.maxMergedNPSAllowed(grid, config);
    const maxDiff = _GeneratorValidator.maxMergedDifficultyAllowed(grid, config);
    const maxChords = _GeneratorValidator.maxChordsPerSecondAllowed(grid, config);
    const maxHand600 = _GeneratorValidator.maxHandNotesIn600msAllowed(grid, config);
    const maxSimul = _GeneratorValidator.maxSimultaneousForTier(tier, config);
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (c.timeMs < earliestAllowedMs) {
        return {
          valid: false,
          reason: "sight_read_lead_violation"
        };
      }
      if (c.timeMs > maxSlotMs) {
        return {
          valid: false,
          reason: "song_end_boundary_violation"
        };
      }
      if (c.kind === "hold") {
        if (c.endMs === null || c.endMs <= c.timeMs + 80) {
          return {
            valid: false,
            reason: "invalid_hold_duration"
          };
        }
        if (c.endMs > maxSlotMs) {
          return {
            valid: false,
            reason: "hold_exceeds_song_end"
          };
        }
      }
      for (let j = i + 1; j < candidates.length; j++) {
        const other = candidates[j];
        if (c.lane === other.lane && Math.abs(c.timeMs - other.timeMs) < gen.minSameLaneGapMs) {
          return {
            valid: false,
            reason: "candidate_internal_lane_gap"
          };
        }
      }
    }
    const combined = existingMerged.concat(candidates).sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    const cEndMax = Math.max(...candidates.map((c) => c.endMs ?? c.timeMs));
    const cStartMin = Math.min(...candidates.map((c) => c.timeMs));
    for (const cand of candidates) {
      const candEnd = cand.endMs ?? cand.timeMs;
      for (const n of existingMerged) {
        const nEnd = n.endMs ?? n.timeMs;
        if (nEnd < cand.timeMs - 1500 || n.timeMs > candEnd + 1500) continue;
        if (n.lane === cand.lane) {
          const gapStart = Math.abs(n.timeMs - cand.timeMs);
          if (gapStart < gen.minSameLaneGapMs) {
            return {
              valid: false,
              reason: "same_lane_gap"
            };
          }
          if (n.kind === "hold" && n.endMs !== null) {
            if (cand.timeMs >= n.timeMs - gen.holdGuardMs && candEnd <= n.endMs + gen.holdGuardMs) {
              return {
                valid: false,
                reason: "existing_hold_occupancy"
              };
            }
            if (!(candEnd + gen.holdGuardMs < n.timeMs || cand.timeMs - gen.holdGuardMs > n.endMs)) {
              return {
                valid: false,
                reason: "existing_hold_overlap"
              };
            }
          }
          if (cand.kind === "hold" && cand.endMs !== null) {
            if (!(nEnd + gen.holdGuardMs < cand.timeMs || n.timeMs - gen.holdGuardMs > cand.endMs)) {
              return {
                valid: false,
                reason: "candidate_hold_overlap"
              };
            }
          }
        }
      }
      const bucket = Math.round(cand.timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
      let simul = 0;
      for (const n of combined) {
        const nb = Math.round(n.timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        if (nb === bucket) simul++;
      }
      if (simul > maxSimul || simul > 4) {
        return {
          valid: false,
          reason: "simultaneous_cap"
        };
      }
      for (const n of existingMerged) {
        if (n.kind === "hold" && n.endMs !== null && n.lane !== cand.lane) {
          const sameHand = n.lane <= 1 && cand.lane <= 1 || n.lane >= 2 && cand.lane >= 2;
          if (sameHand && cand.timeMs >= n.timeMs && cand.timeMs <= n.endMs) {
            const nearSameLane = combined.filter((m) => m.lane === cand.lane && m.id !== cand.id && Math.abs(m.timeMs - cand.timeMs) < 190);
            if (nearSameLane.length > 0) {
              return {
                valid: false,
                reason: "hold_adjacent_fast_tap"
              };
            }
          }
        }
      }
    }
    const affected = combined.filter((n) => n.timeMs >= cStartMin - 1100 && n.timeMs <= cEndMax + 1100);
    for (let i = 0; i < affected.length; i++) {
      const t2 = affected[i].timeMs;
      let npsCount = 0;
      const chordBuckets = /* @__PURE__ */ new Map();
      for (let j = i; j < affected.length && affected[j].timeMs < t2 + 1e3; j++) {
        npsCount++;
        const b = Math.round(affected[j].timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        chordBuckets.set(b, (chordBuckets.get(b) ?? 0) + 1);
      }
      if (npsCount > maxNPS) {
        return {
          valid: false,
          reason: "max_local_nps"
        };
      }
      let chords1s = 0;
      for (const c of chordBuckets.values()) {
        if (c >= 2) chords1s++;
      }
      if (chords1s > maxChords) {
        return {
          valid: false,
          reason: "max_chords_per_second"
        };
      }
      let left600 = 0;
      let right600 = 0;
      for (let j = i; j < affected.length && affected[j].timeMs < t2 + 600; j++) {
        if (affected[j].lane <= 1) left600++;
        else right600++;
      }
      if (left600 > maxHand600 || right600 > maxHand600) {
        return {
          valid: false,
          reason: "hand_load_cap"
        };
      }
    }
    const touchedLanes = new Set(candidates.map((c) => c.lane));
    for (const lane of touchedLanes) {
      const laneNotes = combined.filter((n) => n.lane === lane && n.timeMs >= cStartMin - 650 && n.timeMs <= cEndMax + 650);
      let streak = 1;
      for (let i = 1; i < laneNotes.length; i++) {
        if (laneNotes[i].timeMs - laneNotes[i - 1].timeMs <= gen.jackThresholdMs) {
          streak++;
          if (streak > gen.maxConsecutiveJacks) {
            return {
              valid: false,
              reason: "max_consecutive_jacks"
            };
          }
        } else {
          streak = 1;
        }
      }
    }
    for (let i = 0; i < affected.length; i++) {
      const m = DifficultyAnalyzer.evaluateWindow(combined, affected[i].timeMs + 250, config);
      if (m.mergedDifficulty > maxDiff) {
        return {
          valid: false,
          reason: "max_merged_difficulty"
        };
      }
    }
    for (const cand of candidates) {
      const metrics = DifficultyAnalyzer.evaluateWindow(combined, cand.timeMs, config);
      if (metrics.mergedDifficulty > maxDiff) {
        return {
          valid: false,
          reason: "max_merged_difficulty"
        };
      }
    }
    return {
      valid: true
    };
  }
  /**
   * Full post-generation / post-match audit of a player's entire merged chart.
   * Ensures ZERO hard physical constraint violations exist anywhere on the timeline.
   */
  static auditMergedChart(mergedNotes, grid, config, packetEarliestById) {
    const violations = [];
    const gen = config.generator;
    const sorted = mergedNotes.slice().sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
    const maxSlotMs = grid.lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;
    const maxNPS = _GeneratorValidator.maxMergedNPSAllowed(grid, config);
    const maxDiff = _GeneratorValidator.maxMergedDifficultyAllowed(grid, config);
    const maxChords = _GeneratorValidator.maxChordsPerSecondAllowed(grid, config);
    const maxHand600 = _GeneratorValidator.maxHandNotesIn600msAllowed(grid, config);
    let junkNotes = 0;
    for (let lane = 0; lane < 4; lane++) {
      const laneNotes = sorted.filter((n) => n.lane === lane);
      let jackStreak = 1;
      for (let i = 0; i < laneNotes.length; i++) {
        const cur = laneNotes[i];
        if (cur.source === "junk") {
          junkNotes++;
          if (cur.timeMs > maxSlotMs) {
            violations.push(`Junk ${cur.id} past song end boundary (${cur.timeMs} > ${maxSlotMs})`);
          }
          if (packetEarliestById && cur.packetId) {
            const earliest = packetEarliestById.get(cur.packetId);
            if (earliest !== void 0 && cur.timeMs < earliest) {
              violations.push(`Junk ${cur.id} violates sight-read lead (${cur.timeMs} < ${earliest})`);
            }
          }
        }
        if (i > 0) {
          const prev = laneNotes[i - 1];
          const involvesJunk = prev.source === "junk" || cur.source === "junk";
          const gap = cur.timeMs - prev.timeMs;
          if (gap === 0) {
            violations.push(`Duplicate lane ${lane} note at ${cur.timeMs}ms`);
          } else if (involvesJunk && gap < gen.minSameLaneGapMs) {
            violations.push(`Lane ${lane} gap ${gap}ms < ${gen.minSameLaneGapMs}ms at ${cur.timeMs}ms`);
          }
          if (involvesJunk && prev.kind === "hold" && prev.endMs !== null) {
            if (cur.timeMs <= prev.endMs + gen.holdGuardMs) {
              violations.push(`Note ${cur.id} collides with hold ${prev.id} on lane ${lane}`);
            }
          }
          if (involvesJunk && gap <= gen.jackThresholdMs) {
            jackStreak++;
            if (jackStreak > gen.maxConsecutiveJacks) {
              violations.push(`Consecutive jack streak ${jackStreak} > ${gen.maxConsecutiveJacks} on lane ${lane} at ${cur.timeMs}ms`);
            }
          } else {
            jackStreak = 1;
          }
        }
      }
    }
    let peakMergedNPS = 0;
    let peakMergedDifficulty = 0;
    for (let i = 0; i < sorted.length; i++) {
      const t2 = sorted[i].timeMs;
      let count1s = 0;
      let hasJunkIn1s = false;
      const buckets1s = /* @__PURE__ */ new Map();
      for (let j = i; j < sorted.length && sorted[j].timeMs < t2 + 1e3; j++) {
        count1s++;
        if (sorted[j].source === "junk") hasJunkIn1s = true;
        const b = Math.round(sorted[j].timeMs / config.timing.beatPointBucketMs) * config.timing.beatPointBucketMs;
        const entry = buckets1s.get(b) ?? {
          count: 0,
          hasJunk: false
        };
        entry.count++;
        if (sorted[j].source === "junk") entry.hasJunk = true;
        buckets1s.set(b, entry);
      }
      if (count1s > peakMergedNPS) peakMergedNPS = count1s;
      if (hasJunkIn1s && count1s > maxNPS) {
        violations.push(`Merged NPS ${count1s} > ${maxNPS} at ${t2}ms`);
      }
      let chords1s = 0;
      for (const entry of buckets1s.values()) {
        if (entry.count > 4) {
          violations.push(`Chord > 4 lanes at ${t2}ms`);
        }
        if (entry.hasJunk && entry.count > config.generator.maxSimultaneousOverdrive) {
          violations.push(`Junk chord size ${entry.count} > ${config.generator.maxSimultaneousOverdrive} at ${t2}ms`);
        }
        if (entry.count >= 2) chords1s++;
      }
      if (hasJunkIn1s && chords1s > maxChords) {
        violations.push(`Chords/sec ${chords1s} > ${maxChords} at ${t2}ms`);
      }
      let left600 = 0;
      let right600 = 0;
      let hasJunk600 = false;
      for (let j = i; j < sorted.length && sorted[j].timeMs < t2 + 600; j++) {
        if (sorted[j].source === "junk") hasJunk600 = true;
        if (sorted[j].lane <= 1) left600++;
        else right600++;
      }
      if (hasJunk600 && (left600 > maxHand600 || right600 > maxHand600)) {
        violations.push(`Hand load (${left600}/${right600}) > ${maxHand600} at ${t2}ms`);
      }
      const m = DifficultyAnalyzer.evaluateWindow(sorted, t2 + 250, config);
      if (m.mergedDifficulty > peakMergedDifficulty) peakMergedDifficulty = m.mergedDifficulty;
      if (hasJunkIn1s && m.mergedDifficulty > maxDiff) {
        violations.push(`Merged difficulty ${m.mergedDifficulty.toFixed(1)} > ${maxDiff} at ${t2}ms`);
      }
    }
    return {
      valid: violations.length === 0,
      violations,
      peakMergedNPS,
      peakMergedDifficulty,
      totalNotes: sorted.length,
      junkNotes
    };
  }
};

// src/core/junk_generator.ts
var ALL_LANES = [
  0,
  1,
  2,
  3
];
function getTierWindowDurationMs(tier, amount, grid) {
  const barMs = grid.barDurationMs;
  if (tier === "skirmish") {
    return Math.max(1800, Math.min(2600, barMs * 1.15 + amount * 130));
  }
  if (tier === "assault") {
    return Math.max(2500, Math.min(3800, barMs * 1.55 + amount * 120));
  }
  return Math.max(3e3, Math.min(4800, barMs * 1.9 + amount * 105));
}
function getPatternWeightsForTier(tier) {
  if (tier === "skirmish") {
    return [
      {
        item: "alternating_hand",
        weight: 38
      },
      {
        item: "accent_single",
        weight: 34
      },
      {
        item: "staircase",
        weight: 16
      },
      {
        item: "junk_hold",
        weight: 12
      }
    ];
  }
  if (tier === "assault") {
    return [
      {
        item: "staircase",
        weight: 28
      },
      {
        item: "alternating_hand",
        weight: 24
      },
      {
        item: "mini_stream",
        weight: 20
      },
      {
        item: "accent_chord",
        weight: 16
      },
      {
        item: "junk_hold",
        weight: 12
      }
    ];
  }
  return [
    {
      item: "mini_stream",
      weight: 30
    },
    {
      item: "staircase",
      weight: 25
    },
    {
      item: "accent_chord",
      weight: 22
    },
    {
      item: "controlled_minijack",
      weight: 11
    },
    {
      item: "junk_hold",
      weight: 12
    }
  ];
}
var JunkGenerator = class _JunkGenerator {
  static idCounter = 0;
  static computeEarliestAllowedMs(settleAtMs, config) {
    return settleAtMs + Math.max(config.scrollApproachMs + config.generator.scrollBufferMs, config.generator.minSightReadLeadMs);
  }
  static generateForPacket(packet, existingMergedNotes, grid, config) {
    const rng = new Mulberry32(packet.seed);
    const earliestAllowedMs = _JunkGenerator.computeEarliestAllowedMs(packet.settleAtMs, config);
    const maxSlotMs = grid.lastOriginalNoteMs - config.combat.songEndLastNoteMarginMs;
    const targetNoteCount = Math.max(1, Math.round(packet.remainingAmount * config.generator.junkNotesPerAP));
    if (earliestAllowedMs >= maxSlotMs) {
      return {
        notes: [],
        overflowAmount: packet.remainingAmount,
        burstWindowMs: [
          earliestAllowedMs,
          earliestAllowedMs
        ],
        averageAddedDifficulty: 0
      };
    }
    const baseWindowMs = getTierWindowDurationMs(packet.tier, packet.remainingAmount, grid);
    const initialWindowEnd = Math.min(maxSlotMs, earliestAllowedMs + baseWindowMs);
    const extendedWindowEnd = Math.min(maxSlotMs, initialWindowEnd + grid.barDurationMs * 4);
    const workingMerged = existingMergedNotes.slice();
    const generated = [];
    const ctx = {
      grid,
      config,
      earliestAllowedMs,
      tier: packet.tier
    };
    const pickSlots = (winStart, winEnd) => {
      return grid.slots.filter((s) => s.timeMs >= winStart && s.timeMs <= winEnd).sort((a, b) => b.musicalWeight - a.musicalWeight || a.timeMs - b.timeMs);
    };
    const primarySlots = pickSlots(earliestAllowedMs, initialWindowEnd);
    const extendedSlots = pickSlots(earliestAllowedMs, extendedWindowEnd);
    let remainingNotes = targetNoteCount;
    let lastPlacedLane = rng.pick(ALL_LANES);
    let lastPlacedHand = lastPlacedLane <= 1 ? "L" : "R";
    const patternWeights = getPatternWeightsForTier(packet.tier);
    const usedSlotIndices = /* @__PURE__ */ new Set();
    const tryCommit = (candidates) => {
      if (candidates.length === 0 || candidates.length > remainingNotes) return false;
      const check = GeneratorValidator.validateCandidates(workingMerged, candidates, ctx);
      if (!check.valid) return false;
      for (const c of candidates) {
        workingMerged.push(c);
        generated.push(c);
        lastPlacedLane = c.lane;
        lastPlacedHand = c.lane <= 1 ? "L" : "R";
      }
      remainingNotes -= candidates.length;
      return true;
    };
    const nextId = () => `junk_${packet.id}_${++_JunkGenerator.idCounter}`;
    const tryPatternAtAnchor = (anchor, pool, pattern) => {
      const idxInPool = pool.findIndex((s) => s.slotIndex === anchor.slotIndex);
      if (idxInPool < 0) return false;
      const chrono = pool.filter((s) => s.timeMs >= anchor.timeMs).sort((a, b) => a.timeMs - b.timeMs);
      if (chrono.length === 0) return false;
      const freeLanesAt = (s) => {
        const blocked = /* @__PURE__ */ new Set([
          ...s.occupiedLanes,
          ...s.activeHoldLanes
        ]);
        return ALL_LANES.filter((l) => !blocked.has(l));
      };
      if (pattern === "accent_single" || pattern === "alternating_hand") {
        const free = freeLanesAt(anchor);
        if (free.length === 0) return false;
        const targetHand = lastPlacedHand === "L" ? "R" : "L";
        const handPreferred = free.filter((l) => targetHand === "L" ? l <= 1 : l >= 2);
        const choices = handPreferred.length > 0 ? handPreferred : free;
        const lane = rng.pick(choices.filter((l) => l !== lastPlacedLane).length > 0 ? choices.filter((l) => l !== lastPlacedLane) : choices);
        const note = {
          id: nextId(),
          lane,
          timeMs: anchor.timeMs,
          endMs: null,
          kind: "tap",
          source: "junk",
          packetId: packet.id,
          patternType: pattern,
          musicalAccent: anchor.musicalWeight
        };
        if (tryCommit([
          note
        ])) {
          usedSlotIndices.add(anchor.slotIndex);
          return true;
        }
        return false;
      }
      if (pattern === "staircase" || pattern === "mini_stream") {
        const desiredLen = Math.min(remainingNotes, pattern === "mini_stream" ? rng.int(3, 5) : rng.int(3, 4));
        if (desiredLen < 2 || chrono.length < desiredLen) return false;
        const dir = rng.next() < 0.5 ? 1 : -1;
        const startLane = dir === 1 ? rng.next() < 0.6 ? 0 : 1 : rng.next() < 0.6 ? 3 : 2;
        const stepSlots = chrono.slice(0, desiredLen);
        const candidates = [];
        for (let k = 0; k < stepSlots.length; k++) {
          const slot = stepSlots[k];
          if (usedSlotIndices.has(slot.slotIndex)) break;
          const free = freeLanesAt(slot);
          if (free.length === 0) break;
          let desiredLane;
          if (pattern === "staircase") {
            desiredLane = ((startLane + dir * k) % 4 + 4) % 4;
          } else {
            const wantLeft = (k + (lastPlacedHand === "L" ? 1 : 0)) % 2 === 0;
            const handLanes = free.filter((l) => wantLeft ? l <= 1 : l >= 2);
            desiredLane = handLanes.length > 0 ? rng.pick(handLanes) : rng.pick(free);
          }
          const chosenLane = free.includes(desiredLane) ? desiredLane : rng.pick(free);
          candidates.push({
            id: nextId(),
            lane: chosenLane,
            timeMs: slot.timeMs,
            endMs: null,
            kind: "tap",
            source: "junk",
            packetId: packet.id,
            patternType: pattern,
            musicalAccent: slot.musicalWeight
          });
        }
        if (candidates.length >= 2 && tryCommit(candidates)) {
          for (let k = 0; k < candidates.length; k++) {
            usedSlotIndices.add(stepSlots[k].slotIndex);
          }
          return true;
        }
        return false;
      }
      if (pattern === "accent_chord") {
        if (remainingNotes < 2 || anchor.subdivision === 16) return false;
        const free = freeLanesAt(anchor);
        if (free.length < 2) return false;
        const leftFree = free.filter((l) => l <= 1);
        const rightFree = free.filter((l) => l >= 2);
        let lanes;
        if (leftFree.length > 0 && rightFree.length > 0) {
          lanes = [
            rng.pick(leftFree),
            rng.pick(rightFree)
          ];
        } else {
          const shuf = rng.shuffle(free);
          lanes = [
            shuf[0],
            shuf[1]
          ];
        }
        const cands = lanes.map((lane) => ({
          id: nextId(),
          lane,
          timeMs: anchor.timeMs,
          endMs: null,
          kind: "tap",
          source: "junk",
          packetId: packet.id,
          patternType: "accent_chord",
          musicalAccent: anchor.musicalWeight
        }));
        if (tryCommit(cands)) {
          usedSlotIndices.add(anchor.slotIndex);
          return true;
        }
        return false;
      }
      if (pattern === "controlled_minijack") {
        if (remainingNotes < 2) return false;
        const secondSlot = chrono.find((s) => !usedSlotIndices.has(s.slotIndex) && s.timeMs - anchor.timeMs >= config.generator.minSameLaneGapMs && s.timeMs - anchor.timeMs <= config.generator.jackThresholdMs - 15);
        if (!secondSlot) return false;
        const free1 = new Set(freeLanesAt(anchor));
        const commonFree = freeLanesAt(secondSlot).filter((l) => free1.has(l));
        if (commonFree.length === 0) return false;
        const lane = rng.pick(commonFree);
        const cands = [
          anchor,
          secondSlot
        ].map((s) => ({
          id: nextId(),
          lane,
          timeMs: s.timeMs,
          endMs: null,
          kind: "tap",
          source: "junk",
          packetId: packet.id,
          patternType: "controlled_minijack",
          musicalAccent: s.musicalWeight
        }));
        if (tryCommit(cands)) {
          usedSlotIndices.add(anchor.slotIndex);
          usedSlotIndices.add(secondSlot.slotIndex);
          return true;
        }
        return false;
      }
      if (pattern === "junk_hold") {
        if (anchor.subdivision === 16) return false;
        const free = freeLanesAt(anchor);
        if (free.length === 0) return false;
        const holdDurMs = Math.round(grid.beatDurationMs * (rng.next() < 0.6 ? 0.5 : 1));
        const endMs = Math.min(maxSlotMs, anchor.timeMs + holdDurMs);
        if (endMs - anchor.timeMs < 140) return false;
        const shuffled = rng.shuffle(free);
        for (const lane of shuffled) {
          const cand = {
            id: nextId(),
            lane,
            timeMs: anchor.timeMs,
            endMs,
            kind: "hold",
            source: "junk",
            packetId: packet.id,
            patternType: "junk_hold",
            musicalAccent: anchor.musicalWeight
          };
          if (tryCommit([
            cand
          ])) {
            usedSlotIndices.add(anchor.slotIndex);
            return true;
          }
        }
        return false;
      }
      return false;
    };
    const runPass = (slotsPool, maxAttempts) => {
      if (slotsPool.length === 0 || remainingNotes <= 0) return;
      const orderedAnchors = slotsPool.slice();
      let attempts = 0;
      while (remainingNotes > 0 && attempts < maxAttempts) {
        attempts++;
        const available = orderedAnchors.filter((s) => !usedSlotIndices.has(s.slotIndex));
        if (available.length === 0) break;
        const topSlice = available.slice(0, Math.min(available.length, 10));
        const anchor = rng.pick(topSlice);
        const pattern = rng.weightedPick(patternWeights);
        const ok = tryPatternAtAnchor(anchor, slotsPool, pattern);
        if (!ok) {
          const okSingle = tryPatternAtAnchor(anchor, slotsPool, "alternating_hand");
          if (!okSingle) {
            usedSlotIndices.add(anchor.slotIndex);
          }
        }
      }
    };
    runPass(primarySlots, targetNoteCount * 4 + 12);
    if (remainingNotes > 0 && extendedSlots.length > primarySlots.length) {
      runPass(extendedSlots, remainingNotes * 4 + 10);
    }
    if (remainingNotes > 0) {
      const sweep = extendedSlots.filter((s) => !usedSlotIndices.has(s.slotIndex)).sort((a, b) => a.timeMs - b.timeMs);
      for (const s of sweep) {
        if (remainingNotes <= 0) break;
        const ok = tryPatternAtAnchor(s, extendedSlots, "alternating_hand");
        if (!ok) {
          for (const lane of rng.shuffle(ALL_LANES)) {
            const tap = {
              id: nextId(),
              lane,
              timeMs: s.timeMs,
              endMs: null,
              kind: "tap",
              source: "junk",
              packetId: packet.id,
              patternType: "accent_single",
              musicalAccent: s.musicalWeight
            };
            if (tryCommit([
              tap
            ])) break;
          }
        }
      }
    }
    const placedRatio = generated.length / Math.max(1, targetNoteCount);
    const overflowAmount = Math.max(0, Math.round((1 - placedRatio) * packet.remainingAmount * 100) / 100);
    const avgDiff = generated.length === 0 ? 0 : generated.reduce((sum, n) => sum + DifficultyAnalyzer.evaluateWindow(workingMerged, n.timeMs, config).mergedDifficulty, 0) / generated.length;
    const minGen = generated.length > 0 ? Math.min(...generated.map((n) => n.timeMs)) : earliestAllowedMs;
    const maxGen = generated.length > 0 ? Math.max(...generated.map((n) => n.endMs ?? n.timeMs)) : initialWindowEnd;
    return {
      notes: generated.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane),
      overflowAmount,
      burstWindowMs: [
        minGen,
        maxGen
      ],
      averageAddedDifficulty: avgDiff
    };
  }
};

// src/core/combat_engine.ts
function clamp3(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
var CombatEngine = class {
  playerIndex;
  grid;
  config;
  matchSeed;
  combatStreak;
  maxCombatStreak;
  attackCharge;
  attackBank;
  lastFireTimeMs;
  incomingQueue;
  densityNorm;
  // Telemetry counters
  totalChargeEarned;
  chargeFromOriginal;
  chargeFromJunk;
  chargeFromMerged;
  chargeFromHold;
  totalAPGenerated;
  totalAPSent;
  totalAPCanceled;
  totalAPReceived;
  fireCount;
  burstTierCounts;
  packetSeq;
  lastAutoPhraseIdx;
  constructor(playerIndex, grid, config, matchSeed) {
    this.playerIndex = playerIndex;
    this.grid = grid;
    this.config = config;
    this.matchSeed = matchSeed;
    this.combatStreak = 0;
    this.maxCombatStreak = 0;
    this.attackCharge = 0;
    this.attackBank = 0;
    this.lastFireTimeMs = -99999;
    this.incomingQueue = [];
    this.totalChargeEarned = 0;
    this.chargeFromOriginal = 0;
    this.chargeFromJunk = 0;
    this.chargeFromMerged = 0;
    this.chargeFromHold = 0;
    this.totalAPGenerated = 0;
    this.totalAPSent = 0;
    this.totalAPCanceled = 0;
    this.totalAPReceived = 0;
    this.fireCount = 0;
    this.burstTierCounts = {
      skirmish: 0,
      assault: 0,
      overdrive: 0
    };
    this.packetSeq = 0;
    this.lastAutoPhraseIdx = -1;
    const c = config.combat;
    const rawNorm = Math.pow(c.densityRefBPS / Math.max(1, grid.chartBPS), c.densityExponent);
    this.densityNorm = clamp3(rawNorm, c.densityMinMult, c.densityMaxMult);
  }
  getStreakMultiplier(streak) {
    for (const tier of this.config.combat.streakTiers) {
      if (streak >= tier.minStreak) return tier.multiplier;
    }
    return 1;
  }
  /**
   * Computes theoretical loop rebound factor per AP at given streak for balance auditing.
   */
  computeMaxLoopReboundPerAP() {
    const c = this.config.combat;
    const maxMult = this.config.combat.streakTiers[0]?.multiplier ?? 1.75;
    const notesPerAP = this.config.generator.junkNotesPerAP;
    return 0.85 * notesPerAP * c.baseAPPerBeat * this.densityNorm * maxMult * c.junkChargeFactor;
  }
  onBeatPointResolved(combatJudgement, composition) {
    const c = this.config.combat;
    if (combatJudgement === "perfect") {
      this.combatStreak++;
      if (this.combatStreak > this.maxCombatStreak) {
        this.maxCombatStreak = this.combatStreak;
      }
      const streakMult = this.getStreakMultiplier(this.combatStreak);
      const sourceFactor = composition === "junk" ? c.junkChargeFactor : composition === "merged" ? c.mergedChordChargeFactor : 1;
      const delta = c.baseAPPerBeat * this.densityNorm * streakMult * sourceFactor;
      this.addCharge(delta, composition);
    } else if (combatJudgement === "great" || combatJudgement === "good") {
      this.combatStreak = 0;
    } else {
      this.combatStreak = 0;
      this.attackCharge = 0;
    }
  }
  onHoldComplete(note, tailTier = "perfect") {
    if (tailTier === "miss") {
      this.onHoldBreak();
      return;
    }
    if (tailTier === "good" || tailTier === "meh") {
      this.combatStreak = 0;
      return;
    }
    const c = this.config.combat;
    const durMs = Math.max(100, (note.endMs ?? note.timeMs + 250) - note.timeMs);
    const rawBonus = clamp3(c.holdBonusMin + durMs / 1e3 * 0.25, c.holdBonusMin, c.holdBonusMax);
    const tierMult = tailTier === "great" ? 0.5 : 1;
    const delta = rawBonus * this.densityNorm * 0.45 * tierMult * (note.source === "junk" ? c.junkChargeFactor : 1);
    this.addCharge(delta, "hold");
  }
  onHoldBreak() {
    this.combatStreak = 0;
    this.attackCharge = 0;
  }
  addCharge(amount, bucket) {
    const maxBank = this.config.combat.maxBank;
    if (this.attackBank >= maxBank) {
      this.attackCharge = 0;
      return;
    }
    this.totalChargeEarned += amount;
    if (bucket === "original") this.chargeFromOriginal += amount;
    else if (bucket === "junk") this.chargeFromJunk += amount;
    else if (bucket === "merged") this.chargeFromMerged += amount;
    else this.chargeFromHold += amount;
    this.attackCharge += amount;
    while (this.attackCharge >= 1 && this.attackBank < maxBank) {
      this.attackCharge -= 1;
      this.attackBank++;
      this.totalAPGenerated++;
    }
    if (this.attackBank >= maxBank) {
      this.attackCharge = 0;
    }
  }
  getPendingIncomingTotal() {
    let sum = 0;
    for (const p of this.incomingQueue) {
      if (p.status === "pending") sum += p.remainingAmount;
    }
    return sum;
  }
  getPendingPackets() {
    return this.incomingQueue.filter((p) => p.status === "pending" && p.remainingAmount > 0).sort((a, b) => a.settleAtMs - b.settleAtMs);
  }
  getFireCooldownRemainingMs(timeMs) {
    return Math.max(0, this.lastFireTimeMs + this.config.combat.fireCooldownMs - timeMs);
  }
  canFireOffensive(timeMs) {
    return timeMs <= this.grid.attackCutoffMs && this.getFireCooldownRemainingMs(timeMs) <= 0 && this.attackBank >= this.config.combat.minFireAP;
  }
  canFireDefensive(timeMs) {
    return timeMs <= this.grid.attackCutoffMs && this.getFireCooldownRemainingMs(timeMs) <= 0 && this.getPendingIncomingTotal() > 0 && this.attackBank >= 1;
  }
  classifyTier(amount) {
    if (amount <= this.config.combat.skirmishMaxAP) return "skirmish";
    if (amount <= this.config.combat.assaultMaxAP) return "assault";
    return "overdrive";
  }
  /**
   * Computes beat-quantized settlement delay snapped to next 2-beat boundary,
   * clamped within [minDelayMs, maxDelayMs].
   */
  computeSettleAtMs(nowMs) {
    const c = this.config.combat;
    const rawTarget = nowMs + c.targetDelayMs;
    const twoBeatMs = this.grid.beatDurationMs * 2;
    const anchor = this.grid.firstNoteMs;
    const steps = Math.ceil((rawTarget - anchor) / twoBeatMs);
    const snapped = Math.round(anchor + steps * twoBeatMs);
    return clamp3(snapped, nowMs + c.minDelayMs, nowMs + c.maxDelayMs);
  }
  /**
   * Executes an attack / defense dispatch from this player's Attack Bank.
   * Priority 1: Cancel own pending incoming packets FIFO.
   * Priority 2: Send remaining AP (up to maxSingleBurstAP) to opponent.
   */
  fire(timeMs, forceBypassMin = false) {
    const c = this.config.combat;
    if (timeMs > this.grid.attackCutoffMs) {
      return {
        fired: false,
        reason: "past_cutoff",
        canceledAmount: 0,
        sentPacket: null
      };
    }
    if (this.getFireCooldownRemainingMs(timeMs) > 0) {
      return {
        fired: false,
        reason: "cooldown",
        canceledAmount: 0,
        sentPacket: null
      };
    }
    const pendingTotal = this.getPendingIncomingTotal();
    const minNeeded = pendingTotal > 0 ? 1 : c.minFireAP;
    if (!forceBypassMin && this.attackBank < minNeeded) {
      return {
        fired: false,
        reason: "insufficient_ap",
        canceledAmount: 0,
        sentPacket: null
      };
    }
    if (this.attackBank <= 0) {
      return {
        fired: false,
        reason: "empty_bank",
        canceledAmount: 0,
        sentPacket: null
      };
    }
    let availableToSpend = Math.min(this.attackBank, c.maxSingleBurstAP);
    this.attackBank -= availableToSpend;
    this.lastFireTimeMs = timeMs;
    this.fireCount++;
    let canceledAmount = 0;
    for (const pkt of this.getPendingPackets()) {
      if (availableToSpend <= 0) break;
      const cancel = Math.min(availableToSpend, pkt.remainingAmount);
      pkt.remainingAmount -= cancel;
      pkt.canceledAmount += cancel;
      availableToSpend -= cancel;
      canceledAmount += cancel;
      if (pkt.remainingAmount <= 0) {
        pkt.status = "canceled";
      }
    }
    this.totalAPCanceled += canceledAmount;
    let sentPacket = null;
    if (availableToSpend > 0) {
      const targetPlayer = this.playerIndex === 0 ? 1 : 0;
      const settleAtMs = this.computeSettleAtMs(timeMs);
      const earliestNoteMs = JunkGenerator.computeEarliestAllowedMs(settleAtMs, this.config);
      const tier = this.classifyTier(availableToSpend);
      const launchBonus = tier === "overdrive" ? c.overdriveLaunchBonusAP : tier === "assault" ? c.assaultLaunchBonusAP : 0;
      const launchedAmount = availableToSpend + launchBonus;
      const seq = ++this.packetSeq;
      const id = `pkt_p${this.playerIndex}_${seq}`;
      sentPacket = {
        id,
        sourcePlayer: this.playerIndex,
        targetPlayer,
        initialAmount: launchedAmount,
        remainingAmount: launchedAmount,
        tier,
        createdAtMs: timeMs,
        settleAtMs,
        earliestNoteMs,
        seed: hashSeed(this.matchSeed, this.playerIndex, seq, Math.round(timeMs)),
        status: "pending",
        canceledAmount: 0,
        generatedJunkCount: 0,
        overflowAmount: 0
      };
      this.totalAPSent += launchedAmount;
      this.burstTierCounts[tier]++;
    }
    return {
      fired: true,
      canceledAmount,
      sentPacket
    };
  }
  enqueueIncoming(packet) {
    this.incomingQueue.push(packet);
    this.totalAPReceived += packet.initialAmount;
  }
  /**
   * Pops all incoming packets whose settleAtMs <= timeMs.
   */
  popReadyPackets(timeMs) {
    const ready = [];
    for (const pkt of this.incomingQueue) {
      if (pkt.status === "pending" && timeMs >= pkt.settleAtMs) {
        pkt.status = "settled";
        if (pkt.remainingAmount > 0) {
          ready.push(pkt);
        } else {
          pkt.status = "canceled";
        }
      }
    }
    return ready;
  }
  /**
   * Handles automatic fire modes ('auto_phrase' and 'hybrid') during match ticks.
   */
  evaluateAutoFire(timeMs) {
    if (timeMs > this.grid.attackCutoffMs) return null;
    if (this.getFireCooldownRemainingMs(timeMs) > 0) return null;
    if (this.attackBank <= 0) return null;
    const mode = this.config.fireMode;
    if (mode === "manual") return null;
    const pending = this.getPendingPackets();
    if (pending.length > 0) {
      const soonest = pending[0];
      if (soonest.settleAtMs - timeMs <= this.config.combat.autoCancelImminentMs) {
        return this.fire(timeMs);
      }
    }
    if (mode === "auto_phrase") {
      const phrases = this.grid.phraseTimesMs;
      for (let i = 0; i < phrases.length; i++) {
        if (i > this.lastAutoPhraseIdx && timeMs >= phrases[i] && timeMs <= phrases[i] + 120) {
          this.lastAutoPhraseIdx = i;
          if (this.attackBank >= this.config.combat.autoPhraseMinAP) {
            return this.fire(timeMs);
          }
        }
      }
    }
    return null;
  }
};

// src/core/judgement_engine.ts
var TIER_RANK = {
  purePerfect: 5,
  perfect: 5,
  great: 4,
  good: 3,
  meh: 2,
  miss: 1
};
function toCombatJudgement(tier) {
  if (tier === "purePerfect" || tier === "perfect") return "perfect";
  if (tier === "great") return "great";
  if (tier === "good" || tier === "meh") return "good";
  return "miss";
}
var JudgementEngine = class {
  config;
  callbacks;
  statesById;
  laneQueues;
  beatBuckets;
  resolvedBuckets;
  heldLanes;
  activeHoldsByLane;
  chartCombo;
  maxChartCombo;
  lastPopup;
  recentPopups;
  popupSeq;
  playbackRate;
  constructor(initialNotes, config, callbacks = {}, playbackRate = 1) {
    this.config = config;
    this.callbacks = callbacks;
    this.statesById = /* @__PURE__ */ new Map();
    this.laneQueues = [
      [],
      [],
      [],
      []
    ];
    this.beatBuckets = /* @__PURE__ */ new Map();
    this.resolvedBuckets = /* @__PURE__ */ new Set();
    this.heldLanes = [
      false,
      false,
      false,
      false
    ];
    this.activeHoldsByLane = [
      null,
      null,
      null,
      null
    ];
    this.chartCombo = 0;
    this.maxChartCombo = 0;
    this.lastPopup = null;
    this.recentPopups = [];
    this.popupSeq = 0;
    this.playbackRate = Math.max(0.5, Math.min(2, Number.isFinite(playbackRate) ? playbackRate : 1));
    this.addNotes(initialNotes);
  }
  addNotes(notes) {
    const touchedLanes = /* @__PURE__ */ new Set();
    const bucketMs = this.config.timing.beatPointBucketMs;
    for (const note of notes) {
      if (this.statesById.has(note.id)) continue;
      const state = {
        note,
        judged: false,
        judgement: null,
        hitErrorMs: null,
        isHolding: false,
        holdCompleted: false,
        holdBroken: false,
        lastHoldTickMs: note.timeMs,
        tailJudged: false,
        tailJudgement: null,
        tailErrorMs: null
      };
      this.statesById.set(note.id, state);
      this.laneQueues[note.lane].push(state);
      touchedLanes.add(note.lane);
      const bucket = Math.round(note.timeMs / bucketMs) * bucketMs;
      const list = this.beatBuckets.get(bucket) ?? [];
      list.push(state);
      this.beatBuckets.set(bucket, list);
    }
    for (const lane of touchedLanes) {
      this.laneQueues[lane].sort((a, b) => a.note.timeMs - b.note.timeMs);
    }
  }
  getHeldLanes() {
    return [
      ...this.heldLanes
    ];
  }
  getAllStates() {
    return Array.from(this.statesById.values());
  }
  getRecentPopups(timeMs, maxAgeMs = 700) {
    return this.recentPopups.filter((p) => {
      const age = timeMs - p.timeMs;
      return age >= -40 && age <= maxAgeMs;
    });
  }
  pushPopup(popup) {
    this.lastPopup = popup;
    this.recentPopups.push(popup);
    if (this.recentPopups.length > 32) {
      this.recentPopups.splice(0, this.recentPopups.length - 32);
    }
  }
  getUpcomingStates(timeMs, lookbehindMs = 260, lookaheadMs = 1800) {
    const out = [];
    for (const state of this.statesById.values()) {
      const end = state.note.endMs ?? state.note.timeMs;
      if (end < timeMs - lookbehindMs) continue;
      if (state.note.timeMs > timeMs + lookaheadMs) continue;
      if (!state.judged || state.isHolding) {
        out.push(state);
      }
    }
    return out.sort((a, b) => a.note.timeMs - b.note.timeMs || a.note.lane - b.note.lane);
  }
  handleKeyDown(lane, timeMs) {
    this.heldLanes[lane] = true;
    const queue = this.laneQueues[lane];
    const w = this.config.timing;
    let candidate = null;
    for (const st of queue) {
      if (!st.judged) {
        candidate = st;
        break;
      }
    }
    if (!candidate) return null;
    const delta = (timeMs - candidate.note.timeMs) / this.playbackRate;
    const tier = classifyOsuTapHit(delta, w);
    if (tier === "ignore") {
      return null;
    }
    this.applyNoteJudgement(candidate, tier, delta, timeMs);
    if (candidate.note.kind === "hold") {
      if (tier !== "miss") {
        candidate.isHolding = true;
        candidate.lastHoldTickMs = timeMs;
        this.activeHoldsByLane[lane] = candidate;
      } else {
        this.resolveMissedHoldTail(candidate);
      }
    }
    return candidate;
  }
  handleKeyUp(lane, timeMs) {
    this.heldLanes[lane] = false;
    const activeHold = this.activeHoldsByLane[lane];
    if (!activeHold || !activeHold.isHolding) return;
    const endMs = activeHold.note.endMs ?? activeHold.note.timeMs;
    const tailDelta = (timeMs - endMs) / this.playbackRate;
    const tailTier = classifyOsuHoldTail(tailDelta, this.config.timing);
    if (tailTier !== "miss") {
      this.completeHold(activeHold, timeMs, tailTier, tailDelta);
    } else {
      this.breakHold(activeHold, timeMs, tailDelta);
    }
  }
  /**
   * Advances hold note overhold expirations and auto-misses expired notes.
   */
  update(timeMs) {
    const w = this.config.timing;
    const tw = computeOsuManiaTailWindows(w);
    for (let lane = 0; lane < 4; lane++) {
      const hold = this.activeHoldsByLane[lane];
      if (hold && hold.isHolding && hold.note.endMs !== null && (timeMs - hold.note.endMs) / this.playbackRate > tw.mehMs) {
        this.breakHold(hold, timeMs, (timeMs - hold.note.endMs) / this.playbackRate);
      }
    }
    for (let lane = 0; lane < 4; lane++) {
      const queue = this.laneQueues[lane];
      for (const st of queue) {
        if (st.judged) continue;
        if ((timeMs - st.note.timeMs) / this.playbackRate > w.mehMs) {
          this.applyNoteJudgement(st, "miss", null, timeMs);
          if (st.note.kind === "hold") {
            this.resolveMissedHoldTail(st);
          }
        } else {
          break;
        }
      }
    }
  }
  applyNoteJudgement(state, tier, hitErrorMs, eventTimeMs) {
    state.judged = true;
    state.judgement = tier;
    state.hitErrorMs = hitErrorMs;
    if (state.note.source === "original") {
      if (tier !== "miss") {
        this.chartCombo++;
        if (this.chartCombo > this.maxChartCombo) this.maxChartCombo = this.chartCombo;
      } else {
        this.chartCombo = 0;
      }
    }
    this.pushPopup({
      id: ++this.popupSeq,
      lane: state.note.lane,
      noteKind: state.note.kind,
      judgement: tier,
      source: state.note.source,
      hitErrorMs,
      timeMs: eventTimeMs
    });
    this.callbacks.onNoteJudged?.(state);
    this.tryResolveBeatBucket(state.note.timeMs);
  }
  resolveMissedHoldTail(state) {
    if (state.tailJudged) return;
    state.isHolding = false;
    state.holdBroken = true;
    state.tailJudged = true;
    state.tailJudgement = "miss";
    state.tailErrorMs = null;
    this.callbacks.onHoldTailJudged?.(state, "miss", null);
    this.callbacks.onHoldBroken?.(state);
  }
  completeHold(state, timeMs, tailTier, tailErrorMs) {
    state.isHolding = false;
    state.holdCompleted = true;
    state.tailJudged = true;
    state.tailJudgement = tailTier;
    state.tailErrorMs = tailErrorMs;
    this.activeHoldsByLane[state.note.lane] = null;
    if (state.note.source === "original") {
      this.chartCombo++;
      if (this.chartCombo > this.maxChartCombo) this.maxChartCombo = this.chartCombo;
    }
    this.pushPopup({
      id: ++this.popupSeq,
      lane: state.note.lane,
      noteKind: state.note.kind,
      judgement: tailTier,
      source: state.note.source,
      hitErrorMs: tailErrorMs,
      timeMs,
      holdEvent: "hold_complete"
    });
    this.callbacks.onHoldTailJudged?.(state, tailTier, tailErrorMs);
    this.callbacks.onHoldCompleted?.(state);
  }
  breakHold(state, timeMs, tailErrorMs) {
    state.isHolding = false;
    state.holdBroken = true;
    state.tailJudged = true;
    state.tailJudgement = "miss";
    state.tailErrorMs = tailErrorMs;
    this.activeHoldsByLane[state.note.lane] = null;
    if (state.note.source === "original") {
      this.chartCombo = 0;
    }
    this.pushPopup({
      id: ++this.popupSeq,
      lane: state.note.lane,
      noteKind: state.note.kind,
      judgement: "miss",
      source: state.note.source,
      hitErrorMs: tailErrorMs,
      timeMs,
      holdEvent: "hold_break"
    });
    this.callbacks.onHoldTailJudged?.(state, "miss", tailErrorMs);
    this.callbacks.onHoldBroken?.(state);
  }
  tryResolveBeatBucket(noteTimeMs) {
    const bucketMs = this.config.timing.beatPointBucketMs;
    const bucket = Math.round(noteTimeMs / bucketMs) * bucketMs;
    if (this.resolvedBuckets.has(bucket)) return;
    const group = this.beatBuckets.get(bucket);
    if (!group || group.length === 0) return;
    for (const st of group) {
      if (!st.judged) return;
    }
    this.resolvedBuckets.add(bucket);
    let worstRank = 99;
    let worstTier = "purePerfect";
    let hasOriginal = false;
    let hasJunk = false;
    for (const st of group) {
      const t2 = st.judgement ?? "miss";
      const rank = TIER_RANK[t2];
      if (rank < worstRank) {
        worstRank = rank;
        worstTier = t2;
      }
      if (st.note.source === "original") hasOriginal = true;
      else hasJunk = true;
    }
    const composition = hasOriginal && hasJunk ? "merged" : hasJunk ? "junk" : "original";
    this.callbacks.onBeatPointResolved?.({
      bucketMs: bucket,
      combatJudgement: toCombatJudgement(worstTier),
      composition,
      notes: group
    });
  }
};

// src/core/score_engine.ts
function clamp4(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
var ScoreEngine = class {
  config;
  originalTotal;
  originalJudged;
  originalPurePerfect;
  originalPerfect;
  originalGreat;
  originalGood;
  originalMeh;
  originalMiss;
  junkReceived;
  junkJudged;
  junkPurePerfect;
  junkPerfect;
  junkGreat;
  junkGood;
  junkMeh;
  junkMiss;
  absErrorSum;
  absErrorCount;
  signedErrorCount;
  signedErrorMean;
  signedErrorM2;
  hitErrorsMs;
  constructor(originalNoteCount, config) {
    this.config = config;
    this.originalJudged = 0;
    this.originalPurePerfect = 0;
    this.originalPerfect = 0;
    this.originalGreat = 0;
    this.originalGood = 0;
    this.originalMeh = 0;
    this.originalMiss = 0;
    this.junkReceived = 0;
    this.junkJudged = 0;
    this.junkPurePerfect = 0;
    this.junkPerfect = 0;
    this.junkGreat = 0;
    this.junkGood = 0;
    this.junkMeh = 0;
    this.junkMiss = 0;
    this.absErrorSum = 0;
    this.absErrorCount = 0;
    this.signedErrorCount = 0;
    this.signedErrorMean = 0;
    this.signedErrorM2 = 0;
    this.hitErrorsMs = [];
    this.originalTotal = Math.max(1, originalNoteCount);
  }
  registerIncomingJunk(count) {
    this.junkReceived += count;
  }
  recordTier(source, tier, hitErrorMs) {
    if (hitErrorMs !== null && tier !== "miss") {
      this.absErrorSum += Math.abs(hitErrorMs);
      this.absErrorCount++;
      if (source === "original") {
        this.hitErrorsMs.push(hitErrorMs);
        this.signedErrorCount++;
        const delta = hitErrorMs - this.signedErrorMean;
        this.signedErrorMean += delta / this.signedErrorCount;
        const delta2 = hitErrorMs - this.signedErrorMean;
        this.signedErrorM2 += delta * delta2;
      }
    }
    if (source === "original") {
      this.originalJudged++;
      if (tier === "purePerfect") {
        this.originalPurePerfect++;
        this.originalPerfect++;
      } else if (tier === "perfect") {
        this.originalPerfect++;
      } else if (tier === "great") {
        this.originalGreat++;
      } else if (tier === "good") {
        this.originalGood++;
      } else if (tier === "meh") {
        this.originalMeh++;
      } else {
        this.originalMiss++;
      }
    } else {
      this.junkJudged++;
      if (tier === "purePerfect") {
        this.junkPurePerfect++;
        this.junkPerfect++;
      } else if (tier === "perfect") {
        this.junkPerfect++;
      } else if (tier === "great") {
        this.junkGreat++;
      } else if (tier === "good") {
        this.junkGood++;
      } else if (tier === "meh") {
        this.junkMeh++;
      } else {
        this.junkMiss++;
      }
    }
  }
  recordJudgement(state) {
    const tier = state.judgement ?? "miss";
    this.recordTier(state.note.source, tier, state.hitErrorMs);
  }
  recordTailJudgement(state, tailTier, tailErrorMs) {
    this.recordTier(state.note.source, tailTier, tailErrorMs);
  }
  recordHoldBreak(_source) {
  }
  getHitErrorsMs() {
    return this.hitErrorsMs.slice();
  }
  getBreakdown() {
    const sc = this.config.scoring;
    const denom = Math.max(1, this.originalJudged > 0 ? this.originalJudged : 1);
    const earned = Math.max(0, this.originalPerfect * sc.perfectWeight + this.originalGreat * sc.greatWeight + this.originalGood * sc.goodWeight + this.originalMeh * sc.mehWeight + this.originalMiss * sc.missWeight);
    const chartScore = this.originalJudged === 0 ? 100 : clamp4(earned / denom * 100, 0, 100);
    const totalJudgedAll = this.originalJudged + this.junkJudged;
    const totalPure = this.originalPurePerfect + this.junkPurePerfect;
    const exPrecision = totalJudgedAll === 0 ? 100 : totalPure / totalJudgedAll * 100;
    const junkLeakagePct = this.junkGreat * sc.leakPenaltyGreatPct + this.junkGood * sc.leakPenaltyGoodPct + this.junkMeh * sc.leakPenaltyMehPct + this.junkMiss * sc.leakPenaltyMissPct;
    const junkBonusPct = this.junkPerfect * sc.junkBonusPerfectPct - this.junkMiss * sc.junkBonusMissPct;
    let matchScore = chartScore;
    if (this.config.scoringMode === "leak_penalty") {
      matchScore = clamp4(chartScore - junkLeakagePct, 0, 100);
    } else if (this.config.scoringMode === "junk_bonus") {
      matchScore = clamp4(chartScore + junkBonusPct, 0, 125);
    }
    const meanAbsErrorMs = this.absErrorCount === 0 ? 0 : this.absErrorSum / this.absErrorCount;
    const meanSignedErrorMs = this.signedErrorCount === 0 ? 0 : this.signedErrorMean;
    const stdDevErrorMs = this.signedErrorCount === 0 ? 0 : Math.sqrt(this.signedErrorM2 / this.signedErrorCount);
    const unstableRate = stdDevErrorMs * 10;
    return {
      originalTotal: this.originalTotal,
      originalJudged: this.originalJudged,
      originalPurePerfect: this.originalPurePerfect,
      originalPerfect: this.originalPerfect,
      originalGreat: this.originalGreat,
      originalGood: this.originalGood,
      originalMeh: this.originalMeh,
      originalMiss: this.originalMiss,
      junkReceived: this.junkReceived,
      junkJudged: this.junkJudged,
      junkPurePerfect: this.junkPurePerfect,
      junkPerfect: this.junkPerfect,
      junkGreat: this.junkGreat,
      junkGood: this.junkGood,
      junkMeh: this.junkMeh,
      junkMiss: this.junkMiss,
      chartScore,
      exPrecision,
      junkLeakagePct,
      junkBonusPct,
      matchScore,
      meanAbsErrorMs,
      meanSignedErrorMs,
      stdDevErrorMs,
      unstableRate
    };
  }
  static resolveMatchWinner(scores, telemetry) {
    const [s0, s1] = scores;
    const eps = 1e-4;
    let winner = "draw";
    let winReason = "draw";
    if (Math.abs(s0.matchScore - s1.matchScore) > eps) {
      winner = s0.matchScore > s1.matchScore ? 0 : 1;
      winReason = "match_score";
    } else if (Math.abs(s0.exPrecision - s1.exPrecision) > eps) {
      winner = s0.exPrecision > s1.exPrecision ? 0 : 1;
      winReason = "ex_precision";
    } else if (telemetry.players[0].totalAPSent !== telemetry.players[1].totalAPSent) {
      winner = telemetry.players[0].totalAPSent > telemetry.players[1].totalAPSent ? 0 : 1;
      winReason = "attack_sent";
    } else if (Math.abs(s0.meanAbsErrorMs - s1.meanAbsErrorMs) > 0.01) {
      winner = s0.meanAbsErrorMs < s1.meanAbsErrorMs ? 0 : 1;
      winReason = "timing_error";
    }
    return {
      winner,
      winReason,
      scores,
      telemetry
    };
  }
};

// src/core/solo_grade.ts
var SOLO_RATE_MIN = 0.75;
var SOLO_RATE_MAX = 1.25;
var SOLO_RATE_STEP = 0.05;
function clampPlaybackRate(rate) {
  if (!Number.isFinite(rate)) return 1;
  const clamped = Math.max(SOLO_RATE_MIN, Math.min(SOLO_RATE_MAX, rate));
  return Math.round(clamped * 100) / 100;
}
function computeSoloGrade(score) {
  const acc = score.chartScore;
  if (score.originalJudged > 0 && score.originalMiss === 0 && acc >= 99.995) {
    return "SS";
  }
  if (acc >= 95) return "S";
  if (acc >= 90) return "A";
  if (acc >= 80) return "B";
  if (acc >= 70) return "C";
  return "D";
}
function computeSoloClearLamp(score) {
  if (score.originalJudged === 0) return "CLEAR";
  if (score.originalMiss === 0 && score.originalMeh === 0 && score.originalGood === 0 && score.originalGreat === 0) {
    return "AP";
  }
  if (score.originalMiss === 0) return "FC";
  return "CLEAR";
}
function getSoloGradeColor(grade) {
  switch (grade) {
    case "SS":
      return "#D4FF33";
    case "S":
      return "#38BDF8";
    case "A":
      return "#4ADE80";
    case "B":
      return "#FBBF24";
    case "C":
      return "#FB923C";
    case "D":
      return "#FF3355";
  }
}
function computeErrorHistogram(hitErrorsMs, timing, binSizeMs = 5) {
  const safeBin = Math.max(1, Math.round(binSizeMs));
  const rawRange = Math.max(timing.mehMs, 100);
  const halfSteps = Math.ceil(rawRange / safeBin);
  const rangeMs = halfSteps * safeBin;
  const binCount = halfSteps * 2 + 1;
  const bins = [];
  for (let i = 0; i < binCount; i++) {
    const centerMs = (i - halfSteps) * safeBin;
    const rawTier = classifyOsuTapHit(centerMs, timing);
    const tier = rawTier === "ignore" ? "miss" : rawTier;
    bins.push({
      centerMs,
      count: 0,
      tier
    });
  }
  let sampleCount = 0;
  let mean = 0;
  let m2 = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let exactCount = 0;
  for (const err of hitErrorsMs) {
    if (!Number.isFinite(err)) continue;
    sampleCount++;
    const delta = err - mean;
    mean += delta / sampleCount;
    m2 += delta * (err - mean);
    if (err < -0.5) earlyCount++;
    else if (err > 0.5) lateCount++;
    else exactCount++;
    const idx = Math.max(0, Math.min(binCount - 1, Math.round(err / safeBin) + halfSteps));
    bins[idx].count++;
  }
  let maxCount = 0;
  for (const b of bins) {
    if (b.count > maxCount) maxCount = b.count;
  }
  const stdDevMs = sampleCount === 0 ? 0 : Math.sqrt(m2 / sampleCount);
  const unstableRate = stdDevMs * 10;
  const nonExact = earlyCount + lateCount;
  const earlyPct = nonExact === 0 ? 50 : earlyCount / nonExact * 100;
  const latePct = nonExact === 0 ? 50 : lateCount / nonExact * 100;
  const suggestedOffsetDeltaMs = sampleCount >= 10 && Math.abs(mean) >= 3 ? Math.round(mean) : null;
  return {
    bins,
    maxCount,
    rangeMs,
    sampleCount,
    meanMs: mean,
    stdDevMs,
    unstableRate,
    earlyCount,
    lateCount,
    exactCount,
    earlyPct,
    latePct,
    suggestedOffsetDeltaMs
  };
}

// src/core/match_engine.ts
var PlayerRuntime = class {
  playerIndex;
  label;
  song;
  grid;
  config;
  playbackRate;
  judgement;
  score;
  combat;
  mergedNotes;
  packetEarliestById;
  bot;
  totalJunkSpawned;
  totalJunkOverflow;
  originalMissDuringJunkWindow;
  peakLocalMergedNPS;
  peakMergedDifficulty;
  constructor(playerIndex, label, song, grid, config, matchSeed, playbackRate, botProfile) {
    this.playerIndex = playerIndex;
    this.label = label;
    this.song = song;
    this.grid = grid;
    this.config = config;
    this.playbackRate = playbackRate;
    this.packetEarliestById = /* @__PURE__ */ new Map();
    this.bot = null;
    this.totalJunkSpawned = 0;
    this.totalJunkOverflow = 0;
    this.originalMissDuringJunkWindow = 0;
    this.peakLocalMergedNPS = 0;
    this.peakMergedDifficulty = 0;
    this.mergedNotes = song.notes.map((n) => ({
      ...n
    }));
    const origJudgementUnits = song.notes.reduce((sum, n) => sum + (n.kind === "hold" ? 2 : 1), 0);
    this.score = new ScoreEngine(origJudgementUnits, config);
    this.combat = new CombatEngine(playerIndex, grid, config, matchSeed);
    this.judgement = new JudgementEngine(this.mergedNotes, config, {
      onNoteJudged: (state) => {
        this.score.recordJudgement(state);
        if (state.note.source === "original" && state.judgement === "miss") {
          const hasNearbyJunk = this.mergedNotes.some((n) => n.source === "junk" && Math.abs(n.timeMs - state.note.timeMs) <= 600);
          if (hasNearbyJunk) {
            this.originalMissDuringJunkWindow++;
          }
        }
      },
      onHoldTailJudged: (state, tailTier, tailErrorMs) => {
        this.score.recordTailJudgement(state, tailTier, tailErrorMs);
      },
      onBeatPointResolved: (res) => {
        this.combat.onBeatPointResolved(res.combatJudgement, res.composition);
      },
      onHoldCompleted: (state) => {
        this.combat.onHoldComplete(state.note, state.tailJudgement ?? "perfect");
      },
      onHoldBroken: () => {
        this.combat.onHoldBreak();
      }
    }, playbackRate);
    if (botProfile) {
      this.bot = new BotPlayer(playerIndex, botProfile, grid, config, matchSeed);
    }
  }
  getLocalNPS(timeMs) {
    let original = 0;
    let merged = 0;
    let activeJunk = 0;
    for (const n of this.mergedNotes) {
      if (n.timeMs >= timeMs - 500 && n.timeMs < timeMs + 500) {
        merged++;
        if (n.source === "original") original++;
      }
      if (n.source === "junk" && n.timeMs >= timeMs - 200 && n.timeMs <= timeMs + 1400) {
        activeJunk++;
      }
    }
    return {
      original,
      merged,
      activeJunk
    };
  }
  toTelemetry() {
    return {
      totalChargeEarned: this.combat.totalChargeEarned,
      chargeFromOriginal: this.combat.chargeFromOriginal,
      chargeFromJunk: this.combat.chargeFromJunk,
      chargeFromMerged: this.combat.chargeFromMerged,
      chargeFromHold: this.combat.chargeFromHold,
      totalAPGenerated: this.combat.totalAPGenerated,
      totalAPSent: this.combat.totalAPSent,
      totalAPCanceled: this.combat.totalAPCanceled,
      totalAPReceived: this.combat.totalAPReceived,
      totalJunkSpawned: this.totalJunkSpawned,
      totalJunkOverflow: this.totalJunkOverflow,
      originalMissDuringJunkWindow: this.originalMissDuringJunkWindow,
      peakLocalMergedNPS: this.peakLocalMergedNPS,
      peakMergedDifficulty: this.peakMergedDifficulty,
      maxCombatStreak: this.combat.maxCombatStreak,
      maxChartCombo: this.judgement.maxChartCombo,
      fireCount: this.combat.fireCount,
      burstTierCounts: {
        ...this.combat.burstTierCounts
      }
    };
  }
  toSnapshot(timeMs) {
    const nps = this.getLocalNPS(timeMs);
    if (nps.merged > this.peakLocalMergedNPS) {
      this.peakLocalMergedNPS = nps.merged;
    }
    return {
      playerIndex: this.playerIndex,
      label: this.label,
      isBot: this.bot !== null,
      heldLanes: this.judgement.getHeldLanes(),
      chartCombo: this.judgement.chartCombo,
      combatStreak: this.combat.combatStreak,
      attackCharge: this.combat.attackCharge,
      attackBank: this.combat.attackBank,
      maxBank: this.config.combat.maxBank,
      fireCooldownRemainingMs: this.combat.getFireCooldownRemainingMs(timeMs),
      canFireOffensive: this.combat.canFireOffensive(timeMs),
      canFireDefensive: this.combat.canFireDefensive(timeMs),
      pendingIncomingTotal: this.combat.getPendingIncomingTotal(),
      incomingQueue: this.combat.incomingQueue.filter((p) => p.status === "pending"),
      activeNotes: this.judgement.getUpcomingStates(timeMs, 240 * this.playbackRate, 2200 * this.playbackRate),
      score: this.score.getBreakdown(),
      telemetry: this.toTelemetry(),
      lastPopup: this.judgement.lastPopup,
      recentPopups: this.judgement.getRecentPopups(timeMs, 700),
      localOriginalNPS: nps.original,
      localMergedNPS: nps.merged,
      activeJunkCount: nps.activeJunk
    };
  }
};
var MatchEngine = class {
  song;
  config;
  grid;
  matchSeed;
  mode;
  playbackRate;
  players;
  currentTimeMs = 0;
  finished = false;
  result = null;
  effects = [];
  effectSeq = 0;
  debugInjectSeq = 0;
  recordReplay;
  replayEvents = [];
  p1PickId;
  p2PickId;
  p1BotProfile;
  p2BotProfile;
  constructor(options) {
    this.song = options.song;
    this.matchSeed = options.matchSeed;
    this.mode = options.mode ?? "battle";
    this.playbackRate = clampPlaybackRate(options.playbackRate ?? 1);
    this.config = cloneBalanceConfig(options.config);
    if (!options.config?.timing) {
      this.config.timing = computeOsuManiaTimingWindows(this.song.overallDifficulty ?? DEFAULT_OSU_OD);
    }
    this.grid = ChartAnalyzer.analyze(this.song, this.config);
    this.recordReplay = options.recordReplay ?? true;
    this.p1PickId = options.p1PickId ?? this.song.id;
    this.p2PickId = options.p2PickId ?? this.song.id;
    this.p1BotProfile = options.p1.botProfile;
    this.p2BotProfile = this.mode === "solo" ? void 0 : options.p2.botProfile;
    this.players = [
      new PlayerRuntime(0, options.p1.label, this.song, this.grid, this.config, this.matchSeed, this.playbackRate, options.p1.botProfile),
      new PlayerRuntime(1, options.p2.label, this.song, this.grid, this.config, this.matchSeed, this.playbackRate, this.mode === "solo" ? void 0 : options.p2.botProfile)
    ];
  }
  getTimeMs() {
    return this.currentTimeMs;
  }
  isFinished() {
    return this.finished;
  }
  /** Allows switching P1 between manual play and Auto-Play Watch Bot dynamically. */
  setPlayerBot(playerIndex, botProfile) {
    const p = this.players[playerIndex];
    if (botProfile) {
      p.bot = new BotPlayer(playerIndex, botProfile, this.grid, this.config, this.matchSeed);
    } else {
      p.bot = null;
    }
  }
  handleInputDown(playerIndex, lane, timeMs) {
    if (this.finished) return null;
    if (this.recordReplay) {
      this.replayEvents.push({
        timeMs,
        playerIndex,
        type: "lane_down",
        lane
      });
    }
    const judged = this.players[playerIndex].judgement.handleKeyDown(lane, timeMs);
    return judged ? this.players[playerIndex].judgement.lastPopup : null;
  }
  handleInputUp(playerIndex, lane, timeMs) {
    if (this.finished) return;
    if (this.recordReplay) {
      this.replayEvents.push({
        timeMs,
        playerIndex,
        type: "lane_up",
        lane
      });
    }
    this.players[playerIndex].judgement.handleKeyUp(lane, timeMs);
  }
  triggerFire(playerIndex, timeMs) {
    if (this.finished || this.mode === "solo") return false;
    const player = this.players[playerIndex];
    const outcome = player.combat.fire(timeMs);
    if (!outcome.fired) return false;
    if (this.recordReplay) {
      this.replayEvents.push({
        timeMs,
        playerIndex,
        type: "fire"
      });
    }
    this.processFireOutcome(playerIndex, outcome.canceledAmount, outcome.sentPacket, timeMs);
    return true;
  }
  /**
   * Debug / Balance Sandbox helper: injects a synthetic Junk burst directly into target player's queue.
   */
  injectDebugAttack(targetPlayer, amount, timeMs = this.currentTimeMs) {
    const sourcePlayer = targetPlayer === 0 ? 1 : 0;
    const target = this.players[targetPlayer];
    const settleAtMs = target.combat.computeSettleAtMs(timeMs);
    const earliestNoteMs = JunkGenerator.computeEarliestAllowedMs(settleAtMs, this.config);
    const tier = target.combat.classifyTier(amount);
    const seq = ++this.debugInjectSeq;
    const pkt = {
      id: `dbg_p${targetPlayer}_${seq}`,
      sourcePlayer,
      targetPlayer,
      initialAmount: amount,
      remainingAmount: this.mode === "solo" ? 0 : amount,
      tier,
      createdAtMs: timeMs,
      settleAtMs,
      earliestNoteMs,
      seed: hashSeed(this.matchSeed, "debug", targetPlayer, seq, Math.round(timeMs)),
      status: this.mode === "solo" ? "canceled" : "pending",
      canceledAmount: this.mode === "solo" ? amount : 0,
      generatedJunkCount: 0,
      overflowAmount: 0
    };
    if (this.mode === "solo") return pkt;
    target.combat.enqueueIncoming(pkt);
    this.pushEffect({
      type: "attack_sent",
      playerIndex: sourcePlayer,
      amount,
      tier,
      timeMs
    });
    return pkt;
  }
  processFireOutcome(sourceIndex, canceledAmount, sentPacket, timeMs) {
    if (canceledAmount > 0) {
      this.pushEffect({
        type: "attack_canceled",
        playerIndex: sourceIndex,
        amount: canceledAmount,
        timeMs
      });
    }
    if (sentPacket) {
      const target = this.players[sentPacket.targetPlayer];
      target.combat.enqueueIncoming(sentPacket);
      this.pushEffect({
        type: "attack_sent",
        playerIndex: sourceIndex,
        amount: sentPacket.initialAmount,
        tier: sentPacket.tier,
        timeMs
      });
    }
  }
  pushEffect(partial) {
    this.effects.push({
      id: ++this.effectSeq,
      ...partial
    });
    if (this.effects.length > 30) {
      this.effects.splice(0, this.effects.length - 30);
    }
  }
  /**
   * Advances simulation up to `timeMs` (ms since song start, can be < 0 during countdown).
   */
  step(timeMs) {
    this.currentTimeMs = timeMs;
    if (this.finished) return;
    if (this.mode === "solo") {
      const p0 = this.players[0];
      if (p0.bot) {
        const upcoming = p0.judgement.getUpcomingStates(timeMs, 0, 2200 * this.playbackRate);
        p0.bot.scheduleNotes(upcoming, p0.mergedNotes);
        const actions = p0.bot.popActionsUntil(timeMs);
        for (const act of actions) {
          if (act.type === "down") {
            this.handleInputDown(0, act.lane, act.timeMs);
          } else {
            this.handleInputUp(0, act.lane, act.timeMs);
          }
        }
      }
      p0.judgement.update(timeMs);
      if (timeMs >= this.song.durationMs) {
        this.finalizeMatch();
      }
      return;
    }
    for (const player of this.players) {
      const ready = player.combat.popReadyPackets(timeMs);
      for (const pkt of ready) {
        const gen = JunkGenerator.generateForPacket(pkt, player.mergedNotes, this.grid, this.config);
        pkt.generatedJunkCount = gen.notes.length;
        pkt.overflowAmount = gen.overflowAmount;
        player.totalJunkSpawned += gen.notes.length;
        player.totalJunkOverflow += gen.overflowAmount;
        player.packetEarliestById.set(pkt.id, pkt.earliestNoteMs);
        if (gen.notes.length > 0) {
          player.mergedNotes.push(...gen.notes);
          player.mergedNotes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
          player.judgement.addNotes(gen.notes);
          const junkUnits = gen.notes.reduce((sum, n) => sum + (n.kind === "hold" ? 2 : 1), 0);
          player.score.registerIncomingJunk(junkUnits);
          this.pushEffect({
            type: "junk_spawned",
            playerIndex: player.playerIndex,
            amount: gen.notes.length,
            tier: pkt.tier,
            timeMs
          });
        }
      }
    }
    for (const player of this.players) {
      if (!player.bot) continue;
      const upcoming = player.judgement.getUpcomingStates(timeMs, 0, 2200);
      player.bot.scheduleNotes(upcoming, player.mergedNotes);
      const actions = player.bot.popActionsUntil(timeMs);
      for (const act of actions) {
        if (act.type === "down") {
          this.handleInputDown(player.playerIndex, act.lane, act.timeMs);
        } else {
          this.handleInputUp(player.playerIndex, act.lane, act.timeMs);
        }
      }
      if (this.config.fireMode === "manual" || this.config.fireMode === "hybrid") {
        const pending = player.combat.getPendingPackets();
        const soonest = pending.length > 0 ? pending[0].settleAtMs : null;
        if (player.bot.shouldFire(timeMs, player.combat.attackBank, player.combat.getPendingIncomingTotal(), soonest, player.combat.canFireOffensive(timeMs), player.combat.canFireDefensive(timeMs))) {
          this.triggerFire(player.playerIndex, timeMs);
        }
      }
    }
    for (const player of this.players) {
      const autoOutcome = player.combat.evaluateAutoFire(timeMs);
      if (autoOutcome && autoOutcome.fired) {
        this.processFireOutcome(player.playerIndex, autoOutcome.canceledAmount, autoOutcome.sentPacket, timeMs);
      }
    }
    for (const player of this.players) {
      player.judgement.update(timeMs);
    }
    if (timeMs >= this.song.durationMs) {
      this.finalizeMatch();
    }
  }
  /**
   * Runs the entire match headlessly at fixed `stepMs` (default 10ms) for simulation/testing.
   */
  runToCompletion(stepMs = 10) {
    for (let t2 = 0; t2 <= this.song.durationMs + stepMs; t2 += stepMs) {
      this.step(t2);
      if (this.finished) break;
    }
    if (!this.finished) {
      this.finalizeMatch();
    }
    return this.result;
  }
  finalizeMatch() {
    if (this.result) return this.result;
    this.finished = true;
    if (this.mode === "solo") {
      const p0 = this.players[0];
      p0.judgement.update(this.song.durationMs + 1e3 * this.playbackRate);
      const peak = DifficultyAnalyzer.computePeakMetrics(p0.mergedNotes, this.config);
      p0.peakLocalMergedNPS = Math.max(p0.peakLocalMergedNPS, peak.peakNPS);
      p0.peakMergedDifficulty = Math.max(p0.peakMergedDifficulty, peak.peakDifficulty);
      const telemetry2 = {
        songId: this.song.id,
        durationMs: this.song.durationMs,
        mode: this.mode,
        playbackRate: this.playbackRate,
        scoringMode: this.config.scoringMode,
        fireMode: this.config.fireMode,
        auditViolations: 0,
        auditDetails: [],
        players: [
          p0.toTelemetry(),
          this.players[1].toTelemetry()
        ]
      };
      const scores2 = [
        p0.score.getBreakdown(),
        this.players[1].score.getBreakdown()
      ];
      this.result = {
        winner: 0,
        winReason: "match_score",
        scores: scores2,
        telemetry: telemetry2,
        hitErrors: [
          p0.score.getHitErrorsMs(),
          []
        ]
      };
      return this.result;
    }
    for (const p of this.players) {
      p.judgement.update(this.song.durationMs + 1e3);
      const peak = DifficultyAnalyzer.computePeakMetrics(p.mergedNotes, this.config);
      p.peakLocalMergedNPS = Math.max(p.peakLocalMergedNPS, peak.peakNPS);
      p.peakMergedDifficulty = Math.max(p.peakMergedDifficulty, peak.peakDifficulty);
    }
    const audit0 = GeneratorValidator.auditMergedChart(this.players[0].mergedNotes, this.grid, this.config, this.players[0].packetEarliestById);
    const audit1 = GeneratorValidator.auditMergedChart(this.players[1].mergedNotes, this.grid, this.config, this.players[1].packetEarliestById);
    const auditDetails = [
      ...audit0.violations.map((v) => `[P1] ${v}`),
      ...audit1.violations.map((v) => `[P2] ${v}`)
    ];
    const telemetry = {
      songId: this.song.id,
      durationMs: this.song.durationMs,
      mode: this.mode,
      playbackRate: this.playbackRate,
      scoringMode: this.config.scoringMode,
      fireMode: this.config.fireMode,
      auditViolations: auditDetails.length,
      auditDetails,
      players: [
        this.players[0].toTelemetry(),
        this.players[1].toTelemetry()
      ]
    };
    const scores = [
      this.players[0].score.getBreakdown(),
      this.players[1].score.getBreakdown()
    ];
    this.result = {
      ...ScoreEngine.resolveMatchWinner(scores, telemetry),
      hitErrors: [
        this.players[0].score.getHitErrorsMs(),
        this.players[1].score.getHitErrorsMs()
      ]
    };
    return this.result;
  }
  getSnapshot() {
    const recentEffects = this.effects.filter((e) => this.currentTimeMs - e.timeMs <= 1200);
    return {
      timeMs: this.currentTimeMs,
      durationMs: this.song.durationMs,
      mode: this.mode,
      playbackRate: this.playbackRate,
      song: this.song,
      attackCutoffMs: this.grid.attackCutoffMs,
      attacksLocked: this.currentTimeMs > this.grid.attackCutoffMs,
      finished: this.finished,
      players: [
        this.players[0].toSnapshot(this.currentTimeMs),
        this.players[1].toSnapshot(this.currentTimeMs)
      ],
      effects: recentEffects,
      result: this.result,
      beatTimesMs: this.grid.beatTimesMs,
      barTimesMs: this.grid.barTimesMs,
      timing: this.config.timing
    };
  }
  exportReplay() {
    return {
      version: 1,
      mode: this.mode,
      playbackRate: this.playbackRate,
      matchSeed: this.matchSeed,
      songId: this.song.id,
      p1PickId: this.p1PickId,
      p2PickId: this.p2PickId,
      balanceSnapshot: cloneBalanceConfig(this.config),
      p1IsBot: this.p1BotProfile !== void 0,
      p2IsBot: this.p2BotProfile !== void 0,
      p1BotProfile: this.p1BotProfile,
      p2BotProfile: this.p2BotProfile,
      events: this.replayEvents.slice().sort((a, b) => a.timeMs - b.timeMs)
    };
  }
};

// src/core/osu_difficulty.ts
var SECTION_LENGTH_MS = 400;
var INDIVIDUAL_DECAY_BASE = 0.125;
var OVERALL_DECAY_BASE = 0.3;
var STAR_SCALING_FACTOR = 0.0295;
var SPECTRUM_STOPS = [
  {
    sr: 0.1,
    rgb: [
      66,
      144,
      251
    ]
  },
  {
    sr: 1.25,
    rgb: [
      79,
      192,
      255
    ]
  },
  {
    sr: 2,
    rgb: [
      79,
      255,
      213
    ]
  },
  {
    sr: 2.5,
    rgb: [
      124,
      255,
      79
    ]
  },
  {
    sr: 3.3,
    rgb: [
      246,
      240,
      92
    ]
  },
  {
    sr: 4.2,
    rgb: [
      255,
      128,
      104
    ]
  },
  {
    sr: 4.9,
    rgb: [
      255,
      78,
      111
    ]
  },
  {
    sr: 5.8,
    rgb: [
      198,
      69,
      184
    ]
  },
  {
    sr: 6.7,
    rgb: [
      101,
      99,
      222
    ]
  },
  {
    sr: 7.7,
    rgb: [
      24,
      21,
      142
    ]
  },
  {
    sr: 9,
    rgb: [
      0,
      0,
      0
    ]
  }
];
function clamp5(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function toHex(n) {
  return clamp5(Math.round(n), 0, 255).toString(16).padStart(2, "0");
}
function interpolateGamma22(a, b, t2) {
  const gamma = 2.2;
  const invGamma = 1 / gamma;
  const ch = [
    0,
    1,
    2
  ].map((i) => {
    const la = Math.pow(a[i] / 255, gamma);
    const lb = Math.pow(b[i] / 255, gamma);
    const mixed = la + (lb - la) * t2;
    return Math.pow(Math.max(0, mixed), invGamma) * 255;
  });
  return `#${toHex(ch[0])}${toHex(ch[1])}${toHex(ch[2])}`;
}
function getStarRatingColor(starRating) {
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
      const t2 = (sr - s0.sr) / (s1.sr - s0.sr);
      return interpolateGamma22(s0.rgb, s1.rgb, t2);
    }
  }
  return "#4fc0ff";
}
function getStarRatingTextColor(starRating) {
  if (starRating >= 6.5) return "#ffd966";
  if (starRating >= 5.3) return "#ffffff";
  return "#090d16";
}
function getStarRatingBorderColor(starRating) {
  if (starRating >= 8.2) return "#ffd966";
  if (starRating >= 7.2) return "#7c6eff";
  return getStarRatingColor(starRating);
}
function classifyOsuDifficulty(starRating) {
  if (starRating < 2) return "Easy";
  if (starRating < 2.7) return "Normal";
  if (starRating < 4) return "Hard";
  if (starRating < 5.3) return "Insane";
  if (starRating < 6.5) return "Expert";
  return "Expert+";
}
function calculateManiaStarRating(notes) {
  if (notes.length < 2) return notes.length === 0 ? 0 : 0.5;
  const sorted = notes.slice().sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  const individualStrains = [
    0,
    0,
    0,
    0
  ];
  let overallStrain = 1;
  const heldUntilByLane = [
    0,
    0,
    0,
    0
  ];
  const peaks = [];
  let currentSectionEnd = Math.ceil(sorted[0].timeMs / SECTION_LENGTH_MS) * SECTION_LENGTH_MS;
  if (currentSectionEnd <= sorted[0].timeMs) {
    currentSectionEnd += SECTION_LENGTH_MS;
  }
  let currentMaxStrain = 0;
  let idx = 0;
  let prevTimestamp = sorted[0].timeMs;
  while (idx < sorted.length) {
    const t2 = sorted[idx].timeMs;
    const chordGroup = [];
    while (idx < sorted.length && Math.abs(sorted[idx].timeMs - t2) <= 3) {
      chordGroup.push(sorted[idx]);
      idx++;
    }
    while (t2 > currentSectionEnd) {
      peaks.push(currentMaxStrain);
      const decaySec = (currentSectionEnd - prevTimestamp) / 1e3;
      const maxInd = Math.max(...individualStrains);
      currentMaxStrain = maxInd * Math.pow(INDIVIDUAL_DECAY_BASE, Math.max(0, decaySec)) + overallStrain * Math.pow(OVERALL_DECAY_BASE, Math.max(0, decaySec));
      currentSectionEnd += SECTION_LENGTH_MS;
    }
    const deltaSec = Math.max(1e-3, (t2 - prevTimestamp) / 1e3);
    const overallDecay = Math.pow(OVERALL_DECAY_BASE, deltaSec);
    const individualDecay = Math.pow(INDIVIDUAL_DECAY_BASE, deltaSec);
    for (let lane = 0; lane < 4; lane++) {
      individualStrains[lane] *= individualDecay;
    }
    overallStrain *= overallDecay;
    let activeHoldFactor = 1;
    for (let lane = 0; lane < 4; lane++) {
      if (heldUntilByLane[lane] > t2 + 10) {
        activeHoldFactor += 0.18;
      }
    }
    let holdAddition = 0;
    const chordMult = 1 + Math.max(0, chordGroup.length - 1) * 0.42;
    for (const note of chordGroup) {
      individualStrains[note.lane] += 2 * activeHoldFactor;
      if (note.kind === "hold" && note.endMs !== null) {
        heldUntilByLane[note.lane] = Math.max(heldUntilByLane[note.lane], note.endMs);
        const holdDurSec = Math.max(0, (note.endMs - note.timeMs) / 1e3);
        holdAddition = Math.max(holdAddition, Math.min(0.85, holdDurSec * 0.45));
      }
    }
    overallStrain += (1 * chordMult + holdAddition) * activeHoldFactor;
    const totalStrain = Math.max(...individualStrains) + overallStrain;
    if (totalStrain > currentMaxStrain) {
      currentMaxStrain = totalStrain;
    }
    prevTimestamp = t2;
  }
  peaks.push(currentMaxStrain);
  peaks.sort((a, b) => b - a);
  let difficulty = 0;
  let weight = 1;
  for (const peak of peaks) {
    difficulty += peak * weight;
    weight *= 0.9;
  }
  const rawSr = difficulty * STAR_SCALING_FACTOR;
  return Math.round(clamp5(rawSr, 0.3, 12) * 100) / 100;
}
function evaluateChartDifficulty(notes) {
  const starRating = calculateManiaStarRating(notes);
  const overallDifficulty = deriveOverallDifficulty(starRating);
  const difficulty = classifyOsuDifficulty(starRating);
  const accentColor = getStarRatingColor(starRating);
  const difficultyRating = clamp5(Math.round(starRating * 1.5), 1, 15);
  return {
    starRating,
    overallDifficulty,
    difficulty,
    difficultyRating,
    accentColor
  };
}

// src/core/osu_parser.ts
function clamp6(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function splitKeyValue(line) {
  const idx = line.indexOf(":");
  if (idx < 0) return null;
  return [
    line.slice(0, idx).trim(),
    line.slice(idx + 1).trim()
  ];
}
function unquote(s) {
  const trimmed = s.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}
function getSectionMeta(notes, timingSections) {
  const evalDiff = evaluateChartDifficulty(notes);
  if (notes.length === 0) {
    return {
      ...evalDiff,
      sections: [
        {
          name: "Main",
          startBar: 0,
          endBar: 999,
          intensity: 0.75,
          subdivision: 8
        }
      ]
    };
  }
  const firstMs = notes[0].timeMs;
  const lastMs = notes[notes.length - 1].endMs ?? notes[notes.length - 1].timeMs;
  const spanSec = Math.max(1, (lastMs - firstMs) / 1e3);
  const meanNPS = notes.length / spanSec;
  const hasKiai = timingSections.some((s) => s.kiai);
  const sections = hasKiai ? [
    {
      name: "Standard",
      startBar: 0,
      endBar: 999,
      intensity: 0.72,
      subdivision: 16
    }
  ] : [
    {
      name: "Main",
      startBar: 0,
      endBar: 999,
      intensity: clamp6(meanNPS / 8, 0.5, 0.95),
      subdivision: 16
    }
  ];
  return {
    ...evalDiff,
    sections
  };
}
function parseOsuFile(rawText, options) {
  const text = rawText.replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  let section = "";
  let mode = 0;
  let circleSize = 4;
  let overallDifficulty = 5;
  let audioFileName = "";
  let audioLeadInMs = 0;
  let previewTimeMs;
  let title = "";
  let titleUnicode = "";
  let artist = "";
  let artistUnicode = "";
  let creator = "";
  let version = "";
  let beatmapId = "";
  let backgroundFileName;
  const rawTimingLines = [];
  const rawHitLines = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      section = line.slice(1, -1).trim();
      continue;
    }
    if (section === "General") {
      const kv = splitKeyValue(line);
      if (!kv) continue;
      const [k, v] = kv;
      if (k === "AudioFilename") audioFileName = v;
      else if (k === "AudioLeadIn") audioLeadInMs = Math.max(0, Number(v) || 0);
      else if (k === "PreviewTime") {
        const parsedPreview = Number(v);
        if (Number.isFinite(parsedPreview) && parsedPreview >= 0) {
          previewTimeMs = Math.round(parsedPreview);
        }
      } else if (k === "Mode") mode = Math.round(Number(v) || 0);
    } else if (section === "Metadata") {
      const kv = splitKeyValue(line);
      if (!kv) continue;
      const [k, v] = kv;
      if (k === "Title") title = v;
      else if (k === "TitleUnicode") titleUnicode = v;
      else if (k === "Artist") artist = v;
      else if (k === "ArtistUnicode") artistUnicode = v;
      else if (k === "Creator") creator = v;
      else if (k === "Version") version = v;
      else if (k === "BeatmapID") beatmapId = v;
    } else if (section === "Difficulty") {
      const kv = splitKeyValue(line);
      if (!kv) continue;
      const [k, v] = kv;
      if (k === "CircleSize") circleSize = Number(v) || 4;
      else if (k === "OverallDifficulty") {
        const parsedOd = Number(v);
        if (Number.isFinite(parsedOd)) {
          overallDifficulty = Math.round(clamp6(parsedOd, 0, 10) * 10) / 10;
        }
      }
    } else if (section === "Events") {
      if (line.startsWith("0,")) {
        const parts = line.split(",");
        if (parts.length >= 3) {
          const candidate = unquote(parts[2]);
          if (/\.(jpe?g|png|webp|bmp)$/i.test(candidate)) {
            backgroundFileName = candidate;
          }
        }
      }
    } else if (section === "TimingPoints") {
      rawTimingLines.push(line);
    } else if (section === "HitObjects") {
      rawHitLines.push(line);
    }
  }
  const keyCount = Math.round(circleSize);
  if (mode !== 3) {
    return {
      ok: false,
      reason: "not_mania",
      mode,
      keyCount,
      versionName: version || options.fileName
    };
  }
  if (keyCount !== 4) {
    return {
      ok: false,
      reason: "not_4k",
      mode,
      keyCount,
      versionName: version || options.fileName
    };
  }
  const timingSections = [];
  let curBeatLengthMs = 500;
  let curBpm = 120;
  let curMeter = 4;
  let curKiai = false;
  const parsedTiming = rawTimingLines.map((line) => {
    const p = line.split(",");
    if (p.length < 2) return null;
    const timeMs = Math.round(Number(p[0]) || 0);
    const beatLength = Number(p[1]);
    const meter = Math.max(1, Math.round(Number(p[2]) || 4));
    const uninherited = p.length >= 7 ? Number(p[6]) === 1 : beatLength > 0;
    const effects = p.length >= 8 ? Number(p[7]) || 0 : 0;
    const kiai = (effects & 1) !== 0;
    return {
      timeMs,
      beatLength,
      meter,
      uninherited,
      kiai
    };
  }).filter((x) => x !== null).sort((a, b) => a.timeMs - b.timeMs || (a.uninherited === b.uninherited ? 0 : a.uninherited ? -1 : 1));
  for (const tp of parsedTiming) {
    if (tp.uninherited && tp.beatLength > 0) {
      curBeatLengthMs = clamp6(tp.beatLength, 30, 5e3);
      curBpm = 6e4 / curBeatLengthMs;
      curMeter = tp.meter;
      curKiai = tp.kiai;
      timingSections.push({
        timeMs: tp.timeMs,
        beatLengthMs: curBeatLengthMs,
        bpm: curBpm,
        meter: curMeter,
        kiai: curKiai
      });
    } else if (tp.kiai !== curKiai) {
      curKiai = tp.kiai;
      if (timingSections.length === 0) {
        timingSections.push({
          timeMs: tp.timeMs,
          beatLengthMs: curBeatLengthMs,
          bpm: curBpm,
          meter: curMeter,
          kiai: curKiai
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
            kiai: curKiai
          });
        }
      }
    }
  }
  const fileHash = hashSeed(options.fileName, version).toString(36);
  const songIdBase = `${options.packId}_${beatmapId || "0"}_${fileHash}`;
  const rawNotes = [];
  let seq = 0;
  for (const line of rawHitLines) {
    const parts = line.split(",");
    if (parts.length < 5) continue;
    const x = Number(parts[0]);
    const timeMs = Math.round(Number(parts[2]));
    const type = Number(parts[3]) || 0;
    const hitSound = Number(parts[4]) || 0;
    if (!Number.isFinite(x) || !Number.isFinite(timeMs)) continue;
    const lane = clamp6(Math.floor(x * 4 / 512), 0, 3);
    const isHoldType = (type & 128) !== 0;
    let kind = "tap";
    let endMs = null;
    if (isHoldType && parts.length >= 6) {
      const endPart = parts[5].split(":")[0];
      const parsedEnd = Math.round(Number(endPart));
      if (Number.isFinite(parsedEnd) && parsedEnd > timeMs + 30) {
        kind = "hold";
        endMs = parsedEnd;
      }
    }
    let accent = 0.72;
    if ((hitSound & 4) !== 0) accent = 0.96;
    else if ((hitSound & 8) !== 0 || (hitSound & 2) !== 0) accent = 0.85;
    rawNotes.push({
      id: `${songIdBase}_n_${++seq}`,
      lane,
      timeMs: Math.max(0, timeMs),
      endMs,
      kind,
      source: "original",
      musicalAccent: accent
    });
  }
  if (rawNotes.length === 0) {
    return {
      ok: false,
      reason: "empty_chart",
      mode,
      keyCount,
      versionName: version || options.fileName
    };
  }
  rawNotes.sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane);
  const notes = [];
  const lastByLane = [
    null,
    null,
    null,
    null
  ];
  for (const n of rawNotes) {
    const prev = lastByLane[n.lane];
    if (prev) {
      if (Math.abs(n.timeMs - prev.timeMs) <= 4) {
        continue;
      }
      if (prev.kind === "hold" && prev.endMs !== null && prev.endMs >= n.timeMs - 10) {
        const clampedEnd = n.timeMs - 15;
        if (clampedEnd > prev.timeMs + 40) {
          prev.endMs = clampedEnd;
        } else {
          prev.kind = "tap";
          prev.endMs = null;
        }
      }
    }
    notes.push(n);
    lastByLane[n.lane] = n;
  }
  const lastNoteEndMs = Math.max(...notes.map((n) => n.endMs ?? n.timeMs));
  const durationMs = lastNoteEndMs + 2500;
  let modalBpm = 120;
  if (timingSections.length === 1) {
    modalBpm = timingSections[0].bpm;
  } else if (timingSections.length > 1) {
    const bpmDurations = /* @__PURE__ */ new Map();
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
  const displayTitle = titleUnicode || title || options.fileName.replace(/\.osu$/i, "");
  const displayArtist = artistUnicode || artist || "Unknown Artist";
  const versionName = version || "4K";
  const meta = getSectionMeta(notes, timingSections);
  const song = {
    id: songIdBase,
    title: displayTitle,
    subtitle: `[${versionName}] ${displayArtist}${creator ? ` // ${creator}` : ""}`,
    artist: displayArtist,
    bpm: Math.round(modalBpm * 10) / 10,
    tempoMap: [
      {
        bar: 0,
        bpm: Math.round(modalBpm * 10) / 10
      }
    ],
    timeSignature: [
      timingSections[0]?.meter ?? 4,
      4
    ],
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
    sourceType: "osu",
    groupId: options.packId,
    packId: options.packId,
    versionName,
    creator,
    audioLeadInMs,
    previewTimeMs,
    audioFileName,
    backgroundFileName,
    timingSections: timingSections.length > 0 ? timingSections : [
      {
        timeMs: 0,
        beatLengthMs: 6e4 / modalBpm,
        bpm: modalBpm,
        meter: 4,
        kiai: false
      }
    ]
  };
  return {
    ok: true,
    song,
    audioFileName,
    backgroundFileName
  };
}

// src/core/zip_reader.ts
function normalizeZipPath(p) {
  return p.replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
}
function baseName(p) {
  const norm = normalizeZipPath(p);
  const idx = norm.lastIndexOf("/");
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}
var CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 3988292384 ^ c >>> 1 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();
async function inflateRaw(compressed) {
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([
    copy
  ]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}
function readZipArchive(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const len = bytes.byteLength;
  if (len < 22) {
    throw new Error("Invalid ZIP/OSZ archive: file too small");
  }
  const minOffset = Math.max(0, len - 65557);
  let eocdOffset = -1;
  for (let pos = len - 22; pos >= minOffset; pos--) {
    if (view.getUint32(pos, true) === 101010256) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen <= len) {
        eocdOffset = pos;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Invalid ZIP/OSZ archive: EOCD signature not found");
  }
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset >= len) {
    throw new Error("Invalid ZIP/OSZ archive: Central Directory offset out of bounds");
  }
  const utf8Decoder = new TextDecoder("utf-8");
  const entries = [];
  let cursor = cdOffset;
  for (let i = 0; i < totalEntries && cursor + 46 <= eocdOffset; i++) {
    const sig = view.getUint32(cursor, true);
    if (sig !== 33639248) break;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);
    const nameBytes = bytes.subarray(cursor + 46, cursor + 46 + nameLen);
    const name = utf8Decoder.decode(nameBytes);
    cursor += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    if (localHeaderOffset + 30 > len || view.getUint32(localHeaderOffset, true) !== 67324752) {
      continue;
    }
    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = Math.min(len, dataStart + compressedSize);
    let cachedBytes = null;
    const readBytes = async () => {
      if (cachedBytes) return cachedBytes;
      const slice = bytes.subarray(dataStart, dataEnd);
      if (method === 0) {
        cachedBytes = new Uint8Array(slice);
        return cachedBytes;
      }
      if (method === 8) {
        cachedBytes = await inflateRaw(slice);
        return cachedBytes;
      }
      throw new Error(`Unsupported ZIP compression method ${method} for entry "${name}"`);
    };
    const readText = async () => {
      const raw = await readBytes();
      return utf8Decoder.decode(raw);
    };
    entries.push({
      name,
      normalizedName: normalizeZipPath(name),
      compressedSize,
      uncompressedSize,
      compressionMethod: method,
      readBytes,
      readText
    });
  }
  return {
    entries,
    findEntry(targetPath) {
      const norm = normalizeZipPath(targetPath);
      const exact = entries.find((e) => e.normalizedName === norm);
      if (exact) return exact;
      const targetBase = baseName(targetPath);
      return entries.find((e) => baseName(e.normalizedName) === targetBase);
    },
    findByExtension(ext) {
      const suffix = ext.startsWith(".") ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
      return entries.filter((e) => e.normalizedName.endsWith(suffix));
    }
  };
}

// src/core/osz_importer.ts
var OszImportError = class extends Error {
  code;
  constructor(code, message) {
    super(message), this.code = code;
  }
};
function mimeFromFileName(name) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}
function uint8ToBase64(bytes) {
  let bin = "";
  const chunk = 32768;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    bin += String.fromCharCode(...slice);
  }
  return btoa(bin);
}
async function parseOszPackage(bytes, fileName, packId) {
  let archive;
  try {
    archive = readZipArchive(bytes);
  } catch (err) {
    throw new OszImportError("invalid_zip", err instanceof Error ? err.message : "Invalid .osz archive");
  }
  const osuEntries = archive.findByExtension(".osu");
  if (osuEntries.length === 0) {
    throw new OszImportError("no_osu_files", "No .osu beatmap files found inside .osz package");
  }
  const parsedSongs = [];
  const skippedDetails = [];
  for (const entry of osuEntries) {
    const text = await entry.readText();
    const res = parseOsuFile(text, {
      packId,
      fileName: entry.name
    });
    if (res.ok) {
      parsedSongs.push(res.song);
    } else {
      skippedDetails.push(`${res.versionName} (${res.reason === "not_4k" ? `${res.keyCount}K` : "non-mania"})`);
    }
  }
  if (parsedSongs.length === 0) {
    throw new OszImportError("no_4k_charts", `No 4K osu!mania charts found (skipped: ${skippedDetails.join(", ")})`);
  }
  const audioFiles = /* @__PURE__ */ new Map();
  const backgroundDataUrls = /* @__PURE__ */ new Map();
  const validSongs = [];
  for (const song of parsedSongs) {
    const audioName = song.audioFileName ?? "";
    const audioKey = audioName.toLowerCase();
    if (!audioFiles.has(audioKey)) {
      const audioEntry = audioName ? archive.findEntry(audioName) : void 0;
      if (audioEntry) {
        audioFiles.set(audioKey, await audioEntry.readBytes());
      } else {
        const fallback = archive.entries.find((e) => /\.(mp3|ogg|wav|m4a)$/i.test(e.normalizedName));
        if (fallback) {
          song.audioFileName = fallback.name;
          audioFiles.set(fallback.name.toLowerCase(), await fallback.readBytes());
        }
      }
    }
    const resolvedAudioKey = (song.audioFileName ?? "").toLowerCase();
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
    throw new OszImportError("missing_audio", "Audio file referenced by .osu chart could not be found in .osz");
  }
  validSongs.sort((a, b) => a.notes.length - b.notes.length || a.difficultyRating - b.difficultyRating);
  return {
    packId,
    fileName,
    songs: validSongs,
    audioFiles,
    backgroundDataUrls,
    skippedCount: skippedDetails.length,
    skippedDetails
  };
}

// src/songs/song_builder.ts
var SongChartBuilder = class {
  bp;
  bpm;
  beatMs;
  sixteenthMs;
  barMs;
  leadInMs;
  notes;
  leadEvents;
  bassEvents;
  padEvents;
  drumEvents;
  noteCounter;
  constructor(bp) {
    this.bp = bp;
    this.notes = [];
    this.leadEvents = [];
    this.bassEvents = [];
    this.padEvents = [];
    this.drumEvents = [];
    this.noteCounter = 0;
    this.bpm = bp.bpm;
    this.beatMs = 6e4 / bp.bpm;
    this.sixteenthMs = this.beatMs / 4;
    this.barMs = this.beatMs * 4;
    this.leadInMs = (bp.leadInBeats ?? 4) * this.beatMs;
  }
  /** Converts bar (0-indexed) and 16th-step (0..15) to song time in ms. */
  stepMs(bar, step16) {
    return Math.round(this.leadInMs + bar * this.barMs + step16 * this.sixteenthMs);
  }
  addPadChord(bar, midiChord, durationBeats = 4, velocity = 0.28) {
    const timeMs = this.stepMs(bar, 0);
    const durationMs = Math.round(durationBeats * this.beatMs);
    for (const midi of midiChord) {
      this.padEvents.push({
        timeMs,
        durationMs,
        midi,
        velocity
      });
    }
  }
  addLeadNote(bar, step16, midi, duration16ths, velocity = 0.52) {
    this.leadEvents.push({
      timeMs: this.stepMs(bar, step16),
      durationMs: Math.round(duration16ths * this.sixteenthMs * 0.92),
      midi,
      velocity
    });
  }
  addBassNote(bar, step16, midi, duration16ths, velocity = 0.56) {
    this.bassEvents.push({
      timeMs: this.stepMs(bar, step16),
      durationMs: Math.round(duration16ths * this.sixteenthMs * 0.9),
      midi,
      velocity
    });
  }
  addDrum(bar, step16, type, velocity = 0.7) {
    this.drumEvents.push({
      timeMs: this.stepMs(bar, step16),
      type,
      velocity
    });
  }
  addTap(bar, step16, lane, musicalAccent = 0.75) {
    const timeMs = this.stepMs(bar, step16);
    this.notes.push({
      id: `${this.bp.id}_orig_${++this.noteCounter}`,
      lane,
      timeMs,
      endMs: null,
      kind: "tap",
      source: "original",
      musicalAccent
    });
  }
  addHold(bar, step16, lane, duration16ths, musicalAccent = 0.85) {
    const timeMs = this.stepMs(bar, step16);
    const endMs = this.stepMs(bar, step16 + duration16ths);
    this.notes.push({
      id: `${this.bp.id}_orig_${++this.noteCounter}`,
      lane,
      timeMs,
      endMs,
      kind: "hold",
      source: "original",
      musicalAccent
    });
  }
  addChord(bar, step16, lanes, musicalAccent = 0.95) {
    for (const lane of lanes) {
      this.addTap(bar, step16, lane, musicalAccent);
    }
  }
  /** Helper: fills standard 4-on-the-floor or DnB drum groove for a bar. */
  addStandardDrums(bar, style) {
    if (style === "break") {
      this.addDrum(bar, 0, "hat", 0.35);
      this.addDrum(bar, 8, "hat", 0.35);
      return;
    }
    if (style === "four_on_floor") {
      for (const s of [
        0,
        4,
        8,
        12
      ]) {
        this.addDrum(bar, s, "kick", 0.82);
        this.addDrum(bar, s + 2, "hat", 0.45);
      }
      this.addDrum(bar, 4, "snare", 0.68);
      this.addDrum(bar, 12, "snare", 0.72);
    } else if (style === "halftime") {
      this.addDrum(bar, 0, "kick", 0.82);
      this.addDrum(bar, 8, "snare", 0.75);
      for (let s = 0; s < 16; s += 2) {
        this.addDrum(bar, s, "hat", s % 4 === 0 ? 0.48 : 0.32);
      }
    } else if (style === "dnb") {
      this.addDrum(bar, 0, "kick", 0.86);
      this.addDrum(bar, 10, "kick", 0.78);
      this.addDrum(bar, 4, "snare", 0.8);
      this.addDrum(bar, 12, "snare", 0.82);
      for (let s = 0; s < 16; s += 2) {
        this.addDrum(bar, s, "hat", s % 4 === 2 ? 0.5 : 0.36);
      }
    } else if (style === "buildup") {
      for (let s = 0; s < 16; s += 2) {
        this.addDrum(bar, s, "snare", 0.45 + s / 16 * 0.42);
      }
      this.addDrum(bar, 0, "kick", 0.76);
      this.addDrum(bar, 8, "kick", 0.8);
    }
  }
  build() {
    const seen = /* @__PURE__ */ new Set();
    const cleanNotes = this.notes.slice().sort((a, b) => a.timeMs - b.timeMs || a.lane - b.lane).filter((n) => {
      const key = `${n.lane}:${n.timeMs}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const totalSongMs = Math.round(this.leadInMs + this.bp.totalBars * this.barMs + this.beatMs * 4);
    const evalDiff = evaluateChartDifficulty(cleanNotes);
    return {
      id: this.bp.id,
      title: this.bp.title,
      subtitle: this.bp.subtitle,
      artist: this.bp.artist,
      bpm: this.bp.bpm,
      tempoMap: [
        {
          bar: 0,
          bpm: this.bp.bpm
        }
      ],
      timeSignature: [
        4,
        4
      ],
      difficulty: evalDiff.difficulty,
      starRating: evalDiff.starRating,
      overallDifficulty: evalDiff.overallDifficulty,
      difficultyRating: evalDiff.difficultyRating,
      durationMs: totalSongMs,
      accentColor: evalDiff.accentColor,
      sections: this.bp.sections,
      notes: cleanNotes,
      leadEvents: this.leadEvents.sort((a, b) => a.timeMs - b.timeMs),
      bassEvents: this.bassEvents.sort((a, b) => a.timeMs - b.timeMs),
      padEvents: this.padEvents.sort((a, b) => a.timeMs - b.timeMs),
      drumEvents: this.drumEvents.sort((a, b) => a.timeMs - b.timeMs),
      sourceType: "builtin",
      groupId: `builtin_${this.bp.id}`,
      versionName: `4K ${evalDiff.difficulty}`
    };
  }
};

// src/songs/clockwork_tempest.ts
function createClockworkTempest() {
  const bpm = 174;
  const totalBars = 46;
  const chords = [
    [
      48,
      51,
      55,
      60
    ],
    [
      56,
      60,
      63,
      68
    ],
    [
      51,
      55,
      58,
      63
    ],
    [
      58,
      62,
      65,
      70
    ]
  ];
  const bassRoots = [
    24,
    32,
    27,
    34
  ];
  const b = new SongChartBuilder({
    id: "clockwork_tempest",
    title: "Clockwork Tempest",
    subtitle: "Artcore DnB Finale",
    artist: "BattleRhythm SoundLab",
    bpm,
    difficulty: "Expert",
    difficultyRating: 9,
    accentColor: "#f43f5e",
    leadInBeats: 4,
    totalBars,
    chordProgression: chords,
    sections: [
      {
        name: "Pendulum",
        startBar: 0,
        endBar: 3,
        intensity: 0.55,
        subdivision: 8
      },
      {
        name: "Gearshift",
        startBar: 4,
        endBar: 13,
        intensity: 0.78,
        subdivision: 16
      },
      {
        name: "Tempest I",
        startBar: 14,
        endBar: 25,
        intensity: 0.96,
        subdivision: 16
      },
      {
        name: "Eye of Storm",
        startBar: 26,
        endBar: 29,
        intensity: 0.6,
        subdivision: 8
      },
      {
        name: "Tempest Finale",
        startBar: 30,
        endBar: 45,
        intensity: 1,
        subdivision: 16
      }
    ]
  });
  const arpNotes = [
    [
      72,
      75,
      79,
      84,
      79,
      75,
      74,
      79
    ],
    [
      68,
      72,
      75,
      80,
      75,
      72,
      75,
      79
    ],
    [
      75,
      79,
      82,
      87,
      82,
      79,
      75,
      74
    ],
    [
      70,
      74,
      77,
      82,
      77,
      74,
      77,
      82
    ]
  ];
  for (let bar = 0; bar < totalBars; bar++) {
    const chord = chords[bar % 4];
    const root = bassRoots[bar % 4];
    const arp = arpNotes[bar % 4];
    b.addPadChord(bar, chord, 4, bar >= 14 ? 0.3 : 0.22);
    b.addBassNote(bar, 0, root, 6, 0.58);
    b.addBassNote(bar, 6, root + 12, 4, 0.5);
    b.addBassNote(bar, 10, root, 4, 0.56);
    b.addBassNote(bar, 14, root + 7, 2, 0.52);
    if (bar < 4) {
      b.addStandardDrums(bar, "halftime");
    } else if (bar >= 26 && bar <= 28) {
      b.addStandardDrums(bar, "break");
    } else if (bar === 13 || bar === 29) {
      b.addStandardDrums(bar, "buildup");
    } else {
      b.addStandardDrums(bar, "dnb");
    }
    if (bar === 14 || bar === 30) {
      b.addDrum(bar, 0, "crash", 0.88);
    }
    if (bar >= 4 && !(bar >= 26 && bar <= 27)) {
      for (let i = 0; i < 8; i++) {
        b.addLeadNote(bar, i * 2, arp[i], 2, bar >= 14 ? 0.56 : 0.45);
      }
    }
    if (bar < 4) {
      b.addTap(bar, 0, bar % 4, 0.8);
      b.addTap(bar, 4, (bar + 2) % 4, 0.72);
      b.addTap(bar, 8, (bar + 1) % 4, 0.75);
      b.addTap(bar, 12, (bar + 3) % 4, 0.72);
    } else if (bar < 14) {
      const p = bar % 2 === 0 ? [
        0,
        2,
        1,
        3,
        2,
        0,
        1,
        3
      ] : [
        3,
        1,
        2,
        0,
        1,
        3,
        2,
        0
      ];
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
      b.addChord(bar, 0, bar % 2 === 0 ? [
        0,
        3
      ] : [
        1,
        2
      ], 0.96);
      const steps = [
        2,
        4,
        5,
        6,
        8,
        10,
        11,
        12,
        13,
        14,
        15
      ];
      const lanesA = [
        1,
        2,
        3,
        2,
        0,
        2,
        1,
        3,
        2,
        1,
        0
      ];
      const lanesB = [
        2,
        1,
        0,
        1,
        3,
        1,
        2,
        0,
        1,
        2,
        3
      ];
      const lanes = bar % 2 === 0 ? lanesA : lanesB;
      for (let i = 0; i < steps.length; i++) {
        b.addTap(bar, steps[i], lanes[i], steps[i] % 4 === 0 ? 0.88 : 0.74);
      }
    } else if (bar < 30) {
      if (bar < 29) {
        b.addHold(bar, 0, bar % 2 === 0 ? 0 : 2, 6, 0.85);
        b.addHold(bar, 8, bar % 2 === 0 ? 3 : 1, 6, 0.85);
      } else {
        for (let s = 0; s < 16; s += 2) {
          b.addTap(bar, s, s / 2 % 4, 0.82);
        }
        b.addTap(bar, 11, 2, 0.84);
        b.addTap(bar, 13, 1, 0.86);
        b.addTap(bar, 15, 3, 0.9);
      }
    } else {
      b.addChord(bar, 0, bar % 2 === 0 ? [
        0,
        2
      ] : [
        1,
        3
      ], 1);
      if (bar < 45) {
        const steps = [
          2,
          3,
          4,
          6,
          7,
          8,
          9,
          10,
          12,
          13,
          14,
          15
        ];
        const lanesA = [
          1,
          3,
          2,
          0,
          1,
          3,
          2,
          0,
          1,
          2,
          3,
          1
        ];
        const lanesB = [
          2,
          0,
          1,
          3,
          2,
          0,
          1,
          3,
          2,
          1,
          0,
          2
        ];
        const lanes = bar % 2 === 0 ? lanesA : lanesB;
        for (let i = 0; i < steps.length; i++) {
          b.addTap(bar, steps[i], lanes[i], steps[i] % 4 === 0 ? 0.9 : 0.75);
        }
      } else {
        b.addTap(bar, 2, 1, 0.8);
        b.addTap(bar, 4, 3, 0.85);
        b.addTap(bar, 6, 2, 0.82);
        b.addTap(bar, 8, 0, 0.88);
        b.addChord(bar, 12, [
          0,
          1,
          2,
          3
        ], 1);
      }
    }
  }
  return b.build();
}

// src/songs/cyber_overdrive.ts
function createCyberOverdrive() {
  const bpm = 152;
  const totalBars = 40;
  const chords = [
    [
      54,
      57,
      61,
      66
    ],
    [
      50,
      54,
      57,
      62
    ],
    [
      57,
      61,
      64,
      69
    ],
    [
      52,
      56,
      59,
      64
    ]
  ];
  const bassRoots = [
    30,
    26,
    33,
    28
  ];
  const b = new SongChartBuilder({
    id: "cyber_overdrive",
    title: "Cyber Overdrive",
    subtitle: "Hyper-Trance Protocol",
    artist: "BattleRhythm SoundLab",
    bpm,
    difficulty: "Hard",
    difficultyRating: 7,
    accentColor: "#a855f7",
    leadInBeats: 4,
    totalBars,
    chordProgression: chords,
    sections: [
      {
        name: "Boot Sequence",
        startBar: 0,
        endBar: 3,
        intensity: 0.5,
        subdivision: 8
      },
      {
        name: "Drive",
        startBar: 4,
        endBar: 11,
        intensity: 0.72,
        subdivision: 8
      },
      {
        name: "Overdrive I",
        startBar: 12,
        endBar: 21,
        intensity: 0.95,
        subdivision: 16
      },
      {
        name: "Coolant Break",
        startBar: 22,
        endBar: 25,
        intensity: 0.58,
        subdivision: 8
      },
      {
        name: "Maximum Core",
        startBar: 26,
        endBar: 39,
        intensity: 1,
        subdivision: 16
      }
    ]
  });
  const leadLines = [
    [
      78,
      81,
      85,
      81,
      78,
      81,
      85,
      88
    ],
    [
      74,
      78,
      81,
      78,
      74,
      78,
      81,
      86
    ],
    [
      81,
      85,
      88,
      85,
      81,
      85,
      88,
      93
    ],
    [
      76,
      80,
      83,
      80,
      76,
      80,
      83,
      88
    ]
  ];
  for (let bar = 0; bar < totalBars; bar++) {
    const chord = chords[bar % 4];
    const root = bassRoots[bar % 4];
    const line = leadLines[bar % 4];
    b.addPadChord(bar, chord, 4, bar >= 12 ? 0.3 : 0.22);
    for (let s = 0; s < 16; s += 2) {
      b.addBassNote(bar, s, s % 4 === 2 ? root + 12 : root, 2, bar < 4 ? 0.42 : 0.56);
    }
    if (bar < 4) {
      b.addStandardDrums(bar, "halftime");
    } else if (bar >= 22 && bar <= 24) {
      b.addStandardDrums(bar, "break");
    } else if (bar === 11 || bar === 25) {
      b.addStandardDrums(bar, "buildup");
    } else {
      b.addStandardDrums(bar, "four_on_floor");
    }
    if (bar === 12 || bar === 26) {
      b.addDrum(bar, 0, "crash", 0.85);
    }
    if (bar >= 4 && !(bar >= 22 && bar <= 23)) {
      for (let i = 0; i < 8; i++) {
        b.addLeadNote(bar, i * 2, line[i], 2, bar >= 12 ? 0.56 : 0.46);
      }
    }
    if (bar < 4) {
      b.addHold(bar, 0, bar % 2 === 0 ? 0 : 2, 4, 0.8);
      b.addTap(bar, 8, bar % 2 === 0 ? 1 : 3, 0.7);
      b.addTap(bar, 12, bar % 2 === 0 ? 3 : 0, 0.7);
    } else if (bar < 12) {
      const p = bar % 2 === 0 ? [
        0,
        2,
        1,
        3,
        0,
        2,
        3,
        1
      ] : [
        3,
        1,
        2,
        0,
        3,
        1,
        0,
        2
      ];
      for (let i = 0; i < 8; i++) {
        b.addTap(bar, i * 2, p[i], i % 4 === 0 ? 0.88 : 0.72);
      }
      if (bar % 2 === 1) {
        b.addTap(bar, 15, bar % 4 === 1 ? 0 : 3, 0.78);
      }
    } else if (bar < 22) {
      b.addChord(bar, 0, bar % 2 === 0 ? [
        0,
        3
      ] : [
        1,
        2
      ], 0.96);
      const seq = bar % 2 === 0 ? [
        1,
        2,
        3,
        2,
        1,
        0,
        2
      ] : [
        2,
        1,
        0,
        1,
        2,
        3,
        1
      ];
      for (let i = 1; i < 8; i++) {
        b.addTap(bar, i * 2, seq[i - 1], 0.76);
      }
      if (bar % 2 === 1) {
        b.addTap(bar, 5, 3, 0.8);
        b.addTap(bar, 7, 1, 0.8);
        b.addTap(bar, 13, 0, 0.82);
        b.addTap(bar, 15, 2, 0.82);
      }
    } else if (bar < 26) {
      if (bar < 25) {
        b.addHold(bar, 0, bar % 2 === 0 ? 0 : 1, 6, 0.85);
        b.addHold(bar, 8, bar % 2 === 0 ? 3 : 2, 6, 0.85);
      } else {
        for (let s = 0; s < 16; s += 2) {
          b.addTap(bar, s, s / 2 % 4, 0.8);
        }
        b.addTap(bar, 13, 2, 0.85);
        b.addTap(bar, 15, 3, 0.9);
      }
    } else {
      b.addChord(bar, 0, bar % 2 === 0 ? [
        0,
        2
      ] : [
        1,
        3
      ], 1);
      const runA = [
        1,
        3,
        2,
        0,
        1,
        2,
        3,
        1,
        0,
        2,
        1,
        3
      ];
      const runB = [
        2,
        0,
        1,
        3,
        2,
        1,
        0,
        2,
        3,
        1,
        2,
        0
      ];
      const run = bar % 2 === 0 ? runA : runB;
      const steps = [
        2,
        4,
        5,
        6,
        8,
        9,
        10,
        12,
        13,
        14,
        15
      ];
      for (let i = 0; i < steps.length; i++) {
        if (bar === 39 && steps[i] > 12) continue;
        b.addTap(bar, steps[i], run[i], steps[i] % 4 === 0 ? 0.9 : 0.74);
      }
      if (bar === 39) {
        b.addChord(bar, 14, [
          0,
          3
        ], 1);
      }
    }
  }
  return b.build();
}

// src/songs/neon_pulse.ts
function createNeonPulse() {
  const bpm = 128;
  const totalBars = 32;
  const chords = [
    [
      57,
      60,
      64,
      67
    ],
    [
      53,
      57,
      60,
      64
    ],
    [
      48,
      52,
      55,
      60
    ],
    [
      55,
      59,
      62,
      67
    ]
  ];
  const bassRoots = [
    33,
    29,
    36,
    31
  ];
  const b = new SongChartBuilder({
    id: "neon_pulse",
    title: "Neon Pulse",
    subtitle: "Synthwave Circuit",
    artist: "BattleRhythm SoundLab",
    bpm,
    difficulty: "Normal",
    difficultyRating: 4,
    accentColor: "#38bdf8",
    leadInBeats: 4,
    totalBars,
    chordProgression: chords,
    sections: [
      {
        name: "Intro",
        startBar: 0,
        endBar: 3,
        intensity: 0.45,
        subdivision: 8
      },
      {
        name: "Verse",
        startBar: 4,
        endBar: 11,
        intensity: 0.65,
        subdivision: 8
      },
      {
        name: "Chorus A",
        startBar: 12,
        endBar: 19,
        intensity: 0.92,
        subdivision: 16
      },
      {
        name: "Bridge",
        startBar: 20,
        endBar: 23,
        intensity: 0.55,
        subdivision: 8
      },
      {
        name: "Final Drop",
        startBar: 24,
        endBar: 31,
        intensity: 1,
        subdivision: 16
      }
    ]
  });
  const melodyPhrases = [
    [
      69,
      72,
      76,
      72,
      79,
      76,
      72,
      74
    ],
    [
      69,
      72,
      77,
      72,
      76,
      72,
      69,
      72
    ],
    [
      72,
      76,
      79,
      76,
      84,
      79,
      76,
      72
    ],
    [
      71,
      74,
      79,
      74,
      76,
      74,
      71,
      67
    ]
  ];
  for (let bar = 0; bar < totalBars; bar++) {
    const chord = chords[bar % 4];
    const root = bassRoots[bar % 4];
    const phrase = melodyPhrases[bar % 4];
    b.addPadChord(bar, chord, 4, bar >= 12 ? 0.3 : 0.22);
    if (bar < 4) {
      b.addBassNote(bar, 0, root, 6, 0.45);
      b.addBassNote(bar, 8, root + 12, 4, 0.4);
    } else {
      for (let s = 0; s < 16; s += 2) {
        const pitch = s % 4 === 2 ? root + 12 : root;
        b.addBassNote(bar, s, pitch, 2, 0.52);
      }
    }
    if (bar < 4) {
      b.addStandardDrums(bar, "halftime");
    } else if (bar >= 20 && bar <= 22) {
      b.addStandardDrums(bar, "break");
    } else if (bar === 23 || bar === 11) {
      b.addStandardDrums(bar, "buildup");
    } else {
      b.addStandardDrums(bar, "four_on_floor");
    }
    if (bar === 12 || bar === 24) {
      b.addDrum(bar, 0, "crash", 0.8);
    }
    if (bar >= 4 && !(bar >= 20 && bar <= 21)) {
      for (let i = 0; i < 8; i++) {
        b.addLeadNote(bar, i * 2, phrase[i], 2, bar >= 12 ? 0.55 : 0.44);
      }
    }
    if (bar < 4) {
      b.addHold(bar, 0, bar % 2 === 0 ? 0 : 3, 6, 0.8);
      b.addTap(bar, 8, bar % 2 === 0 ? 2 : 1, 0.7);
      b.addTap(bar, 12, bar % 2 === 0 ? 3 : 0, 0.7);
    } else if (bar < 12) {
      const lanes = bar % 2 === 0 ? [
        0,
        2,
        1,
        3,
        2,
        0,
        1,
        2
      ] : [
        3,
        1,
        2,
        0,
        1,
        3,
        2,
        1
      ];
      for (let i = 0; i < 8; i++) {
        if (bar === 11 && i >= 6) continue;
        b.addTap(bar, i * 2, lanes[i], i % 2 === 0 ? 0.85 : 0.65);
      }
      if (bar === 11) {
        b.addChord(bar, 12, [
          0,
          3
        ], 0.95);
        b.addChord(bar, 14, [
          1,
          2
        ], 0.95);
      }
    } else if (bar < 20) {
      const stair = bar % 2 === 0 ? [
        0,
        1,
        2,
        3,
        2,
        1,
        0,
        2
      ] : [
        3,
        2,
        1,
        0,
        1,
        2,
        3,
        1
      ];
      b.addChord(bar, 0, bar % 2 === 0 ? [
        0,
        2
      ] : [
        1,
        3
      ], 0.95);
      for (let i = 1; i < 8; i++) {
        b.addTap(bar, i * 2, stair[i], i === 4 ? 0.9 : 0.72);
      }
      if (bar % 4 === 3) {
        b.addTap(bar, 15, bar % 2 === 0 ? 3 : 0, 0.75);
      }
    } else if (bar < 24) {
      if (bar < 23) {
        b.addHold(bar, 0, bar % 2 === 0 ? 0 : 1, 6, 0.85);
        b.addHold(bar, 8, bar % 2 === 0 ? 3 : 2, 6, 0.85);
      } else {
        for (let s = 0; s < 16; s += 2) {
          b.addTap(bar, s, s / 2 % 4, 0.78);
        }
        b.addTap(bar, 15, 2, 0.85);
      }
    } else {
      const pat = bar % 2 === 0 ? [
        0,
        2,
        1,
        3,
        2,
        1,
        0,
        2
      ] : [
        3,
        1,
        2,
        0,
        1,
        2,
        3,
        1
      ];
      b.addChord(bar, 0, [
        0,
        3
      ], 1);
      for (let i = 1; i < 8; i++) {
        b.addTap(bar, i * 2, pat[i], i === 4 ? 0.9 : 0.75);
      }
      if (bar >= 26 && bar < 31) {
        b.addTap(bar, 7, pat[3] === 3 ? 2 : 3, 0.8);
        b.addTap(bar, 13, pat[6] === 0 ? 1 : 0, 0.8);
      }
      if (bar === 31) {
        b.addChord(bar, 12, [
          1,
          2
        ], 1);
      }
    }
  }
  return b.build();
}

// src/songs/index.ts
function deriveLightVariant(base) {
  const seenBuckets = /* @__PURE__ */ new Set();
  const lightNotes = [];
  const beatMs = 6e4 / base.bpm;
  const minGapMs = Math.max(270, beatMs * 0.85);
  let lastAcceptedMs = -9999;
  for (const n of base.notes) {
    const bucket = Math.round(n.timeMs / 10) * 10;
    if (seenBuckets.has(bucket)) continue;
    if (n.kind === "tap" && n.timeMs - lastAcceptedMs < minGapMs) {
      continue;
    }
    seenBuckets.add(bucket);
    lastAcceptedMs = n.timeMs;
    lightNotes.push({
      ...n,
      id: `${base.id}_light_${lightNotes.length + 1}`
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
    notes: lightNotes
  };
}
function deriveHeavyVariant(base) {
  const heavyNotes = base.notes.map((n, i) => ({
    ...n,
    id: `${base.id}_heavy_orig_${i + 1}`
  }));
  const beatMs = 6e4 / base.bpm;
  const eighthMs = Math.round(beatMs / 2);
  const sixteenthMs = Math.round(beatMs / 4);
  const occupied = new Set(heavyNotes.map((n) => `${n.lane}:${Math.round(n.timeMs / 12) * 12}`));
  const isLaneBlocked = (lane, tMs) => {
    for (const n of heavyNotes) {
      if (n.lane !== lane) continue;
      if (Math.abs(n.timeMs - tMs) < 115) return true;
      if (n.kind === "hold" && n.endMs !== null && tMs >= n.timeMs - 90 && tMs <= n.endMs + 90) {
        return true;
      }
    }
    return false;
  };
  let extraSeq = 0;
  const origLen = base.notes.length;
  for (let i = 0; i < origLen; i++) {
    const n = base.notes[i];
    if (n.kind === "hold") continue;
    if ((n.musicalAccent ?? 0) >= 0.78) {
      const oppLane = (n.lane + 2) % 4;
      const key = `${oppLane}:${Math.round(n.timeMs / 12) * 12}`;
      if (!occupied.has(key) && !isLaneBlocked(oppLane, n.timeMs)) {
        occupied.add(key);
        heavyNotes.push({
          id: `${base.id}_heavy_x_${++extraSeq}`,
          lane: oppLane,
          timeMs: n.timeMs,
          endMs: null,
          kind: "tap",
          source: "original",
          musicalAccent: 0.88
        });
      }
    }
    if (i + 1 < origLen) {
      const gap = base.notes[i + 1].timeMs - n.timeMs;
      const passStep = gap >= eighthMs * 1.4 ? eighthMs : gap >= sixteenthMs * 1.65 ? sixteenthMs : 0;
      if (passStep > 0) {
        const passTime = n.timeMs + passStep;
        const passLane = ((n.lane <= 1 ? 2 : 1) + extraSeq % 2) % 4;
        const key = `${passLane}:${Math.round(passTime / 12) * 12}`;
        if (!occupied.has(key) && !isLaneBlocked(passLane, passTime)) {
          occupied.add(key);
          heavyNotes.push({
            id: `${base.id}_heavy_x_${++extraSeq}`,
            lane: passLane,
            timeMs: passTime,
            endMs: null,
            kind: "tap",
            source: "original",
            musicalAccent: 0.72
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
    notes: heavyNotes
  };
}
var SONGS = [
  createNeonPulse(),
  createCyberOverdrive(),
  createClockworkTempest()
];
var BUILTIN_VARIANTS = SONGS.flatMap((base) => [
  deriveLightVariant(base),
  base,
  deriveHeavyVariant(base)
]);
var importedPacks = /* @__PURE__ */ new Map();
function getAllSongs() {
  const imported = [];
  for (const list of importedPacks.values()) {
    imported.push(...list);
  }
  return [
    ...BUILTIN_VARIANTS,
    ...imported
  ];
}
function getSongGroups() {
  const groupsMap = /* @__PURE__ */ new Map();
  for (const song of getAllSongs()) {
    const gid = song.groupId ?? song.packId ?? song.id;
    let grp = groupsMap.get(gid);
    if (!grp) {
      grp = {
        groupId: gid,
        title: song.title,
        artist: song.sourceType === "osu" ? song.artist : song.subtitle,
        creator: song.creator,
        sourceType: song.sourceType ?? "builtin",
        packId: song.packId,
        backgroundDataUrl: song.backgroundDataUrl,
        charts: []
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
function registerImportedPack(packId, songs) {
  importedPacks.set(packId, songs);
}
function unregisterImportedPack(packId) {
  importedPacks.delete(packId);
}
function getSongById(id) {
  const all = getAllSongs();
  const found = all.find((s) => s.id === id);
  if (!found) {
    return SONGS[0];
  }
  return found;
}
function pickMatchSong(p1PickId, p2PickId, seed) {
  const rng = new Mulberry32(seed);
  const pickedFrom = rng.next() < 0.5 ? 1 : 2;
  const chosenId = pickedFrom === 1 ? p1PickId : p2PickId;
  return {
    song: getSongById(chosenId),
    pickedFrom
  };
}

// src/web/audio_clock.ts
function computeClockSongTimeMs(ctxNowSec, anchorCtxSec, outputLatencySec, userOffsetMs, playbackRate) {
  const rate = clampPlaybackRate(playbackRate);
  const effectiveSec = ctxNowSec - anchorCtxSec - outputLatencySec - userOffsetMs / 1e3;
  return effectiveSec * 1e3 * rate;
}
function computeClockResumeParams(ctxNowSec, pausedAtSongMs, outputLatencySec, userOffsetMs, playbackRate) {
  const rate = clampPlaybackRate(playbackRate);
  const compRealSec = outputLatencySec + userOffsetMs / 1e3;
  const rawSongSec = pausedAtSongMs / 1e3 + compRealSec * rate;
  if (rawSongSec < 0) {
    const anchorCtxSec2 = ctxNowSec + Math.abs(rawSongSec) / rate;
    return {
      anchorCtxSec: anchorCtxSec2,
      startAtSec: anchorCtxSec2,
      bufferOffsetSec: 0
    };
  }
  const anchorCtxSec = ctxNowSec - rawSongSec / rate;
  return {
    anchorCtxSec,
    startAtSec: ctxNowSec,
    bufferOffsetSec: rawSongSec
  };
}
var AudioClock = class {
  ctx;
  source;
  gainNode;
  started;
  paused;
  /** AudioContext.currentTime when songTimeMs === 0 */
  anchorCtxTime;
  pausedAtSongMs;
  leadInMs;
  playbackRate;
  userOffsetMs;
  volume;
  muted;
  constructor(ctx, outputNode) {
    this.ctx = ctx;
    this.source = null;
    this.started = false;
    this.paused = false;
    this.anchorCtxTime = 0;
    this.pausedAtSongMs = 0;
    this.leadInMs = 2200;
    this.playbackRate = 1;
    this.userOffsetMs = 0;
    this.volume = 0.72;
    this.muted = false;
    this.gainNode = this.ctx.createGain();
    if (outputNode) {
      this.volume = 1;
    }
    this.gainNode.gain.value = this.volume;
    this.gainNode.connect(outputNode ?? this.ctx.destination);
  }
  getOutputLatencySec() {
    return this.ctx.outputLatency ?? 0;
  }
  getPlaybackRate() {
    return this.playbackRate;
  }
  setVolume(vol, muted = this.muted) {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    this.gainNode.gain.value = this.muted ? 0 : this.volume;
  }
  async start(songBuffer, leadInMs = 2200, playbackRate = 1) {
    this.stop();
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
    this.leadInMs = leadInMs;
    this.playbackRate = clampPlaybackRate(playbackRate);
    this.paused = false;
    this.started = true;
    const nowCtx = this.ctx.currentTime;
    const delaySec = leadInMs / 1e3;
    this.anchorCtxTime = nowCtx + delaySec;
    const src = this.ctx.createBufferSource();
    src.buffer = songBuffer;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.gainNode);
    src.start(this.anchorCtxTime);
    this.source = src;
  }
  pause() {
    if (!this.started || this.paused) return;
    this.pausedAtSongMs = this.getSongTimeMs();
    this.paused = true;
    this.stopSourceOnly();
  }
  resume(songBuffer) {
    if (!this.started || !this.paused) return;
    this.paused = false;
    const nowCtx = this.ctx.currentTime;
    const params = computeClockResumeParams(nowCtx, this.pausedAtSongMs, this.getOutputLatencySec(), this.userOffsetMs, this.playbackRate);
    this.anchorCtxTime = params.anchorCtxSec;
    const src = this.ctx.createBufferSource();
    src.buffer = songBuffer;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.gainNode);
    if (params.bufferOffsetSec > 0) {
      src.start(params.startAtSec, params.bufferOffsetSec);
    } else {
      src.start(params.startAtSec);
    }
    this.source = src;
  }
  stop() {
    this.started = false;
    this.paused = false;
    this.stopSourceOnly();
  }
  stopSourceOnly() {
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {
      }
      this.source = null;
    }
  }
  isPaused() {
    return this.paused;
  }
  getSongTimeMs() {
    if (!this.started) return -this.leadInMs * this.playbackRate;
    if (this.paused) return this.pausedAtSongMs;
    return computeClockSongTimeMs(this.ctx.currentTime, this.anchorCtxTime, this.getOutputLatencySec(), this.userOffsetMs, this.playbackRate);
  }
  /** Maps a DOM KeyboardEvent timestamp to accurate audio-clock song time. */
  eventToSongTimeMs(eventTimeStamp) {
    if (!this.started || this.paused) return this.getSongTimeMs();
    const ageMs = Math.max(0, Math.min(40, performance.now() - eventTimeStamp));
    return this.getSongTimeMs() - ageMs * this.playbackRate;
  }
};

// src/web/audio_mixer.ts
var AUDIO_PART_IDS = [
  "music",
  "hitsound",
  "combat",
  "metronome"
];
var AUDIO_CHANNEL_IDS = [
  "master",
  "music",
  "hitsound",
  "combat",
  "metronome"
];
var DEFAULT_VOLUME_SETTINGS = {
  master: 80,
  music: 85,
  hitsound: 100,
  combat: 85,
  metronome: 85,
  muted: {
    master: false,
    music: false,
    hitsound: false,
    combat: false,
    metronome: false
  }
};
var VOLUME_PRESETS = [
  {
    id: "balanced",
    parts: {
      music: 85,
      hitsound: 100,
      combat: 85,
      metronome: 85
    }
  },
  {
    id: "rhythm",
    parts: {
      music: 75,
      hitsound: 100,
      combat: 45,
      metronome: 95
    }
  },
  {
    id: "combat",
    parts: {
      music: 85,
      hitsound: 90,
      combat: 100,
      metronome: 80
    }
  },
  {
    id: "music",
    parts: {
      music: 100,
      hitsound: 55,
      combat: 50,
      metronome: 75
    }
  }
];
function clampVolumePercent(value, fallback) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return Math.round(Math.max(0, Math.min(100, fallback)));
  }
  return Math.round(Math.max(0, Math.min(100, value)));
}
function cloneVolumeSettings(v) {
  return {
    master: v.master,
    music: v.music,
    hitsound: v.hitsound,
    combat: v.combat,
    metronome: v.metronome,
    muted: {
      master: v.muted.master,
      music: v.muted.music,
      hitsound: v.muted.hitsound,
      combat: v.muted.combat,
      metronome: v.muted.metronome
    }
  };
}
function sanitizeVolumeSettings(raw, hitsoundEnabled) {
  const base = cloneVolumeSettings(DEFAULT_VOLUME_SETTINGS);
  const src = raw && typeof raw === "object" ? raw : null;
  if (src) {
    base.master = clampVolumePercent(src.master, DEFAULT_VOLUME_SETTINGS.master);
    base.music = clampVolumePercent(src.music, DEFAULT_VOLUME_SETTINGS.music);
    base.hitsound = clampVolumePercent(src.hitsound, DEFAULT_VOLUME_SETTINGS.hitsound);
    base.combat = clampVolumePercent(src.combat, DEFAULT_VOLUME_SETTINGS.combat);
    base.metronome = clampVolumePercent(src.metronome, DEFAULT_VOLUME_SETTINGS.metronome);
  }
  const rawMuted = src?.muted && typeof src.muted === "object" ? src.muted : null;
  if (rawMuted) {
    for (const ch of AUDIO_CHANNEL_IDS) {
      if (typeof rawMuted[ch] === "boolean") {
        base.muted[ch] = rawMuted[ch];
      }
    }
  }
  if (typeof hitsoundEnabled === "boolean") {
    const hasExplicitHitsoundMute = Boolean(rawMuted && typeof rawMuted.hitsound === "boolean");
    if (!hasExplicitHitsoundMute || hitsoundEnabled === false) {
      base.muted.hitsound = !hitsoundEnabled;
    }
  }
  return base;
}
function percentToGain(percent) {
  const p = clampVolumePercent(percent, 0);
  return p <= 0 ? 0 : Math.pow(p / 100, 1.5);
}
function computeChannelGain(settings2, channel) {
  if (settings2.muted[channel]) return 0;
  return percentToGain(settings2[channel]);
}
function computeEffectivePartGain(settings2, part) {
  return computeChannelGain(settings2, "master") * computeChannelGain(settings2, part);
}
function computeEffectivePartPercent(settings2, part) {
  if (settings2.muted.master || settings2.muted[part]) return 0;
  const master = clampVolumePercent(settings2.master, 0);
  const sub = clampVolumePercent(settings2[part], 0);
  return Math.round(master * sub / 100);
}
function isPartAudible(settings2, part) {
  return computeEffectivePartGain(settings2, part) > 0;
}
function setChannelVolume(current, channel, percent) {
  const next = cloneVolumeSettings(current);
  const clamped = clampVolumePercent(percent, current[channel]);
  next[channel] = clamped;
  if (clamped > 0 && next.muted[channel]) {
    next.muted[channel] = false;
  }
  return next;
}
function toggleChannelMute(current, channel, forced) {
  const next = cloneVolumeSettings(current);
  next.muted[channel] = forced ?? !current.muted[channel];
  return next;
}
function applyVolumePreset(current, presetId) {
  const preset = VOLUME_PRESETS.find((p) => p.id === presetId);
  if (!preset) return cloneVolumeSettings(current);
  const next = cloneVolumeSettings(current);
  for (const part of AUDIO_PART_IDS) {
    next[part] = preset.parts[part];
    next.muted[part] = false;
  }
  return next;
}
function matchesVolumePreset(settings2, presetId) {
  const preset = VOLUME_PRESETS.find((p) => p.id === presetId);
  if (!preset) return false;
  for (const part of AUDIO_PART_IDS) {
    if (settings2[part] !== preset.parts[part] || settings2.muted[part]) {
      return false;
    }
  }
  return true;
}
function inferSfxChannel(sfxName) {
  if (sfxName.startsWith("hit_") || sfxName === "tap" || sfxName === "junk_hit") {
    return "hitsound";
  }
  if (sfxName.startsWith("metro_")) {
    return "metronome";
  }
  if (sfxName === "preview_music") {
    return "music";
  }
  return "combat";
}
var AudioMixerBus = class {
  ctx;
  masterGain;
  partGains;
  lastSettings;
  constructor(ctx, initial = DEFAULT_VOLUME_SETTINGS) {
    this.ctx = ctx;
    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(this.ctx.destination);
    this.partGains = {
      music: this.ctx.createGain(),
      hitsound: this.ctx.createGain(),
      combat: this.ctx.createGain(),
      metronome: this.ctx.createGain()
    };
    for (const part of AUDIO_PART_IDS) {
      this.partGains[part].connect(this.masterGain);
    }
    this.lastSettings = cloneVolumeSettings(initial);
    this.applySettings(initial, true);
  }
  getNode(channel) {
    return channel === "master" ? this.masterGain : this.partGains[channel];
  }
  getMasterNode() {
    return this.masterGain;
  }
  getPartNode(part) {
    return this.partGains[part];
  }
  getSettings() {
    return cloneVolumeSettings(this.lastSettings);
  }
  isPartAudible(part) {
    return isPartAudible(this.lastSettings, part);
  }
  applySettings(next, immediate = false) {
    this.lastSettings = cloneVolumeSettings(next);
    const now = this.ctx.currentTime;
    const direct = immediate || this.ctx.state !== "running";
    this.setParam(this.masterGain.gain, computeChannelGain(next, "master"), now, direct);
    for (const part of AUDIO_PART_IDS) {
      this.setParam(this.partGains[part].gain, computeChannelGain(next, part), now, direct);
    }
  }
  setParam(param, target, now, direct) {
    if (direct || typeof param.setTargetAtTime !== "function") {
      if (typeof param.cancelScheduledValues === "function") {
        param.cancelScheduledValues(now);
      }
      param.value = target;
      return;
    }
    param.setTargetAtTime(target, now, 0.015);
  }
};

// src/web/visual_theme.ts
var MASTER_THEME_TOKENS = {
  fontUi: '"Avenir Next", "SF Pro Display", "Segoe UI", system-ui, -apple-system, sans-serif',
  fontMono: '"JetBrains Mono", "SF Mono", "Cascadia Mono", ui-monospace, monospace',
  colors: {
    bg: "#080b0f",
    top: "#101620",
    panel: "#131a26",
    panelRgba: "rgba(19, 26, 38, 0.94)",
    panelHi: "#1a2333",
    well: "#0b1018",
    laneBgHex: "#05070a",
    volt: "#d4ff33",
    voltInk: "#080b0f",
    voltBorder: "rgba(212, 255, 51, 0.58)",
    voltSoft: "rgba(212, 255, 51, 0.14)",
    border: "rgba(148, 163, 184, 0.30)",
    text: "#f8fafc",
    muted: "#96a4b8",
    blue1P: "#38bdf8",
    blue1PDeep: "#0ea5e9",
    blue1PRgb: "14, 165, 233",
    blue1PLightRgb: "56, 189, 248",
    red2P: "#ff3355",
    red2PDeep: "#f43f5e",
    red2PRgb: "244, 63, 94",
    red2PLightRgb: "255, 51, 85",
    junk: "#ff7a1a",
    cutoff: "#fbbf24"
  },
  arenaV3: {
    topBarH: 56,
    crestH: 24,
    towerWidthRatio: 0.19,
    towerMinW: 138,
    towerMaxW: 204,
    primaryHighwayMaxW: 324,
    secondaryHighwayMaxW: 248,
    youEdgeBaseAlpha: 0.35,
    rivalEdgeBaseAlpha: 0.155
  }
};
var DEFAULT_VISUAL_TUNING = {
  playerSide: "left",
  factionGradIntensity: 100,
  battleLayout: "v3_clash",
  noteSkin: "n1_prism",
  chamferPreset: "standard",
  highwayDimAlpha: 0.94,
  screenShakeIntensity: 100
};
function clamp7(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function sanitizeVisualTuning(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_VISUAL_TUNING
    };
  }
  const playerSide = raw.playerSide === "right" ? "right" : "left";
  const battleLayout = raw.battleLayout === "v0_classic" ? "v0_classic" : "v3_clash";
  const noteSkin = raw.noteSkin === "classic_bar" ? "classic_bar" : "n1_prism";
  const chamferPreset = raw.chamferPreset === "soft" || raw.chamferPreset === "sharp_rect" ? raw.chamferPreset : "standard";
  const gradRaw = typeof raw.factionGradIntensity === "number" && Number.isFinite(raw.factionGradIntensity) ? raw.factionGradIntensity : DEFAULT_VISUAL_TUNING.factionGradIntensity;
  const dimRaw = typeof raw.highwayDimAlpha === "number" && Number.isFinite(raw.highwayDimAlpha) ? raw.highwayDimAlpha : DEFAULT_VISUAL_TUNING.highwayDimAlpha;
  const shakeRaw = typeof raw.screenShakeIntensity === "number" && Number.isFinite(raw.screenShakeIntensity) ? raw.screenShakeIntensity : DEFAULT_VISUAL_TUNING.screenShakeIntensity;
  return {
    playerSide,
    factionGradIntensity: Math.round(clamp7(gradRaw, 0, 150)),
    battleLayout,
    noteSkin,
    chamferPreset,
    highwayDimAlpha: Math.round(clamp7(dimRaw, 0.7, 0.98) * 100) / 100,
    screenShakeIntensity: Math.round(clamp7(shakeRaw, 0, 150))
  };
}
function resolveChamferMetrics(preset) {
  switch (preset) {
    case "soft":
      return {
        panelCutPx: 8,
        btnCutPx: 6,
        bladeSkewDeg: -3.5,
        cutScale: 0.62
      };
    case "sharp_rect":
      return {
        panelCutPx: 0,
        btnCutPx: 0,
        bladeSkewDeg: 0,
        cutScale: 0
      };
    case "standard":
    default:
      return {
        panelCutPx: 13,
        btnCutPx: 10,
        bladeSkewDeg: -6,
        cutScale: 1
      };
  }
}
function getPlayerIndexForSide(side) {
  return side === "right" ? 1 : 0;
}
function applyVisualThemeToDocument(tuning, targetEl) {
  const docEl = typeof document !== "undefined" ? document.documentElement : null;
  if (!docEl) return;
  const chamfer = resolveChamferMetrics(tuning.chamferPreset);
  docEl.style.setProperty("--br-cut", `${chamfer.panelCutPx}px`);
  docEl.style.setProperty("--br-btn-cut", `${chamfer.btnCutPx}px`);
  docEl.style.setProperty("--br-blade-skew", `${chamfer.bladeSkewDeg}deg`);
  docEl.style.setProperty("--br-blade-unskew", `${-chamfer.bladeSkewDeg}deg`);
  docEl.style.setProperty("--br-grad-scale", (tuning.factionGradIntensity / 100).toFixed(2));
  docEl.style.setProperty("--br-lane-alpha", tuning.highwayDimAlpha.toFixed(2));
  const root = targetEl ?? document.getElementById("app") ?? docEl;
  root.setAttribute("data-player-side", tuning.playerSide);
  root.setAttribute("data-chamfer", tuning.chamferPreset);
}

// src/web/atomic_painters.ts
var C = MASTER_THEME_TOKENS.colors;
var KEY_LABELS = [
  "D",
  "F",
  "J",
  "K"
];
function drawDiamond(ctx, cx, cy, r, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}
function drawF1ArmorFrame(ctx, x, y, w, h, opts = {}) {
  const accent = opts.accent ?? C.volt;
  const border = opts.border ?? C.voltBorder;
  const fill = opts.fill ?? C.panelRgba;
  const rawCut = opts.cutPx ?? 13;
  const c = rawCut > 0 ? Math.min(rawCut, w * 0.16, h * 0.16) : 0;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = opts.lineWidth ?? 1.5;
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + 1);
  ctx.lineTo(x + Math.min(48, w * 0.36), y + 1);
  if (opts.reticles !== false) {
    ctx.moveTo(x - 4, y + 9);
    ctx.lineTo(x - 4, y - 4);
    ctx.lineTo(x + 9, y - 4);
    ctx.moveTo(x + w + 4, y + h - 9);
    ctx.lineTo(x + w + 4, y + h + 4);
    ctx.lineTo(x + w - 9, y + h + 4);
  }
  ctx.stroke();
  ctx.restore();
}
function drawF1SlantedGaugeCells(ctx, x, y, w, h, filled, total, baseCol, slantDir = 1, cutScale = 1) {
  ctx.save();
  const emptyCol = "rgba(148, 163, 184, 0.14)";
  const tilt = 2.2 * slantDir * cutScale;
  for (let i = 0; i < total; i++) {
    const isOn = i < filled;
    const col = isOn ? i >= 10 ? C.red2P : i >= 5 ? "#fb923c" : baseCol : emptyCol;
    const step = h / total;
    const cy = y + h - (i + 1) * step + 1.5;
    const ch = Math.max(3, step - 3);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x, cy + tilt);
    ctx.lineTo(x + w, cy - tilt);
    ctx.lineTo(x + w, cy + ch - tilt);
    ctx.lineTo(x, cy + ch + tilt);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
function drawAtomicHoldBody(ctx, skin, nx, nw, top, bot, isOuter, isJunk, isMini, isBroken = false) {
  const h = bot - top;
  if (h <= 2) return;
  const rimCol = isJunk ? "#fef08a" : isOuter ? "#e2e8f0" : "#7dd3fc";
  const fillAlpha = isJunk ? "rgba(255, 122, 26, 0.34)" : isOuter ? "rgba(248, 250, 252, 0.24)" : "rgba(56, 189, 248, 0.30)";
  const pad = isMini ? 2 : 5;
  const bx = nx + pad;
  const bw = Math.max(4, nw - pad * 2);
  ctx.save();
  if (isBroken) ctx.globalAlpha = 0.35;
  if (skin === "classic_bar") {
    ctx.fillStyle = fillAlpha;
    ctx.fillRect(bx, top, bw, h);
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = isMini ? 1 : 1.5;
    ctx.strokeRect(bx, top, bw, h);
    ctx.fillStyle = rimCol;
    ctx.fillRect(bx - 1, top - 2, bw + 2, 4);
    ctx.restore();
    return;
  }
  ctx.fillStyle = fillAlpha;
  ctx.fillRect(bx, top, bw, h);
  ctx.fillStyle = rimCol;
  ctx.fillRect(bx, top, 2.2, h);
  ctx.fillRect(bx + bw - 2.2, top, 2.2, h);
  if (!isMini && h > 16) {
    ctx.strokeStyle = rimCol;
    ctx.globalAlpha = isBroken ? 0.2 : 0.48;
    ctx.lineWidth = 1.25;
    for (let cy = top + 14; cy < bot - 10; cy += 18) {
      ctx.beginPath();
      ctx.moveTo(bx + 5, cy - 4);
      ctx.lineTo(bx + bw / 2, cy + 2);
      ctx.lineTo(bx + bw - 5, cy - 4);
      ctx.stroke();
    }
    ctx.globalAlpha = isBroken ? 0.35 : 1;
  }
  ctx.fillStyle = rimCol;
  drawDiamond(ctx, bx + bw / 2, top, isMini ? 3 : 5.5, true, false);
  ctx.restore();
}
function drawAtomicNoteHead(ctx, skin, nx, ny, nw, nh, isOuter, isJunk, isMini) {
  const y0 = ny - nh / 2;
  ctx.save();
  const g = ctx.createLinearGradient(nx, y0, nx, y0 + nh);
  if (isJunk) {
    g.addColorStop(0, "#ffb800");
    g.addColorStop(0.5, "#ff5c1a");
    g.addColorStop(1, "#991b1b");
  } else if (isOuter) {
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.55, "#e2e8f0");
    g.addColorStop(1, "#94a3b8");
  } else {
    g.addColorStop(0, "#bae6fd");
    g.addColorStop(0.5, "#38bdf8");
    g.addColorStop(1, "#0369a1");
  }
  if (skin === "classic_bar") {
    const r = Math.min(4, nh / 2);
    ctx.beginPath();
    ctx.moveTo(nx + r, y0);
    ctx.lineTo(nx + nw - r, y0);
    ctx.quadraticCurveTo(nx + nw, y0, nx + nw, y0 + r);
    ctx.lineTo(nx + nw, y0 + nh - r);
    ctx.quadraticCurveTo(nx + nw, y0 + nh, nx + nw - r, y0 + nh);
    ctx.lineTo(nx + r, y0 + nh);
    ctx.quadraticCurveTo(nx, y0 + nh, nx, y0 + nh - r);
    ctx.lineTo(nx, y0 + r);
    ctx.quadraticCurveTo(nx, y0, nx + r, y0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = isJunk ? "#fef08a" : isOuter ? "#ffffff" : "#e0f2fe";
    ctx.lineWidth = isMini ? 1 : 1.5;
    ctx.stroke();
    if (!isMini && isJunk) {
      ctx.fillStyle = "#450a0a";
      ctx.fillRect(nx + nw * 0.25, ny - 2, nw * 0.5, 4);
    }
    ctx.restore();
    return;
  }
  const cut = Math.min(nh * 0.42, nw * 0.16);
  ctx.beginPath();
  ctx.moveTo(nx + cut, y0);
  ctx.lineTo(nx + nw - cut, y0);
  ctx.lineTo(nx + nw, ny);
  ctx.lineTo(nx + nw - cut, y0 + nh);
  ctx.lineTo(nx + cut, y0 + nh);
  ctx.lineTo(nx, ny);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = isJunk ? "#fef08a" : isOuter ? "#ffffff" : "#e0f2fe";
  ctx.lineWidth = isMini ? 1 : 1.5;
  ctx.stroke();
  if (!isMini) {
    if (isJunk) {
      ctx.fillStyle = "#450a0a";
      ctx.fillRect(nx + nw * 0.24, ny - 2, nw * 0.18, 4);
      ctx.fillRect(nx + nw * 0.58, ny - 2, nw * 0.18, 4);
    } else {
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      ctx.fillRect(nx + cut + 4, y0 + 2.5, Math.max(4, nw - cut * 2 - 8), 3);
    }
  }
  ctx.restore();
}
function drawAtomicReceptors(ctx, skin, x, laneW, judgeY, nh, heldLanes, factionCol, isMini, upscroll, showKeycaps, laneCount = 4, keyLabels = KEY_LABELS) {
  ctx.save();
  const w = laneW * laneCount;
  ctx.fillStyle = "rgba(248, 250, 252, 0.58)";
  ctx.fillRect(x, judgeY - 1.5, w, 3);
  const isRed = factionCol === C.red2P;
  const heldFill = isRed ? "rgba(255, 51, 85, 0.44)" : "rgba(56, 189, 248, 0.44)";
  for (let l = 0; l < laneCount; l++) {
    const held = heldLanes[l] ?? false;
    const rx = x + l * laneW + (isMini ? 2 : 5);
    const rw = laneW - (isMini ? 4 : 10);
    const cx = x + l * laneW + laneW / 2;
    if (skin === "classic_bar") {
      const r = isMini ? 2 : 4;
      const y0 = judgeY - nh / 2;
      ctx.beginPath();
      ctx.moveTo(rx + r, y0);
      ctx.lineTo(rx + rw - r, y0);
      ctx.quadraticCurveTo(rx + rw, y0, rx + rw, y0 + r);
      ctx.lineTo(rx + rw, y0 + nh - r);
      ctx.quadraticCurveTo(rx + rw, y0 + nh, rx + rw - r, y0 + nh);
      ctx.lineTo(rx + r, y0 + nh);
      ctx.quadraticCurveTo(rx, y0 + nh, rx, y0 + nh - r);
      ctx.lineTo(rx, y0 + r);
      ctx.quadraticCurveTo(rx, y0, rx + r, y0);
      ctx.closePath();
    } else {
      const c = isMini ? 3 : 6;
      ctx.beginPath();
      ctx.moveTo(rx + c, judgeY - nh / 2);
      ctx.lineTo(rx + rw - c, judgeY - nh / 2);
      ctx.lineTo(rx + rw, judgeY);
      ctx.lineTo(rx + rw - c, judgeY + nh / 2);
      ctx.lineTo(rx + c, judgeY + nh / 2);
      ctx.lineTo(rx, judgeY);
      ctx.closePath();
    }
    ctx.fillStyle = held ? heldFill : "rgba(15, 23, 42, 0.78)";
    ctx.fill();
    ctx.strokeStyle = held ? C.volt : "rgba(148, 163, 184, 0.56)";
    ctx.lineWidth = held ? 2 : 1.4;
    ctx.stroke();
    if (!isMini && showKeycaps && l < keyLabels.length) {
      const label = keyLabels[l];
      const ky = upscroll ? judgeY - nh / 2 - 14 : judgeY + nh / 2 + 18;
      const fontSize = label.length >= 3 ? 9 : 11;
      ctx.font = `800 ${fontSize}px ${MASTER_THEME_TOKENS.fontMono}`;
      ctx.textAlign = "center";
      ctx.fillStyle = held ? C.volt : C.muted;
      ctx.fillText(label, cx, ky);
    }
  }
  ctx.restore();
}
function drawFactionStageBackdrop(ctx, w, h, opts) {
  const scale = opts.gradIntensity / 100;
  const isLeftYou = opts.playerSide === "left";
  const pulse = 0.5 + 0.5 * Math.sin(opts.timeMs * 42e-4);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  if (opts.backgroundImage && opts.backgroundImage.complete && opts.backgroundImage.naturalWidth > 0) {
    const iw = opts.backgroundImage.naturalWidth;
    const ih = opts.backgroundImage.naturalHeight;
    const imgScale = Math.max(w / iw, h / ih);
    const dw = iw * imgScale;
    const dh = ih * imgScale;
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.drawImage(opts.backgroundImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
    ctx.fillStyle = "rgba(8, 11, 15, 0.72)";
    ctx.fillRect(0, 0, w, h);
  }
  const ctr = ctx.createRadialGradient(w / 2, h * 0.5, 12, w / 2, h * 0.5, w * 0.28);
  ctr.addColorStop(0, "rgba(212, 255, 51, 0.055)");
  ctr.addColorStop(1, "rgba(212, 255, 51, 0)");
  ctx.fillStyle = ctr;
  ctx.fillRect(0, 0, w, h);
  if (scale > 0.01) {
    const blueBase = (isLeftYou ? MASTER_THEME_TOKENS.arenaV3.youEdgeBaseAlpha + (opts.p0AttackBank >= 6 ? 0.06 * pulse : 0.025 * pulse) : MASTER_THEME_TOKENS.arenaV3.rivalEdgeBaseAlpha) * scale;
    const blueSpan = isLeftYou ? w * 0.44 : w * 0.35;
    const lg = ctx.createLinearGradient(0, 0, blueSpan, 0);
    lg.addColorStop(0, `rgba(${C.blue1PRgb}, ${Math.min(0.62, blueBase)})`);
    lg.addColorStop(0.32, `rgba(${C.blue1PLightRgb}, ${Math.min(0.34, blueBase * 0.52)})`);
    lg.addColorStop(0.7, `rgba(${C.blue1PRgb}, ${Math.min(0.14, blueBase * 0.16)})`);
    lg.addColorStop(1, `rgba(${C.blue1PRgb}, 0)`);
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, blueSpan, h);
    if (isLeftYou) {
      const lRad = ctx.createRadialGradient(0, h * 0.54, 10, 0, h * 0.54, w * 0.36);
      lRad.addColorStop(0, `rgba(${C.blue1PLightRgb}, ${Math.min(0.45, 0.24 * scale)})`);
      lRad.addColorStop(1, `rgba(${C.blue1PLightRgb}, 0)`);
      ctx.fillStyle = lRad;
      ctx.fillRect(0, 0, w * 0.45, h);
    }
    const redBase = (!isLeftYou ? MASTER_THEME_TOKENS.arenaV3.youEdgeBaseAlpha + (opts.p1AttackBank >= 6 ? 0.06 * pulse : 0.025 * pulse) : MASTER_THEME_TOKENS.arenaV3.rivalEdgeBaseAlpha) * scale;
    const redSpan = !isLeftYou ? w * 0.44 : w * 0.35;
    const rg = ctx.createLinearGradient(w, 0, w - redSpan, 0);
    rg.addColorStop(0, `rgba(${C.red2PRgb}, ${Math.min(0.62, redBase)})`);
    rg.addColorStop(0.32, `rgba(${C.red2PLightRgb}, ${Math.min(0.34, redBase * 0.52)})`);
    rg.addColorStop(0.7, `rgba(${C.red2PRgb}, ${Math.min(0.14, redBase * 0.16)})`);
    rg.addColorStop(1, `rgba(${C.red2PRgb}, 0)`);
    ctx.fillStyle = rg;
    ctx.fillRect(w - redSpan, 0, redSpan, h);
    if (!isLeftYou) {
      const rRad = ctx.createRadialGradient(w, h * 0.54, 10, w, h * 0.54, w * 0.36);
      rRad.addColorStop(0, `rgba(${C.red2PLightRgb}, ${Math.min(0.45, 0.24 * scale)})`);
      rRad.addColorStop(1, `rgba(${C.red2PLightRgb}, 0)`);
      ctx.fillStyle = rRad;
      ctx.fillRect(w * 0.55, 0, w * 0.45, h);
    }
  }
  ctx.save();
  ctx.fillStyle = isLeftYou ? C.blue1P : "rgba(56, 189, 248, 0.35)";
  ctx.fillRect(0, opts.topBarH, isLeftYou ? 4.5 : 1.5, Math.max(0, h - opts.topBarH));
  ctx.fillStyle = !isLeftYou ? C.red2P : "rgba(255, 51, 85, 0.35)";
  const rightW = !isLeftYou ? 4.5 : 1.5;
  ctx.fillRect(w - rightW, opts.topBarH, rightW, Math.max(0, h - opts.topBarH));
  const bx = isLeftYou ? 10 : w - 10;
  const dir = isLeftYou ? 1 : -1;
  ctx.strokeStyle = isLeftYou ? C.blue1P : C.red2P;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx, opts.topBarH + 18);
  ctx.lineTo(bx, opts.topBarH + 8);
  ctx.lineTo(bx + 14 * dir, opts.topBarH + 8);
  ctx.moveTo(bx, h - 22);
  ctx.lineTo(bx, h - 12);
  ctx.lineTo(bx + 14 * dir, h - 12);
  ctx.stroke();
  ctx.restore();
}
function drawSoloStudioBackdrop(ctx, w, h, opts) {
  const scale = opts.gradIntensity / 100;
  const pulse = 0.5 + 0.5 * Math.sin(opts.timeMs * 32e-4);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  if (opts.backgroundImage && opts.backgroundImage.complete && opts.backgroundImage.naturalWidth > 0) {
    const iw = opts.backgroundImage.naturalWidth;
    const ih = opts.backgroundImage.naturalHeight;
    const imgScale = Math.max(w / iw, h / ih);
    const dw = iw * imgScale;
    const dh = ih * imgScale;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.drawImage(opts.backgroundImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
    ctx.fillStyle = "rgba(8, 11, 15, 0.72)";
    ctx.fillRect(0, 0, w, h);
  }
  const ctr = ctx.createRadialGradient(w / 2, h * 0.5, 24, w / 2, h * 0.5, Math.max(w * 0.34, 280));
  ctr.addColorStop(0, `rgba(${C.blue1PLightRgb}, ${(0.11 + 0.025 * pulse) * Math.min(1.3, scale || 0.6)})`);
  ctr.addColorStop(0.55, "rgba(212, 255, 51, 0.028)");
  ctr.addColorStop(1, "rgba(8, 11, 15, 0)");
  ctx.fillStyle = ctr;
  ctx.fillRect(0, 0, w, h);
  if (scale > 0.01) {
    const edgeAlpha = Math.min(0.32, 0.18 * scale);
    const span = w * 0.28;
    const lg = ctx.createLinearGradient(0, 0, span, 0);
    lg.addColorStop(0, `rgba(${C.blue1PRgb}, ${edgeAlpha})`);
    lg.addColorStop(1, `rgba(${C.blue1PRgb}, 0)`);
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, span, h);
    const rg = ctx.createLinearGradient(w, 0, w - span, 0);
    rg.addColorStop(0, `rgba(${C.blue1PRgb}, ${edgeAlpha})`);
    rg.addColorStop(1, `rgba(${C.blue1PRgb}, 0)`);
    ctx.fillStyle = rg;
    ctx.fillRect(w - span, 0, span, h);
  }
  ctx.save();
  ctx.fillStyle = "rgba(56, 189, 248, 0.65)";
  ctx.fillRect(0, opts.topBarH, 3, Math.max(0, h - opts.topBarH));
  ctx.fillRect(w - 3, opts.topBarH, 3, Math.max(0, h - opts.topBarH));
  ctx.strokeStyle = C.volt;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(10, opts.topBarH + 18);
  ctx.lineTo(10, opts.topBarH + 8);
  ctx.lineTo(24, opts.topBarH + 8);
  ctx.moveTo(w - 10, opts.topBarH + 18);
  ctx.lineTo(w - 10, opts.topBarH + 8);
  ctx.lineTo(w - 24, opts.topBarH + 8);
  ctx.stroke();
  ctx.restore();
}

// src/web/i18n.ts
var STORAGE_KEY = "battlerhythm_locale";
var EN = {
  // Header & Lobby
  brand_tag: "4K MANIA \xD7 JUNK BATTLE",
  hero_subtitle: "Play the chart. Charge AP with rhythmic Perfects. Cancel incoming garbage or unleash musical Junk spikes onto your rival's highway.",
  legend_lanes: "4K Lanes",
  legend_fire: "Cancel / Send Junk Burst",
  legend_debug: "Debug & Balance Sandbox",
  lobby_song_heading: "1. Select Your Song",
  lobby_lock_song: "Lock my pick (disable 50/50 Song Roulette with opponent)",
  lobby_roulette_default: "In 1v1 Battle, your pick and the opponent's pick enter a 50/50 Song Roulette.",
  lobby_settings_heading: "2. Match & Calibration Settings",
  opt_bot_diff: "Opponent Skill",
  bot_novice: "Novice Bot",
  bot_club: "Club Bot (Recommended)",
  bot_ace: "Ace Bot",
  bot_master: "Master Bot",
  opt_bot_strat: "Opponent Attack Strategy",
  strat_adaptive: "Adaptive",
  strat_burst: "Heavy Burst (11+ AP)",
  strat_dribble: "Fast Dribble (3 AP)",
  strat_defensive: "Defensive Counter",
  opt_scoring: "Scoring Model",
  score_leak_penalty: "C1: Junk Leak Penalty (Default)",
  score_pure_pressure: "A: Pure Pressure (Chart Only)",
  score_junk_bonus: "B: Junk Bonus (Experimental)",
  opt_fire: "Attack Dispatch Mode",
  fire_manual: "Manual (Attack Key)",
  fire_hybrid: "Hybrid (Auto-Cancel + Manual)",
  fire_auto_phrase: "Auto 4-Bar Phrase",
  opt_hit_fx: "Hit Visual Effects",
  fx_enhanced: "Enhanced (Sparks + Timing Bar)",
  fx_classic: "Classic (Minimalist Rollback)",
  opt_scroll: "Scroll Speed (Approach):",
  opt_scroll_panel: "Scroll Speed (Approach)",
  btn_open_scroll: "Open Scroll Speed Tuning",
  btn_pause_scroll: "Scroll Speed",
  scroll_summary_fmt: "{ms}ms \u2022 osu! ~{spd}",
  scroll_title: "Scroll Speed Adjustment",
  scroll_subtitle: "Tune note approach time (ms) and preview real-time 4K falling notes with {keys}.",
  scroll_current_label: "Current Approach Speed",
  scroll_osu_equiv: "osu!mania Speed \u2248 {spd}",
  scroll_tier_slow: "Slow",
  scroll_tier_standard: "Standard",
  scroll_tier_fast: "Fast",
  scroll_tier_hyper: "Hyper",
  scroll_step_title: "Approach Time (Smaller = Faster)",
  scroll_step_desc: "Controls how many milliseconds a note takes to travel across the highway (250..1200ms).",
  scroll_presets_title: "Quick Presets & Direction",
  scroll_btn_pause: "Pause Preview",
  scroll_btn_resume: "Resume Preview",
  opt_offset: "Audio Offset:",
  opt_calibration: "Delay Calibration (Input / Hitsound)",
  btn_open_calibration: "Open Calibration Window",
  btn_pause_calibration: "Delay Calibration",
  calib_title: "Delay & Sync Calibration",
  calib_subtitle: "Tap {keys} / {fire} or click the lane on the 120 BPM beat to inspect real-time latency.",
  calib_instant_label: "Live Tap Delay",
  calib_wait_tap: "Tap on beat...",
  calib_avg_label: "Average",
  calib_btn_apply: "Apply Average",
  calib_btn_start: "Start Beat",
  calib_btn_pause: "Pause Beat",
  calib_btn_reset: "Reset Stats",
  calib_btn_done: "Done",
  calib_input_title: "Input Delay (Audio Offset)",
  calib_input_desc: "Shift judgement timing relative to the music track (-300..+300ms).",
  calib_hitsound_title: "Hitsound Delay",
  calib_hitsound_desc: "Optional delay for key-tap hitsound playback (0..+200ms).",
  calib_hitsound_off_badge: "Hitsound OFF",
  calib_summary_fmt: "Input: {in}ms \u2022 Hitsound: {hs}",
  opt_hitsound: "Play Hitsounds (Key Tap & Junk Chime)",
  opt_upscroll: "Upscroll (notes rise bottom-to-top)",
  opt_watch: "Watch AI vs AI Demo Match",
  btn_start_battle: "START BATTLE",
  diff_Easy: "Easy",
  diff_Normal: "Normal",
  diff_Hard: "Hard",
  diff_Insane: "Insane",
  diff_Expert: "Expert",
  "diff_Expert+": "Expert+",
  song_notes_unit: "Notes",
  song_sec_unit: "s",
  roulette_locked: "Locked Song: {song}",
  roulette_picked: "Song Roulette: You picked {p1} | Opponent picked {p2} -> Selected: {selected} (P{from})",
  banner_locked: "LOCKED: {song}",
  banner_roulette_p1: "ROULETTE (YOUR PICK): {p1} vs {p2}",
  banner_roulette_p2: "ROULETTE (BOT PICK): {p1} vs {p2}",
  banner_replay: "REPLAY MODE",
  // Match Toolbar & Pause Modal
  btn_pause: "Pause (Esc)",
  btn_debug: "Debug (F2)",
  btn_hitsound_on: "Hitsound: ON",
  btn_hitsound_off: "Hitsound: OFF",
  btn_fx_enhanced: "FX: Enhanced",
  btn_fx_classic: "FX: Classic",
  btn_music_on: "Music: ON",
  btn_music_off: "Music: OFF",
  btn_exit: "Exit",
  pause_title: "Match Paused",
  btn_resume: "Resume",
  btn_restart: "Restart Match",
  btn_abort: "Return to Lobby",
  // Debug Panel
  dbg_title: "BALANCE & DEBUG SANDBOX (F2)",
  dbg_inject_skirmish: "+ Skirmish (4 AP)",
  dbg_inject_assault: "+ Assault (9 AP)",
  dbg_inject_overdrive: "+ Overdrive (14 AP)",
  dbg_watch_on: "Watch AI Play: ON",
  dbg_watch_off: "Watch AI Play: OFF",
  dbg_scoring_label: "Scoring:",
  dbg_fire_label: "Fire Mode:",
  dbg_fx_label: "Hit FX:",
  dbg_hitsound_label: "Hitsound:",
  // Canvas HUD
  hud_final_stretch: "FINAL STRETCH \u2014 ATTACKS LOCKED",
  hud_time_left: "Time Left: {sec}s   |   Attack Cutoff in {cut}s",
  hud_match_score: "MATCH SCORE",
  hud_vs: "vs",
  hud_orig_chart: "Original Chart: {val}%",
  hud_junk_leak: "Junk Leakage: -{val}%",
  hud_chart_combo: "CHART COMBO",
  hud_streak: "STREAK \u26A1",
  hud_local_nps: "Local NPS: {merged} (Base {base})",
  hud_junk_cleared: "Junk Cleared: {cleared}/{total}",
  hud_ap_sent_cancel: "AP Sent / Canceled: {sent} / {canceled}",
  hud_junk_active: "\u26A0 {count} JUNK IN HIGHWAY",
  hud_incoming: "INCOMING",
  hud_attack_ap: "ATTACK AP",
  hud_locked: "LOCKED",
  hud_space_cancel: "CANCEL!",
  hud_space_key: "[SPACE]",
  hud_build_ap: "BUILD AP",
  hud_tier_skirmish: "SKIRMISH",
  hud_tier_assault: "ASSAULT",
  hud_tier_overdrive: "OVERDRIVE",
  hud_opp_stats: "Chart {chart}% \u2022 Bank {bank}AP \u2022 Queue {queue}AP",
  hud_opp_defending: "DEFENDING YOUR JUNK ({count} ACTIVE)",
  hud_opp_combo_streak: "Combo {combo}  |  Streak {streak}\u26A1",
  hud_countdown_hint: "{lanes}  +  {fire} TO FIRE",
  hud_shield_cancel: "SHIELD -{amount} AP",
  hud_early: "EARLY",
  hud_late: "LATE",
  label_player1: "Player 1",
  label_autoplay_ai: "Auto-Play AI",
  label_replay_p1: "P1 (Replay)",
  label_replay_p2: "P2 (Replay)",
  // Results Screen
  res_victory: "VICTORY!",
  res_defeat: "DEFEAT",
  res_draw: "DRAW",
  res_reason_match_score: "Decided by Final Match Score",
  res_reason_ex_precision: "Tiebreak: Pure Perfect EX Precision",
  res_reason_attack_sent: "Tiebreak: Total Attack AP Sent",
  res_reason_timing_error: "Tiebreak: Mean Timing Precision",
  res_reason_draw: "Exact Match Draw",
  res_sub_meta: "{song} \u2022 {reason} \u2022 Audit Violations: {viol}",
  res_p1_you: "Player 1 (You)",
  res_p1_auto: "Player 1 (Auto-Play)",
  res_opponent: "Opponent ({name})",
  res_row_orig_score: "Original Chart Score",
  res_row_ex: "EX Precision (Pure)",
  res_row_leak: "Junk Leakage Penalty",
  res_row_orig_counts: "Original (PP / P / Gr / Gd / B / M)",
  res_row_junk_handled: "Junk Handled (Cleared / Total)",
  res_row_junk_miss: "Junk Misses",
  res_row_combo_streak: "Max Combo / Max Streak",
  res_row_ap_stats: "AP Generated / Sent / Canceled",
  res_row_peak_nps: "Peak Merged NPS",
  res_row_mean_err: "Mean Timing Error",
  btn_watch_replay: "Watch Deterministic Replay",
  btn_rematch: "Play Again",
  btn_back_lobby: "Change Song / Settings",
  // .osz Importer
  osz_drop_title: "Import osu! 4K Mania Beatmap (.osz)",
  osz_drop_hint: "Drag & drop .osz files here, or click to browse",
  osz_browse_btn: "Choose .osz File",
  osz_loading: 'Unpacking "{file}"...',
  osz_imported_ok: 'Imported {count} 4K chart(s) from "{file}"{skipped}',
  osz_imported_skipped: " (skipped {n} non-4K)",
  osz_err_invalid_zip: 'Could not read "{file}": invalid ZIP/.osz archive.',
  osz_err_no_osu: 'No .osu chart files found inside "{file}".',
  osz_err_no_4k: 'No 4K osu!mania charts found inside "{file}" (only Mode:3 CircleSize:4 supported).',
  osz_err_missing_audio: 'Audio file referenced in "{file}" is missing.',
  osz_err_audio_decode: "Failed to decode audio file for this osu! chart.",
  osz_badge: "OSU! 4K",
  osz_remove_title: "Remove imported .osz pack",
  // Tree UI Navigation & Common
  nav_back: "Back",
  nav_back_title: "Title Screen",
  badge_coming_soon: "Coming Soon",
  badge_active: "ACTIVE",
  badge_playable: "PLAYABLE NOW",
  badge_locked_phase1: "Coming Soon \xB7 Phase 1",
  badge_locked_phase2: "Coming Soon \xB7 Phase 2",
  badge_locked_phase3: "Coming Soon \xB7 Phase 3",
  badge_locked_phase5: "Coming Soon \xB7 Phase 5",
  badge_locked_phase7: "Coming Soon \xB7 Phase 7",
  // [0] Title Screen
  title_blue_sector: "1P BLUE SECTOR",
  title_red_sector: "2P RED SECTOR",
  title_enter_prompt: "Click Anywhere or Press Enter to Continue",
  title_audio_hint: "First interaction unlocks low-latency Web Audio",
  // [1] Main Menu (L3 Split-Blade)
  menu_heading: "Main Menu",
  menu_mp_title: "Multiplayer",
  menu_mp_desc: "Inspect the online battle tree: Free Battle (BO1), Ranked (BO3), and Private Rooms (6-digit code & .osz SHA-256 sync).",
  menu_mp_cta: "OPEN BRANCH",
  menu_sp_title: "Single Player",
  menu_sp_desc: "Play Pure Practice / Solo (0.75x\u20131.25x rates, PB tracking & hit-error histogram) or Simulated Battle (1v1 AI Bot, V3 Clash Stage).",
  menu_sp_cta: "ENTER SINGLE PLAYER",
  menu_settings_title: "Settings",
  menu_settings_desc: "Configure Master & Channel Volume, Scroll Speed, Custom 4K Keybinds, 120 BPM Delay Calibration, Visual Fine-Tuning, Language & Dev Sandbox.",
  menu_settings_cta: "CONFIGURE",
  // [1.1] Multiplayer
  mp_heading: "Multiplayer",
  mp_notice: "Online modes are scheduled for Phases 2\u20133. All unimplemented entries remain grayed out and locked.",
  mp_free_title: "Free Battle",
  mp_free_sub: "BO1 Quick Matchmaking",
  mp_free_desc: "Instant online 1v1 matchmaking with 50/50 Song Roulette on the V3 Left-Blue vs Right-Red stage.",
  mp_ranked_title: "Ranked Battle",
  mp_ranked_sub: "BO3 Competitive & Global Leaderboard",
  mp_ranked_desc: "Official C1 scoring with headless server replay verification (Verified \u2713) and live season RP ladder.",
  mp_room_title: "Private Room",
  mp_room_sub: "Create Room / 6-Digit Join / .osz SHA-256 Sync",
  mp_room_desc: "Host custom lobbies, pick 1P Blue or 2P Red slots, verify custom .osz hashes, and spectate matches.",
  // [1.2] Single Player
  sp_heading: "Single Player",
  sp_practice_title: "Practice / Solo",
  sp_practice_desc: "Pure chart practice without Junk interference, centered 4K lane, 0.75x\u20131.25x speed rates, personal bests, and hit-error histogram.",
  sp_practice_cta: "OPEN PRACTICE STUDIO",
  sp_sim_title: "Simulated Battle",
  sp_sim_desc: "Full 1v1 AI Bot battle core: grouped multi-diff song select, .osz import, 50/50 roulette, and V3 Red/Blue Clash Arena.",
  sp_sim_cta: "OPEN SONG SELECT",
  // [1.2.2] Simulated Battle Setup
  sim_heading: "Simulated Battle",
  opt_player_side: "Player Faction & Highway Side",
  side_left_1p: "1P Left (Blue \xB7 YOU)",
  side_right_2p: "2P Right (Red \xB7 YOU)",
  btn_more_settings: "Visual & System Settings",
  // [1.3] Settings (6 Categories + Live Visual Fine-Tuning)
  st_heading: "Settings",
  st_cat_gameplay: "Gameplay & Controls",
  st_cat_audio: "Audio & Calibration",
  st_cat_visual: "Visuals & FX",
  st_cat_lang: "Language & UI",
  st_cat_library: "Library & Data",
  st_cat_system: "System & Advanced",
  st_grad_intensity: "Red / Blue Edge Gradient Intensity",
  st_grad_desc: "Tune the Left-Blue (1P) and Right-Red (2P) ambient edge wash (0%\u2013150%).",
  st_shake_intensity: "Attack Impact & Screen Shake",
  st_shake_desc: "Tune Tetris-style collision knockback and stage micro-vibration (0%\u2013150%).",
  st_battle_layout: "Battle Arena Layout",
  st_battle_layout_desc: "Switch between the finalized V3 Central Clash Tower and classic single-focus V0 layout.",
  st_layout_v3: "V3 Central Clash Tower (Master Default)",
  st_layout_v0: "V0 Classic Single-Focus",
  st_note_skin: "4K Note & Receptor Style",
  st_note_skin_desc: "Switch between N1 Prism Crystal geometry and Classic Bar fallback.",
  st_skin_n1: "N1 Prism Crystal (Master Default)",
  st_skin_classic: "Classic Beveled Bar",
  st_chamfer_preset: "Armor Chamfer & Blade Skew",
  st_chamfer_desc: "Adjust F1 corner bevel size and L3 menu blade angle globally.",
  st_chamfer_standard: "Standard 45\xB0 Chamfer (100%)",
  st_chamfer_soft: "Subtle Chamfer (60%)",
  st_chamfer_sharp: "Square Orthogonal (0%)",
  st_reset_visual: "Reset to Master Visual Defaults",
  st_dev_mode: "Developer Mode (F2 Debug Sandbox)",
  st_dev_desc: "Show the F2 live balance & Junk injection sandbox during Simulated Battle.",
  opt_keybinds: "Custom Keybinds (4K + Attack)",
  btn_open_keybinds: "Configure Keybinds",
  btn_pause_keybinds: "Custom Keybinds",
  keybinds_title: "Custom Keybinds",
  keybinds_subtitle: "Click Record on any lane or the Attack key, then press a key to bind. Press Esc to cancel recording.",
  keybinds_lane_label: "LANE {n}",
  keybinds_fire_label: "ATTACK / CANCEL",
  keybinds_btn_record: "Record",
  keybinds_btn_recording: "Listening...",
  keybinds_press_any: "PRESS",
  keybinds_presets_label: "Presets",
  keybinds_btn_reset: "Reset Defaults",
  keybinds_status_idle: "Tap your 4 lane keys or Attack key to test.",
  keybinds_status_listening: "Recording Lane {n} \u2014 press any key (Esc to cancel).",
  keybinds_status_listening_fire: "Recording Attack / Cancel key \u2014 press any key (Esc to cancel).",
  keybinds_status_bound: "Lane {n} bound to [{key}].",
  keybinds_status_bound_fire: "Attack / Cancel key bound to [{key}].",
  keybinds_status_swapped: "Lane {n} bound to [{key}] (swapped with Lane {other}).",
  keybinds_status_swapped_with_fire: "Lane {n} bound to [{key}] (swapped with Attack key).",
  keybinds_status_fire_swapped_lane: "Attack / Cancel key bound to [{key}] (swapped with Lane {other}).",
  keybinds_status_rejected_system: "System or function keys cannot be bound. Choose another key.",
  keybinds_status_cancelled: "Key recording cancelled.",
  keybinds_status_preset: "Applied {preset} layout preset.",
  keybinds_status_reset: "Restored default D \xB7 F \xB7 J \xB7 K + SPACE layout.",
  vol_master_title: "Master Volume",
  vol_master_desc: "Global output volume for all game audio (0%\u2013100%).",
  vol_mixer_title: "Channel Volume Mixer",
  vol_mixer_desc: "Fine-tune Music, Hitsounds, Combat SFX, and Metronome independently.",
  btn_open_volume: "Fine-Tune Channels",
  btn_pause_volume: "Volume Mixer",
  vol_modal_title: "Audio Volume Mixer",
  vol_modal_subtitle: "Adjust Master level and fine-tune each audio channel. Click Test to preview any part.",
  vol_section_parts: "CHANNEL PARTS",
  vol_ch_master: "Master Volume",
  vol_ch_master_desc: "Scales all channels proportionally.",
  vol_ch_music: "Music (BGM)",
  vol_ch_music_desc: "Built-in tracks and imported .osz song audio.",
  vol_ch_hitsound: "Hitsounds",
  vol_ch_hitsound_desc: "Key tap clicks, hold releases, and Junk defuse chimes.",
  vol_ch_combat: "Combat SFX",
  vol_ch_combat_desc: 'Attack launches, "KA-LA!" impacts, shield parries, and Junk drops.',
  vol_ch_metronome: "Metronome (Calibration)",
  vol_ch_metronome_desc: "120 BPM woodblock beat ticks in Delay Calibration.",
  vol_btn_test: "Test",
  vol_btn_mute_aria: "Toggle mute for {channel}",
  vol_muted_badge: "MUTE",
  vol_presets_label: "Mix Presets",
  vol_preset_balanced: "Balanced",
  vol_preset_rhythm: "Rhythm",
  vol_preset_combat: "Clash",
  vol_preset_music: "Music",
  vol_btn_reset: "Reset Defaults",
  vol_summary_parts: "Music {music} \xB7 Hit {hit} \xB7 SFX {sfx} \xB7 Metro {metro}",
  vol_summary_lobby: "Master {master} \xB7 Music {music}",
  vol_status_idle: "Changes apply live in real time and save automatically.",
  vol_status_master_muted: "Master is muted \u2014 unmute Master to hear audio output.",
  vol_status_tested: "Previewed {channel} ({pct}%).",
  vol_status_tested_silent: "{channel} is muted or at 0% (effective 0%).",
  vol_status_preset: "Applied {preset} mix preset.",
  vol_status_reset: "Restored default volume mix (Master 80%).",
  st_locked_osz_mgr: "Local .osz Cache Manager",
  st_locked_osz_mgr_desc: "Inspect IndexedDB storage quota and batch-manage imported packs.",
  st_locked_replays: "Local Scores & Replay Library",
  st_locked_replays_desc: "Export or import deterministic Replay JSON files.",
  st_locked_desktop_songs: "Desktop osu! Songs/ Directory Scan",
  st_locked_desktop_songs_desc: "Auto-index local osu! Songs folders on Desktop builds.",
  st_locked_oauth: "Account Sync (Discord / Google)",
  st_locked_oauth_desc: "Cross-device settings, ranked history, and player profile card.",
  st_locked_credits: "Music Credits & Privacy Notice",
  st_locked_credits_desc: "Built-in soundtrack licenses and open-source attributions.",
  // V3 HUD & Dual-Faction Results
  hud_you: "YOU",
  hud_rival: "RIVAL",
  hud_score_delta: "SCORE DELTA",
  res_blue_1p: "1P \xB7 BLUE SECTOR",
  res_red_2p: "2P \xB7 RED SECTOR",
  // [1.2.1] Practice / Solo Studio, Song Preview, PB & Error Histogram
  practice_heading: "Practice / Solo",
  practice_settings_heading: "2. Practice Studio & Speed Rate",
  practice_pb_heading: "Personal Best",
  practice_pb_empty: "No record yet at {rate}\xD7 \u2014 complete a run to set your benchmark.",
  practice_pb_other_rate: "Best on another rate: {grade} \xB7 {acc}% ({rate}\xD7)",
  practice_rate_legend: "Playback Speed Rate (0.75\xD7 \u2013 1.25\xD7)",
  practice_rate_meta: "{rate}\xD7 \xB7 {bpm} BPM \xB7 {dur}",
  practice_opt_watch: "Auto-Play Chart Preview (Watch AI \xB7 does not save PB)",
  practice_quick_restart_hint: "Press ~ (Backquote) anytime during Solo Practice for instant Quick Restart.",
  btn_start_practice: "START PRACTICE",
  btn_quick_restart: "Restart (~)",
  song_preview_play_aria: "Preview song highlight",
  song_preview_stop_aria: "Stop song preview",
  song_preview_playing: "PREVIEW",
  hud_solo_badge: "SOLO PRACTICE",
  hud_solo_autoplay: "AUTO-PLAY",
  hud_solo_replay: "SOLO REPLAY",
  hud_solo_countdown_hint: "4K: {lanes}   \xB7   RESTART: {restart}",
  hud_solo_accuracy: "ACCURACY",
  hud_solo_combo: "COMBO / MAX",
  hud_solo_pb: "PERSONAL BEST",
  hud_solo_first_run: "FIRST RUN",
  hud_solo_ex: "EX PRECISION",
  hud_solo_mean: "MEAN OFFSET",
  hud_solo_ur: "UNSTABLE RATE",
  hud_solo_nps: "LOCAL NPS",
  hud_solo_controls: "CONTROLS",
  res_solo_complete: "PRACTICE COMPLETE",
  res_solo_autoplay: "AUTO-PLAY PREVIEW",
  res_solo_replay: "SOLO REPLAY COMPLETE",
  res_solo_new_best: "NEW PERSONAL BEST!",
  res_solo_pb_delta: "{delta} vs PB ({pb}%)",
  res_solo_first_pb: "First Benchmark Saved",
  res_solo_not_saved: "Preview / Replay \u2014 PB unchanged",
  res_solo_sub: "{song}  \xB7  \u2605 {stars} {diff}  \xB7  OD {od}  \xB7  {rate}\xD7 ({bpm} BPM)",
  res_lamp_AP: "ALL PERFECT",
  res_lamp_FC: "FULL COMBO",
  res_lamp_CLEAR: "CLEAR",
  res_solo_perf_title: "Performance & Judgement",
  res_solo_hist_title: "Hit Error Distribution",
  res_hist_early: "EARLY",
  res_hist_late: "LATE",
  res_hist_mean_prefix: "MEAN",
  res_hist_no_data: "No non-miss hits recorded.",
  res_hist_caption: "Mean {mean}, Unstable Rate {ur}, Early {early}% / Late {late}% ({n} hits).",
  res_hist_stat_mean: "Mean Offset",
  res_hist_stat_ur: "Unstable Rate (UR)",
  res_hist_stat_split: "Early / Late",
  res_hist_suggest_btn: "Apply Suggested Offset ({cur} \u2192 {next})",
  res_hist_suggest_applied: "Input Offset updated to {next}!",
  res_hist_open_calib: "Open Offset Calibration",
  btn_retry_practice: "Retry Practice",
  btn_back_practice: "Back to Practice"
};
var ZH_TW = {
  brand_tag: "4K MANIA \xD7 JUNK \u653B\u9632\u5C0D\u6230",
  hero_subtitle: "\u6F14\u594F\u539F\u59CB\u8B5C\u9762\uFF0C\u4EE5\u7CBE\u6E96 Perfect \u7D2F\u7A4D\u653B\u64CA\u8CC7\u6E90\u3002\u6309 Space \u62B5\u92B7\u4F86\u8972\u5783\u573E\uFF0C\u6216\u767C\u52D5\u5177\u97F3\u6A02\u6027\u7684 Junk \u7206\u767C\u5E72\u64FE\u5C0D\u624B\u8ECC\u9053\u3002",
  legend_lanes: "\u56DB\u8ECC\u6309\u9375",
  legend_fire: "\u62B5\u92B7 / \u767C\u52D5 Junk \u7206\u767C",
  legend_debug: "\u5373\u6642\u9664\u932F\u8207\u5E73\u8861\u6C99\u76D2",
  lobby_song_heading: "1. \u9078\u64C7\u66F2\u76EE",
  lobby_lock_song: "\u9396\u5B9A\u6211\u7684\u9078\u66F2\uFF08\u505C\u7528\u8207\u5C0D\u624B 50/50 \u96A8\u6A5F\u62BD\u66F2\uFF09",
  lobby_roulette_default: "1v1 \u5C0D\u6230\u4E2D\uFF0C\u4F60\u7684\u9078\u66F2\u8207\u5C0D\u624B\u9078\u66F2\u5C07\u9032\u884C 50/50 \u62BD\u7C64\u6C7A\u5B9A\u672C\u5834\u66F2\u76EE\u3002",
  lobby_settings_heading: "2. \u5C0D\u6230\u8207\u5224\u5B9A\u6821\u6E96\u8A2D\u5B9A",
  opt_bot_diff: "\u5C0D\u624B AI \u5F37\u5EA6",
  bot_novice: "\u65B0\u624B Novice Bot",
  bot_club: "\u9032\u968E Club Bot\uFF08\u63A8\u85A6\uFF09",
  bot_ace: "\u9AD8\u624B Ace Bot",
  bot_master: "\u5927\u5E2B Master Bot",
  opt_bot_strat: "\u5C0D\u624B\u653B\u64CA\u7B56\u7565",
  strat_adaptive: "\u81EA\u9069\u61C9\uFF08Adaptive\uFF09",
  strat_burst: "\u84C4\u529B\u5927\u7206\u767C\uFF0811+ AP\uFF09",
  strat_dribble: "\u9AD8\u983B\u5FEB\u653B\uFF083 AP\uFF09",
  strat_defensive: "\u9632\u5B88\u53CD\u64CA\u578B",
  opt_scoring: "\u8A08\u5206\u6A21\u578B",
  score_leak_penalty: "C1\uFF1AJunk \u6F0F\u63A5\u6263\u5206\uFF08\u9810\u8A2D\uFF09",
  score_pure_pressure: "A\uFF1A\u7D14\u5E72\u64FE\u58D3\u529B\uFF08\u53EA\u7B97\u539F\u8B5C\uFF09",
  score_junk_bonus: "B\uFF1AJunk \u52A0\u5206\uFF08\u5BE6\u9A57\u6027\u5C0D\u7167\uFF09",
  opt_fire: "\u653B\u64CA\u767C\u52D5\u6A21\u5F0F",
  fire_manual: "\u624B\u52D5\u767C\u52D5\uFF08\u653B\u64CA\u9375\uFF09",
  fire_hybrid: "\u6DF7\u5408\u6A21\u5F0F\uFF08\u81E8\u8FD1\u81EA\u52D5\u62B5\u92B7\uFF0B\u624B\u52D5\uFF09",
  fire_auto_phrase: "\u6BCF 4 \u5C0F\u7BC0\u81EA\u52D5\u767C\u52D5",
  opt_hit_fx: "\u6253\u64CA\u8996\u89BA\u7279\u6548",
  fx_enhanced: "\u65B0\u7248\u7279\u6548\uFF08\u7206\u9583\uFF0B\u706B\u82B1\uFF0B\u8AA4\u5DEE\u689D\uFF09",
  fx_classic: "\u820A\u7248\u6975\u7C21\uFF08\u4E00\u9375\u56DE\u9000\uFF09",
  opt_scroll: "\u4E0B\u843D\u901F\u5EA6\uFF08\u6372\u52D5\u6642\u9593\uFF09\uFF1A",
  opt_scroll_panel: "\u4E0B\u843D\u901F\u5EA6\uFF08\u6372\u52D5\u6642\u9593\uFF09",
  btn_open_scroll: "\u958B\u555F\u4E0B\u843D\u901F\u5EA6\u8ABF\u6574\u8996\u7A97",
  btn_pause_scroll: "\u8ABF\u6574\u4E0B\u843D\u901F\u5EA6",
  scroll_summary_fmt: "{ms}ms \uFF5C osu! \u7D04 {spd}",
  scroll_title: "\u4E0B\u843D\u901F\u5EA6\u8ABF\u6574",
  scroll_subtitle: "\u5FAE\u8ABF\u97F3\u7B26\u6372\u52D5\u6642\u9593\uFF08ms\uFF09\uFF0C\u4E26\u53EF\u4F7F\u7528 {keys} \u65BC\u5DE6\u5074 4K \u9810\u89BD\u8ECC\u9053\u5373\u6642\u8A66\u770B\u3002",
  scroll_current_label: "\u76EE\u524D\u6372\u52D5\u6642\u9593",
  scroll_osu_equiv: "\u7D04\u7576 osu!mania \u901F\u5EA6\uFF1A{spd}",
  scroll_tier_slow: "\u504F\u6162 Slow",
  scroll_tier_standard: "\u6A19\u6E96 Standard",
  scroll_tier_fast: "\u5FEB\u901F Fast",
  scroll_tier_hyper: "\u6975\u901F Hyper",
  scroll_step_title: "\u6372\u52D5\u6642\u9593\uFF08\u6578\u503C\u8D8A\u5C0F\u4E0B\u843D\u8D8A\u5FEB\uFF09",
  scroll_step_desc: "\u6C7A\u5B9A\u97F3\u7B26\u5F9E\u8ECC\u9053\u9802\u7AEF\u79FB\u52D5\u5230\u5224\u5B9A\u7DDA\u7684\u6BEB\u79D2\u6578\uFF08250..1200ms\uFF09\u3002",
  scroll_presets_title: "\u5E38\u7528\u9810\u8A2D\u503C\u8207\u6372\u52D5\u65B9\u5411",
  scroll_btn_pause: "\u66AB\u505C\u9810\u89BD",
  scroll_btn_resume: "\u7E7C\u7E8C\u9810\u89BD",
  opt_offset: "\u97F3\u8A0A\u504F\u79FB\uFF08Offset\uFF09\uFF1A",
  opt_calibration: "\u5EF6\u9072\u6821\u6E96\uFF08\u8F38\u5165 / \u6253\u64CA\u97F3\uFF09",
  btn_open_calibration: "\u958B\u555F\u5EF6\u9072\u6821\u6E96\u8996\u7A97",
  btn_pause_calibration: "\u5EF6\u9072\u6821\u6E96\uFF08Offset\uFF09",
  calib_title: "\u5EF6\u9072\u8207\u540C\u6B65\u6821\u6E96",
  calib_subtitle: "\u8DDF\u96A8 120 BPM \u5B9A\u62CD\u6309 {keys} / {fire} \u6216\u9EDE\u64CA\u8ECC\u9053\u8A66\u6253\uFF0C\u5373\u6642\u6E2C\u91CF\u6572\u64CA\u5EF6\u9072\u3002",
  calib_instant_label: "\u5373\u6642\u8A66\u6253\u5EF6\u9072",
  calib_wait_tap: "\u8ACB\u8DDF\u62CD\u8A66\u6253...",
  calib_avg_label: "\u5E73\u5747\u8AA4\u5DEE",
  calib_btn_apply: "\u5957\u7528\u5E73\u5747\u503C",
  calib_btn_start: "\u958B\u59CB\u5B9A\u62CD",
  calib_btn_pause: "\u66AB\u505C\u5B9A\u62CD",
  calib_btn_reset: "\u91CD\u7F6E\u7D71\u8A08",
  calib_btn_done: "\u5B8C\u6210\u8A2D\u5B9A",
  calib_input_title: "\u8F38\u5165\u5EF6\u9072\uFF08\u5224\u5B9A / \u97F3\u6A02\u504F\u79FB\uFF09",
  calib_input_desc: "\u5FAE\u8ABF\u5224\u5B9A\u57FA\u6E96\u76F8\u5C0D\u65BC\u97F3\u6A02\u7684\u6642\u9593\u8EF8\uFF08-300..+300ms\uFF09\u3002",
  calib_hitsound_title: "\u6253\u64CA\u97F3\u5EF6\u9072",
  calib_hitsound_desc: "\u984D\u5916\u8ABF\u6574\u6309\u9375\u6253\u64CA\u97F3\u7684\u64AD\u653E\u5EF6\u9072\uFF080..+200ms\uFF0C\u95DC\u9589\u6253\u64CA\u97F3\u6642\u9396\u5B9A\uFF09\u3002",
  calib_hitsound_off_badge: "\u6253\u64CA\u97F3\u5DF2\u95DC\u9589",
  calib_summary_fmt: "\u8F38\u5165: {in}ms \uFF5C \u6253\u64CA\u97F3: {hs}",
  opt_hitsound: "\u958B\u555F\u6253\u64CA\u97F3\uFF08\u6309\u9375\u6572\u64CA / Junk \u6E05\u8106\u63D0\u793A\u97F3\uFF09",
  opt_upscroll: "\u7531\u4E0B\u5F80\u4E0A\u6372\u52D5\uFF08Upscroll\uFF09",
  opt_watch: "AI vs AI \u81EA\u52D5\u89C0\u6230\u6A21\u5F0F",
  btn_start_battle: "\u958B\u59CB\u5C0D\u6230",
  diff_Easy: "\u7C21\u55AE Easy",
  diff_Normal: "\u666E\u901A Normal",
  diff_Hard: "\u56F0\u96E3 Hard",
  diff_Insane: "\u760B\u72C2 Insane",
  diff_Expert: "\u5C08\u5BB6 Expert",
  "diff_Expert+": "\u8D85\u7D55 Expert+",
  song_notes_unit: "\u97F3\u7B26",
  song_sec_unit: "\u79D2",
  roulette_locked: "\u5DF2\u9396\u5B9A\u66F2\u76EE\uFF1A{song}",
  roulette_picked: "\u96A8\u6A5F\u62BD\u66F2\uFF1A\u4F60\u9078 {p1} \uFF5C \u5C0D\u624B\u9078 {p2} \u2192 \u672C\u5834\u66F2\u76EE\uFF1A{selected}\uFF08P{from}\uFF09",
  banner_locked: "\u9396\u5B9A\u66F2\u76EE\uFF1A{song}",
  banner_roulette_p1: "\u62BD\u66F2\u7D50\u679C\uFF08\u4F60\u7684\u9078\u66F2\uFF09\uFF1A{p1} vs {p2}",
  banner_roulette_p2: "\u62BD\u66F2\u7D50\u679C\uFF08\u5C0D\u624B\u9078\u66F2\uFF09\uFF1A{p1} vs {p2}",
  banner_replay: "\u56DE\u653E\u6A21\u5F0F REPLAY",
  btn_pause: "\u66AB\u505C (Esc)",
  btn_debug: "\u9664\u932F\u6C99\u76D2 (F2)",
  btn_hitsound_on: "\u6253\u64CA\u97F3: \u958B",
  btn_hitsound_off: "\u6253\u64CA\u97F3: \u95DC",
  btn_fx_enhanced: "\u7279\u6548: \u65B0\u7248",
  btn_fx_classic: "\u7279\u6548: \u820A\u7248",
  btn_music_on: "\u97F3\u6A02: \u958B",
  btn_music_off: "\u97F3\u6A02: \u95DC",
  btn_exit: "\u96E2\u958B",
  pause_title: "\u5C0D\u6230\u5DF2\u66AB\u505C",
  btn_resume: "\u7E7C\u7E8C\u904A\u6232",
  btn_restart: "\u91CD\u65B0\u958B\u59CB\u672C\u66F2",
  btn_abort: "\u8FD4\u56DE\u5927\u5EF3",
  dbg_title: "\u5E73\u8861\u8207\u9664\u932F\u6C99\u76D2 (F2)",
  dbg_inject_skirmish: "+ \u7A81\u8972 (4 AP)",
  dbg_inject_assault: "+ \u5F37\u8972 (9 AP)",
  dbg_inject_overdrive: "+ \u8D85\u8F09 (14 AP)",
  dbg_watch_on: "AI \u4EE3\u6253\u89C0\u6230: \u958B",
  dbg_watch_off: "AI \u4EE3\u6253\u89C0\u6230: \u95DC",
  dbg_scoring_label: "\u8A08\u5206\u6A21\u578B\uFF1A",
  dbg_fire_label: "\u767C\u52D5\u6A21\u5F0F\uFF1A",
  dbg_fx_label: "\u6253\u64CA\u7279\u6548\uFF1A",
  dbg_hitsound_label: "\u6253\u64CA\u97F3\uFF1A",
  hud_final_stretch: "\u66F2\u672B\u885D\u523A \u2014 \u653B\u64CA\u767C\u9001\u5DF2\u9396\u5B9A",
  hud_time_left: "\u5269\u9918\u6642\u9593\uFF1A{sec}s   \uFF5C   \u653B\u64CA\u622A\u6B62\u5012\u6578\uFF1A{cut}s",
  hud_match_score: "\u5C0D\u6230\u7E3D\u5206",
  hud_vs: "vs",
  hud_orig_chart: "\u539F\u8B5C\u6E96\u78BA\u7387\uFF1A{val}%",
  hud_junk_leak: "Junk \u6F0F\u63A5\u61F2\u7F70\uFF1A-{val}%",
  hud_chart_combo: "\u539F\u8B5C COMBO",
  hud_streak: "PERFECT \u9023\u6BB5 \u26A1",
  hud_local_nps: "\u5C40\u90E8\u5BC6\u5EA6\uFF1A{merged} NPS\uFF08\u539F\u8B5C {base}\uFF09",
  hud_junk_cleared: "\u5DF2\u6E05\u9664 Junk\uFF1A{cleared}/{total}",
  hud_ap_sent_cancel: "\u5DF2\u767C\u9001 / \u62B5\u92B7\uFF1A{sent} / {canceled} AP",
  hud_junk_active: "\u26A0 \u8ECC\u9053\u4E2D\u6709 {count} \u9846 JUNK",
  hud_incoming: "\u4F86\u8972\u5783\u573E",
  hud_attack_ap: "\u653B\u64CA\u8CC7\u6E90",
  hud_locked: "\u5DF2\u9396\u5B9A",
  hud_space_cancel: "\u62B5\u92B7\uFF01",
  hud_space_key: "[SPACE]",
  hud_build_ap: "\u7D2F\u7A4D AP",
  hud_tier_skirmish: "\u7A81\u8972",
  hud_tier_assault: "\u5F37\u8972",
  hud_tier_overdrive: "\u8D85\u8F09",
  hud_opp_stats: "\u539F\u8B5C {chart}% \u2022 \u8CC7\u6E90 {bank}AP \u2022 \u5783\u573E\u689D {queue}AP",
  hud_opp_defending: "\u5C0D\u624B\u6B63\u5728\u61C9\u5C0D\u4F60\u7684 JUNK\uFF08{count} \u9846\uFF09",
  hud_opp_combo_streak: "Combo {combo}  \uFF5C  \u9023\u6BB5 {streak}\u26A1",
  hud_countdown_hint: "{lanes} \u6F14\u594F  \uFF0B  {fire} \u767C\u52D5\u653B\u9632",
  hud_shield_cancel: "\u8B77\u76FE\u62B5\u92B7 -{amount} AP",
  hud_early: "\u65E9 EARLY",
  hud_late: "\u665A LATE",
  label_player1: "\u73A9\u5BB6 1",
  label_autoplay_ai: "AI \u81EA\u52D5\u4EE3\u6253",
  label_replay_p1: "P1\uFF08\u56DE\u653E\uFF09",
  label_replay_p2: "P2\uFF08\u56DE\u653E\uFF09",
  res_victory: "\u52DD\u5229\uFF01",
  res_defeat: "\u6230\u6557",
  res_draw: "\u5E73\u624B",
  res_reason_match_score: "\u4F9D\u6700\u7D42\u5C0D\u6230\u7E3D\u5206\u5224\u5B9A\u52DD\u8CA0",
  res_reason_ex_precision: "\u540C\u5206\u6C7A\u52DD\uFF1APure Perfect \u7CBE\u6E96\u5EA6\u8F03\u9AD8",
  res_reason_attack_sent: "\u540C\u5206\u6C7A\u52DD\uFF1A\u7D2F\u8A08\u767C\u52D5\u653B\u64CA AP \u8F03\u591A",
  res_reason_timing_error: "\u540C\u5206\u6C7A\u52DD\uFF1A\u5E73\u5747\u6642\u9593\u8AA4\u5DEE\u8F03\u4F4E",
  res_reason_draw: "\u5B8C\u5168\u5E73\u624B",
  res_sub_meta: "{song} \u2022 {reason} \u2022 \u8B5C\u9762\u5BE9\u8A08\u9055\u898F\u6578\uFF1A{viol}",
  res_p1_you: "\u73A9\u5BB6 1\uFF08\u4F60\uFF09",
  res_p1_auto: "\u73A9\u5BB6 1\uFF08AI \u4EE3\u6253\uFF09",
  res_opponent: "\u5C0D\u624B\uFF08{name}\uFF09",
  res_row_orig_score: "\u539F\u8B5C\u9762\u6E96\u78BA\u7387",
  res_row_ex: "EX \u7CBE\u6E96\u7387\uFF08Pure Perfect\uFF09",
  res_row_leak: "Junk \u6F0F\u63A5\u6263\u5206",
  res_row_orig_counts: "\u539F\u8B5C\u5224\u5B9A (PP / P / Gr / Gd / B / M)",
  res_row_junk_handled: "Junk \u8655\u7406\u6578 (\u6210\u529F / \u7E3D\u8A08)",
  res_row_junk_miss: "Junk \u5931\u8AA4\u6578",
  res_row_combo_streak: "\u6700\u5927\u539F\u8B5C Combo / \u6700\u5927\u5C0D\u6230\u9023\u6BB5",
  res_row_ap_stats: "\u7522\u751F / \u767C\u9001 / \u62B5\u92B7 AP",
  res_row_peak_nps: "\u5408\u4F75\u8B5C\u9762\u5CF0\u503C\u5BC6\u5EA6",
  res_row_mean_err: "\u5E73\u5747\u6572\u64CA\u8AA4\u5DEE",
  btn_watch_replay: "\u89C0\u770B\u78BA\u5B9A\u6027\u91CD\u64AD",
  btn_rematch: "\u518D\u6230\u4E00\u5C40",
  btn_back_lobby: "\u66F4\u63DB\u66F2\u76EE / \u8A2D\u5B9A",
  osz_drop_title: "\u532F\u5165 osu! 4K Mania \u8B5C\u9762\u5305\uFF08.osz\uFF09",
  osz_drop_hint: "\u62D6\u66F3 .osz \u6A94\u6848\u5230\u6B64\u8655\uFF0C\u6216\u9EDE\u64CA\u9078\u64C7\u6A94\u6848\u5373\u53EF\u76F4\u63A5\u904A\u73A9",
  osz_browse_btn: "\u9078\u64C7 .osz \u6A94\u6848",
  osz_loading: "\u6B63\u5728\u89E3\u6790\u300C{file}\u300D...",
  osz_imported_ok: "\u5DF2\u5F9E\u300C{file}\u300D\u532F\u5165 {count} \u5F35 4K \u8B5C\u9762{skipped}",
  osz_imported_skipped: "\uFF08\u7565\u904E {n} \u5F35\u975E 4K \u8B5C\u9762\uFF09",
  osz_err_invalid_zip: "\u7121\u6CD5\u8B80\u53D6\u300C{file}\u300D\uFF1A\u9019\u4E0D\u662F\u6709\u6548\u7684 ZIP/.osz \u58D3\u7E2E\u6A94\u3002",
  osz_err_no_osu: "\u300C{file}\u300D\u5167\u627E\u4E0D\u5230\u4EFB\u4F55 .osu \u8B5C\u9762\u6A94\u3002",
  osz_err_no_4k: "\u300C{file}\u300D\u5167\u6C92\u6709 4K osu!mania \u8B5C\u9762\uFF08\u50C5\u652F\u63F4 Mode:3 \u4E14 CircleSize:4\uFF09\u3002",
  osz_err_missing_audio: "\u627E\u4E0D\u5230\u300C{file}\u300D\u8B5C\u9762\u5C0D\u61C9\u7684\u97F3\u8A0A\u6A94\u3002",
  osz_err_audio_decode: "\u7121\u6CD5\u89E3\u78BC\u6B64 osu! \u8B5C\u9762\u7684\u97F3\u6A02\u6A94\u6848\u3002",
  osz_badge: "OSU! 4K",
  osz_remove_title: "\u79FB\u9664\u6B64\u532F\u5165\u7684 .osz \u66F2\u5305",
  nav_back: "\u8FD4\u56DE\u4E0A\u4E00\u5C64",
  nav_back_title: "\u8FD4\u56DE\u6A19\u984C\u9801",
  badge_coming_soon: "\u5373\u5C07\u63A8\u51FA",
  badge_active: "\u5DF2\u555F\u7528",
  badge_playable: "\u76EE\u524D\u53EF\u7528",
  badge_locked_phase1: "\u5373\u5C07\u63A8\u51FA \xB7 \u968E\u6BB5 1",
  badge_locked_phase2: "\u5373\u5C07\u63A8\u51FA \xB7 \u968E\u6BB5 2",
  badge_locked_phase3: "\u5373\u5C07\u63A8\u51FA \xB7 \u968E\u6BB5 3",
  badge_locked_phase5: "\u5373\u5C07\u63A8\u51FA \xB7 \u968E\u6BB5 5",
  badge_locked_phase7: "\u5373\u5C07\u63A8\u51FA \xB7 \u968E\u6BB5 7",
  title_blue_sector: "1P \u85CD\u65B9\u6230\u5340",
  title_red_sector: "2P \u7D05\u65B9\u6230\u5340",
  title_enter_prompt: "\u9EDE\u64CA\u4EFB\u610F\u8655\u6216\u6309 Enter \u9032\u5165\u4E3B\u9801\u9762",
  title_audio_hint: "\u9996\u6B21\u4E92\u52D5\u5C07\u81EA\u52D5\u89E3\u9396\u4F4E\u5EF6\u9072 Web Audio \u97F3\u8A0A\u5F15\u64CE",
  menu_heading: "\u4E3B\u9801\u9762",
  menu_mp_title: "\u591A\u4EBA\u806F\u6A5F",
  menu_mp_desc: "\u6AA2\u8996\u5B8C\u6574\u9023\u7DDA\u5C0D\u6230\u6A39\u72C0\u5206\u652F\uFF1A\u81EA\u7531\u5C0D\u6230\uFF08BO1\uFF09\u3001\u5929\u68AF\u5C0D\u6230\uFF08BO3 \u6392\u4F4D\uFF09\u8207\u79C1\u4EBA\u623F\u9593\uFF086 \u78BC\u52A0\u5165\uFF0F.osz \u96DC\u6E4A\u6821\u9A57\uFF09\u3002",
  menu_mp_cta: "\u6AA2\u8996\u591A\u4EBA\u5206\u652F",
  menu_sp_title: "\u55AE\u4EBA\u6A21\u5F0F",
  menu_sp_desc: "\u81EA\u7531\u5207\u63DB\u4E00\u822C\u7DF4\u7FD2\uFF08\u7D14\u6253\u8B5C\u30010.75\xD7\u20131.25\xD7 \u8B8A\u901F\u3001\u6700\u4F73\u6210\u7E3E\u8207\u8AA4\u5DEE\u76F4\u65B9\u5716\uFF09\u8207\u6A21\u64EC\u5C0D\u6230\uFF081v1 AI Bot\u3001V3 \u5C0D\u649E\u821E\u53F0\uFF09\u3002",
  menu_sp_cta: "\u9032\u5165\u55AE\u4EBA\u6A21\u5F0F",
  menu_settings_title: "\u8A2D\u5B9A",
  menu_settings_desc: "\u8ABF\u6574\u4E3B\u97F3\u91CF\u8207\u7D30\u90E8\u8072\u9053\u6DF7\u97F3\u3001\u4E0B\u843D\u901F\u5EA6\u3001\u81EA\u8A02 4K \u6309\u9375\u3001120 BPM \u5EF6\u9072\u6821\u6E96\u3001\u8996\u89BA\u5FAE\u8ABF\u3001\u8A9E\u7CFB\u8207 F2 \u958B\u767C\u8005\u6C99\u76D2\u3002",
  menu_settings_cta: "\u958B\u555F\u7CFB\u7D71\u8A2D\u5B9A",
  mp_heading: "\u591A\u4EBA\u806F\u6A5F",
  mp_notice: "\u7DDA\u4E0A\u5C0D\u6230\u6A21\u5F0F\u898F\u5283\u65BC\u968E\u6BB5 2\u20133 \u958B\u653E\uFF1B\u6240\u6709\u5C1A\u672A\u5BE6\u4F5C\u4E4B\u5B50\u9805\u76EE\u4F9D\u898F\u7BC4\u7D71\u4E00\u7070\u5316\u4E26\u7981\u6B62\u9EDE\u64CA\u3002",
  mp_free_title: "\u81EA\u7531\u5C0D\u6230",
  mp_free_sub: "BO1 \u5FEB\u901F\u914D\u5C0D",
  mp_free_desc: "\u5373\u6642\u7DDA\u4E0A 1v1 \u5FEB\u901F\u914D\u5C0D\uFF0C\u96D9\u65B9\u5404\u9078\u66F2\u76EE\u9032\u5165 50/50 \u8F2A\u76E4\uFF0C\u65BC V3 \u5DE6\u85CD 1P / \u53F3\u7D05 2P \u821E\u53F0\u4EA4\u92D2\u3002",
  mp_ranked_title: "\u5929\u68AF\u5C0D\u6230",
  mp_ranked_sub: "BO3 \u6392\u4F4D\u8CFD \uFF0B \u5168\u7403\u6392\u884C\u699C",
  mp_ranked_desc: "\u9396\u5B9A\u5B98\u65B9 C1 \u8A08\u5206\u6A21\u578B\u8207\u4F3A\u670D\u5668\u7121\u982D\u91CD\u6F14\u9A57\u8B49\uFF08Verified \u2713\uFF09\uFF0C\u7D50\u7B97\u5373\u6642\u66F4\u65B0\u5929\u68AF RP \u8207\u8CFD\u5B63\u6BB5\u4F4D\u3002",
  mp_room_title: "\u79C1\u4EBA\u623F\u9593",
  mp_room_sub: "\u5EFA\u7ACB\u623F\u9593 / 6 \u78BC\u52A0\u5165 / .osz SHA-256 \u6821\u9A57",
  mp_room_desc: "\u81EA\u8A02\u623F\u4E3B\u898F\u5247\u3001\u623F\u5167\u6307\u5B9A 1P \u85CD\u65B9\u6216 2P \u7D05\u65B9\u5E2D\u4F4D\u3001\u96D9\u65B9 .osz \u8B5C\u9762\u96DC\u6E4A\u6821\u9A57\u8207\u89C0\u6230\u5E2D\u652F\u63F4\u3002",
  sp_heading: "\u55AE\u4EBA\u6A21\u5F0F",
  sp_practice_title: "\u4E00\u822C\u7DF4\u7FD2",
  sp_practice_desc: "\u7D14\u6253\u8B5C\u7121 Junk \u5E72\u64FE\u30014K \u4E3B\u8ECC\u9053\u7F6E\u4E2D\u653E\u5927\u3001\u652F\u63F4 0.75\xD7\u20131.25\xD7 \u8B8A\u901F\u3001\u672C\u6A5F\u500B\u4EBA\u6700\u4F73\u8207\u8AA4\u5DEE\u76F4\u65B9\u5716\u7D50\u7B97\u3002",
  sp_practice_cta: "\u9032\u5165\u7DF4\u7FD2\u6A21\u5F0F",
  sp_sim_title: "\u6A21\u64EC\u5C0D\u6230",
  sp_sim_desc: "\u627F\u63A5\u5B8C\u6574 1v1 AI Bot \u6838\u5FC3\uFF1A\u55AE\u5361\u591A\u96E3\u5EA6\u9078\u66F2\u3001.osz \u66F2\u5305\u532F\u5165\u300150/50 \u8F2A\u76E4\u8207 V3 \u5DE6\u85CD\u53F3\u7D05\u5C0D\u649E\u821E\u53F0\u3002",
  sp_sim_cta: "\u9032\u5165\u9078\u66F2\u8207\u914D\u7F6E",
  sim_heading: "\u6A21\u64EC\u5C0D\u6230",
  opt_player_side: "\u73A9\u5BB6\u9663\u71DF\u8207\u8ECC\u9053\u4F4D\u7F6E",
  side_left_1p: "\u25C0 1P \u5DE6\u5074\u85CD\u65B9 (YOU)",
  side_right_2p: "2P \u53F3\u5074\u7D05\u65B9 (YOU) \u25B6",
  btn_more_settings: "\u8996\u89BA\u5FAE\u8ABF\u8207\u66F4\u591A\u8A2D\u5B9A",
  st_heading: "\u8A2D\u5B9A",
  st_cat_gameplay: "\u904A\u73A9\u8207\u64CD\u4F5C",
  st_cat_audio: "\u97F3\u8A0A\u8207\u5EF6\u9072",
  st_cat_visual: "\u8996\u89BA\u8207\u7279\u6548",
  st_cat_lang: "\u8A9E\u8A00\u8207\u4ECB\u9762",
  st_cat_library: "\u66F2\u5EAB\u8207\u8CC7\u6599",
  st_cat_system: "\u7CFB\u7D71\u8207\u9032\u968E",
  st_grad_intensity: "\u5DE6\u53F3\u7D05\u85CD\u908A\u7DE3\u6F38\u5C64\u5F37\u5EA6",
  st_grad_desc: "\u5373\u6642\u5FAE\u8ABF\u5DE6\u5074 1P \u85CD\u6F38\u5C64\u8207\u53F3\u5074 2P \u7D05\u6F38\u5C64\u6FC3\u5EA6\uFF080%\u2013150%\uFF09\u3002",
  st_shake_intensity: "\u653B\u64CA\u649E\u64CA\u611F\u8207\u756B\u9762\u5FAE\u9707\u5F37\u5EA6",
  st_shake_desc: "\u5FAE\u8ABF\u653B\u64CA\u98DB\u904E\u53BB\u649E\u64CA\u5C0D\u624B\u8ECC\u9053\u6642\u7684\u9813\u632B\u63A8\u529B\u8207\u756B\u9762\u9707\u52D5\uFF080%\u2013150%\uFF09\u3002",
  st_battle_layout: "\u5C0D\u6230\u821E\u53F0\u7A7A\u9593\u4F48\u5C40",
  st_battle_layout_desc: "\u53EF\u5728\u4E3B\u8DEF\u7DDA V3 \u96FB\u7AF6\u4E2D\u592E\u5C0D\u649E\u5854\u8207\u7D93\u5178 V0 \u55AE\u5074\u4F48\u5C40\u9593\u81EA\u7531\u5207\u63DB\u3002",
  st_layout_v3: "V3 \u96FB\u7AF6\u4E2D\u592E\u5C0D\u649E\u5854\uFF08\u4E3B\u8DEF\u7DDA\u9810\u8A2D\uFF09",
  st_layout_v0: "V0 \u7D93\u5178\u55AE\u5074\u4F48\u5C40\uFF08\u5099\u7528\uFF09",
  st_note_skin: "4K \u97F3\u7B26\u8207\u5224\u5B9A\u69FD\u9020\u578B",
  st_note_skin_desc: "\u53EF\u5728 N1 \u7A1C\u93E1\u5207\u9762\u6676\u9AD4\u8207 Classic \u6975\u7C21\u6676\u689D\u4E4B\u9593\u5207\u63DB\u3002",
  st_skin_n1: "N1 \u7A1C\u93E1\u5207\u9762\u6676\u9AD4\uFF08\u4E3B\u8DEF\u7DDA\u9810\u8A2D\uFF09",
  st_skin_classic: "Classic \u6975\u7C21\u659C\u89D2\u689D",
  st_chamfer_preset: "\u88DD\u7532\u5207\u89D2\u8207\u5200\u92D2\u659C\u5EA6",
  st_chamfer_desc: "\u5168\u57DF\u5FAE\u8ABF F1 \u9762\u677F\u5207\u89D2\u5C3A\u5BF8\u8207 L3 \u4E3B\u9078\u55AE\u5200\u92D2\u659C\u5207\u89D2\u5EA6\u3002",
  st_chamfer_standard: "\u6A19\u6E96 45\xB0 \u5207\u89D2\uFF08100%\uFF09",
  st_chamfer_soft: "\u67D4\u548C\u5FAE\u5207\u89D2\uFF0860%\uFF09",
  st_chamfer_sharp: "\u76F4\u89D2\u7121\u659C\u5207\uFF080%\uFF09",
  st_reset_visual: "\u6062\u5FA9\u4E3B\u8DEF\u7DDA\u9810\u8A2D\u8996\u89BA",
  st_dev_mode: "\u958B\u767C\u8005\u6A21\u5F0F\uFF08F2 \u9664\u932F\u5E73\u8861\u6C99\u76D2\uFF09",
  st_dev_desc: "\u5728\u6A21\u64EC\u5C0D\u6230\u4E2D\u986F\u793A\u8207\u555F\u7528 F2 \u5373\u6642\u53C3\u6578\u8ABF\u6574\u8207\u5783\u573E\u6CE8\u5165\u5DE5\u5177\u3002",
  opt_keybinds: "\u81EA\u8A02\u6309\u9375\uFF084K \u8ECC\u9053\uFF0B\u653B\u64CA\u9375\uFF09",
  btn_open_keybinds: "\u8A2D\u5B9A\u6309\u9375",
  btn_pause_keybinds: "\u81EA\u8A02\u6309\u9375",
  keybinds_title: "\u81EA\u8A02\u6309\u9375",
  keybinds_subtitle: "\u9EDE\u64CA\u4EFB\u4E00\u8ECC\u9053\u6216\u653B\u64CA\u9375\u7684\u300C\u9304\u88FD\u300D\u6309\u9215\u5F8C\u6309\u4E0B\u6B32\u7D81\u5B9A\u7684\u6309\u9375\uFF1B\u6309 Esc \u53EF\u53D6\u6D88\u9304\u88FD\u3002",
  keybinds_lane_label: "\u7B2C {n} \u8ECC",
  keybinds_fire_label: "\u653B\u64CA / \u62B5\u92B7\u7206\u767C\u9375",
  keybinds_btn_record: "\u9304\u88FD",
  keybinds_btn_recording: "\u9304\u88FD\u4E2D...",
  keybinds_press_any: "\u8ACB\u6309\u9375",
  keybinds_presets_label: "\u5FEB\u901F\u9810\u8A2D",
  keybinds_btn_reset: "\u6062\u5FA9\u9810\u8A2D",
  keybinds_status_idle: "\u53EF\u76F4\u63A5\u6572\u64CA 4 \u8ECC\u6309\u9375\u6216\u653B\u64CA\u9375\u5373\u6642\u6E2C\u8A66\u3002",
  keybinds_status_listening: "\u6B63\u5728\u9304\u88FD\u7B2C {n} \u8ECC \u2014 \u8ACB\u6309\u4E0B\u4EFB\u610F\u6309\u9375\uFF08\u6309 Esc \u53D6\u6D88\uFF09\u3002",
  keybinds_status_listening_fire: "\u6B63\u5728\u9304\u88FD\u653B\u64CA\uFF0F\u62B5\u92B7\u9375 \u2014 \u8ACB\u6309\u4E0B\u4EFB\u610F\u6309\u9375\uFF08\u6309 Esc \u53D6\u6D88\uFF09\u3002",
  keybinds_status_bound: "\u7B2C {n} \u8ECC\u5DF2\u8A2D\u70BA [{key}]\u3002",
  keybinds_status_bound_fire: "\u653B\u64CA\uFF0F\u62B5\u92B7\u9375\u5DF2\u8A2D\u70BA [{key}]\u3002",
  keybinds_status_swapped: "\u7B2C {n} \u8ECC\u5DF2\u8A2D\u70BA [{key}]\uFF08\u5DF2\u8207\u7B2C {other} \u8ECC\u4E92\u63DB\uFF09\u3002",
  keybinds_status_swapped_with_fire: "\u7B2C {n} \u8ECC\u5DF2\u8A2D\u70BA [{key}]\uFF08\u5DF2\u8207\u653B\u64CA\u9375\u4E92\u63DB\uFF09\u3002",
  keybinds_status_fire_swapped_lane: "\u653B\u64CA\uFF0F\u62B5\u92B7\u9375\u5DF2\u8A2D\u70BA [{key}]\uFF08\u5DF2\u8207\u7B2C {other} \u8ECC\u4E92\u63DB\uFF09\u3002",
  keybinds_status_rejected_system: "\u7CFB\u7D71\u529F\u80FD\u9375\u7121\u6CD5\u7D81\u5B9A\uFF0C\u8ACB\u6539\u9078\u5176\u4ED6\u6309\u9375\u3002",
  keybinds_status_cancelled: "\u5DF2\u53D6\u6D88\u6309\u9375\u9304\u88FD\u3002",
  keybinds_status_preset: "\u5DF2\u5957\u7528 {preset} \u9810\u8A2D\u9375\u4F4D\u3002",
  keybinds_status_reset: "\u5DF2\u6062\u5FA9\u9810\u8A2D\u9375\u4F4D D \xB7 F \xB7 J \xB7 K \uFF0B SPACE\u3002",
  vol_master_title: "\u4E3B\u97F3\u91CF",
  vol_master_desc: "\u76F4\u63A5\u63A7\u5236\u6240\u6709\u904A\u6232\u97F3\u8A0A\u7684\u6574\u9AD4\u8F38\u51FA\u97F3\u91CF\uFF080%\u2013100%\uFF09\u3002",
  vol_mixer_title: "\u7D30\u90E8\u97F3\u91CF\u8ABF\u6574",
  vol_mixer_desc: "\u5206\u5225\u5FAE\u8ABF\u80CC\u666F\u97F3\u6A02\u3001\u6253\u64CA\u97F3\u3001\u653B\u9632\u6230\u9B25\u97F3\u6548\u8207\u6821\u6E96\u7BC0\u62CD\u5668\u97F3\u91CF\u3002",
  btn_open_volume: "\u8A2D\u5B9A\u7D30\u90E8\u97F3\u91CF",
  btn_pause_volume: "\u97F3\u91CF\u8ABF\u6574",
  vol_modal_title: "\u97F3\u8A0A\u7D30\u90E8\u97F3\u91CF\u6DF7\u97F3\u5668",
  vol_modal_subtitle: "\u8ABF\u6574\u4E3B\u97F3\u91CF\u4E26\u5206\u5225\u8A2D\u5B9A\u4E0D\u540C\u8072\u9053\u7684\u7D30\u90E8\u5927\u5C0F\uFF0C\u9EDE\u64CA\u300C\u8A66\u807D\u300D\u5373\u53EF\u5373\u6642\u78BA\u8A8D\u97F3\u91CF\u3002",
  vol_section_parts: "\u7D30\u90E8\u8072\u9053\u97F3\u91CF",
  vol_ch_master: "\u4E3B\u97F3\u91CF",
  vol_ch_master_desc: "\u7B49\u6BD4\u7E2E\u653E\u6240\u6709\u8072\u9053\u7E3D\u8F38\u51FA\u3002",
  vol_ch_music: "\u80CC\u666F\u97F3\u6A02 (BGM)",
  vol_ch_music_desc: "\u5167\u5EFA\u5408\u6210\u66F2\u76EE\u8207\u532F\u5165\u7684 .osz \u539F\u66F2\u97F3\u8A0A\u3002",
  vol_ch_hitsound: "\u6253\u64CA\u97F3\u6548",
  vol_ch_hitsound_desc: "\u6309\u9375\u6572\u64CA\u97F3\u3001\u9577\u689D\u5C3E\u5224\u97F3\u8207 Junk \u6E05\u9664\u9234\u97F3\u3002",
  vol_ch_combat: "\u653B\u9632\u6230\u9B25\u97F3\u6548",
  vol_ch_combat_desc: "\u653B\u64CA\u767C\u5C04\u3001\u649E\u64CA\u300C\u5494\u2014\u5566\uFF01\u300D\u3001\u62B5\u92B7\u683C\u64CB\u8207\u5783\u573E\u9396\u5165\u97F3\u6548\u3002",
  vol_ch_metronome: "\u6821\u6E96\u7BC0\u62CD\u5668",
  vol_ch_metronome_desc: "\u5EF6\u9072\u6821\u6E96\u8996\u7A97\u7684 120 BPM \u6728\u9B5A\u7BC0\u62CD\u63D0\u793A\u97F3\u3002",
  vol_btn_test: "\u8A66\u807D",
  vol_btn_mute_aria: "\u5207\u63DB {channel} \u975C\u97F3",
  vol_muted_badge: "\u975C\u97F3",
  vol_presets_label: "\u6DF7\u97F3\u9810\u8A2D",
  vol_preset_balanced: "\u5747\u8861\u9810\u8A2D",
  vol_preset_rhythm: "\u6253\u8B5C\u5C08\u6CE8",
  vol_preset_combat: "\u6FC0\u6230\u885D\u64CA",
  vol_preset_music: "\u7D14\u4EAB\u97F3\u6A02",
  vol_btn_reset: "\u6062\u5FA9\u9810\u8A2D",
  vol_summary_parts: "\u97F3\u6A02 {music} \xB7 \u6253\u64CA {hit} \xB7 \u6230\u9B25 {sfx} \xB7 \u7BC0\u62CD {metro}",
  vol_summary_lobby: "\u4E3B\u97F3\u91CF {master} \xB7 \u97F3\u6A02 {music}",
  vol_status_idle: "\u97F3\u91CF\u8ABF\u6574\u5C07\u5373\u6642\u5957\u7528\u4E26\u81EA\u52D5\u4FDD\u5B58\u3002",
  vol_status_master_muted: "\u4E3B\u97F3\u91CF\u5DF2\u975C\u97F3 \u2014 \u8ACB\u53D6\u6D88\u4E3B\u97F3\u91CF\u975C\u97F3\u4EE5\u8046\u807D\u8F38\u51FA\u3002",
  vol_status_tested: "\u5DF2\u8A66\u807D {channel}\uFF08{pct}%\uFF09\u3002",
  vol_status_tested_silent: "{channel} \u76EE\u524D\u5DF2\u975C\u97F3\u6216\u70BA 0%\uFF08\u5BE6\u969B\u8F38\u51FA 0%\uFF09\u3002",
  vol_status_preset: "\u5DF2\u5957\u7528\u300C{preset}\u300D\u6DF7\u97F3\u9810\u8A2D\u3002",
  vol_status_reset: "\u5DF2\u6062\u5FA9\u9810\u8A2D\u97F3\u91CF\u914D\u7F6E\uFF08\u4E3B\u97F3\u91CF 80%\uFF09\u3002",
  st_locked_osz_mgr: "\u672C\u6A5F .osz \u66F2\u5305\u8207\u5FEB\u53D6\u7BA1\u7406",
  st_locked_osz_mgr_desc: "\u6AA2\u8996 IndexedDB \u5132\u5B58\u7528\u91CF\u4E26\u6279\u6B21\u6E05\u7406\u5DF2\u532F\u5165\u66F2\u5305\u3002",
  st_locked_replays: "\u672C\u6A5F\u6210\u7E3E\u8207\u91CD\u64AD\u5EAB\uFF08Replay JSON\uFF09",
  st_locked_replays_desc: "\u532F\u51FA\u6216\u532F\u5165\u78BA\u5B9A\u6027\u5C0D\u6230\u91CD\u64AD\u7D00\u9304\u6A94\u6848\u3002",
  st_locked_desktop_songs: "\u684C\u9762\u7AEF\u672C\u6A5F osu! Songs/ \u6383\u63CF\u76EE\u9304",
  st_locked_desktop_songs_desc: "\u81EA\u52D5\u639B\u8F09\u4E26\u6383\u63CF\u672C\u6A5F osu! \u66F2\u5EAB\u8CC7\u6599\u593E\u3002",
  st_locked_oauth: "\u5E33\u865F\u7D81\u5B9A\u8207\u96F2\u7AEF\u540C\u6B65\uFF08Discord / Google\uFF09",
  st_locked_oauth_desc: "\u8DE8\u88DD\u7F6E\u540C\u6B65\u8A2D\u5B9A\u3001\u5929\u68AF\u6230\u7E3E\u8207\u500B\u4EBA\u540D\u7247\u3002",
  st_locked_credits: "\u66F2\u5EAB\u6388\u6B0A\u9CF4\u8B1D\u8207\u96B1\u79C1\u8AAA\u660E",
  st_locked_credits_desc: "\u6AA2\u8996\u5167\u5EFA\u66F2\u76EE\u6388\u6B0A\u5BA3\u544A\u8207\u7B2C\u4E09\u65B9\u958B\u6E90\u9CF4\u8B1D\u3002",
  hud_you: "YOU",
  hud_rival: "RIVAL",
  hud_score_delta: "\u5206\u6578\u5DEE (YOU)",
  res_blue_1p: "1P \xB7 \u85CD\u65B9\u6230\u5340",
  res_red_2p: "2P \xB7 \u7D05\u65B9\u6230\u5340",
  practice_heading: "\u4E00\u822C\u7DF4\u7FD2",
  practice_settings_heading: "2. \u7DF4\u7FD2\u6A21\u5F0F\u8207\u8B8A\u901F\u8A2D\u5B9A",
  practice_pb_heading: "\u500B\u4EBA\u6700\u4F73\u6210\u7E3E (PB)",
  practice_pb_empty: "\u6B64\u500D\u7387\uFF08{rate}\xD7\uFF09\u5C1A\u7121\u7D00\u9304 \u2014 \u5B8C\u6210\u6253\u8B5C\u5373\u53EF\u5BEB\u4E0B\u4F60\u7684\u7B2C\u4E00\u500B\u57FA\u6E96\u6210\u7E3E\u3002",
  practice_pb_other_rate: "\u5176\u4ED6\u500D\u7387\u6700\u4F73\uFF1A{grade} \xB7 {acc}%\uFF08{rate}\xD7\uFF09",
  practice_rate_legend: "\u66F2\u901F\u500D\u7387\u8ABF\u6574\uFF080.75\xD7 \u2013 1.25\xD7\uFF09",
  practice_rate_meta: "{rate}\xD7 \xB7 {bpm} BPM \xB7 {dur}",
  practice_opt_watch: "AI \u81EA\u52D5\u793A\u7BC4\u6253\u8B5C\uFF08\u4E0D\u8986\u5BEB\u500B\u4EBA\u6700\u4F73\u6210\u7E3E\uFF09",
  practice_quick_restart_hint: "\u7DF4\u7FD2\u4E2D\u96A8\u6642\u6309 ~\uFF08\u53CD\u5F15\u865F\u9375\uFF09\u5373\u53EF\u96F6\u5EF6\u9072\u5FEB\u901F\u91CD\u958B\u3002",
  btn_start_practice: "\u958B\u59CB\u7DF4\u7FD2",
  btn_quick_restart: "\u5FEB\u901F\u91CD\u958B (~)",
  song_preview_play_aria: "\u8A66\u807D\u6B4C\u66F2\u9AD8\u6F6E\u7247\u6BB5",
  song_preview_stop_aria: "\u505C\u6B62\u8A66\u807D",
  song_preview_playing: "\u8A66\u807D\u4E2D",
  hud_solo_badge: "\u4E00\u822C\u7DF4\u7FD2",
  hud_solo_autoplay: "AI \u793A\u7BC4",
  hud_solo_replay: "\u7DF4\u7FD2\u91CD\u64AD",
  hud_solo_countdown_hint: "\u56DB\u8ECC\uFF1A{lanes}   \xB7   \u5FEB\u901F\u91CD\u958B\uFF1A{restart}",
  hud_solo_accuracy: "\u6E96\u78BA\u7387",
  hud_solo_combo: "\u9023\u64CA / \u6700\u5927",
  hud_solo_pb: "\u500B\u4EBA\u6700\u4F73",
  hud_solo_first_run: "\u9996\u6B21\u6311\u6230",
  hud_solo_ex: "EX \u7CBE\u6E96\u7387",
  hud_solo_mean: "\u5E73\u5747\u8AA4\u5DEE",
  hud_solo_ur: "\u4E0D\u7A69\u5B9A\u7387 UR",
  hud_solo_nps: "\u5373\u6642\u5BC6\u5EA6 NPS",
  hud_solo_controls: "\u64CD\u4F5C\u63D0\u793A",
  res_solo_complete: "\u7DF4\u7FD2\u5B8C\u6210",
  res_solo_autoplay: "AI \u793A\u7BC4\u5B8C\u6210",
  res_solo_replay: "\u91CD\u64AD\u7D50\u675F",
  res_solo_new_best: "\u5237\u65B0\u500B\u4EBA\u6700\u4F73\uFF01",
  res_solo_pb_delta: "\u8F03 PB {delta}\uFF08\u539F {pb}%\uFF09",
  res_solo_first_pb: "\u5DF2\u8A18\u9304\u9996\u6B21\u500B\u4EBA\u6700\u4F73",
  res_solo_not_saved: "\u793A\u7BC4\uFF0F\u91CD\u64AD\u6A21\u5F0F \u2014 \u4E0D\u8986\u5BEB PB",
  res_solo_sub: "{song}  \xB7  \u2605 {stars} {diff}  \xB7  OD {od}  \xB7  {rate}\xD7 ({bpm} BPM)",
  res_lamp_AP: "ALL PERFECT",
  res_lamp_FC: "FULL COMBO",
  res_lamp_CLEAR: "CLEAR",
  res_solo_perf_title: "\u6F14\u594F\u8A55\u7D1A\u8207\u5224\u5B9A\u5206\u5E03",
  res_solo_hist_title: "\u6253\u64CA\u8AA4\u5DEE\u76F4\u65B9\u5716\uFF08Hit Error\uFF09",
  res_hist_early: "\u504F\u65E9 EARLY",
  res_hist_late: "\u504F\u665A LATE",
  res_hist_mean_prefix: "\u5747\u503C",
  res_hist_no_data: "\u5C1A\u7121\u6709\u6548\u6572\u64CA\u6A23\u672C\u3002",
  res_hist_caption: "\u5E73\u5747\u8AA4\u5DEE {mean}\u3001UR {ur}\u3001\u504F\u65E9 {early}% / \u504F\u665A {late}%\uFF08\u5171 {n} \u6B21\u547D\u4E2D\uFF09\u3002",
  res_hist_stat_mean: "\u5E73\u5747\u8AA4\u5DEE",
  res_hist_stat_ur: "\u4E0D\u7A69\u5B9A\u7387 (UR)",
  res_hist_stat_split: "\u504F\u65E9 / \u504F\u665A\u6BD4\u4F8B",
  res_hist_suggest_btn: "\u5957\u7528\u5EFA\u8B70\u504F\u79FB\uFF08{cur} \u2192 {next}\uFF09",
  res_hist_suggest_applied: "\u8F38\u5165\u5EF6\u9072\u5DF2\u66F4\u65B0\u70BA {next}\uFF01",
  res_hist_open_calib: "\u958B\u555F\u5EF6\u9072\u6821\u6E96\u8996\u7A97",
  btn_retry_practice: "\u518D\u6B21\u7DF4\u7FD2",
  btn_back_practice: "\u8FD4\u56DE\u7DF4\u7FD2\u9078\u66F2"
};
var ZH_CN = {
  brand_tag: "4K MANIA \xD7 JUNK \u653B\u9632\u5BF9\u6218",
  hero_subtitle: "\u6F14\u594F\u539F\u59CB\u8C31\u9762\uFF0C\u4EE5\u7CBE\u51C6 Perfect \u79EF\u7D2F\u653B\u51FB\u8D44\u6E90\u3002\u6309 Space \u62B5\u6D88\u6765\u88AD\u5783\u573E\uFF0C\u6216\u53D1\u52A8\u5177\u97F3\u4E50\u6027\u7684 Junk \u7206\u53D1\u5E72\u6270\u5BF9\u624B\u8F68\u9053\u3002",
  legend_lanes: "\u56DB\u8F68\u6309\u952E",
  legend_fire: "\u62B5\u6D88 / \u53D1\u52A8 Junk \u7206\u53D1",
  legend_debug: "\u5B9E\u65F6\u8C03\u8BD5\u4E0E\u5E73\u8861\u6C99\u76D2",
  lobby_song_heading: "1. \u9009\u62E9\u66F2\u76EE",
  lobby_lock_song: "\u9501\u5B9A\u6211\u7684\u9009\u66F2\uFF08\u505C\u7528\u4E0E\u5BF9\u624B 50/50 \u968F\u673A\u62BD\u66F2\uFF09",
  lobby_roulette_default: "1v1 \u5BF9\u6218\u4E2D\uFF0C\u4F60\u7684\u9009\u66F2\u4E0E\u5BF9\u624B\u9009\u66F2\u5C06\u8FDB\u884C 50/50 \u62BD\u7B7E\u51B3\u5B9A\u672C\u573A\u66F2\u76EE\u3002",
  lobby_settings_heading: "2. \u5BF9\u6218\u4E0E\u5224\u5B9A\u6821\u51C6\u8BBE\u7F6E",
  opt_bot_diff: "\u5BF9\u624B AI \u5F3A\u5EA6",
  bot_novice: "\u65B0\u624B Novice Bot",
  bot_club: "\u8FDB\u9636 Club Bot\uFF08\u63A8\u8350\uFF09",
  bot_ace: "\u9AD8\u624B Ace Bot",
  bot_master: "\u5927\u5E08 Master Bot",
  opt_bot_strat: "\u5BF9\u624B\u653B\u51FB\u7B56\u7565",
  strat_adaptive: "\u81EA\u9002\u5E94\uFF08Adaptive\uFF09",
  strat_burst: "\u84C4\u529B\u5927\u7206\u53D1\uFF0811+ AP\uFF09",
  strat_dribble: "\u9AD8\u9891\u5FEB\u653B\uFF083 AP\uFF09",
  strat_defensive: "\u9632\u5B88\u53CD\u51FB\u578B",
  opt_scoring: "\u8BA1\u5206\u6A21\u578B",
  score_leak_penalty: "C1\uFF1AJunk \u6F0F\u63A5\u6263\u5206\uFF08\u9ED8\u8BA4\uFF09",
  score_pure_pressure: "A\uFF1A\u7EAF\u5E72\u6270\u538B\u529B\uFF08\u4EC5\u7B97\u539F\u8C31\uFF09",
  score_junk_bonus: "B\uFF1AJunk \u52A0\u5206\uFF08\u5B9E\u9A8C\u6027\u5BF9\u7167\uFF09",
  opt_fire: "\u653B\u51FB\u53D1\u52A8\u6A21\u5F0F",
  fire_manual: "\u624B\u52A8\u53D1\u52A8\uFF08\u653B\u51FB\u952E\uFF09",
  fire_hybrid: "\u6DF7\u5408\u6A21\u5F0F\uFF08\u4E34\u8FD1\u81EA\u52A8\u62B5\u6D88\uFF0B\u624B\u52A8\uFF09",
  fire_auto_phrase: "\u6BCF 4 \u5C0F\u8282\u81EA\u52A8\u53D1\u52A8",
  opt_hit_fx: "\u6253\u51FB\u89C6\u89C9\u7279\u6548",
  fx_enhanced: "\u65B0\u7248\u7279\u6548\uFF08\u7206\u95EA\uFF0B\u706B\u82B1\uFF0B\u8BEF\u5DEE\u6761\uFF09",
  fx_classic: "\u65E7\u7248\u6781\u7B80\uFF08\u4E00\u952E\u56DE\u9000\uFF09",
  opt_scroll: "\u4E0B\u843D\u901F\u5EA6\uFF08\u6EDA\u52A8\u65F6\u95F4\uFF09\uFF1A",
  opt_scroll_panel: "\u4E0B\u843D\u901F\u5EA6\uFF08\u6EDA\u52A8\u65F6\u95F4\uFF09",
  btn_open_scroll: "\u6253\u5F00\u4E0B\u843D\u901F\u5EA6\u8C03\u6574\u7A97\u53E3",
  btn_pause_scroll: "\u8C03\u6574\u4E0B\u843D\u901F\u5EA6",
  scroll_summary_fmt: "{ms}ms \uFF5C osu! \u7EA6 {spd}",
  scroll_title: "\u4E0B\u843D\u901F\u5EA6\u8C03\u6574",
  scroll_subtitle: "\u5FAE\u8C03\u97F3\u7B26\u6EDA\u52A8\u65F6\u95F4\uFF08ms\uFF09\uFF0C\u5E76\u53EF\u4F7F\u7528 {keys} \u5728\u5DE6\u4FA7 4K \u9884\u89C8\u8F68\u9053\u5B9E\u65F6\u8BD5\u770B\u3002",
  scroll_current_label: "\u5F53\u524D\u6EDA\u52A8\u65F6\u95F4",
  scroll_osu_equiv: "\u7EA6\u5408 osu!mania \u901F\u5EA6\uFF1A{spd}",
  scroll_tier_slow: "\u504F\u6162 Slow",
  scroll_tier_standard: "\u6807\u51C6 Standard",
  scroll_tier_fast: "\u5FEB\u901F Fast",
  scroll_tier_hyper: "\u6781\u901F Hyper",
  scroll_step_title: "\u6EDA\u52A8\u65F6\u95F4\uFF08\u6570\u503C\u8D8A\u5C0F\u4E0B\u843D\u8D8A\u5FEB\uFF09",
  scroll_step_desc: "\u51B3\u5B9A\u97F3\u7B26\u4ECE\u8F68\u9053\u9876\u7AEF\u79FB\u52A8\u5230\u5224\u5B9A\u7EBF\u7684\u6BEB\u79D2\u6570\uFF08250..1200ms\uFF09\u3002",
  scroll_presets_title: "\u5E38\u7528\u9884\u8BBE\u503C\u4E0E\u6EDA\u52A8\u65B9\u5411",
  scroll_btn_pause: "\u6682\u505C\u9884\u89C8",
  scroll_btn_resume: "\u7EE7\u7EED\u9884\u89C8",
  opt_offset: "\u97F3\u9891\u504F\u79FB\uFF08Offset\uFF09\uFF1A",
  opt_calibration: "\u5EF6\u8FDF\u6821\u51C6\uFF08\u8F93\u5165 / \u6253\u51FB\u97F3\uFF09",
  btn_open_calibration: "\u6253\u5F00\u5EF6\u8FDF\u6821\u51C6\u7A97\u53E3",
  btn_pause_calibration: "\u5EF6\u8FDF\u6821\u51C6\uFF08Offset\uFF09",
  calib_title: "\u5EF6\u8FDF\u4E0E\u540C\u6B65\u6821\u51C6",
  calib_subtitle: "\u8DDF\u968F 120 BPM \u5B9A\u62CD\u6309 {keys} / {fire} \u6216\u70B9\u51FB\u8F68\u9053\u8BD5\u6253\uFF0C\u5B9E\u65F6\u6D4B\u91CF\u6572\u51FB\u5EF6\u8FDF\u3002",
  calib_instant_label: "\u5B9E\u65F6\u8BD5\u6253\u5EF6\u8FDF",
  calib_wait_tap: "\u8BF7\u8DDF\u62CD\u8BD5\u6253...",
  calib_avg_label: "\u5E73\u5747\u8BEF\u5DEE",
  calib_btn_apply: "\u5E94\u7528\u5E73\u5747\u503C",
  calib_btn_start: "\u5F00\u59CB\u5B9A\u62CD",
  calib_btn_pause: "\u6682\u505C\u5B9A\u62CD",
  calib_btn_reset: "\u91CD\u7F6E\u7EDF\u8BA1",
  calib_btn_done: "\u5B8C\u6210\u8BBE\u7F6E",
  calib_input_title: "\u8F93\u5165\u5EF6\u8FDF\uFF08\u5224\u5B9A / \u97F3\u4E50\u504F\u79FB\uFF09",
  calib_input_desc: "\u5FAE\u8C03\u5224\u5B9A\u57FA\u51C6\u76F8\u5BF9\u4E8E\u97F3\u4E50\u7684\u65F6\u95F4\u8F74\uFF08-300..+300ms\uFF09\u3002",
  calib_hitsound_title: "\u6253\u51FB\u97F3\u5EF6\u8FDF",
  calib_hitsound_desc: "\u989D\u5916\u8C03\u6574\u6309\u952E\u6253\u51FB\u97F3\u7684\u64AD\u653E\u5EF6\u8FDF\uFF080..+200ms\uFF0C\u5173\u95ED\u6253\u51FB\u97F3\u65F6\u9501\u5B9A\uFF09\u3002",
  calib_hitsound_off_badge: "\u6253\u51FB\u97F3\u5DF2\u5173\u95ED",
  calib_summary_fmt: "\u8F93\u5165: {in}ms \uFF5C \u6253\u51FB\u97F3: {hs}",
  opt_hitsound: "\u5F00\u542F\u6253\u51FB\u97F3\uFF08\u6309\u952E\u6572\u51FB / Junk \u6E05\u8106\u63D0\u793A\u97F3\uFF09",
  opt_upscroll: "\u7531\u4E0B\u5F80\u4E0A\u6EDA\u52A8\uFF08Upscroll\uFF09",
  opt_watch: "AI vs AI \u81EA\u52A8\u89C2\u6218\u6A21\u5F0F",
  btn_start_battle: "\u5F00\u59CB\u5BF9\u6218",
  diff_Easy: "\u7B80\u5355 Easy",
  diff_Normal: "\u666E\u901A Normal",
  diff_Hard: "\u56F0\u96BE Hard",
  diff_Insane: "\u75AF\u72C2 Insane",
  diff_Expert: "\u4E13\u5BB6 Expert",
  "diff_Expert+": "\u8D85\u7EDD Expert+",
  song_notes_unit: "\u97F3\u7B26",
  song_sec_unit: "\u79D2",
  roulette_locked: "\u5DF2\u9501\u5B9A\u66F2\u76EE\uFF1A{song}",
  roulette_picked: "\u968F\u673A\u62BD\u66F2\uFF1A\u4F60\u9009 {p1} \uFF5C \u5BF9\u624B\u9009 {p2} \u2192 \u672C\u573A\u66F2\u76EE\uFF1A{selected}\uFF08P{from}\uFF09",
  banner_locked: "\u9501\u5B9A\u66F2\u76EE\uFF1A{song}",
  banner_roulette_p1: "\u62BD\u66F2\u7ED3\u679C\uFF08\u4F60\u7684\u9009\u66F2\uFF09\uFF1A{p1} vs {p2}",
  banner_roulette_p2: "\u62BD\u66F2\u7ED3\u679C\uFF08\u5BF9\u624B\u9009\u66F2\uFF09\uFF1A{p1} vs {p2}",
  banner_replay: "\u56DE\u653E\u6A21\u5F0F REPLAY",
  btn_pause: "\u6682\u505C (Esc)",
  btn_debug: "\u8C03\u8BD5\u6C99\u76D2 (F2)",
  btn_hitsound_on: "\u6253\u51FB\u97F3: \u5F00",
  btn_hitsound_off: "\u6253\u51FB\u97F3: \u5173",
  btn_fx_enhanced: "\u7279\u6548: \u65B0\u7248",
  btn_fx_classic: "\u7279\u6548: \u65E7\u7248",
  btn_music_on: "\u97F3\u4E50: \u5F00",
  btn_music_off: "\u97F3\u4E50: \u5173",
  btn_exit: "\u9000\u51FA",
  pause_title: "\u5BF9\u6218\u5DF2\u6682\u505C",
  btn_resume: "\u7EE7\u7EED\u6E38\u620F",
  btn_restart: "\u91CD\u65B0\u5F00\u59CB\u672C\u66F2",
  btn_abort: "\u8FD4\u56DE\u5927\u5385",
  dbg_title: "\u5E73\u8861\u4E0E\u8C03\u8BD5\u6C99\u76D2 (F2)",
  dbg_inject_skirmish: "+ \u7A81\u88AD (4 AP)",
  dbg_inject_assault: "+ \u5F3A\u88AD (9 AP)",
  dbg_inject_overdrive: "+ \u8D85\u8F7D (14 AP)",
  dbg_watch_on: "AI \u4EE3\u6253\u89C2\u6218: \u5F00",
  dbg_watch_off: "AI \u4EE3\u6253\u89C2\u6218: \u5173",
  dbg_scoring_label: "\u8BA1\u5206\u6A21\u578B\uFF1A",
  dbg_fire_label: "\u53D1\u52A8\u6A21\u5F0F\uFF1A",
  dbg_fx_label: "\u6253\u51FB\u7279\u6548\uFF1A",
  dbg_hitsound_label: "\u6253\u51FB\u97F3\uFF1A",
  hud_final_stretch: "\u66F2\u672B\u51B2\u523A \u2014 \u653B\u51FB\u53D1\u9001\u5DF2\u9501\u5B9A",
  hud_time_left: "\u5269\u4F59\u65F6\u95F4\uFF1A{sec}s   \uFF5C   \u653B\u51FB\u622A\u6B62\u5012\u6570\uFF1A{cut}s",
  hud_match_score: "\u5BF9\u6218\u603B\u5206",
  hud_vs: "vs",
  hud_orig_chart: "\u539F\u8C31\u51C6\u786E\u7387\uFF1A{val}%",
  hud_junk_leak: "Junk \u6F0F\u63A5\u60E9\u7F5A\uFF1A-{val}%",
  hud_chart_combo: "\u539F\u8C31 COMBO",
  hud_streak: "PERFECT \u8FDE\u6BB5 \u26A1",
  hud_local_nps: "\u5C40\u90E8\u5BC6\u5EA6\uFF1A{merged} NPS\uFF08\u539F\u8C31 {base}\uFF09",
  hud_junk_cleared: "\u5DF2\u6E05\u9664 Junk\uFF1A{cleared}/{total}",
  hud_ap_sent_cancel: "\u5DF2\u53D1\u9001 / \u62B5\u6D88\uFF1A{sent} / {canceled} AP",
  hud_junk_active: "\u26A0 \u8F68\u9053\u4E2D\u6709 {count} \u9897 JUNK",
  hud_incoming: "\u6765\u88AD\u5783\u573E",
  hud_attack_ap: "\u653B\u51FB\u8D44\u6E90",
  hud_locked: "\u5DF2\u9501\u5B9A",
  hud_space_cancel: "\u62B5\u6D88\uFF01",
  hud_space_key: "[SPACE]",
  hud_build_ap: "\u79EF\u7D2F AP",
  hud_tier_skirmish: "\u7A81\u88AD",
  hud_tier_assault: "\u5F3A\u88AD",
  hud_tier_overdrive: "\u8D85\u8F7D",
  hud_opp_stats: "\u539F\u8C31 {chart}% \u2022 \u8D44\u6E90 {bank}AP \u2022 \u5783\u573E\u6761 {queue}AP",
  hud_opp_defending: "\u5BF9\u624B\u6B63\u5728\u5E94\u5BF9\u4F60\u7684 JUNK\uFF08{count} \u9897\uFF09",
  hud_opp_combo_streak: "Combo {combo}  \uFF5C  \u8FDE\u6BB5 {streak}\u26A1",
  hud_countdown_hint: "{lanes} \u6F14\u594F  \uFF0B  {fire} \u53D1\u52A8\u653B\u9632",
  hud_shield_cancel: "\u62A4\u76FE\u62B5\u6D88 -{amount} AP",
  hud_early: "\u65E9 EARLY",
  hud_late: "\u665A LATE",
  label_player1: "\u73A9\u5BB6 1",
  label_autoplay_ai: "AI \u81EA\u52A8\u4EE3\u6253",
  label_replay_p1: "P1\uFF08\u56DE\u653E\uFF09",
  label_replay_p2: "P2\uFF08\u56DE\u653E\uFF09",
  res_victory: "\u80DC\u5229\uFF01",
  res_defeat: "\u6218\u8D25",
  res_draw: "\u5E73\u5C40",
  res_reason_match_score: "\u4F9D\u6700\u7EC8\u5BF9\u6218\u603B\u5206\u5224\u5B9A\u80DC\u8D1F",
  res_reason_ex_precision: "\u540C\u5206\u51B3\u80DC\uFF1APure Perfect \u7CBE\u51C6\u5EA6\u8F83\u9AD8",
  res_reason_attack_sent: "\u540C\u5206\u51B3\u80DC\uFF1A\u7D2F\u8BA1\u53D1\u52A8\u653B\u51FB AP \u8F83\u591A",
  res_reason_timing_error: "\u540C\u5206\u51B3\u80DC\uFF1A\u5E73\u5747\u65F6\u95F4\u8BEF\u5DEE\u8F83\u4F4E",
  res_reason_draw: "\u5B8C\u5168\u5E73\u5C40",
  res_sub_meta: "{song} \u2022 {reason} \u2022 \u8C31\u9762\u5BA1\u8BA1\u8FDD\u89C4\u6570\uFF1A{viol}",
  res_p1_you: "\u73A9\u5BB6 1\uFF08\u4F60\uFF09",
  res_p1_auto: "\u73A9\u5BB6 1\uFF08AI \u4EE3\u6253\uFF09",
  res_opponent: "\u5BF9\u624B\uFF08{name}\uFF09",
  res_row_orig_score: "\u539F\u8C31\u9762\u51C6\u786E\u7387",
  res_row_ex: "EX \u7CBE\u51C6\u7387\uFF08Pure Perfect\uFF09",
  res_row_leak: "Junk \u6F0F\u63A5\u6263\u5206",
  res_row_orig_counts: "\u539F\u8C31\u5224\u5B9A (PP / P / Gr / Gd / B / M)",
  res_row_junk_handled: "Junk \u5904\u7406\u6570 (\u6210\u529F / \u603B\u8BA1)",
  res_row_junk_miss: "Junk \u5931\u8BEF\u6570",
  res_row_combo_streak: "\u6700\u5927\u539F\u8C31 Combo / \u6700\u5927\u5BF9\u6218\u8FDE\u6BB5",
  res_row_ap_stats: "\u4EA7\u751F / \u53D1\u9001 / \u62B5\u6D88 AP",
  res_row_peak_nps: "\u5408\u5E76\u8C31\u9762\u5CF0\u503C\u5BC6\u5EA6",
  res_row_mean_err: "\u5E73\u5747\u6572\u51FB\u8BEF\u5DEE",
  btn_watch_replay: "\u89C2\u770B\u786E\u5B9A\u6027\u56DE\u653E",
  btn_rematch: "\u518D\u6218\u4E00\u5C40",
  btn_back_lobby: "\u66F4\u6362\u66F2\u76EE / \u8BBE\u7F6E",
  osz_drop_title: "\u5BFC\u5165 osu! 4K Mania \u8C31\u9762\u5305\uFF08.osz\uFF09",
  osz_drop_hint: "\u62D6\u62FD .osz \u6587\u4EF6\u5230\u6B64\u5904\uFF0C\u6216\u70B9\u51FB\u9009\u62E9\u6587\u4EF6\u5373\u53EF\u76F4\u63A5\u6E38\u73A9",
  osz_browse_btn: "\u9009\u62E9 .osz \u6587\u4EF6",
  osz_loading: "\u6B63\u5728\u89E3\u6790\u201C{file}\u201D...",
  osz_imported_ok: "\u5DF2\u4ECE\u201C{file}\u201D\u5BFC\u5165 {count} \u5F20 4K \u8C31\u9762{skipped}",
  osz_imported_skipped: "\uFF08\u7565\u8FC7 {n} \u5F20\u975E 4K \u8C31\u9762\uFF09",
  osz_err_invalid_zip: "\u65E0\u6CD5\u8BFB\u53D6\u201C{file}\u201D\uFF1A\u8FD9\u4E0D\u662F\u6709\u6548\u7684 ZIP/.osz \u538B\u7F29\u5305\u3002",
  osz_err_no_osu: "\u201C{file}\u201D\u5185\u627E\u4E0D\u5230\u4EFB\u4F55 .osu \u8C31\u9762\u6587\u4EF6\u3002",
  osz_err_no_4k: "\u201C{file}\u201D\u5185\u6CA1\u6709 4K osu!mania \u8C31\u9762\uFF08\u4EC5\u652F\u6301 Mode:3 \u4E14 CircleSize:4\uFF09\u3002",
  osz_err_missing_audio: "\u627E\u4E0D\u5230\u201C{file}\u201D\u8C31\u9762\u5BF9\u5E94\u7684\u97F3\u9891\u6587\u4EF6\u3002",
  osz_err_audio_decode: "\u65E0\u6CD5\u89E3\u7801\u6B64 osu! \u8C31\u9762\u7684\u97F3\u4E50\u6587\u4EF6\u3002",
  osz_badge: "OSU! 4K",
  osz_remove_title: "\u79FB\u9664\u6B64\u5BFC\u5165\u7684 .osz \u66F2\u5305",
  nav_back: "\u8FD4\u56DE\u4E0A\u4E00\u5C42",
  nav_back_title: "\u8FD4\u56DE\u6807\u9898\u9875",
  badge_coming_soon: "\u5373\u5C06\u63A8\u51FA",
  badge_active: "\u5DF2\u542F\u7528",
  badge_playable: "\u5F53\u524D\u53EF\u7528",
  badge_locked_phase1: "\u5373\u5C06\u63A8\u51FA \xB7 \u9636\u6BB5 1",
  badge_locked_phase2: "\u5373\u5C06\u63A8\u51FA \xB7 \u9636\u6BB5 2",
  badge_locked_phase3: "\u5373\u5C06\u63A8\u51FA \xB7 \u9636\u6BB5 3",
  badge_locked_phase5: "\u5373\u5C06\u63A8\u51FA \xB7 \u9636\u6BB5 5",
  badge_locked_phase7: "\u5373\u5C06\u63A8\u51FA \xB7 \u9636\u6BB5 7",
  title_blue_sector: "1P \u84DD\u65B9\u6218\u533A",
  title_red_sector: "2P \u7EA2\u65B9\u6218\u533A",
  title_enter_prompt: "\u70B9\u51FB\u4EFB\u610F\u5904\u6216\u6309 Enter \u8FDB\u5165\u4E3B\u9875\u9762",
  title_audio_hint: "\u9996\u6B21\u4E92\u52A8\u5C06\u81EA\u52A8\u89E3\u9501\u4F4E\u5EF6\u8FDF Web Audio \u97F3\u9891\u5F15\u64CE",
  menu_heading: "\u4E3B\u9875\u9762",
  menu_mp_title: "\u591A\u4EBA\u8054\u673A",
  menu_mp_desc: "\u67E5\u770B\u5B8C\u6574\u8054\u673A\u5BF9\u6218\u6811\u72B6\u5206\u652F\uFF1A\u81EA\u7531\u5BF9\u6218\uFF08BO1\uFF09\u3001\u5929\u68AF\u5BF9\u6218\uFF08BO3 \u6392\u4F4D\uFF09\u4E0E\u79C1\u4EBA\u623F\u95F4\uFF086 \u7801\u52A0\u5165\uFF0F.osz \u54C8\u5E0C\u6821\u9A8C\uFF09\u3002",
  menu_mp_cta: "\u67E5\u770B\u591A\u4EBA\u5206\u652F",
  menu_sp_title: "\u5355\u4EBA\u6A21\u5F0F",
  menu_sp_desc: "\u81EA\u7531\u5207\u6362\u4E00\u822C\u7EC3\u4E60\uFF08\u7EAF\u6253\u8C31\u30010.75\xD7\u20131.25\xD7 \u53D8\u901F\u3001\u6700\u4F73\u6210\u7EE9\u4E0E\u8BEF\u5DEE\u76F4\u65B9\u56FE\uFF09\u4E0E\u6A21\u62DF\u5BF9\u6218\uFF081v1 AI Bot\u3001V3 \u5BF9\u649E\u821E\u53F0\uFF09\u3002",
  menu_sp_cta: "\u8FDB\u5165\u5355\u4EBA\u6A21\u5F0F",
  menu_settings_title: "\u8BBE\u5B9A",
  menu_settings_desc: "\u8C03\u6574\u4E3B\u97F3\u91CF\u4E0E\u7EC6\u90E8\u58F0\u9053\u6DF7\u97F3\u3001\u4E0B\u843D\u901F\u5EA6\u3001\u81EA\u5B9A\u4E49 4K \u6309\u952E\u3001120 BPM \u5EF6\u8FDF\u6821\u51C6\u3001\u89C6\u89C9\u5FAE\u8C03\u3001\u8BED\u8A00\u4E0E F2 \u5F00\u53D1\u8005\u6C99\u76D2\u3002",
  menu_settings_cta: "\u6253\u5F00\u7CFB\u7EDF\u8BBE\u5B9A",
  mp_heading: "\u591A\u4EBA\u8054\u673A",
  mp_notice: "\u8054\u673A\u5BF9\u6218\u6A21\u5F0F\u89C4\u5212\u4E8E\u9636\u6BB5 2\u20133 \u5F00\u653E\uFF1B\u6240\u6709\u5C1A\u672A\u5B9E\u73B0\u7684\u5B50\u9879\u76EE\u6309\u89C4\u8303\u7EDF\u4E00\u7070\u5316\u5E76\u7981\u6B62\u70B9\u51FB\u3002",
  mp_free_title: "\u81EA\u7531\u5BF9\u6218",
  mp_free_sub: "BO1 \u5FEB\u901F\u5339\u914D",
  mp_free_desc: "\u5B9E\u65F6\u5728\u7EBF 1v1 \u5FEB\u901F\u5339\u914D\uFF0C\u53CC\u65B9\u5404\u9009\u66F2\u76EE\u8FDB\u5165 50/50 \u8F6E\u76D8\uFF0C\u4E8E V3 \u5DE6\u84DD 1P / \u53F3\u7EA2 2P \u821E\u53F0\u4EA4\u950B\u3002",
  mp_ranked_title: "\u5929\u68AF\u5BF9\u6218",
  mp_ranked_sub: "BO3 \u6392\u4F4D\u8D5B \uFF0B \u5168\u7403\u6392\u884C\u699C",
  mp_ranked_desc: "\u9501\u5B9A\u5B98\u65B9 C1 \u8BA1\u5206\u6A21\u578B\u4E0E\u670D\u52A1\u5668\u65E0\u5934\u91CD\u6F14\u9A8C\u8BC1\uFF08Verified \u2713\uFF09\uFF0C\u7ED3\u7B97\u5B9E\u65F6\u66F4\u65B0\u5929\u68AF RP \u4E0E\u8D5B\u5B63\u6BB5\u4F4D\u3002",
  mp_room_title: "\u79C1\u4EBA\u623F\u95F4",
  mp_room_sub: "\u521B\u5EFA\u623F\u95F4 / 6 \u7801\u52A0\u5165 / .osz SHA-256 \u6821\u9A8C",
  mp_room_desc: "\u81EA\u5B9A\u4E49\u623F\u4E3B\u89C4\u5219\u3001\u623F\u5185\u6307\u5B9A 1P \u84DD\u65B9\u6216 2P \u7EA2\u65B9\u5E2D\u4F4D\u3001\u53CC\u65B9 .osz \u8C31\u9762\u54C8\u5E0C\u6821\u9A8C\u4E0E\u89C2\u6218\u5E2D\u652F\u6301\u3002",
  sp_heading: "\u5355\u4EBA\u6A21\u5F0F",
  sp_practice_title: "\u4E00\u822C\u7EC3\u4E60",
  sp_practice_desc: "\u7EAF\u6253\u8C31\u65E0 Junk \u5E72\u6270\u30014K \u4E3B\u8F68\u9053\u5C45\u4E2D\u653E\u5927\u3001\u652F\u6301 0.75\xD7\u20131.25\xD7 \u53D8\u901F\u3001\u672C\u5730\u4E2A\u4EBA\u6700\u4F73\u4E0E\u8BEF\u5DEE\u76F4\u65B9\u56FE\u7ED3\u7B97\u3002",
  sp_practice_cta: "\u8FDB\u5165\u7EC3\u4E60\u6A21\u5F0F",
  sp_sim_title: "\u6A21\u62DF\u5BF9\u6218",
  sp_sim_desc: "\u627F\u63A5\u5B8C\u6574 1v1 AI Bot \u6838\u5FC3\uFF1A\u5355\u5361\u591A\u96BE\u5EA6\u9009\u66F2\u3001.osz \u66F2\u5305\u5BFC\u5165\u300150/50 \u8F6E\u76D8\u4E0E V3 \u5DE6\u84DD\u53F3\u7EA2\u5BF9\u649E\u821E\u53F0\u3002",
  sp_sim_cta: "\u8FDB\u5165\u9009\u66F2\u4E0E\u914D\u7F6E",
  sim_heading: "\u6A21\u62DF\u5BF9\u6218",
  opt_player_side: "\u73A9\u5BB6\u9635\u8425\u4E0E\u8F68\u9053\u4F4D\u7F6E",
  side_left_1p: "\u25C0 1P \u5DE6\u4FA7\u84DD\u65B9 (YOU)",
  side_right_2p: "2P \u53F3\u4FA7\u7EA2\u65B9 (YOU) \u25B6",
  btn_more_settings: "\u89C6\u89C9\u5FAE\u8C03\u4E0E\u66F4\u591A\u8BBE\u5B9A",
  st_heading: "\u8BBE\u5B9A",
  st_cat_gameplay: "\u6E38\u73A9\u4E0E\u64CD\u4F5C",
  st_cat_audio: "\u97F3\u9891\u4E0E\u5EF6\u8FDF",
  st_cat_visual: "\u89C6\u89C9\u4E0E\u7279\u6548",
  st_cat_lang: "\u8BED\u8A00\u4E0E\u754C\u9762",
  st_cat_library: "\u66F2\u5E93\u4E0E\u8D44\u6599",
  st_cat_system: "\u7CFB\u7EDF\u4E0E\u8FDB\u9636",
  st_grad_intensity: "\u5DE6\u53F3\u7EA2\u84DD\u8FB9\u7F18\u6E10\u53D8\u5F3A\u5EA6",
  st_grad_desc: "\u5B9E\u65F6\u5FAE\u8C03\u5DE6\u4FA7 1P \u84DD\u6E10\u53D8\u4E0E\u53F3\u4FA7 2P \u7EA2\u6E10\u53D8\u6D53\u5EA6\uFF080%\u2013150%\uFF09\u3002",
  st_shake_intensity: "\u653B\u51FB\u649E\u51FB\u611F\u4E0E\u753B\u9762\u5FAE\u9707\u5F3A\u5EA6",
  st_shake_desc: "\u5FAE\u8C03\u653B\u51FB\u98DE\u8FC7\u53BB\u649E\u51FB\u5BF9\u624B\u8F68\u9053\u65F6\u7684\u987F\u632B\u63A8\u529B\u4E0E\u753B\u9762\u9707\u52A8\uFF080%\u2013150%\uFF09\u3002",
  st_battle_layout: "\u5BF9\u6218\u821E\u53F0\u7A7A\u95F4\u5E03\u5C40",
  st_battle_layout_desc: "\u53EF\u5728\u4E3B\u8DEF\u7EBF V3 \u7535\u7ADE\u4E2D\u592E\u5BF9\u649E\u5854\u4E0E\u7ECF\u5178 V0 \u5355\u4FA7\u5E03\u5C40\u95F4\u81EA\u7531\u5207\u6362\u3002",
  st_layout_v3: "V3 \u7535\u7ADE\u4E2D\u592E\u5BF9\u649E\u5854\uFF08\u4E3B\u8DEF\u7EBF\u9ED8\u8BA4\uFF09",
  st_layout_v0: "V0 \u7ECF\u5178\u5355\u4FA7\u5E03\u5C40\uFF08\u5907\u7528\uFF09",
  st_note_skin: "4K \u97F3\u7B26\u4E0E\u5224\u5B9A\u69FD\u9020\u578B",
  st_note_skin_desc: "\u53EF\u5728 N1 \u68F1\u955C\u5207\u9762\u6676\u4F53\u4E0E Classic \u6781\u7B80\u6676\u6761\u4E4B\u95F4\u5207\u6362\u3002",
  st_skin_n1: "N1 \u68F1\u955C\u5207\u9762\u6676\u4F53\uFF08\u4E3B\u8DEF\u7EBF\u9ED8\u8BA4\uFF09",
  st_skin_classic: "Classic \u6781\u7B80\u659C\u89D2\u6761",
  st_chamfer_preset: "\u88C5\u7532\u5207\u89D2\u4E0E\u5200\u950B\u659C\u5EA6",
  st_chamfer_desc: "\u5168\u5C40\u5FAE\u8C03 F1 \u9762\u677F\u5207\u89D2\u5C3A\u5BF8\u4E0E L3 \u4E3B\u83DC\u5355\u5200\u950B\u659C\u5207\u89D2\u5EA6\u3002",
  st_chamfer_standard: "\u6807\u51C6 45\xB0 \u5207\u89D2\uFF08100%\uFF09",
  st_chamfer_soft: "\u67D4\u548C\u5FAE\u5207\u89D2\uFF0860%\uFF09",
  st_chamfer_sharp: "\u76F4\u89D2\u65E0\u659C\u5207\uFF080%\uFF09",
  st_reset_visual: "\u6062\u590D\u4E3B\u8DEF\u7EBF\u9ED8\u8BA4\u89C6\u89C9",
  st_dev_mode: "\u5F00\u53D1\u8005\u6A21\u5F0F\uFF08F2 \u8C03\u8BD5\u5E73\u8861\u6C99\u76D2\uFF09",
  st_dev_desc: "\u5728\u6A21\u62DF\u5BF9\u6218\u4E2D\u663E\u793A\u5E76\u542F\u7528 F2 \u5B9E\u65F6\u53C2\u6570\u8C03\u6574\u4E0E\u5783\u573E\u6CE8\u5165\u5DE5\u5177\u3002",
  opt_keybinds: "\u81EA\u5B9A\u4E49\u6309\u952E\uFF084K \u8F68\u9053\uFF0B\u653B\u51FB\u952E\uFF09",
  btn_open_keybinds: "\u8BBE\u7F6E\u6309\u952E",
  btn_pause_keybinds: "\u81EA\u5B9A\u4E49\u6309\u952E",
  keybinds_title: "\u81EA\u5B9A\u4E49\u6309\u952E",
  keybinds_subtitle: "\u70B9\u51FB\u4EFB\u4E00\u8F68\u9053\u6216\u653B\u51FB\u952E\u7684\u300C\u5F55\u5236\u300D\u6309\u94AE\u540E\u6309\u4E0B\u6B32\u7ED1\u5B9A\u7684\u6309\u952E\uFF1B\u6309 Esc \u53EF\u53D6\u6D88\u5F55\u5236\u3002",
  keybinds_lane_label: "\u7B2C {n} \u8F68",
  keybinds_fire_label: "\u653B\u51FB / \u62B5\u6D88\u7206\u53D1\u952E",
  keybinds_btn_record: "\u5F55\u5236",
  keybinds_btn_recording: "\u5F55\u5236\u4E2D...",
  keybinds_press_any: "\u8BF7\u6309\u952E",
  keybinds_presets_label: "\u5FEB\u901F\u9884\u8BBE",
  keybinds_btn_reset: "\u6062\u590D\u9ED8\u8BA4",
  keybinds_status_idle: "\u53EF\u76F4\u63A5\u6572\u51FB 4 \u8F68\u6309\u952E\u6216\u653B\u51FB\u952E\u5B9E\u65F6\u6D4B\u8BD5\u3002",
  keybinds_status_listening: "\u6B63\u5728\u5F55\u5236\u7B2C {n} \u8F68 \u2014 \u8BF7\u6309\u4E0B\u4EFB\u610F\u6309\u952E\uFF08\u6309 Esc \u53D6\u6D88\uFF09\u3002",
  keybinds_status_listening_fire: "\u6B63\u5728\u5F55\u5236\u653B\u51FB\uFF0F\u62B5\u6D88\u952E \u2014 \u8BF7\u6309\u4E0B\u4EFB\u610F\u6309\u952E\uFF08\u6309 Esc \u53D6\u6D88\uFF09\u3002",
  keybinds_status_bound: "\u7B2C {n} \u8F68\u5DF2\u8BBE\u4E3A [{key}]\u3002",
  keybinds_status_bound_fire: "\u653B\u51FB\uFF0F\u62B5\u6D88\u952E\u5DF2\u8BBE\u4E3A [{key}]\u3002",
  keybinds_status_swapped: "\u7B2C {n} \u8F68\u5DF2\u8BBE\u4E3A [{key}]\uFF08\u5DF2\u4E0E\u7B2C {other} \u8F68\u4E92\u6362\uFF09\u3002",
  keybinds_status_swapped_with_fire: "\u7B2C {n} \u8F68\u5DF2\u8BBE\u4E3A [{key}]\uFF08\u5DF2\u4E0E\u653B\u51FB\u952E\u4E92\u6362\uFF09\u3002",
  keybinds_status_fire_swapped_lane: "\u653B\u51FB\uFF0F\u62B5\u6D88\u952E\u5DF2\u8BBE\u4E3A [{key}]\uFF08\u5DF2\u4E0E\u7B2C {other} \u8F68\u4E92\u6362\uFF09\u3002",
  keybinds_status_rejected_system: "\u7CFB\u7EDF\u529F\u80FD\u952E\u65E0\u6CD5\u7ED1\u5B9A\uFF0C\u8BF7\u6539\u9009\u5176\u4ED6\u6309\u952E\u3002",
  keybinds_status_cancelled: "\u5DF2\u53D6\u6D88\u6309\u952E\u5F55\u5236\u3002",
  keybinds_status_preset: "\u5DF2\u5E94\u7528 {preset} \u9884\u8BBE\u952E\u4F4D\u3002",
  keybinds_status_reset: "\u5DF2\u6062\u590D\u9ED8\u8BA4\u952E\u4F4D D \xB7 F \xB7 J \xB7 K \uFF0B SPACE\u3002",
  vol_master_title: "\u4E3B\u97F3\u91CF",
  vol_master_desc: "\u76F4\u63A5\u63A7\u5236\u6240\u6709\u6E38\u620F\u97F3\u9891\u7684\u6574\u4F53\u8F93\u51FA\u97F3\u91CF\uFF080%\u2013100%\uFF09\u3002",
  vol_mixer_title: "\u7EC6\u90E8\u97F3\u91CF\u8C03\u6574",
  vol_mixer_desc: "\u5206\u522B\u5FAE\u8C03\u80CC\u666F\u97F3\u4E50\u3001\u6253\u51FB\u97F3\u3001\u653B\u9632\u6218\u6597\u97F3\u6548\u4E0E\u6821\u51C6\u8282\u62CD\u5668\u97F3\u91CF\u3002",
  btn_open_volume: "\u8BBE\u7F6E\u7EC6\u90E8\u97F3\u91CF",
  btn_pause_volume: "\u97F3\u91CF\u8C03\u6574",
  vol_modal_title: "\u97F3\u9891\u7EC6\u90E8\u97F3\u91CF\u6DF7\u97F3\u5668",
  vol_modal_subtitle: "\u8C03\u6574\u4E3B\u97F3\u91CF\u5E76\u5206\u522B\u8BBE\u7F6E\u4E0D\u540C\u58F0\u9053\u7684\u7EC6\u90E8\u5927\u5C0F\uFF0C\u70B9\u51FB\u300C\u8BD5\u542C\u300D\u5373\u53EF\u5B9E\u65F6\u786E\u8BA4\u97F3\u91CF\u3002",
  vol_section_parts: "\u7EC6\u90E8\u58F0\u9053\u97F3\u91CF",
  vol_ch_master: "\u4E3B\u97F3\u91CF",
  vol_ch_master_desc: "\u7B49\u6BD4\u7F29\u653E\u6240\u6709\u58F0\u9053\u603B\u8F93\u51FA\u3002",
  vol_ch_music: "\u80CC\u666F\u97F3\u4E50 (BGM)",
  vol_ch_music_desc: "\u5185\u7F6E\u5408\u6210\u66F2\u76EE\u4E0E\u5BFC\u5165\u7684 .osz \u539F\u66F2\u97F3\u9891\u3002",
  vol_ch_hitsound: "\u6253\u51FB\u97F3\u6548",
  vol_ch_hitsound_desc: "\u6309\u952E\u6572\u51FB\u97F3\u3001\u957F\u6761\u5C3E\u5224\u97F3\u4E0E Junk \u6E05\u9664\u94C3\u97F3\u3002",
  vol_ch_combat: "\u653B\u9632\u6218\u6597\u97F3\u6548",
  vol_ch_combat_desc: "\u653B\u51FB\u53D1\u5C04\u3001\u649E\u51FB\u300C\u5494\u2014\u5566\uFF01\u300D\u3001\u62B5\u6D88\u683C\u6321\u4E0E\u5783\u573E\u9501\u5165\u97F3\u6548\u3002",
  vol_ch_metronome: "\u6821\u51C6\u8282\u62CD\u5668",
  vol_ch_metronome_desc: "\u5EF6\u8FDF\u6821\u51C6\u7A97\u53E3\u7684 120 BPM \u6728\u9C7C\u8282\u62CD\u63D0\u793A\u97F3\u3002",
  vol_btn_test: "\u8BD5\u542C",
  vol_btn_mute_aria: "\u5207\u6362 {channel} \u9759\u97F3",
  vol_muted_badge: "\u9759\u97F3",
  vol_presets_label: "\u6DF7\u97F3\u9884\u8BBE",
  vol_preset_balanced: "\u5747\u8861\u9884\u8BBE",
  vol_preset_rhythm: "\u6253\u8C31\u4E13\u6CE8",
  vol_preset_combat: "\u6FC0\u6218\u51B2\u51FB",
  vol_preset_music: "\u7EAF\u4EAB\u97F3\u4E50",
  vol_btn_reset: "\u6062\u590D\u9ED8\u8BA4",
  vol_summary_parts: "\u97F3\u4E50 {music} \xB7 \u6253\u51FB {hit} \xB7 \u6218\u6597 {sfx} \xB7 \u8282\u62CD {metro}",
  vol_summary_lobby: "\u4E3B\u97F3\u91CF {master} \xB7 \u97F3\u4E50 {music}",
  vol_status_idle: "\u97F3\u91CF\u8C03\u6574\u5C06\u5B9E\u65F6\u5E94\u7528\u5E76\u81EA\u52A8\u4FDD\u5B58\u3002",
  vol_status_master_muted: "\u4E3B\u97F3\u91CF\u5DF2\u9759\u97F3 \u2014 \u8BF7\u53D6\u6D88\u4E3B\u97F3\u91CF\u9759\u97F3\u4EE5\u8046\u542C\u8F93\u51FA\u3002",
  vol_status_tested: "\u5DF2\u8BD5\u542C {channel}\uFF08{pct}%\uFF09\u3002",
  vol_status_tested_silent: "{channel} \u5F53\u524D\u5DF2\u9759\u97F3\u6216\u4E3A 0%\uFF08\u5B9E\u9645\u8F93\u51FA 0%\uFF09\u3002",
  vol_status_preset: "\u5DF2\u5E94\u7528\u300C{preset}\u300D\u6DF7\u97F3\u9884\u8BBE\u3002",
  vol_status_reset: "\u5DF2\u6062\u590D\u9ED8\u8BA4\u97F3\u91CF\u914D\u7F6E\uFF08\u4E3B\u97F3\u91CF 80%\uFF09\u3002",
  st_locked_osz_mgr: "\u672C\u5730 .osz \u66F2\u5305\u4E0E\u7F13\u5B58\u7BA1\u7406",
  st_locked_osz_mgr_desc: "\u67E5\u770B IndexedDB \u5B58\u50A8\u7528\u91CF\u5E76\u6279\u91CF\u6E05\u7406\u5DF2\u5BFC\u5165\u66F2\u5305\u3002",
  st_locked_replays: "\u672C\u5730\u6210\u7EE9\u4E0E\u56DE\u653E\u5E93\uFF08Replay JSON\uFF09",
  st_locked_replays_desc: "\u5BFC\u51FA\u6216\u5BFC\u5165\u786E\u5B9A\u6027\u5BF9\u6218\u56DE\u653E\u8BB0\u5F55\u6587\u4EF6\u3002",
  st_locked_desktop_songs: "\u684C\u9762\u7AEF\u672C\u5730 osu! Songs/ \u626B\u63CF\u76EE\u5F55",
  st_locked_desktop_songs_desc: "\u81EA\u52A8\u6302\u8F7D\u5E76\u626B\u63CF\u672C\u5730 osu! \u66F2\u5E93\u6587\u4EF6\u5939\u3002",
  st_locked_oauth: "\u8D26\u53F7\u7ED1\u5B9A\u4E0E\u4E91\u7AEF\u540C\u6B65\uFF08Discord / Google\uFF09",
  st_locked_oauth_desc: "\u8DE8\u8BBE\u5907\u540C\u6B65\u8BBE\u5B9A\u3001\u5929\u68AF\u6218\u7EE9\u4E0E\u4E2A\u4EBA\u540D\u7247\u3002",
  st_locked_credits: "\u66F2\u5E93\u6388\u6743\u9E23\u8C22\u4E0E\u9690\u79C1\u8BF4\u660E",
  st_locked_credits_desc: "\u67E5\u770B\u5185\u7F6E\u66F2\u76EE\u6388\u6743\u58F0\u660E\u4E0E\u7B2C\u4E09\u65B9\u5F00\u6E90\u9E23\u8C22\u3002",
  hud_you: "YOU",
  hud_rival: "RIVAL",
  hud_score_delta: "\u5206\u6570\u5DEE (YOU)",
  res_blue_1p: "1P \xB7 \u84DD\u65B9\u6218\u533A",
  res_red_2p: "2P \xB7 \u7EA2\u65B9\u6218\u533A",
  practice_heading: "\u4E00\u822C\u7EC3\u4E60",
  practice_settings_heading: "2. \u7EC3\u4E60\u6A21\u5F0F\u4E0E\u53D8\u901F\u8BBE\u7F6E",
  practice_pb_heading: "\u4E2A\u4EBA\u6700\u4F73\u6210\u7EE9 (PB)",
  practice_pb_empty: "\u6B64\u500D\u7387\uFF08{rate}\xD7\uFF09\u6682\u65E0\u8BB0\u5F55 \u2014 \u5B8C\u6210\u6253\u8C31\u5373\u53EF\u5199\u4E0B\u4F60\u7684\u7B2C\u4E00\u4E2A\u57FA\u51C6\u6210\u7EE9\u3002",
  practice_pb_other_rate: "\u5176\u4ED6\u500D\u7387\u6700\u4F73\uFF1A{grade} \xB7 {acc}%\uFF08{rate}\xD7\uFF09",
  practice_rate_legend: "\u66F2\u901F\u500D\u7387\u8C03\u6574\uFF080.75\xD7 \u2013 1.25\xD7\uFF09",
  practice_rate_meta: "{rate}\xD7 \xB7 {bpm} BPM \xB7 {dur}",
  practice_opt_watch: "AI \u81EA\u52A8\u793A\u8303\u6253\u8C31\uFF08\u4E0D\u8986\u76D6\u4E2A\u4EBA\u6700\u4F73\u6210\u7EE9\uFF09",
  practice_quick_restart_hint: "\u7EC3\u4E60\u4E2D\u968F\u65F6\u6309 ~\uFF08\u53CD\u5F15\u53F7\u952E\uFF09\u5373\u53EF\u96F6\u5EF6\u8FDF\u5FEB\u901F\u91CD\u5F00\u3002",
  btn_start_practice: "\u5F00\u59CB\u7EC3\u4E60",
  btn_quick_restart: "\u5FEB\u901F\u91CD\u5F00 (~)",
  song_preview_play_aria: "\u8BD5\u542C\u6B4C\u66F2\u9AD8\u6F6E\u7247\u6BB5",
  song_preview_stop_aria: "\u505C\u6B62\u8BD5\u542C",
  song_preview_playing: "\u8BD5\u542C\u4E2D",
  hud_solo_badge: "\u4E00\u822C\u7EC3\u4E60",
  hud_solo_autoplay: "AI \u793A\u8303",
  hud_solo_replay: "\u7EC3\u4E60\u56DE\u653E",
  hud_solo_countdown_hint: "\u56DB\u8F68\uFF1A{lanes}   \xB7   \u5FEB\u901F\u91CD\u5F00\uFF1A{restart}",
  hud_solo_accuracy: "\u51C6\u786E\u7387",
  hud_solo_combo: "\u8FDE\u51FB / \u6700\u5927",
  hud_solo_pb: "\u4E2A\u4EBA\u6700\u4F73",
  hud_solo_first_run: "\u9996\u6B21\u6311\u6218",
  hud_solo_ex: "EX \u7CBE\u51C6\u7387",
  hud_solo_mean: "\u5E73\u5747\u8BEF\u5DEE",
  hud_solo_ur: "\u4E0D\u7A33\u5B9A\u7387 UR",
  hud_solo_nps: "\u5B9E\u65F6\u5BC6\u5EA6 NPS",
  hud_solo_controls: "\u64CD\u4F5C\u63D0\u793A",
  res_solo_complete: "\u7EC3\u4E60\u5B8C\u6210",
  res_solo_autoplay: "AI \u793A\u8303\u5B8C\u6210",
  res_solo_replay: "\u56DE\u653E\u7ED3\u675F",
  res_solo_new_best: "\u5237\u65B0\u4E2A\u4EBA\u6700\u4F73\uFF01",
  res_solo_pb_delta: "\u8F83 PB {delta}\uFF08\u539F {pb}%\uFF09",
  res_solo_first_pb: "\u5DF2\u8BB0\u5F55\u9996\u6B21\u4E2A\u4EBA\u6700\u4F73",
  res_solo_not_saved: "\u793A\u8303\uFF0F\u56DE\u653E\u6A21\u5F0F \u2014 \u4E0D\u8986\u76D6 PB",
  res_solo_sub: "{song}  \xB7  \u2605 {stars} {diff}  \xB7  OD {od}  \xB7  {rate}\xD7 ({bpm} BPM)",
  res_lamp_AP: "ALL PERFECT",
  res_lamp_FC: "FULL COMBO",
  res_lamp_CLEAR: "CLEAR",
  res_solo_perf_title: "\u6F14\u594F\u8BC4\u7EA7\u4E0E\u5224\u5B9A\u5206\u5E03",
  res_solo_hist_title: "\u6253\u51FB\u8BEF\u5DEE\u76F4\u65B9\u56FE\uFF08Hit Error\uFF09",
  res_hist_early: "\u504F\u65E9 EARLY",
  res_hist_late: "\u504F\u665A LATE",
  res_hist_mean_prefix: "\u5747\u503C",
  res_hist_no_data: "\u6682\u65E0\u6709\u6548\u6572\u51FB\u6837\u672C\u3002",
  res_hist_caption: "\u5E73\u5747\u8BEF\u5DEE {mean}\u3001UR {ur}\u3001\u504F\u65E9 {early}% / \u504F\u665A {late}%\uFF08\u5171 {n} \u6B21\u547D\u4E2D\uFF09\u3002",
  res_hist_stat_mean: "\u5E73\u5747\u8BEF\u5DEE",
  res_hist_stat_ur: "\u4E0D\u7A33\u5B9A\u7387 (UR)",
  res_hist_stat_split: "\u504F\u65E9 / \u504F\u665A\u6BD4\u4F8B",
  res_hist_suggest_btn: "\u5E94\u7528\u5EFA\u8BAE\u504F\u79FB\uFF08{cur} \u2192 {next}\uFF09",
  res_hist_suggest_applied: "\u8F93\u5165\u5EF6\u8FDF\u5DF2\u66F4\u65B0\u4E3A {next}\uFF01",
  res_hist_open_calib: "\u6253\u5F00\u5EF6\u8FDF\u6821\u51C6\u7A97\u53E3",
  btn_retry_practice: "\u518D\u6B21\u7EC3\u4E60",
  btn_back_practice: "\u8FD4\u56DE\u7EC3\u4E60\u9009\u66F2"
};
var MESSAGES = {
  en: EN,
  "zh-TW": ZH_TW,
  "zh-CN": ZH_CN
};
function t(locale, key, vars) {
  const dict = MESSAGES[locale] ?? MESSAGES.en;
  let text = dict[key] ?? EN[key];
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}
function detectInitialLocale() {
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "zh-TW" || saved === "zh-CN") return saved;
  } catch {
  }
  const nav = (globalThis.navigator?.language ?? "").toLowerCase();
  if (nav.startsWith("zh-tw") || nav.startsWith("zh-hk") || nav.startsWith("zh-hant")) {
    return "zh-TW";
  }
  if (nav.startsWith("zh")) {
    return "zh-CN";
  }
  return "en";
}
function saveLocale(locale) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, locale);
  } catch {
  }
}
function applyDomTranslations(locale) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (key && key in EN) {
      el.textContent = t(locale, key);
    }
  });
}

// src/web/combat_impact.ts
var ATTACK_FLIGHT_MS = 210;
var C2 = MASTER_THEME_TOKENS.colors;
var FONT_MONO = MASTER_THEME_TOKENS.fontMono;
var TIER_SPECS = {
  skirmish: {
    bolts: 2,
    staggerMs: 18,
    rivalKnockPx: 8.5,
    youKnockPx: 4,
    recoilPx: 3,
    shakePx: 2.2,
    shakeDurMs: 135,
    shards: 10
  },
  assault: {
    bolts: 4,
    staggerMs: 16,
    rivalKnockPx: 11.5,
    youKnockPx: 5.5,
    recoilPx: 4.2,
    shakePx: 4,
    shakeDurMs: 175,
    shards: 16
  },
  overdrive: {
    bolts: 6,
    staggerMs: 15,
    rivalKnockPx: 15,
    youKnockPx: 7,
    recoilPx: 5.5,
    shakePx: 6.2,
    shakeDurMs: 225,
    shards: 22
  }
};
function tierSpec(tier) {
  return TIER_SPECS[tier ?? "skirmish"];
}
function clamp8(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function detRand(seedA, seedB) {
  let h = Math.imul(seedA ^ 2654435769, 2246822507) + Math.imul(seedB + 1, 3266489909) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function computeBoltTrajectory(efId, boltIndex, boltCount, x0, x1, geom) {
  const halfSpan = geom.playH !== void 0 ? clamp8(geom.playH * 0.36, 90, 210) : 155;
  const minY = geom.playTop !== void 0 ? geom.playTop + 34 : geom.midY - halfSpan;
  const maxY = geom.playTop !== void 0 && geom.playH !== void 0 ? geom.playTop + geom.playH - 34 : geom.midY + halfSpan;
  const basePolarity = efId % 2 === 0 ? 1 : -1;
  const primarySide = detRand(efId, 911) < 0.25 ? -basePolarity : basePolarity;
  const modeRand = detRand(efId, 977);
  let side = primarySide;
  if (boltIndex > 0) {
    if (modeRand < 0.65) {
      side = detRand(efId, boltIndex * 19 + 3) < 0.8 ? primarySide : -primarySide;
    } else {
      side = boltIndex % 2 === 0 ? primarySide : -primarySide;
    }
  }
  const slotFrac = boltCount > 1 ? boltIndex / (boltCount - 1) : 0.5;
  const startMag = clamp8((0.18 + slotFrac * 0.42 + detRand(efId, boltIndex * 17 + 5) * 0.32) * halfSpan, 24, halfSpan * 0.94);
  const endMag = clamp8((0.2 + (1 - slotFrac) * 0.36 + detRand(efId, boltIndex * 17 + 7) * 0.36) * halfSpan, 26, halfSpan * 0.95);
  const tilt = (detRand(efId, boltIndex * 17 + 9) - 0.5) * 0.22 * halfSpan;
  const yStart = clamp8(geom.midY + side * startMag + tilt, minY, maxY);
  const yEnd = clamp8(geom.midY + side * endMag - tilt * 0.5, minY, maxY);
  const arcLift = side * (32 + detRand(efId, boltIndex * 17 + 11) * 0.44 * halfSpan);
  const ctrlY = clamp8((yStart + yEnd) / 2 + arcLift, minY - 22, maxY + 22);
  const ctrlX = x0 + (x1 - x0) * (0.4 + detRand(efId, boltIndex * 17 + 13) * 0.2);
  return {
    yStart,
    yEnd,
    ctrlX,
    ctrlY,
    band: side < 0 ? "upper" : "lower"
  };
}
var CombatImpactManager = class {
  reset() {
  }
  getPlayerKinematics(playerIndex, effects, timeMs, isYou, intensityPct) {
    const scale = clamp8(intensityPct, 0, 150) / 100;
    if (scale <= 0) {
      return {
        offsetX: 0,
        offsetY: 0,
        wallFlashAlpha: 0,
        hitFromSide: null,
        inBadgeScale: 1
      };
    }
    let offsetX = 0;
    let offsetY = 0;
    let wallFlashAlpha = 0;
    let hitFromSide = null;
    let inBadgeScale = 1;
    for (const ef of effects) {
      if (ef.type === "attack_sent") {
        const spec = tierSpec(ef.tier);
        const age = timeMs - ef.timeMs;
        if (age < 0) continue;
        if (ef.playerIndex === playerIndex && age <= 120) {
          const p = age / 120;
          const recoilDir = playerIndex === 0 ? -1 : 1;
          const env = Math.sin(p * Math.PI) * Math.exp(-p * 2.8);
          offsetX += recoilDir * spec.recoilPx * env * scale;
        }
        if (ef.playerIndex !== playerIndex) {
          const hitAge = age - ATTACK_FLIGHT_MS;
          if (hitAge >= 0 && hitAge <= 220) {
            const p = hitAge / 220;
            const blowDir = ef.playerIndex === 0 ? 1 : -1;
            const maxKnock = isYou ? spec.youKnockPx : spec.rivalKnockPx;
            const spring = Math.cos(p * Math.PI * 2.6) * Math.exp(-p * 5);
            offsetX += blowDir * maxKnock * spring * scale;
            const flash = Math.max(0, 1 - hitAge / 170);
            if (flash > wallFlashAlpha) {
              wallFlashAlpha = flash;
              hitFromSide = ef.playerIndex === 0 ? "left" : "right";
            }
            const pop = hitAge < 150 ? 1 + 0.28 * Math.exp(-hitAge / 55) * scale : 1;
            if (pop > inBadgeScale) inBadgeScale = pop;
          }
        }
      } else if (ef.type === "junk_spawned" && ef.playerIndex === playerIndex) {
        const age = timeMs - ef.timeMs;
        if (age >= 0 && age <= 135) {
          const p = age / 135;
          const thud = Math.cos(p * Math.PI * 2.2) * Math.exp(-p * 5.4);
          offsetY += (isYou ? 3.8 : 5.2) * thud * scale;
        }
      }
    }
    const capX = (isYou ? 7.5 : 16) * scale;
    const capY = 6 * scale;
    return {
      offsetX: clamp8(offsetX, -capX, capX),
      offsetY: clamp8(offsetY, -capY, capY),
      wallFlashAlpha: clamp8(wallFlashAlpha, 0, 1),
      hitFromSide,
      inBadgeScale: clamp8(inBadgeScale, 1, 1.32)
    };
  }
  getScreenShake(effects, timeMs, intensityPct) {
    const scale = clamp8(intensityPct, 0, 150) / 100;
    if (scale <= 0) return {
      x: 0,
      y: 0,
      clashFlash: 0
    };
    let sx = 0;
    let sy = 0;
    let clashFlash = 0;
    for (const ef of effects) {
      if (ef.type === "attack_sent") {
        const spec = tierSpec(ef.tier);
        const hitAge = timeMs - (ef.timeMs + ATTACK_FLIGHT_MS);
        if (hitAge >= 0 && hitAge <= spec.shakeDurMs) {
          const p = hitAge / spec.shakeDurMs;
          const decay = Math.exp(-p * 4.6);
          const dir = ef.playerIndex === 0 ? 1 : -1;
          const tSec = hitAge / 1e3;
          sx += dir * spec.shakePx * decay * Math.cos(2 * Math.PI * 43 * tSec) * scale;
          sy += spec.shakePx * 0.52 * decay * Math.sin(2 * Math.PI * 37 * tSec + ef.id) * scale;
          const cf = Math.max(0, 1 - hitAge / 120) * (ef.tier === "overdrive" ? 1 : 0.55);
          if (cf > clashFlash) clashFlash = cf;
        }
      } else if (ef.type === "attack_canceled") {
        const age = timeMs - (ef.timeMs + 45);
        if (age >= 0 && age <= 140) {
          const p = age / 140;
          const decay = Math.exp(-p * 5);
          const tSec = age / 1e3;
          sx += 2.6 * decay * Math.sin(2 * Math.PI * 48 * tSec) * scale;
          sy += 1.1 * decay * Math.cos(2 * Math.PI * 39 * tSec) * scale;
          const cf = Math.max(0, 1 - age / 130) * 0.85;
          if (cf > clashFlash) clashFlash = cf;
        }
      } else if (ef.type === "junk_spawned") {
        const age = timeMs - ef.timeMs;
        if (age >= 0 && age <= 120) {
          const p = age / 120;
          const decay = Math.exp(-p * 5.2);
          const tSec = age / 1e3;
          sy += 2.2 * decay * Math.cos(2 * Math.PI * 41 * tSec) * scale;
        }
      }
    }
    const maxShake = 7.5 * scale;
    return {
      x: clamp8(sx, -maxShake, maxShake),
      y: clamp8(sy, -maxShake * 0.8, maxShake * 0.8),
      clashFlash: clamp8(clashFlash, 0, 1)
    };
  }
  renderProjectilesAndImpacts(ctx, snapshot, geom, locale) {
    const timeMs = snapshot.timeMs;
    for (const ef of snapshot.effects) {
      const age = timeMs - ef.timeMs;
      if (age < 0 || age > 1050) continue;
      if (ef.type === "attack_canceled") {
        this.drawCancelClash(ctx, ef, age, geom, locale);
      } else if (ef.type === "attack_sent") {
        this.drawAttackVolleyAndImpact(ctx, ef, age, geom);
      }
    }
  }
  drawCancelClash(ctx, ef, age, geom, locale) {
    if (age > 780) return;
    const p = age / 780;
    const inv = 1 - p;
    const cx = geom.towerCenterX;
    const cy = geom.midY;
    ctx.save();
    ctx.globalAlpha = inv;
    ctx.strokeStyle = C2.volt;
    ctx.lineWidth = 2.8 * inv + 0.8;
    drawDiamond(ctx, cx, cy, 14 + p * 54, false, true);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6 * inv;
    drawDiamond(ctx, cx, cy, 8 + p * 34, false, true);
    if (age < 260) {
      const sp = age / 260;
      ctx.strokeStyle = C2.volt;
      ctx.lineWidth = 2 * (1 - sp);
      for (let i = 0; i < 8; i++) {
        const ang = i / 8 * Math.PI * 2 + 0.3;
        const r0 = 10 + sp * 18;
        const r1 = 22 + sp * 46;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
    }
    ctx.font = `900 12px ${FONT_MONO}`;
    ctx.textAlign = "center";
    ctx.fillStyle = C2.volt;
    ctx.fillText(t(locale, "hud_shield_cancel", {
      amount: ef.amount
    }), cx, cy - 22 - p * 22);
    ctx.restore();
  }
  drawAttackVolleyAndImpact(ctx, ef, age, geom) {
    const spec = tierSpec(ef.tier);
    const fromLeft = ef.playerIndex === 0;
    const x0 = fromLeft ? geom.leftAttachX : geom.rightAttachX;
    const x1 = fromLeft ? geom.rightAttachX : geom.leftAttachX;
    const mainCol = fromLeft ? C2.blue1P : C2.red2P;
    const accentCol = ef.tier === "overdrive" ? C2.volt : "#ffffff";
    const leadBolt = computeBoltTrajectory(ef.id, 0, spec.bolts, x0, x1, geom);
    const minImpactY = geom.playTop !== void 0 ? geom.playTop + 34 : geom.midY - 155;
    ctx.save();
    if (age <= 120) {
      const mp = age / 120;
      ctx.globalAlpha = 1 - mp;
      ctx.fillStyle = mainCol;
      drawDiamond(ctx, x0, leadBolt.yStart, 10 + mp * 18, false, true);
      ctx.fillStyle = "#ffffff";
      drawDiamond(ctx, x0, leadBolt.yStart, 6 * (1 - mp), true, false);
    }
    for (let b = 0; b < spec.bolts; b++) {
      const bDelay = b * spec.staggerMs;
      const bAge = age - bDelay;
      if (bAge < 0 || bAge > ATTACK_FLIGHT_MS) continue;
      const u = clamp8(bAge / ATTACK_FLIGHT_MS, 0, 1);
      const prog = Math.pow(u, 1.85);
      const { yStart, yEnd, ctrlX, ctrlY } = b === 0 ? leadBolt : computeBoltTrajectory(ef.id, b, spec.bolts, x0, x1, geom);
      const evalPos = (tVal) => {
        const inv = 1 - tVal;
        return [
          inv * inv * x0 + 2 * inv * tVal * ctrlX + tVal * tVal * x1,
          inv * inv * yStart + 2 * inv * tVal * ctrlY + tVal * tVal * yEnd
        ];
      };
      const tailLen = 0.28;
      const steps = 6;
      for (let s = 0; s < steps; s++) {
        const tA = Math.max(0, prog - tailLen * (1 - s / steps));
        const tB = Math.max(0, prog - tailLen * (1 - (s + 1) / steps));
        const [ax, ay] = evalPos(tA);
        const [bx, by] = evalPos(tB);
        ctx.globalAlpha = (s + 1) / steps * 0.85;
        ctx.strokeStyle = s >= steps - 2 ? accentCol : mainCol;
        ctx.lineWidth = (ef.tier === "overdrive" ? 6.5 : ef.tier === "assault" ? 5 : 3.8) * ((s + 1) / steps);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
      const [hx, hy] = evalPos(prog);
      ctx.globalAlpha = 1;
      ctx.fillStyle = mainCol;
      drawDiamond(ctx, hx, hy, ef.tier === "overdrive" ? 9 : 7, true, false);
      ctx.fillStyle = "#ffffff";
      drawDiamond(ctx, hx, hy, ef.tier === "overdrive" ? 4.5 : 3.5, true, false);
    }
    const hitAge = age - ATTACK_FLIGHT_MS;
    if (hitAge >= 0 && hitAge <= 460) {
      const hp = hitAge / 460;
      const inv = 1 - hp;
      const impactY = leadBolt.yEnd;
      const dir = fromLeft ? 1 : -1;
      if (hitAge <= 200) {
        const fp = hitAge / 200;
        ctx.globalAlpha = (1 - fp) * 0.95;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x1 - 2.5, impactY - (36 + fp * 56), 5, (36 + fp * 56) * 2);
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 2.6 * (1 - fp);
        drawDiamond(ctx, x1, impactY, 12 + fp * (ef.tier === "overdrive" ? 46 : 30), false, true);
      }
      if (hitAge <= 320) {
        const sp = hitAge / 320;
        const tSec = hitAge / 1e3;
        for (let i = 0; i < spec.shards; i++) {
          const r1 = detRand(ef.id, i * 3 + 1);
          const r2 = detRand(ef.id, i * 3 + 2);
          const r3 = detRand(ef.id, i * 3 + 3);
          const spreadAng = (r1 - 0.5) * Math.PI * 0.88;
          const speed = 130 + r2 * (ef.tier === "overdrive" ? 280 : 195);
          const vx = Math.cos(spreadAng) * speed * (i % 3 === 0 ? dir * 0.55 : -dir * 0.85);
          const vy = Math.sin(spreadAng) * speed;
          const sx = x1 + vx * tSec;
          const sy = impactY + vy * tSec + 220 * tSec * tSec;
          const sz = (2.4 + r3 * 3.4) * (1 - sp * 0.55);
          ctx.globalAlpha = (1 - sp) * 0.95;
          ctx.fillStyle = i % 3 === 0 ? "#ffffff" : i % 2 === 0 ? accentCol : mainCol;
          drawDiamond(ctx, sx, sy, sz, true, false);
        }
      }
      ctx.globalAlpha = inv;
      ctx.textAlign = "center";
      ctx.font = `900 ${ef.tier === "overdrive" ? 16 : 13}px ${FONT_MONO}`;
      ctx.fillStyle = accentCol;
      const popX = x1 - dir * 24;
      const popY = Math.max(minImpactY + 14, impactY - 18 - hp * 30);
      ctx.fillText(`+${ef.amount} AP!`, popX, popY);
    }
    ctx.restore();
  }
};

// src/web/audio_synth.ts
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
function addEnvelopeSample(bufL, bufR, sampleRate, startSec, durSec, fn) {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(bufL.length, Math.floor((startSec + durSec) * sampleRate));
  const total = Math.max(1, endIdx - startIdx);
  for (let i = startIdx; i < endIdx; i++) {
    const t2 = (i - startIdx) / sampleRate;
    const progress = (i - startIdx) / total;
    const [l, r] = fn(t2, progress);
    bufL[i] += l;
    bufR[i] += r;
  }
}
var ProceduralAudioSynth = class {
  ctx;
  outputResolver;
  sfxBuffers;
  songBufferCache;
  constructor(ctx, outputResolver) {
    this.ctx = ctx;
    this.outputResolver = outputResolver;
    this.sfxBuffers = /* @__PURE__ */ new Map();
    this.songBufferCache = /* @__PURE__ */ new Map();
    this.initSfx();
  }
  getOutputNode(channel) {
    return this.outputResolver ? this.outputResolver(channel) : this.ctx.destination;
  }
  initSfx() {
    const sr = this.ctx.sampleRate;
    this.sfxBuffers.set("hit_pure", this.makeBuffer(sr, 0.065, (t2, p) => {
      const atk = Math.exp(-p * 12);
      const clickEnv = Math.exp(-p * 34);
      const noise = Math.sin(t2 * 91273.3) * Math.cos(t2 * 47311.7) * 0.45 * clickEnv;
      const body = Math.sin(2 * Math.PI * (2350 - 1150 * p) * t2) * 0.55 + Math.sin(2 * Math.PI * 360 * t2) * 0.35;
      const sig = Math.tanh((body * atk + noise) * 1.15);
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("hit_perfect", this.makeBuffer(sr, 0.06, (t2, p) => {
      const atk = Math.exp(-p * 13);
      const clickEnv = Math.exp(-p * 32);
      const noise = Math.sin(t2 * 84317.1) * Math.cos(t2 * 39113.9) * 0.38 * clickEnv;
      const body = Math.sin(2 * Math.PI * (1900 - 950 * p) * t2) * 0.52 + Math.sin(2 * Math.PI * 300 * t2) * 0.32;
      const sig = Math.tanh((body * atk + noise) * 1.1);
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("hit_great", this.makeBuffer(sr, 0.055, (t2, p) => {
      const atk = Math.exp(-p * 14);
      const body = Math.sin(2 * Math.PI * (1420 - 680 * p) * t2) * 0.48 + Math.sin(2 * Math.PI * 240 * t2) * 0.28;
      const sig = Math.tanh(body * atk);
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("hit_good", this.makeBuffer(sr, 0.05, (t2, p) => {
      const atk = Math.exp(-p * 15);
      const body = Math.sin(2 * Math.PI * (920 - 440 * p) * t2) * 0.42;
      return [
        body * atk,
        body * atk
      ];
    }));
    this.sfxBuffers.set("hit_meh", this.makeBuffer(sr, 0.045, (t2, p) => {
      const atk = Math.exp(-p * 16);
      const body = Math.sin(2 * Math.PI * (640 - 260 * p) * t2) * 0.34;
      return [
        body * atk,
        body * atk
      ];
    }));
    this.sfxBuffers.set("metro_accent", this.makeBuffer(sr, 0.055, (t2, p) => {
      const atk = Math.exp(-p * 16);
      const sig = (Math.sin(2 * Math.PI * 1320 * t2) * 0.55 + Math.sin(2 * Math.PI * 2640 * t2) * 0.25) * atk;
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("metro_beat", this.makeBuffer(sr, 0.045, (t2, p) => {
      const atk = Math.exp(-p * 18);
      const sig = (Math.sin(2 * Math.PI * 880 * t2) * 0.48 + Math.sin(2 * Math.PI * 1760 * t2) * 0.2) * atk;
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("hit_junk", this.makeBuffer(sr, 0.1, (t2, p) => {
      const atk = Math.exp(-p * 10);
      const snap = Math.sin(t2 * 98171.5) * Math.cos(t2 * 51349.2) * 0.48 * Math.exp(-p * 34);
      const chime = Math.sin(2 * Math.PI * 1920 * t2) * 0.36 + Math.sin(2 * Math.PI * 2880 * t2) * 0.25 + Math.sin(2 * Math.PI * 3840 * t2) * 0.14;
      const sig = Math.tanh((chime * atk + snap) * 1.2);
      return [
        sig * 0.96,
        sig * 1.04
      ];
    }));
    this.sfxBuffers.set("hit_hold_ok", this.makeBuffer(sr, 0.075, (t2, p) => {
      const atk = Math.exp(-p * 12);
      const sig = (Math.sin(2 * Math.PI * 1568 * t2) * 0.28 + Math.sin(2 * Math.PI * 2349 * t2) * 0.2) * atk;
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("hit_hold_break", this.makeBuffer(sr, 0.09, (t2, p) => {
      const atk = Math.exp(-p * 10);
      const sig = Math.sin(2 * Math.PI * (190 - 80 * p) * t2) * 0.42 * atk;
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("tap", this.sfxBuffers.get("hit_perfect"));
    this.sfxBuffers.set("junk_hit", this.sfxBuffers.get("hit_junk"));
    this.sfxBuffers.set("send_skirmish", this.makeBuffer(sr, 0.2, (t2, p) => {
      const latchEnv = Math.exp(-t2 * 145);
      const latch = (Math.sin(2 * Math.PI * (1450 - 700 * p) * t2) * 0.55 + Math.sin(t2 * 94111.3) * 0.45) * latchEnv;
      const whooshEnv = Math.min(1, p * 9) * (1 - p * 0.65);
      const freq = 360 + 680 * p * p;
      const whip = Math.sin(2 * Math.PI * freq * t2) * 0.32 * whooshEnv;
      const sig = Math.tanh((latch + whip) * 1.15);
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("send_assault", this.makeBuffer(sr, 0.22, (t2, p) => {
      const latchEnv = Math.exp(-t2 * 130);
      const latch = (Math.sin(2 * Math.PI * (1620 - 800 * p) * t2) * 0.62 + Math.sin(t2 * 97313.7) * 0.52) * latchEnv;
      const whooshEnv = Math.min(1, p * 8) * (1 - p * 0.45);
      const freq = 300 + 960 * p * p;
      const whip = (Math.sin(2 * Math.PI * freq * t2) + 0.45 * Math.sin(4 * Math.PI * freq * t2)) * 0.3 * whooshEnv;
      const sig = Math.tanh((latch + whip) * 1.25);
      return [
        sig * 0.96,
        sig * 1.04
      ];
    }));
    this.sfxBuffers.set("send_overdrive", this.makeBuffer(sr, 0.24, (t2, p) => {
      const latchEnv = Math.exp(-t2 * 115);
      const latch = (Math.sin(2 * Math.PI * 1850 * t2) * 0.65 + Math.sin(t2 * 101119.3) * 0.58) * latchEnv;
      const whooshEnv = Math.min(1, p * 7) * (1 - p * 0.35);
      const f1 = 220 + 1120 * p * p;
      const f2 = 330 + 1480 * p * p;
      const whip = (Math.sin(2 * Math.PI * f1 * t2) + 0.65 * Math.sin(2 * Math.PI * f2 * t2)) * 0.28 * whooshEnv;
      const sig = Math.tanh((latch + whip) * 1.32);
      return [
        sig * 0.94,
        sig * 1.06
      ];
    }));
    const makeKaLaImpact = (durSec, subAmp, clack2Sec, clack3Sec, drive) => this.makeBuffer(sr, durSec, (t2) => {
      let s = 0;
      const kaCrack = Math.sin(t2 * 97313.3) * Math.cos(t2 * 53197.1) * 0.72 * Math.exp(-t2 * 165);
      const kaKnock = Math.sin(2 * Math.PI * (1460 - 920 * Math.min(1, t2 / 0.038)) * t2) * 0.52 * Math.exp(-t2 * 78);
      const kaSub = Math.sin(2 * Math.PI * (132 - 74 * Math.min(1, t2 / 0.085)) * t2) * subAmp * Math.exp(-t2 * 28);
      s += kaCrack + kaKnock + kaSub;
      if (t2 >= clack2Sec) {
        const lt = t2 - clack2Sec;
        const laSnap = Math.sin(lt * 104729.7) * Math.cos(lt * 43271.3) * 0.65 * Math.exp(-lt * 175);
        const laBody = (Math.sin(2 * Math.PI * (2180 - 1100 * Math.min(1, lt / 0.045)) * lt) * 0.5 + Math.sin(2 * Math.PI * 3260 * lt) * 0.26) * Math.exp(-lt * 46);
        s += laSnap + laBody;
      }
      if (clack3Sec !== null && t2 >= clack3Sec) {
        const ct = t2 - clack3Sec;
        const cSnap = Math.sin(ct * 88211.1) * 0.45 * Math.exp(-ct * 140);
        const cRing = (Math.sin(2 * Math.PI * 1760 * ct) * 0.3 + Math.sin(2 * Math.PI * 2640 * ct) * 0.22 + Math.sin(2 * Math.PI * 74 * ct) * 0.48) * Math.exp(-ct * 18);
        s += cSnap + cRing;
      }
      const out = Math.tanh(s * drive);
      return [
        out * 0.97,
        out * 1.03
      ];
    });
    this.sfxBuffers.set("impact_skirmish", makeKaLaImpact(0.17, 0.42, 0.042, null, 1.18));
    this.sfxBuffers.set("impact_assault", makeKaLaImpact(0.22, 0.58, 0.038, null, 1.3));
    this.sfxBuffers.set("impact_overdrive", makeKaLaImpact(0.3, 0.72, 0.036, 0.074, 1.42));
    this.sfxBuffers.set("cancel", this.makeBuffer(sr, 0.24, (t2) => {
      const parry = (Math.sin(2 * Math.PI * 1960 * t2) * 0.42 + Math.sin(2 * Math.PI * 2940 * t2) * 0.3 + Math.sin(t2 * 91813.3) * 0.35 * Math.exp(-t2 * 140)) * Math.exp(-t2 * 26);
      const punch = Math.sin(2 * Math.PI * 112 * t2) * 0.36 * Math.exp(-t2 * 32);
      let snap2 = 0;
      if (t2 >= 0.034) {
        const lt = t2 - 0.034;
        snap2 = Math.sin(2 * Math.PI * (1320 + 440 * Math.min(1, lt / 0.06)) * lt) * 0.38 * Math.exp(-lt * 34);
      }
      const sig = Math.tanh((parry + punch + snap2) * 1.22);
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("junk_lock", this.makeBuffer(sr, 0.19, (t2) => {
      const c1 = (Math.sin(2 * Math.PI * (760 - 380 * Math.min(1, t2 / 0.035)) * t2) * 0.52 + Math.sin(t2 * 87113.1) * 0.35 * Math.exp(-t2 * 160)) * Math.exp(-t2 * 58);
      let c2 = 0;
      if (t2 >= 0.044) {
        const lt = t2 - 0.044;
        c2 = (Math.sin(2 * Math.PI * (540 - 250 * Math.min(1, lt / 0.045)) * lt) * 0.55 + Math.sin(2 * Math.PI * 118 * lt) * 0.38) * Math.exp(-lt * 38);
      }
      const sig = Math.tanh((c1 + c2) * 1.18);
      return [
        sig,
        sig
      ];
    }));
    this.sfxBuffers.set("preview_music", this.makeBuffer(sr, 0.55, (t2, p) => {
      const notes = [
        {
          start: 0,
          freq: midiToFreq(62)
        },
        {
          start: 0.065,
          freq: midiToFreq(69)
        },
        {
          start: 0.13,
          freq: midiToFreq(76)
        },
        {
          start: 0.195,
          freq: midiToFreq(78)
        }
      ];
      let l = 0;
      let r = 0;
      for (let idx = 0; idx < notes.length; idx++) {
        const n = notes[idx];
        if (t2 < n.start) continue;
        const nt = t2 - n.start;
        const env = Math.min(1, nt * 85) * Math.exp(-nt * 6.8);
        const sawL = nt * n.freq * 0.997 % 1 * 2 - 1;
        const sawR = nt * n.freq * 1.003 % 1 * 2 - 1;
        const sine = Math.sin(2 * Math.PI * n.freq * nt);
        const panBias = idx % 2 === 0 ? 0.92 : 1.08;
        l += (sawL * 0.22 + sine * 0.42) * env * panBias;
        r += (sawR * 0.22 + sine * 0.42) * env * (2 - panBias);
      }
      const subEnv = Math.min(1, t2 * 40) * Math.exp(-t2 * 4.5);
      const sub = Math.sin(2 * Math.PI * midiToFreq(38) * t2) * 0.34 * subEnv;
      const tailFade = Math.min(1, (1 - p) * 10);
      return [
        Math.tanh((l + sub) * 0.85) * tailFade,
        Math.tanh((r + sub) * 0.85) * tailFade
      ];
    }));
    this.sfxBuffers.set("preview_master", this.makeBuffer(sr, 0.32, (t2, p) => {
      const env1 = Math.min(1, t2 * 140) * Math.exp(-t2 * 14);
      const tone1 = Math.sin(2 * Math.PI * 440 * t2) * 0.46 + Math.sin(2 * Math.PI * 880 * t2) * 0.2;
      let tone2 = 0;
      if (t2 >= 0.08) {
        const t22 = t2 - 0.08;
        const env2 = Math.min(1, t22 * 140) * Math.exp(-t22 * 12);
        tone2 = (Math.sin(2 * Math.PI * 659.25 * t22) * 0.48 + Math.sin(2 * Math.PI * 1318.5 * t22) * 0.22) * env2;
      }
      const fade = Math.min(1, (1 - p) * 12);
      const sig = Math.tanh((tone1 * env1 + tone2) * 0.92) * fade;
      return [
        sig,
        sig
      ];
    }));
  }
  makeBuffer(sampleRate, durSec, fn) {
    const len = Math.max(1, Math.floor(durSec * sampleRate));
    const buf = this.ctx.createBuffer(2, len, sampleRate);
    const l = buf.getChannelData(0);
    const r = buf.getChannelData(1);
    for (let i = 0; i < len; i++) {
      const [lv, rv] = fn(i / sampleRate, i / len);
      l[i] = lv;
      r[i] = rv;
    }
    return buf;
  }
  playSfx(name, gainValue = 0.45, delayMs = 0, channel) {
    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    gain.connect(this.getOutputNode(channel ?? inferSfxChannel(name)));
    const delaySec = Math.max(0, delayMs) / 1e3;
    src.start(delaySec > 0 ? this.ctx.currentTime + delaySec : 0);
  }
  playMetronomeAt(isAccent, ctxTimeSec, gainValue = 0.55) {
    const buf = this.sfxBuffers.get(isAccent ? "metro_accent" : "metro_beat");
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    gain.connect(this.getOutputNode("metronome"));
    src.start(Math.max(this.ctx.currentTime, ctxTimeSec));
  }
  playPannedSfx(name, gainValue = 0.45, delayMs = 0, pan = 0, channel) {
    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    const dest = this.getOutputNode(channel ?? inferSfxChannel(name));
    if (pan !== 0 && typeof this.ctx.createStereoPanner === "function") {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(panner);
      panner.connect(dest);
    } else {
      gain.connect(dest);
    }
    const delaySec = Math.max(0, delayMs) / 1e3;
    src.start(delaySec > 0 ? this.ctx.currentTime + delaySec : 0);
  }
  playAttackSent(tier, gainValue = 0.48) {
    this.playSfx(`send_${tier}`, gainValue, 0, "combat");
  }
  /**
   * Plays the full 2-stage Tetris-style attack audio sequence:
   * 1) Immediate mechanical launch click + whip panned toward attacker (0ms)
   * 2) Sample-accurate "KA-LA!" collision crunch panned toward defender (+210ms)
   */
  playAttackImpactSequence(tier, attackerIndex, isYouInvolved = true) {
    const launchPan = attackerIndex === 0 ? -0.18 : 0.18;
    const impactPan = attackerIndex === 0 ? 0.24 : -0.24;
    const launchGain = isYouInvolved ? 0.46 : 0.3;
    const impactGain = isYouInvolved ? 0.64 : 0.44;
    this.playPannedSfx(`send_${tier}`, launchGain, 0, launchPan, "combat");
    this.playPannedSfx(`impact_${tier}`, impactGain, ATTACK_FLIGHT_MS, impactPan, "combat");
  }
  playCalibrationHit(tier, gainValue = 0.62, delayMs = 0) {
    if (tier === "miss") return;
    const key = tier === "purePerfect" ? "hit_pure" : tier === "perfect" ? "hit_perfect" : tier === "great" ? "hit_great" : tier === "good" ? "hit_good" : "hit_meh";
    this.playSfx(key, gainValue, delayMs, "hitsound");
  }
  playHitSound(popup, gainValue = 0.62, delayMs = 0) {
    if (popup.holdEvent === "hold_complete") {
      this.playSfx("hit_hold_ok", gainValue * 0.72, delayMs, "hitsound");
      return;
    }
    if (popup.holdEvent === "hold_break") {
      this.playSfx("hit_hold_break", gainValue * 0.75, delayMs, "hitsound");
      return;
    }
    if (popup.judgement === "miss") return;
    if (popup.source === "junk") {
      this.playSfx("hit_junk", gainValue, delayMs, "hitsound");
      return;
    }
    this.playCalibrationHit(popup.judgement, gainValue, delayMs);
  }
  playChannelPreview(channel) {
    switch (channel) {
      case "master":
        this.playSfx("preview_master", 0.65, 0, "master");
        return;
      case "music":
        this.playSfx("preview_music", 0.78, 0, "music");
        return;
      case "hitsound":
        this.playSfx("hit_pure", 0.68, 0, "hitsound");
        return;
      case "combat":
        this.playPannedSfx("impact_assault", 0.64, 0, 0, "combat");
        return;
      case "metronome":
        this.playSfx("metro_accent", 0.6, 0, "metronome");
        return;
    }
  }
  synthesizeSong(song) {
    const cacheKey = song.groupId ?? song.id;
    const cached = this.songBufferCache.get(cacheKey);
    if (cached) return cached;
    const sr = this.ctx.sampleRate;
    const totalSamples = Math.ceil((song.durationMs + 500) / 1e3 * sr);
    const buf = this.ctx.createBuffer(2, totalSamples, sr);
    const bufL = buf.getChannelData(0);
    const bufR = buf.getChannelData(1);
    for (const ev of song.padEvents) {
      const freq = midiToFreq(ev.midi);
      const startSec = ev.timeMs / 1e3;
      const durSec = ev.durationMs / 1e3;
      const vel = ev.velocity * 0.16;
      addEnvelopeSample(bufL, bufR, sr, startSec, durSec, (t2, p) => {
        const atk = Math.min(1, p * 8);
        const rel = Math.min(1, (1 - p) * 6);
        const env = atk * rel * vel;
        const l = Math.sin(2 * Math.PI * freq * 0.997 * t2) + 0.35 * Math.sin(4 * Math.PI * freq * t2);
        const r = Math.sin(2 * Math.PI * freq * 1.003 * t2) + 0.35 * Math.sin(4 * Math.PI * freq * t2);
        return [
          l * env,
          r * env
        ];
      });
    }
    for (const ev of song.bassEvents) {
      const freq = midiToFreq(ev.midi);
      const startSec = ev.timeMs / 1e3;
      const durSec = ev.durationMs / 1e3;
      const vel = ev.velocity * 0.28;
      addEnvelopeSample(bufL, bufR, sr, startSec, durSec, (t2, p) => {
        const env = Math.min(1, p * 25) * Math.exp(-p * 3.2) * vel;
        const phase = t2 * freq % 1;
        const saw = (phase * 2 - 1) * 0.35;
        const sub = Math.sin(2 * Math.PI * freq * t2) * 0.75;
        const s = (saw + sub) * env;
        return [
          s,
          s
        ];
      });
    }
    for (const ev of song.leadEvents) {
      const freq = midiToFreq(ev.midi);
      const startSec = ev.timeMs / 1e3;
      const durSec = ev.durationMs / 1e3;
      const vel = ev.velocity * 0.24;
      addEnvelopeSample(bufL, bufR, sr, startSec, durSec, (t2, p) => {
        const env = Math.min(1, p * 35) * Math.exp(-p * 3.8) * vel;
        const p1 = t2 * freq % 1 * 2 - 1;
        const p2 = t2 * freq * 1.005 % 1 * 2 - 1;
        const sq = Math.sin(2 * Math.PI * freq * t2) > 0 ? 0.3 : -0.3;
        const l = (p1 * 0.5 + sq * 0.35 + Math.sin(2 * Math.PI * freq * t2) * 0.4) * env;
        const r = (p2 * 0.5 + sq * 0.35 + Math.sin(2 * Math.PI * freq * t2) * 0.4) * env;
        return [
          l,
          r
        ];
      });
    }
    for (const d of song.drumEvents) {
      const startSec = d.timeMs / 1e3;
      if (d.type === "kick") {
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.16, (t2, p) => {
          const freq = 48 + 115 * Math.exp(-p * 18);
          const env = Math.exp(-p * 9) * d.velocity * 0.48;
          const s = Math.sin(2 * Math.PI * freq * t2) * env;
          return [
            s,
            s
          ];
        });
      } else if (d.type === "snare") {
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.14, (t2, p) => {
          const env = Math.exp(-p * 11) * d.velocity * 0.28;
          const body = Math.sin(2 * Math.PI * (190 - 40 * p) * t2) * 0.55;
          const noise = Math.sin(t2 * 98713.17) * Math.cos(t2 * 43117.31) * 0.75;
          const s = (body + noise) * env;
          return [
            s * 0.96,
            s * 1.04
          ];
        });
      } else if (d.type === "hat") {
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.045, (t2, p) => {
          const env = Math.exp(-p * 16) * d.velocity * 0.14;
          const noise = Math.sin(t2 * 141317.9) * Math.cos(t2 * 79111.7);
          return [
            noise * env * 0.9,
            noise * env * 1.1
          ];
        });
      } else {
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.65, (t2, p) => {
          const env = Math.exp(-p * 4.5) * d.velocity * 0.22;
          const noise = Math.sin(t2 * 123457.1) * Math.cos(t2 * 67311.9);
          return [
            noise * env * 1.05,
            noise * env * 0.95
          ];
        });
      }
    }
    for (let i = 0; i < totalSamples; i++) {
      bufL[i] = Math.tanh(bufL[i] * 0.95);
      bufR[i] = Math.tanh(bufR[i] * 0.95);
    }
    this.songBufferCache.set(cacheKey, buf);
    return buf;
  }
};

// src/web/keybinds.ts
var DEFAULT_LANE_KEYBINDS = [
  "KeyD",
  "KeyF",
  "KeyJ",
  "KeyK"
];
var DEFAULT_FIRE_KEY = "Space";
var DEFAULT_KEYBIND_CONFIG = {
  lanes: [
    ...DEFAULT_LANE_KEYBINDS
  ],
  fire: DEFAULT_FIRE_KEY
};
var KEYBIND_PRESETS = [
  {
    id: "dfjk",
    label: "DFJK",
    keys: [
      "KeyD",
      "KeyF",
      "KeyJ",
      "KeyK"
    ]
  },
  {
    id: "askl",
    label: "ASKL",
    keys: [
      "KeyA",
      "KeyS",
      "KeyK",
      "KeyL"
    ]
  },
  {
    id: "zxdot",
    label: "ZX./",
    keys: [
      "KeyZ",
      "KeyX",
      "Period",
      "Slash"
    ]
  }
];
var RESERVED_SYSTEM_CODES = /* @__PURE__ */ new Set([
  "Escape",
  "Tab",
  "Enter",
  "NumpadEnter",
  "Backspace",
  "Delete",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "ContextMenu",
  "PrintScreen",
  "Pause",
  "MetaLeft",
  "MetaRight",
  "OSLeft",
  "OSRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight"
]);
var FUNCTION_KEY_RE = /^F([1-9]|1[0-2])$/;
function getKeyRejectionReason(code) {
  if (!code || code === "Unidentified") return "invalid";
  if (RESERVED_SYSTEM_CODES.has(code) || FUNCTION_KEY_RE.test(code)) {
    return "reserved_system";
  }
  return null;
}
function isBindableKeyCode(code) {
  return getKeyRejectionReason(code) === null;
}
function sanitizeLaneKeybinds(raw) {
  if (!Array.isArray(raw) || raw.length !== 4) {
    return [
      ...DEFAULT_LANE_KEYBINDS
    ];
  }
  const normalized = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of raw) {
    if (typeof item !== "string" || !isBindableKeyCode(item) || seen.has(item)) {
      return [
        ...DEFAULT_LANE_KEYBINDS
      ];
    }
    seen.add(item);
    normalized.push(item);
  }
  return [
    normalized[0],
    normalized[1],
    normalized[2],
    normalized[3]
  ];
}
function sanitizeKeybindConfig(rawLanes, rawFire) {
  const lanes = sanitizeLaneKeybinds(rawLanes);
  if (typeof rawFire === "string" && isBindableKeyCode(rawFire) && !lanes.includes(rawFire)) {
    return {
      lanes,
      fire: rawFire
    };
  }
  if (!lanes.includes(DEFAULT_FIRE_KEY)) {
    return {
      lanes,
      fire: DEFAULT_FIRE_KEY
    };
  }
  return {
    lanes: [
      ...DEFAULT_LANE_KEYBINDS
    ],
    fire: DEFAULT_FIRE_KEY
  };
}
function cloneConfig(c) {
  return {
    lanes: [
      c.lanes[0],
      c.lanes[1],
      c.lanes[2],
      c.lanes[3]
    ],
    fire: c.fire
  };
}
function assignKeybind(current, target, code) {
  const next = cloneConfig(current);
  const reason = getKeyRejectionReason(code);
  if (reason !== null) {
    return {
      accepted: false,
      config: next,
      reason
    };
  }
  const prevCode = target === "fire" ? current.fire : current.lanes[target];
  if (prevCode === code) {
    return {
      accepted: true,
      config: next,
      swappedWith: null
    };
  }
  let other = null;
  for (let i = 0; i < 4; i++) {
    if (target !== i && current.lanes[i] === code) {
      other = i;
      break;
    }
  }
  if (other === null && target !== "fire" && current.fire === code) {
    other = "fire";
  }
  if (target === "fire") {
    next.fire = code;
  } else {
    next.lanes[target] = code;
  }
  if (other !== null) {
    if (other === "fire") {
      next.fire = prevCode;
    } else {
      next.lanes[other] = prevCode;
    }
  }
  return {
    accepted: true,
    config: next,
    swappedWith: other
  };
}
function applyLanePreset(current, presetKeys) {
  const lanes = [
    presetKeys[0],
    presetKeys[1],
    presetKeys[2],
    presetKeys[3]
  ];
  const fire = lanes.includes(current.fire) ? DEFAULT_FIRE_KEY : current.fire;
  return {
    lanes,
    fire
  };
}
function buildKeyToLaneMap(keybinds) {
  return {
    [keybinds[0]]: 0,
    [keybinds[1]]: 1,
    [keybinds[2]]: 2,
    [keybinds[3]]: 3
  };
}
function getLaneForKeyCode(keybinds, code) {
  for (let i = 0; i < 4; i++) {
    if (keybinds[i] === code) return i;
  }
  return void 0;
}
var KEY_CODE_LABELS = {
  Space: "SPACE",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  IntlBackslash: "\\",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
  ArrowLeft: "\u2190",
  ArrowRight: "\u2192",
  ArrowUp: "\u2191",
  ArrowDown: "\u2193",
  ShiftLeft: "L\u21E7",
  ShiftRight: "R\u21E7",
  NumpadAdd: "N+",
  NumpadSubtract: "N-",
  NumpadMultiply: "N*",
  NumpadDivide: "N/",
  NumpadDecimal: "N."
};
function formatKeyCodeLabel(code) {
  if (code in KEY_CODE_LABELS) return KEY_CODE_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `N${code.slice(6)}`;
  return code.trim().toUpperCase().slice(0, 6) || "?";
}
function getLaneKeyLabels(keybinds) {
  return [
    formatKeyCodeLabel(keybinds[0]),
    formatKeyCodeLabel(keybinds[1]),
    formatKeyCodeLabel(keybinds[2]),
    formatKeyCodeLabel(keybinds[3])
  ];
}
function formatKeybindsSummary(keybinds, separator = " \xB7 ") {
  return getLaneKeyLabels(keybinds).join(separator);
}
function formatAllKeybindsSummary(config) {
  return `${formatKeybindsSummary(config.lanes)} + ${formatKeyCodeLabel(config.fire)}`;
}
function keybindsEqual(a, b) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

// src/web/page_transitions.ts
var BLADE_WIPE_2_4X = {
  wipeInMs: 360,
  holdMs: 60,
  flyOutMs: 385,
  settleMs: 275,
  settleDelayBaseMs: 48,
  settleStepMs: 28
};
var BATTLE_SHUTTER_4_0X = {
  closeMs: 660,
  holdMs: 160,
  openMs: 760,
  seamFlashMs: 440
};
var SCREEN_DEPTH = {
  title: 0,
  menu: 1,
  multiplayer: 2,
  singleplayer: 2,
  settings: 2,
  practice: 3,
  lobby: 3,
  match: 4,
  results: 5
};
var STAGGER_SELECTORS = {
  title: ".title-top, .title-center, .title-foot",
  menu: ".tree-header, .l3-blade",
  multiplayer: ".tree-header, .tree-notice, .l3-runway",
  singleplayer: ".tree-header, .l3-blade",
  practice: ".tree-header, .practice-grid > .f1-panel",
  lobby: ".tree-header, .lobby-grid > .f1-panel",
  settings: ".tree-header, .settings-nav, .settings-body",
  match: ".match-toolbar, #battle-canvas",
  results: ".results-hero, .res-card, .results-actions"
};
var navSeq = 0;
var activeTxAnims = [];
var modalTokens = /* @__PURE__ */ new WeakMap();
function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function cancelAnims(el) {
  if (!el || typeof el.getAnimations !== "function") return;
  for (const anim of el.getAnimations()) {
    try {
      anim.cancel();
    } catch {
    }
  }
}
function resetTxOverlays() {
  for (const anim of activeTxAnims) {
    try {
      anim.cancel();
    } catch {
    }
  }
  activeTxAnims = [];
  for (const id of [
    "page-tx-blade",
    "page-tx-shutter-l",
    "page-tx-shutter-r",
    "page-tx-shutter-seam"
  ]) {
    const el = document.getElementById(id);
    if (!el) continue;
    cancelAnims(el);
    el.style.opacity = "0";
  }
}
function nextPaintFrame() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
    } else {
      window.setTimeout(resolve, 16);
    }
  });
}
function waitTxMs(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, Math.max(0, ms)));
}
function focusPrimaryHeading(screenEl) {
  const heading = screenEl.querySelector("h1, h2");
  if (!heading) return;
  if (!heading.hasAttribute("tabindex")) {
    heading.setAttribute("tabindex", "-1");
  }
  try {
    heading.focus({
      preventScroll: true
    });
  } catch {
  }
}
function transitionBetweenScreens(prevId, nextId, screenEls2, animate, onMidpointSwap, transitionStyle = "auto") {
  const seq = ++navSeq;
  resetTxOverlays();
  for (const [id, el] of Object.entries(screenEls2)) {
    cancelAnims(el);
    el.classList.remove("screen-tx-cover", "screen-tx-staged");
    if (id !== nextId && id !== prevId) {
      el.classList.add("hidden");
    }
  }
  const prevEl = screenEls2[prevId];
  const nextEl = screenEls2[nextId];
  nextEl.classList.remove("hidden");
  const useT4BattleShutter = transitionStyle === "shutter" || transitionStyle === "auto" && nextId === "match";
  const blade = document.getElementById("page-tx-blade");
  const shL = document.getElementById("page-tx-shutter-l");
  const shR = document.getElementById("page-tx-shutter-r");
  const seam = document.getElementById("page-tx-shutter-seam");
  const overlayReady = useT4BattleShutter ? Boolean(shL && shR && typeof shL.animate === "function") : Boolean(blade && typeof blade.animate === "function");
  const canAnimate = animate && prevId !== nextId && !prefersReducedMotion() && typeof nextEl.animate === "function" && overlayReady;
  if (!canAnimate) {
    if (prevId !== nextId) {
      prevEl.classList.add("hidden");
    }
    onMidpointSwap?.();
    return;
  }
  nextEl.classList.add("screen-tx-staged");
  prevEl.classList.remove("hidden");
  prevEl.classList.add("screen-tx-cover");
  if (useT4BattleShutter && shL && shR) {
    const { closeMs, holdMs: holdMs2, openMs, seamFlashMs } = BATTLE_SHUTTER_4_0X;
    const p1L = shL.animate([
      {
        transform: "translateX(-106%)",
        opacity: 1
      },
      {
        transform: "translateX(0%)",
        opacity: 1
      }
    ], {
      duration: closeMs,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "forwards"
    });
    const p1R = shR.animate([
      {
        transform: "translateX(106%)",
        opacity: 1
      },
      {
        transform: "translateX(0%)",
        opacity: 1
      }
    ], {
      duration: closeMs,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "forwards"
    });
    activeTxAnims.push(p1L, p1R);
    void (async () => {
      await Promise.all([
        p1L.finished.catch(() => {
        }),
        p1R.finished.catch(() => {
        })
      ]);
      if (seq !== navSeq) return;
      prevEl.classList.remove("screen-tx-cover");
      prevEl.classList.add("hidden");
      nextEl.classList.remove("screen-tx-staged");
      onMidpointSwap?.();
      if (seam && typeof seam.animate === "function") {
        const seamAnim = seam.animate([
          {
            opacity: 0,
            transform: "skewX(-6deg) scaleY(0.18)"
          },
          {
            opacity: 1,
            transform: "skewX(-6deg) scaleY(1)",
            offset: 0.32
          },
          {
            opacity: 0,
            transform: "skewX(-6deg) scaleY(1)"
          }
        ], {
          duration: seamFlashMs,
          easing: "ease-out",
          fill: "none"
        });
        activeTxAnims.push(seamAnim);
      }
      await nextPaintFrame();
      if (seq !== navSeq) return;
      await nextPaintFrame();
      if (seq !== navSeq) return;
      await waitTxMs(holdMs2);
      if (seq !== navSeq) return;
      const p2L = shL.animate([
        {
          transform: "translateX(0%)",
          opacity: 1
        },
        {
          transform: "translateX(-108%)",
          opacity: 1,
          offset: 0.96
        },
        {
          transform: "translateX(-108%)",
          opacity: 0
        }
      ], {
        duration: openMs,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "none"
      });
      const p2R = shR.animate([
        {
          transform: "translateX(0%)",
          opacity: 1
        },
        {
          transform: "translateX(108%)",
          opacity: 1,
          offset: 0.96
        },
        {
          transform: "translateX(108%)",
          opacity: 0
        }
      ], {
        duration: openMs,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "none"
      });
      activeTxAnims.push(p2L, p2R);
      try {
        p1L.cancel();
      } catch {
      }
      try {
        p1R.cancel();
      } catch {
      }
      await Promise.all([
        p2L.finished.catch(() => {
        }),
        p2R.finished.catch(() => {
        })
      ]);
      if (seq === navSeq) {
        resetTxOverlays();
      }
    })();
    return;
  }
  if (!blade) return;
  const dir = SCREEN_DEPTH[nextId] >= SCREEN_DEPTH[prevId] ? 1 : -1;
  const { wipeInMs, holdMs, flyOutMs, settleMs, settleDelayBaseMs, settleStepMs } = BLADE_WIPE_2_4X;
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const bladeW = blade.offsetWidth || vw * 1.7;
  const skewShift = Math.ceil(vh * 0.16);
  const travelPx = Math.ceil((vw + bladeW) * 0.5 + skewShift + 24);
  const startX = -dir * travelPx;
  const endX = dir * travelPx;
  const p1 = blade.animate([
    {
      transform: `skewX(-14deg) translateX(${startX}px)`,
      opacity: 1
    },
    {
      transform: "skewX(-14deg) translateX(0px)",
      opacity: 1
    }
  ], {
    duration: wipeInMs,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    fill: "forwards"
  });
  activeTxAnims.push(p1);
  void (async () => {
    await p1.finished.catch(() => {
    });
    if (seq !== navSeq) return;
    prevEl.classList.remove("screen-tx-cover");
    prevEl.classList.add("hidden");
    nextEl.classList.remove("screen-tx-staged");
    onMidpointSwap?.();
    await nextPaintFrame();
    if (seq !== navSeq) return;
    await nextPaintFrame();
    if (seq !== navSeq) return;
    await waitTxMs(holdMs);
    if (seq !== navSeq) return;
    const p2 = blade.animate([
      {
        transform: "skewX(-14deg) translateX(0px)",
        opacity: 1
      },
      {
        transform: `skewX(-14deg) translateX(${endX}px)`,
        opacity: 1,
        offset: 0.96
      },
      {
        transform: `skewX(-14deg) translateX(${endX}px)`,
        opacity: 0
      }
    ], {
      duration: flyOutMs,
      easing: "cubic-bezier(0.42, 0, 0.2, 1)",
      fill: "none"
    });
    activeTxAnims.push(p2);
    try {
      p1.cancel();
    } catch {
    }
    const selector = STAGGER_SELECTORS[nextId];
    const items = Array.from(nextEl.querySelectorAll(selector));
    items.forEach((el, idx) => {
      cancelAnims(el);
      el.animate([
        {
          opacity: 0.88,
          translate: `${dir > 0 ? 14 : -14}px 0px`
        },
        {
          opacity: 1,
          translate: "0px 0px"
        }
      ], {
        duration: settleMs,
        delay: settleDelayBaseMs + idx * settleStepMs,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        fill: "backwards"
      });
    });
    focusPrimaryHeading(nextEl);
    await p2.finished.catch(() => {
    });
    if (seq === navSeq) {
      resetTxOverlays();
    }
  })();
}
function animateSettingsPaneSwitch(paneEl) {
  if (prefersReducedMotion() || typeof paneEl.animate !== "function") return;
  const rows = Array.from(paneEl.querySelectorAll(".st-row"));
  rows.forEach((row, idx) => {
    cancelAnims(row);
    row.animate([
      {
        opacity: 0,
        translate: "14px 0px"
      },
      {
        opacity: 1,
        translate: "0px 0px"
      }
    ], {
      duration: 185,
      delay: idx * 20,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      fill: "backwards"
    });
  });
}
function animateModalOpenAfterLayout(modalEl) {
  const tok = (modalTokens.get(modalEl) ?? 0) + 1;
  modalTokens.set(modalEl, tok);
  modalEl.removeAttribute("data-closing");
  cancelAnims(modalEl);
  const card = modalEl.querySelector(".modal-card");
  cancelAnims(card);
  if (prefersReducedMotion() || typeof modalEl.animate !== "function") return;
  modalEl.animate([
    {
      opacity: 0
    },
    {
      opacity: 1
    }
  ], {
    duration: 180,
    easing: "ease-out",
    fill: "none"
  });
  if (card && typeof card.animate === "function") {
    card.animate([
      {
        opacity: 0,
        translate: "0px 16px",
        scale: "0.95"
      },
      {
        opacity: 1,
        translate: "0px 0px",
        scale: "1"
      }
    ], {
      duration: 230,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      fill: "none"
    });
  }
}
function closeModalAnimated(modalEl, immediate = false) {
  const tok = (modalTokens.get(modalEl) ?? 0) + 1;
  modalTokens.set(modalEl, tok);
  const card = modalEl.querySelector(".modal-card");
  if (immediate || prefersReducedMotion() || modalEl.classList.contains("hidden") || typeof modalEl.animate !== "function") {
    cancelAnims(modalEl);
    cancelAnims(card);
    modalEl.removeAttribute("data-closing");
    modalEl.classList.add("hidden");
    return;
  }
  modalEl.setAttribute("data-closing", "1");
  cancelAnims(modalEl);
  cancelAnims(card);
  const bgAnim = modalEl.animate([
    {
      opacity: 1
    },
    {
      opacity: 0
    }
  ], {
    duration: 160,
    easing: "ease-in",
    fill: "forwards"
  });
  if (card && typeof card.animate === "function") {
    card.animate([
      {
        opacity: 1,
        translate: "0px 0px",
        scale: "1"
      },
      {
        opacity: 0,
        translate: "0px 12px",
        scale: "0.96"
      }
    ], {
      duration: 160,
      easing: "cubic-bezier(0.4, 0, 1, 1)",
      fill: "forwards"
    });
  }
  bgAnim.finished.catch(() => {
  }).finally(() => {
    if (modalTokens.get(modalEl) !== tok) return;
    cancelAnims(modalEl);
    cancelAnims(card);
    modalEl.removeAttribute("data-closing");
    modalEl.classList.add("hidden");
  });
}

// src/web/calibration_modal.ts
var BEAT_MS = 500;
var OD8_WINDOWS = computeOsuManiaTimingWindows(8);
var SCHED_INTERVAL_MS = 25;
var SCHED_LOOKAHEAD_SEC = 0.14;
var TIER_META = {
  purePerfect: {
    label: "PURE PERFECT",
    color: "#38bdf8"
  },
  perfect: {
    label: "PERFECT",
    color: "#fbbf24"
  },
  great: {
    label: "GREAT",
    color: "#4ade80"
  },
  good: {
    label: "GOOD",
    color: "#60a5fa"
  },
  meh: {
    label: "BAD",
    color: "#c084fc"
  },
  miss: {
    label: "MISS",
    color: "#f43f5e"
  }
};
function clamp9(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function formatSignedMs(ms, decimals = 0) {
  const fixed = decimals > 0 ? ms.toFixed(decimals) : String(Math.round(ms));
  return ms > 0 ? `+${fixed} ms` : `${fixed} ms`;
}
var CalibrationModal = class {
  rootEl;
  callbacks;
  isOpen;
  isRunning;
  anchorCtxTime;
  pausedTrackMs;
  nextBeatToSchedule;
  schedTimerId;
  rafId;
  heldLane;
  flashes;
  samples;
  judgedBeats;
  lastDeltaMs;
  lastTier;
  canvas;
  ctx2d;
  canvasW;
  canvasH;
  inputValEl;
  hitsoundValEl;
  hitsoundGroupEl;
  hitsoundDisabledBadgeEl;
  hitsoundToggleEl;
  instantDelayEl;
  instantBadgeEl;
  avgDelayEl;
  sampleCountEl;
  togglePlayBtn;
  applyAvgBtn;
  subtitleEl;
  constructor(rootEl, callbacks) {
    this.rootEl = rootEl;
    this.callbacks = callbacks;
    this.isOpen = false;
    this.isRunning = false;
    this.anchorCtxTime = 0;
    this.pausedTrackMs = 0;
    this.nextBeatToSchedule = 0;
    this.schedTimerId = 0;
    this.rafId = 0;
    this.heldLane = false;
    this.flashes = [];
    this.samples = [];
    this.judgedBeats = /* @__PURE__ */ new Set();
    this.lastDeltaMs = null;
    this.lastTier = null;
    this.canvasW = 240;
    this.canvasH = 380;
    this.handleKeyDown = (e) => {
      if (!this.isOpen) return;
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.close();
        return;
      }
      const st = this.callbacks.getState();
      const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
      const fireKey = st.fireKey ?? DEFAULT_FIRE_KEY;
      if (getLaneForKeyCode(keybinds, e.code) !== void 0 || e.code === fireKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        this.heldLane = true;
        if (!this.isRunning) {
          this.startMetronome();
        }
        this.handlePracticeTap(e.timeStamp);
      }
    };
    this.handleKeyUp = (e) => {
      if (!this.isOpen) return;
      const st = this.callbacks.getState();
      const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
      const fireKey = st.fireKey ?? DEFAULT_FIRE_KEY;
      if (getLaneForKeyCode(keybinds, e.code) !== void 0 || e.code === fireKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.heldLane = false;
      }
    };
    this.renderLoop = () => {
      if (!this.isOpen) return;
      this.renderPracticeLane();
      this.rafId = requestAnimationFrame(this.renderLoop);
    };
    this.canvas = rootEl.querySelector("#calibration-canvas");
    const c2d = this.canvas.getContext("2d");
    if (!c2d) throw new Error("2D Canvas context unavailable for CalibrationModal");
    this.ctx2d = c2d;
    this.inputValEl = rootEl.querySelector("#calib-input-val");
    this.hitsoundValEl = rootEl.querySelector("#calib-hitsound-val");
    this.hitsoundGroupEl = rootEl.querySelector("#calib-hitsound-group");
    this.hitsoundDisabledBadgeEl = rootEl.querySelector("#calib-hitsound-off-badge");
    this.hitsoundToggleEl = rootEl.querySelector("#calib-hitsound-toggle");
    this.instantDelayEl = rootEl.querySelector("#calib-instant-delay");
    this.instantBadgeEl = rootEl.querySelector("#calib-instant-badge");
    this.avgDelayEl = rootEl.querySelector("#calib-avg-delay");
    this.sampleCountEl = rootEl.querySelector("#calib-sample-count");
    this.togglePlayBtn = rootEl.querySelector("#btn-calib-toggle");
    this.applyAvgBtn = rootEl.querySelector("#btn-calib-apply");
    this.subtitleEl = rootEl.querySelector("#calib-subtitle");
    this.bindEvents();
  }
  bindEvents() {
    this.rootEl.querySelector("#btn-calib-close")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    this.rootEl.querySelector("#btn-calib-done")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    this.rootEl.addEventListener("click", (e) => {
      if (e.target === this.rootEl) {
        this.close();
      }
    });
    this.rootEl.querySelectorAll("button[data-calib-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const target = btn.dataset.calibTarget;
        const delta = Number(btn.dataset.calibStep || 0);
        const st = this.callbacks.getState();
        if (target === "input") {
          const next = clamp9(Math.round(st.inputOffsetMs + delta), -300, 300);
          this.callbacks.onChangeInputOffset(next);
          this.syncUI();
        } else if (target === "hitsound" && st.hitsoundEnabled) {
          const next = clamp9(Math.round(st.hitsoundOffsetMs + delta), 0, 200);
          this.callbacks.onChangeHitsoundOffset(next);
          this.syncUI();
        }
      });
    });
    this.hitsoundToggleEl.addEventListener("change", () => {
      this.hitsoundToggleEl.blur();
      this.callbacks.onToggleHitsound(this.hitsoundToggleEl.checked);
      this.syncUI();
    });
    this.togglePlayBtn.addEventListener("click", () => {
      this.togglePlayBtn.blur();
      if (this.isRunning) {
        this.pauseMetronome();
      } else {
        this.startMetronome();
      }
    });
    this.rootEl.querySelector("#btn-calib-reset")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.resetStats();
    });
    this.applyAvgBtn.addEventListener("click", () => {
      this.applyAvgBtn.blur();
      if (this.samples.length === 0) return;
      const mean = this.getMeanErrorMs();
      const st = this.callbacks.getState();
      const next = clamp9(Math.round(st.inputOffsetMs + mean), -300, 300);
      this.callbacks.onChangeInputOffset(next);
      this.resetStats();
      this.syncUI();
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.isOpen) return;
      e.preventDefault();
      this.heldLane = true;
      this.handlePracticeTap(e.timeStamp);
    });
    window.addEventListener("pointerup", () => {
      this.heldLane = false;
    });
    window.addEventListener("keydown", this.handleKeyDown, true);
    window.addEventListener("keyup", this.handleKeyUp, true);
  }
  handleKeyDown;
  handleKeyUp;
  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.rootEl.classList.remove("hidden");
    this.resizeCanvas();
    animateModalOpenAfterLayout(this.rootEl);
    this.resetStats();
    this.syncUI();
    this.startMetronome();
    this.rafId = requestAnimationFrame(this.renderLoop);
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.heldLane = false;
    this.stopMetronome();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    closeModalAnimated(this.rootEl);
    this.callbacks.onClose?.();
  }
  isModalOpen() {
    return this.isOpen;
  }
  resetStats() {
    this.samples = [];
    this.judgedBeats.clear();
    this.lastDeltaMs = null;
    this.lastTier = null;
    this.syncReadout();
  }
  startMetronome() {
    const { ctx } = this.callbacks.getAudio();
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    this.stopSchedulerOnly();
    this.isRunning = true;
    const resumeMs = Math.max(0, this.pausedTrackMs);
    const nowCtx = ctx.currentTime;
    if (resumeMs === 0) {
      this.anchorCtxTime = nowCtx + 0.12;
      this.nextBeatToSchedule = 0;
    } else {
      this.anchorCtxTime = nowCtx - resumeMs / 1e3;
      this.nextBeatToSchedule = Math.ceil(resumeMs / BEAT_MS);
    }
    this.scheduleLoop();
    this.schedTimerId = window.setInterval(() => this.scheduleLoop(), SCHED_INTERVAL_MS);
    this.syncUI();
  }
  pauseMetronome() {
    if (!this.isRunning) return;
    this.pausedTrackMs = Math.max(0, this.getTrackTimeMs());
    this.isRunning = false;
    this.stopSchedulerOnly();
    this.syncUI();
  }
  stopMetronome() {
    this.isRunning = false;
    this.pausedTrackMs = 0;
    this.nextBeatToSchedule = 0;
    this.stopSchedulerOnly();
  }
  stopSchedulerOnly() {
    if (this.schedTimerId) {
      window.clearInterval(this.schedTimerId);
      this.schedTimerId = 0;
    }
  }
  scheduleLoop() {
    if (!this.isRunning) return;
    const { ctx, synth: synth2 } = this.callbacks.getAudio();
    const horizonCtx = ctx.currentTime + SCHED_LOOKAHEAD_SEC;
    while (true) {
      const beatCtxTime = this.anchorCtxTime + this.nextBeatToSchedule * BEAT_MS / 1e3;
      if (beatCtxTime > horizonCtx) break;
      if (beatCtxTime >= ctx.currentTime - 0.02) {
        const isAccent = (this.nextBeatToSchedule % 4 + 4) % 4 === 0;
        synth2.playMetronomeAt(isAccent, beatCtxTime, isAccent ? 0.55 : 0.42);
      }
      this.nextBeatToSchedule++;
    }
  }
  getTrackTimeMs() {
    if (!this.isRunning) return this.pausedTrackMs;
    const { ctx } = this.callbacks.getAudio();
    const st = this.callbacks.getState();
    const outputLatencyMs = (ctx.outputLatency ?? 0) * 1e3;
    const rawMs = (ctx.currentTime - this.anchorCtxTime) * 1e3;
    return rawMs - outputLatencyMs - st.inputOffsetMs;
  }
  eventToTrackTimeMs(eventTimeStamp) {
    if (!this.isRunning) return this.pausedTrackMs;
    const ageMs = clamp9(performance.now() - eventTimeStamp, 0, 40);
    return this.getTrackTimeMs() - ageMs;
  }
  handlePracticeTap(eventTimeStamp) {
    if (!this.isRunning) return;
    const st = this.callbacks.getState();
    const { synth: synth2 } = this.callbacks.getAudio();
    const tapTrackMs = this.eventToTrackTimeMs(eventTimeStamp);
    const nearestBeatIdx = Math.max(0, Math.round(tapTrackMs / BEAT_MS));
    const beatMs = nearestBeatIdx * BEAT_MS;
    const deltaMs = tapTrackMs - beatMs;
    if (Math.abs(deltaMs) > 220) {
      return;
    }
    const rawTier = classifyOsuTapHit(deltaMs, OD8_WINDOWS);
    const tier = rawTier === "ignore" ? "miss" : rawTier;
    if (!this.judgedBeats.has(nearestBeatIdx)) {
      this.judgedBeats.add(nearestBeatIdx);
      this.samples.push({
        beatIdx: nearestBeatIdx,
        errorMs: deltaMs,
        tier,
        timeMs: performance.now()
      });
      if (this.samples.length > 16) {
        this.samples.shift();
      }
    }
    this.lastDeltaMs = deltaMs;
    this.lastTier = tier;
    this.flashes.push({
      startPerfMs: performance.now(),
      durationMs: 210,
      color: TIER_META[tier].color
    });
    if (st.hitsoundEnabled) {
      const soundTier = tier === "miss" ? "meh" : tier;
      synth2.playCalibrationHit(soundTier, 0.65, st.hitsoundOffsetMs);
    }
    this.syncReadout();
  }
  getMeanErrorMs() {
    if (this.samples.length === 0) return 0;
    let sum = 0;
    for (const s of this.samples) sum += s.errorMs;
    return sum / this.samples.length;
  }
  syncUI() {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
    const fireKey = st.fireKey ?? DEFAULT_FIRE_KEY;
    if (this.subtitleEl) {
      this.subtitleEl.textContent = t(loc, "calib_subtitle", {
        keys: formatKeybindsSummary(keybinds, " / "),
        fire: formatKeyCodeLabel(fireKey)
      });
    }
    this.inputValEl.textContent = formatSignedMs(st.inputOffsetMs, 0);
    this.hitsoundValEl.textContent = `${Math.round(st.hitsoundOffsetMs)} ms`;
    this.hitsoundToggleEl.checked = st.hitsoundEnabled;
    this.hitsoundGroupEl.classList.toggle("is-disabled", !st.hitsoundEnabled);
    this.hitsoundDisabledBadgeEl.classList.toggle("hidden", st.hitsoundEnabled);
    this.hitsoundGroupEl.querySelectorAll('button[data-calib-target="hitsound"]').forEach((btn) => {
      btn.disabled = !st.hitsoundEnabled;
    });
    this.togglePlayBtn.textContent = t(loc, this.isRunning ? "calib_btn_pause" : "calib_btn_start");
    this.syncReadout();
  }
  syncReadout() {
    const st = this.callbacks.getState();
    const loc = st.locale;
    if (this.lastDeltaMs === null || this.lastTier === null) {
      this.instantDelayEl.textContent = "-- ms";
      this.instantDelayEl.style.color = "#94a3b8";
      this.instantBadgeEl.textContent = t(loc, "calib_wait_tap");
      this.instantBadgeEl.style.color = "#94a3b8";
      this.instantBadgeEl.style.borderColor = "rgba(148, 163, 184, 0.3)";
    } else {
      const meta = TIER_META[this.lastTier];
      const sideText = Math.abs(this.lastDeltaMs) < 1 ? "EXACT" : this.lastDeltaMs < 0 ? t(loc, "hud_early") : t(loc, "hud_late");
      this.instantDelayEl.textContent = formatSignedMs(this.lastDeltaMs, 1);
      this.instantDelayEl.style.color = meta.color;
      this.instantBadgeEl.textContent = `${meta.label} \u2022 ${sideText}`;
      this.instantBadgeEl.style.color = meta.color;
      this.instantBadgeEl.style.borderColor = meta.color;
    }
    const mean = this.getMeanErrorMs();
    this.avgDelayEl.textContent = this.samples.length === 0 ? "-- ms" : formatSignedMs(mean, 1);
    this.sampleCountEl.textContent = String(this.samples.length);
    this.applyAvgBtn.disabled = this.samples.length < 3;
  }
  resizeCanvas() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(180, Math.floor(rect.width || 220));
    const h = Math.max(280, Math.floor(rect.height || 360));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    this.canvasW = w;
    this.canvasH = h;
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  renderLoop;
  renderPracticeLane() {
    const ctx = this.ctx2d;
    const w = this.canvasW;
    const h = this.canvasH;
    const st = this.callbacks.getState();
    const trackMs = this.getTrackTimeMs();
    const nowPerf = performance.now();
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, w, h);
    const lanePadX = Math.floor((w - 110) / 2);
    const laneW = w - lanePadX * 2;
    const topY = 12;
    const botY = h - 46;
    const laneH = botY - topY;
    const judgeY = st.upscroll ? topY + Math.round(laneH * 0.2) : topY + Math.round(laneH * 0.8);
    const travelDist = st.upscroll ? botY - judgeY : judgeY - topY;
    const pxPerMs = travelDist / st.scrollApproachMs;
    const timeToY = (tMs) => {
      const dt = tMs - trackMs;
      return st.upscroll ? judgeY + dt * pxPerMs : judgeY - dt * pxPerMs;
    };
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(lanePadX, topY, laneW, laneH);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(lanePadX, topY, laneW, laneH);
    if (this.heldLane) {
      const beam = ctx.createLinearGradient(lanePadX, topY, lanePadX, judgeY);
      beam.addColorStop(0, "rgba(56, 189, 248, 0)");
      beam.addColorStop(1, "rgba(56, 189, 248, 0.28)");
      ctx.fillStyle = beam;
      ctx.fillRect(lanePadX + 1, topY, laneW - 2, laneH);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(lanePadX, topY, laneW, laneH);
    ctx.clip();
    const minBeat = Math.max(0, Math.floor((trackMs - 200) / BEAT_MS));
    const maxBeat = Math.ceil((trackMs + st.scrollApproachMs + 200) / BEAT_MS);
    for (let b = minBeat; b <= maxBeat; b++) {
      const bt = b * BEAT_MS;
      const by = timeToY(bt);
      const isDownbeat = b % 4 === 0;
      ctx.strokeStyle = isDownbeat ? "rgba(251, 191, 36, 0.35)" : "rgba(148, 163, 184, 0.14)";
      ctx.lineWidth = isDownbeat ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(lanePadX, by);
      ctx.lineTo(lanePadX + laneW, by);
      ctx.stroke();
      if (this.judgedBeats.has(b)) continue;
      const noteW = laneW - 14;
      const noteH = 16;
      const nx = lanePadX + 7;
      drawAtomicNoteHead(ctx, st.noteSkin ?? "n1_prism", nx, by, noteW, noteH, !isDownbeat, false, false);
    }
    const calFaction = st.playerSide === "right" ? MASTER_THEME_TOKENS.colors.red2P : MASTER_THEME_TOKENS.colors.blue1P;
    drawAtomicReceptors(ctx, st.noteSkin ?? "n1_prism", lanePadX, laneW, judgeY, 16, [
      this.heldLane
    ], calFaction, false, st.upscroll, false, 1);
    this.flashes = this.flashes.filter((f) => nowPerf - f.startPerfMs <= f.durationMs);
    for (const f of this.flashes) {
      const p = clamp9((nowPerf - f.startPerfMs) / f.durationMs, 0, 1);
      const inv = 1 - p;
      const expand = 14 * (1 - Math.pow(inv, 2));
      ctx.save();
      ctx.globalAlpha = inv * 0.85;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2.2;
      this.roundRect(lanePadX + 6 - expand / 2, judgeY - 8 - expand * 0.35, laneW - 12 + expand, 16 + expand * 0.7, 5, false, true);
      ctx.restore();
    }
    if (this.lastDeltaMs !== null && this.lastTier !== null && this.samples.length > 0) {
      const latest = this.samples[this.samples.length - 1];
      const age = nowPerf - latest.timeMs;
      if (age < 750) {
        const meta = TIER_META[this.lastTier];
        ctx.save();
        ctx.globalAlpha = clamp9(1 - age / 750, 0, 1);
        ctx.textAlign = "center";
        ctx.font = `800 17px ${MASTER_THEME_TOKENS.fontUi}`;
        ctx.fillStyle = meta.color;
        const textY = st.upscroll ? topY + laneH * 0.62 : topY + laneH * 0.42;
        ctx.fillText(meta.label, lanePadX + laneW / 2, textY);
        ctx.font = `700 12px ${MASTER_THEME_TOKENS.fontMono}`;
        ctx.fillStyle = "#e2e8f0";
        ctx.fillText(formatSignedMs(this.lastDeltaMs, 1), lanePadX + laneW / 2, textY + 17);
        ctx.restore();
      }
    }
    ctx.restore();
    const barW = Math.min(w - 28, 220);
    const barX = (w - barW) / 2;
    const barY = h - 24;
    const halfW = barW / 2;
    const maxMs = OD8_WINDOWS.mehMs;
    ctx.fillStyle = "rgba(192, 132, 252, 0.22)";
    ctx.fillRect(barX, barY - 4, barW, 8);
    const gW = OD8_WINDOWS.goodMs / maxMs * halfW;
    ctx.fillStyle = "rgba(96, 165, 250, 0.28)";
    ctx.fillRect(w / 2 - gW, barY - 4, gW * 2, 8);
    const grW = OD8_WINDOWS.greatMs / maxMs * halfW;
    ctx.fillStyle = "rgba(74, 222, 128, 0.30)";
    ctx.fillRect(w / 2 - grW, barY - 4, grW * 2, 8);
    const pW = OD8_WINDOWS.perfectMs / maxMs * halfW;
    ctx.fillStyle = "rgba(251, 191, 36, 0.36)";
    ctx.fillRect(w / 2 - pW, barY - 4, pW * 2, 8);
    const ppW = OD8_WINDOWS.purePerfectMs / maxMs * halfW;
    ctx.fillStyle = "rgba(56, 189, 248, 0.5)";
    ctx.fillRect(w / 2 - ppW, barY - 4, ppW * 2, 8);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(w / 2 - 1, barY - 7, 2, 14);
    for (const s of this.samples) {
      const tx = w / 2 + clamp9(s.errorMs / maxMs, -1, 1) * halfW;
      ctx.fillStyle = TIER_META[s.tier].color;
      ctx.fillRect(tx - 1, barY - 5, 2, 10);
    }
    if (this.samples.length > 0) {
      const meanX = w / 2 + clamp9(this.getMeanErrorMs() / maxMs, -1, 1) * halfW;
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(meanX, barY - 6);
      ctx.lineTo(meanX - 4, barY - 11);
      ctx.lineTo(meanX + 4, barY - 11);
      ctx.closePath();
      ctx.fill();
    }
    ctx.font = `700 9px ${MASTER_THEME_TOKENS.fontMono}`;
    ctx.fillStyle = MASTER_THEME_TOKENS.colors.muted;
    ctx.textAlign = "left";
    ctx.fillText(t(st.locale, "hud_early"), barX, barY + 14);
    ctx.textAlign = "center";
    ctx.fillText("120 BPM", w / 2, barY + 14);
    ctx.textAlign = "right";
    ctx.fillText(t(st.locale, "hud_late"), barX + barW, barY + 14);
  }
  roundRect(x, y, w, h, r, fill = false, stroke = false) {
    const ctx = this.ctx2d;
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }
};

// src/web/debug_panel.ts
var DebugPanel = class {
  callbacks;
  visible;
  el;
  statsEl;
  watchBtn;
  hitsoundBtn;
  locale;
  constructor(container, locale, callbacks) {
    this.callbacks = callbacks;
    this.visible = false;
    this.locale = locale;
    this.el = document.createElement("div");
    this.el.className = "debug-panel hidden";
    this.el.innerHTML = `
      <div class="debug-header">
        <strong class="dbg-title"></strong>
        <button class="dbg-close" type="button">\xD7</button>
      </div>
      <div class="debug-actions">
        <button type="button" data-inject="4"></button>
        <button type="button" data-inject="9"></button>
        <button type="button" data-inject="14"></button>
        <button type="button" class="dbg-watch"></button>
      </div>
      <div class="debug-selects">
        <label><span class="dbg-lbl-scoring"></span>
          <select class="dbg-scoring">
            <option value="leak_penalty"></option>
            <option value="pure_pressure"></option>
            <option value="junk_bonus"></option>
          </select>
        </label>
        <label><span class="dbg-lbl-fire"></span>
          <select class="dbg-fire">
            <option value="manual"></option>
            <option value="hybrid"></option>
            <option value="auto_phrase"></option>
          </select>
        </label>
        <label><span class="dbg-lbl-fx"></span>
          <select class="dbg-fx">
            <option value="enhanced"></option>
            <option value="classic"></option>
          </select>
        </label>
        <label><span class="dbg-lbl-hitsound"></span>
          <button type="button" class="dbg-hitsound-btn"></button>
        </label>
      </div>
      <pre class="debug-stats"></pre>
    `;
    container.appendChild(this.el);
    this.statsEl = this.el.querySelector(".debug-stats");
    this.watchBtn = this.el.querySelector(".dbg-watch");
    this.hitsoundBtn = this.el.querySelector(".dbg-hitsound-btn");
    this.el.querySelector(".dbg-close")?.addEventListener("click", () => this.toggle(false));
    this.el.querySelectorAll("button[data-inject]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const amt = Number(btn.dataset.inject || 4);
        this.callbacks.onInjectBurst(amt);
      });
    });
    this.watchBtn.addEventListener("click", () => this.callbacks.onToggleWatchMode());
    this.hitsoundBtn.addEventListener("click", () => this.callbacks.onToggleHitsound());
    const scoringSel = this.el.querySelector(".dbg-scoring");
    scoringSel.addEventListener("change", () => {
      this.callbacks.onChangeScoringMode(scoringSel.value);
    });
    const fireSel = this.el.querySelector(".dbg-fire");
    fireSel.addEventListener("change", () => {
      this.callbacks.onChangeFireMode(fireSel.value);
    });
    const fxSel = this.el.querySelector(".dbg-fx");
    fxSel.addEventListener("change", () => {
      this.callbacks.onChangeHitFx(fxSel.value);
    });
    this.setLocale(locale);
  }
  setLocale(locale) {
    this.locale = locale;
    this.el.querySelector(".dbg-title").textContent = t(locale, "dbg_title");
    this.el.querySelector('button[data-inject="4"]').textContent = t(locale, "dbg_inject_skirmish");
    this.el.querySelector('button[data-inject="9"]').textContent = t(locale, "dbg_inject_assault");
    this.el.querySelector('button[data-inject="14"]').textContent = t(locale, "dbg_inject_overdrive");
    this.el.querySelector(".dbg-lbl-scoring").textContent = t(locale, "dbg_scoring_label");
    this.el.querySelector(".dbg-lbl-fire").textContent = t(locale, "dbg_fire_label");
    this.el.querySelector(".dbg-lbl-fx").textContent = t(locale, "dbg_fx_label");
    this.el.querySelector(".dbg-lbl-hitsound").textContent = t(locale, "dbg_hitsound_label");
    const scoringSel = this.el.querySelector(".dbg-scoring");
    scoringSel.options[0].text = t(locale, "score_leak_penalty");
    scoringSel.options[1].text = t(locale, "score_pure_pressure");
    scoringSel.options[2].text = t(locale, "score_junk_bonus");
    const fireSel = this.el.querySelector(".dbg-fire");
    fireSel.options[0].text = t(locale, "fire_manual");
    fireSel.options[1].text = t(locale, "fire_hybrid");
    fireSel.options[2].text = t(locale, "fire_auto_phrase");
    const fxSel = this.el.querySelector(".dbg-fx");
    fxSel.options[0].text = t(locale, "fx_enhanced");
    fxSel.options[1].text = t(locale, "fx_classic");
  }
  toggle(force) {
    this.visible = force ?? !this.visible;
    this.el.classList.toggle("hidden", !this.visible);
  }
  isVisible() {
    return this.visible;
  }
  syncConfig(config, p1IsBot, hitEffectStyle, hitsoundEnabled) {
    const scoringSel = this.el.querySelector(".dbg-scoring");
    const fireSel = this.el.querySelector(".dbg-fire");
    const fxSel = this.el.querySelector(".dbg-fx");
    scoringSel.value = config.scoringMode;
    fireSel.value = config.fireMode;
    fxSel.value = hitEffectStyle;
    this.watchBtn.textContent = t(this.locale, p1IsBot ? "dbg_watch_on" : "dbg_watch_off");
    this.hitsoundBtn.textContent = t(this.locale, hitsoundEnabled ? "btn_hitsound_on" : "btn_hitsound_off");
  }
  update(snapshot, config) {
    if (!this.visible) return;
    const p1 = snapshot.players[0];
    const p2 = snapshot.players[1];
    const reboundPct = p1.telemetry.totalChargeEarned > 0 ? ((p1.telemetry.chargeFromJunk + p1.telemetry.chargeFromMerged) / p1.telemetry.totalChargeEarned * 100).toFixed(1) : "0.0";
    this.watchBtn.textContent = t(this.locale, p1.isBot ? "dbg_watch_on" : "dbg_watch_off");
    const w = config.timing;
    this.statsEl.textContent = [
      `SongTime: ${Math.round(snapshot.timeMs)}ms / ${snapshot.durationMs}ms | Cutoff: ${snapshot.attackCutoffMs}ms`,
      `OD ${w.overallDifficulty.toFixed(1)} | Tap PP/P/Gr/Gd/B: \xB1${w.purePerfectMs}/${w.perfectMs}/${w.greatMs}/${w.goodMs}/${w.mehMs}ms (LN ${w.holdReleaseMultiplier}x)`,
      `Mode: ${config.scoringMode} | Fire: ${config.fireMode}`,
      `P1 NPS: Orig=${p1.localOriginalNPS} Merged=${p1.localMergedNPS} Peak=${p1.telemetry.peakLocalMergedNPS}`,
      `P1 Bank: ${p1.attackBank}/${p1.maxBank} (${(p1.attackCharge * 100).toFixed(0)}%) | Streak: ${p1.combatStreak}`,
      `P1 Junk: Spawn=${p1.telemetry.totalJunkSpawned} Ovfl=${p1.telemetry.totalJunkOverflow.toFixed(1)} Rebound=${reboundPct}%`,
      `P1 Queue: ${p1.incomingQueue.map((q) => `${q.remainingAmount}AP@${Math.round(q.settleAtMs - snapshot.timeMs)}ms`).join(", ") || "empty"}`,
      `P2 Score: ${p2.score.matchScore.toFixed(2)}% | P2 Junk=${p2.telemetry.totalJunkSpawned} | P2 Bank=${p2.attackBank}`
    ].join("\n");
  }
};

// src/web/error_histogram.ts
var C3 = MASTER_THEME_TOKENS.colors;
var FONT_MONO2 = MASTER_THEME_TOKENS.fontMono;
var TIER_BAR_COLORS = {
  purePerfect: "#38bdf8",
  perfect: "#fbbf24",
  great: "#4ade80",
  good: "#60a5fa",
  meh: "#c084fc",
  miss: "#ff3355"
};
function drawHitErrorHistogram(canvas, hitErrorsMs, timing, labels = {
  early: "EARLY",
  late: "LATE",
  noData: "No timing samples recorded.",
  meanPrefix: "MEAN"
}) {
  const summary = computeErrorHistogram(hitErrorsMs, timing, 5);
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(280, Math.floor(rect.width || 440));
  const h = Math.max(150, Math.floor(rect.height || 184));
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return summary;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#090d14";
  ctx.fillRect(0, 0, w, h);
  const padL = 16;
  const padR = 16;
  const padT = 24;
  const padB = 30;
  const plotW = Math.max(40, w - padL - padR);
  const plotH = Math.max(40, h - padT - padB);
  const baseY = padT + plotH;
  const centerX = padL + plotW / 2;
  const rangeMs = summary.rangeMs;
  const msToX = (ms) => {
    const norm = (ms + rangeMs) / (rangeMs * 2);
    return padL + Math.max(0, Math.min(1, norm)) * plotW;
  };
  const zones = [
    {
      ms: timing.mehMs,
      color: "rgba(192, 132, 252, 0.05)"
    },
    {
      ms: timing.goodMs,
      color: "rgba(96, 165, 250, 0.06)"
    },
    {
      ms: timing.greatMs,
      color: "rgba(74, 222, 128, 0.07)"
    },
    {
      ms: timing.perfectMs,
      color: "rgba(251, 191, 36, 0.08)"
    },
    {
      ms: timing.purePerfectMs,
      color: "rgba(56, 189, 248, 0.12)"
    }
  ];
  for (const z of zones) {
    const x0 = msToX(-z.ms);
    const x1 = msToX(z.ms);
    ctx.fillStyle = z.color;
    ctx.fillRect(x0, padT, x1 - x0, plotH);
  }
  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, baseY);
  ctx.lineTo(padL + plotW, baseY);
  ctx.moveTo(padL, padT + plotH * 0.5);
  ctx.lineTo(padL + plotW, padT + plotH * 0.5);
  ctx.stroke();
  ctx.strokeStyle = "rgba(248, 250, 252, 0.42)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerX, padT - 4);
  ctx.lineTo(centerX, baseY + 4);
  ctx.stroke();
  ctx.font = `700 10px ${FONT_MONO2}`;
  ctx.fillStyle = "#38bdf8";
  ctx.textAlign = "left";
  ctx.fillText(`\u25C0 ${labels.early}`, padL, 14);
  ctx.fillStyle = "#fb923c";
  ctx.textAlign = "right";
  ctx.fillText(`${labels.late} \u25B6`, padL + plotW, 14);
  if (summary.sampleCount === 0 || summary.maxCount === 0) {
    ctx.textAlign = "center";
    ctx.font = `600 12px ${FONT_MONO2}`;
    ctx.fillStyle = C3.muted;
    ctx.fillText(labels.noData, centerX, padT + plotH * 0.52);
  } else {
    const binCount = summary.bins.length;
    const slotW = plotW / binCount;
    const barW = Math.max(2, slotW - 1.2);
    for (let i = 0; i < binCount; i++) {
      const bin = summary.bins[i];
      if (bin.count === 0) continue;
      const barH = Math.max(3, bin.count / summary.maxCount * (plotH - 8));
      const bx = padL + i * slotW + (slotW - barW) / 2;
      const by = baseY - barH;
      ctx.fillStyle = TIER_BAR_COLORS[bin.tier];
      ctx.fillRect(bx, by, barW, barH);
    }
    const meanX = msToX(summary.meanMs);
    ctx.save();
    ctx.strokeStyle = C3.volt;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([
      4,
      3
    ]);
    ctx.beginPath();
    ctx.moveTo(meanX, padT - 2);
    ctx.lineTo(meanX, baseY);
    ctx.stroke();
    ctx.restore();
    const sign = summary.meanMs >= 0 ? "+" : "";
    const meanTag = `${labels.meanPrefix} ${sign}${summary.meanMs.toFixed(1)}ms`;
    ctx.font = `800 10px ${FONT_MONO2}`;
    ctx.fillStyle = C3.volt;
    ctx.textAlign = "center";
    const clampedTagX = Math.max(padL + 46, Math.min(padL + plotW - 46, meanX));
    ctx.fillText(meanTag, clampedTagX, 14);
  }
  const tickStep = rangeMs >= 140 ? 50 : 25;
  ctx.font = `700 10px ${FONT_MONO2}`;
  ctx.fillStyle = C3.muted;
  ctx.textAlign = "center";
  ctx.fillText("0ms", centerX, h - 10);
  for (let ms = tickStep; ms <= rangeMs; ms += tickStep) {
    const lx = msToX(-ms);
    const rx = msToX(ms);
    if (lx > padL + 14) {
      ctx.fillText(`-${ms}`, lx, h - 10);
    }
    if (rx < padL + plotW - 14) {
      ctx.fillText(`+${ms}`, rx, h - 10);
    }
  }
  return summary;
}

// src/web/input_manager.ts
var InputManager = class {
  callbacks;
  activeKeys;
  enabled;
  keyToLane;
  fireKeyCode;
  constructor(callbacks, initialKeybinds2 = DEFAULT_KEYBIND_CONFIG) {
    this.callbacks = callbacks;
    this.activeKeys = /* @__PURE__ */ new Set();
    this.enabled = false;
    this.handleBlur = () => {
      this.releaseAll();
    };
    this.handleKeyDown = (e) => {
      if (e.code === "F2") {
        e.preventDefault();
        this.callbacks.onToggleDebug();
        return;
      }
      if (!this.enabled) return;
      if (e.code === "Escape") {
        e.preventDefault();
        this.callbacks.onTogglePause();
        return;
      }
      if (e.repeat) return;
      const lane = this.keyToLane[e.code];
      if (lane !== void 0) {
        e.preventDefault();
        this.activeKeys.add(e.code);
        this.callbacks.onLaneDown(lane, e.timeStamp);
        return;
      }
      if (e.code === this.fireKeyCode) {
        e.preventDefault();
        this.callbacks.onFire(e.timeStamp);
        return;
      }
      if (e.code === "Backquote" && this.callbacks.onQuickRestart && this.keyToLane[e.code] === void 0 && this.fireKeyCode !== e.code) {
        e.preventDefault();
        this.callbacks.onQuickRestart();
      }
    };
    this.handleKeyUp = (e) => {
      if (!this.enabled) return;
      const lane = this.keyToLane[e.code];
      if (lane !== void 0) {
        e.preventDefault();
        this.activeKeys.delete(e.code);
        this.callbacks.onLaneUp(lane, e.timeStamp);
      }
    };
    this.keyToLane = buildKeyToLaneMap(initialKeybinds2.lanes);
    this.fireKeyCode = initialKeybinds2.fire;
  }
  setKeybinds(config) {
    this.releaseAll();
    this.keyToLane = buildKeyToLaneMap(config.lanes);
    this.fireKeyCode = config.fire;
  }
  attach() {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleBlur);
  }
  detach() {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleBlur);
  }
  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.releaseAll();
    }
  }
  releaseAll() {
    const now = performance.now();
    for (const code of Array.from(this.activeKeys)) {
      const lane = this.keyToLane[code];
      if (lane !== void 0) {
        this.callbacks.onLaneUp(lane, now);
      }
    }
    this.activeKeys.clear();
  }
  handleBlur;
  handleKeyDown;
  handleKeyUp;
};

// src/web/keybinds_modal.ts
var KeybindsModal = class {
  dialogEl;
  callbacks;
  isOpen;
  recordingTarget;
  suppressNextCancel;
  heldLanes;
  heldFire;
  statusFeedback;
  slotEls;
  laneLabelEls;
  keyTextEls;
  keyCodeEls;
  recordBtnEls;
  recordTextEls;
  fireSlotEl;
  fireLabelEl;
  fireKeyTextEl;
  fireKeyCodeEl;
  fireRecordBtnEl;
  fireRecordTextEl;
  presetBtnEls;
  statusEl;
  constructor(dialogEl, callbacks) {
    this.dialogEl = dialogEl;
    this.callbacks = callbacks;
    this.isOpen = false;
    this.recordingTarget = null;
    this.suppressNextCancel = false;
    this.heldLanes = [
      false,
      false,
      false,
      false
    ];
    this.heldFire = false;
    this.statusFeedback = {
      kind: "idle"
    };
    this.slotEls = [];
    this.laneLabelEls = [];
    this.keyTextEls = [];
    this.keyCodeEls = [];
    this.recordBtnEls = [];
    this.recordTextEls = [];
    this.presetBtnEls = [];
    this.handleBlur = () => {
      if (!this.isModalOpen()) return;
      this.heldLanes = [
        false,
        false,
        false,
        false
      ];
      this.heldFire = false;
      this.syncPressedState();
    };
    this.handleKeyDown = (e) => {
      if (!this.isModalOpen()) return;
      if (this.recordingTarget !== null) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (e.code === "Escape") {
          this.suppressNextCancel = true;
          window.setTimeout(() => {
            this.suppressNextCancel = false;
          }, 0);
          this.recordingTarget = null;
          this.statusFeedback = {
            kind: "cancelled"
          };
          this.syncUI();
          return;
        }
        const st2 = this.callbacks.getState();
        const target = this.recordingTarget;
        const result = assignKeybind(st2.keybinds, target, e.code);
        if (!result.accepted) {
          this.statusFeedback = {
            kind: "rejected_system"
          };
          this.syncUI();
          return;
        }
        this.recordingTarget = null;
        const label = formatKeyCodeLabel(e.code);
        if (result.swappedWith !== null) {
          this.statusFeedback = {
            kind: "swapped",
            target,
            label,
            other: result.swappedWith
          };
        } else {
          this.statusFeedback = {
            kind: "bound",
            target,
            label
          };
        }
        this.callbacks.onChangeKeybinds(result.config);
        this.syncUI();
        return;
      }
      if (e.code === "Escape") {
        e.stopPropagation();
        return;
      }
      const st = this.callbacks.getState();
      const lane = getLaneForKeyCode(st.keybinds.lanes, e.code);
      if (lane !== void 0) {
        e.preventDefault();
        e.stopPropagation();
        if (!this.heldLanes[lane]) {
          this.heldLanes[lane] = true;
          this.syncPressedState();
        }
        return;
      }
      if (e.code === st.keybinds.fire) {
        e.preventDefault();
        e.stopPropagation();
        if (!this.heldFire) {
          this.heldFire = true;
          this.syncPressedState();
        }
      }
    };
    this.handleKeyUp = (e) => {
      if (!this.isModalOpen() || this.recordingTarget !== null) return;
      const st = this.callbacks.getState();
      const lane = getLaneForKeyCode(st.keybinds.lanes, e.code);
      if (lane !== void 0) {
        e.preventDefault();
        e.stopPropagation();
        if (this.heldLanes[lane]) {
          this.heldLanes[lane] = false;
          this.syncPressedState();
        }
        return;
      }
      if (e.code === st.keybinds.fire) {
        e.preventDefault();
        e.stopPropagation();
        if (this.heldFire) {
          this.heldFire = false;
          this.syncPressedState();
        }
      }
    };
    for (let i = 0; i < 4; i++) {
      this.slotEls.push(dialogEl.querySelector(`[data-lane="${i}"]`));
      this.laneLabelEls.push(dialogEl.querySelector(`[data-lane-label="${i}"]`));
      this.keyTextEls.push(dialogEl.querySelector(`[data-key-text="${i}"]`));
      this.keyCodeEls.push(dialogEl.querySelector(`[data-key-code="${i}"]`));
      this.recordBtnEls.push(dialogEl.querySelector(`button[data-record-lane="${i}"]`));
      this.recordTextEls.push(dialogEl.querySelector(`[data-record-text="${i}"]`));
    }
    this.fireSlotEl = dialogEl.querySelector('[data-bind-target="fire"]');
    this.fireLabelEl = dialogEl.querySelector("[data-fire-label]");
    this.fireKeyTextEl = dialogEl.querySelector('[data-key-text="fire"]');
    this.fireKeyCodeEl = dialogEl.querySelector('[data-key-code="fire"]');
    this.fireRecordBtnEl = dialogEl.querySelector('button[data-record-target="fire"]');
    this.fireRecordTextEl = dialogEl.querySelector('[data-record-text="fire"]');
    this.presetBtnEls = Array.from(dialogEl.querySelectorAll("button[data-keybind-preset]"));
    this.statusEl = dialogEl.querySelector("#keybinds-status");
    this.bindEvents();
  }
  bindEvents() {
    this.dialogEl.querySelector("#btn-keybinds-close")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    this.dialogEl.querySelector("#btn-keybinds-done")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    this.recordBtnEls.forEach((btn, idx) => {
      btn.addEventListener("click", () => {
        btn.blur();
        this.toggleRecording(idx);
      });
    });
    this.dialogEl.querySelectorAll("button[data-keycap-lane]").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const lane = Number(btn.dataset.keycapLane);
        this.toggleRecording(lane);
      });
    });
    this.fireRecordBtnEl.addEventListener("click", () => {
      this.fireRecordBtnEl.blur();
      this.toggleRecording("fire");
    });
    this.dialogEl.querySelector('button[data-keycap-target="fire"]')?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.toggleRecording("fire");
    });
    this.presetBtnEls.forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const presetId = btn.dataset.keybindPreset;
        const preset = KEYBIND_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        const st = this.callbacks.getState();
        this.recordingTarget = null;
        this.statusFeedback = {
          kind: "preset",
          label: preset.label
        };
        this.callbacks.onChangeKeybinds(applyLanePreset(st.keybinds, preset.keys));
        this.syncUI();
      });
    });
    this.dialogEl.querySelector("#btn-keybinds-reset")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.recordingTarget = null;
      this.statusFeedback = {
        kind: "reset"
      };
      this.callbacks.onChangeKeybinds({
        lanes: [
          ...DEFAULT_LANE_KEYBINDS
        ],
        fire: DEFAULT_FIRE_KEY
      });
      this.syncUI();
    });
    this.dialogEl.addEventListener("cancel", (e) => {
      if (this.recordingTarget !== null || this.suppressNextCancel) {
        e.preventDefault();
      }
    });
    this.dialogEl.addEventListener("close", () => {
      this.isOpen = false;
      this.recordingTarget = null;
      this.suppressNextCancel = false;
      this.heldLanes = [
        false,
        false,
        false,
        false
      ];
      this.heldFire = false;
      this.dialogEl.returnValue = "";
      this.syncPressedState();
      this.callbacks.onClose?.();
    });
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const r = this.dialogEl.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      this.dialogEl.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e);
      });
      this.dialogEl.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e)) {
          this.close();
        }
        pressedOutside = false;
      });
    }
    window.addEventListener("keydown", this.handleKeyDown, true);
    window.addEventListener("keyup", this.handleKeyUp, true);
    window.addEventListener("blur", this.handleBlur);
  }
  toggleRecording(target) {
    this.heldLanes = [
      false,
      false,
      false,
      false
    ];
    this.heldFire = false;
    if (this.recordingTarget === target) {
      this.recordingTarget = null;
      this.statusFeedback = {
        kind: "cancelled"
      };
    } else {
      this.recordingTarget = target;
      this.statusFeedback = {
        kind: "listening",
        target
      };
    }
    this.syncUI();
  }
  handleBlur;
  handleKeyDown;
  handleKeyUp;
  open() {
    if (this.isModalOpen()) return;
    this.recordingTarget = null;
    this.suppressNextCancel = false;
    this.heldLanes = [
      false,
      false,
      false,
      false
    ];
    this.heldFire = false;
    this.statusFeedback = {
      kind: "idle"
    };
    this.isOpen = true;
    if (!this.dialogEl.open) {
      this.dialogEl.showModal();
    }
    animateModalOpenAfterLayout(this.dialogEl);
    this.syncUI();
  }
  close() {
    this.recordingTarget = null;
    if (this.dialogEl.open) {
      this.dialogEl.close();
    } else {
      this.isOpen = false;
    }
  }
  isModalOpen() {
    return this.isOpen && this.dialogEl.open;
  }
  syncPressedState() {
    for (let i = 0; i < 4; i++) {
      this.slotEls[i]?.classList.toggle("is-pressed", this.heldLanes[i]);
    }
    this.fireSlotEl?.classList.toggle("is-pressed", this.heldFire);
  }
  syncUI() {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const { lanes, fire } = st.keybinds;
    for (let i = 0; i < 4; i++) {
      const isRecording = this.recordingTarget === i;
      const code = lanes[i];
      const label = formatKeyCodeLabel(code);
      this.slotEls[i].classList.toggle("is-recording", isRecording);
      this.slotEls[i].classList.toggle("is-pressed", !isRecording && this.heldLanes[i]);
      this.laneLabelEls[i].textContent = t(loc, "keybinds_lane_label", {
        n: i + 1
      });
      this.keyTextEls[i].textContent = isRecording ? t(loc, "keybinds_press_any") : label;
      this.keyTextEls[i].classList.toggle("is-prompt", isRecording);
      this.keyCodeEls[i].textContent = isRecording ? "ESC" : code;
      const recBtn = this.recordBtnEls[i];
      recBtn.classList.toggle("is-recording", isRecording);
      recBtn.setAttribute("aria-pressed", String(isRecording));
      this.recordTextEls[i].textContent = t(loc, isRecording ? "keybinds_btn_recording" : "keybinds_btn_record");
    }
    const isRecordingFire = this.recordingTarget === "fire";
    this.fireSlotEl.classList.toggle("is-recording", isRecordingFire);
    this.fireSlotEl.classList.toggle("is-pressed", !isRecordingFire && this.heldFire);
    this.fireLabelEl.textContent = t(loc, "keybinds_fire_label");
    this.fireKeyTextEl.textContent = isRecordingFire ? t(loc, "keybinds_press_any") : formatKeyCodeLabel(fire);
    this.fireKeyTextEl.classList.toggle("is-prompt", isRecordingFire);
    this.fireKeyCodeEl.textContent = isRecordingFire ? "ESC" : fire;
    this.fireRecordBtnEl.classList.toggle("is-recording", isRecordingFire);
    this.fireRecordBtnEl.setAttribute("aria-pressed", String(isRecordingFire));
    this.fireRecordTextEl.textContent = t(loc, isRecordingFire ? "keybinds_btn_recording" : "keybinds_btn_record");
    this.presetBtnEls.forEach((btn) => {
      const preset = KEYBIND_PRESETS.find((p) => p.id === btn.dataset.keybindPreset);
      btn.classList.toggle("active", Boolean(preset && keybindsEqual(preset.keys, lanes)));
    });
    this.renderStatus(loc);
  }
  renderStatus(loc) {
    const fb = this.statusFeedback;
    let text = "";
    let toneClass = "";
    switch (fb.kind) {
      case "idle":
        text = t(loc, "keybinds_status_idle");
        break;
      case "listening":
        text = fb.target === "fire" ? t(loc, "keybinds_status_listening_fire") : t(loc, "keybinds_status_listening", {
          n: fb.target + 1
        });
        toneClass = "is-listening";
        break;
      case "bound":
        text = fb.target === "fire" ? t(loc, "keybinds_status_bound_fire", {
          key: fb.label
        }) : t(loc, "keybinds_status_bound", {
          n: fb.target + 1,
          key: fb.label
        });
        toneClass = "is-ok";
        break;
      case "swapped":
        if (fb.target === "fire" && fb.other !== "fire") {
          text = t(loc, "keybinds_status_fire_swapped_lane", {
            key: fb.label,
            other: fb.other + 1
          });
        } else if (fb.target !== "fire" && fb.other === "fire") {
          text = t(loc, "keybinds_status_swapped_with_fire", {
            n: fb.target + 1,
            key: fb.label
          });
        } else if (fb.target !== "fire" && fb.other !== "fire") {
          text = t(loc, "keybinds_status_swapped", {
            n: fb.target + 1,
            key: fb.label,
            other: fb.other + 1
          });
        }
        toneClass = "is-ok";
        break;
      case "rejected_system":
        text = t(loc, "keybinds_status_rejected_system");
        toneClass = "is-error";
        break;
      case "cancelled":
        text = t(loc, "keybinds_status_cancelled");
        break;
      case "preset":
        text = t(loc, "keybinds_status_preset", {
          preset: fb.label
        });
        toneClass = "is-ok";
        break;
      case "reset":
        text = t(loc, "keybinds_status_reset");
        toneClass = "is-ok";
        break;
    }
    this.statusEl.textContent = text;
    this.statusEl.className = toneClass ? `keybinds-status ${toneClass}` : "keybinds-status";
  }
};

// src/web/osz_store.ts
var DB_NAME = "BattleRhythmOszDB";
var DB_VERSION = 1;
var STORE_NAME = "packs";
function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, {
            keyPath: "packId"
          });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function listStoredOszPacks() {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = req.result ?? [];
        list.sort((a, b) => a.importedAt - b.importedAt);
        resolve(list);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}
async function saveStoredOszPack(pack) {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(pack);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
async function deleteStoredOszPack(packId) {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(packId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

// src/web/hit_effects.ts
function getTierPalette(popup) {
  if (popup.source === "junk" && popup.judgement !== "miss") {
    return {
      main: "#f97316",
      accent: "#fef08a"
    };
  }
  switch (popup.judgement) {
    case "purePerfect":
      return {
        main: "#e0f2fe",
        accent: "#38bdf8"
      };
    case "perfect":
      return {
        main: "#fbbf24",
        accent: "#fef08a"
      };
    case "great":
      return {
        main: "#4ade80",
        accent: "#bbf7d0"
      };
    case "good":
      return {
        main: "#60a5fa",
        accent: "#bfdbfe"
      };
    case "meh":
      return {
        main: "#c084fc",
        accent: "#e9d5ff"
      };
    case "miss":
      return {
        main: "#f43f5e",
        accent: "#fda4af"
      };
  }
}
var HitEffectsManager = class {
  lastIdByPlayer = [
    0,
    0
  ];
  burstsByPlayer = [
    [],
    []
  ];
  sparksByPlayer = [
    [],
    []
  ];
  timingTicks = [];
  sparkSeed = 1337;
  reset() {
    this.lastIdByPlayer = [
      0,
      0
    ];
    this.burstsByPlayer = [
      [],
      []
    ];
    this.sparksByPlayer = [
      [],
      []
    ];
    this.timingTicks = [];
  }
  nextRand() {
    this.sparkSeed = Math.imul(this.sparkSeed, 1664525) + 1013904223 >>> 0;
    return this.sparkSeed / 4294967296;
  }
  ingest(playerIndex, popups, timeMs, isMini) {
    const bursts = this.burstsByPlayer[playerIndex];
    const sparks = this.sparksByPlayer[playerIndex];
    for (const p of popups) {
      if (p.id <= this.lastIdByPlayer[playerIndex]) continue;
      this.lastIdByPlayer[playerIndex] = p.id;
      const pal = getTierPalette(p);
      const isMiss = p.judgement === "miss";
      const isJunk = p.source === "junk";
      bursts.push({
        lane: p.lane,
        startMs: timeMs,
        durationMs: isMiss ? 160 : isJunk ? 230 : 195,
        color: pal.main,
        accentColor: pal.accent,
        isJunk,
        isMiss
      });
      if (!isMini && !isMiss) {
        const count = p.judgement === "purePerfect" || isJunk ? 9 : 6;
        for (let i = 0; i < count; i++) {
          const angle = (this.nextRand() - 0.5) * Math.PI * 1.1;
          const speed = 55 + this.nextRand() * 115;
          sparks.push({
            lane: p.lane,
            startMs: timeMs,
            durationMs: 180 + this.nextRand() * 70,
            vx: Math.sin(angle) * speed,
            vy: (this.nextRand() - 0.3) * 70,
            size: 1.8 + this.nextRand() * 2.2,
            color: i % 2 === 0 ? pal.main : pal.accent
          });
        }
      }
      if (!isMini && p.hitErrorMs !== null && !isMiss) {
        this.timingTicks.push({
          errorMs: p.hitErrorMs,
          timeMs,
          color: pal.main
        });
        if (this.timingTicks.length > 18) {
          this.timingTicks.shift();
        }
      }
    }
    this.burstsByPlayer[playerIndex] = bursts.filter((b) => timeMs - b.startMs <= b.durationMs);
    this.sparksByPlayer[playerIndex] = sparks.filter((s) => timeMs - s.startMs <= s.durationMs);
  }
  renderReceptorEffects(ctx, playerIndex, highwayX, laneW, judgeY, noteH, heldLanes, holdingLanes, timeMs, isMini) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let lane = 0; lane < 4; lane++) {
      const holdSrc = holdingLanes[lane];
      if (!holdSrc && !heldLanes[lane]) continue;
      if (holdSrc) {
        const cx = highwayX + lane * laneW + laneW / 2;
        const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.032);
        const rad = laneW * 0.55 * pulse;
        const grad = ctx.createRadialGradient(cx, judgeY, 2, cx, judgeY, rad);
        if (holdSrc === "junk") {
          grad.addColorStop(0, "rgba(254, 240, 138, 0.72)");
          grad.addColorStop(0.5, "rgba(249, 115, 22, 0.38)");
          grad.addColorStop(1, "rgba(249, 115, 22, 0)");
        } else {
          grad.addColorStop(0, "rgba(224, 242, 254, 0.7)");
          grad.addColorStop(0.5, "rgba(56, 189, 248, 0.34)");
          grad.addColorStop(1, "rgba(56, 189, 248, 0)");
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, judgeY, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (const b of this.burstsByPlayer[playerIndex]) {
      const p = Math.max(0, Math.min(1, (timeMs - b.startMs) / b.durationMs));
      const inv = 1 - p;
      const easeOut = 1 - Math.pow(1 - p, 3);
      const cx = highwayX + b.lane * laneW + laneW / 2;
      if (b.isMiss) {
        ctx.globalAlpha = inv * 0.45;
        ctx.fillStyle = b.color;
        ctx.fillRect(highwayX + b.lane * laneW + 4, judgeY - noteH / 2, laneW - 8, noteH);
        continue;
      }
      ctx.globalAlpha = inv * (isMini ? 0.5 : 0.75);
      const flashR = laneW * (0.45 + 0.38 * easeOut);
      const grad = ctx.createRadialGradient(cx, judgeY, 2, cx, judgeY, flashR);
      grad.addColorStop(0, b.accentColor);
      grad.addColorStop(0.45, b.color);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, judgeY, flashR, 0, Math.PI * 2);
      ctx.fill();
      const expand = (isMini ? 8 : 16) * easeOut;
      const rw = laneW - 8 + expand;
      const rh = noteH + expand * 0.7;
      ctx.globalAlpha = inv * 0.85;
      ctx.strokeStyle = b.accentColor;
      ctx.lineWidth = isMini ? 1.2 : 2.2 * inv + 0.5;
      this.strokeRoundRect(ctx, cx - rw / 2, judgeY - rh / 2, rw, rh, 5);
      if (b.isJunk && !isMini) {
        const len = 18 + 20 * easeOut;
        ctx.globalAlpha = inv * 0.8;
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - len, judgeY - len * 0.45);
        ctx.lineTo(cx + len, judgeY + len * 0.45);
        ctx.moveTo(cx + len, judgeY - len * 0.45);
        ctx.lineTo(cx - len, judgeY + len * 0.45);
        ctx.stroke();
      }
    }
    if (!isMini) {
      for (const s of this.sparksByPlayer[playerIndex]) {
        const tSec = (timeMs - s.startMs) / 1e3;
        const p = Math.max(0, Math.min(1, (timeMs - s.startMs) / s.durationMs));
        const cx = highwayX + s.lane * laneW + laneW / 2 + s.vx * tSec;
        const cy = judgeY + s.vy * tSec + 90 * tSec * tSec;
        ctx.globalAlpha = (1 - p) * 0.9;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(cx, cy, s.size * (1 - p * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  renderTimingBar(ctx, centerX, y, width, timeMs, locale, timing) {
    const recent = this.timingTicks.filter((tk) => timeMs - tk.timeMs <= 5e3);
    if (recent.length === 0) return;
    const maxMs = timing?.mehMs ?? 127;
    const goodMs = timing?.goodMs ?? 103;
    const greatMs = timing?.greatMs ?? 73;
    const perfMs = timing?.perfectMs ?? 40;
    const pureMs = timing?.purePerfectMs ?? 16.1;
    const halfW = width / 2;
    ctx.save();
    ctx.fillStyle = "rgba(192, 132, 252, 0.22)";
    ctx.fillRect(centerX - halfW, y - 4, width, 8);
    const goodW = Math.min(1, goodMs / maxMs) * halfW;
    ctx.fillStyle = "rgba(96, 165, 250, 0.28)";
    ctx.fillRect(centerX - goodW, y - 4, goodW * 2, 8);
    const greatW = Math.min(1, greatMs / maxMs) * halfW;
    ctx.fillStyle = "rgba(74, 222, 128, 0.30)";
    ctx.fillRect(centerX - greatW, y - 4, greatW * 2, 8);
    const perfW = Math.min(1, perfMs / maxMs) * halfW;
    ctx.fillStyle = "rgba(251, 191, 36, 0.34)";
    ctx.fillRect(centerX - perfW, y - 4, perfW * 2, 8);
    const pureW = Math.min(1, pureMs / maxMs) * halfW;
    ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
    ctx.fillRect(centerX - pureW, y - 4, pureW * 2, 8);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(centerX - 1, y - 7, 2, 14);
    let sum = 0;
    for (const tk of recent) {
      sum += tk.errorMs;
      const age = timeMs - tk.timeMs;
      const alpha = Math.max(0.15, 1 - age / 5e3);
      const norm = Math.max(-1, Math.min(1, tk.errorMs / maxMs));
      const tx = centerX + norm * halfW;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = tk.color;
      ctx.fillRect(tx - 1, y - 5, 2, 10);
    }
    const mean = sum / recent.length;
    const meanX = centerX + Math.max(-1, Math.min(1, mean / maxMs)) * halfW;
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.moveTo(meanX, y - 6);
    ctx.lineTo(meanX - 4, y - 11);
    ctx.lineTo(meanX + 4, y - 11);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.72;
    ctx.font = `700 9px ${MASTER_THEME_TOKENS.fontMono}`;
    ctx.fillStyle = MASTER_THEME_TOKENS.colors.muted;
    ctx.textAlign = "left";
    ctx.fillText(t(locale, "hud_early"), centerX - halfW, y + 14);
    ctx.textAlign = "right";
    ctx.fillText(t(locale, "hud_late"), centerX + halfW, y + 14);
    ctx.restore();
  }
  strokeRoundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    ctx.stroke();
  }
};

// src/web/renderer.ts
var C4 = MASTER_THEME_TOKENS.colors;
var FONT_UI = MASTER_THEME_TOKENS.fontUi;
var FONT_MONO3 = MASTER_THEME_TOKENS.fontMono;
var JUDGEMENT_LABELS = {
  purePerfect: {
    text: "PURE PERFECT",
    color: "#38bdf8"
  },
  perfect: {
    text: "PERFECT",
    color: "#fbbf24"
  },
  great: {
    text: "GREAT",
    color: "#4ade80"
  },
  good: {
    text: "GOOD",
    color: "#60a5fa"
  },
  meh: {
    text: "BAD",
    color: "#c084fc"
  },
  miss: {
    text: "MISS",
    color: "#ff3355"
  }
};
var TIER_COLORS = {
  skirmish: "#fbbf24",
  assault: "#fb923c",
  overdrive: "#ff3355"
};
var BattleRenderer = class {
  canvas;
  ctx;
  width;
  height;
  hitEffects;
  combatImpact;
  constructor(canvas) {
    this.canvas = canvas;
    this.width = 1200;
    this.height = 740;
    this.hitEffects = new HitEffectsManager();
    this.combatImpact = new CombatImpactManager();
    const c = canvas.getContext("2d");
    if (!c) throw new Error("2D Canvas context unavailable");
    this.ctx = c;
    this.resize();
  }
  resetEffects() {
    this.hitEffects.reset();
    this.combatImpact.reset();
  }
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(640, Math.floor(rect.width || 1160));
    const h = Math.max(520, Math.floor(rect.height || 720));
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }
    this.width = w;
    this.height = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  render(snapshot, opts) {
    const tuning = opts.visualTuning ?? DEFAULT_VISUAL_TUNING;
    const p0 = snapshot.players[0];
    const p1 = snapshot.players[1];
    if (snapshot.mode === "solo") {
      drawSoloStudioBackdrop(this.ctx, this.width, this.height, {
        gradIntensity: tuning.factionGradIntensity,
        timeMs: Math.max(0, snapshot.timeMs),
        topBarH: MASTER_THEME_TOKENS.arenaV3.topBarH,
        backgroundImage: opts.backgroundImage
      });
      this.renderSoloStudioArena(snapshot, opts, tuning);
      return;
    }
    drawFactionStageBackdrop(this.ctx, this.width, this.height, {
      playerSide: tuning.playerSide,
      gradIntensity: tuning.factionGradIntensity,
      timeMs: Math.max(0, snapshot.timeMs),
      p0AttackBank: p0.attackBank,
      p1AttackBank: p1.attackBank,
      topBarH: MASTER_THEME_TOKENS.arenaV3.topBarH,
      backgroundImage: opts.backgroundImage
    });
    if (tuning.battleLayout === "v0_classic") {
      this.renderV0ClassicArena(snapshot, opts, tuning);
    } else {
      this.renderV3ClashArena(snapshot, opts, tuning);
    }
  }
  // ===========================================================================
  // SOLO PRACTICE STUDIO ARENA (CENTERED ENLARGED 4K HIGHWAY + TELEMETRY)
  // ===========================================================================
  renderSoloStudioArena(snapshot, opts, tuning) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const p0 = snapshot.players[0];
    const rate = snapshot.playbackRate ?? 1;
    const topH = MASTER_THEME_TOKENS.arenaV3.topBarH;
    const chamfer = resolveChamferMetrics(tuning.chamferPreset);
    this.drawSoloTopBar(snapshot, w, topH, rate, opts);
    const playTop = topH + 14;
    const playH = Math.max(240, h - playTop - 22);
    const highwayW = Math.min(380, Math.max(240, Math.floor(w * 0.34)));
    const highwayX = Math.floor((w - highwayW) / 2);
    this.drawHighway(p0, highwayX, playTop, highwayW, playH, snapshot, opts, tuning, {
      isPrimary: true,
      isMini: false,
      factionCol: C4.blue1P
    });
    const gap = 20;
    const outerMargin = 18;
    const leftAvail = highwayX - gap - outerMargin;
    const panelW = Math.min(270, leftAvail);
    if (panelW >= 180) {
      const leftX = highwayX - gap - panelW;
      const rightX = highwayX + highwayW + gap;
      this.drawSoloLeftPanel(p0, leftX, playTop, panelW, Math.min(playH, 420), opts, chamfer.panelCutPx);
      this.drawSoloRightPanel(p0, rightX, playTop, panelW, Math.min(playH, 380), rate, opts, chamfer.panelCutPx);
    } else {
      const grade = computeSoloGrade(p0.score);
      const gradeCol = getSoloGradeColor(grade);
      ctx.save();
      ctx.fillStyle = "rgba(13, 19, 29, 0.84)";
      ctx.fillRect(highwayX, playTop + 6, highwayW, 28);
      ctx.font = `900 13px ${FONT_MONO3}`;
      ctx.fillStyle = gradeCol;
      ctx.textAlign = "left";
      ctx.fillText(grade, highwayX + 10, playTop + 24);
      ctx.fillStyle = C4.text;
      ctx.textAlign = "right";
      ctx.fillText(`${p0.score.chartScore.toFixed(2)}%`, highwayX + highwayW - 10, playTop + 24);
      ctx.restore();
    }
    if (snapshot.timeMs < 0) {
      this.drawSoloCountdownOverlay(snapshot, highwayX, playTop, highwayW, playH, rate, opts);
    }
  }
  drawSoloTopBar(snapshot, w, topH, rate, opts) {
    const ctx = this.ctx;
    const song = snapshot.song;
    const effBpm = Math.round(song.bpm * rate * 10) / 10;
    ctx.save();
    ctx.fillStyle = "rgba(10, 14, 21, 0.94)";
    ctx.fillRect(0, 0, w, topH);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.32)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, topH);
    ctx.lineTo(w, topH);
    ctx.stroke();
    const badgeText = opts.isReplay ? t(opts.locale, "hud_solo_replay") : snapshot.players[0].isBot ? t(opts.locale, "hud_solo_autoplay") : t(opts.locale, "hud_solo_badge");
    const badgeColor = opts.isReplay || snapshot.players[0].isBot ? C4.blue1P : C4.volt;
    ctx.font = `900 10px ${FONT_MONO3}`;
    const badgeW = Math.max(82, ctx.measureText(badgeText).width + 16);
    ctx.fillStyle = badgeColor;
    ctx.fillRect(16, 12, badgeW, 18);
    ctx.fillStyle = C4.bg;
    ctx.textAlign = "center";
    ctx.fillText(badgeText, 16 + badgeW / 2, 24.5);
    const titleX = 16 + badgeW + 10;
    const centerBarW = Math.min(260, Math.max(140, w * 0.24));
    const maxTitleW = Math.max(80, w / 2 - centerBarW / 2 - titleX - 14);
    ctx.textAlign = "left";
    ctx.font = `800 14px ${FONT_UI}`;
    ctx.fillStyle = C4.text;
    let displayTitle = song.title;
    while (displayTitle.length > 6 && ctx.measureText(displayTitle).width > maxTitleW) {
      displayTitle = `${displayTitle.slice(0, -2)}\u2026`;
    }
    ctx.fillText(displayTitle, titleX, 24);
    ctx.font = `700 11px ${FONT_MONO3}`;
    ctx.fillStyle = song.accentColor || C4.blue1P;
    const od = (song.overallDifficulty ?? 8).toFixed(1);
    ctx.fillText(`\u2605 ${song.starRating.toFixed(2)} ${song.difficulty} \xB7 OD ${od}`, 16, 45);
    const progress = Math.max(0, Math.min(1, snapshot.timeMs / Math.max(1, snapshot.durationMs)));
    const barX = Math.floor((w - centerBarW) / 2);
    const barY = 16;
    ctx.fillStyle = "rgba(26, 35, 51, 0.9)";
    ctx.fillRect(barX, barY, centerBarW, 7);
    ctx.fillStyle = C4.volt;
    ctx.fillRect(barX, barY, centerBarW * progress, 7);
    const realElapsedSec = Math.max(0, snapshot.timeMs / rate / 1e3);
    const realTotalSec = Math.max(0, snapshot.durationMs / rate / 1e3);
    const fmt = (sec) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    };
    ctx.font = `700 11px ${FONT_MONO3}`;
    ctx.fillStyle = C4.muted;
    ctx.textAlign = "center";
    ctx.fillText(`${fmt(realElapsedSec)} / ${fmt(realTotalSec)}`, w / 2, 43);
    const rateChanged = Math.abs(rate - 1) > 5e-3;
    const rateLabel = `${rate.toFixed(2)}\xD7 \xB7 ${effBpm} BPM`;
    ctx.font = `800 12px ${FONT_MONO3}`;
    const pillW = ctx.measureText(rateLabel).width + 20;
    const pillX = w - 16 - pillW;
    ctx.fillStyle = rateChanged ? "rgba(212, 255, 51, 0.16)" : "rgba(56, 189, 248, 0.12)";
    ctx.fillRect(pillX, 14, pillW, 28);
    ctx.strokeStyle = rateChanged ? C4.volt : "rgba(56, 189, 248, 0.45)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(pillX, 14, pillW, 28);
    ctx.fillStyle = rateChanged ? C4.volt : C4.blue1P;
    ctx.textAlign = "center";
    ctx.fillText(rateLabel, pillX + pillW / 2, 32);
    ctx.restore();
  }
  drawSoloLeftPanel(p, x, y, w, h, opts, cutPx) {
    const ctx = this.ctx;
    const s = p.score;
    const grade = computeSoloGrade(s);
    const lamp = computeSoloClearLamp(s);
    const gradeCol = getSoloGradeColor(grade);
    drawF1ArmorFrame(ctx, x, y, w, h, {
      fill: "rgba(13, 19, 29, 0.88)",
      border: "rgba(56, 189, 248, 0.42)",
      accent: C4.blue1P,
      cutPx,
      lineWidth: 1.4,
      reticles: true
    });
    ctx.save();
    const pad = 16;
    ctx.font = `800 10px ${FONT_MONO3}`;
    ctx.fillStyle = C4.muted;
    ctx.textAlign = "left";
    ctx.fillText(t(opts.locale, "hud_solo_accuracy"), x + pad, y + 26);
    ctx.font = `900 28px ${FONT_MONO3}`;
    ctx.fillStyle = C4.text;
    ctx.fillText(`${s.chartScore.toFixed(2)}%`, x + pad, y + 58);
    ctx.font = `900 36px ${FONT_MONO3}`;
    ctx.fillStyle = gradeCol;
    ctx.textAlign = "right";
    ctx.fillText(grade, x + w - pad, y + 58);
    const lampColor = lamp === "AP" ? C4.volt : lamp === "FC" ? C4.blue1P : C4.muted;
    const lampText = t(opts.locale, `res_lamp_${lamp}`);
    ctx.font = `800 10px ${FONT_MONO3}`;
    ctx.fillStyle = lampColor;
    ctx.textAlign = "left";
    ctx.fillText(lampText, x + pad, y + 78);
    ctx.fillStyle = C4.muted;
    ctx.textAlign = "right";
    ctx.fillText(`${t(opts.locale, "hud_solo_combo")}: ${p.chartCombo} / ${p.telemetry.maxChartCombo}`, x + w - pad, y + 78);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + pad, y + 92);
    ctx.lineTo(x + w - pad, y + 92);
    ctx.stroke();
    const pureCount = s.originalPurePerfect;
    const perfCount = Math.max(0, s.originalPerfect - s.originalPurePerfect);
    const totalJudged = Math.max(1, s.originalJudged);
    const rows = [
      {
        label: "PURE PERFECT",
        count: pureCount,
        color: "#38bdf8"
      },
      {
        label: "PERFECT",
        count: perfCount,
        color: "#fbbf24"
      },
      {
        label: "GREAT",
        count: s.originalGreat,
        color: "#4ade80"
      },
      {
        label: "GOOD",
        count: s.originalGood,
        color: "#60a5fa"
      },
      {
        label: "BAD",
        count: s.originalMeh,
        color: "#c084fc"
      },
      {
        label: "MISS",
        count: s.originalMiss,
        color: "#ff3355"
      }
    ];
    const rowStartY = y + 112;
    const rowStep = Math.min(48, Math.floor((h - 126) / rows.length));
    const innerW = w - pad * 2;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const ry = rowStartY + i * rowStep;
      ctx.font = `800 10px ${FONT_MONO3}`;
      ctx.fillStyle = r.color;
      ctx.textAlign = "left";
      ctx.fillText(r.label, x + pad, ry);
      ctx.font = `800 13px ${FONT_MONO3}`;
      ctx.fillStyle = C4.text;
      ctx.textAlign = "right";
      ctx.fillText(String(r.count), x + w - pad, ry);
      const barY = ry + 7;
      ctx.fillStyle = "rgba(11, 16, 24, 0.9)";
      ctx.fillRect(x + pad, barY, innerW, 5);
      if (r.count > 0) {
        ctx.fillStyle = r.color;
        ctx.fillRect(x + pad, barY, Math.max(3, innerW * (r.count / totalJudged)), 5);
      }
    }
    ctx.restore();
  }
  drawSoloRightPanel(p, x, y, w, h, rate, opts, cutPx) {
    const ctx = this.ctx;
    const s = p.score;
    const pb = opts.soloBestRecord ?? null;
    drawF1ArmorFrame(ctx, x, y, w, h, {
      fill: "rgba(13, 19, 29, 0.88)",
      border: "rgba(212, 255, 51, 0.34)",
      accent: C4.volt,
      cutPx,
      lineWidth: 1.4,
      reticles: true
    });
    ctx.save();
    const pad = 16;
    const innerW = w - pad * 2;
    ctx.font = `800 10px ${FONT_MONO3}`;
    ctx.fillStyle = C4.volt;
    ctx.textAlign = "left";
    ctx.fillText(t(opts.locale, "hud_solo_pb"), x + pad, y + 26);
    ctx.fillStyle = "rgba(11, 16, 24, 0.86)";
    ctx.fillRect(x + pad, y + 36, innerW, 58);
    if (pb) {
      const pbCol = getSoloGradeColor(pb.grade);
      ctx.font = `900 24px ${FONT_MONO3}`;
      ctx.fillStyle = pbCol;
      ctx.textAlign = "left";
      ctx.fillText(pb.grade, x + pad + 10, y + 68);
      ctx.font = `800 16px ${FONT_MONO3}`;
      ctx.fillStyle = C4.text;
      ctx.textAlign = "right";
      ctx.fillText(`${pb.accuracy.toFixed(2)}%`, x + w - pad - 10, y + 60);
      const delta = s.chartScore - pb.accuracy;
      const deltaStr = `${delta >= 0 ? "+" : ""}${delta.toFixed(2)}%`;
      ctx.font = `700 11px ${FONT_MONO3}`;
      ctx.fillStyle = delta >= 0 ? "#4ade80" : "#ff3355";
      ctx.fillText(`${deltaStr} \xB7 ${pb.clearLamp}`, x + w - pad - 10, y + 81);
    } else {
      ctx.font = `800 13px ${FONT_MONO3}`;
      ctx.fillStyle = C4.muted;
      ctx.textAlign = "center";
      ctx.fillText(t(opts.locale, "hud_solo_first_run"), x + w / 2, y + 70);
    }
    const sign = s.meanSignedErrorMs >= 0 ? "+" : "";
    const effNps = (p.localOriginalNPS * rate).toFixed(1);
    const stats = [
      {
        label: t(opts.locale, "hud_solo_ex"),
        value: `${s.exPrecision.toFixed(1)}%`,
        color: C4.blue1P
      },
      {
        label: t(opts.locale, "hud_solo_mean"),
        value: s.originalJudged === 0 ? "-- ms" : `${sign}${s.meanSignedErrorMs.toFixed(1)} ms`,
        color: C4.text
      },
      {
        label: t(opts.locale, "hud_solo_ur"),
        value: s.originalJudged === 0 ? "--" : s.unstableRate.toFixed(1),
        color: C4.volt
      },
      {
        label: t(opts.locale, "hud_solo_nps"),
        value: `${effNps} NPS`,
        color: C4.text
      }
    ];
    let curY = y + 114;
    for (const st of stats) {
      ctx.fillStyle = "rgba(11, 16, 24, 0.72)";
      ctx.fillRect(x + pad, curY, innerW, 34);
      ctx.font = `700 10px ${FONT_MONO3}`;
      ctx.fillStyle = C4.muted;
      ctx.textAlign = "left";
      ctx.fillText(st.label, x + pad + 10, curY + 21);
      ctx.font = `800 13px ${FONT_MONO3}`;
      ctx.fillStyle = st.color;
      ctx.textAlign = "right";
      ctx.fillText(st.value, x + w - pad - 10, curY + 21);
      curY += 42;
    }
    if (curY + 46 <= y + h) {
      ctx.font = `800 10px ${FONT_MONO3}`;
      ctx.fillStyle = C4.muted;
      ctx.textAlign = "left";
      ctx.fillText(t(opts.locale, "hud_solo_controls"), x + pad, curY + 12);
      const lanes = (opts.keyLabels ?? [
        "D",
        "F",
        "J",
        "K"
      ]).join(" \xB7 ");
      const restartKey = opts.quickRestartKeyLabel ?? "~";
      ctx.font = `700 11px ${FONT_MONO3}`;
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(`4K: ${lanes}`, x + pad, curY + 30);
      ctx.fillText(`RESTART: ${restartKey}   \xB7   PAUSE: ESC`, x + pad, curY + 47);
    }
    ctx.restore();
  }
  drawSoloCountdownOverlay(snapshot, highwayX, playTop, highwayW, playH, rate, opts) {
    const ctx = this.ctx;
    const realRemSec = Math.ceil(Math.abs(snapshot.timeMs / rate) / 1e3);
    const effBpm = Math.round(snapshot.song.bpm * rate * 10) / 10;
    ctx.save();
    ctx.fillStyle = "rgba(8, 11, 15, 0.62)";
    ctx.fillRect(highwayX, playTop, highwayW, playH);
    ctx.textAlign = "center";
    ctx.font = `800 16px ${FONT_UI}`;
    ctx.fillStyle = C4.text;
    ctx.fillText(`${snapshot.song.title} \u2014 ${effBpm} BPM`, highwayX + highwayW / 2, playTop + playH * 0.28);
    ctx.font = `700 11px ${FONT_MONO3}`;
    ctx.fillStyle = C4.volt;
    ctx.fillText(`${t(opts.locale, "hud_solo_badge")} \xB7 ${rate.toFixed(2)}\xD7`, highwayX + highwayW / 2, playTop + playH * 0.34);
    ctx.font = `900 58px ${FONT_MONO3}`;
    ctx.fillStyle = C4.blue1P;
    ctx.fillText(realRemSec > 0 ? String(realRemSec) : "GO!", highwayX + highwayW / 2, playTop + playH * 0.48);
    ctx.font = `700 12px ${FONT_MONO3}`;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(t(opts.locale, "hud_solo_countdown_hint", {
      lanes: (opts.keyLabels ?? [
        "D",
        "F",
        "J",
        "K"
      ]).join("  "),
      restart: opts.quickRestartKeyLabel ?? "~"
    }), highwayX + highwayW / 2, playTop + playH * 0.56);
    ctx.restore();
  }
  // ===========================================================================
  // MASTER DEFAULT: V3 BROADCAST CENTRAL CLASH TOWER (LEFT 1P BLUE vs RIGHT 2P RED)
  // ===========================================================================
  renderV3ClashArena(snapshot, opts, tuning) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const p0 = snapshot.players[0];
    const p1 = snapshot.players[1];
    const isLeftYou = tuning.playerSide === "left";
    const you = isLeftYou ? p0 : p1;
    const opp = isLeftYou ? p1 : p0;
    const interactiveYou = opts.interactiveYou ?? true;
    const chamfer = resolveChamferMetrics(tuning.chamferPreset);
    const shakeIntensity = tuning.screenShakeIntensity;
    const shake = this.combatImpact.getScreenShake(snapshot.effects, snapshot.timeMs, shakeIntensity);
    const topH = MASTER_THEME_TOKENS.arenaV3.topBarH;
    ctx.save();
    ctx.translate(shake.x * 0.45, shake.y * 0.45);
    this.drawV3TopBar(snapshot, w, topH, isLeftYou, interactiveYou, opts);
    ctx.restore();
    const crestH = MASTER_THEME_TOKENS.arenaV3.crestH;
    const crestY = topH + 10;
    const playTop = crestY + crestH + 6;
    const playH = Math.max(240, h - playTop - 22);
    const towerW = Math.min(MASTER_THEME_TOKENS.arenaV3.towerMaxW, Math.max(MASTER_THEME_TOKENS.arenaV3.towerMinW, Math.floor(w * MASTER_THEME_TOKENS.arenaV3.towerWidthRatio)));
    const towerX = Math.floor((w - towerW) / 2);
    const gap = Math.min(20, Math.max(10, Math.floor(w * 0.015)));
    const leftAvail = towerX - gap - 18;
    const rightAvail = w - (towerX + towerW + gap) - 18;
    const leftW = Math.max(148, Math.min(isLeftYou ? MASTER_THEME_TOKENS.arenaV3.primaryHighwayMaxW : MASTER_THEME_TOKENS.arenaV3.secondaryHighwayMaxW, leftAvail));
    const rightW = Math.max(148, Math.min(!isLeftYou ? MASTER_THEME_TOKENS.arenaV3.primaryHighwayMaxW : MASTER_THEME_TOKENS.arenaV3.secondaryHighwayMaxW, rightAvail));
    const leftX = towerX - gap - leftW;
    const rightX = towerX + towerW + gap;
    const kin0 = this.combatImpact.getPlayerKinematics(0, snapshot.effects, snapshot.timeMs, isLeftYou && interactiveYou, shakeIntensity);
    const kin1 = this.combatImpact.getPlayerKinematics(1, snapshot.effects, snapshot.timeMs, !isLeftYou && interactiveYou, shakeIntensity);
    const lx = leftX + kin0.offsetX;
    const lyTop = playTop + kin0.offsetY;
    const lCrestY = crestY + kin0.offsetY;
    const rx = rightX + kin1.offsetX;
    const ryTop = playTop + kin1.offsetY;
    const rCrestY = crestY + kin1.offsetY;
    ctx.save();
    ctx.translate(shake.x, shake.y);
    this.drawFactionCrest(lx, lCrestY, leftW, crestH, `1P \xB7 ${p0.label.toUpperCase()}`, isLeftYou && interactiveYou, C4.blue1P, Math.round(chamfer.panelCutPx * 0.6));
    this.drawFactionCrest(rx, rCrestY, rightW, crestH, `2P \xB7 ${p1.label.toUpperCase()}`, !isLeftYou && interactiveYou, C4.red2P, Math.round(chamfer.panelCutPx * 0.6));
    this.drawHighway(p0, lx, lyTop, leftW, playH, snapshot, opts, tuning, {
      isPrimary: isLeftYou,
      isMini: !isLeftYou && leftW < 195,
      factionCol: C4.blue1P
    });
    this.drawHighway(p1, rx, ryTop, rightW, playH, snapshot, opts, tuning, {
      isPrimary: !isLeftYou,
      isMini: isLeftYou && rightW < 195,
      factionCol: C4.red2P
    });
    if (kin0.wallFlashAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = kin0.wallFlashAlpha * 0.9;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(lx + leftW - 3, lyTop, 5, playH);
      ctx.fillStyle = C4.red2P;
      ctx.globalAlpha = kin0.wallFlashAlpha * 0.35;
      ctx.fillRect(lx + leftW - 18, lyTop, 18, playH);
      ctx.restore();
    }
    if (kin1.wallFlashAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = kin1.wallFlashAlpha * 0.9;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(rx - 2, ryTop, 5, playH);
      ctx.fillStyle = C4.blue1P;
      ctx.globalAlpha = kin1.wallFlashAlpha * 0.35;
      ctx.fillRect(rx, ryTop, 18, playH);
      ctx.restore();
    }
    drawF1ArmorFrame(ctx, towerX, crestY, towerW, crestH + 6 + playH, {
      accent: shake.clashFlash > 0.15 ? "#ffffff" : C4.volt,
      border: shake.clashFlash > 0.15 ? C4.volt : C4.voltBorder,
      fill: "rgba(13, 19, 29, 0.94)",
      cutPx: chamfer.panelCutPx,
      lineWidth: shake.clashFlash > 0.15 ? 2.4 : 1.5
    });
    const tTop = crestY + 12;
    const youDelta = you.score.matchScore - opp.score.matchScore;
    ctx.textAlign = "center";
    ctx.font = `700 9px ${FONT_MONO3}`;
    ctx.fillStyle = C4.muted;
    ctx.fillText(t(opts.locale, "hud_score_delta"), w / 2, tTop + 8);
    ctx.font = `900 18px ${FONT_MONO3}`;
    ctx.fillStyle = youDelta >= 0 ? C4.volt : C4.red2P;
    ctx.fillText(`${youDelta >= 0 ? "+" : ""}${youDelta.toFixed(2)}%`, w / 2, tTop + 29);
    const tugX = towerX + 14;
    const tugW = towerW - 28;
    const tugY = tTop + 37;
    const p0Share = Math.max(0.16, Math.min(0.84, 0.5 + (p0.score.matchScore - p1.score.matchScore) * 0.08));
    ctx.fillStyle = C4.blue1P;
    ctx.fillRect(tugX, tugY, Math.max(2, tugW * p0Share - 1), 5);
    ctx.fillStyle = C4.red2P;
    ctx.fillRect(tugX + tugW * p0Share + 1, tugY, Math.max(2, tugW * (1 - p0Share) - 1), 5);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(tugX + tugW * p0Share - 1, tugY - 2, 2, 9);
    const inY = tugY + 16;
    const colW = Math.floor((towerW - 34) / 2);
    const c1X = towerX + 12;
    const c2X = towerX + towerW - 12 - colW;
    const drawInBadge = (bx, pObj, popScale) => {
      const amt = pObj.pendingIncomingTotal;
      const soonest = pObj.incomingQueue.length > 0 ? Math.min(...pObj.incomingQueue.map((pk) => pk.settleAtMs)) : Infinity;
      const remMs = Math.max(0, soonest - snapshot.timeMs);
      const urgent = amt > 0 && remMs < 900;
      const flash = urgent && Math.floor(Math.max(0, snapshot.timeMs) / 110) % 2 === 0;
      ctx.save();
      if (popScale > 1.01) {
        const cx = bx + colW / 2;
        const cy = inY + 14;
        ctx.translate(cx, cy);
        ctx.scale(popScale, popScale);
        ctx.translate(-cx, -cy);
      }
      ctx.fillStyle = popScale > 1.08 ? "rgba(255, 255, 255, 0.28)" : amt > 0 ? flash ? "rgba(239, 68, 68, 0.45)" : urgent ? "rgba(220, 38, 38, 0.34)" : "rgba(255, 122, 26, 0.22)" : "rgba(30, 41, 59, 0.45)";
      ctx.fillRect(bx, inY, colW, 28);
      ctx.fillStyle = popScale > 1.08 ? C4.volt : amt > 0 ? urgent ? C4.red2P : C4.junk : C4.muted;
      ctx.fillRect(bx, inY, colW, 2);
      ctx.font = `800 10px ${FONT_MONO3}`;
      ctx.textAlign = "center";
      ctx.fillText(`IN ${amt}`, bx + colW / 2, inY + 14);
      ctx.font = `600 8.5px ${FONT_MONO3}`;
      ctx.fillStyle = amt > 0 ? "#fef3c7" : C4.muted;
      ctx.fillText(amt > 0 ? `${(remMs / 1e3).toFixed(1)}s` : pObj.activeJunkCount > 0 ? `${pObj.activeJunkCount} JUNK` : "CLEAR", bx + colW / 2, inY + 24);
      ctx.restore();
    };
    drawInBadge(c1X, p0, kin0.inBadgeScale);
    drawInBadge(c2X, p1, kin1.inBadgeScale);
    const gTop = inY + 38;
    const gBot = playTop + playH - 66;
    const gH = Math.max(84, gBot - gTop);
    drawF1SlantedGaugeCells(ctx, c1X, gTop, colW, gH, p0.attackBank, p0.maxBank, C4.blue1P, 1, chamfer.cutScale);
    drawF1SlantedGaugeCells(ctx, c2X, gTop, colW, gH, p1.attackBank, p1.maxBank, C4.red2P, -1, chamfer.cutScale);
    const chY = gBot + 5;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(c1X, chY, colW, 4);
    ctx.fillRect(c2X, chY, colW, 4);
    if (p0.attackCharge > 0) {
      ctx.fillStyle = C4.blue1P;
      ctx.fillRect(c1X, chY, Math.max(3, colW * p0.attackCharge), 4);
    }
    if (p1.attackCharge > 0) {
      ctx.fillStyle = C4.red2P;
      ctx.fillRect(c2X, chY, Math.max(3, colW * p1.attackCharge), 4);
    }
    ctx.font = `800 11px ${FONT_MONO3}`;
    ctx.textAlign = "center";
    ctx.fillStyle = C4.blue1P;
    ctx.fillText(`${p0.attackBank} AP`, c1X + colW / 2, chY + 19);
    ctx.fillStyle = C4.red2P;
    ctx.fillText(`${p1.attackBank} AP`, c2X + colW / 2, chY + 19);
    ctx.font = `600 9px ${FONT_MONO3}`;
    ctx.fillStyle = "#fbbf24";
    ctx.fillText(`\u26A1${p0.combatStreak}`, c1X + colW / 2, chY + 32);
    ctx.fillText(`\u26A1${p1.combatStreak}`, c2X + colW / 2, chY + 32);
    const spY = playTop + playH - 14;
    const fireKeyTag = `[${opts.fireKeyLabel ?? "SPACE"}]`;
    const youTier = you.attackBank >= 11 ? "overdrive" : you.attackBank >= 6 ? "assault" : "skirmish";
    ctx.font = `900 10px ${FONT_MONO3}`;
    ctx.textAlign = "center";
    if (snapshot.attacksLocked) {
      ctx.fillStyle = C4.muted;
      ctx.fillText(t(opts.locale, "hud_locked"), w / 2, spY);
    } else if (you.canFireDefensive) {
      ctx.fillStyle = C4.volt;
      const lbl = `${fireKeyTag} ${t(opts.locale, "hud_space_cancel")}`;
      ctx.fillText(isLeftYou ? `\u25C0 ${lbl}` : `${lbl} \u25B6`, w / 2, spY);
    } else if (you.canFireOffensive) {
      ctx.fillStyle = TIER_COLORS[youTier];
      const lbl = `${fireKeyTag} ${t(opts.locale, `hud_tier_${youTier}`)}`;
      ctx.fillText(isLeftYou ? `\u25C0 ${lbl}` : `${lbl} \u25B6`, w / 2, spY);
    } else {
      ctx.fillStyle = C4.muted;
      ctx.fillText(t(opts.locale, "hud_build_ap"), w / 2, spY);
    }
    this.combatImpact.renderProjectilesAndImpacts(ctx, snapshot, {
      leftAttachX: lx + leftW,
      rightAttachX: rx,
      towerCenterX: w / 2,
      midY: playTop + playH * 0.48,
      leftInY: inY + 14,
      rightInY: inY + 14,
      playTop,
      playH
    }, opts.locale);
    if (snapshot.timeMs < 0) {
      const targetX = isLeftYou ? lx : rx;
      const targetW = isLeftYou ? leftW : rightW;
      const targetY = isLeftYou ? lyTop : ryTop;
      this.drawCountdownOverlay(snapshot, targetX, targetY, targetW, playH, opts, isLeftYou ? C4.blue1P : C4.red2P);
    }
    ctx.restore();
  }
  drawV3TopBar(snapshot, w, topH, isLeftYou, interactiveYou, opts) {
    const ctx = this.ctx;
    const p0 = snapshot.players[0];
    const p1 = snapshot.players[1];
    ctx.fillStyle = "rgba(12, 17, 26, 0.92)";
    ctx.fillRect(0, 0, w, topH);
    ctx.fillStyle = C4.blue1P;
    ctx.fillRect(0, topH - 2, w * 0.34, isLeftYou ? 2.5 : 1.5);
    ctx.fillStyle = C4.red2P;
    ctx.fillRect(w * 0.66, topH - 2, w * 0.34, !isLeftYou ? 2.5 : 1.5);
    ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
    ctx.fillRect(w * 0.34, topH - 1, w * 0.32, 1);
    ctx.textAlign = "left";
    ctx.font = `900 15px ${FONT_MONO3}`;
    ctx.fillStyle = C4.blue1P;
    const p0ScoreText = `1P  ${p0.score.matchScore.toFixed(2)}%`;
    ctx.fillText(p0ScoreText, 16, 25);
    if (isLeftYou && interactiveYou) {
      const badgeX = 16 + ctx.measureText(p0ScoreText).width + 10;
      ctx.fillStyle = C4.volt;
      ctx.fillRect(badgeX, 12, 38, 16);
      ctx.fillStyle = C4.voltInk;
      ctx.font = `900 10px ${FONT_MONO3}`;
      ctx.textAlign = "center";
      ctx.fillText(t(opts.locale, "hud_you"), badgeX + 19, 23.5);
      ctx.textAlign = "left";
    }
    ctx.font = `600 10px ${FONT_MONO3}`;
    ctx.fillStyle = C4.muted;
    ctx.fillText(`COMBO ${p0.chartCombo} \xB7 LEAK -${p0.score.junkLeakagePct.toFixed(2)}% \xB7 NPS ${p0.localMergedNPS}`, 16, 44);
    ctx.textAlign = "right";
    ctx.font = `900 15px ${FONT_MONO3}`;
    ctx.fillStyle = C4.red2P;
    const p1ScoreText = `${p1.score.matchScore.toFixed(2)}%  2P`;
    ctx.fillText(p1ScoreText, w - 16, 25);
    if (!isLeftYou && interactiveYou) {
      const badgeW = 38;
      const badgeX = w - 16 - ctx.measureText(p1ScoreText).width - 10 - badgeW;
      ctx.fillStyle = C4.volt;
      ctx.fillRect(badgeX, 12, badgeW, 16);
      ctx.fillStyle = C4.voltInk;
      ctx.font = `900 10px ${FONT_MONO3}`;
      ctx.textAlign = "center";
      ctx.fillText(t(opts.locale, "hud_you"), badgeX + badgeW / 2, 23.5);
      ctx.textAlign = "right";
    }
    ctx.font = `600 10px ${FONT_MONO3}`;
    ctx.fillStyle = C4.muted;
    ctx.fillText(`NPS ${p1.localMergedNPS} \xB7 LEAK -${p1.score.junkLeakagePct.toFixed(2)}% \xB7 COMBO ${p1.chartCombo}`, w - 16, 44);
    ctx.textAlign = "center";
    ctx.font = `800 12px ${FONT_UI}`;
    ctx.fillStyle = C4.text;
    const starStr = snapshot.song.starRating !== void 0 ? ` \u2605${snapshot.song.starRating.toFixed(2)}` : "";
    const titleStr = `${snapshot.song.title}${starStr} (${snapshot.song.bpm} BPM)`;
    ctx.fillText(titleStr, w / 2, 20);
    const barW = Math.min(310, w * 0.3);
    const barX = (w - barW) / 2;
    const barY = 27;
    const progress = Math.max(0, Math.min(1, snapshot.timeMs / Math.max(1, snapshot.durationMs)));
    const cutoffFrac = Math.max(0, Math.min(1, snapshot.attackCutoffMs / Math.max(1, snapshot.durationMs)));
    ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
    ctx.fillRect(barX, barY, barW, 5);
    ctx.fillStyle = snapshot.attacksLocked ? C4.cutoff : C4.volt;
    ctx.fillRect(barX, barY, barW * progress, 5);
    const cutoffX = barX + barW * cutoffFrac;
    ctx.fillStyle = C4.cutoff;
    ctx.fillRect(cutoffX - 1, barY - 3, 2.5, 11);
    const timeLeftSec = Math.max(0, Math.ceil((snapshot.durationMs - snapshot.timeMs) / 1e3));
    const cutoffLeftSec = Math.max(0, Math.ceil((snapshot.attackCutoffMs - snapshot.timeMs) / 1e3));
    ctx.font = `600 9.5px ${FONT_MONO3}`;
    ctx.fillStyle = snapshot.attacksLocked ? C4.cutoff : C4.muted;
    ctx.fillText(snapshot.attacksLocked ? t(opts.locale, "hud_final_stretch") : t(opts.locale, "hud_time_left", {
      sec: timeLeftSec,
      cut: cutoffLeftSec
    }), w / 2, 48);
  }
  drawFactionCrest(x, y, w, h, label, isYou, factionCol, cutPx) {
    const ctx = this.ctx;
    drawF1ArmorFrame(ctx, x, y, w, h, {
      accent: isYou ? C4.volt : factionCol,
      border: isYou ? factionCol : "rgba(148, 163, 184, 0.32)",
      fill: isYou ? factionCol === C4.red2P ? "rgba(65, 16, 28, 0.90)" : "rgba(10, 38, 58, 0.90)" : "rgba(17, 23, 34, 0.88)",
      cutPx,
      reticles: false
    });
    ctx.save();
    ctx.font = `800 11px ${FONT_MONO3}`;
    ctx.textAlign = "left";
    ctx.fillStyle = factionCol;
    const maxLabel = label.length > 22 ? `${label.slice(0, 21)}\u2026` : label;
    ctx.fillText(maxLabel, x + 10, y + 16);
    if (isYou) {
      const bw = 42;
      ctx.fillStyle = C4.volt;
      ctx.fillRect(x + w - bw - 10, y + 5, bw, 14);
      ctx.fillStyle = C4.voltInk;
      ctx.font = `900 10px ${FONT_MONO3}`;
      ctx.textAlign = "center";
      ctx.fillText("YOU", x + w - bw / 2 - 10, y + 15.5);
    } else {
      ctx.font = `700 9.5px ${FONT_MONO3}`;
      ctx.textAlign = "right";
      ctx.fillStyle = C4.muted;
      ctx.fillText("RIVAL", x + w - 10, y + 15.5);
    }
    ctx.restore();
  }
  // ===========================================================================
  // SELECTABLE FALLBACK: V0 CLASSIC SINGLE-FOCUS ARENA (UPGRADED WITH F1 + N1)
  // ===========================================================================
  renderV0ClassicArena(snapshot, opts, tuning) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const youIdx = getPlayerIndexForSide(tuning.playerSide);
    const oppIdx = 1 - youIdx;
    const you = snapshot.players[youIdx];
    const opp = snapshot.players[oppIdx];
    const isLeftYou = tuning.playerSide === "left";
    const youCol = isLeftYou ? C4.blue1P : C4.red2P;
    const oppCol = isLeftYou ? C4.red2P : C4.blue1P;
    const chamfer = resolveChamferMetrics(tuning.chamferPreset);
    const topH = MASTER_THEME_TOKENS.arenaV3.topBarH;
    const shakeIntensity = tuning.screenShakeIntensity;
    const shake = this.combatImpact.getScreenShake(snapshot.effects, snapshot.timeMs, shakeIntensity);
    ctx.save();
    ctx.translate(shake.x * 0.45, shake.y * 0.45);
    this.drawV3TopBar(snapshot, w, topH, isLeftYou, opts.interactiveYou ?? true, opts);
    ctx.restore();
    ctx.save();
    ctx.translate(shake.x, shake.y);
    const playTop = topH + 14;
    const playH = Math.max(240, h - playTop - 20);
    const highwayW = Math.min(340, Math.floor(w * 0.3));
    const highwayX = Math.floor(w * 0.41 - highwayW / 2);
    const garbageW = 54;
    const garbageX = highwayX - garbageW - 14;
    const bankW = 74;
    const bankX = highwayX + highwayW + 14;
    const statsW = garbageX - 24;
    if (statsW >= 136) {
      drawF1ArmorFrame(ctx, 14, playTop + 6, statsW, 256, {
        accent: youCol,
        border: youCol,
        cutPx: chamfer.panelCutPx
      });
      ctx.textAlign = "left";
      ctx.font = `800 12px ${FONT_MONO3}`;
      ctx.fillStyle = youCol;
      ctx.fillText(you.label.toUpperCase(), 26, playTop + 30);
      ctx.font = `900 26px ${FONT_MONO3}`;
      ctx.fillStyle = C4.text;
      ctx.fillText(`${you.score.matchScore.toFixed(2)}%`, 26, playTop + 62);
      ctx.font = `600 11px ${FONT_MONO3}`;
      ctx.fillStyle = C4.muted;
      ctx.fillText(t(opts.locale, "hud_orig_chart", {
        val: you.score.chartScore.toFixed(2)
      }), 26, playTop + 86);
      ctx.fillStyle = you.score.junkLeakagePct > 0 ? C4.red2P : "#4ade80";
      ctx.fillText(t(opts.locale, "hud_junk_leak", {
        val: you.score.junkLeakagePct.toFixed(2)
      }), 26, playTop + 106);
      ctx.fillStyle = C4.text;
      ctx.fillText(`COMBO ${you.chartCombo}  |  \u26A1${you.combatStreak}`, 26, playTop + 136);
      ctx.fillStyle = C4.muted;
      ctx.fillText(t(opts.locale, "hud_local_nps", {
        merged: you.localMergedNPS,
        base: you.localOriginalNPS
      }), 26, playTop + 162);
      ctx.fillStyle = C4.junk;
      ctx.fillText(t(opts.locale, "hud_junk_cleared", {
        cleared: you.score.junkPerfect + you.score.junkGreat,
        total: you.score.junkReceived
      }), 26, playTop + 184);
      ctx.fillStyle = C4.muted;
      ctx.fillText(t(opts.locale, "hud_ap_sent_cancel", {
        sent: you.telemetry.totalAPSent,
        canceled: you.telemetry.totalAPCanceled
      }), 26, playTop + 206);
    }
    drawF1ArmorFrame(ctx, garbageX, playTop + 6, garbageW, playH - 12, {
      accent: C4.junk,
      border: you.pendingIncomingTotal > 0 ? C4.junk : C4.border,
      cutPx: Math.round(chamfer.panelCutPx * 0.7),
      reticles: false
    });
    ctx.textAlign = "center";
    ctx.font = `700 9px ${FONT_MONO3}`;
    ctx.fillStyle = C4.muted;
    ctx.fillText("IN", garbageX + garbageW / 2, playTop + 24);
    ctx.font = `900 16px ${FONT_MONO3}`;
    ctx.fillStyle = you.pendingIncomingTotal > 0 ? C4.junk : C4.muted;
    ctx.fillText(String(you.pendingIncomingTotal), garbageX + garbageW / 2, playTop + 42);
    let cy = playTop + playH - 14;
    const pxPerAP = (playH - 68) / 20;
    for (const pkt of you.incomingQueue.slice().sort((a, b) => a.settleAtMs - b.settleAtMs)) {
      const sh = Math.max(14, Math.min(cy - (playTop + 50), pkt.remainingAmount * pxPerAP - 3));
      if (sh < 8) break;
      const ty = cy - sh;
      const remMs = Math.max(0, pkt.settleAtMs - snapshot.timeMs);
      ctx.fillStyle = remMs < 850 ? "#dc2626" : C4.junk;
      ctx.fillRect(garbageX + 6, ty, garbageW - 12, sh);
      ctx.fillStyle = "#fff";
      ctx.font = `700 9.5px ${FONT_MONO3}`;
      ctx.fillText(`${pkt.remainingAmount}AP`, garbageX + garbageW / 2, ty + sh / 2 + 3);
      cy = ty - 4;
    }
    this.drawHighway(you, highwayX, playTop, highwayW, playH, snapshot, opts, tuning, {
      isPrimary: true,
      isMini: false,
      factionCol: youCol
    });
    const tier = you.attackBank >= 11 ? "overdrive" : you.attackBank >= 6 ? "assault" : "skirmish";
    drawF1ArmorFrame(ctx, bankX, playTop + 6, bankW, playH - 12, {
      accent: TIER_COLORS[tier],
      border: you.canFireOffensive || you.canFireDefensive ? TIER_COLORS[tier] : C4.border,
      cutPx: Math.round(chamfer.panelCutPx * 0.7),
      reticles: false
    });
    ctx.textAlign = "center";
    ctx.font = `700 9px ${FONT_MONO3}`;
    ctx.fillStyle = C4.muted;
    ctx.fillText("AP", bankX + bankW / 2, playTop + 24);
    ctx.font = `900 18px ${FONT_MONO3}`;
    ctx.fillStyle = TIER_COLORS[tier];
    ctx.fillText(String(you.attackBank), bankX + bankW / 2, playTop + 44);
    drawF1SlantedGaugeCells(ctx, bankX + 12, playTop + 56, bankW - 24, playH - 114, you.attackBank, you.maxBank, youCol, 1, chamfer.cutScale);
    const oppAreaX = bankX + bankW + 22;
    const oppAreaW = w - oppAreaX - 16;
    if (oppAreaW >= 180) {
      drawF1ArmorFrame(ctx, oppAreaX, playTop + 6, oppAreaW, playH - 12, {
        accent: oppCol,
        border: oppCol,
        cutPx: chamfer.panelCutPx
      });
      ctx.textAlign = "left";
      ctx.font = `800 12px ${FONT_MONO3}`;
      ctx.fillStyle = oppCol;
      ctx.fillText(opp.label.toUpperCase(), oppAreaX + 14, playTop + 28);
      ctx.textAlign = "right";
      ctx.fillStyle = C4.text;
      ctx.fillText(`${opp.score.matchScore.toFixed(2)}%`, oppAreaX + oppAreaW - 14, playTop + 28);
      const miniW = Math.min(200, oppAreaW - 28);
      const miniX = oppAreaX + Math.floor((oppAreaW - miniW) / 2);
      this.drawHighway(opp, miniX, playTop + 42, miniW, playH - 64, snapshot, opts, tuning, {
        isPrimary: false,
        isMini: true,
        factionCol: oppCol
      });
    }
    this.combatImpact.renderProjectilesAndImpacts(ctx, snapshot, {
      leftAttachX: highwayX + highwayW,
      rightAttachX: oppAreaX,
      towerCenterX: (highwayX + highwayW + oppAreaX) / 2,
      midY: playTop + playH * 0.48,
      leftInY: playTop + 34,
      rightInY: playTop + 34,
      playTop,
      playH
    }, opts.locale);
    if (snapshot.timeMs < 0) {
      this.drawCountdownOverlay(snapshot, highwayX, playTop, highwayW, playH, opts, youCol);
    }
    ctx.restore();
  }
  // ===========================================================================
  // SHARED ATOMIC 4K HIGHWAY RENDERER (N1 PRISM CRYSTAL / CLASSIC BAR)
  // ===========================================================================
  drawHighway(p, x, y, w, h, snapshot, opts, tuning, cfg) {
    const ctx = this.ctx;
    const laneW = w / 4;
    const rate = snapshot.playbackRate ?? 1;
    const judgeY = opts.upscroll ? y + Math.round(h * 0.16) : y + Math.round(h * 0.84);
    const travelDist = opts.upscroll ? y + h - judgeY : judgeY - y;
    const pxPerMs = travelDist / (opts.scrollApproachMs * rate);
    const timeToY = (tMs) => {
      const dt = tMs - snapshot.timeMs;
      return opts.upscroll ? judgeY + dt * pxPerMs : judgeY - dt * pxPerMs;
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = `rgba(5, 7, 10, ${tuning.highwayDimAlpha.toFixed(2)})`;
    ctx.fillRect(x, y, w, h);
    const rgb = cfg.factionCol === C4.red2P ? C4.red2PLightRgb : C4.blue1PLightRgb;
    const lipAlpha = cfg.isPrimary ? 0.16 : 0.08;
    const lipG = ctx.createLinearGradient(x, y, x, y + h);
    lipG.addColorStop(0, `rgba(${rgb}, ${lipAlpha})`);
    lipG.addColorStop(0.18, "rgba(0, 0, 0, 0)");
    lipG.addColorStop(0.82, "rgba(0, 0, 0, 0)");
    lipG.addColorStop(1, `rgba(${rgb}, ${lipAlpha * 1.1})`);
    ctx.fillStyle = lipG;
    ctx.fillRect(x, y, w, h);
    if (p.activeJunkCount > 0 || p.pendingIncomingTotal > 0) {
      const topGrad = ctx.createLinearGradient(x, y, x, y + 60);
      topGrad.addColorStop(0, p.activeJunkCount > 0 ? "rgba(255, 122, 26, 0.28)" : "rgba(255, 122, 26, 0.12)");
      topGrad.addColorStop(1, "rgba(255, 122, 26, 0)");
      ctx.fillStyle = topGrad;
      ctx.fillRect(x, y, w, 60);
    }
    const isEnhanced = opts.hitEffectStyle === "enhanced";
    if (isEnhanced) {
      this.hitEffects.ingest(p.playerIndex, p.recentPopups, snapshot.timeMs, !cfg.isPrimary);
    }
    for (let lane = 0; lane < 4; lane++) {
      if (p.heldLanes[lane]) {
        const lx = x + lane * laneW;
        const beamGrad = ctx.createLinearGradient(lx, opts.upscroll ? y + h : y, lx, judgeY);
        beamGrad.addColorStop(0, `rgba(${rgb}, 0)`);
        beamGrad.addColorStop(1, `rgba(${rgb}, 0.25)`);
        ctx.fillStyle = beamGrad;
        ctx.fillRect(lx, y, laneW, h);
      }
    }
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let l = 1; l < 4; l++) {
      ctx.beginPath();
      ctx.moveTo(x + l * laneW, y);
      ctx.lineTo(x + l * laneW, y + h);
      ctx.stroke();
    }
    const minVisibleMs = snapshot.timeMs - 200 * rate;
    const maxVisibleMs = snapshot.timeMs + (opts.scrollApproachMs + 200) * rate;
    if (snapshot.beatTimesMs && snapshot.beatTimesMs.length > 0) {
      const beats = snapshot.beatTimesMs;
      const bars = new Set(snapshot.barTimesMs ?? []);
      let lo = 0;
      let hi = beats.length;
      while (lo < hi) {
        const mid = lo + hi >>> 1;
        if (beats[mid] < minVisibleMs) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < beats.length; i++) {
        const bt = beats[i];
        if (bt > maxVisibleMs) break;
        const by = timeToY(bt);
        if (by < y || by > y + h) continue;
        const isBar = bars.has(bt);
        ctx.strokeStyle = isBar ? "rgba(148, 163, 184, 0.24)" : "rgba(148, 163, 184, 0.08)";
        ctx.lineWidth = isBar ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x, by);
        ctx.lineTo(x + w, by);
        ctx.stroke();
      }
    }
    const noteH = cfg.isMini ? 9 : 16;
    drawAtomicReceptors(ctx, tuning.noteSkin, x, laneW, judgeY, noteH, p.heldLanes, cfg.factionCol, cfg.isMini, opts.upscroll, cfg.isPrimary, 4, opts.keyLabels);
    const holdingLanes = [
      null,
      null,
      null,
      null
    ];
    for (const st of p.activeNotes) {
      if (st.isHolding) holdingLanes[st.note.lane] = st.note.source;
      this.drawAtomicRuntimeNote(st, x, laneW, noteH, y, y + h, judgeY, timeToY, cfg.isMini, snapshot.timeMs, opts.upscroll, tuning.noteSkin);
    }
    if (isEnhanced) {
      this.hitEffects.renderReceptorEffects(ctx, p.playerIndex, x, laneW, judgeY, noteH, p.heldLanes, holdingLanes, snapshot.timeMs, !cfg.isPrimary);
    }
    if (p.lastPopup && (snapshot.timeMs - p.lastPopup.timeMs) / rate < 580) {
      const age = Math.max(0, (snapshot.timeMs - p.lastPopup.timeMs) / rate);
      const alpha = Math.max(0, 1 - age / 580);
      const meta = JUDGEMENT_LABELS[p.lastPopup.judgement];
      const textColor = p.lastPopup.source === "junk" && p.lastPopup.judgement !== "miss" ? C4.junk : meta.color;
      const label = p.lastPopup.holdEvent === "hold_break" ? "HOLD MISS" : p.lastPopup.source === "junk" && p.lastPopup.judgement !== "miss" ? `JUNK ${meta.text}` : meta.text;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = "center";
      const popX = x + w / 2;
      const popY = (opts.upscroll ? y + h * 0.56 : y + h * 0.43) - age * 0.02;
      if (isEnhanced && cfg.isPrimary) {
        const scale = age < 80 ? 1.22 - 0.22 * (age / 80) : 1;
        ctx.save();
        ctx.translate(popX, popY);
        ctx.scale(scale, scale);
        ctx.shadowColor = textColor;
        ctx.shadowBlur = 12;
        ctx.font = `900 22px ${FONT_UI}`;
        ctx.fillStyle = textColor;
        ctx.fillText(label, 0, 0);
        ctx.restore();
      } else {
        ctx.font = `800 ${cfg.isPrimary ? 21 : 13}px ${FONT_UI}`;
        ctx.fillStyle = textColor;
        ctx.fillText(label, popX, popY);
      }
      if (cfg.isPrimary && p.chartCombo > 1) {
        ctx.font = `900 28px ${FONT_MONO3}`;
        ctx.fillStyle = C4.text;
        ctx.fillText(String(p.chartCombo), popX, popY + 32);
      }
      if (cfg.isPrimary && opts.showHitErrorMs && p.lastPopup.hitErrorMs !== null && p.lastPopup.judgement !== "miss") {
        const sign = p.lastPopup.hitErrorMs >= 0 ? "+" : "";
        ctx.font = `700 11px ${FONT_MONO3}`;
        ctx.fillStyle = "#cbd5e1";
        ctx.fillText(`${sign}${Math.round(p.lastPopup.hitErrorMs)}ms`, popX, popY + (p.chartCombo > 1 ? 48 : 18));
      }
      ctx.restore();
    }
    if (isEnhanced && cfg.isPrimary) {
      this.hitEffects.renderTimingBar(ctx, x + w / 2, opts.upscroll ? y + h * 0.68 : y + h * 0.57, Math.min(180, w * 0.58), snapshot.timeMs, opts.locale, snapshot.timing);
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = cfg.isPrimary ? cfg.factionCol : cfg.factionCol === C4.red2P ? "rgba(255, 51, 85, 0.52)" : "rgba(56, 189, 248, 0.52)";
    ctx.lineWidth = cfg.isPrimary ? 2.2 : 1.4;
    ctx.strokeRect(x, y, w, h);
    if (cfg.isPrimary) {
      ctx.fillStyle = cfg.factionCol;
      for (const py of [
        y + 26,
        y + h / 2,
        y + h - 26
      ]) {
        ctx.fillRect(x - 4.5, py - 7, 4.5, 14);
        ctx.fillRect(x + w, py - 7, 4.5, 14);
      }
    }
    ctx.restore();
  }
  drawAtomicRuntimeNote(st, highwayX, laneW, noteH, clipTop, clipBottom, judgeY, timeToY, isMini, songTimeMs, upscroll, skin) {
    const ctx = this.ctx;
    const note = st.note;
    const pad = isMini ? 2 : 5;
    const nx = highwayX + note.lane * laneW + pad;
    const nw = laneW - pad * 2;
    const isJunk = note.source === "junk";
    const isOuter = note.lane === 0 || note.lane === 3;
    const isOverhold = Boolean(st.isHolding && note.endMs !== null && songTimeMs > note.endMs);
    if (note.kind === "hold" && note.endMs !== null) {
      const headY = st.isHolding ? judgeY : timeToY(note.timeMs);
      const tailY = timeToY(note.endMs);
      const validBody = !st.isHolding || (upscroll ? tailY >= headY : tailY <= headY);
      if (validBody) {
        const top = Math.min(headY, tailY);
        const bot = Math.max(headY, tailY);
        if (bot >= clipTop && top <= clipBottom) {
          drawAtomicHoldBody(ctx, skin, nx, nw, top, bot, isOuter, isJunk, isMini);
        }
      }
    }
    if (st.judged && !st.isHolding) return;
    const ny = st.isHolding ? judgeY : timeToY(note.timeMs);
    if (ny < clipTop - 20 || ny > clipBottom + 20) return;
    if (isOverhold) {
      ctx.save();
      ctx.fillStyle = "#fbbf24";
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = isMini ? 1 : 2;
      ctx.fillRect(nx, ny - noteH / 2, nw, noteH);
      ctx.strokeRect(nx, ny - noteH / 2, nw, noteH);
      ctx.restore();
    } else {
      drawAtomicNoteHead(ctx, skin, nx, ny, nw, noteH, isOuter, isJunk, isMini);
    }
  }
  drawCountdownOverlay(snapshot, highwayX, playTop, highwayW, playH, opts, factionCol) {
    const ctx = this.ctx;
    const sec = Math.ceil(Math.abs(snapshot.timeMs) / 1e3);
    ctx.save();
    ctx.fillStyle = "rgba(8, 11, 15, 0.62)";
    ctx.fillRect(highwayX, playTop, highwayW, playH);
    ctx.textAlign = "center";
    ctx.font = `800 16px ${FONT_UI}`;
    ctx.fillStyle = C4.text;
    ctx.fillText(`${snapshot.song.title} \u2014 ${snapshot.song.bpm} BPM`, highwayX + highwayW / 2, playTop + playH * 0.28);
    if (opts.matchBanner) {
      ctx.font = `700 11px ${FONT_MONO3}`;
      ctx.fillStyle = C4.volt;
      ctx.fillText(opts.matchBanner, highwayX + highwayW / 2, playTop + playH * 0.34);
    }
    ctx.font = `900 58px ${FONT_MONO3}`;
    ctx.fillStyle = factionCol;
    ctx.fillText(sec > 0 ? String(sec) : "GO!", highwayX + highwayW / 2, playTop + playH * 0.48);
    ctx.font = `700 12px ${FONT_MONO3}`;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(t(opts.locale, "hud_countdown_hint", {
      lanes: (opts.keyLabels ?? [
        "D",
        "F",
        "J",
        "K"
      ]).join("  "),
      fire: opts.fireKeyLabel ?? "SPACE"
    }), highwayX + highwayW / 2, playTop + playH * 0.56);
    ctx.restore();
  }
};

// src/web/scroll_modal.ts
var MIN_APPROACH_MS = 250;
var MAX_APPROACH_MS = 1200;
var PREVIEW_PATTERN = [
  {
    step16: 0,
    lane: 0
  },
  {
    step16: 0,
    lane: 3
  },
  {
    step16: 2,
    lane: 1
  },
  {
    step16: 4,
    lane: 2
  },
  {
    step16: 6,
    lane: 1
  },
  {
    step16: 7,
    lane: 3,
    isJunk: true
  },
  {
    step16: 8,
    lane: 0,
    isHold: true,
    holdSteps: 3
  },
  {
    step16: 10,
    lane: 2
  },
  {
    step16: 12,
    lane: 1
  },
  {
    step16: 12,
    lane: 2
  },
  {
    step16: 14,
    lane: 3
  },
  {
    step16: 15,
    lane: 0,
    isJunk: true
  }
];
function clamp10(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
function approachMsToOsuSpeed(approachMs) {
  return Math.round(13720 / Math.max(150, approachMs) * 10) / 10;
}
var ScrollSpeedModal = class {
  rootEl;
  callbacks;
  isOpen;
  isPaused;
  previewBpm;
  previewOriginPerfMs;
  pausedTrackMs;
  rafId;
  heldLanes;
  activeHoldsByLane;
  clearedNoteKeys;
  flashes;
  canvas;
  ctx2d;
  canvasW;
  canvasH;
  msValEl;
  speedBigEl;
  osuEquivEl;
  speedBadgeEl;
  togglePlayBtn;
  upscrollToggleEl;
  subtitleEl;
  constructor(rootEl, callbacks) {
    this.rootEl = rootEl;
    this.callbacks = callbacks;
    this.isOpen = false;
    this.isPaused = false;
    this.previewBpm = 150;
    this.previewOriginPerfMs = 0;
    this.pausedTrackMs = 0;
    this.rafId = 0;
    this.heldLanes = [
      false,
      false,
      false,
      false
    ];
    this.activeHoldsByLane = [
      null,
      null,
      null,
      null
    ];
    this.clearedNoteKeys = /* @__PURE__ */ new Set();
    this.flashes = [];
    this.canvasW = 220;
    this.canvasH = 336;
    this.handleKeyDown = (e) => {
      if (!this.isOpen) return;
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.close();
        return;
      }
      const st = this.callbacks.getState();
      const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
      const lane = getLaneForKeyCode(keybinds, e.code);
      if (lane !== void 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        this.triggerLaneTap(lane);
        return;
      }
      if (e.code === "ArrowLeft" || e.code === "ArrowDown") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.callbacks.onChangeScrollApproachMs(clamp10(st.scrollApproachMs + 10, MIN_APPROACH_MS, MAX_APPROACH_MS));
        this.syncUI();
      } else if (e.code === "ArrowRight" || e.code === "ArrowUp") {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.callbacks.onChangeScrollApproachMs(clamp10(st.scrollApproachMs - 10, MIN_APPROACH_MS, MAX_APPROACH_MS));
        this.syncUI();
      }
    };
    this.handleKeyUp = (e) => {
      if (!this.isOpen) return;
      const st = this.callbacks.getState();
      const lane = getLaneForKeyCode(st.keybinds ?? DEFAULT_LANE_KEYBINDS, e.code);
      if (lane !== void 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.triggerLaneRelease(lane);
      }
    };
    this.renderLoop = () => {
      if (!this.isOpen) return;
      this.renderPreviewHighway();
      this.rafId = requestAnimationFrame(this.renderLoop);
    };
    this.canvas = rootEl.querySelector("#scroll-canvas");
    const c2d = this.canvas.getContext("2d");
    if (!c2d) throw new Error("2D Canvas context unavailable for ScrollSpeedModal");
    this.ctx2d = c2d;
    this.msValEl = rootEl.querySelector("#scroll-ms-val");
    this.speedBigEl = rootEl.querySelector("#scroll-big-val");
    this.osuEquivEl = rootEl.querySelector("#scroll-osu-equiv");
    this.speedBadgeEl = rootEl.querySelector("#scroll-tier-badge");
    this.togglePlayBtn = rootEl.querySelector("#btn-scroll-toggle");
    this.upscrollToggleEl = rootEl.querySelector("#scroll-upscroll-toggle");
    this.subtitleEl = rootEl.querySelector("#scroll-subtitle");
    this.bindEvents();
  }
  bindEvents() {
    this.rootEl.querySelector("#btn-scroll-close")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    this.rootEl.querySelector("#btn-scroll-done")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    this.rootEl.addEventListener("click", (e) => {
      if (e.target === this.rootEl) {
        this.close();
      }
    });
    this.rootEl.querySelectorAll("button[data-scroll-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const delta = Number(btn.dataset.scrollStep || 0);
        const st = this.callbacks.getState();
        const next = clamp10(Math.round(st.scrollApproachMs + delta), MIN_APPROACH_MS, MAX_APPROACH_MS);
        this.callbacks.onChangeScrollApproachMs(next);
        this.syncUI();
      });
    });
    this.rootEl.querySelectorAll("button[data-scroll-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const val = clamp10(Number(btn.dataset.scrollPreset || 650), MIN_APPROACH_MS, MAX_APPROACH_MS);
        this.callbacks.onChangeScrollApproachMs(val);
        this.syncUI();
      });
    });
    this.rootEl.querySelectorAll("button[data-scroll-bpm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const nextBpm = Number(btn.dataset.scrollBpm || 150);
        if (nextBpm !== this.previewBpm) {
          this.previewBpm = nextBpm;
          this.previewOriginPerfMs = performance.now();
          this.pausedTrackMs = 0;
          this.activeHoldsByLane = [
            null,
            null,
            null,
            null
          ];
          this.clearedNoteKeys.clear();
          this.syncUI();
        }
      });
    });
    this.togglePlayBtn.addEventListener("click", () => {
      this.togglePlayBtn.blur();
      if (this.isPaused) {
        this.previewOriginPerfMs = performance.now() - this.pausedTrackMs;
        this.isPaused = false;
      } else {
        this.pausedTrackMs = this.getTrackTimeMs();
        this.isPaused = true;
      }
      this.syncUI();
    });
    this.upscrollToggleEl.addEventListener("change", () => {
      this.upscrollToggleEl.blur();
      this.callbacks.onToggleUpscroll(this.upscrollToggleEl.checked);
      this.syncUI();
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.isOpen) return;
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const relX = clamp10((e.clientX - rect.left) / Math.max(1, rect.width), 0, 0.999);
      const lane = Math.floor(relX * 4);
      this.triggerLaneTap(lane);
    });
    window.addEventListener("pointerup", () => {
      if (this.isOpen) {
        for (let lane = 0; lane < 4; lane++) {
          if (this.heldLanes[lane]) {
            this.triggerLaneRelease(lane);
          }
        }
      }
    });
    window.addEventListener("keydown", this.handleKeyDown, true);
    window.addEventListener("keyup", this.handleKeyUp, true);
  }
  handleKeyDown;
  handleKeyUp;
  triggerLaneTap(lane) {
    this.heldLanes[lane] = true;
    const trackMs = this.getTrackTimeMs();
    const st = this.callbacks.getState();
    const beatMs = 6e4 / this.previewBpm;
    const stepMs = beatMs / 4;
    const barMs = stepMs * 16;
    const centerBar = Math.floor(trackMs / barMs);
    let hitKey = null;
    let hitPattern = null;
    let hitNoteMs = 0;
    let bestErr = 145;
    for (let bar = Math.max(0, centerBar - 1); bar <= centerBar + 1; bar++) {
      for (let i = 0; i < PREVIEW_PATTERN.length; i++) {
        const p = PREVIEW_PATTERN[i];
        if (p.lane !== lane) continue;
        const key = `${bar}_${i}`;
        if (this.clearedNoteKeys.has(key) || this.activeHoldsByLane[lane]?.key === key) continue;
        const noteMs = bar * barMs + p.step16 * stepMs;
        const err = Math.abs(trackMs - noteMs);
        if (err < bestErr) {
          bestErr = err;
          hitKey = key;
          hitPattern = p;
          hitNoteMs = noteMs;
        }
      }
    }
    const isJunkHit = Boolean(hitPattern?.isJunk);
    if (hitKey && hitPattern) {
      if (hitPattern.isHold && hitPattern.holdSteps) {
        this.activeHoldsByLane[lane] = {
          key: hitKey,
          lane,
          endMs: hitNoteMs + hitPattern.holdSteps * stepMs,
          isJunk: isJunkHit
        };
      } else {
        this.clearedNoteKeys.add(hitKey);
        if (this.clearedNoteKeys.size > 160) {
          this.clearedNoteKeys.clear();
        }
      }
    }
    const flashColor = hitKey ? isJunkHit ? "#fb923c" : "#38bdf8" : "#94a3b8";
    this.flashes.push({
      lane,
      startPerfMs: performance.now(),
      durationMs: 185,
      color: flashColor
    });
    if (hitKey && st.hitsoundEnabled) {
      const { ctx, synth: synth2 } = this.callbacks.getAudio();
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      if (isJunkHit) {
        synth2.playSfx("hit_junk", 0.58, st.hitsoundOffsetMs);
      } else {
        synth2.playCalibrationHit("purePerfect", 0.58, st.hitsoundOffsetMs);
      }
    }
  }
  triggerLaneRelease(lane) {
    this.heldLanes[lane] = false;
    const hold = this.activeHoldsByLane[lane];
    if (!hold) return;
    const trackMs = this.getTrackTimeMs();
    const st = this.callbacks.getState();
    this.activeHoldsByLane[lane] = null;
    this.clearedNoteKeys.add(hold.key);
    const isOk = Math.abs(trackMs - hold.endMs) <= 190;
    this.flashes.push({
      lane,
      startPerfMs: performance.now(),
      durationMs: 185,
      color: isOk ? hold.isJunk ? "#fb923c" : "#38bdf8" : "#f43f5e"
    });
    if (st.hitsoundEnabled) {
      const { ctx, synth: synth2 } = this.callbacks.getAudio();
      if (ctx.state === "suspended") {
        void ctx.resume();
      }
      synth2.playSfx(isOk ? "hit_hold_ok" : "hit_hold_break", 0.45, st.hitsoundOffsetMs);
    }
  }
  open() {
    if (this.isOpen) return;
    this.isOpen = true;
    this.isPaused = false;
    this.heldLanes = [
      false,
      false,
      false,
      false
    ];
    this.activeHoldsByLane = [
      null,
      null,
      null,
      null
    ];
    this.clearedNoteKeys.clear();
    this.flashes = [];
    this.pausedTrackMs = 0;
    this.previewOriginPerfMs = performance.now();
    this.rootEl.classList.remove("hidden");
    this.resizeCanvas();
    animateModalOpenAfterLayout(this.rootEl);
    this.syncUI();
    this.rafId = requestAnimationFrame(this.renderLoop);
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.heldLanes = [
      false,
      false,
      false,
      false
    ];
    this.activeHoldsByLane = [
      null,
      null,
      null,
      null
    ];
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    closeModalAnimated(this.rootEl);
    this.callbacks.onClose?.();
  }
  isModalOpen() {
    return this.isOpen;
  }
  getTrackTimeMs() {
    if (this.isPaused) return this.pausedTrackMs;
    return Math.max(0, performance.now() - this.previewOriginPerfMs);
  }
  syncUI() {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
    const ms = Math.round(st.scrollApproachMs);
    const osuSpd = approachMsToOsuSpeed(ms);
    if (this.subtitleEl) {
      this.subtitleEl.textContent = t(loc, "scroll_subtitle", {
        keys: formatKeybindsSummary(keybinds, " / ")
      });
    }
    this.msValEl.textContent = `${ms} ms`;
    this.speedBigEl.textContent = `${ms} ms`;
    this.osuEquivEl.textContent = t(loc, "scroll_osu_equiv", {
      spd: osuSpd.toFixed(1)
    });
    this.upscrollToggleEl.checked = st.upscroll;
    let tierKey = "scroll_tier_standard";
    let badgeColor = "#38bdf8";
    if (ms >= 800) {
      tierKey = "scroll_tier_slow";
      badgeColor = "#4ade80";
    } else if (ms >= 550) {
      tierKey = "scroll_tier_standard";
      badgeColor = "#38bdf8";
    } else if (ms >= 400) {
      tierKey = "scroll_tier_fast";
      badgeColor = "#fbbf24";
    } else {
      tierKey = "scroll_tier_hyper";
      badgeColor = "#f43f5e";
    }
    this.speedBadgeEl.textContent = t(loc, tierKey);
    this.speedBadgeEl.style.color = badgeColor;
    this.speedBadgeEl.style.borderColor = badgeColor;
    this.togglePlayBtn.textContent = t(loc, this.isPaused ? "scroll_btn_resume" : "scroll_btn_pause");
    this.rootEl.querySelectorAll("button[data-scroll-preset]").forEach((btn) => {
      const pVal = Number(btn.dataset.scrollPreset || 0);
      btn.classList.toggle("active", Math.abs(pVal - ms) <= 5);
    });
    this.rootEl.querySelectorAll("button[data-scroll-bpm]").forEach((btn) => {
      const bVal = Number(btn.dataset.scrollBpm || 150);
      btn.classList.toggle("active", bVal === this.previewBpm);
    });
  }
  resizeCanvas() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(180, Math.floor(rect.width || 220));
    const h = Math.max(260, Math.floor(rect.height || 336));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    this.canvasW = w;
    this.canvasH = h;
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  renderLoop;
  renderPreviewHighway() {
    const ctx = this.ctx2d;
    const w = this.canvasW;
    const h = this.canvasH;
    const st = this.callbacks.getState();
    const trackMs = this.getTrackTimeMs();
    const nowPerf = performance.now();
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, w, h);
    const padX = 12;
    const topY = 10;
    const botY = h - 10;
    const highW = w - padX * 2;
    const highH = botY - topY;
    const laneW = highW / 4;
    const judgeY = st.upscroll ? topY + Math.round(highH * 0.16) : topY + Math.round(highH * 0.84);
    const travelDist = st.upscroll ? botY - judgeY : judgeY - topY;
    const pxPerMs = travelDist / st.scrollApproachMs;
    const timeToY = (tMs) => {
      const dt = tMs - trackMs;
      return st.upscroll ? judgeY + dt * pxPerMs : judgeY - dt * pxPerMs;
    };
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(padX, topY, highW, highH);
    for (let lane = 0; lane < 4; lane++) {
      if (!this.heldLanes[lane]) continue;
      const lx = padX + lane * laneW;
      const isOuter = lane === 0 || lane === 3;
      const grad = ctx.createLinearGradient(lx, topY, lx, judgeY);
      grad.addColorStop(0, "rgba(56, 189, 248, 0)");
      grad.addColorStop(1, isOuter ? "rgba(248, 250, 252, 0.24)" : "rgba(56, 189, 248, 0.28)");
      ctx.fillStyle = grad;
      ctx.fillRect(lx, topY, laneW, highH);
    }
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let l = 1; l < 4; l++) {
      ctx.beginPath();
      ctx.moveTo(padX + l * laneW, topY);
      ctx.lineTo(padX + l * laneW, botY);
      ctx.stroke();
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(padX, topY, highW, highH);
    ctx.clip();
    const beatMs = 6e4 / this.previewBpm;
    const stepMs = beatMs / 4;
    const barMs = stepMs * 16;
    const minVisibleMs = trackMs - 200;
    const maxVisibleMs = trackMs + st.scrollApproachMs + 220;
    const minBeat = Math.max(0, Math.floor(minVisibleMs / beatMs));
    const maxBeat = Math.ceil(maxVisibleMs / beatMs);
    for (let b = minBeat; b <= maxBeat; b++) {
      const bt = b * beatMs;
      const by = timeToY(bt);
      const isBar = b % 4 === 0;
      ctx.strokeStyle = isBar ? "rgba(148, 163, 184, 0.26)" : "rgba(148, 163, 184, 0.08)";
      ctx.lineWidth = isBar ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(padX, by);
      ctx.lineTo(padX + highW, by);
      ctx.stroke();
    }
    const noteSkin = st.noteSkin ?? "n1_prism";
    const factionCol = st.playerSide === "right" ? MASTER_THEME_TOKENS.colors.red2P : MASTER_THEME_TOKENS.colors.blue1P;
    const noteH = 13;
    drawAtomicReceptors(ctx, noteSkin, padX, laneW, judgeY, noteH, this.heldLanes, factionCol, false, st.upscroll, true, 4, getLaneKeyLabels(st.keybinds ?? DEFAULT_LANE_KEYBINDS));
    for (let lane = 0; lane < 4; lane++) {
      const hold = this.activeHoldsByLane[lane];
      if (hold && trackMs > hold.endMs + 190) {
        this.activeHoldsByLane[lane] = null;
        this.clearedNoteKeys.add(hold.key);
        this.flashes.push({
          lane,
          startPerfMs: nowPerf,
          durationMs: 185,
          color: "#ff3355"
        });
      }
    }
    const minBar = Math.max(0, Math.floor((minVisibleMs - barMs) / barMs));
    const maxBar = Math.ceil(maxVisibleMs / barMs);
    for (let bar = minBar; bar <= maxBar; bar++) {
      for (let i = 0; i < PREVIEW_PATTERN.length; i++) {
        const p = PREVIEW_PATTERN[i];
        const key = `${bar}_${i}`;
        if (this.clearedNoteKeys.has(key)) continue;
        const isHolding = this.activeHoldsByLane[p.lane]?.key === key;
        const noteMs = bar * barMs + p.step16 * stepMs;
        const endMs = p.isHold && p.holdSteps ? noteMs + p.holdSteps * stepMs : null;
        if (!isHolding && ((endMs ?? noteMs) < trackMs - 40 || noteMs > maxVisibleMs)) continue;
        const nx = padX + p.lane * laneW + 4;
        const nw = laneW - 8;
        const isOuter = p.lane === 0 || p.lane === 3;
        const ny = isHolding ? judgeY : timeToY(noteMs);
        const isOverhold = Boolean(isHolding && endMs !== null && trackMs > endMs);
        if (endMs !== null) {
          const tailY = timeToY(endMs);
          const validBody = !isHolding || (st.upscroll ? tailY >= judgeY : tailY <= judgeY);
          if (validBody) {
            const bodyTop = Math.min(ny, tailY);
            const bodyBot = Math.max(ny, tailY);
            drawAtomicHoldBody(ctx, noteSkin, nx, nw, bodyTop, bodyBot, isOuter, Boolean(p.isJunk), false);
          }
        }
        if (isOverhold) {
          ctx.fillStyle = "#fbbf24";
          ctx.strokeStyle = "#fef08a";
          ctx.lineWidth = 1.5;
          this.roundRect(nx, ny - noteH / 2, nw, noteH, 3, true, true);
        } else {
          drawAtomicNoteHead(ctx, noteSkin, nx, ny, nw, noteH, isOuter, Boolean(p.isJunk), false);
        }
      }
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let lane = 0; lane < 4; lane++) {
      const hold = this.activeHoldsByLane[lane];
      if (!hold) continue;
      const cx = padX + lane * laneW + laneW / 2;
      const pulse = 0.65 + 0.35 * Math.sin(trackMs * 0.032);
      const rad = laneW * 0.55 * pulse;
      const grad = ctx.createRadialGradient(cx, judgeY, 2, cx, judgeY, rad);
      grad.addColorStop(0, "rgba(224, 242, 254, 0.72)");
      grad.addColorStop(0.5, "rgba(56, 189, 248, 0.36)");
      grad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, judgeY, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    this.flashes = this.flashes.filter((f) => nowPerf - f.startPerfMs <= f.durationMs);
    for (const f of this.flashes) {
      const p = clamp10((nowPerf - f.startPerfMs) / f.durationMs, 0, 1);
      const inv = 1 - p;
      const expand = 10 * (1 - inv * inv);
      const cx = padX + f.lane * laneW + laneW / 2;
      const fw = laneW - 6 + expand;
      const fh = noteH + expand * 0.7;
      ctx.save();
      ctx.globalAlpha = inv * 0.85;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2;
      this.roundRect(cx - fw / 2, judgeY - fh / 2, fw, fh, 4, false, true);
      ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = factionCol;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(padX, topY, highW, highH);
  }
  roundRect(x, y, w, h, r, fill = false, stroke = false) {
    const ctx = this.ctx2d;
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }
};

// src/web/solo_scores.ts
var SOLO_SCORES_STORAGE_KEY = "battlerhythm_solo_pb_v1";
function makeSoloScoreKey(songId, rate) {
  return `${songId}@${clampPlaybackRate(rate).toFixed(2)}`;
}
function getDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
function isValidGrade(v) {
  return v === "SS" || v === "S" || v === "A" || v === "B" || v === "C" || v === "D";
}
function isValidLamp(v) {
  return v === "AP" || v === "FC" || v === "CLEAR";
}
function loadSoloScores(storage = getDefaultStorage()) {
  if (!storage) return {};
  try {
    const raw = storage.getItem(SOLO_SCORES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const clean = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || typeof v !== "object") continue;
      const rec = v;
      if (typeof rec.songId === "string" && typeof rec.rate === "number" && isValidGrade(rec.grade) && isValidLamp(rec.clearLamp) && typeof rec.accuracy === "number" && Number.isFinite(rec.accuracy)) {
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
            miss: Number(rec.counts?.miss ?? 0) || 0
          },
          achievedAt: Number.isFinite(rec.achievedAt) ? Number(rec.achievedAt) : 0
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}
function saveSoloScores(scores, storage = getDefaultStorage()) {
  if (!storage) return;
  try {
    storage.setItem(SOLO_SCORES_STORAGE_KEY, JSON.stringify(scores));
  } catch {
  }
}
function getSoloRecord(songId, rate, storage = getDefaultStorage()) {
  const all = loadSoloScores(storage);
  return all[makeSoloScoreKey(songId, rate)] ?? null;
}
function getBestSoloRecordForSong(songId, storage = getDefaultStorage()) {
  const all = loadSoloScores(storage);
  const std = all[makeSoloScoreKey(songId, 1)];
  if (std) return std;
  let best = null;
  for (const rec of Object.values(all)) {
    if (rec.songId !== songId) continue;
    if (!best || isBetterSoloScore(rec, best)) {
      best = rec;
    }
  }
  return best;
}
function isBetterSoloScore(candidate, existing) {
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
function recordSoloRun(params, storage = getDefaultStorage()) {
  const rate = clampPlaybackRate(params.rate);
  const s = params.score;
  const record = {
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
      miss: s.originalMiss
    },
    achievedAt: params.nowMs ?? Date.now()
  };
  const all = loadSoloScores(storage);
  const key = makeSoloScoreKey(params.songId, rate);
  const previousBest = all[key] ?? null;
  if (params.isAutoPlay || params.isReplay || s.originalJudged === 0) {
    return {
      record,
      isNewBest: false,
      previousBest
    };
  }
  const isNewBest = isBetterSoloScore(record, previousBest);
  if (isNewBest) {
    all[key] = record;
    saveSoloScores(all, storage);
  }
  return {
    record,
    isNewBest,
    previousBest
  };
}

// src/web/song_picker.ts
function renderSongPickerList(params) {
  const { container, groups, selectedSongId, selectedDiffByGroup: selectedDiffByGroup2, locale, playingPreviewSongId, getPbForChart, onSelectSong, onTogglePreview, onRemovePack } = params;
  container.innerHTML = "";
  for (const group of groups) {
    let activeChartId = selectedDiffByGroup2.get(group.groupId);
    if (!activeChartId || !group.charts.some((c) => c.id === activeChartId)) {
      activeChartId = group.charts[0].id;
      selectedDiffByGroup2.set(group.groupId, activeChartId);
    }
    const directMatch = group.charts.find((c) => c.id === selectedSongId);
    if (directMatch) {
      activeChartId = directMatch.id;
      selectedDiffByGroup2.set(group.groupId, activeChartId);
    }
    const activeChart = group.charts.find((c) => c.id === activeChartId) ?? group.charts[0];
    const isGroupSelected = group.charts.some((c) => c.id === selectedSongId);
    const isPreviewing = playingPreviewSongId !== null && group.charts.some((c) => c.id === playingPreviewSongId);
    const pb = getPbForChart(activeChart.id);
    const activeSec = (activeChart.durationMs / 1e3).toFixed(0);
    const diffText = t(locale, `diff_${activeChart.difficulty}`);
    const notesUnit = t(locale, "song_notes_unit");
    const secUnit = t(locale, "song_sec_unit");
    const isOsu = group.sourceType === "osu";
    const borderColor = getStarRatingBorderColor(activeChart.starRating);
    const badgeTextColor = getStarRatingTextColor(activeChart.starRating);
    const versionDisplay = activeChart.versionName ?? diffText;
    const artistLine = isOsu ? `${group.artist}${group.creator ? ` // ${group.creator}` : ""}` : group.artist;
    const pbBadgeHtml = pb ? `<span class="song-pb-pill" style="color:${getSoloGradeColor(pb.grade)};border-color:${getSoloGradeColor(pb.grade)}">${pb.grade} ${pb.accuracy.toFixed(1)}%${pb.clearLamp !== "CLEAR" ? ` \xB7 ${pb.clearLamp}` : ""}</span>` : "";
    const card = document.createElement("div");
    card.className = `song-card ${isGroupSelected ? "selected" : ""}`;
    card.dataset.groupId = group.groupId;
    card.dataset.selectedSongId = activeChart.id;
    card.style.setProperty("--diff-border-color", borderColor);
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    card.innerHTML = `
      <div class="song-card-top">
        <div>
          <div class="song-card-title">
            ${isOsu ? `<span class="osz-tag">${t(locale, "osz_badge")}</span>` : ""}${group.title}
          </div>
          <div class="song-card-sub">${artistLine}</div>
        </div>
        <div class="song-card-badges">
          ${pbBadgeHtml}
          <span class="badge-chip" style="background:${activeChart.accentColor};color:${badgeTextColor}">\u2605 ${activeChart.starRating.toFixed(2)} ${diffText}</span>
        </div>
      </div>
      <div class="song-card-bottom">
        <div class="song-card-meta">
          ${versionDisplay} \xB7 ${activeChart.bpm} BPM \xB7 OD ${(activeChart.overallDifficulty ?? 8).toFixed(1)} \xB7 ${activeChart.notes.length} ${notesUnit} \xB7 ${activeSec}${secUnit}
        </div>
        <div class="diff-dots-row"></div>
      </div>
    `;
    card.addEventListener("click", () => {
      onSelectSong(activeChart, true);
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onSelectSong(activeChart, true);
      } else if (e.key === " ") {
        e.preventDefault();
      }
    });
    card.addEventListener("keyup", (e) => {
      if (e.key === " ") {
        onSelectSong(activeChart, true);
      }
    });
    const dotsWrap = card.querySelector(".diff-dots-row");
    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.className = `song-preview-btn ${isPreviewing ? "is-playing" : ""}`;
    previewBtn.setAttribute("aria-pressed", String(isPreviewing));
    previewBtn.setAttribute("aria-label", t(locale, isPreviewing ? "song_preview_stop_aria" : "song_preview_play_aria"));
    previewBtn.title = t(locale, isPreviewing ? "song_preview_stop_aria" : "song_preview_play_aria");
    previewBtn.textContent = isPreviewing ? `\u25A0 ${t(locale, "song_preview_playing")}` : "\u25B6";
    previewBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      onTogglePreview(activeChart);
    });
    dotsWrap.appendChild(previewBtn);
    for (const chart of group.charts) {
      const dotTier = t(locale, `diff_${chart.difficulty}`);
      const dot = document.createElement("button");
      dot.type = "button";
      dot.className = `diff-dot-btn ${chart.id === activeChart.id ? "active" : ""}`;
      dot.dataset.songId = chart.id;
      dot.style.backgroundColor = chart.accentColor;
      dot.title = `${chart.versionName ?? dotTier} \u2022 \u2605 ${chart.starRating.toFixed(2)} (${dotTier})`;
      dot.setAttribute("aria-label", dot.title);
      dot.addEventListener("click", (e) => {
        e.stopPropagation();
        selectedDiffByGroup2.set(group.groupId, chart.id);
        onSelectSong(chart, !isGroupSelected);
      });
      dotsWrap.appendChild(dot);
    }
    if (isOsu && group.packId) {
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "song-remove-btn";
      rmBtn.title = t(locale, "osz_remove_title");
      rmBtn.setAttribute("aria-label", t(locale, "osz_remove_title"));
      rmBtn.textContent = "\xD7";
      rmBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        onRemovePack(group.packId);
      });
      dotsWrap.appendChild(rmBtn);
    }
    container.appendChild(card);
  }
}

// src/web/song_preview.ts
var DEFAULT_PREVIEW_DURATION_SEC = 14;
var FADE_IN_SEC = 0.18;
var FADE_OUT_SEC = 0.7;
function computeSongPreviewStartMs(song) {
  const maxStartMs = Math.max(0, song.durationMs - 4e3);
  if (typeof song.previewTimeMs === "number" && Number.isFinite(song.previewTimeMs) && song.previewTimeMs >= 0) {
    return Math.min(maxStartMs, Math.round(song.previewTimeMs));
  }
  if (song.sections.length > 0 && song.bpm > 0) {
    const beatsPerBar = song.timeSignature[0] || 4;
    const barMs = 6e4 / song.bpm * beatsPerBar;
    const drop = song.sections.find((sec) => sec.intensity >= 0.85 && sec.startBar > 0);
    if (drop) {
      return Math.min(maxStartMs, Math.max(0, Math.round(drop.startBar * barMs)));
    }
  }
  return Math.min(maxStartMs, Math.round(song.durationMs * 0.25));
}
var SongPreviewPlayer = class {
  ctx;
  outputNode;
  source;
  fadeGain;
  playingSongId;
  onChangeCallback;
  playSeq;
  constructor(ctx, outputNode) {
    this.ctx = ctx;
    this.outputNode = outputNode;
    this.source = null;
    this.fadeGain = null;
    this.playingSongId = null;
    this.onChangeCallback = null;
    this.playSeq = 0;
  }
  getPlayingSongId() {
    return this.playingSongId;
  }
  play(songId, buffer, startMs, onStateChange) {
    this.stop(false);
    const seq = ++this.playSeq;
    this.playingSongId = songId;
    this.onChangeCallback = onStateChange ?? null;
    this.onChangeCallback?.(songId);
    const safeStartSec = Math.max(0, Math.min(Math.max(0, buffer.duration - 2), startMs / 1e3));
    const remainingSec = Math.max(0.5, buffer.duration - safeStartSec);
    const playDurSec = Math.min(DEFAULT_PREVIEW_DURATION_SEC, remainingSec);
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(1e-4, now);
    gain.gain.linearRampToValueAtTime(0.82, now + Math.min(FADE_IN_SEC, playDurSec * 0.25));
    const fadeOutStart = now + Math.max(FADE_IN_SEC, playDurSec - FADE_OUT_SEC);
    gain.gain.setValueAtTime(0.82, fadeOutStart);
    gain.gain.linearRampToValueAtTime(1e-4, now + playDurSec);
    gain.connect(this.outputNode);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(gain);
    src.onended = () => {
      if (this.playSeq !== seq) return;
      this.cleanupNodes();
      this.playingSongId = null;
      this.onChangeCallback?.(null);
    };
    this.source = src;
    this.fadeGain = gain;
    src.start(now, safeStartSec, playDurSec);
  }
  stop(notify = true) {
    this.playSeq++;
    const hadPlaying = this.playingSongId !== null;
    this.playingSongId = null;
    if (this.source && this.fadeGain) {
      const src = this.source;
      const gain = this.fadeGain;
      this.source = null;
      this.fadeGain = null;
      try {
        const now = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(1e-4, gain.gain.value), now);
        gain.gain.linearRampToValueAtTime(1e-4, now + 0.09);
        src.stop(now + 0.1);
      } catch {
        try {
          src.stop();
          src.disconnect();
          gain.disconnect();
        } catch {
        }
      }
    } else {
      this.cleanupNodes();
    }
    if (notify && hadPlaying) {
      this.onChangeCallback?.(null);
    }
  }
  cleanupNodes() {
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.disconnect();
      } catch {
      }
      this.source = null;
    }
    if (this.fadeGain) {
      try {
        this.fadeGain.disconnect();
      } catch {
      }
      this.fadeGain = null;
    }
  }
};

// src/web/volume_modal.ts
var CHANNEL_LABEL_KEYS = {
  master: "vol_ch_master",
  music: "vol_ch_music",
  hitsound: "vol_ch_hitsound",
  combat: "vol_ch_combat",
  metronome: "vol_ch_metronome"
};
var PRESET_LABEL_KEYS = {
  balanced: "vol_preset_balanced",
  rhythm: "vol_preset_rhythm",
  combat: "vol_preset_combat",
  music: "vol_preset_music"
};
function syncRangeSliderVisual(input, valueText) {
  input.style.setProperty("--attr-min", input.min || "0");
  input.style.setProperty("--attr-max", input.max || "100");
  input.style.setProperty("--control-value", input.value);
  input.setAttribute("aria-valuetext", valueText);
}
var VolumeModal = class {
  dialogEl;
  callbacks;
  isOpen;
  statusFeedback;
  rowEls;
  sliderEls;
  valEls;
  muteBtnEls;
  testBtnEls;
  presetBtnEls;
  statusEl;
  constructor(dialogEl, callbacks) {
    this.dialogEl = dialogEl;
    this.callbacks = callbacks;
    this.isOpen = false;
    this.statusFeedback = {
      kind: "idle"
    };
    this.rowEls = {};
    this.sliderEls = {};
    this.valEls = {};
    this.muteBtnEls = {};
    this.testBtnEls = {};
    this.presetBtnEls = [];
    this.handleKeyDown = (e) => {
      if (!this.isModalOpen()) return;
      if (e.code === "Escape") {
        e.stopPropagation();
      }
    };
    for (const ch of AUDIO_CHANNEL_IDS) {
      this.rowEls[ch] = dialogEl.querySelector(`[data-vol-row="${ch}"]`);
      this.sliderEls[ch] = dialogEl.querySelector(`input[data-vol-slider="${ch}"]`);
      this.valEls[ch] = dialogEl.querySelector(`[data-vol-val="${ch}"]`);
      this.muteBtnEls[ch] = dialogEl.querySelector(`button[data-vol-mute="${ch}"]`);
      this.testBtnEls[ch] = dialogEl.querySelector(`button[data-vol-test="${ch}"]`);
    }
    this.presetBtnEls = Array.from(dialogEl.querySelectorAll("button[data-vol-preset]"));
    this.statusEl = dialogEl.querySelector("#volume-status");
    this.bindEvents();
  }
  bindEvents() {
    this.dialogEl.querySelector("#btn-volume-close")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    this.dialogEl.querySelector("#btn-volume-done")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.close();
    });
    for (const ch of AUDIO_CHANNEL_IDS) {
      const slider = this.sliderEls[ch];
      slider?.addEventListener("input", () => {
        const st = this.callbacks.getState();
        const next = setChannelVolume(st.volume, ch, Number(slider.value));
        this.statusFeedback = {
          kind: "idle"
        };
        this.callbacks.onChangeVolume(next);
        this.syncUI();
      });
      const muteBtn = this.muteBtnEls[ch];
      muteBtn?.addEventListener("click", () => {
        muteBtn.blur();
        const st = this.callbacks.getState();
        const next = toggleChannelMute(st.volume, ch);
        this.statusFeedback = {
          kind: "idle"
        };
        this.callbacks.onChangeVolume(next);
        this.syncUI();
      });
      const testBtn = this.testBtnEls[ch];
      testBtn?.addEventListener("click", () => {
        testBtn.blur();
        const st = this.callbacks.getState();
        const { ctx, synth: synth2, mixer } = this.callbacks.getAudio();
        if (ctx.state === "suspended") {
          void ctx.resume();
        }
        mixer.applySettings(st.volume, true);
        const audible = ch === "master" ? !st.volume.muted.master && st.volume.master > 0 : isPartAudible(st.volume, ch);
        const pct = ch === "master" ? st.volume.muted.master ? 0 : st.volume.master : computeEffectivePartPercent(st.volume, ch);
        if (audible) {
          synth2.playChannelPreview(ch);
          this.statusFeedback = {
            kind: "tested",
            channel: ch,
            pct
          };
        } else {
          this.statusFeedback = {
            kind: "tested_silent",
            channel: ch
          };
        }
        this.syncUI();
      });
    }
    this.presetBtnEls.forEach((btn) => {
      btn.addEventListener("click", () => {
        btn.blur();
        const presetId = btn.dataset.volPreset;
        if (!presetId) return;
        const st = this.callbacks.getState();
        this.statusFeedback = {
          kind: "preset",
          presetId
        };
        this.callbacks.onChangeVolume(applyVolumePreset(st.volume, presetId));
        this.syncUI();
      });
    });
    this.dialogEl.querySelector("#btn-volume-reset")?.addEventListener("click", (e) => {
      e.currentTarget.blur();
      this.statusFeedback = {
        kind: "reset"
      };
      this.callbacks.onChangeVolume(cloneVolumeSettings(DEFAULT_VOLUME_SETTINGS));
      this.syncUI();
    });
    this.dialogEl.addEventListener("close", () => {
      this.isOpen = false;
      this.dialogEl.returnValue = "";
      this.callbacks.onClose?.();
    });
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const r = this.dialogEl.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      this.dialogEl.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e);
      });
      this.dialogEl.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e)) {
          this.close();
        }
        pressedOutside = false;
      });
    }
    window.addEventListener("keydown", this.handleKeyDown, true);
  }
  handleKeyDown;
  open() {
    if (this.isModalOpen()) return;
    this.statusFeedback = {
      kind: "idle"
    };
    this.isOpen = true;
    if (!this.dialogEl.open) {
      this.dialogEl.showModal();
    }
    animateModalOpenAfterLayout(this.dialogEl);
    this.syncUI();
  }
  close() {
    if (this.dialogEl.open) {
      this.dialogEl.close();
    } else {
      this.isOpen = false;
    }
  }
  isModalOpen() {
    return this.isOpen && this.dialogEl.open;
  }
  syncUI() {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const vol = st.volume;
    const masterMuted = vol.muted.master || vol.master === 0;
    const mutedBadge = t(loc, "vol_muted_badge");
    for (const ch of AUDIO_CHANNEL_IDS) {
      const pct = vol[ch];
      const isMuted = vol.muted[ch];
      const row = this.rowEls[ch];
      const slider = this.sliderEls[ch];
      const valEl = this.valEls[ch];
      const muteBtn = this.muteBtnEls[ch];
      const channelName = t(loc, CHANNEL_LABEL_KEYS[ch]);
      row?.classList.toggle("is-muted", isMuted || pct === 0);
      row?.classList.toggle("is-master-muted", ch !== "master" && masterMuted);
      if (slider) {
        slider.value = String(pct);
        const valueText = isMuted ? `${pct}% (${mutedBadge})` : `${pct}%`;
        syncRangeSliderVisual(slider, valueText);
      }
      if (valEl) {
        valEl.textContent = isMuted ? mutedBadge : `${pct}%`;
        valEl.classList.toggle("is-muted-readout", isMuted || pct === 0);
      }
      if (muteBtn) {
        muteBtn.classList.toggle("is-muted", isMuted || pct === 0);
        muteBtn.setAttribute("aria-pressed", String(isMuted));
        const label = t(loc, "vol_btn_mute_aria", {
          channel: channelName
        });
        muteBtn.setAttribute("aria-label", label);
        muteBtn.title = label;
      }
    }
    this.presetBtnEls.forEach((btn) => {
      const presetId = btn.dataset.volPreset;
      btn.classList.toggle("active", Boolean(presetId && matchesVolumePreset(vol, presetId)));
    });
    this.renderStatus(loc, vol);
  }
  renderStatus(loc, vol) {
    const fb = this.statusFeedback;
    let text = "";
    let toneClass = "";
    if (fb.kind === "idle" && vol.muted.master) {
      text = t(loc, "vol_status_master_muted");
      toneClass = "is-error";
    } else {
      switch (fb.kind) {
        case "idle":
          text = t(loc, "vol_status_idle");
          break;
        case "tested":
          text = t(loc, "vol_status_tested", {
            channel: t(loc, CHANNEL_LABEL_KEYS[fb.channel]),
            pct: fb.pct
          });
          toneClass = "is-ok";
          break;
        case "tested_silent":
          text = t(loc, "vol_status_tested_silent", {
            channel: t(loc, CHANNEL_LABEL_KEYS[fb.channel])
          });
          toneClass = "is-error";
          break;
        case "preset":
          text = t(loc, "vol_status_preset", {
            preset: t(loc, PRESET_LABEL_KEYS[fb.presetId])
          });
          toneClass = "is-ok";
          break;
        case "reset":
          text = t(loc, "vol_status_reset");
          toneClass = "is-ok";
          break;
      }
    }
    this.statusEl.textContent = text;
    this.statusEl.className = toneClass ? `keybinds-status ${toneClass}` : "keybinds-status";
  }
};

// src/web/main.ts
var PREFS_KEY = "battlerhythm_prefs_v1";
var HASH_BY_SCREEN = {
  title: "#/title",
  menu: "#/menu",
  multiplayer: "#/multiplayer",
  singleplayer: "#/singleplayer",
  practice: "#/singleplayer/practice",
  lobby: "#/singleplayer/sim",
  settings: "#/settings",
  match: "#/match",
  results: "#/results"
};
var PARENT_SCREEN = {
  menu: "title",
  multiplayer: "menu",
  singleplayer: "menu",
  practice: "singleplayer",
  lobby: "singleplayer",
  settings: "menu",
  results: "lobby"
};
function screenFromHash(hash) {
  const norm = hash.trim().toLowerCase();
  for (const [id, h] of Object.entries(HASH_BY_SCREEN)) {
    if (h === norm) return id;
  }
  return null;
}
function loadSavedPrefs() {
  try {
    const raw = globalThis.localStorage?.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
function savePrefs(s) {
  try {
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify({
      hitEffectStyle: s.hitEffectStyle,
      hitsoundEnabled: s.hitsoundEnabled,
      scrollApproachMs: s.scrollApproachMs,
      inputOffsetMs: s.inputOffsetMs,
      hitsoundOffsetMs: s.hitsoundOffsetMs,
      upscroll: s.upscroll,
      scoringMode: s.scoringMode,
      fireMode: s.fireMode,
      devMode: s.devMode,
      visual: s.visual,
      keybinds: s.keybinds,
      fireKey: s.fireKey,
      volume: s.volume,
      practiceRate: s.practiceRate
    }));
  } catch {
  }
}
var savedPrefs = loadSavedPrefs();
var initialKeybinds = sanitizeKeybindConfig(savedPrefs.keybinds, savedPrefs.fireKey);
var initialVolume = sanitizeVolumeSettings(savedPrefs.volume, savedPrefs.hitsoundEnabled);
var settings = {
  locale: detectInitialLocale(),
  p1SongId: "neon_pulse",
  forceP1Song: false,
  botDifficulty: "club",
  botStrategy: "adaptive",
  watchMode: false,
  practiceRate: clampPlaybackRate(savedPrefs.practiceRate ?? 1),
  practiceWatchMode: false,
  scoringMode: savedPrefs.scoringMode ?? "leak_penalty",
  fireMode: savedPrefs.fireMode ?? "manual",
  hitEffectStyle: savedPrefs.hitEffectStyle === "classic" ? "classic" : "enhanced",
  hitsoundEnabled: !initialVolume.muted.hitsound,
  scrollApproachMs: savedPrefs.scrollApproachMs ?? 650,
  inputOffsetMs: savedPrefs.inputOffsetMs ?? savedPrefs.audioOffsetMs ?? 0,
  hitsoundOffsetMs: savedPrefs.hitsoundOffsetMs ?? 0,
  upscroll: savedPrefs.upscroll ?? false,
  volume: initialVolume,
  devMode: savedPrefs.devMode ?? true,
  visual: sanitizeVisualTuning(savedPrefs.visual),
  keybinds: initialKeybinds.lanes,
  fireKey: initialKeybinds.fire
};
var currentScreen = "title";
var activeMatchPlayerIndex = getPlayerIndexForSide(settings.visual.playerSide);
var audioCtx = null;
var mixerBus = null;
var synth = null;
var clock = null;
var songPreview = null;
var previewRequestSeq = 0;
var renderer = null;
var debugPanel = null;
var calibrationModal = null;
var scrollModal = null;
var keybindsModal = null;
var volumeModal = null;
var inputManager = null;
var activeEngine = null;
var activeSong = null;
var activeSongBuffer = null;
var activeConfig = cloneBalanceConfig();
var activeMatchMode = "battle";
var activePlaybackRate = 1;
var activeSoloBest = null;
var lastMatchMode = "battle";
var lastSoloOutcome = null;
var activeMatchBanner = "";
var activeMatchBannerMode = null;
var lastReplay = null;
var lastMatchResult = null;
var replayPlaybackEvents = null;
var replayCursor = 0;
var rafId = 0;
var titleRafId = 0;
var lastSeenEffectId = 0;
var playedHitsoundIds = /* @__PURE__ */ new Set();
var importedAudioBytes = /* @__PURE__ */ new Map();
var decodedAudioCache = /* @__PURE__ */ new Map();
var bgImageCache = /* @__PURE__ */ new Map();
var activeBackgroundImage = null;
var appEl = document.getElementById("app");
var screenEls = {
  title: document.getElementById("title-screen"),
  menu: document.getElementById("main-menu-screen"),
  multiplayer: document.getElementById("multiplayer-screen"),
  singleplayer: document.getElementById("singleplayer-screen"),
  practice: document.getElementById("practice-screen"),
  lobby: document.getElementById("lobby-screen"),
  settings: document.getElementById("settings-screen"),
  match: document.getElementById("match-screen"),
  results: document.getElementById("results-screen")
};
var pauseModal = document.getElementById("pause-modal");
var songListEl = document.getElementById("song-list");
var practiceSongListEl = document.getElementById("practice-song-list");
var rouletteBanner = document.getElementById("roulette-banner");
var oszStatusEl = document.getElementById("osz-status");
var practiceOszStatusEl = document.getElementById("practice-osz-status");
function ensureAudio() {
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioCtor();
    mixerBus = new AudioMixerBus(audioCtx, settings.volume);
    synth = new ProceduralAudioSynth(audioCtx, (ch) => mixerBus.getNode(ch));
    clock = new AudioClock(audioCtx, mixerBus.getPartNode("music"));
    songPreview = new SongPreviewPlayer(audioCtx, mixerBus.getPartNode("music"));
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {
    });
  }
  clock.userOffsetMs = settings.inputOffsetMs;
  clock.setVolume(1, false);
  mixerBus.applySettings(settings.volume, true);
  return {
    ctx: audioCtx,
    synth,
    clock,
    mixer: mixerBus
  };
}
function drawTitleBackdropFrame(ts) {
  if (currentScreen !== "title") {
    titleRafId = 0;
    return;
  }
  const canvas = document.getElementById("title-bg-canvas");
  if (canvas) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const tSec = ts * 1e-3;
      ctx.strokeStyle = "rgba(212, 255, 51, 0.12)";
      ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        const off = (tSec * 24 + i * 160) % (w + 260) - 130;
        ctx.beginPath();
        ctx.moveTo(off, h);
        ctx.lineTo(off + 190, 0);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(56, 189, 248, 0.24)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.72);
      ctx.lineTo(w * 0.3, h * 0.72);
      ctx.lineTo(w * 0.34, h * 0.68);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 51, 85, 0.24)";
      ctx.beginPath();
      ctx.moveTo(w, h * 0.28);
      ctx.lineTo(w * 0.7, h * 0.28);
      ctx.lineTo(w * 0.66, h * 0.32);
      ctx.stroke();
    }
  }
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    titleRafId = requestAnimationFrame(drawTitleBackdropFrame);
  }
}
function updateDocumentTitle(screen) {
  const loc = settings.locale;
  const suffixByScreen = {
    menu: t(loc, "menu_heading"),
    multiplayer: t(loc, "mp_heading"),
    singleplayer: t(loc, "sp_heading"),
    practice: t(loc, "practice_heading"),
    lobby: t(loc, "sim_heading"),
    settings: t(loc, "st_heading"),
    match: activeMatchMode === "solo" ? t(loc, "hud_solo_badge") : t(loc, "sim_heading"),
    results: lastMatchMode === "solo" ? t(loc, "res_solo_complete") : t(loc, "sim_heading")
  };
  const part = suffixByScreen[screen];
  document.title = part ? `${part} | BattleRhythm` : "BattleRhythm \u2014 4K Mania \xD7 Junk Battle";
}
function stopSongPreview() {
  previewRequestSeq++;
  songPreview?.stop();
  renderSongCards();
}
async function resolveSongAudioBuffer(song) {
  const { ctx, synth: s } = ensureAudio();
  if (song.sourceType === "osu" && song.packId && song.audioFileName) {
    const audioKey = `${song.packId}:${song.audioFileName.toLowerCase()}`;
    let decoded = decodedAudioCache.get(audioKey);
    if (!decoded) {
      const rawBytes = importedAudioBytes.get(audioKey);
      if (!rawBytes) return null;
      try {
        const ab = rawBytes.slice().buffer;
        decoded = await ctx.decodeAudioData(ab);
        decodedAudioCache.set(audioKey, decoded);
      } catch {
        return null;
      }
    }
    song.durationMs = Math.max(song.durationMs, Math.ceil(decoded.duration * 1e3));
    return decoded;
  }
  return s.synthesizeSong(song);
}
async function previewSongHighlight(song) {
  const seq = ++previewRequestSeq;
  ensureAudio();
  const buf = await resolveSongAudioBuffer(song);
  if (seq !== previewRequestSeq || !buf || !songPreview) return;
  if (currentScreen !== "practice" && currentScreen !== "lobby") return;
  const startMs = computeSongPreviewStartMs(song);
  songPreview.play(song.id, buf, startMs, () => {
    renderSongCards();
  });
}
function toggleSongPreview(song) {
  const playingId = songPreview?.getPlayingSongId() ?? null;
  if (playingId === song.id) {
    stopSongPreview();
    return;
  }
  previewSongHighlight(song);
}
function showScreen(name, updateHash = true, animate = true, transitionStyle = "auto") {
  const prev = currentScreen;
  currentScreen = name;
  if (name !== "practice" && name !== "lobby") {
    previewRequestSeq++;
    songPreview?.stop(false);
  }
  const washMode = name === "lobby" || name === "results" && lastMatchMode === "battle" ? "faction" : name === "title" || name === "practice" ? "subtle" : "none";
  transitionBetweenScreens(prev, name, screenEls, animate, () => {
    appEl.setAttribute("data-wash", washMode);
  }, transitionStyle);
  updateDocumentTitle(name);
  if (updateHash && window.location.hash !== HASH_BY_SCREEN[name]) {
    try {
      history.replaceState(null, "", HASH_BY_SCREEN[name]);
    } catch {
    }
  }
  if (titleRafId) {
    cancelAnimationFrame(titleRafId);
    titleRafId = 0;
  }
  if (name === "title") {
    titleRafId = requestAnimationFrame(drawTitleBackdropFrame);
  }
  if (name === "practice" || name === "lobby") {
    renderSongCards();
  }
}
function computeMatchBannerText() {
  if (!activeMatchBannerMode) return "";
  if (activeMatchBannerMode.type === "replay") {
    return t(settings.locale, "banner_replay");
  }
  if (activeMatchBannerMode.type === "locked") {
    return t(settings.locale, "banner_locked", {
      song: getSongById(activeMatchBannerMode.songId).title
    });
  }
  const key = activeMatchBannerMode.pickedFrom === 1 ? "banner_roulette_p1" : "banner_roulette_p2";
  return t(settings.locale, key, {
    p1: getSongById(activeMatchBannerMode.p1Id).title,
    p2: getSongById(activeMatchBannerMode.p2Id).title
  });
}
function syncToolbarLabels() {
  const hitFxBtn = document.getElementById("btn-hitfx");
  if (hitFxBtn) {
    hitFxBtn.textContent = t(settings.locale, settings.hitEffectStyle === "enhanced" ? "btn_fx_enhanced" : "btn_fx_classic");
  }
  const hsBtn = document.getElementById("btn-hitsound");
  if (hsBtn) {
    hsBtn.textContent = t(settings.locale, settings.hitsoundEnabled ? "btn_hitsound_on" : "btn_hitsound_off");
  }
  const muteBtn = document.getElementById("btn-mute");
  if (muteBtn) {
    const musicAudible = isPartAudible(settings.volume, "music");
    muteBtn.textContent = t(settings.locale, musicAudible ? "btn_music_on" : "btn_music_off");
  }
  const dbgBtn = document.getElementById("btn-debug");
  if (dbgBtn) {
    dbgBtn.classList.toggle("hidden", !settings.devMode || activeMatchMode === "solo");
  }
  const qrBtn = document.getElementById("btn-quick-restart");
  if (qrBtn) {
    qrBtn.classList.toggle("hidden", activeMatchMode !== "solo" || Boolean(replayPlaybackEvents));
  }
}
function syncVisualControls() {
  applyVisualThemeToDocument(settings.visual, appEl);
  const isLeft = settings.visual.playerSide === "left";
  for (const [leftId, rightId] of [
    [
      "btn-lobby-side-left",
      "btn-lobby-side-right"
    ],
    [
      "btn-st-side-left",
      "btn-st-side-right"
    ]
  ]) {
    const bL = document.getElementById(leftId);
    const bR = document.getElementById(rightId);
    if (bL) bL.classList.toggle("active-blue", isLeft);
    if (bR) bR.classList.toggle("active-red", !isLeft);
  }
  const cfgPanel = document.getElementById("lobby-config-panel");
  if (cfgPanel) {
    cfgPanel.classList.toggle("f1-blue", isLeft);
    cfgPanel.classList.toggle("f1-red", !isLeft);
  }
  const gradRange = document.getElementById("opt-grad-intensity");
  const gradVal = document.getElementById("val-grad-intensity");
  if (gradRange) gradRange.value = String(settings.visual.factionGradIntensity);
  if (gradVal) gradVal.textContent = `${settings.visual.factionGradIntensity}%`;
  const shakeRange = document.getElementById("opt-shake-intensity");
  const shakeVal = document.getElementById("val-shake-intensity");
  if (shakeRange) shakeRange.value = String(settings.visual.screenShakeIntensity);
  if (shakeVal) shakeVal.textContent = `${settings.visual.screenShakeIntensity}%`;
  const laySel = document.getElementById("opt-battle-layout");
  if (laySel) laySel.value = settings.visual.battleLayout;
  const skinSel = document.getElementById("opt-note-skin");
  if (skinSel) skinSel.value = settings.visual.noteSkin;
  const chamSel = document.getElementById("opt-chamfer-preset");
  if (chamSel) chamSel.value = settings.visual.chamferPreset;
  const devChk = document.getElementById("opt-dev-mode");
  if (devChk) devChk.checked = settings.devMode;
  syncToolbarLabels();
  renderPausedMatchFrameIfActive();
}
function setPlayerSide(side) {
  settings.visual.playerSide = side;
  savePrefs(settings);
  syncVisualControls();
}
function setLocale(locale) {
  settings.locale = locale;
  saveLocale(locale);
  applyDomTranslations(locale);
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === locale);
  });
  renderSongCards();
  syncToolbarLabels();
  syncScrollSummary();
  syncCalibrationSummary();
  syncKeybindsSummary();
  syncVolumeControls();
  calibrationModal?.syncUI();
  scrollModal?.syncUI();
  keybindsModal?.syncUI();
  volumeModal?.syncUI();
  activeMatchBanner = computeMatchBannerText();
  debugPanel?.setLocale(locale);
  updateDocumentTitle(currentScreen);
  renderPausedMatchFrameIfActive();
  if (lastMatchResult && currentScreen === "results") {
    renderResultsBody(lastMatchResult);
  }
}
var selectedDiffByGroup = /* @__PURE__ */ new Map([
  [
    "builtin_neon_pulse",
    "neon_pulse"
  ],
  [
    "builtin_cyber_overdrive",
    "cyber_overdrive"
  ],
  [
    "builtin_clockwork_tempest",
    "clockwork_tempest"
  ]
]);
function formatClockDuration(ms) {
  const totalSec = Math.max(0, Math.round(ms / 1e3));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
function syncPracticePanel() {
  const loc = settings.locale;
  const song = getSongById(settings.p1SongId);
  const rate = clampPlaybackRate(settings.practiceRate);
  settings.practiceRate = rate;
  const rateValEl = document.getElementById("practice-rate-val");
  if (rateValEl) rateValEl.textContent = `${rate.toFixed(2)}\xD7`;
  const effBpm = Math.round(song.bpm * rate * 10) / 10;
  const effDur = formatClockDuration(song.durationMs / rate);
  const rateMetaEl = document.getElementById("practice-rate-meta");
  if (rateMetaEl) {
    rateMetaEl.textContent = t(loc, "practice_rate_meta", {
      rate: rate.toFixed(2),
      bpm: effBpm,
      dur: effDur
    });
  }
  const decBtn = document.getElementById("btn-rate-dec");
  const incBtn = document.getElementById("btn-rate-inc");
  if (decBtn) decBtn.disabled = rate <= SOLO_RATE_MIN + 1e-6;
  if (incBtn) incBtn.disabled = rate >= SOLO_RATE_MAX - 1e-6;
  document.querySelectorAll("[data-practice-rate]").forEach((btn) => {
    const val = Number(btn.dataset.practiceRate || "1");
    const isActive = Math.abs(val - rate) < 5e-3;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  });
  const pbCard = document.getElementById("practice-pb-card");
  if (pbCard) {
    const exactPb = getSoloRecord(song.id, rate);
    const anyPb = exactPb ?? getBestSoloRecordForSong(song.id);
    if (exactPb) {
      const gradeCol = getSoloGradeColor(exactPb.grade);
      const lampText = t(loc, `res_lamp_${exactPb.clearLamp}`);
      pbCard.innerHTML = `
        <div class="practice-pb-top">
          <span class="mono-tag text-blue">${t(loc, "practice_pb_heading")} \xB7 ${rate.toFixed(2)}\xD7</span>
          <span class="solo-lamp-pill lamp-${exactPb.clearLamp}">${lampText}</span>
        </div>
        <div class="practice-pb-main">
          <span class="practice-pb-grade" style="color:${gradeCol}">${exactPb.grade}</span>
          <span class="practice-pb-acc">${exactPb.accuracy.toFixed(2)}%</span>
        </div>
        <div class="practice-pb-meta">
          EX ${exactPb.exPrecision.toFixed(1)}% \xB7 Max Combo ${exactPb.maxCombo} \xB7 UR ${exactPb.unstableRate.toFixed(1)} \xB7 ${exactPb.counts.purePerfect}/${exactPb.counts.perfect}/${exactPb.counts.great}/${exactPb.counts.good}/${exactPb.counts.meh}/${exactPb.counts.miss}
        </div>
      `;
    } else {
      const otherNote = anyPb ? `<div class="practice-pb-meta">${t(loc, "practice_pb_other_rate", {
        grade: anyPb.grade,
        acc: anyPb.accuracy.toFixed(2),
        rate: anyPb.rate.toFixed(2)
      })}</div>` : "";
      pbCard.innerHTML = `
        <div class="practice-pb-top">
          <span class="mono-tag text-blue">${t(loc, "practice_pb_heading")} \xB7 ${rate.toFixed(2)}\xD7</span>
        </div>
        <div class="practice-pb-empty">${t(loc, "practice_pb_empty", {
        rate: rate.toFixed(2)
      })}</div>
        ${otherNote}
      `;
    }
  }
}
function setPracticeRate(nextRate) {
  settings.practiceRate = clampPlaybackRate(nextRate);
  savePrefs(settings);
  syncPracticePanel();
}
function renderSongCards() {
  const groups = getSongGroups();
  const allSongs = getAllSongs();
  if (!allSongs.some((s) => s.id === settings.p1SongId)) {
    settings.p1SongId = allSongs[0].id;
  }
  const playingPreviewSongId = songPreview?.getPlayingSongId() ?? null;
  const onSelectSong = (song, autoPreview) => {
    const prevSong = getSongById(settings.p1SongId);
    const groupChanged = (prevSong.groupId ?? prevSong.id) !== (song.groupId ?? song.id);
    settings.p1SongId = song.id;
    renderSongCards();
    if (autoPreview && (groupChanged || playingPreviewSongId === null)) {
      previewSongHighlight(song);
    }
  };
  const sharedParams = {
    groups,
    selectedSongId: settings.p1SongId,
    selectedDiffByGroup,
    locale: settings.locale,
    playingPreviewSongId,
    getPbForChart: (songId) => getBestSoloRecordForSong(songId),
    onSelectSong,
    onTogglePreview: (song) => toggleSongPreview(song),
    onRemovePack: (packId) => {
      removeImportedPack(packId);
    }
  };
  renderSongPickerList({
    container: songListEl,
    ...sharedParams
  });
  renderSongPickerList({
    container: practiceSongListEl,
    ...sharedParams
  });
  syncPracticePanel();
}
function setOszStatus(message, isError = false) {
  for (const el of [
    oszStatusEl,
    practiceOszStatusEl
  ]) {
    if (!el) continue;
    if (!message) {
      el.classList.add("hidden");
      continue;
    }
    el.textContent = message;
    el.classList.toggle("error", isError);
    el.classList.remove("hidden");
  }
}
function registerParsedPack(packId, songs, audioFiles) {
  registerImportedPack(packId, songs);
  for (const [audioKey, bytes] of audioFiles.entries()) {
    importedAudioBytes.set(`${packId}:${audioKey}`, bytes);
  }
}
async function removeImportedPack(packId) {
  unregisterImportedPack(packId);
  for (const key of Array.from(importedAudioBytes.keys())) {
    if (key.startsWith(`${packId}:`)) {
      importedAudioBytes.delete(key);
      decodedAudioCache.delete(key);
    }
  }
  await deleteStoredOszPack(packId);
  renderSongCards();
}
async function handleOszFiles(files) {
  const fileArr = Array.from(files);
  if (fileArr.length === 0) return;
  for (const file of fileArr) {
    setOszStatus(t(settings.locale, "osz_loading", {
      file: file.name
    }), false);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const packId = `osz_${hashSeed(file.name, bytes.byteLength, Date.now()).toString(16)}`;
      const result = await parseOszPackage(bytes, file.name, packId);
      registerParsedPack(packId, result.songs, result.audioFiles);
      await saveStoredOszPack({
        packId,
        fileName: file.name,
        importedAt: Date.now(),
        bytes: buffer
      });
      selectedDiffByGroup.set(packId, result.songs[0].id);
      settings.p1SongId = result.songs[0].id;
      settings.forceP1Song = true;
      const forceSongChk = document.getElementById("opt-force-song");
      if (forceSongChk) forceSongChk.checked = true;
      renderSongCards();
      const skippedStr = result.skippedCount > 0 ? t(settings.locale, "osz_imported_skipped", {
        n: result.skippedCount
      }) : "";
      setOszStatus(t(settings.locale, "osz_imported_ok", {
        count: result.songs.length,
        file: file.name,
        skipped: skippedStr
      }), false);
    } catch (err) {
      let msgKey = "osz_err_invalid_zip";
      if (err instanceof OszImportError) {
        if (err.code === "no_osu_files") msgKey = "osz_err_no_osu";
        else if (err.code === "no_4k_charts") msgKey = "osz_err_no_4k";
        else if (err.code === "missing_audio") msgKey = "osz_err_missing_audio";
      }
      setOszStatus(t(settings.locale, msgKey, {
        file: file.name
      }), true);
    }
  }
}
async function restorePersistedOszPacks() {
  const packs = await listStoredOszPacks();
  if (packs.length === 0) return;
  for (const pack of packs) {
    try {
      const bytes = new Uint8Array(pack.bytes);
      const result = await parseOszPackage(bytes, pack.fileName, pack.packId);
      registerParsedPack(pack.packId, result.songs, result.audioFiles);
    } catch {
    }
  }
  renderSongCards();
}
function bindTreeAndControls() {
  const titleEl = screenEls.title;
  const enterFromTitle = () => {
    if (currentScreen !== "title") return;
    ensureAudio();
    showScreen("menu");
  };
  titleEl.addEventListener("click", (e) => {
    const target = e.target;
    if (target?.closest("[data-stop-title]")) return;
    enterFromTitle();
  });
  document.getElementById("btn-title-enter")?.addEventListener("click", (e) => {
    e.stopPropagation();
    enterFromTitle();
  });
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => {
      if (el.disabled || el.classList.contains("is-locked")) return;
      const dest = el.dataset.nav;
      if (dest && dest in screenEls) {
        showScreen(dest);
      }
    });
  });
  document.querySelectorAll("[data-st-tab]").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      const targetTab = tabBtn.dataset.stTab;
      document.querySelectorAll("[data-st-tab]").forEach((b) => {
        const active = b.dataset.stTab === targetTab;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      let activePane = null;
      document.querySelectorAll("[data-st-pane]").forEach((pane) => {
        const isTarget = pane.dataset.stPane === targetTab;
        pane.classList.toggle("hidden", !isTarget);
        if (isTarget) activePane = pane;
      });
      if (activePane) {
        animateSettingsPaneSwitch(activePane);
      }
    });
  });
  document.querySelectorAll("[data-set-side]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const side = btn.dataset.setSide === "right" ? "right" : "left";
      setPlayerSide(side);
    });
  });
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const lang = btn.dataset.lang;
      if (lang) setLocale(lang);
    });
  });
  const bindOszDropzone = (dropId, inputId, browseId) => {
    const dropzone = document.getElementById(dropId);
    const fileInput = document.getElementById(inputId);
    const browseBtn = document.getElementById(browseId);
    if (!dropzone || !fileInput || !browseBtn) return;
    const openPicker = () => fileInput.click();
    browseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openPicker();
    });
    dropzone.addEventListener("click", openPicker);
    dropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openPicker();
      }
    });
    dropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropzone.classList.add("drag-over");
    });
    dropzone.addEventListener("dragleave", () => {
      dropzone.classList.remove("drag-over");
    });
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag-over");
      if (e.dataTransfer?.files) {
        handleOszFiles(e.dataTransfer.files);
      }
    });
    fileInput.addEventListener("change", () => {
      if (fileInput.files && fileInput.files.length > 0) {
        handleOszFiles(fileInput.files);
        fileInput.value = "";
      }
    });
  };
  bindOszDropzone("osz-dropzone", "osz-file-input", "osz-browse-btn");
  bindOszDropzone("practice-osz-dropzone", "practice-osz-file-input", "practice-osz-browse-btn");
  const botDiffSel = document.getElementById("opt-bot-diff");
  const botStratSel = document.getElementById("opt-bot-strat");
  const scoringSel = document.getElementById("opt-scoring");
  const fireSel = document.getElementById("opt-fire");
  const hitFxSel = document.getElementById("opt-hit-fx");
  const hitsoundChk = document.getElementById("opt-hitsound");
  const upscrollChk = document.getElementById("opt-upscroll");
  const watchChk = document.getElementById("opt-watch");
  const forceSongChk = document.getElementById("opt-force-song");
  const devModeChk = document.getElementById("opt-dev-mode");
  const gradRange = document.getElementById("opt-grad-intensity");
  const shakeRange = document.getElementById("opt-shake-intensity");
  const layoutSel = document.getElementById("opt-battle-layout");
  const skinSel = document.getElementById("opt-note-skin");
  const chamferSel = document.getElementById("opt-chamfer-preset");
  scoringSel.value = settings.scoringMode;
  fireSel.value = settings.fireMode;
  hitFxSel.value = settings.hitEffectStyle;
  hitsoundChk.checked = settings.hitsoundEnabled;
  upscrollChk.checked = settings.upscroll;
  devModeChk.checked = settings.devMode;
  syncScrollSummary();
  syncCalibrationSummary();
  syncKeybindsSummary();
  syncVolumeControls();
  syncVisualControls();
  botDiffSel.addEventListener("change", () => {
    settings.botDifficulty = botDiffSel.value;
  });
  botStratSel.addEventListener("change", () => {
    settings.botStrategy = botStratSel.value;
  });
  scoringSel.addEventListener("change", () => {
    settings.scoringMode = scoringSel.value;
    savePrefs(settings);
  });
  fireSel.addEventListener("change", () => {
    settings.fireMode = fireSel.value;
    savePrefs(settings);
  });
  hitFxSel.addEventListener("change", () => {
    setHitEffectStyle(hitFxSel.value);
  });
  hitsoundChk.addEventListener("change", () => {
    toggleHitsound(hitsoundChk.checked);
  });
  upscrollChk.addEventListener("change", () => {
    settings.upscroll = upscrollChk.checked;
    savePrefs(settings);
    scrollModal?.syncUI();
  });
  watchChk.addEventListener("change", () => {
    settings.watchMode = watchChk.checked;
  });
  forceSongChk.addEventListener("change", () => {
    settings.forceP1Song = forceSongChk.checked;
  });
  devModeChk.addEventListener("change", () => {
    settings.devMode = devModeChk.checked;
    savePrefs(settings);
    syncToolbarLabels();
    if (!settings.devMode) debugPanel?.toggle(false);
  });
  gradRange.addEventListener("input", () => {
    settings.visual.factionGradIntensity = Number(gradRange.value);
    savePrefs(settings);
    syncVisualControls();
  });
  shakeRange.addEventListener("input", () => {
    settings.visual.screenShakeIntensity = Number(shakeRange.value);
    savePrefs(settings);
    syncVisualControls();
  });
  layoutSel.addEventListener("change", () => {
    settings.visual.battleLayout = layoutSel.value;
    savePrefs(settings);
    syncVisualControls();
  });
  skinSel.addEventListener("change", () => {
    settings.visual.noteSkin = skinSel.value;
    savePrefs(settings);
    syncVisualControls();
  });
  chamferSel.addEventListener("change", () => {
    settings.visual.chamferPreset = chamferSel.value;
    savePrefs(settings);
    syncVisualControls();
  });
  document.getElementById("btn-reset-visual")?.addEventListener("click", () => {
    settings.visual = {
      ...DEFAULT_VISUAL_TUNING
    };
    savePrefs(settings);
    syncVisualControls();
  });
  const masterVolRange = document.getElementById("opt-master-volume");
  masterVolRange?.addEventListener("input", () => {
    applyVolumeSettings(setChannelVolume(settings.volume, "master", Number(masterVolRange.value)));
  });
  document.getElementById("btn-settings-master-mute")?.addEventListener("click", (e) => {
    e.currentTarget.blur();
    applyVolumeSettings(toggleChannelMute(settings.volume, "master"));
  });
  const openScroll = () => {
    stopSongPreview();
    scrollModal?.open();
  };
  const openCalib = () => {
    stopSongPreview();
    calibrationModal?.open();
  };
  const openKeybinds = () => {
    keybindsModal?.open();
  };
  const openVolume = () => {
    stopSongPreview();
    volumeModal?.open();
  };
  document.getElementById("btn-open-scroll")?.addEventListener("click", openScroll);
  document.getElementById("btn-practice-scroll")?.addEventListener("click", openScroll);
  document.getElementById("btn-settings-scroll")?.addEventListener("click", openScroll);
  document.getElementById("btn-open-calibration")?.addEventListener("click", openCalib);
  document.getElementById("btn-practice-calibration")?.addEventListener("click", openCalib);
  document.getElementById("btn-settings-calib")?.addEventListener("click", openCalib);
  document.getElementById("btn-open-keybinds")?.addEventListener("click", openKeybinds);
  document.getElementById("btn-practice-keybinds")?.addEventListener("click", openKeybinds);
  document.getElementById("btn-settings-keybinds")?.addEventListener("click", openKeybinds);
  document.getElementById("btn-open-volume")?.addEventListener("click", openVolume);
  document.getElementById("btn-practice-volume")?.addEventListener("click", openVolume);
  document.getElementById("btn-settings-volume")?.addEventListener("click", openVolume);
  document.getElementById("btn-rate-dec")?.addEventListener("click", () => {
    setPracticeRate(settings.practiceRate - SOLO_RATE_STEP);
  });
  document.getElementById("btn-rate-inc")?.addEventListener("click", () => {
    setPracticeRate(settings.practiceRate + SOLO_RATE_STEP);
  });
  document.querySelectorAll("[data-practice-rate]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setPracticeRate(Number(btn.dataset.practiceRate || "1"));
    });
  });
  const practiceWatchChk = document.getElementById("opt-practice-watch");
  if (practiceWatchChk) {
    practiceWatchChk.checked = settings.practiceWatchMode;
    practiceWatchChk.addEventListener("change", () => {
      settings.practiceWatchMode = practiceWatchChk.checked;
    });
  }
  document.getElementById("btn-start-practice")?.addEventListener("click", () => {
    startSoloPractice(true);
  });
  document.getElementById("btn-start-match")?.addEventListener("click", () => {
    startNewMatch();
  });
  window.addEventListener("keydown", (e) => {
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    const calibOpen = !document.getElementById("calibration-modal")?.classList.contains("hidden");
    const scrollOpen = !document.getElementById("scroll-modal")?.classList.contains("hidden");
    const keybindsOpen = Boolean(keybindsModal?.isModalOpen());
    const volumeOpen = Boolean(volumeModal?.isModalOpen());
    if (calibOpen || scrollOpen || keybindsOpen || volumeOpen) return;
    if (currentScreen === "title" && (e.code === "Enter" || e.code === "Space")) {
      e.preventDefault();
      enterFromTitle();
      return;
    }
    if (e.code === "Escape" && currentScreen !== "match") {
      const parent = currentScreen === "results" ? lastMatchMode === "solo" ? "practice" : "lobby" : PARENT_SCREEN[currentScreen];
      if (parent) {
        e.preventDefault();
        showScreen(parent);
      }
    }
  });
  window.addEventListener("hashchange", () => {
    const target = screenFromHash(window.location.hash);
    if (!target || target === currentScreen) return;
    if (target === "match" && !activeEngine) return;
    if (target === "results" && !lastMatchResult) return;
    if (currentScreen === "match" && target !== "match") {
      stopCurrentMatch();
    }
    showScreen(target, false);
  });
}
async function startNewMatch() {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e6)) >>> 0;
  const allSongs = getAllSongs();
  const botPickIdx = seed % allSongs.length;
  const p2PickId = settings.forceP1Song ? settings.p1SongId : allSongs[botPickIdx].id;
  const picked = pickMatchSong(settings.p1SongId, p2PickId, seed);
  rouletteBanner.textContent = settings.forceP1Song ? t(settings.locale, "roulette_locked", {
    song: picked.song.title
  }) : t(settings.locale, "roulette_picked", {
    p1: getSongById(settings.p1SongId).title,
    p2: getSongById(p2PickId).title,
    selected: picked.song.title,
    from: picked.pickedFrom
  });
  activeMatchBannerMode = settings.forceP1Song ? {
    type: "locked",
    songId: picked.song.id
  } : {
    type: "roulette",
    p1Id: settings.p1SongId,
    p2Id: p2PickId,
    pickedFrom: picked.pickedFrom
  };
  activeMatchBanner = computeMatchBannerText();
  await launchEngineWithConfig({
    mode: "battle",
    playbackRate: 1,
    song: picked.song,
    seed,
    p1PickId: settings.p1SongId,
    p2PickId,
    isReplay: false,
    animate: true
  });
}
async function startSoloPractice(animate = true) {
  const song = getSongById(settings.p1SongId);
  const seed = (Date.now() ^ Math.floor(Math.random() * 1e6)) >>> 0;
  activeMatchBannerMode = null;
  activeMatchBanner = "";
  await launchEngineWithConfig({
    mode: "solo",
    playbackRate: settings.practiceRate,
    song,
    seed,
    p1PickId: song.id,
    p2PickId: song.id,
    isReplay: false,
    animate
  });
}
async function restartActiveRun(animate = false) {
  if (!activeSong) return;
  if (activeMatchMode === "solo") {
    await launchEngineWithConfig({
      mode: "solo",
      playbackRate: activePlaybackRate,
      song: activeSong,
      seed: hashSeed(Date.now(), activeSong.id),
      p1PickId: activeSong.id,
      p2PickId: activeSong.id,
      isReplay: false,
      animate
    });
    return;
  }
  activeMatchBannerMode = {
    type: "locked",
    songId: activeSong.id
  };
  activeMatchBanner = computeMatchBannerText();
  await launchEngineWithConfig({
    mode: "battle",
    playbackRate: 1,
    song: activeSong,
    seed: hashSeed(Date.now(), activeSong.id),
    p1PickId: settings.p1SongId,
    p2PickId: activeSong.id,
    isReplay: false,
    animate
  });
}
async function startReplayMatch(replay) {
  const song = getSongById(replay.songId);
  const mode = replay.mode ?? "battle";
  const rate = mode === "solo" ? clampPlaybackRate(replay.playbackRate ?? 1) : 1;
  activeMatchBannerMode = mode === "solo" ? null : {
    type: "replay"
  };
  activeMatchBanner = computeMatchBannerText();
  await launchEngineWithConfig({
    mode,
    playbackRate: rate,
    song,
    seed: replay.matchSeed,
    p1PickId: replay.p1PickId,
    p2PickId: replay.p2PickId,
    isReplay: true,
    replayData: replay,
    animate: true
  });
}
async function launchEngineWithConfig(params) {
  stopCurrentMatch();
  previewRequestSeq++;
  songPreview?.stop(false);
  const mode = params.mode ?? "battle";
  const rate = mode === "solo" ? clampPlaybackRate(params.playbackRate ?? 1) : 1;
  activeMatchMode = mode;
  activePlaybackRate = rate;
  const { clock: clk } = ensureAudio();
  activeSong = params.song;
  const decodedBuffer = await resolveSongAudioBuffer(params.song);
  if (!decodedBuffer) {
    setOszStatus(t(settings.locale, "osz_err_audio_decode"), true);
    showScreen(mode === "solo" ? "practice" : "lobby");
    return;
  }
  activeSongBuffer = decodedBuffer;
  activeBackgroundImage = null;
  if (params.song.backgroundDataUrl) {
    const cachedBg = bgImageCache.get(params.song.backgroundDataUrl);
    if (cachedBg) {
      activeBackgroundImage = cachedBg;
    } else {
      const img = new Image();
      img.src = params.song.backgroundDataUrl;
      bgImageCache.set(params.song.backgroundDataUrl, img);
      activeBackgroundImage = img;
    }
  }
  activeConfig = params.isReplay && params.replayData ? cloneBalanceConfig(params.replayData.balanceSnapshot) : cloneBalanceConfig({
    scoringMode: settings.scoringMode,
    fireMode: settings.fireMode,
    scrollApproachMs: settings.scrollApproachMs
  });
  if (mode === "solo") {
    activeMatchPlayerIndex = 0;
    activeSoloBest = getSoloRecord(params.song.id, rate);
    const soloAutoProfile = !params.isReplay && settings.practiceWatchMode ? {
      ...BOT_PROFILES.ace,
      name: t(settings.locale, "label_autoplay_ai"),
      fireStrategy: "adaptive"
    } : void 0;
    activeEngine = new MatchEngine({
      mode: "solo",
      playbackRate: rate,
      song: params.song,
      matchSeed: params.seed,
      p1PickId: params.p1PickId,
      p2PickId: params.p2PickId,
      p1: params.isReplay ? {
        label: t(settings.locale, "hud_solo_replay")
      } : {
        label: settings.practiceWatchMode ? t(settings.locale, "label_autoplay_ai") : t(settings.locale, "label_player1"),
        botProfile: soloAutoProfile
      },
      p2: {
        label: "\u2014"
      },
      config: activeConfig,
      recordReplay: !params.isReplay
    });
  } else {
    activeSoloBest = null;
    activeMatchPlayerIndex = getPlayerIndexForSide(settings.visual.playerSide);
    const oppProfile = {
      ...BOT_PROFILES[settings.botDifficulty],
      fireStrategy: settings.botStrategy
    };
    const watchProfile = settings.watchMode ? {
      ...BOT_PROFILES.ace,
      name: t(settings.locale, "label_autoplay_ai"),
      fireStrategy: "adaptive"
    } : void 0;
    const humanSetup = {
      label: settings.watchMode ? t(settings.locale, "label_autoplay_ai") : t(settings.locale, "label_player1"),
      botProfile: watchProfile
    };
    const rivalSetup = {
      label: oppProfile.name,
      botProfile: oppProfile
    };
    activeEngine = new MatchEngine({
      mode: "battle",
      playbackRate: 1,
      song: params.song,
      matchSeed: params.seed,
      p1PickId: params.p1PickId,
      p2PickId: params.p2PickId,
      p1: params.isReplay ? {
        label: t(settings.locale, "label_replay_p1")
      } : activeMatchPlayerIndex === 0 ? humanSetup : rivalSetup,
      p2: params.isReplay ? {
        label: t(settings.locale, "label_replay_p2")
      } : activeMatchPlayerIndex === 1 ? humanSetup : rivalSetup,
      config: activeConfig,
      recordReplay: !params.isReplay
    });
  }
  replayPlaybackEvents = params.isReplay && params.replayData ? params.replayData.events.slice().sort((a, b) => a.timeMs - b.timeMs) : null;
  replayCursor = 0;
  lastSeenEffectId = 0;
  playedHitsoundIds.clear();
  if (mode === "solo") {
    debugPanel?.toggle(false);
  }
  showScreen("match", true, params.animate ?? true, mode === "solo" ? "blade" : "shutter");
  closeModalAnimated(pauseModal, true);
  syncToolbarLabels();
  if (!renderer) {
    const canvas = document.getElementById("battle-canvas");
    renderer = new BattleRenderer(canvas);
    window.addEventListener("resize", () => {
      renderer?.resize();
      renderPausedMatchFrameIfActive();
    });
  }
  renderer.resetEffects();
  renderer.resize();
  renderMatchSnapshot(activeEngine.getSnapshot());
  if (!debugPanel) {
    debugPanel = new DebugPanel(screenEls.match, settings.locale, {
      onInjectBurst: (amt) => {
        if (!activeEngine || activeMatchMode === "solo") return;
        activeEngine.injectDebugAttack(activeMatchPlayerIndex, amt);
      },
      onToggleWatchMode: () => {
        if (!activeEngine || replayPlaybackEvents || activeMatchMode === "solo") return;
        const snap = activeEngine.getSnapshot();
        const nextWatch = !snap.players[activeMatchPlayerIndex].isBot;
        settings.watchMode = nextWatch;
        activeEngine.setPlayerBot(activeMatchPlayerIndex, nextWatch ? {
          ...BOT_PROFILES.ace,
          name: t(settings.locale, "label_autoplay_ai"),
          fireStrategy: "adaptive"
        } : void 0);
        debugPanel?.syncConfig(activeConfig, nextWatch, settings.hitEffectStyle, settings.hitsoundEnabled);
      },
      onChangeFireMode: (nextFireMode) => {
        settings.fireMode = nextFireMode;
        activeConfig.fireMode = nextFireMode;
        if (activeEngine) activeEngine.config.fireMode = nextFireMode;
      },
      onChangeScoringMode: (nextScoringMode) => {
        settings.scoringMode = nextScoringMode;
        activeConfig.scoringMode = nextScoringMode;
        if (activeEngine) activeEngine.config.scoringMode = nextScoringMode;
      },
      onChangeHitFx: (style) => {
        setHitEffectStyle(style);
      },
      onToggleHitsound: () => {
        toggleHitsound();
      }
    });
  }
  debugPanel.syncConfig(activeConfig, (mode === "solo" ? settings.practiceWatchMode : settings.watchMode) && !params.isReplay, settings.hitEffectStyle, settings.hitsoundEnabled);
  inputManager?.setEnabled(!params.isReplay);
  const leadInMs = Math.max(2200, params.song.audioLeadInMs ?? 0);
  await clk.start(activeSongBuffer, leadInMs, rate);
  rafId = requestAnimationFrame(gameLoop);
}
function setHitEffectStyle(style) {
  settings.hitEffectStyle = style;
  savePrefs(settings);
  const hitFxSel = document.getElementById("opt-hit-fx");
  if (hitFxSel) hitFxSel.value = style;
  syncToolbarLabels();
  if (debugPanel && activeEngine) {
    debugPanel.syncConfig(activeConfig, activeEngine.getSnapshot().players[activeMatchPlayerIndex].isBot, settings.hitEffectStyle, settings.hitsoundEnabled);
  }
  renderPausedMatchFrameIfActive();
}
function syncScrollSummary() {
  const ms = Math.round(settings.scrollApproachMs);
  const spd = approachMsToOsuSpeed(ms).toFixed(1);
  const text = t(settings.locale, "scroll_summary_fmt", {
    ms,
    spd
  });
  for (const id of [
    "lobby-scroll-summary",
    "practice-scroll-summary",
    "settings-scroll-summary"
  ]) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}
function syncCalibrationSummary() {
  const inStr = `${settings.inputOffsetMs >= 0 ? "+" : ""}${settings.inputOffsetMs}`;
  const hsStr = settings.hitsoundEnabled ? `${settings.hitsoundOffsetMs}ms` : t(settings.locale, "calib_hitsound_off_badge");
  const text = t(settings.locale, "calib_summary_fmt", {
    in: inStr,
    hs: hsStr
  });
  for (const id of [
    "lobby-offset-summary",
    "practice-offset-summary",
    "settings-offset-summary"
  ]) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}
function syncKeybindsSummary() {
  const summary = formatAllKeybindsSummary({
    lanes: settings.keybinds,
    fire: settings.fireKey
  });
  for (const id of [
    "lobby-keybinds-summary",
    "practice-keybinds-summary",
    "settings-keybinds-summary",
    "title-keybind-hint"
  ]) {
    const el = document.getElementById(id);
    if (el) el.textContent = summary;
  }
}
function syncVolumeControls() {
  const loc = settings.locale;
  const vol = settings.volume;
  const mutedBadge = t(loc, "vol_muted_badge");
  const fmtCh = (ch) => vol.muted[ch] ? mutedBadge : `${vol[ch]}%`;
  const masterRange = document.getElementById("opt-master-volume");
  if (masterRange) {
    masterRange.value = String(vol.master);
    const valText = vol.muted.master ? `${vol.master}% (${mutedBadge})` : `${vol.master}%`;
    syncRangeSliderVisual(masterRange, valText);
  }
  const masterValEl = document.getElementById("val-master-volume");
  if (masterValEl) {
    masterValEl.textContent = fmtCh("master");
    masterValEl.classList.toggle("is-muted-readout", vol.muted.master || vol.master === 0);
  }
  const masterMuteBtn = document.getElementById("btn-settings-master-mute");
  if (masterMuteBtn) {
    masterMuteBtn.classList.toggle("is-muted", vol.muted.master || vol.master === 0);
    masterMuteBtn.setAttribute("aria-pressed", String(vol.muted.master));
    const label = t(loc, "vol_btn_mute_aria", {
      channel: t(loc, "vol_ch_master")
    });
    masterMuteBtn.setAttribute("aria-label", label);
    masterMuteBtn.title = label;
  }
  const settingsSummary = document.getElementById("settings-volume-summary");
  if (settingsSummary) {
    settingsSummary.textContent = t(loc, "vol_summary_parts", {
      music: fmtCh("music"),
      hit: fmtCh("hitsound"),
      sfx: fmtCh("combat"),
      metro: fmtCh("metronome")
    });
  }
  const lobbySummaryText = t(loc, "vol_summary_lobby", {
    master: fmtCh("master"),
    music: fmtCh("music")
  });
  for (const id of [
    "lobby-volume-summary",
    "practice-volume-summary"
  ]) {
    const el = document.getElementById(id);
    if (el) el.textContent = lobbySummaryText;
  }
}
function applyVolumeSettings(next, options) {
  settings.volume = next;
  settings.hitsoundEnabled = !next.muted.hitsound;
  mixerBus?.applySettings(settings.volume, Boolean(options?.immediate));
  savePrefs(settings);
  const hitsoundChk = document.getElementById("opt-hitsound");
  if (hitsoundChk) hitsoundChk.checked = settings.hitsoundEnabled;
  syncVolumeControls();
  syncToolbarLabels();
  syncCalibrationSummary();
  calibrationModal?.syncUI();
  volumeModal?.syncUI();
  if (debugPanel && activeEngine) {
    debugPanel.syncConfig(activeConfig, activeEngine.getSnapshot().players[activeMatchPlayerIndex].isBot, settings.hitEffectStyle, settings.hitsoundEnabled);
  }
}
function toggleHitsound(forced) {
  const nextEnabled = forced ?? !settings.hitsoundEnabled;
  applyVolumeSettings(toggleChannelMute(settings.volume, "hitsound", !nextEnabled));
}
function renderMatchSnapshot(snapshot) {
  if (!renderer) return;
  const isAuto = activeMatchMode === "solo" ? settings.practiceWatchMode : settings.watchMode;
  renderer.render(snapshot, {
    scrollApproachMs: settings.scrollApproachMs,
    upscroll: settings.upscroll,
    showHitErrorMs: true,
    matchBanner: activeMatchBanner,
    locale: settings.locale,
    hitEffectStyle: settings.hitEffectStyle,
    backgroundImage: activeBackgroundImage,
    visualTuning: settings.visual,
    interactiveYou: !isAuto && !replayPlaybackEvents,
    keyLabels: getLaneKeyLabels(settings.keybinds),
    fireKeyLabel: formatKeyCodeLabel(settings.fireKey),
    soloBestRecord: activeSoloBest,
    quickRestartKeyLabel: "~",
    isReplay: Boolean(replayPlaybackEvents)
  });
}
function renderPausedMatchFrameIfActive() {
  if (!activeEngine || !renderer || !clock?.isPaused()) return;
  renderMatchSnapshot(activeEngine.getSnapshot());
}
function gameLoop() {
  if (!activeEngine || !clock || !renderer) return;
  if (!clock.isPaused()) {
    const songTimeMs = clock.getSongTimeMs();
    if (replayPlaybackEvents) {
      while (replayCursor < replayPlaybackEvents.length && replayPlaybackEvents[replayCursor].timeMs <= songTimeMs) {
        const ev = replayPlaybackEvents[replayCursor++];
        if (ev.type === "lane_down" && ev.lane !== void 0) {
          activeEngine.handleInputDown(ev.playerIndex, ev.lane, ev.timeMs);
        } else if (ev.type === "lane_up" && ev.lane !== void 0) {
          activeEngine.handleInputUp(ev.playerIndex, ev.lane, ev.timeMs);
        } else if (ev.type === "fire") {
          activeEngine.triggerFire(ev.playerIndex, ev.timeMs);
        }
      }
    }
    activeEngine.step(songTimeMs);
    const snapshot = activeEngine.getSnapshot();
    const yIdx = activeMatchPlayerIndex;
    if (settings.hitsoundEnabled && synth) {
      for (const popup of snapshot.players[yIdx].recentPopups) {
        if (!playedHitsoundIds.has(popup.id)) {
          playedHitsoundIds.add(popup.id);
          synth.playHitSound(popup, 0.62, settings.hitsoundOffsetMs);
        }
      }
      if (playedHitsoundIds.size > 128) {
        const oldest = playedHitsoundIds.values().next().value;
        if (oldest !== void 0) playedHitsoundIds.delete(oldest);
      }
    }
    if (synth) {
      const combatAudible = isPartAudible(settings.volume, "combat");
      for (const ef of snapshot.effects) {
        if (ef.id > lastSeenEffectId) {
          lastSeenEffectId = ef.id;
          if (!combatAudible) continue;
          if (ef.type === "attack_sent") {
            synth.playAttackImpactSequence(ef.tier ?? "skirmish", ef.playerIndex, true);
          } else if (ef.type === "attack_canceled") {
            synth.playPannedSfx("cancel", ef.playerIndex === yIdx ? 0.54 : 0.36, 40, 0, "combat");
          } else if (ef.type === "junk_spawned") {
            const pan = ef.playerIndex === 0 ? -0.22 : 0.22;
            synth.playPannedSfx("junk_lock", ef.playerIndex === yIdx ? 0.48 : 0.28, 0, pan, "combat");
          }
        }
      }
    }
    renderMatchSnapshot(snapshot);
    debugPanel?.update(snapshot, activeConfig);
    if (snapshot.finished && snapshot.result) {
      if (!replayPlaybackEvents) {
        lastReplay = activeEngine.exportReplay();
      }
      showResults(snapshot.result);
      return;
    }
  }
  rafId = requestAnimationFrame(gameLoop);
}
function stopCurrentMatch() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  clock?.stop();
  inputManager?.setEnabled(false);
}
function togglePause() {
  if (!clock || !activeSongBuffer || !activeEngine || activeEngine.isFinished()) return;
  if (clock.isPaused()) {
    clock.resume(activeSongBuffer);
    closeModalAnimated(pauseModal);
    inputManager?.setEnabled(!replayPlaybackEvents);
  } else {
    clock.pause();
    pauseModal.classList.remove("hidden");
    animateModalOpenAfterLayout(pauseModal);
    inputManager?.setEnabled(false);
  }
}
function renderResultsBody(result) {
  const banner = document.getElementById("res-winner-banner");
  const sub = document.getElementById("res-winner-sub");
  const gridEl = document.getElementById("res-grid");
  const rematchBtn = document.getElementById("btn-rematch");
  const backBtn = document.getElementById("btn-back-lobby");
  const loc = settings.locale;
  if (lastMatchMode === "solo") {
    const s = result.scores[0];
    const tStats = result.telemetry.players[0];
    const song = activeSong ?? getSongById(result.telemetry.songId);
    const rate = result.telemetry.playbackRate ?? activePlaybackRate;
    const grade = computeSoloGrade(s);
    const lamp = computeSoloClearLamp(s);
    const gradeCol = getSoloGradeColor(grade);
    const effBpm = Math.round(song.bpm * rate * 10) / 10;
    const diffText = t(loc, `diff_${song.difficulty}`);
    const isReplayRun = Boolean(replayPlaybackEvents);
    const isAutoRun = !isReplayRun && settings.practiceWatchMode;
    banner.textContent = isReplayRun ? t(loc, "res_solo_replay") : isAutoRun ? t(loc, "res_solo_autoplay") : t(loc, "res_solo_complete");
    banner.className = `res-banner ${isAutoRun || isReplayRun ? "draw" : "win"}`;
    const newBestHtml = lastSoloOutcome?.isNewBest ? `<span class="solo-new-best-pill">${t(loc, "res_solo_new_best")}</span>` : "";
    const lampHtml = `<span class="solo-lamp-pill lamp-${lamp}">${t(loc, `res_lamp_${lamp}`)}</span>`;
    sub.innerHTML = `
      <div>${t(loc, "res_solo_sub", {
      song: song.title,
      stars: song.starRating.toFixed(2),
      diff: diffText,
      od: (song.overallDifficulty ?? 8).toFixed(1),
      rate: rate.toFixed(2),
      bpm: effBpm
    })}</div>
      <div class="solo-res-hero-badges">${newBestHtml}${lampHtml}</div>
    `;
    let pbNote = t(loc, "res_solo_not_saved");
    if (!isAutoRun && !isReplayRun && lastSoloOutcome) {
      if (lastSoloOutcome.previousBest) {
        const delta = s.chartScore - lastSoloOutcome.previousBest.accuracy;
        const deltaStr = `${delta >= 0 ? "+" : ""}${delta.toFixed(2)}%`;
        pbNote = t(loc, "res_solo_pb_delta", {
          delta: deltaStr,
          pb: lastSoloOutcome.previousBest.accuracy.toFixed(2)
        });
      } else {
        pbNote = t(loc, "res_solo_first_pb");
      }
    }
    const pureCount = s.originalPurePerfect;
    const perfCount = Math.max(0, s.originalPerfect - s.originalPurePerfect);
    const totalJudged = Math.max(1, s.originalJudged);
    const judgeRows = [
      {
        label: "PURE PERFECT",
        count: pureCount,
        color: "#38bdf8"
      },
      {
        label: "PERFECT",
        count: perfCount,
        color: "#fbbf24"
      },
      {
        label: "GREAT",
        count: s.originalGreat,
        color: "#4ade80"
      },
      {
        label: "GOOD",
        count: s.originalGood,
        color: "#60a5fa"
      },
      {
        label: "BAD",
        count: s.originalMeh,
        color: "#c084fc"
      },
      {
        label: "MISS",
        count: s.originalMiss,
        color: "#ff3355"
      }
    ];
    const judgeBarsHtml = judgeRows.map((row) => {
      const pct = Math.min(100, row.count / totalJudged * 100);
      return `
        <div class="solo-judge-row">
          <div class="solo-judge-row-head">
            <span style="color:${row.color}">${row.label}</span>
            <span>${row.count}</span>
          </div>
          <div class="solo-judge-track">
            <div class="solo-judge-fill" style="width:${pct.toFixed(1)}%;background:${row.color}"></div>
          </div>
        </div>
      `;
    }).join("");
    const hitErrors = result.hitErrors?.[0] ?? [];
    const timing = activeConfig.timing;
    gridEl.innerHTML = `
      <div class="f1-panel f1-reticle f1-blue res-card">
        <div class="res-card-head">
          <div>
            <div class="mono-tag text-blue">${t(loc, "hud_solo_badge")} \xB7 ${rate.toFixed(2)}\xD7</div>
            <h3>${t(loc, "res_solo_perf_title")}</h3>
          </div>
        </div>
        <div class="solo-res-top-row">
          <div class="solo-grade-emblem" style="color:${gradeCol}">${grade}</div>
          <div class="solo-res-acc-col">
            <div class="res-big-score text-blue">${s.chartScore.toFixed(2)}%</div>
            <div class="solo-res-pb-note">${pbNote}</div>
          </div>
        </div>
        <div class="solo-judge-bars">${judgeBarsHtml}</div>
        <div class="res-rows">
          <div><span>${t(loc, "res_row_ex")}</span><strong>${s.exPrecision.toFixed(1)}%</strong></div>
          <div><span>${t(loc, "hud_solo_combo")}</span><strong>${tStats.maxChartCombo}</strong></div>
          <div><span>${t(loc, "res_row_mean_err")}</span><strong>${s.meanAbsErrorMs.toFixed(1)} ms</strong></div>
        </div>
      </div>
      <div class="f1-panel f1-reticle f1-volt res-card">
        <div class="res-card-head">
          <div>
            <div class="mono-tag volt-text">TELEMETRY // OD ${(song.overallDifficulty ?? 8).toFixed(1)}</div>
            <h3>${t(loc, "res_solo_hist_title")}</h3>
          </div>
        </div>
        <figure class="solo-hist-figure">
          <canvas id="solo-error-histogram" class="solo-hist-canvas" aria-label="${t(loc, "res_solo_hist_title")}"></canvas>
          <figcaption id="solo-hist-caption" class="solo-hist-caption"></figcaption>
        </figure>
        <div id="solo-hist-stats" class="solo-hist-stats"></div>
        <div id="solo-offset-suggest-slot"></div>
      </div>
    `;
    const histCanvas = document.getElementById("solo-error-histogram");
    if (histCanvas) {
      const hist = drawHitErrorHistogram(histCanvas, hitErrors, timing, {
        early: t(loc, "res_hist_early"),
        late: t(loc, "res_hist_late"),
        noData: t(loc, "res_hist_no_data"),
        meanPrefix: t(loc, "res_hist_mean_prefix")
      });
      const meanSignedStr = `${hist.meanMs >= 0 ? "+" : ""}${hist.meanMs.toFixed(1)} ms`;
      const capEl = document.getElementById("solo-hist-caption");
      if (capEl) {
        capEl.textContent = hist.sampleCount === 0 ? t(loc, "res_hist_no_data") : t(loc, "res_hist_caption", {
          mean: meanSignedStr,
          ur: hist.unstableRate.toFixed(1),
          early: hist.earlyPct.toFixed(0),
          late: hist.latePct.toFixed(0),
          n: hist.sampleCount
        });
      }
      const statsEl = document.getElementById("solo-hist-stats");
      if (statsEl) {
        statsEl.innerHTML = `
          <div class="solo-hist-stat"><span>${t(loc, "res_hist_stat_mean")}</span><strong>${hist.sampleCount === 0 ? "--" : meanSignedStr}</strong></div>
          <div class="solo-hist-stat"><span>${t(loc, "res_hist_stat_ur")}</span><strong>${hist.sampleCount === 0 ? "--" : hist.unstableRate.toFixed(1)}</strong></div>
          <div class="solo-hist-stat"><span>${t(loc, "res_hist_stat_split")}</span><strong>${hist.earlyPct.toFixed(0)}% / ${hist.latePct.toFixed(0)}%</strong></div>
        `;
      }
      const suggestSlot = document.getElementById("solo-offset-suggest-slot");
      if (suggestSlot) {
        const curOff = settings.inputOffsetMs;
        const fmtOff = (v) => `${v >= 0 ? "+" : ""}${v}ms`;
        if (hist.suggestedOffsetDeltaMs !== null) {
          const nextOff = Math.max(-300, Math.min(300, curOff + hist.suggestedOffsetDeltaMs));
          suggestSlot.innerHTML = `
            <div class="solo-offset-suggest">
              <button type="button" id="btn-apply-suggested-offset" class="primary-btn">${t(loc, "res_hist_suggest_btn", {
            cur: fmtOff(curOff),
            next: fmtOff(nextOff)
          })}</button>
              <button type="button" id="btn-solo-open-calib" class="ghost-btn">${t(loc, "res_hist_open_calib")}</button>
              <span id="solo-offset-status" class="solo-offset-status" role="status" aria-live="polite"></span>
            </div>
          `;
          const applyBtn = document.getElementById("btn-apply-suggested-offset");
          const statusEl = document.getElementById("solo-offset-status");
          applyBtn?.addEventListener("click", () => {
            settings.inputOffsetMs = nextOff;
            if (clock) clock.userOffsetMs = nextOff;
            savePrefs(settings);
            syncCalibrationSummary();
            calibrationModal?.syncUI();
            if (applyBtn) applyBtn.disabled = true;
            if (statusEl) {
              statusEl.textContent = t(loc, "res_hist_suggest_applied", {
                next: fmtOff(nextOff)
              });
            }
          });
          document.getElementById("btn-solo-open-calib")?.addEventListener("click", () => {
            calibrationModal?.open();
          });
        } else {
          suggestSlot.innerHTML = `
            <button type="button" id="btn-solo-open-calib" class="ghost-btn">${t(loc, "res_hist_open_calib")}</button>
          `;
          document.getElementById("btn-solo-open-calib")?.addEventListener("click", () => {
            calibrationModal?.open();
          });
        }
      }
    }
    if (rematchBtn) rematchBtn.textContent = t(loc, "btn_retry_practice");
    if (backBtn) backBtn.textContent = t(loc, "btn_back_practice");
    return;
  }
  if (rematchBtn) rematchBtn.textContent = t(loc, "btn_rematch");
  if (backBtn) backBtn.textContent = t(loc, "btn_back_lobby");
  const yIdx = activeMatchPlayerIndex;
  if (result.winner === yIdx) {
    banner.textContent = t(loc, "res_victory");
    banner.className = "res-banner win";
  } else if (result.winner === 1 - yIdx) {
    banner.textContent = t(loc, "res_defeat");
    banner.className = "res-banner lose";
  } else {
    banner.textContent = t(loc, "res_draw");
    banner.className = "res-banner draw";
  }
  const reasonText = t(loc, `res_reason_${result.winReason}`);
  sub.textContent = t(loc, "res_sub_meta", {
    song: activeSong?.title ?? "",
    reason: reasonText,
    viol: result.telemetry.auditViolations
  });
  const renderCol = (idx) => {
    const s = result.scores[idx];
    const tStats = result.telemetry.players[idx];
    const isYou = idx === yIdx;
    const isBlue = idx === 0;
    const factionLabel = isBlue ? t(loc, "res_blue_1p") : t(loc, "res_red_2p");
    const title = isYou ? settings.watchMode ? t(loc, "res_p1_auto") : t(loc, "res_p1_you") : t(loc, "res_opponent", {
      name: BOT_PROFILES[settings.botDifficulty].name
    });
    const junkCleared = s.junkPerfect + s.junkGreat;
    const junkClearPct = s.junkReceived === 0 ? "100.0%" : `${(junkCleared / s.junkReceived * 100).toFixed(1)}%`;
    return `
      <div class="f1-panel f1-reticle ${isBlue ? "f1-blue" : "f1-red"} res-card">
        <div class="res-card-head">
          <div>
            <div class="mono-tag ${isBlue ? "text-blue" : "text-red"}">${factionLabel}</div>
            <h3>${title}</h3>
          </div>
          ${isYou ? `<span class="brand-tag">${t(loc, "hud_you")}</span>` : ""}
        </div>
        <div class="res-big-score ${isBlue ? "text-blue" : "text-red"}">${s.matchScore.toFixed(2)}%</div>
        <div class="res-rows">
          <div><span>${t(loc, "res_row_orig_score")}</span><strong>${s.chartScore.toFixed(2)}%</strong></div>
          <div><span>${t(loc, "res_row_ex")}</span><strong>${s.exPrecision.toFixed(1)}%</strong></div>
          <div><span>${t(loc, "res_row_leak")}</span><strong class="${s.junkLeakagePct > 0 ? "bad" : "good"}">-${s.junkLeakagePct.toFixed(2)}%</strong></div>
          <div><span>${t(loc, "res_row_orig_counts")}</span><strong>${s.originalPurePerfect} / ${s.originalPerfect - s.originalPurePerfect} / ${s.originalGreat} / ${s.originalGood} / ${s.originalMeh} / ${s.originalMiss}</strong></div>
          <div><span>${t(loc, "res_row_junk_handled")}</span><strong>${junkCleared} / ${s.junkReceived} (${junkClearPct})</strong></div>
          <div><span>${t(loc, "res_row_junk_miss")}</span><strong class="${s.junkMiss > 0 ? "bad" : ""}">${s.junkMiss}</strong></div>
          <div><span>${t(loc, "res_row_combo_streak")}</span><strong>${tStats.maxChartCombo} / ${tStats.maxCombatStreak}\u26A1</strong></div>
          <div><span>${t(loc, "res_row_ap_stats")}</span><strong>${tStats.totalAPGenerated} / ${tStats.totalAPSent} / ${tStats.totalAPCanceled}</strong></div>
          <div><span>${t(loc, "res_row_peak_nps")}</span><strong>${tStats.peakLocalMergedNPS} NPS</strong></div>
          <div><span>${t(loc, "res_row_mean_err")}</span><strong>${s.meanAbsErrorMs.toFixed(1)} ms</strong></div>
        </div>
      </div>
    `;
  };
  gridEl.innerHTML = renderCol(0) + renderCol(1);
}
function showResults(result) {
  stopCurrentMatch();
  lastMatchResult = result;
  lastMatchMode = activeMatchMode;
  if (lastMatchMode === "solo") {
    const songId = activeSong?.id ?? result.telemetry.songId;
    lastSoloOutcome = recordSoloRun({
      songId,
      rate: result.telemetry.playbackRate ?? activePlaybackRate,
      score: result.scores[0],
      maxCombo: result.telemetry.players[0].maxChartCombo,
      isAutoPlay: settings.practiceWatchMode,
      isReplay: Boolean(replayPlaybackEvents)
    });
    renderSongCards();
  } else {
    lastSoloOutcome = null;
  }
  showScreen("results");
  renderResultsBody(result);
  const replayBtn = document.getElementById("btn-watch-replay");
  replayBtn.disabled = lastReplay === null;
}
function init() {
  const calibEl = document.getElementById("calibration-modal");
  calibrationModal = new CalibrationModal(calibEl, {
    getAudio: () => ensureAudio(),
    getState: () => ({
      locale: settings.locale,
      inputOffsetMs: settings.inputOffsetMs,
      hitsoundOffsetMs: settings.hitsoundOffsetMs,
      hitsoundEnabled: settings.hitsoundEnabled,
      scrollApproachMs: settings.scrollApproachMs,
      upscroll: settings.upscroll,
      noteSkin: settings.visual.noteSkin,
      playerSide: settings.visual.playerSide,
      keybinds: settings.keybinds,
      fireKey: settings.fireKey
    }),
    onChangeInputOffset: (nextMs) => {
      settings.inputOffsetMs = nextMs;
      if (clock) clock.userOffsetMs = nextMs;
      savePrefs(settings);
      syncCalibrationSummary();
    },
    onChangeHitsoundOffset: (nextMs) => {
      settings.hitsoundOffsetMs = nextMs;
      savePrefs(settings);
      syncCalibrationSummary();
    },
    onToggleHitsound: (enabled) => {
      toggleHitsound(enabled);
    }
  });
  const scrollEl = document.getElementById("scroll-modal");
  scrollModal = new ScrollSpeedModal(scrollEl, {
    getAudio: () => ensureAudio(),
    getState: () => ({
      locale: settings.locale,
      scrollApproachMs: settings.scrollApproachMs,
      upscroll: settings.upscroll,
      hitsoundEnabled: settings.hitsoundEnabled,
      hitsoundOffsetMs: settings.hitsoundOffsetMs,
      noteSkin: settings.visual.noteSkin,
      playerSide: settings.visual.playerSide,
      keybinds: settings.keybinds
    }),
    onChangeScrollApproachMs: (nextMs) => {
      settings.scrollApproachMs = nextMs;
      activeConfig.scrollApproachMs = nextMs;
      if (activeEngine) activeEngine.config.scrollApproachMs = nextMs;
      savePrefs(settings);
      syncScrollSummary();
      renderPausedMatchFrameIfActive();
    },
    onToggleUpscroll: (upscroll) => {
      settings.upscroll = upscroll;
      const upscrollChk = document.getElementById("opt-upscroll");
      if (upscrollChk) upscrollChk.checked = upscroll;
      savePrefs(settings);
      renderPausedMatchFrameIfActive();
    }
  });
  const keybindsEl = document.getElementById("keybinds-modal");
  keybindsModal = new KeybindsModal(keybindsEl, {
    getState: () => ({
      locale: settings.locale,
      keybinds: {
        lanes: settings.keybinds,
        fire: settings.fireKey
      },
      playerSide: settings.visual.playerSide
    }),
    onChangeKeybinds: (nextConfig) => {
      settings.keybinds = nextConfig.lanes;
      settings.fireKey = nextConfig.fire;
      inputManager?.setKeybinds(nextConfig);
      savePrefs(settings);
      syncKeybindsSummary();
      scrollModal?.syncUI();
      calibrationModal?.syncUI();
      renderPausedMatchFrameIfActive();
    }
  });
  const volumeEl = document.getElementById("volume-modal");
  volumeModal = new VolumeModal(volumeEl, {
    getAudio: () => ensureAudio(),
    getState: () => ({
      locale: settings.locale,
      volume: settings.volume
    }),
    onChangeVolume: (nextVol) => {
      applyVolumeSettings(nextVol);
    }
  });
  bindTreeAndControls();
  setLocale(settings.locale);
  inputManager = new InputManager({
    onLaneDown: (lane, ts) => {
      const isAuto = activeMatchMode === "solo" ? settings.practiceWatchMode : settings.watchMode;
      if (!activeEngine || !clock || clock.isPaused() || isAuto) return;
      const popup = activeEngine.handleInputDown(activeMatchPlayerIndex, lane, clock.eventToSongTimeMs(ts));
      if (popup && settings.hitsoundEnabled && synth) {
        playedHitsoundIds.add(popup.id);
        synth.playHitSound(popup, 0.65, settings.hitsoundOffsetMs);
      }
    },
    onLaneUp: (lane, ts) => {
      const isAuto = activeMatchMode === "solo" ? settings.practiceWatchMode : settings.watchMode;
      if (!activeEngine || !clock || clock.isPaused() || isAuto) return;
      activeEngine.handleInputUp(activeMatchPlayerIndex, lane, clock.eventToSongTimeMs(ts));
    },
    onFire: (ts) => {
      if (activeMatchMode === "solo") return;
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      activeEngine.triggerFire(activeMatchPlayerIndex, clock.eventToSongTimeMs(ts));
    },
    onTogglePause: () => togglePause(),
    onToggleDebug: () => {
      if (settings.devMode && activeMatchMode === "battle") debugPanel?.toggle();
    },
    onQuickRestart: () => {
      if (activeMatchMode === "solo" && activeEngine && !replayPlaybackEvents && !clock?.isPaused()) {
        restartActiveRun(false);
      }
    }
  }, {
    lanes: settings.keybinds,
    fire: settings.fireKey
  });
  inputManager.attach();
  document.getElementById("btn-pause")?.addEventListener("click", () => togglePause());
  document.getElementById("btn-quick-restart")?.addEventListener("click", () => {
    if (activeMatchMode === "solo" && !replayPlaybackEvents) {
      restartActiveRun(false);
    }
  });
  document.getElementById("btn-debug")?.addEventListener("click", () => {
    if (settings.devMode && activeMatchMode === "battle") debugPanel?.toggle();
  });
  document.getElementById("btn-hitsound")?.addEventListener("click", () => toggleHitsound());
  document.getElementById("btn-hitfx")?.addEventListener("click", () => {
    setHitEffectStyle(settings.hitEffectStyle === "enhanced" ? "classic" : "enhanced");
  });
  document.getElementById("btn-mute")?.addEventListener("click", () => {
    applyVolumeSettings(toggleChannelMute(settings.volume, "music"));
  });
  document.getElementById("btn-quit-match")?.addEventListener("click", () => {
    stopCurrentMatch();
    showScreen(activeMatchMode === "solo" ? "practice" : "lobby");
  });
  document.getElementById("btn-resume")?.addEventListener("click", () => togglePause());
  document.getElementById("btn-pause-scroll")?.addEventListener("click", () => scrollModal?.open());
  document.getElementById("btn-pause-calibration")?.addEventListener("click", () => calibrationModal?.open());
  document.getElementById("btn-pause-keybinds")?.addEventListener("click", () => keybindsModal?.open());
  document.getElementById("btn-pause-volume")?.addEventListener("click", () => volumeModal?.open());
  document.getElementById("btn-restart")?.addEventListener("click", () => {
    restartActiveRun(false);
  });
  document.getElementById("btn-abort")?.addEventListener("click", () => {
    stopCurrentMatch();
    showScreen(activeMatchMode === "solo" ? "practice" : "lobby");
  });
  document.getElementById("btn-watch-replay")?.addEventListener("click", () => {
    if (lastReplay) startReplayMatch(lastReplay);
  });
  document.getElementById("btn-rematch")?.addEventListener("click", () => {
    if (lastMatchMode === "solo") startSoloPractice(true);
    else startNewMatch();
  });
  document.getElementById("btn-back-lobby")?.addEventListener("click", () => {
    showScreen(lastMatchMode === "solo" ? "practice" : "lobby");
  });
  const initialHashScreen = screenFromHash(window.location.hash);
  const safeInitial = initialHashScreen && initialHashScreen !== "match" && initialHashScreen !== "results" ? initialHashScreen : "title";
  showScreen(safeInitial, true, false);
  restorePersistedOszPacks();
}
init();
