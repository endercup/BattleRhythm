import {
  MASTER_THEME_TOKENS,
  type NoteSkinId,
  type PlayerSide,
  type VisualTuningPrefs,
  resolveChamferMetrics,
} from './visual_theme.ts';

const C = MASTER_THEME_TOKENS.colors;
const KEY_LABELS = ['D', 'F', 'J', 'K'];

export interface F1FrameOptions {
  accent?: string;
  border?: string;
  fill?: string;
  cutPx?: number;
  lineWidth?: number;
  reticles?: boolean;
}

export interface FactionBackdropOptions {
  playerSide: PlayerSide;
  gradIntensity: number;
  timeMs: number;
  p0AttackBank: number;
  p1AttackBank: number;
  topBarH: number;
  backgroundImage?: HTMLImageElement | null;
}

export function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: boolean,
  stroke: boolean,
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r, cy);
  ctx.closePath();
  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

export function drawF1ArmorFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: F1FrameOptions = {},
): void {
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

  // Top specular bevel edge + external corner L-reticles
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

export function drawF1SlantedGaugeCells(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  filled: number,
  total: number,
  baseCol: string,
  slantDir: 1 | -1 = 1,
  cutScale = 1,
): void {
  ctx.save();
  const emptyCol = 'rgba(148, 163, 184, 0.14)';
  const tilt = 2.2 * slantDir * cutScale;
  for (let i = 0; i < total; i++) {
    const isOn = i < filled;
    const col = isOn
      ? (i >= 10 ? C.red2P : i >= 5 ? '#fb923c' : baseCol)
      : emptyCol;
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

export function drawAtomicHoldBody(
  ctx: CanvasRenderingContext2D,
  skin: NoteSkinId,
  nx: number,
  nw: number,
  top: number,
  bot: number,
  isOuter: boolean,
  isJunk: boolean,
  isMini: boolean,
  isBroken = false,
): void {
  const h = bot - top;
  if (h <= 2) return;
  const rimCol = isJunk ? '#fef08a' : isOuter ? '#e2e8f0' : '#7dd3fc';
  const fillAlpha = isJunk
    ? 'rgba(255, 122, 26, 0.34)'
    : isOuter
    ? 'rgba(248, 250, 252, 0.24)'
    : 'rgba(56, 189, 248, 0.30)';
  const pad = isMini ? 2 : 5;
  const bx = nx + pad;
  const bw = Math.max(4, nw - pad * 2);

  ctx.save();
  if (isBroken) ctx.globalAlpha = 0.35;

  if (skin === 'classic_bar') {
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

  // N1 Prism Crystal Hold: Dual laser side-rails + internal chevron ribs + diamond tail cap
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

export function drawAtomicNoteHead(
  ctx: CanvasRenderingContext2D,
  skin: NoteSkinId,
  nx: number,
  ny: number,
  nw: number,
  nh: number,
  isOuter: boolean,
  isJunk: boolean,
  isMini: boolean,
): void {
  const y0 = ny - nh / 2;
  ctx.save();

  const g = ctx.createLinearGradient(nx, y0, nx, y0 + nh);
  if (isJunk) {
    g.addColorStop(0, '#ffb800');
    g.addColorStop(0.5, '#ff5c1a');
    g.addColorStop(1, '#991b1b');
  } else if (isOuter) {
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#e2e8f0');
    g.addColorStop(1, '#94a3b8');
  } else {
    g.addColorStop(0, '#bae6fd');
    g.addColorStop(0.5, '#38bdf8');
    g.addColorStop(1, '#0369a1');
  }

  if (skin === 'classic_bar') {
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
    ctx.strokeStyle = isJunk ? '#fef08a' : isOuter ? '#ffffff' : '#e0f2fe';
    ctx.lineWidth = isMini ? 1 : 1.5;
    ctx.stroke();
    if (!isMini && isJunk) {
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(nx + nw * 0.25, ny - 2, nw * 0.5, 4);
    }
    ctx.restore();
    return;
  }

  // N1 Prism Crystal: Beveled multi-faceted crystal ingot / Hex-Cut Junk core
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
  ctx.strokeStyle = isJunk ? '#fef08a' : isOuter ? '#ffffff' : '#e0f2fe';
  ctx.lineWidth = isMini ? 1 : 1.5;
  ctx.stroke();

  if (!isMini) {
    if (isJunk) {
      ctx.fillStyle = '#450a0a';
      ctx.fillRect(nx + nw * 0.24, ny - 2, nw * 0.18, 4);
      ctx.fillRect(nx + nw * 0.58, ny - 2, nw * 0.18, 4);
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillRect(nx + cut + 4, y0 + 2.5, Math.max(4, nw - cut * 2 - 8), 3);
    }
  }
  ctx.restore();
}

export function drawAtomicReceptors(
  ctx: CanvasRenderingContext2D,
  skin: NoteSkinId,
  x: number,
  laneW: number,
  judgeY: number,
  nh: number,
  heldLanes: readonly boolean[],
  factionCol: string,
  isMini: boolean,
  upscroll: boolean,
  showKeycaps: boolean,
  laneCount = 4,
  keyLabels: readonly string[] = KEY_LABELS,
): void {
  ctx.save();
  const w = laneW * laneCount;
  ctx.fillStyle = 'rgba(248, 250, 252, 0.58)';
  ctx.fillRect(x, judgeY - 1.5, w, 3);

  const isRed = factionCol === C.red2P;
  const heldFill = isRed ? 'rgba(255, 51, 85, 0.44)' : 'rgba(56, 189, 248, 0.44)';

  for (let l = 0; l < laneCount; l++) {
    const held = heldLanes[l] ?? false;
    const rx = x + l * laneW + (isMini ? 2 : 5);
    const rw = laneW - (isMini ? 4 : 10);
    const cx = x + l * laneW + laneW / 2;

    if (skin === 'classic_bar') {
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

    ctx.fillStyle = held ? heldFill : 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.strokeStyle = held ? C.volt : 'rgba(148, 163, 184, 0.56)';
    ctx.lineWidth = held ? 2 : 1.4;
    ctx.stroke();

    if (!isMini && showKeycaps && l < keyLabels.length) {
      const label = keyLabels[l];
      const ky = upscroll ? judgeY - nh / 2 - 14 : judgeY + nh / 2 + 18;
      const fontSize = label.length >= 3 ? 9 : 11;
      ctx.font = `800 ${fontSize}px ${MASTER_THEME_TOKENS.fontMono}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = held ? C.volt : C.muted;
      ctx.fillText(label, cx, ky);
    }
  }
  ctx.restore();
}

/**
 * Renders the Chrono-Prism obsidian backdrop with optional dimmed .osz background
 * art and Left-Blue (1P) / Right-Red (2P) asymmetric faction edge gradients.
 */
export function drawFactionStageBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: FactionBackdropOptions,
): void {
  const scale = opts.gradIntensity / 100;
  const isLeftYou = opts.playerSide === 'left';
  const pulse = 0.5 + 0.5 * Math.sin(opts.timeMs * 0.0042);

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);

  // Optional .osz beatmap background image (dimmed cleanly behind faction washes)
  if (
    opts.backgroundImage &&
    opts.backgroundImage.complete &&
    opts.backgroundImage.naturalWidth > 0
  ) {
    const iw = opts.backgroundImage.naturalWidth;
    const ih = opts.backgroundImage.naturalHeight;
    const imgScale = Math.max(w / iw, h / ih);
    const dw = iw * imgScale;
    const dh = ih * imgScale;
    ctx.save();
    ctx.globalAlpha = 0.20;
    ctx.drawImage(opts.backgroundImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
    ctx.fillStyle = 'rgba(8, 11, 15, 0.72)';
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle central Volt ambiance behind Clash Tower
  const ctr = ctx.createRadialGradient(w / 2, h * 0.5, 12, w / 2, h * 0.5, w * 0.28);
  ctr.addColorStop(0, 'rgba(212, 255, 51, 0.055)');
  ctr.addColorStop(1, 'rgba(212, 255, 51, 0)');
  ctx.fillStyle = ctr;
  ctx.fillRect(0, 0, w, h);

  if (scale > 0.01) {
    // LEFT EDGE: 1P TACTICAL BLUE GRADIENT
    const blueBase = (
      isLeftYou
        ? MASTER_THEME_TOKENS.arenaV3.youEdgeBaseAlpha +
          (opts.p0AttackBank >= 6 ? 0.06 * pulse : 0.025 * pulse)
        : MASTER_THEME_TOKENS.arenaV3.rivalEdgeBaseAlpha
    ) * scale;
    const blueSpan = isLeftYou ? w * 0.44 : w * 0.35;
    const lg = ctx.createLinearGradient(0, 0, blueSpan, 0);
    lg.addColorStop(0, `rgba(${C.blue1PRgb}, ${Math.min(0.62, blueBase)})`);
    lg.addColorStop(0.32, `rgba(${C.blue1PLightRgb}, ${Math.min(0.34, blueBase * 0.52)})`);
    lg.addColorStop(0.70, `rgba(${C.blue1PRgb}, ${Math.min(0.14, blueBase * 0.16)})`);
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

    // RIGHT EDGE: 2P CRIMSON RED GRADIENT
    const redBase = (
      !isLeftYou
        ? MASTER_THEME_TOKENS.arenaV3.youEdgeBaseAlpha +
          (opts.p1AttackBank >= 6 ? 0.06 * pulse : 0.025 * pulse)
        : MASTER_THEME_TOKENS.arenaV3.rivalEdgeBaseAlpha
    ) * scale;
    const redSpan = !isLeftYou ? w * 0.44 : w * 0.35;
    const rg = ctx.createLinearGradient(w, 0, w - redSpan, 0);
    rg.addColorStop(0, `rgba(${C.red2PRgb}, ${Math.min(0.62, redBase)})`);
    rg.addColorStop(0.32, `rgba(${C.red2PLightRgb}, ${Math.min(0.34, redBase * 0.52)})`);
    rg.addColorStop(0.70, `rgba(${C.red2PRgb}, ${Math.min(0.14, redBase * 0.16)})`);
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

  // Outer Screen-Edge Tactical Beacon Rails (4.5px glowing rail on YOU side, 1.5px on RIVAL side)
  ctx.save();
  ctx.fillStyle = isLeftYou ? C.blue1P : 'rgba(56, 189, 248, 0.35)';
  ctx.fillRect(0, opts.topBarH, isLeftYou ? 4.5 : 1.5, Math.max(0, h - opts.topBarH));

  ctx.fillStyle = !isLeftYou ? C.red2P : 'rgba(255, 51, 85, 0.35)';
  const rightW = !isLeftYou ? 4.5 : 1.5;
  ctx.fillRect(w - rightW, opts.topBarH, rightW, Math.max(0, h - opts.topBarH));

  // Corner F1 Tactical Brackets on YOU Side Edge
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

export function getCutPxForTuning(tuning: VisualTuningPrefs): number {
  return resolveChamferMetrics(tuning.chamferPreset).panelCutPx;
}

/**
 * Renders the calm, high-contrast Chrono-Prism Solo Studio backdrop (no rival red tension),
 * pairing obsidian depth and dimmed .osz artwork with symmetric Tactical Blue & Volt edge accents.
 */
export function drawSoloStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: {
    gradIntensity: number;
    timeMs: number;
    topBarH: number;
    backgroundImage?: HTMLImageElement | null;
  },
): void {
  const scale = opts.gradIntensity / 100;
  const pulse = 0.5 + 0.5 * Math.sin(opts.timeMs * 0.0032);

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);

  if (
    opts.backgroundImage &&
    opts.backgroundImage.complete &&
    opts.backgroundImage.naturalWidth > 0
  ) {
    const iw = opts.backgroundImage.naturalWidth;
    const ih = opts.backgroundImage.naturalHeight;
    const imgScale = Math.max(w / iw, h / ih);
    const dw = iw * imgScale;
    const dh = ih * imgScale;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.drawImage(opts.backgroundImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
    ctx.fillStyle = 'rgba(8, 11, 15, 0.72)';
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle centered Prism Cyan/Volt aura behind the centered 4K lane
  const ctr = ctx.createRadialGradient(w / 2, h * 0.5, 24, w / 2, h * 0.5, Math.max(w * 0.34, 280));
  ctr.addColorStop(0, `rgba(${C.blue1PLightRgb}, ${(0.11 + 0.025 * pulse) * Math.min(1.3, scale || 0.6)})`);
  ctr.addColorStop(0.55, 'rgba(212, 255, 51, 0.028)');
  ctr.addColorStop(1, 'rgba(8, 11, 15, 0)');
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

  // Symmetric 3px studio beacon rails + corner brackets
  ctx.save();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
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
