---
version: alpha
name: BattleRhythm Chrono-Prism Tactical UI
description: >-
  Master design system for BattleRhythm (4K Mania x Junk Battle): F1 Aegis Prism
  45-degree chamfered armor, N1 Prism Crystal 4K notes and receptors, V3 Broadcast
  Central Clash Tower with Left-Blue (1P) and Right-Red (2P) asymmetric faction
  edge gradients, L3 Kinetic Split-Blade tree navigation, and centralized runtime
  fine-tuning tokens.
---

# BattleRhythm Design System (`DESIGN.md`)

## Overview

BattleRhythm's finalized visual identity is **Chrono-Prism Tactical UI** — a high-contrast, modern sci-fi esports interface engineered for millisecond-precision 4K rhythm readability and unmistakable 1v1 spatial ownership.

The master direction combines five locked pillars:

1. **Frames & Buttons (`F1` Aegis Prism)**: 45° chamfered armor polygons, external corner L-reticle brackets, mechanical highway side clamps, slanted parallelogram AP/Garbage gauge cells, and uniform grayscale dashed locked states for upcoming features.
2. **4K Notes, Holds, Junk & Receptors (`N1` Prism Crystal)**: Multi-faceted crystal ingots (Silver-White outer `D/K` lanes, Sky-Blue inner `F/J` lanes), dual-rail laser chevron Long Notes with diamond tail caps, hex-cut hazard-orange Junk cores with dual caution slits, and recessed chamfered `[ ━ ]` receptors.
3. **Battle Arena Layout (`V3` Broadcast Central Clash Tower)**: Symmetric dual-arena split — Left **1P Tactical Blue** highway vs **Central Clash Tower** (score delta, Blue/Red tug-of-war bar, dual incoming `IN` threats, dual 20-cell slanted AP gauges, `[SPACE]` tactical prompt) vs Right **2P Crimson Red** highway.
4. **Left-Blue (`1P`) & Right-Red (`2P`) Faction Edge Gradients**: The left screen edge always carries a Tactical Blue gradient (`1P`) and the right screen edge always carries a Crimson Red gradient (`2P`), while the central 4K lane interiors remain deep obsidian (`#05070A`) to protect note contrast. Whichever side the local player occupies (`1P Left` or `2P Right`) receives boosted edge luminance, a glowing `4.5px` screen-edge beacon rail, primary highway width, and a Volt `YOU` badge.
5. **Tree Navigation (`L3` Kinetic Split-Blade)**: Full-height angled `-6deg` hover-expanding blades for the strict Tree UI (`Title -> Main Menu -> Multiplayer / Single Player / Settings -> Simulated Battle -> Match -> Results`), paired with `F1` chamfered sub-consoles and modals.

### Parameterized Fine-Tuning Architecture (Future Flexibility)

All visual tokens, geometry constants, and layout/skin choices are centralized in `src/web/visual_theme.ts` and mirrored live onto CSS `:root` custom properties (`--br-cut`, `--br-btn-cut`, `--br-blade-skew`, `--br-grad-scale`, `--br-lane-alpha`) and `data-player-side="left|right"`. Players and designers can fine-tune gradient intensity (`0%–150%`), player side (`1P Left` / `2P Right`), battle layout (`v3_clash` default / `v0_classic` fallback), note skin (`n1_prism` default / `classic_bar` fallback), and chamfer preset (`standard` / `soft` / `sharp_rect`) live in **Settings -> Visuals & FX** without touching core gameplay logic.

## Colors

The palette anchors neutral surfaces in deep obsidian (`#080B0F` to `#1A2333`), reserves high-voltage lime **Volt (`#D4FF33`)** strictly for system primary actions and active `YOU` highlights, and assigns **Tactical Blue (`#38BDF8` / `#0EA5E9`)** to Left 1P and **Crimson Red (`#FF3355` / `#BE123C`)** to Right 2P.

