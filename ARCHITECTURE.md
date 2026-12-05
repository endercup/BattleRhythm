# Technical Architecture (`BattleRhythm`)

## 1. Architectural Principles

1. **Strict Headless Core / Browser Separation**: All rhythm judgement, dynamic OD timing, combat state, Junk generation, difficulty evaluation, bot AI, and replay logic live in `src/core/` with zero DOM or Web Audio dependencies. The exact same `MatchEngine` powers unit tests, the 216-match headless simulator, deterministic replays, future server-side anti-cheat verification, and the 60fps+ Canvas browser client.
2. **Note-ID Indexing**: Because Junk packets dynamically inject notes into the timeline mid-song, `JudgementEngine` indexes every note in a `Map<string, NoteRuntimeState>` and re-sorts per-lane queues on insertion rather than relying on fragile array indices.
3. **Zero External Dependencies**: Built purely with Deno 2.x standard tooling (`deno check`, `deno test`, `deno bundle`, `Deno.serve`), HTML5 Canvas 2D, and procedural Web Audio synthesis.

---

## 2. Module Map

```text
src/
├── config/
│   └── balance.ts              # DEFAULT_BALANCE_CONFIG, cloneBalanceConfig, BOT_PROFILES
├── core/
│   ├── types.ts                # Shared domain types & configuration interfaces
│   ├── prng.ts                 # Deterministic Mulberry32 PRNG & FNV-1a hashSeed
│   ├── chart_analyzer.ts       # Pre-song MusicalGrid (fixed & multi-BPM), slot weights, chartBPS
│   ├── difficulty_analyzer.ts  # Binary-searched sliding-window merged NPS, chords, jacks, hand load
│   ├── osu_difficulty.ts       # Strain-based 4K Star Rating, 6 official tiers & Gamma-2.2 spectrum
│   ├── osu_judgement.ts        # Dynamic osu!mania OD 6-tier tap windows & 1.5x LN tail windows
│   ├── generator_validator.ts  # Live 10-constraint validator & post-match auditMergedChart
│   ├── junk_generator.ts       # Pattern-based burst Junk generator + overflow window extension
│   ├── judgement_engine.ts     # Dynamic OD tap/hold timing, 1.5x LN tail, auto-miss, 5ms Beat-Point grouping
│   ├── score_engine.ts         # Chart score (osu!mania weights), EX precision, leak_penalty/A/B modes, tiebreakers
│   ├── combat_engine.ts        # Streak, continuous AP bank, FIFO cancel, beat-quantized delay
│   ├── bot_player.ts           # Seeded Gaussian-error AI + burst/dribble/defensive/adaptive AI
│   ├── match_engine.ts         # Deterministic 1v1 match loop, telemetry & replay recorder
│   ├── zip_reader.ts           # Zero-dep ZIP (.osz) Central Directory + deflate-raw reader/writer
│   ├── osu_parser.ts           # osu! v14 4K Mania parser (taps, holds, OD, multi-BPM, Kiai, BG)
│   ├── osz_importer.ts         # .osz pack extractor & audio/background deduplicator
│   └── replay.ts               # runReplay() deterministic input re-simulation
├── songs/
│   ├── song_builder.ts         # Musical DSL aligning 4K notes with pads/bass/lead/drums
│   ├── neon_pulse.ts           # 128 BPM base track (expanded to 3 difficulties in songs/index.ts)
│   ├── cyber_overdrive.ts      # 152 BPM base track (expanded to 3 difficulties in songs/index.ts)
│   ├── clockwork_tempest.ts    # 174 BPM base track (expanded to 3 difficulties in songs/index.ts)
│   └── index.ts                # Dynamic SongGroup registry (3 built-in x 3 diffs + imported .osz) & roulette
├── sim/
│   ├── simulator.ts            # Multi-seed scenario runner & telemetry aggregator
│   └── run_sim.ts              # CLI 216-match benchmark suite
├── server/
│   └── dev_server.ts           # Deno.serve static file server for public/ (foundation for future WS server)
└── web/
    ├── audio_synth.ts          # Offline stereo PCM synthesizer for songs, hitsounds & combat SFX
    ├── audio_clock.ts          # AudioContext.currentTime clock + latency/offset + pause
    ├── calibration_modal.ts    # In-page 120 BPM tap-test delay calibration modal (Input & Hitsound offset)
    ├── scroll_modal.ts         # In-page live 4K preview scroll speed modal (250..1200ms, BPM & upscroll)
    ├── hit_effects.ts          # Modular Enhanced vs Classic receptor bursts, sparks & tiered error bar
    ├── i18n.ts                 # EN / 繁中 / 简中 localization dictionary & DOM binding
    ├── osz_store.ts            # IndexedDB persistence for imported .osz packages
    ├── input_manager.ts        # Keydown/up (D/F/J/K/Space/Esc/F2) with event.timeStamp
    ├── renderer.ts             # HiDPI Canvas 2D highway, multi-BPM grid, BG scrim & Mini-Board
    ├── debug_panel.ts          # F2 live telemetry, OD windows, FX/hitsound & burst injection sandbox
    └── main.ts                 # Lobby, .osz dropzone, AudioBuffer decode, modals, Match & Replay UI
```

