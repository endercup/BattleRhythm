# Design Decisions & Findings (`BattleRhythm`)

This document records the concrete gameplay contradictions, mathematical invariants, engineering fixes, and product architecture decisions made throughout development.

*(Note: Simulation figures cited in Sections 1 and 2 reflect the original `v0.1.0.0` tuning baseline; current simulation numbers under dynamic osu!mania OD timing are tracked in [BALANCE.md](BALANCE.md).)*

---

## 1. Scoring Paradox: Why Model C1 (`leak_penalty`) Replaced Models A and B

- **Problem**:
  - Under **Model A (`pure_pressure`)**, Junk does not affect final score directly. In our initial 18-match `Normal vs Ignore-Junk` simulation, ignoring Junk entirely yielded **94.56% vs 94.57%** (`55.6%` win rate) when Junk volume was low — players aren't cleanly punished for letting garbage slide.
  - Under **Model B (`junk_bonus`)**, clearing Junk grants `+0.04%` bonus points. In our initial 18-match `Master vs Ace` benchmark, Master's win rate dropped from **94.4% (C1) to 72.2% (B)**, and Ace's average match score inflated to **99.73%** (and exceeded `100.00%` on individual runs) by farming the Master player's Junk! Attacking actively *helped* a strong defender break the 100% ceiling.
- **Decision**: Default to **Model C1 (`leak_penalty`)** (`src/core/score_engine.ts`).
  - Original Chart Accuracy stays 100% pure (`0–100%`).
  - Handling Junk cleanly (`Pure Perfect` / `Perfect`) incurs **0.00% penalty** and feeds counter-charge (`0.72x`).
  - Letting Junk leak (`Great -0.02%`, `Good -0.08%`, `Bad -0.14%`, `Miss -0.25%`) directly deducts `junkLeakagePct` from `matchScore`.
  - Attacker can never raise the defender's score ceiling, yet ignoring Junk is strictly losing EV.

---

## 2. Second-Mover Stalemate in 1:1 Queue Cancellation

- **Problem discovered in initial 216-match simulation**: With pure 1:1 cancellation and `baseAPPerBeat = 0.25`, `Ace vs Ace` had a **92.7% cancel rate** and only **3.2 Junk notes/player** across an entire 65s song. Game-theoretically, holding AP was strictly dominant over initiating first, because an initiator spending `10 AP` allowed the defender to wait, cancel `10 AP`, and counter-send leftover AP.
- **Decision**: Added **Tier Initiative Launch Bonuses** (`assaultLaunchBonusAP = +2`, `overdriveLaunchBonusAP = +3`) and tuned `baseAPPerBeat = 0.19`, `junkNotesPerAP = 1.05`.
  - Initiating an Assault (`6–10 AP`) or Overdrive (`11–14 AP`) creates immediate positive tempo advantage (`11 AP` launches as `14 AP`).
  - In the `v0.1.0.0` baseline, `Ace vs Ace` Junk landing rose to **8.4 notes/player** with **79.7% cancel rate** and **50.0% win symmetry**, while `Burst` gained a slight tactical edge over `Dribble` (`54.2%`) and `Defensive Counter` (`58.3%`).

---

## 3. Preventing Infinite Junk Rebound Loops

- **Problem**: Since playing Junk generates Attack Charge, strong players trading Junk could trigger exponential AP inflation.
- **Mathematical Proof of Damping**:
  - Worst-case rebound per AP = `0.85 (avg unique junk beat-points/AP) × 1.05 (notes/AP) × 0.19 (baseAP) × 1.65 (max densityNorm) × 1.75 (max streak 45+) × 0.72 (junkChargeFactor) = 0.352 < 1.0`.
  - At standard density (`densityNorm = 1.0`), max rebound is **0.213 < 1.0**.
  - Observed across 216 simulated matches: Junk + Merged charge stays bounded at **0.1%–3.7%** of total charge earned.

---

## 4. Eliminating the "Drop Streak to Cash Out" Anti-Pattern