- **Primary (`#D4FF33`) / On-Primary (`#080B0F`)**: Chrono-Prism Volt — primary buttons, active `YOU` badges, song progress, cancel bursts.
- **Secondary (`#38BDF8`) / On-Secondary (`#04131F`)**: 1P Tactical Blue — Left arena backdrop gradient, 1P highway frame, 1P AP column, inner `F/J` crystal notes.
- **Tertiary (`#BE123C`) / On-Tertiary (`#FFF5F7`)**: 2P Crimson Red — Right arena backdrop gradient, 2P highway frame, 2P AP column, Overdrive tier peak (`#FF3355` luminous edge accent).
- **Hazard Junk (`#FF7A1A`)**: Unmistakable high-saturation orange reserved exclusively for Junk notes and incoming garbage threats.
- **Obsidian Surfaces (`#080B0F`, `#101620`, `#131A26`, `#1A2333`, `#05070A`)**: Deep low-glare backdrop and 4K lane interior keeping text contrast above WCAG AAA (`15.6:1`–`19:1`).

```yaml
colors:
  primary: "#D4FF33"
  on-primary: "#080B0F"
  secondary: "#38BDF8"
  on-secondary: "#04131F"
  tertiary: "#BE123C"
  on-tertiary: "#FFF5F7"
  surface: "#080B0F"
  on-surface: "#F8FAFC"
  surface-top: "#101620"
  surface-panel: "#131A26"
  surface-elevated: "#1A2333"
  surface-lane: "#05070A"
  on-surface-muted: "#96A4B8"
  faction-blue-edge: "#0EA5E9"
  faction-red-accent: "#FF3355"
  hazard-junk: "#FF7A1A"
  cutoff-amber: "#FBBF24"
  judgement-great: "#4ADE80"
```

## Typography

Two crisp, zero-CDN system-native font stacks separate display/UI copy from millisecond telemetry:

- **Display & UI (`Avenir Next`, `SF Pro Display`, `Segoe UI`, `system-ui`)**: Clean geometric neo-grotesque for titles, blades, headings, and instructions with clear `>= 1.25x` size steps between body, section headings, and page titles.
- **Telemetry & Numeric (`JetBrains Mono`, `SF Mono`, `ui-monospace`)**: Tabular numerals (`font-variant-numeric: tabular-nums`) for scores, star ratings, BPM, ms offsets, combo counters, and AP readouts so rapidly updating numbers never jitter horizontally.

```yaml
typography:
  display-hero:
    fontFamily: "Avenir Next, SF Pro Display, Segoe UI, system-ui, sans-serif"
    fontSize: 52px
    fontWeight: 900
    lineHeight: 1.08
    letterSpacing: -0.03em
  headline-lg:
    fontFamily: "Avenir Next, SF Pro Display, Segoe UI, system-ui, sans-serif"
    fontSize: 28px
    fontWeight: 800
    lineHeight: 1.22
    letterSpacing: -0.015em
  headline-md:
    fontFamily: "Avenir Next, SF Pro Display, Segoe UI, system-ui, sans-serif"
    fontSize: 20px
    fontWeight: 800
    lineHeight: 1.28
  title-sm:
    fontFamily: "Avenir Next, SF Pro Display, Segoe UI, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 1.35
  body-md:
    fontFamily: "Avenir Next, SF Pro Display, Segoe UI, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.55
  label-mono:
    fontFamily: "JetBrains Mono, SF Mono, ui-monospace, monospace"
    fontSize: 11px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.08em
  stat-numeric:
    fontFamily: "JetBrains Mono, SF Mono, ui-monospace, monospace"
    fontSize: 28px
    fontWeight: 900
    lineHeight: 1.1
```

## Layout

BattleRhythm uses a strict Tree UI state machine (`#/title` -> `#/menu` -> `#/multiplayer` | `#/singleplayer` -> `#/singleplayer/sim` | `#/settings` -> `#/match` -> `#/results`) bounded by a fluid `1380px` desktop container for menus and a full-viewport HiDPI Canvas 2D stage for matches.

