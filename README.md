# BattleRhythm — 4K Mania × Junk Battle (`v0.1.8.0`)

A competitive 1v1 4K Mania rhythm-battle game combining classic vertical-scroll rhythm performance with Tetris-inspired attack resource building, garbage queue cancellation, counter-charging, and musical Junk bursts.

> **Core Concept**: *You aren't just playing the music — you are weaponizing your rhythmic precision to reshape what your opponent has to play next.*

*(Internal builds use four-segment versioning `vA.B.C.D`; public major releases omit the second segment, e.g., internal `v1.0.0.0` → public `v1.0.0`. See [DEVLOG.md](DEVLOG.md) for details.)*

---

## Features Implemented (`v0.1.8.0`)

- **Master Volume Control & Fine-Grained Multi-Channel Volume Mixer Modal**:
  - Dedicated Web Audio multi-bus mixer (`src/web/audio_mixer.ts`, `src/web/volume_modal.ts`) routing **Music (BGM)**, **Hitsounds**, **Combat SFX**, and **Metronome (Calibration)** through independent gain buses into a **Master** bus with perceptual volume scaling (`p^1.5`) and click-free real-time transitions.
  - Direct Master Volume slider & quick-mute button right inside `Settings → Audio & Calibration`, plus a button (also accessible from the Simulated Battle Lobby and Match Pause menu) that opens a native top-layer `<dialog>` mixer with per-part sliders, individual mutes (synced with `Play Hitsounds` and Match Toolbar Music toggle), live per-channel **Test** preview buttons, 4 mix presets (`Balanced / Rhythm / Clash / Music`), Reset Defaults, and `localStorage` persistence.

- **Custom 4K & Attack Keybinds Modal with Per-Key Recording**:
  - Native top-layer `<dialog>` keybind configurator (`src/web/keybinds.ts`, `src/web/keybinds_modal.ts`) displaying all 4 lanes plus the Attack / Cancel Burst key directly beneath them, each with its own Record control, IME-safe `KeyboardEvent.code` capture, 5-way automatic conflict swapping, live idle key-test highlights, `DFJK / ASKL / ZX./` presets, `localStorage` persistence, and instant sync to receptors, HUD prompts, Scroll Speed preview, and Delay Calibration.

- **Chrono-Prism Master UI (`F1 × N1 × V3 × L3`), Red/Blue Faction Stage & Hybrid Page Transitions**:
  - Full 8-screen tree UI (`Title → Main Menu L3 Split-Blades → Multiplayer [Locked] / Single Player / 6-Category Settings → Simulated Battle Lobby → V3 Clash Arena → Dual-Faction Results`) documented in `DESIGN.md`, with live Left-1P-Blue / Right-2P-Red edge wash and tunable Visuals & FX sliders (`src/web/visual_theme.ts`, `src/web/atomic_painters.ts`).
  - Zero-flash two-phase hybrid transitions (`src/web/page_transitions.ts`): **`2.4×` `T1` Volt Blade Wipe** (`~840ms`) across all navigation screens, **`4.0×` `T4` Blue/Red Split Armor Shutter** (`~1610ms`, matchmaking-delay ready) exclusively on battle launch, plus smooth F1 modal entry/exit transitions.
- **Tetris-Style Kinetic Combat Feel & Randomized Upper/Lower Attack Arcs**:
  - 3-stage deterministic collision pipeline (`src/web/combat_impact.ts`, `src/web/audio_synth.ts`): launch recoil (`0ms`) → randomized upper/lower Bezier prism bolts (`210ms`) → synchronized stereo two-syllable `"KA-LA!"` impact SFX, directional board knockback, shrapnel burst, and tunable high-frequency stage micro-shake.

- **Playable 4K Mania Engine & Dynamic osu!mania OD Judgement**:
  - Sub-millisecond hardware-anchored audio clock (`AudioContext.currentTime` + `outputLatency` + `performance.now()` event timestamping) in `src/web/audio_clock.ts`.
  - 4-lane taps and long-note holds (`D / F / J / K`) with official **osu!mania dynamic Overall Difficulty (OD)** 6-tier timing windows (`Pure Perfect / Perfect / Great / Good / Bad / Miss`), dual head + `1.5×` tail LN scoring, early-release / overhold break detection, and missed-head cascade (`src/core/osu_judgement.ts`, `src/core/judgement_engine.ts`).
