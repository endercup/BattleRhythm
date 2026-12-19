/**
 * Centralized Visual Design Tokens & Runtime Fine-Tuning Configuration.
 *
 * Mirrors DESIGN.md ("BattleRhythm Chrono-Prism Tactical UI") so future
 * tweaks to palette colors, chamfer bevels, blade skew angles, faction
 * gradient intensity, note skins, or V3 arena ratios happen in ONE place
 * and propagate to both Canvas 2D renderers and DOM CSS custom properties.
 */

export type PlayerSide = 'left' | 'right';
export type BattleLayoutId = 'v3_clash' | 'v0_classic';
export type NoteSkinId = 'n1_prism' | 'classic_bar';
export type ChamferPreset = 'standard' | 'soft' | 'sharp_rect';

export interface VisualTuningPrefs {
  /** Which side the local player occupies: 'left' = 1P Blue (default), 'right' = 2P Red. */
  playerSide: PlayerSide;
  /** Left-Blue / Right-Red background edge gradient strength in percent (0..150, default 100). */
  factionGradIntensity: number;
  /** Active battle HUD architecture: V3 Broadcast Clash Tower (default) or V0 Classic fallback. */
  battleLayout: BattleLayoutId;
  /** Active 4K note & receptor geometry: N1 Prism Crystal (default) or Classic Bar fallback. */
  noteSkin: NoteSkinId;
  /** F1 chamfer cut & L3 blade skew preset: standard (default), soft, or sharp_rect. */
  chamferPreset: ChamferPreset;
  /** 4K highway interior dark opacity (0.70..0.98, default 0.94) protecting note readability. */
  highwayDimAlpha: number;
  /** Attack collision board knockback & stage micro-shake intensity in percent (0..150, default 100). */
  screenShakeIntensity: number;
}

export interface ChamferMetrics {
  panelCutPx: number;
  btnCutPx: number;
  bladeSkewDeg: number;
  cutScale: number;
}

export const MASTER_THEME_TOKENS = {
  fontUi: '"Avenir Next", "SF Pro Display", "Segoe UI", system-ui, -apple-system, sans-serif',
  fontMono: '"JetBrains Mono", "SF Mono", "Cascadia Mono", ui-monospace, monospace',
  colors: {
    bg: '#080b0f',
    top: '#101620',
    panel: '#131a26',
    panelRgba: 'rgba(19, 26, 38, 0.94)',
    panelHi: '#1a2333',
    well: '#0b1018',
    laneBgHex: '#05070a',
    volt: '#d4ff33',
    voltInk: '#080b0f',
    voltBorder: 'rgba(212, 255, 51, 0.58)',
    voltSoft: 'rgba(212, 255, 51, 0.14)',
    border: 'rgba(148, 163, 184, 0.30)',
    text: '#f8fafc',
    muted: '#96a4b8',
    blue1P: '#38bdf8',
    blue1PDeep: '#0ea5e9',
    blue1PRgb: '14, 165, 233',
    blue1PLightRgb: '56, 189, 248',
    red2P: '#ff3355',
    red2PDeep: '#f43f5e',
    red2PRgb: '244, 63, 94',
    red2PLightRgb: '255, 51, 85',
    junk: '#ff7a1a',
    cutoff: '#fbbf24',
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
    rivalEdgeBaseAlpha: 0.155,
  },
} as const;

export const DEFAULT_VISUAL_TUNING: VisualTuningPrefs = {
  playerSide: 'left',
  factionGradIntensity: 100,
  battleLayout: 'v3_clash',
  noteSkin: 'n1_prism',
  chamferPreset: 'standard',
  highwayDimAlpha: 0.94,
  screenShakeIntensity: 100,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function sanitizeVisualTuning(
  raw: Partial<VisualTuningPrefs> | undefined | null,
): VisualTuningPrefs {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_VISUAL_TUNING };
  }
  const playerSide: PlayerSide = raw.playerSide === 'right' ? 'right' : 'left';
  const battleLayout: BattleLayoutId = raw.battleLayout === 'v0_classic' ? 'v0_classic' : 'v3_clash';
  const noteSkin: NoteSkinId = raw.noteSkin === 'classic_bar' ? 'classic_bar' : 'n1_prism';
  const chamferPreset: ChamferPreset =
    raw.chamferPreset === 'soft' || raw.chamferPreset === 'sharp_rect'
      ? raw.chamferPreset
      : 'standard';
  const gradRaw = typeof raw.factionGradIntensity === 'number' && Number.isFinite(raw.factionGradIntensity)
    ? raw.factionGradIntensity
    : DEFAULT_VISUAL_TUNING.factionGradIntensity;
  const dimRaw = typeof raw.highwayDimAlpha === 'number' && Number.isFinite(raw.highwayDimAlpha)
    ? raw.highwayDimAlpha
    : DEFAULT_VISUAL_TUNING.highwayDimAlpha;
  const shakeRaw = typeof raw.screenShakeIntensity === 'number' && Number.isFinite(raw.screenShakeIntensity)
    ? raw.screenShakeIntensity
    : DEFAULT_VISUAL_TUNING.screenShakeIntensity;

  return {
    playerSide,
    factionGradIntensity: Math.round(clamp(gradRaw, 0, 150)),
    battleLayout,
    noteSkin,
    chamferPreset,
    highwayDimAlpha: Math.round(clamp(dimRaw, 0.70, 0.98) * 100) / 100,
    screenShakeIntensity: Math.round(clamp(shakeRaw, 0, 150)),
  };
}

export function resolveChamferMetrics(preset: ChamferPreset): ChamferMetrics {
  switch (preset) {
    case 'soft':
      return { panelCutPx: 8, btnCutPx: 6, bladeSkewDeg: -3.5, cutScale: 0.62 };
    case 'sharp_rect':
      return { panelCutPx: 0, btnCutPx: 0, bladeSkewDeg: 0, cutScale: 0 };
    case 'standard':
    default:
      return { panelCutPx: 13, btnCutPx: 10, bladeSkewDeg: -6, cutScale: 1 };
  }
}

export function getPlayerIndexForSide(side: PlayerSide): 0 | 1 {
  return side === 'right' ? 1 : 0;
}

/**
 * Mirrors VisualTuningPrefs onto CSS custom properties and data attributes
 * so DOM menus, blades, panels, and Left-Blue / Right-Red washes update in 0ms.
 */
export function applyVisualThemeToDocument(
  tuning: VisualTuningPrefs,
  targetEl?: HTMLElement | null,
): void {
  const docEl = typeof document !== 'undefined' ? document.documentElement : null;
  if (!docEl) return;
  const chamfer = resolveChamferMetrics(tuning.chamferPreset);

  docEl.style.setProperty('--br-cut', `${chamfer.panelCutPx}px`);
  docEl.style.setProperty('--br-btn-cut', `${chamfer.btnCutPx}px`);
  docEl.style.setProperty('--br-blade-skew', `${chamfer.bladeSkewDeg}deg`);
  docEl.style.setProperty('--br-blade-unskew', `${-chamfer.bladeSkewDeg}deg`);
  docEl.style.setProperty('--br-grad-scale', (tuning.factionGradIntensity / 100).toFixed(2));
  docEl.style.setProperty('--br-lane-alpha', tuning.highwayDimAlpha.toFixed(2));

  const root = targetEl ?? document.getElementById('app') ?? docEl;
  root.setAttribute('data-player-side', tuning.playerSide);
  root.setAttribute('data-chamfer', tuning.chamferPreset);
}