---

## 3. Timing & Audio Synchronization Pipeline

Never relies on `requestAnimationFrame` delta time or wall-clock `Date.now()` for note judgement:

1. `ProceduralAudioSynth.synthesizeSong(song)` pre-renders the entire multi-track stereo `AudioBuffer` for built-in songs (or `AudioContext.decodeAudioData()` decodes imported `.osz` audio) before countdown starts.
2. `AudioClock.start(buffer, 2200)` schedules `AudioBufferSourceNode.start(ctx.currentTime + 2.2)` and locks `anchorCtxTime`.
3. Every frame computes `songTimeMs = (ctx.currentTime - anchorCtxTime) * 1000 - outputLatencyMs - userOffsetMs`.
4. Every `KeyboardEvent` computes `eventTimeStamp` age (`clamp(performance.now() - e.timeStamp, 0, 40)`) subtracted from `getSongTimeMs()` to recover sub-frame hit timing.

---

## 4. Determinism, Multiplayer Readiness & Song Catalog Abstraction

- **Reproducible Randomness**: Every `AttackPacket` carries a deterministic `seed = hashSeed(matchSeed, playerIndex, seq, round(timeMs))`. Both clients (or replay) generate identical Junk notes from the same packet without transmitting full note arrays over the wire.
- **Compact Network Footprint**: The planned Deno WebSocket 1v1 protocol only needs to exchange `{ matchSeed, songId, chartHash }`, timestamped `{ lane_down, lane_up, fire }` inputs, authoritative `AttackPacket` headers (`createdAtMs`, `settleAtMs`, `remainingAmount`, `seed`), and throttled `10–15 Hz` opponent mini-board snapshots.
- **Beat-Quantized Buffer**: The `1700–3200 ms` queue settlement delay naturally absorbs network RTT jitter before `JunkGenerator` runs.
- **Server-Side Replay Anti-Cheat**: Because `MatchEngine` and `runReplay()` (`src/core/replay.ts`) are headless and deterministic, the Ranked server can re-simulate submitted `ReplayData` in tens of milliseconds to verify final scores, AP economy, and human timing variance without adding client input latency.
- **Planned `CatalogProvider` (`catalog.json` + `.osz` Pipeline)**: Official song pools will load through an abstracted `catalog.json` manifest backed by the existing `.osz` parser and IndexedDB cache (`osz_store.ts`). During development and private closed testing, local/private `.osz` packs simulate the official catalog; before public `v1.0.0` launch, those packs are swapped out for 100% legally cleared tracks with zero engine changes. User-imported `.osz` packs stay strictly client-side (private rooms match by chart `SHA-256` hash without server-side file hosting).
