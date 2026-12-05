# Game Design Specification (`BattleRhythm`)

## 1. Core Loop

1. Both players select a song (entering a 50/50 Song Roulette unless locked for practice) and play the **exact same Original 4K Chart**.
2. Every Perfect **Beat-Point** (including Original notes, Junk notes, and merged chords) builds `combatStreak` and `attackCharge`, automatically banking integer **Attack Points (`attackBank`)**.
3. Pressing `Space` (or automatic modes) spends `attackBank`:
   - **Defense First**: Cancels own pending attacks in the **Incoming Garbage Bar** (FIFO by soonest settlement).
   - **Offense Second**: Leftover AP launches a tiered burst (**Skirmish**, **Assault**, or **Overdrive**) into the opponent's Incoming Queue.
4. Once an incoming packet reaches its beat-quantized `settleAtMs`, it locks and materializes **musical Junk notes** directly into the target player's 4 lanes with guaranteed sight-read warning.
5. Clearing Junk with Perfect timing feeds `0.72x` counter-charge into your own Attack Bank; missing or ignoring Junk leaks `matchScore` (`leak_penalty` model).
6. Match ends at song completion; the winner is decided by **Final Match Score** (not HP depletion).

---

## 2. Dynamic OD Timing, Holds (LN) & Beat-Point Grouping

Implemented in `src/core/osu_judgement.ts`, `src/core/judgement_engine.ts`, and `src/config/balance.ts`:

- **Dynamic osu!mania Overall Difficulty (OD) Timing Windows**:
  - `.osu` charts read `[Difficulty] OverallDifficulty` (defaults to `OD 5` if omitted in the `.osu` file); built-in charts automatically derive `OD 5.0–9.5` from Star Rating via `clamp(5.0 + starRating * 0.72, 5.0, 9.5)`. Engine fallback default is `DEFAULT_OSU_OD = 8`.
  - **6-Tier Tap Half-Windows (`±ms`)** (display names use text tiers while math strictly follows osu!mania OD formulas):
    - `Pure Perfect` (`purePerfect`): `22.4 - 0.6×OD` (`OD < 5`) or `24.9 - 1.1×OD` (`OD >= 5`) — e.g. **`±16.1 ms`** at OD 8
    - `Perfect` (`perfect`): `64 - 3×OD` — e.g. **`±40.0 ms`** at OD 8
    - `Great` (`great`): `97 - 3×OD` — e.g. **`±73.0 ms`** at OD 8
    - `Good` (`good`): `127 - 3×OD` — e.g. **`±103.0 ms`** at OD 8
    - `Bad` (`meh`): `151 - 3×OD` — e.g. **`±127.0 ms`** at OD 8
    - `Miss` / Early Cutoff: `188 - 3×OD` — e.g. **`±164.0 ms`** at OD 8 (presses earlier than `-missCutoffMs` are ignored for ghost-press protection; presses in `[-missCutoffMs, -mehMs)` register an early `Miss`; notes passing `+mehMs` auto-miss).
- **Long Notes (Hold / LN) — Dual Head + `1.5×` Tail Scoring**:
  - **Head**: Judged using standard Tap timing windows. Missing the head cascades to a tail `Miss` (`hold_break`).
  - **Tail**: Judged independently on release using `1.5×` scaled release windows (`computeOsuManiaTailWindows`, e.g. `±24.2 / 60.0 / 109.5 / 154.5 / 190.5 ms` at OD 8).
  - Clean release within the `1.5×` `Bad` (`meh`) window triggers `hold_complete` and awards a duration-scaled sustain charge bonus.
  - Releasing too early (before `endMs - 1.5×mehMs`) or overholding past `endMs + 1.5×mehMs` triggers tail `Miss` (`hold_break`), resetting `chartCombo` (if original) and `combatStreak` + `attackCharge`.
- **Beat-Point Grouping**:
  - Notes within a `5 ms` bucket form **one Beat-Point** (1 tap, 2-note jump, or 4-note chord = 1 Combat Beat-Point).
  - A Beat-Point resolves once all notes in that timestamp bucket are judged, taking the **worst** judgement among its notes (`Pure Perfect` and `Perfect` both map to combat `perfect`; `Good` and `Bad` map to combat `good`).

---

## 3. Separated Metrics & Attack Economy

Four metrics are strictly decoupled (`src/core/combat_engine.ts`, `src/core/judgement_engine.ts`):

| Metric | Scope | Effect of Great / Good / Bad | Effect of Miss (or Hold Break) |
|---|---|---|---|
| `chartCombo` | Original notes & LN tails | **Increments** (aligned with osu!mania) | Resets to `0` |
| `combatStreak` | Original + Junk Beat-Points | Resets to `0` | Resets to `0` |
| `attackCharge` | Fractional `[0, 1)` progress | **Preserved** | Resets to `0` |
| `attackBank` | Integer AP (`0..20`) | **Preserved** | **Preserved** |