- **In-Page Calibration & Scroll Speed Modals**:
  - **Delay Calibration Modal** (`src/web/calibration_modal.ts`): Interactive 120 BPM single-lane tap practice track with live per-tap error readout, rolling average auto-apply, and symmetrical `±1ms / ±10ms` steppers for Input Delay (`-300..+300ms`) and Hitsound Delay (`0..+200ms`).
  - **Scroll Speed Modal** (`src/web/scroll_modal.ts`): Live interactive 4K preview highway (with chords, sustained holds, Junk notes, `120 / 150 / 180 BPM` toggle, and synced Upscroll), `±10ms / ±50ms` steppers (`250..1200ms`), presets, and equivalent osu!mania scroll speed readout.
- **osu! 4K Mania Difficulty System & Single-Card Song Select**:
  - Strain-based 4K Star Rating (`Easy / Normal / Hard / Insane / Expert / Expert+`), official osu!lazer Gamma-2.2 color spectrum, 1 card per song with colored difficulty selector dots, per-difficulty metadata readout, and difficulty-colored active card border (`src/core/osu_difficulty.ts`).
- **3 Original Synthesized Tracks (3 Difficulties Each = 9 Built-in Charts)**:
  - **Neon Pulse** (`128 BPM`, 3 diffs) — Synthwave Circuit
  - **Cyber Overdrive** (`152 BPM`, 3 diffs) — Hyper-Trance Protocol
  - **Clockwork Tempest** (`174 BPM`, 3 diffs) — Artcore DnB Finale
  - Deterministically synthesized into stereo PCM via Web Audio API (`src/web/audio_synth.ts`) for sample-accurate chart sync with zero external audio asset dependencies.
- **Musical Junk Battle System**:
  - **Beat-Point Combat Streak**: Simultaneous chords within `5ms` count as 1 Beat-Point; consecutive Perfect Beat-Points build a bounded streak multiplier (`1.00x`–`1.75x`) and fill continuous Attack Charge (`attackCharge` → integer `attackBank`).
  - **Attack Dispatch (`Space`)**: Cancels incoming queued attacks FIFO first, then sends residual AP as **Skirmish (`1–5`)**, **Assault (`6–10`, `+2` launch bonus)**, or **Overdrive (`11–14`, `+3` launch bonus)** bursts. Supports `manual`, `hybrid`, and `auto_phrase` fire modes.
  - **Musical Junk Generator + 10-Constraint Validator**: Generates playable staircases, alternating-hand streams, accent chords, mini-jacks, and holds aligned to the song's `MusicalGrid` with **0 physical constraint violations** verified across 216 simulated matches.
- **osu! 4K Mania `.osz` Direct Import**:
  - Drag-and-drop or browse `.osz` beatmap packs in the Lobby (`src/core/zip_reader.ts`, `src/core/osu_parser.ts`, `src/core/osz_importer.ts`). Automatically extracts bundled audio (MP3/OGG/WAV), background art, multi-BPM/meter `[TimingPoints]`, Kiai sections, `[Difficulty] OverallDifficulty`, and 4K Mania taps & holds (`Mode: 3`, `CircleSize: 4`), persisting packs locally via IndexedDB (`src/web/osz_store.ts`).
- **Localization, Reversible Hit FX & Hitsounds**:
  - Full `EN / 繁中 / 简中` switching (`src/web/i18n.ts`), modular `Enhanced` vs `Classic` hit effects (`src/web/hit_effects.ts`) with Early/Late timing meter, and toggleable tiered hitsounds (`src/web/audio_synth.ts`).
- **Debug Sandbox, Watch Mode (`F2`), Deterministic Replay & Headless Simulator**:
  - Inject Skirmish / Assault / Overdrive Junk bursts live, toggle Auto-Play AI, inspect local Original vs Merged NPS, record/replay matches bit-for-bit (`src/core/replay.ts`), and benchmark balance headlessly across 216 matches (`src/sim/run_sim.ts`).

---

## Requirements

- **Deno 2.x** (tested on Deno `2.9.7`)
- Zero external `npm` packages required at runtime.