- **L3 Split-Blade Galleries**: Full-height angled `-6deg` panels on Main Menu and Single Player collapse gracefully to vertical stacked chamfered cards below `820px`.
- **V3 Dual-Arena Proportions**: Central Clash Tower occupies `19%` viewport width (`136px`–`204px`), flanked by the primary `YOU` 4K highway (`<= 324px`) and secondary `RIVAL` 4K highway (`<= 248px`).
- **Spacing Rhythm**: 4px base micro-step and generous `20px` internal panel padding ensure text never crowds chamfered boundaries.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  panel-pad: 20px
  lg: 24px
  xl: 36px
  topbar-height: 56px
  arena-gap: 16px
```

## Elevation & Depth

Depth is established through **tonal obsidian layering** and **directional faction light**, never heavy drop shadows or nested double borders:

1. **Stage Backdrop (`#080B0F`)**: Deep base illuminated asymmetrically from the outer screen edges — Left 1P Blue (`35%` base alpha when `YOU`, `15.5%` when `RIVAL`) and Right 2P Red (`35%` base alpha when `YOU`, `15.5%` when `RIVAL`), scaled cleanly by `factionGradIntensity`.
2. **Outer Beacon Rail**: Active `YOU` side displays a `4.5px` glowing vertical rail and chamfered corner L-brackets; the opposite side displays a `1.5px` muted hairline.
3. **Highway Contrast Shield (`#05070A` at `94%` alpha)**: Insulates the 4K playfield from peripheral red/blue washes and `.osz` background images so falling White, Sky-Blue, and Hazard-Orange notes remain crystal clear at 60–240Hz.
4. **Chamfered Surface Panels (`#131A26` -> `#1A2333`)**: Single `1.5px` inset bevel frame with top-left accent bar; inner rows use borderless surface fills (`#0B1018`) or single-edge hairlines rather than nested bordered cards.

## Shapes

The signature silhouette is **`F1` Aegis Prism 45° Chamfered Armor** — sharp top-right and bottom-left diagonal cuts (`13px` on panels, `10px` on buttons) implemented via CSS `clip-path: polygon(...)` driven by `--br-cut` and `--br-btn-cut`.

- Setting `chamferPreset` to `soft` scales cuts to `8px / 6px` (`-3.5deg` blade skew); setting `sharp_rect` zeroes cuts to `0px` (`0deg` skew) for instant visual flexibility.
- `N1` Prism Crystal notes use beveled hexagonal ingots; Hold tails terminate in diamond markers; AP gauges use slanted parallelogram blade cells.
- Only osu!-colored difficulty selector dots (`18px`) remain circular to preserve instant community recognition.

```yaml
rounded:
  none: 0px
  chamfer-btn: 10px
  chamfer-panel: 13px
  pill-dot: 9999px
```

## Motion & Micro-interaction

Transitions are taut, mechanical, and responsive (`140ms`–`240ms`, ease-out deceleration `cubic-bezier(0.22, 1, 0.36, 1)`). All DOM transitions honor `@media (prefers-reduced-motion: reduce)`.

- **L3 Blade Expansion**: Hovering or focusing an active Main Menu or Single Player blade smoothly expands `flex-grow` from `1` to `1.68` and shifts its perimeter frame to Volt `#D4FF33`.
- **Tactical Button Lift**: Active `F1` buttons translate `-1.5px` on hover and depress `+0.5px` on active click.
- **Battle Canvas Feedback**: Hit bursts emit expanding diamond shockwaves and prism micro-sparks; attacks launch with attacker recoil and staggered arcing prism bolts (`210ms` flight) that slam into the target highway wall with directional knockback, shrapnel shards, synchronized stereo `"KA-LA!"` impact audio, and a tunable high-frequency stage micro-shake (`screenShakeIntensity`: `0%–150%`); canceling incoming garbage flashes a central Volt diamond parry.

```yaml
motion:
  fast:
    duration: 140ms
    delay: 0ms
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
  blade-expand:
    duration: 240ms
    delay: 0ms
    timingFunction: "cubic-bezier(0.22, 1, 0.36, 1)"
  faction-wash:
    duration: 220ms
    delay: 0ms
    timingFunction: "ease-out"
```