- **Continuous Auto-Banking**: Whenever `attackCharge >= 1.0`, `1.0` automatically converts into `+1 attackBank`. Players never need to intentionally drop a streak to cash out points.
- **Density Normalization**: `densityNorm = clamp((4.5 / chartBPS)^0.65, 0.55, 1.65)` so slow and fast songs generate comparable AP/second.
- **Bounded Streak Multiplier**: Tiered from `1.00x` (`1–7`) up to a hard cap of `1.75x` (`45+`), preventing runaway snowballs.
- **Damped Junk Rebound**: Pure Junk Beat-Points charge at `0.72x`; merged Original+Junk chords charge at `1.20x` (without double-counting).

---

## 4. Attack Dispatch, Queue Lifecycle & Cutoff

- **Fire Modes** (`BalanceConfig.fireMode`):
  - `manual` (default): `Space` fires when `attackBank >= 3` (offensive) or `attackBank >= 1` (if incoming queue is non-empty). Cooldown `900 ms`, max spend `14 AP` per press. Firing never breaks combo or streak.
  - `hybrid`: Automatically cancels imminent incoming attacks (`<= 1050 ms` from lock); manual `Space` launches offensive bursts.
  - `auto_phrase`: Auto-cancels imminent attacks and auto-fires `>= 4 AP` on 4-bar musical phrases.
- **Burst Tiers & Initiative Launch Bonus**:
  - **Skirmish (`1–5 AP` net sent)**: `+0` bonus AP; focused singles & alternating taps.
  - **Assault (`6–10 AP` net sent)**: `+2` bonus AP; staircases, accent chords, light holds.
  - **Overdrive (`11–14 AP` net sent)**: `+3` bonus AP; dense musical spikes (mini-streams, staircases, jumps, controlled mini-jacks, holds).
- **Beat-Quantized Delay**: Target `2200 ms`, snapped forward to the next 2-beat boundary of the song grid, clamped to `[1700 ms, 3200 ms]`.
- **Sight-Read Pre-Warning**: Materialized Junk notes cannot appear earlier than `settleAtMs + max(scrollApproachMs + 250 ms, 1100 ms)`.
- **Song-End Cutoff**: Attacks are locked past `attackCutoffMs` (bar-aligned `~7000 ms` before the final original note). No Junk note may be placed past `lastOriginalNoteMs - 500 ms`.

---

## 5. Musical Junk Generator & Hard Physical Constraints

Pre-song `ChartAnalyzer` builds a `MusicalGrid` scoring 1/4, 1/8, and 1/16 slots by section intensity, downbeats, melody hits, and drum accents. At settlement, `JunkGenerator` commits cohesive patterns verified by `GeneratorValidator` against the **merged** chart (`Original + Existing Junk + Candidate Junk`):

1. No duplicate same-lane overlaps; `minSameLaneGapMs >= 115 ms`.
2. Strict hold exclusion (`[hold.startMs - 90 ms, hold.endMs + 90 ms]` on same lane).
3. Simultaneous note cap (`<= 2` Skirmish, `<= 3` Assault/Overdrive, never `> 4`).
4. Local 1000 ms merged NPS cap (`<= min(16.5, max(12.5, ceil(peakOriginalNPS * 1.5)))`).
5. Max `2` consecutive jacks per lane (`<= 210 ms` gap).
6. Max `4` chords per 1000 ms window.
7. Single-hand load cap (`<= 4` notes per hand in any 600 ms window; blocks fast adjacent taps during same-hand holds).
8. Sight-read pre-warning enforcement (`earliestNoteMs`).
9. Song-end margin (`<= lastOriginalNoteMs - 500 ms`).
10. Composite local merged difficulty cap (`<= 20.0`).

If a burst window saturates physical capacity, `JunkGenerator` extends the search window up to `+4` bars before cutoff and gracefully records any unplaceable remainder as `overflowAmount` without ever breaking a constraint.

---

## 6. Scoring & Victory Resolution

- **Original Chart Score (`0.00% – 100.00%`)**: Computed exclusively from original judgement units (1 unit per tap, 2 units per LN: head + tail) using official osu!mania accuracy weights (`src/config/balance.ts`):
  - `Pure Perfect = 1.0`, `Perfect = 1.0`, `Great = 2/3`, `Good = 1/3`, `Bad = 1/6`, `Miss = 0.0`.
- **Match Score Modes** (`BalanceConfig.scoringMode`):
  - `leak_penalty` (**Default — Model C1**): `matchScore = clamp(chartScore - junkLeakagePct, 0, 100)`, where Junk `Pure Perfect / Perfect` costs `0.00%`, `Great` `-0.02%`, `Good` `-0.08%`, `Bad` `-0.14%`, and `Miss` (tap or LN head/tail) `-0.25%`.
  - `pure_pressure` (**Model A**): `matchScore = chartScore`.
  - `junk_bonus` (**Model B**): `matchScore = clamp(chartScore + 0.04 * junkPerfect - 0.25 * junkMiss, 0, 125)`.
- **Tiebreakers** (when `matchScore` is equal within `1e-4`):
  1. Higher **EX Precision** (`Pure Perfect %` across all judged units)
  2. Higher **Total AP Sent**
  3. Lower **Mean Absolute Timing Error (ms)**