- **Decision**: Decoupled `combatStreak` from `attackBank` via **continuous auto-banking** (`attackCharge >= 1.0 → +1 attackBank`). Banked AP is **never** lost on Great, Good, Bad, or Miss, and fractional `attackCharge` is preserved on Great/Good/Bad (reset only on Miss). There is zero mechanical reason to ever intentionally miss or hit off-timing.

---

## 5. Validator vs. Post-Match Audit Window Alignment Bug

- **Problem caught by simulator**: The initial 216-match run uncovered `2` audit violations (`Merged difficulty 18.8 > 18.5 at 63276ms` on `clockwork_tempest`). Root cause: `GeneratorValidator.validateCandidates` evaluated difficulty centered at `cand.timeMs`, while `auditMergedChart` evaluated sliding windows centered at `sorted[i].timeMs + 250 ms`.
- **Fix**: Aligned `validateCandidates` to evaluate `affected[i].timeMs + 250` identically to `auditMergedChart` (and raised `maxMergedDifficulty` to `20.0` for Expert headroom while preserving `hardMaxMergedNPS = 16.5`). Result: **0 audit violations across all 216 simulated matches**.

---

## 6. Tech Stack Choice: Zero-Dependency Deno + Canvas 2D + Procedural Web Audio

- **Why**: The environment runs Deno 2.x (with native TypeScript checking, testing, bundling, and HTTP/WebSocket serving) with zero external npm dependencies. Procedural stereo PCM synthesis guarantees sample-accurate chart alignment and zero audio licensing issues for built-in prototypes, while the same Deno codebase scales cleanly into a single-language WebSocket server and headless replay verifier.

---

## 7. Dynamic osu!mania OD Judgement & `1.5×` LN Tail with Text Tier Labels (`v0.1.5.0`–`v0.1.5.1`)

- **Problem**: Fixed timing windows (`±22 / 48 / 88 / 128 ms`) diverged from imported `.osu` beatmaps' intended `OverallDifficulty` and did not reflect standard osu!mania LN tail release grading. Conversely, switching HUD labels to numeric `MAX / 300 / 200 / 100 / 50` hurt immediate readability for players who preferred BattleRhythm's descriptive judgement words.
- **Decision**: Adopt the full official osu!mania dynamic OD formula (`src/core/osu_judgement.ts`), `1.5×` LN tail release windows, overhold break detection, `Bad`-preserves-combo rule, and official accuracy weights (`1 / 1 / 2/3 / 1/3 / 1/6 / 0`), while preserving BattleRhythm's clear text labels (`Pure Perfect / Perfect / Great / Good / Bad / Miss`) across all UI views.

---

## 8. Launch Distribution & Deferred Official Song Library Strategy (`v0.1.6.1+`)

- **Context**: BattleRhythm is developed by a solo developer with no fixed deadline and no current monetization plan. Sourcing and hand-charting a legally cleared official song library is high-effort and best done once gameplay, star-rating brackets, and online matchmaking are finalized.
- **Decision**:
  1. **Web-First Release (`v1.0.0`), Desktop Post-Launch (`v1.1.0+`)**: Ship the zero-install Web client first on a low-maintenance Deno + static CDN stack; add an Electron (or Tauri) desktop wrapper after Web `v1.0.0` stabilizes (with Electron favored if consistent Chromium Web Audio / OGG decoding proves decisive).
  2. **`.osz`-Simulated Official Pool via `CatalogProvider`**: Throughout Stages 1–4, simulate the official song catalog using local/private `.osz` packs referenced by a `catalog.json` manifest (gitignored, never publicly hosted). Right before public launch (Stage 5), swap those files for 12–20+ 100% legally cleared tracks (CC-BY / CC-BY-NC / indie & BMS non-commercial permissions / upgraded originals in universal MP3/AAC format) with zero engine or networking changes.
  3. **Strict Copyright Boundary**: Never store or redistribute unlicensed third-party `.osz` files on public servers; user-imported `.osz` packs stay local to the client, and private rooms verify chart compatibility via `SHA-256` hash matching only.