## Quick Start

```bash
# 1. Start the local playable game server (http://localhost:8787)
deno task dev

# 2. Run TypeScript strict type-checking across client, server, sim, and tests
deno task check

# 3. Run unit & integration tests (40/40 passing)
deno task test

# 4. Run the 216-match headless balance simulator
deno task sim

# 5. Rebuild the browser bundle after editing src/web/* or src/core/*
deno task build
```

## Controls

| Key | Action |
|---|---|
| `D` / `F` / `J` / `K` *(customizable)* | 4K Lanes 1–4 (Tap & Hold) |
| `Space` *(customizable)* | Fire Attack / Cancel Incoming Queue |
| `Esc` | Pause / Resume Match |
| `F2` | Toggle Live Debug & Balance Sandbox |

---

## Launch Strategy & Documentation

BattleRhythm is a solo, non-commercial **Web-first** project heading toward a public Web `v1.0.0` release (followed by a Desktop client in `v1.1.0+`). Throughout development and closed testing, an abstracted `CatalogProvider` (`catalog.json`) simulates the official song pool using local/private `.osz` packs before swapping in 100% legally cleared tracks right before public launch.

- [ROADMAP.md](ROADMAP.md) — Full milestone-based launch roadmap (`v0.1.8.0` → Web `v1.0.0` → Desktop `v1.1.0+`)
- [DESIGN.md](DESIGN.md) — Finalized Chrono-Prism Tactical UI design system (`F1` / `N1` / `V3` / `L3` / Red-Blue factions & fine-tuning tokens)
- [UI_ARCHITECTURE.md](UI_ARCHITECTURE.md) — Tree-based UI page architecture, locked Coming Soon rules & phased unlock plan
- [DEVLOG.md](DEVLOG.md) — Versioned changelog (`v0.0.0.0` → `v0.1.8.0`)
- [GAME_DESIGN.md](GAME_DESIGN.md) — Gameplay loop, dynamic OD judgement, combat economy & scoring rules
- [ARCHITECTURE.md](ARCHITECTURE.md) — Headless core / browser separation, timing pipeline & multiplayer architecture
- [BALANCE.md](BALANCE.md) — Mathematical formulas, constants & latest 216-match simulation report
- [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md) — Key engineering, gameplay, and launch decisions
- [docs/CONVERSATION_ARCHIVE.md](docs/CONVERSATION_ARCHIVE.md) — Chronological design & development archive

---

## Project Structure

```text
BattleRhythm/
├── .gitignore                   # Excludes OS metadata, .zip backups, dev .osz packs & local DBs
├── deno.json                    # Deno tasks (check, build, test, sim, dev)
├── README.md                    # Project overview & quick start
├── DESIGN.md                    # Chrono-Prism Tactical UI design system & token specification
├── ROADMAP.md                   # Web v1.0.0 & Desktop v1.1.0+ launch roadmap
├── UI_ARCHITECTURE.md           # Tree-based UI page architecture & phased unlock plan
├── DEVLOG.md                    # Versioned changelog (v0.0.0.0 -> v0.1.8.0)
├── GAME_DESIGN.md               # Core mechanics, dynamic OD timing & scoring specification
├── ARCHITECTURE.md              # Technical architecture & module map
├── BALANCE.md                   # Balance constants, math proofs & 216-match simulation report
├── DESIGN_DECISIONS.md          # Resolved design contradictions & architecture choices
├── docs/
│   └── CONVERSATION_ARCHIVE.md  # Chronological development & decision archive
├── public/                      # Static web client (index.html, style.css, bundled app.js)
├── src/
│   ├── config/balance.ts        # Centralized tunable balance config & bot profiles
│   ├── core/                    # Headless deterministic game, combat, osu/OD/osz & replay engines
│   ├── songs/                   # 3 original multi-diff tracks + dynamic .osz SongGroup registry
│   ├── sim/                     # Headless 216-match balance simulation harness
│   ├── server/dev_server.ts     # Zero-dependency Deno HTTP server (basis for future WS server)
│   └── web/                     # Canvas 2D renderer, Web Audio clock/synth, calibration/scroll modals, i18n, FX & debug UI
└── tests/                       # Unit & full-match integration tests (40 tests across 12 files)
```