## Voice & Content Strategy

- **Tri-Lingual Parity**: Every DOM and Canvas string ships simultaneously in `en`, `zh-TW`, and `zh-CN` (`src/web/i18n.ts`), enforced by automated key-parity tests (`tests/i18n_test.ts`).
- **Tactical Brevity**: Use concise uppercase mono tags (`1P · BLUE SECTOR`, `2P · RED SECTOR`, `SCORE DELTA`, `IN`, `YOU`, `RIVAL`) paired with clear localized labels.
- **Uniform Locked States**: Every unimplemented roadmap node uses the exact same disabled style (`.is-locked`, `disabled`, `aria-disabled="true"`, `tabindex="-1"`, lock SVG icon, and localized `Coming Soon / 即將推出 / 即将推出` badge).

## Components

```yaml
components:
  f1-button-primary:
    background: "{colors.primary}"
    color: "{colors.on-primary}"
    padding: "10px 20px"
    typography: "{typography.body-md}"
  f1-button-ghost:
    background: "{colors.surface-panel}"
    color: "{colors.on-surface}"
    padding: "10px 18px"
    typography: "{typography.body-md}"
  f1-panel:
    background: "{colors.surface-panel}"
    color: "{colors.on-surface}"
    padding: "{spacing.panel-pad}"
  faction-badge-blue:
    background: "{colors.secondary}"
    color: "{colors.on-secondary}"
    typography: "{typography.label-mono}"
  faction-badge-red:
    background: "{colors.tertiary}"
    color: "{colors.on-tertiary}"
    typography: "{typography.label-mono}"
```

- **`F1` Chamfered Panel (`.f1-panel`)**: Dark obsidian panel (`#131A26`) with `1.5px` inset bevel frame, top-left accent reticle bar, and `clip-path` diagonal corner cuts. Supports `.f1-volt`, `.f1-blue`, and `.f1-red` semantic edge modifiers.
- **`L3` Kinetic Blade (`.l3-blade`)**: Skewed full-height menu trigger (`transform: skewX(var(--br-blade-skew))`) with counter-skewed inner content so text stays upright.
- **Song Card (`.song-card`)**: Grouped 1-card-per-song `F1` panel whose border color dynamically reflects the selected osu! Star Rating difficulty dot.
- **V3 Central Clash Tower**: Houses `YOU`-relative score delta, horizontal Blue-vs-Red tug-of-war bar, explicit 1P and 2P `IN` incoming garbage counters, dual 20-cell slanted AP gauges, and `[SPACE]` action prompt.
- **In-App `F1` Modals**: Pause Menu (`Esc`), 4K Scroll Speed Preview (`src/web/scroll_modal.ts`), and 120 BPM Delay Calibration (`src/web/calibration_modal.ts`) share identical `F1` framing and `N1` preview note painters (`src/web/atomic_painters.ts`).

## Do's and Don'ts

- **Do** make future color, bevel, skew, gradient-intensity, or V3 layout proportion adjustments in `src/web/visual_theme.ts` and CSS `:root` tokens first so both DOM and Canvas stay in sync.
- **Do** keep the 4K highway lane background dark (`#05070A` at `>= 0.85` opacity) so Left-Blue and Right-Red stage washes never reduce note legibility.
- **Do** route keyboard controls (`D/F/J/K`, `Space`), hitsounds, `YOU` badges, and intensified edge glow dynamically to `playerSide` (`'left'` = index `0`, `'right'` = index `1`).
- **Don't** nest CSS `border` cards inside bordered cards — use borderless tonal wells (`#0B1018`) or single-edge hairlines inside `.f1-panel`.
- **Don't** allow locked `.is-locked` Coming Soon buttons to trigger hover motion, focus outlines, or click/keyboard navigation.
- **Don't** replace Canvas 4K artwork with heavy DOM elements or break deterministic `MatchEngine` replay indexing when adding visual effects.
