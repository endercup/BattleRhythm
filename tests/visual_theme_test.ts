import assert from 'node:assert/strict';
import {
  DEFAULT_VISUAL_TUNING,
  MASTER_THEME_TOKENS,
  getPlayerIndexForSide,
  resolveChamferMetrics,
  sanitizeVisualTuning,
} from '../src/web/visual_theme.ts';

Deno.test('visual_theme: defaults lock in finalized Chrono-Prism F1/N1/V3/Left-Blue direction', () => {
  assert.equal(DEFAULT_VISUAL_TUNING.playerSide, 'left');
  assert.equal(DEFAULT_VISUAL_TUNING.factionGradIntensity, 100);
  assert.equal(DEFAULT_VISUAL_TUNING.battleLayout, 'v3_clash');
  assert.equal(DEFAULT_VISUAL_TUNING.noteSkin, 'n1_prism');
  assert.equal(DEFAULT_VISUAL_TUNING.chamferPreset, 'standard');
  assert.equal(DEFAULT_VISUAL_TUNING.screenShakeIntensity, 100);
  assert.equal(MASTER_THEME_TOKENS.colors.volt, '#d4ff33');
  assert.equal(MASTER_THEME_TOKENS.colors.blue1P, '#38bdf8');
  assert.equal(MASTER_THEME_TOKENS.colors.red2P, '#ff3355');
});

Deno.test('visual_theme: sanitizeVisualTuning clamps bounds and rejects invalid enums', () => {
  const sanitized = sanitizeVisualTuning({
    playerSide: 'right',
    factionGradIntensity: 999,
    battleLayout: 'unknown' as 'v3_clash',
    noteSkin: 'classic_bar',
    chamferPreset: 'soft',
    highwayDimAlpha: 0.2,
    screenShakeIntensity: 240,
  });

  assert.equal(sanitized.playerSide, 'right');
  assert.equal(sanitized.factionGradIntensity, 150);
  assert.equal(sanitized.battleLayout, 'v3_clash');
  assert.equal(sanitized.noteSkin, 'classic_bar');
  assert.equal(sanitized.chamferPreset, 'soft');
  assert.equal(sanitized.highwayDimAlpha, 0.70);
  assert.equal(sanitized.screenShakeIntensity, 150);
  assert.equal(getPlayerIndexForSide('left'), 0);
  assert.equal(getPlayerIndexForSide('right'), 1);
});

Deno.test('visual_theme: resolveChamferMetrics scales cleanly for future fine-tuning presets', () => {
  const std = resolveChamferMetrics('standard');
  const soft = resolveChamferMetrics('soft');
  const sharp = resolveChamferMetrics('sharp_rect');

  assert.equal(std.panelCutPx, 13);
  assert.equal(std.bladeSkewDeg, -6);
  assert.ok(soft.panelCutPx > 0 && soft.panelCutPx < std.panelCutPx);
  assert.equal(sharp.panelCutPx, 0);
  assert.equal(sharp.bladeSkewDeg, 0);
});
