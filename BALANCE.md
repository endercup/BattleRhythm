# Balance Parameters, Formulas & Simulation Report (`BattleRhythm`)

All tunable parameters are centralized in `src/config/balance.ts` (`DEFAULT_BALANCE_CONFIG`) and dynamic OD timing formulas live in `src/core/osu_judgement.ts`.

---

## 1. Core Mathematical Formulas

### Attack Charge Gain per Perfect Beat-Point
$$\Delta\text{Charge} = \text{baseAPPerBeat} \times \text{densityNorm} \times M(\text{streak}) \times \text{sourceFactor}$$

- `baseAPPerBeat = 0.19`
- $\text{densityNorm} = \text{clamp}\left((4.5 / \text{chartBPS})^{0.65},\; 0.55,\; 1.65\right)$
- Streak Tiers $M(\text{streak})$:
  - `1–7`: `1.00x` | `8–15`: `1.20x` | `16–27`: `1.40x` | `28–44`: `1.60x` | `45+`: `1.75x`
- `sourceFactor`: Original = `1.00`, Pure Junk = `0.72`, Merged Original+Junk Chord = `1.20`.
- Hold completion bonus: $\text{clamp}(0.50 + 0.25 \cdot \text{durSec},\; 0.50,\; 0.90) \times \text{densityNorm} \times 0.45 \times (0.72\text{ if Junk})$.

### Worst-Case Junk Loop Rebound Proof
$$G_{\text{loop}} = 0.85 \times 1.05 \times 0.19 \times \text{densityNorm} \times 1.75 \times 0.72$$
- At `densityNorm = 1.00`: $G_{\text{loop}} = 0.213 < 1.0$
- At maximum `densityNorm = 1.65`: $G_{\text{loop}} = 0.352 < 1.0$

### Key Balance Constants (`src/config/balance.ts` & `src/core/osu_judgement.ts`)

| Category | Parameter | Default |
|---|---|---|
| Timing (Dynamic OD) | `Pure Perfect / Perfect / Great / Good / Bad` (cutoff) | Dynamic osu!mania OD (`DEFAULT_OSU_OD = 8` → `16.1 / 40.0 / 73.0 / 103.0 / 127.0 ms`, cutoff `164.0 ms`, LN tail `1.5×`) |
| Combat | `maxBank / minFireAP / maxSingleBurstAP / cooldown` | `20 AP / 3 AP / 14 AP / 900 ms` |
| Tiers | `Skirmish / Assault (+bonus) / Overdrive (+bonus)` | `1–5 (+0) / 6–10 (+2) / 11–14 (+3)` |
| Delay | `targetDelay / minDelay / maxDelay` | `2200 ms / 1700 ms / 3200 ms` |
| Cutoff | `songEndCutoffLeadMs / lastNoteMarginMs` | `7000 ms / 500 ms` |
| Generator | `minSameLaneGap / holdGuard / jackThresh / maxJacks` | `115 ms / 90 ms / 210 ms / 2` |
| Generator | `hardMaxMergedNPS / maxChordsPerSec / maxHand600ms` | `16.5 / 4 / 4` |
| Generator | `maxMergedDifficulty / junkNotesPerAP` | `20.0 / 1.05` |
| Accuracy Weights | `Pure Perfect / Perfect / Great / Good / Bad / Miss` | `1 / 1 / 2/3 / 1/3 / 1/6 / 0` (LN = 2 units: head + tail) |
| Scoring (C1) | `leakPenalty (Great / Good / Bad / Miss)` | `-0.02% / -0.08% / -0.14% / -0.25%` |

---

## 2. Measured Headless Simulation Results (`deno task sim`, `v0.1.6.1`)

Executed across all 3 base songs (`Neon Pulse`, `Cyber Overdrive`, `Clockwork Tempest`) under the dynamic osu!mania OD + `1.5×` LN tail judgement engine, totaling **216 simulated matches** (`0` chart audit violations):

| Scenario | N | P1 Win% | MatchScore (P1 vs P2) | AP/s | Cancel% | Junk/P | Clear% | Peak NPS | Rebound% | Overflow% | Viol |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Mirror Symmetry: Ace vs Ace | 24 | 37.5% | 98.40 vs 98.53 | 1.15 | 78.6% | 8.1 | 99.8% | 10.7 | 2.3% | 3.0% | 0 |
| Skill Gap: Master vs Ace | 18 | 100.0% | 99.92 vs 98.45 | 1.32 | 66.5% | 13.8 | 99.3% | 10.8 | 3.3% | 14.8% | 0 |
| Skill Gap: Ace vs Club | 18 | 100.0% | 98.48 vs 87.79 | 0.86 | 43.5% | 18.5 | 88.9% | 10.8 | 2.8% | 15.1% | 0 |
| Skill Gap: Club vs Novice | 18 | 100.0% | 90.25 vs 66.53 | 0.42 | 31.5% | 13.2 | 60.9% | 10.7 | 1.4% | 6.0% | 0 |
| Strategy: Burst (11+ AP) vs Dribble (3 AP) | 24 | 41.7% | 98.39 vs 98.53 | 1.14 | 91.6% | 2.7 | 99.3% | 10.3 | 0.9% | 0.8% | 0 |
| Strategy: Burst vs Defensive Counter | 24 | 50.0% | 98.49 vs 98.50 | 1.14 | 79.4% | 7.6 | 99.7% | 10.7 | 2.2% | 5.4% | 0 |
| Scoring (C1 leak_penalty): Normal vs Ignore-Junk | 18 | 50.0% | 91.11 vs 90.56 | 0.66 | 91.4% | 1.6 | 39.3% | 10.2 | 0.1% | 1.7% | 0 |
| Scoring (A pure_pressure): Normal vs Ignore-Junk | 18 | 44.4% | 91.12 vs 91.07 | 0.66 | 91.4% | 1.6 | 39.3% | 10.2 | 0.1% | 1.7% | 0 |
| Scoring (B junk_bonus): Master vs Ace (Feed Check) | 18 | 83.3% | 99.94 vs 99.59 | 1.32 | 66.5% | 13.8 | 99.3% | 10.8 | 3.3% | 14.8% | 0 |
| Fire Mode: auto_phrase (Ace vs Ace) | 18 | 50.0% | 98.48 vs 98.63 | 1.14 | 85.6% | 4.8 | 99.5% | 10.3 | 1.4% | 0.0% | 0 |
| Fire Mode: hybrid (Ace vs Ace) | 18 | 38.9% | 98.32 vs 98.56 | 1.14 | 78.2% | 8.3 | 99.7% | 10.7 | 2.3% | 3.3% | 0 |

### Key Takeaways
1. **Zero Physical Violations**: Across all 216 simulated matches under dynamic OD timing, merged-chart auditing records **0 violations** and peak NPS stays tightly capped (`10.2–10.8`).
2. **Clean Skill Separation**: Under tighter dynamic OD windows, the skill ladder (`Master > Ace > Club > Novice`) separates cleanly at **100.0%** win rates with clear score margins (`99.92 vs 98.45`, `98.48 vs 87.79`, `90.25 vs 66.53`).
3. **Scoring Model Validation**: Model C1 (`leak_penalty`) lowers Ignore-Junk average score by **`-0.55%`** (`91.11 vs 90.56`) compared to only **`-0.05%`** under Model A (`91.12 vs 91.07`), while avoiding Model B's score-feeding distortion (where Master vs Ace win rate drops from `100.0%` under C1 to `83.3%` under B as Ace farms `99.59%`).
4. **Loop Stability & Human Playtest Plan**: Rebound charge stays tightly bounded at **`0.1%–3.3%`** of total charge earned. Because Gaussian-error bots do not model human sight-read shock or `Space`-timing mind-games, Burst vs Dribble cadence and `leak_penalty` tuning will undergo dedicated real-player calibration during Closed Beta (Roadmap Stage 4).
