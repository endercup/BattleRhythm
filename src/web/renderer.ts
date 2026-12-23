import {
  computeSoloClearLamp,
  computeSoloGrade,
  getSoloGradeColor,
} from '../core/solo_grade.ts';
import type {
  AttackPacket,
  BurstTier,
  JudgementTier,
  MatchSnapshot,
  NoteRuntimeState,
  PlayerStateSnapshot,
} from '../core/types.ts';
import {
  drawAtomicHoldBody,
  drawAtomicNoteHead,
  drawAtomicReceptors,
  drawF1ArmorFrame,
  drawF1SlantedGaugeCells,
  drawFactionStageBackdrop,
  drawSoloStudioBackdrop,
} from './atomic_painters.ts';
import { CombatImpactManager } from './combat_impact.ts';
import { type HitEffectStyle, HitEffectsManager } from './hit_effects.ts';
import { type Locale, t } from './i18n.ts';
import type { SoloScoreRecord } from './solo_scores.ts';
import {
  DEFAULT_VISUAL_TUNING,
  MASTER_THEME_TOKENS,
  type VisualTuningPrefs,
  getPlayerIndexForSide,
  resolveChamferMetrics,
} from './visual_theme.ts';

export interface RenderOptions {
  scrollApproachMs: number;
  upscroll: boolean;
  showHitErrorMs: boolean;
  matchBanner?: string;
  locale: Locale;
  hitEffectStyle: HitEffectStyle;
  backgroundImage?: HTMLImageElement | null;
  visualTuning?: VisualTuningPrefs;
  interactiveYou?: boolean;
  keyLabels?: readonly [string, string, string, string];
  fireKeyLabel?: string;
  soloBestRecord?: SoloScoreRecord | null;
  quickRestartKeyLabel?: string;
  isReplay?: boolean;
}

const C = MASTER_THEME_TOKENS.colors;
const FONT_UI = MASTER_THEME_TOKENS.fontUi;
const FONT_MONO = MASTER_THEME_TOKENS.fontMono;

const JUDGEMENT_LABELS: Record<JudgementTier, { text: string; color: string }> = {
  purePerfect: { text: 'PURE PERFECT', color: '#38bdf8' },
  perfect: { text: 'PERFECT', color: '#fbbf24' },
  great: { text: 'GREAT', color: '#4ade80' },
  good: { text: 'GOOD', color: '#60a5fa' },
  meh: { text: 'BAD', color: '#c084fc' },
  miss: { text: 'MISS', color: '#ff3355' },
};

const TIER_COLORS: Record<BurstTier, string> = {
  skirmish: '#fbbf24',
  assault: '#fb923c',
  overdrive: '#ff3355',
};

/**
 * High-clarity 60fps+ Canvas 2D Battle Renderer.
 * Default Master Direction: V3 Broadcast Central Clash Tower with Left-Blue (1P)
 * and Right-Red (2P) asymmetric edge gradients, F1 chamfered armor, and N1 Prism Crystal notes.
 * Also supports V0 Classic single-focus fallback and Classic Bar skin via VisualTuningPrefs.
 */
export class BattleRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1200;
  private height = 740;
  private hitEffects = new HitEffectsManager();
  private combatImpact = new CombatImpactManager();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const c = canvas.getContext('2d');
    if (!c) throw new Error('2D Canvas context unavailable');
    this.ctx = c;
    this.resize();
  }

  resetEffects(): void {
    this.hitEffects.reset();
    this.combatImpact.reset();
  }

  resize(): void {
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

  render(snapshot: MatchSnapshot, opts: RenderOptions): void {
    const tuning = opts.visualTuning ?? DEFAULT_VISUAL_TUNING;
    const p0 = snapshot.players[0];
    const p1 = snapshot.players[1];

    if (snapshot.mode === 'solo') {
      drawSoloStudioBackdrop(this.ctx, this.width, this.height, {
        gradIntensity: tuning.factionGradIntensity,
        timeMs: Math.max(0, snapshot.timeMs),
        topBarH: MASTER_THEME_TOKENS.arenaV3.topBarH,
        backgroundImage: opts.backgroundImage,
      });
      this.renderSoloStudioArena(snapshot, opts, tuning);
      return;
    }

    // 1. Chrono-Prism Obsidian + Left-Blue (1P) / Right-Red (2P) Asymmetric Edge Backdrop
    drawFactionStageBackdrop(this.ctx, this.width, this.height, {
      playerSide: tuning.playerSide,
      gradIntensity: tuning.factionGradIntensity,
      timeMs: Math.max(0, snapshot.timeMs),
      p0AttackBank: p0.attackBank,
      p1AttackBank: p1.attackBank,
      topBarH: MASTER_THEME_TOKENS.arenaV3.topBarH,
      backgroundImage: opts.backgroundImage,
    });

    if (tuning.battleLayout === 'v0_classic') {
      this.renderV0ClassicArena(snapshot, opts, tuning);
    } else {
      this.renderV3ClashArena(snapshot, opts, tuning);
    }
  }

  // ===========================================================================
  // SOLO PRACTICE STUDIO ARENA (CENTERED ENLARGED 4K HIGHWAY + TELEMETRY)
  // ===========================================================================
  private renderSoloStudioArena(
    snapshot: MatchSnapshot,
    opts: RenderOptions,
    tuning: VisualTuningPrefs,
  ): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const p0 = snapshot.players[0];
    const rate = snapshot.playbackRate ?? 1.0;
    const topH = MASTER_THEME_TOKENS.arenaV3.topBarH;
    const chamfer = resolveChamferMetrics(tuning.chamferPreset);

    // 1. Top Solo Header Bar
    this.drawSoloTopBar(snapshot, w, topH, rate, opts);

    // 2. Centered Enlarged 4K Highway
    const playTop = topH + 14;
    const playH = Math.max(240, h - playTop - 22);
    const highwayW = Math.min(380, Math.max(240, Math.floor(w * 0.34)));
    const highwayX = Math.floor((w - highwayW) / 2);

    this.drawHighway(p0, highwayX, playTop, highwayW, playH, snapshot, opts, tuning, {
      isPrimary: true,
      isMini: false,
      factionCol: C.blue1P,
    });

    // 3. Flanking Tactical Telemetry Panels (shown cleanly when viewport >= 860px)
    const gap = 20;
    const outerMargin = 18;
    const leftAvail = highwayX - gap - outerMargin;
    const panelW = Math.min(270, leftAvail);

    if (panelW >= 180) {
      const leftX = highwayX - gap - panelW;
      const rightX = highwayX + highwayW + gap;
      this.drawSoloLeftPanel(p0, leftX, playTop, panelW, Math.min(playH, 420), opts, chamfer.panelCutPx);
      this.drawSoloRightPanel(
        p0,
        rightX,
        playTop,
        panelW,
        Math.min(playH, 380),
        rate,
        opts,
        chamfer.panelCutPx,
      );
    } else {
      // Compact live Accuracy + Grade overlay strip for narrow viewports
      const grade = computeSoloGrade(p0.score);
      const gradeCol = getSoloGradeColor(grade);
      ctx.save();
      ctx.fillStyle = 'rgba(13, 19, 29, 0.84)';
      ctx.fillRect(highwayX, playTop + 6, highwayW, 28);
      ctx.font = `900 13px ${FONT_MONO}`;
      ctx.fillStyle = gradeCol;
      ctx.textAlign = 'left';
      ctx.fillText(grade, highwayX + 10, playTop + 24);
      ctx.fillStyle = C.text;
      ctx.textAlign = 'right';
      ctx.fillText(`${p0.score.chartScore.toFixed(2)}%`, highwayX + highwayW - 10, playTop + 24);
      ctx.restore();
    }

    // 4. Solo Countdown Overlay (before song start)
    if (snapshot.timeMs < 0) {
      this.drawSoloCountdownOverlay(snapshot, highwayX, playTop, highwayW, playH, rate, opts);
    }
  }

  private drawSoloTopBar(
    snapshot: MatchSnapshot,
    w: number,
    topH: number,
    rate: number,
    opts: RenderOptions,
  ): void {
    const ctx = this.ctx;
    const song = snapshot.song;
    const effBpm = Math.round(song.bpm * rate * 10) / 10;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 14, 21, 0.94)';
    ctx.fillRect(0, 0, w, topH);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, topH);
    ctx.lineTo(w, topH);
    ctx.stroke();

    // Left: SOLO PRACTICE pill + Song Title & Star Rating
    const badgeText = opts.isReplay
      ? t(opts.locale, 'hud_solo_replay')
      : snapshot.players[0].isBot
      ? t(opts.locale, 'hud_solo_autoplay')
      : t(opts.locale, 'hud_solo_badge');
    const badgeColor = opts.isReplay || snapshot.players[0].isBot ? C.blue1P : C.volt;
    ctx.font = `900 10px ${FONT_MONO}`;
    const badgeW = Math.max(82, ctx.measureText(badgeText).width + 16);
    ctx.fillStyle = badgeColor;
    ctx.fillRect(16, 12, badgeW, 18);
    ctx.fillStyle = C.bg;
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, 16 + badgeW / 2, 24.5);

    const titleX = 16 + badgeW + 10;
    const centerBarW = Math.min(260, Math.max(140, w * 0.24));
    const maxTitleW = Math.max(80, w / 2 - centerBarW / 2 - titleX - 14);
    ctx.textAlign = 'left';
    ctx.font = `800 14px ${FONT_UI}`;
    ctx.fillStyle = C.text;
    let displayTitle = song.title;
    while (displayTitle.length > 6 && ctx.measureText(displayTitle).width > maxTitleW) {
      displayTitle = `${displayTitle.slice(0, -2)}…`;
    }
    ctx.fillText(displayTitle, titleX, 24);

    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = song.accentColor || C.blue1P;
    const od = (song.overallDifficulty ?? 8).toFixed(1);
    ctx.fillText(`★ ${song.starRating.toFixed(2)} ${song.difficulty} · OD ${od}`, 16, 45);

    // Center: Real-time progress bar
    const progress = Math.max(0, Math.min(1, snapshot.timeMs / Math.max(1, snapshot.durationMs)));
    const barX = Math.floor((w - centerBarW) / 2);
    const barY = 16;
    ctx.fillStyle = 'rgba(26, 35, 51, 0.9)';
    ctx.fillRect(barX, barY, centerBarW, 7);
    ctx.fillStyle = C.volt;
    ctx.fillRect(barX, barY, centerBarW * progress, 7);

    const realElapsedSec = Math.max(0, snapshot.timeMs / rate / 1000);
    const realTotalSec = Math.max(0, snapshot.durationMs / rate / 1000);
    const fmt = (sec: number) => {
      const m = Math.floor(sec / 60);
      const s = Math.floor(sec % 60);
      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'center';
    ctx.fillText(`${fmt(realElapsedSec)} / ${fmt(realTotalSec)}`, w / 2, 43);

    // Right: Speed Rate & Effective BPM pill
    const rateChanged = Math.abs(rate - 1.0) > 0.005;
    const rateLabel = `${rate.toFixed(2)}× · ${effBpm} BPM`;
    ctx.font = `800 12px ${FONT_MONO}`;
    const pillW = ctx.measureText(rateLabel).width + 20;
    const pillX = w - 16 - pillW;
    ctx.fillStyle = rateChanged ? 'rgba(212, 255, 51, 0.16)' : 'rgba(56, 189, 248, 0.12)';
    ctx.fillRect(pillX, 14, pillW, 28);
    ctx.strokeStyle = rateChanged ? C.volt : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(pillX, 14, pillW, 28);
    ctx.fillStyle = rateChanged ? C.volt : C.blue1P;
    ctx.textAlign = 'center';
    ctx.fillText(rateLabel, pillX + pillW / 2, 32);

    ctx.restore();
  }

  private drawSoloLeftPanel(
    p: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    h: number,
    opts: RenderOptions,
    cutPx: number,
  ): void {
    const ctx = this.ctx;
    const s = p.score;
    const grade = computeSoloGrade(s);
    const lamp = computeSoloClearLamp(s);
    const gradeCol = getSoloGradeColor(grade);

    drawF1ArmorFrame(ctx, x, y, w, h, {
      fill: 'rgba(13, 19, 29, 0.88)',
      border: 'rgba(56, 189, 248, 0.42)',
      accent: C.blue1P,
      cutPx,
      lineWidth: 1.4,
      reticles: true,
    });

    ctx.save();
    const pad = 16;
    // Header label
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.textAlign = 'left';
    ctx.fillText(t(opts.locale, 'hud_solo_accuracy'), x + pad, y + 26);

    // Big Accuracy + Grade emblem
    ctx.font = `900 28px ${FONT_MONO}`;
    ctx.fillStyle = C.text;
    ctx.fillText(`${s.chartScore.toFixed(2)}%`, x + pad, y + 58);

    ctx.font = `900 36px ${FONT_MONO}`;
    ctx.fillStyle = gradeCol;
    ctx.textAlign = 'right';
    ctx.fillText(grade, x + w - pad, y + 58);

    // Clear Lamp pill + Combo / Max Combo
    const lampColor = lamp === 'AP' ? C.volt : lamp === 'FC' ? C.blue1P : C.muted;
    const lampText = t(opts.locale, `res_lamp_${lamp}` as const);
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.fillStyle = lampColor;
    ctx.textAlign = 'left';
    ctx.fillText(lampText, x + pad, y + 78);

    ctx.fillStyle = C.muted;
    ctx.textAlign = 'right';
    ctx.fillText(
      `${t(opts.locale, 'hud_solo_combo')}: ${p.chartCombo} / ${p.telemetry.maxChartCombo}`,
      x + w - pad,
      y + 78,
    );

    // Divider
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + pad, y + 92);
    ctx.lineTo(x + w - pad, y + 92);
    ctx.stroke();

    // 6-tier Judgement breakdown rows
    const pureCount = s.originalPurePerfect;
    const perfCount = Math.max(0, s.originalPerfect - s.originalPurePerfect);
    const totalJudged = Math.max(1, s.originalJudged);
    const rows: Array<{ label: string; count: number; color: string }> = [
      { label: 'PURE PERFECT', count: pureCount, color: '#38bdf8' },
      { label: 'PERFECT', count: perfCount, color: '#fbbf24' },
      { label: 'GREAT', count: s.originalGreat, color: '#4ade80' },
      { label: 'GOOD', count: s.originalGood, color: '#60a5fa' },
      { label: 'BAD', count: s.originalMeh, color: '#c084fc' },
      { label: 'MISS', count: s.originalMiss, color: '#ff3355' },
    ];

    const rowStartY = y + 112;
    const rowStep = Math.min(48, Math.floor((h - 126) / rows.length));
    const innerW = w - pad * 2;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const ry = rowStartY + i * rowStep;
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.fillStyle = r.color;
      ctx.textAlign = 'left';
      ctx.fillText(r.label, x + pad, ry);

      ctx.font = `800 13px ${FONT_MONO}`;
      ctx.fillStyle = C.text;
      ctx.textAlign = 'right';
      ctx.fillText(String(r.count), x + w - pad, ry);

      // Proportional micro bar
      const barY = ry + 7;
      ctx.fillStyle = 'rgba(11, 16, 24, 0.9)';
      ctx.fillRect(x + pad, barY, innerW, 5);
      if (r.count > 0) {
        ctx.fillStyle = r.color;
        ctx.fillRect(x + pad, barY, Math.max(3, innerW * (r.count / totalJudged)), 5);
      }
    }

    ctx.restore();
  }

  private drawSoloRightPanel(
    p: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    h: number,
    rate: number,
    opts: RenderOptions,
    cutPx: number,
  ): void {
    const ctx = this.ctx;
    const s = p.score;
    const pb = opts.soloBestRecord ?? null;

    drawF1ArmorFrame(ctx, x, y, w, h, {
      fill: 'rgba(13, 19, 29, 0.88)',
      border: 'rgba(212, 255, 51, 0.34)',
      accent: C.volt,
      cutPx,
      lineWidth: 1.4,
      reticles: true,
    });

    ctx.save();
    const pad = 16;
    const innerW = w - pad * 2;

    // 1. Personal Best block
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.fillStyle = C.volt;
    ctx.textAlign = 'left';
    ctx.fillText(t(opts.locale, 'hud_solo_pb'), x + pad, y + 26);

    ctx.fillStyle = 'rgba(11, 16, 24, 0.86)';
    ctx.fillRect(x + pad, y + 36, innerW, 58);

    if (pb) {
      const pbCol = getSoloGradeColor(pb.grade);
      ctx.font = `900 24px ${FONT_MONO}`;
      ctx.fillStyle = pbCol;
      ctx.textAlign = 'left';
      ctx.fillText(pb.grade, x + pad + 10, y + 68);

      ctx.font = `800 16px ${FONT_MONO}`;
      ctx.fillStyle = C.text;
      ctx.textAlign = 'right';
      ctx.fillText(`${pb.accuracy.toFixed(2)}%`, x + w - pad - 10, y + 60);

      const delta = s.chartScore - pb.accuracy;
      const deltaStr = `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}%`;
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = delta >= 0 ? '#4ade80' : '#ff3355';
      ctx.fillText(`${deltaStr} · ${pb.clearLamp}`, x + w - pad - 10, y + 81);
    } else {
      ctx.font = `800 13px ${FONT_MONO}`;
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'center';
      ctx.fillText(t(opts.locale, 'hud_solo_first_run'), x + w / 2, y + 70);
    }

    // 2. Live Timing Telemetry rows
    const sign = s.meanSignedErrorMs >= 0 ? '+' : '';
    const effNps = (p.localOriginalNPS * rate).toFixed(1);
    const stats: Array<{ label: string; value: string; color: string }> = [
      { label: t(opts.locale, 'hud_solo_ex'), value: `${s.exPrecision.toFixed(1)}%`, color: C.blue1P },
      {
        label: t(opts.locale, 'hud_solo_mean'),
        value: s.originalJudged === 0 ? '-- ms' : `${sign}${s.meanSignedErrorMs.toFixed(1)} ms`,
        color: C.text,
      },
      {
        label: t(opts.locale, 'hud_solo_ur'),
        value: s.originalJudged === 0 ? '--' : s.unstableRate.toFixed(1),
        color: C.volt,
      },
      { label: t(opts.locale, 'hud_solo_nps'), value: `${effNps} NPS`, color: C.text },
    ];

    let curY = y + 114;
    for (const st of stats) {
      ctx.fillStyle = 'rgba(11, 16, 24, 0.72)';
      ctx.fillRect(x + pad, curY, innerW, 34);
      ctx.font = `700 10px ${FONT_MONO}`;
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'left';
      ctx.fillText(st.label, x + pad + 10, curY + 21);

      ctx.font = `800 13px ${FONT_MONO}`;
      ctx.fillStyle = st.color;
      ctx.textAlign = 'right';
      ctx.fillText(st.value, x + w - pad - 10, curY + 21);
      curY += 42;
    }

    // 3. Controls reminder footer
    if (curY + 46 <= y + h) {
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.fillStyle = C.muted;
      ctx.textAlign = 'left';
      ctx.fillText(t(opts.locale, 'hud_solo_controls'), x + pad, curY + 12);

      const lanes = (opts.keyLabels ?? ['D', 'F', 'J', 'K']).join(' · ');
      const restartKey = opts.quickRestartKeyLabel ?? '~';
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(`4K: ${lanes}`, x + pad, curY + 30);
      ctx.fillText(`RESTART: ${restartKey}   ·   PAUSE: ESC`, x + pad, curY + 47);
    }

    ctx.restore();
  }

  private drawSoloCountdownOverlay(
    snapshot: MatchSnapshot,
    highwayX: number,
    playTop: number,
    highwayW: number,
    playH: number,
    rate: number,
    opts: RenderOptions,
  ): void {
    const ctx = this.ctx;
    const realRemSec = Math.ceil(Math.abs(snapshot.timeMs / rate) / 1000);
    const effBpm = Math.round(snapshot.song.bpm * rate * 10) / 10;

    ctx.save();
    ctx.fillStyle = 'rgba(8, 11, 15, 0.62)';
    ctx.fillRect(highwayX, playTop, highwayW, playH);
    ctx.textAlign = 'center';
    ctx.font = `800 16px ${FONT_UI}`;
    ctx.fillStyle = C.text;
    ctx.fillText(
      `${snapshot.song.title} — ${effBpm} BPM`,
      highwayX + highwayW / 2,
      playTop + playH * 0.28,
    );
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = C.volt;
    ctx.fillText(
      `${t(opts.locale, 'hud_solo_badge')} · ${rate.toFixed(2)}×`,
      highwayX + highwayW / 2,
      playTop + playH * 0.34,
    );
    ctx.font = `900 58px ${FONT_MONO}`;
    ctx.fillStyle = C.blue1P;
    ctx.fillText(realRemSec > 0 ? String(realRemSec) : 'GO!', highwayX + highwayW / 2, playTop + playH * 0.48);
    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      t(opts.locale, 'hud_solo_countdown_hint', {
        lanes: (opts.keyLabels ?? ['D', 'F', 'J', 'K']).join('  '),
        restart: opts.quickRestartKeyLabel ?? '~',
      }),
      highwayX + highwayW / 2,
      playTop + playH * 0.56,
    );
    ctx.restore();
  }

  // ===========================================================================
  // MASTER DEFAULT: V3 BROADCAST CENTRAL CLASH TOWER (LEFT 1P BLUE vs RIGHT 2P RED)
  // ===========================================================================
  private renderV3ClashArena(
    snapshot: MatchSnapshot,
    opts: RenderOptions,
    tuning: VisualTuningPrefs,
  ): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const p0 = snapshot.players[0];
    const p1 = snapshot.players[1];
    const isLeftYou = tuning.playerSide === 'left';
    const you = isLeftYou ? p0 : p1;
    const opp = isLeftYou ? p1 : p0;
    const interactiveYou = opts.interactiveYou ?? true;
    const chamfer = resolveChamferMetrics(tuning.chamferPreset);

    // 1. Top Broadcast Header Bar (subtle 45% coupled shake so borders stay crisp)
    const shakeIntensity = tuning.screenShakeIntensity;
    const shake = this.combatImpact.getScreenShake(snapshot.effects, snapshot.timeMs, shakeIntensity);
    const topH = MASTER_THEME_TOKENS.arenaV3.topBarH;
    ctx.save();
    ctx.translate(shake.x * 0.45, shake.y * 0.45);
    this.drawV3TopBar(snapshot, w, topH, isLeftYou, interactiveYou, opts);
    ctx.restore();

    // 2. Arena Geometry + Stage Micro-Shake & Per-Player Knockback/Recoil Kinematics
    const crestH = MASTER_THEME_TOKENS.arenaV3.crestH;
    const crestY = topH + 10;
    const playTop = crestY + crestH + 6;
    const playH = Math.max(240, h - playTop - 22);
    const towerW = Math.min(
      MASTER_THEME_TOKENS.arenaV3.towerMaxW,
      Math.max(
        MASTER_THEME_TOKENS.arenaV3.towerMinW,
        Math.floor(w * MASTER_THEME_TOKENS.arenaV3.towerWidthRatio),
      ),
    );
    const towerX = Math.floor((w - towerW) / 2);
    const gap = Math.min(20, Math.max(10, Math.floor(w * 0.015)));

    const leftAvail = towerX - gap - 18;
    const rightAvail = w - (towerX + towerW + gap) - 18;
    const leftW = Math.max(
      148,
      Math.min(
        isLeftYou
          ? MASTER_THEME_TOKENS.arenaV3.primaryHighwayMaxW
          : MASTER_THEME_TOKENS.arenaV3.secondaryHighwayMaxW,
        leftAvail,
      ),
    );
    const rightW = Math.max(
      148,
      Math.min(
        !isLeftYou
          ? MASTER_THEME_TOKENS.arenaV3.primaryHighwayMaxW
          : MASTER_THEME_TOKENS.arenaV3.secondaryHighwayMaxW,
        rightAvail,
      ),
    );
    const leftX = towerX - gap - leftW;
    const rightX = towerX + towerW + gap;

    const kin0 = this.combatImpact.getPlayerKinematics(
      0,
      snapshot.effects,
      snapshot.timeMs,
      isLeftYou && interactiveYou,
      shakeIntensity,
    );
    const kin1 = this.combatImpact.getPlayerKinematics(
      1,
      snapshot.effects,
      snapshot.timeMs,
      !isLeftYou && interactiveYou,
      shakeIntensity,
    );

    const lx = leftX + kin0.offsetX;
    const lyTop = playTop + kin0.offsetY;
    const lCrestY = crestY + kin0.offsetY;
    const rx = rightX + kin1.offsetX;
    const ryTop = playTop + kin1.offsetY;
    const rCrestY = crestY + kin1.offsetY;

    ctx.save();
    ctx.translate(shake.x, shake.y);

    // 3. Faction Crests above each Highway (move with player knockback/recoil)
    this.drawFactionCrest(
      lx,
      lCrestY,
      leftW,
      crestH,
      `1P · ${p0.label.toUpperCase()}`,
      isLeftYou && interactiveYou,
      C.blue1P,
      Math.round(chamfer.panelCutPx * 0.6),
    );
    this.drawFactionCrest(
      rx,
      rCrestY,
      rightW,
      crestH,
      `2P · ${p1.label.toUpperCase()}`,
      !isLeftYou && interactiveYou,
      C.red2P,
      Math.round(chamfer.panelCutPx * 0.6),
    );

    // 4. Left 1P Blue Highway & Right 2P Red Highway
    this.drawHighway(p0, lx, lyTop, leftW, playH, snapshot, opts, tuning, {
      isPrimary: isLeftYou,
      isMini: !isLeftYou && leftW < 195,
      factionCol: C.blue1P,
    });
    this.drawHighway(p1, rx, ryTop, rightW, playH, snapshot, opts, tuning, {
      isPrimary: !isLeftYou,
      isMini: isLeftYou && rightW < 195,
      factionCol: C.red2P,
    });

    // Collision Armor Wall Flash when struck by enemy bolts
    if (kin0.wallFlashAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = kin0.wallFlashAlpha * 0.9;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(lx + leftW - 3, lyTop, 5, playH);
      ctx.fillStyle = C.red2P;
      ctx.globalAlpha = kin0.wallFlashAlpha * 0.35;
      ctx.fillRect(lx + leftW - 18, lyTop, 18, playH);
      ctx.restore();
    }
    if (kin1.wallFlashAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = kin1.wallFlashAlpha * 0.9;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(rx - 2, ryTop, 5, playH);
      ctx.fillStyle = C.blue1P;
      ctx.globalAlpha = kin1.wallFlashAlpha * 0.35;
      ctx.fillRect(rx, ryTop, 18, playH);
      ctx.restore();
    }

    // 5. Central Clash Tower (F1 Chamfered Armor + Clash Impact Rim Flash)
    drawF1ArmorFrame(ctx, towerX, crestY, towerW, crestH + 6 + playH, {
      accent: shake.clashFlash > 0.15 ? '#ffffff' : C.volt,
      border: shake.clashFlash > 0.15 ? C.volt : C.voltBorder,
      fill: 'rgba(13, 19, 29, 0.94)',
      cutPx: chamfer.panelCutPx,
      lineWidth: shake.clashFlash > 0.15 ? 2.4 : 1.5,
    });

    const tTop = crestY + 12;
    const youDelta = you.score.matchScore - opp.score.matchScore;
    ctx.textAlign = 'center';
    ctx.font = `700 9px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(t(opts.locale, 'hud_score_delta'), w / 2, tTop + 8);
    ctx.font = `900 18px ${FONT_MONO}`;
    ctx.fillStyle = youDelta >= 0 ? C.volt : C.red2P;
    ctx.fillText(`${youDelta >= 0 ? '+' : ''}${youDelta.toFixed(2)}%`, w / 2, tTop + 29);

    // Blue vs Red Tug-of-War Bar
    const tugX = towerX + 14;
    const tugW = towerW - 28;
    const tugY = tTop + 37;
    const p0Share = Math.max(0.16, Math.min(0.84, 0.5 + (p0.score.matchScore - p1.score.matchScore) * 0.08));
    ctx.fillStyle = C.blue1P;
    ctx.fillRect(tugX, tugY, Math.max(2, tugW * p0Share - 1), 5);
    ctx.fillStyle = C.red2P;
    ctx.fillRect(tugX + tugW * p0Share + 1, tugY, Math.max(2, tugW * (1 - p0Share) - 1), 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tugX + tugW * p0Share - 1, tugY - 2, 2, 9);

    // Dual Incoming Threat Readouts (1P Left & 2P Right)
    const inY = tugY + 16;
    const colW = Math.floor((towerW - 34) / 2);
    const c1X = towerX + 12;
    const c2X = towerX + towerW - 12 - colW;

    const drawInBadge = (bx: number, pObj: PlayerStateSnapshot, popScale: number) => {
      const amt = pObj.pendingIncomingTotal;
      const soonest = pObj.incomingQueue.length > 0
        ? Math.min(...pObj.incomingQueue.map((pk: AttackPacket) => pk.settleAtMs))
        : Infinity;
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
      ctx.fillStyle = popScale > 1.08
        ? 'rgba(255, 255, 255, 0.28)'
        : amt > 0
        ? (flash ? 'rgba(239, 68, 68, 0.45)' : urgent ? 'rgba(220, 38, 38, 0.34)' : 'rgba(255, 122, 26, 0.22)')
        : 'rgba(30, 41, 59, 0.45)';
      ctx.fillRect(bx, inY, colW, 28);
      ctx.fillStyle = popScale > 1.08 ? C.volt : amt > 0 ? (urgent ? C.red2P : C.junk) : C.muted;
      ctx.fillRect(bx, inY, colW, 2);
      ctx.font = `800 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(`IN ${amt}`, bx + colW / 2, inY + 14);
      ctx.font = `600 8.5px ${FONT_MONO}`;
      ctx.fillStyle = amt > 0 ? '#fef3c7' : C.muted;
      ctx.fillText(
        amt > 0 ? `${(remMs / 1000).toFixed(1)}s` : (pObj.activeJunkCount > 0 ? `${pObj.activeJunkCount} JUNK` : 'CLEAR'),
        bx + colW / 2,
        inY + 24,
      );
      ctx.restore();
    };
    drawInBadge(c1X, p0, kin0.inBadgeScale);
    drawInBadge(c2X, p1, kin1.inBadgeScale);

    // Dual 20-Cell F1 Slanted Parallelogram AP Gauges
    const gTop = inY + 38;
    const gBot = playTop + playH - 66;
    const gH = Math.max(84, gBot - gTop);
    drawF1SlantedGaugeCells(ctx, c1X, gTop, colW, gH, p0.attackBank, p0.maxBank, C.blue1P, 1, chamfer.cutScale);
    drawF1SlantedGaugeCells(ctx, c2X, gTop, colW, gH, p1.attackBank, p1.maxBank, C.red2P, -1, chamfer.cutScale);

    // Continuous fractional AP charge sub-bars
    const chY = gBot + 5;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(c1X, chY, colW, 4);
    ctx.fillRect(c2X, chY, colW, 4);
    if (p0.attackCharge > 0) {
      ctx.fillStyle = C.blue1P;
      ctx.fillRect(c1X, chY, Math.max(3, colW * p0.attackCharge), 4);
    }
    if (p1.attackCharge > 0) {
      ctx.fillStyle = C.red2P;
      ctx.fillRect(c2X, chY, Math.max(3, colW * p1.attackCharge), 4);
    }

    // Numeric AP & Streak Readouts
    ctx.font = `800 11px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.blue1P;
    ctx.fillText(`${p0.attackBank} AP`, c1X + colW / 2, chY + 19);
    ctx.fillStyle = C.red2P;
    ctx.fillText(`${p1.attackBank} AP`, c2X + colW / 2, chY + 19);

    ctx.font = `600 9px ${FONT_MONO}`;
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`⚡${p0.combatStreak}`, c1X + colW / 2, chY + 32);
    ctx.fillText(`⚡${p1.combatStreak}`, c2X + colW / 2, chY + 32);

    // Bottom Attack Key Tactical Prompt Anchored to YOU
    const spY = playTop + playH - 14;
    const fireKeyTag = `[${opts.fireKeyLabel ?? 'SPACE'}]`;
    const youTier: BurstTier =
      you.attackBank >= 11 ? 'overdrive' : you.attackBank >= 6 ? 'assault' : 'skirmish';
    ctx.font = `900 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    if (snapshot.attacksLocked) {
      ctx.fillStyle = C.muted;
      ctx.fillText(t(opts.locale, 'hud_locked'), w / 2, spY);
    } else if (you.canFireDefensive) {
      ctx.fillStyle = C.volt;
      const lbl = `${fireKeyTag} ${t(opts.locale, 'hud_space_cancel')}`;
      ctx.fillText(isLeftYou ? `◀ ${lbl}` : `${lbl} ▶`, w / 2, spY);
    } else if (you.canFireOffensive) {
      ctx.fillStyle = TIER_COLORS[youTier];
      const lbl = `${fireKeyTag} ${t(opts.locale, `hud_tier_${youTier}`)}`;
      ctx.fillText(isLeftYou ? `◀ ${lbl}` : `${lbl} ▶`, w / 2, spY);
    } else {
      ctx.fillStyle = C.muted;
      ctx.fillText(t(opts.locale, 'hud_build_ap'), w / 2, spY);
    }

    // 6. Staggered Multi-Bolt Arcing Projectiles, Shrapnel Collisions & Cancel Parry
    this.combatImpact.renderProjectilesAndImpacts(
      ctx,
      snapshot,
      {
        leftAttachX: lx + leftW,
        rightAttachX: rx,
        towerCenterX: w / 2,
        midY: playTop + playH * 0.48,
        leftInY: inY + 14,
        rightInY: inY + 14,
        playTop,
        playH,
      },
      opts.locale,
    );

    // 7. Pre-song Countdown Overlay on Primary YOU Highway
    if (snapshot.timeMs < 0) {
      const targetX = isLeftYou ? lx : rx;
      const targetW = isLeftYou ? leftW : rightW;
      const targetY = isLeftYou ? lyTop : ryTop;
      this.drawCountdownOverlay(snapshot, targetX, targetY, targetW, playH, opts, isLeftYou ? C.blue1P : C.red2P);
    }

    ctx.restore();
  }

  private drawV3TopBar(
    snapshot: MatchSnapshot,
    w: number,
    topH: number,
    isLeftYou: boolean,
    interactiveYou: boolean,
    opts: RenderOptions,
  ): void {
    const ctx = this.ctx;
    const p0 = snapshot.players[0];
    const p1 = snapshot.players[1];

    ctx.fillStyle = 'rgba(12, 17, 26, 0.92)';
    ctx.fillRect(0, 0, w, topH);

    // Blue left wing & Red right wing underline accents
    ctx.fillStyle = C.blue1P;
    ctx.fillRect(0, topH - 2, w * 0.34, isLeftYou ? 2.5 : 1.5);
    ctx.fillStyle = C.red2P;
    ctx.fillRect(w * 0.66, topH - 2, w * 0.34, !isLeftYou ? 2.5 : 1.5);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(w * 0.34, topH - 1, w * 0.32, 1);

    // Left 1P Wing
    ctx.textAlign = 'left';
    ctx.font = `900 15px ${FONT_MONO}`;
    ctx.fillStyle = C.blue1P;
    const p0ScoreText = `1P  ${p0.score.matchScore.toFixed(2)}%`;
    ctx.fillText(p0ScoreText, 16, 25);
    if (isLeftYou && interactiveYou) {
      const badgeX = 16 + ctx.measureText(p0ScoreText).width + 10;
      ctx.fillStyle = C.volt;
      ctx.fillRect(badgeX, 12, 38, 16);
      ctx.fillStyle = C.voltInk;
      ctx.font = `900 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(t(opts.locale, 'hud_you'), badgeX + 19, 23.5);
      ctx.textAlign = 'left';
    }
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(
      `COMBO ${p0.chartCombo} · LEAK -${p0.score.junkLeakagePct.toFixed(2)}% · NPS ${p0.localMergedNPS}`,
      16,
      44,
    );

    // Right 2P Wing
    ctx.textAlign = 'right';
    ctx.font = `900 15px ${FONT_MONO}`;
    ctx.fillStyle = C.red2P;
    const p1ScoreText = `${p1.score.matchScore.toFixed(2)}%  2P`;
    ctx.fillText(p1ScoreText, w - 16, 25);
    if (!isLeftYou && interactiveYou) {
      const badgeW = 38;
      const badgeX = w - 16 - ctx.measureText(p1ScoreText).width - 10 - badgeW;
      ctx.fillStyle = C.volt;
      ctx.fillRect(badgeX, 12, badgeW, 16);
      ctx.fillStyle = C.voltInk;
      ctx.font = `900 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(t(opts.locale, 'hud_you'), badgeX + badgeW / 2, 23.5);
      ctx.textAlign = 'right';
    }
    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.fillText(
      `NPS ${p1.localMergedNPS} · LEAK -${p1.score.junkLeakagePct.toFixed(2)}% · COMBO ${p1.chartCombo}`,
      w - 16,
      44,
    );

    // Center Song Info + Progress Bar + Attack Cutoff Marker
    ctx.textAlign = 'center';
    ctx.font = `800 12px ${FONT_UI}`;
    ctx.fillStyle = C.text;
    const starStr = snapshot.song.starRating !== undefined ? ` ★${snapshot.song.starRating.toFixed(2)}` : '';
    const titleStr = `${snapshot.song.title}${starStr} (${snapshot.song.bpm} BPM)`;
    ctx.fillText(titleStr, w / 2, 20);

    const barW = Math.min(310, w * 0.30);
    const barX = (w - barW) / 2;
    const barY = 27;
    const progress = Math.max(0, Math.min(1, snapshot.timeMs / Math.max(1, snapshot.durationMs)));
    const cutoffFrac = Math.max(0, Math.min(1, snapshot.attackCutoffMs / Math.max(1, snapshot.durationMs)));

    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(barX, barY, barW, 5);
    ctx.fillStyle = snapshot.attacksLocked ? C.cutoff : C.volt;
    ctx.fillRect(barX, barY, barW * progress, 5);

    const cutoffX = barX + barW * cutoffFrac;
    ctx.fillStyle = C.cutoff;
    ctx.fillRect(cutoffX - 1, barY - 3, 2.5, 11);

    const timeLeftSec = Math.max(0, Math.ceil((snapshot.durationMs - snapshot.timeMs) / 1000));
    const cutoffLeftSec = Math.max(0, Math.ceil((snapshot.attackCutoffMs - snapshot.timeMs) / 1000));
    ctx.font = `600 9.5px ${FONT_MONO}`;
    ctx.fillStyle = snapshot.attacksLocked ? C.cutoff : C.muted;
    ctx.fillText(
      snapshot.attacksLocked
        ? t(opts.locale, 'hud_final_stretch')
        : t(opts.locale, 'hud_time_left', { sec: timeLeftSec, cut: cutoffLeftSec }),
      w / 2,
      48,
    );
  }

  private drawFactionCrest(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    isYou: boolean,
    factionCol: string,
    cutPx: number,
  ): void {
    const ctx = this.ctx;
    drawF1ArmorFrame(ctx, x, y, w, h, {
      accent: isYou ? C.volt : factionCol,
      border: isYou ? factionCol : 'rgba(148, 163, 184, 0.32)',
      fill: isYou
        ? (factionCol === C.red2P ? 'rgba(65, 16, 28, 0.90)' : 'rgba(10, 38, 58, 0.90)')
        : 'rgba(17, 23, 34, 0.88)',
      cutPx,
      reticles: false,
    });
    ctx.save();
    ctx.font = `800 11px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = factionCol;
    const maxLabel = label.length > 22 ? `${label.slice(0, 21)}…` : label;
    ctx.fillText(maxLabel, x + 10, y + 16);

    if (isYou) {
      const bw = 42;
      ctx.fillStyle = C.volt;
      ctx.fillRect(x + w - bw - 10, y + 5, bw, 14);
      ctx.fillStyle = C.voltInk;
      ctx.font = `900 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText('YOU', x + w - bw / 2 - 10, y + 15.5);
    } else {
      ctx.font = `700 9.5px ${FONT_MONO}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = C.muted;
      ctx.fillText('RIVAL', x + w - 10, y + 15.5);
    }
    ctx.restore();
  }

  // ===========================================================================
  // SELECTABLE FALLBACK: V0 CLASSIC SINGLE-FOCUS ARENA (UPGRADED WITH F1 + N1)
  // ===========================================================================
  private renderV0ClassicArena(
    snapshot: MatchSnapshot,
    opts: RenderOptions,
    tuning: VisualTuningPrefs,
  ): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const youIdx = getPlayerIndexForSide(tuning.playerSide);
    const oppIdx = (1 - youIdx) as 0 | 1;
    const you = snapshot.players[youIdx];
    const opp = snapshot.players[oppIdx];
    const isLeftYou = tuning.playerSide === 'left';
    const youCol = isLeftYou ? C.blue1P : C.red2P;
    const oppCol = isLeftYou ? C.red2P : C.blue1P;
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
    const highwayW = Math.min(340, Math.floor(w * 0.30));
    const highwayX = Math.floor(w * 0.41 - highwayW / 2);
    const garbageW = 54;
    const garbageX = highwayX - garbageW - 14;
    const bankW = 74;
    const bankX = highwayX + highwayW + 14;

    // Left Stats Card (F1 Frame)
    const statsW = garbageX - 24;
    if (statsW >= 136) {
      drawF1ArmorFrame(ctx, 14, playTop + 6, statsW, 256, {
        accent: youCol,
        border: youCol,
        cutPx: chamfer.panelCutPx,
      });
      ctx.textAlign = 'left';
      ctx.font = `800 12px ${FONT_MONO}`;
      ctx.fillStyle = youCol;
      ctx.fillText(you.label.toUpperCase(), 26, playTop + 30);
      ctx.font = `900 26px ${FONT_MONO}`;
      ctx.fillStyle = C.text;
      ctx.fillText(`${you.score.matchScore.toFixed(2)}%`, 26, playTop + 62);
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = C.muted;
      ctx.fillText(t(opts.locale, 'hud_orig_chart', { val: you.score.chartScore.toFixed(2) }), 26, playTop + 86);
      ctx.fillStyle = you.score.junkLeakagePct > 0 ? C.red2P : '#4ade80';
      ctx.fillText(t(opts.locale, 'hud_junk_leak', { val: you.score.junkLeakagePct.toFixed(2) }), 26, playTop + 106);
      ctx.fillStyle = C.text;
      ctx.fillText(`COMBO ${you.chartCombo}  |  ⚡${you.combatStreak}`, 26, playTop + 136);
      ctx.fillStyle = C.muted;
      ctx.fillText(
        t(opts.locale, 'hud_local_nps', { merged: you.localMergedNPS, base: you.localOriginalNPS }),
        26,
        playTop + 162,
      );
      ctx.fillStyle = C.junk;
      ctx.fillText(
        t(opts.locale, 'hud_junk_cleared', {
          cleared: you.score.junkPerfect + you.score.junkGreat,
          total: you.score.junkReceived,
        }),
        26,
        playTop + 184,
      );
      ctx.fillStyle = C.muted;
      ctx.fillText(
        t(opts.locale, 'hud_ap_sent_cancel', {
          sent: you.telemetry.totalAPSent,
          canceled: you.telemetry.totalAPCanceled,
        }),
        26,
        playTop + 206,
      );
    }

    // Incoming Queue (F1 Frame)
    drawF1ArmorFrame(ctx, garbageX, playTop + 6, garbageW, playH - 12, {
      accent: C.junk,
      border: you.pendingIncomingTotal > 0 ? C.junk : C.border,
      cutPx: Math.round(chamfer.panelCutPx * 0.7),
      reticles: false,
    });
    ctx.textAlign = 'center';
    ctx.font = `700 9px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.fillText('IN', garbageX + garbageW / 2, playTop + 24);
    ctx.font = `900 16px ${FONT_MONO}`;
    ctx.fillStyle = you.pendingIncomingTotal > 0 ? C.junk : C.muted;
    ctx.fillText(String(you.pendingIncomingTotal), garbageX + garbageW / 2, playTop + 42);
    let cy = playTop + playH - 14;
    const pxPerAP = (playH - 68) / 20;
    for (const pkt of you.incomingQueue.slice().sort((a, b) => a.settleAtMs - b.settleAtMs)) {
      const sh = Math.max(14, Math.min(cy - (playTop + 50), pkt.remainingAmount * pxPerAP - 3));
      if (sh < 8) break;
      const ty = cy - sh;
      const remMs = Math.max(0, pkt.settleAtMs - snapshot.timeMs);
      ctx.fillStyle = remMs < 850 ? '#dc2626' : C.junk;
      ctx.fillRect(garbageX + 6, ty, garbageW - 12, sh);
      ctx.fillStyle = '#fff';
      ctx.font = `700 9.5px ${FONT_MONO}`;
      ctx.fillText(`${pkt.remainingAmount}AP`, garbageX + garbageW / 2, ty + sh / 2 + 3);
      cy = ty - 4;
    }

    // Primary Highway
    this.drawHighway(you, highwayX, playTop, highwayW, playH, snapshot, opts, tuning, {
      isPrimary: true,
      isMini: false,
      factionCol: youCol,
    });

    // AP Bank (F1 Frame + Slanted Cells)
    const tier: BurstTier = you.attackBank >= 11 ? 'overdrive' : you.attackBank >= 6 ? 'assault' : 'skirmish';
    drawF1ArmorFrame(ctx, bankX, playTop + 6, bankW, playH - 12, {
      accent: TIER_COLORS[tier],
      border: (you.canFireOffensive || you.canFireDefensive) ? TIER_COLORS[tier] : C.border,
      cutPx: Math.round(chamfer.panelCutPx * 0.7),
      reticles: false,
    });
    ctx.textAlign = 'center';
    ctx.font = `700 9px ${FONT_MONO}`;
    ctx.fillStyle = C.muted;
    ctx.fillText('AP', bankX + bankW / 2, playTop + 24);
    ctx.font = `900 18px ${FONT_MONO}`;
    ctx.fillStyle = TIER_COLORS[tier];
    ctx.fillText(String(you.attackBank), bankX + bankW / 2, playTop + 44);
    drawF1SlantedGaugeCells(
      ctx,
      bankX + 12,
      playTop + 56,
      bankW - 24,
      playH - 114,
      you.attackBank,
      you.maxBank,
      youCol,
      1,
      chamfer.cutScale,
    );

    // Opponent Mini-Zone
    const oppAreaX = bankX + bankW + 22;
    const oppAreaW = w - oppAreaX - 16;
    if (oppAreaW >= 180) {
      drawF1ArmorFrame(ctx, oppAreaX, playTop + 6, oppAreaW, playH - 12, {
        accent: oppCol,
        border: oppCol,
        cutPx: chamfer.panelCutPx,
      });
      ctx.textAlign = 'left';
      ctx.font = `800 12px ${FONT_MONO}`;
      ctx.fillStyle = oppCol;
      ctx.fillText(opp.label.toUpperCase(), oppAreaX + 14, playTop + 28);
      ctx.textAlign = 'right';
      ctx.fillStyle = C.text;
      ctx.fillText(`${opp.score.matchScore.toFixed(2)}%`, oppAreaX + oppAreaW - 14, playTop + 28);

      const miniW = Math.min(200, oppAreaW - 28);
      const miniX = oppAreaX + Math.floor((oppAreaW - miniW) / 2);
      this.drawHighway(opp, miniX, playTop + 42, miniW, playH - 64, snapshot, opts, tuning, {
        isPrimary: false,
        isMini: true,
        factionCol: oppCol,
      });
    }

    this.combatImpact.renderProjectilesAndImpacts(
      ctx,
      snapshot,
      {
        leftAttachX: highwayX + highwayW,
        rightAttachX: oppAreaX,
        towerCenterX: (highwayX + highwayW + oppAreaX) / 2,
        midY: playTop + playH * 0.48,
        leftInY: playTop + 34,
        rightInY: playTop + 34,
        playTop,
        playH,
      },
      opts.locale,
    );
    if (snapshot.timeMs < 0) {
      this.drawCountdownOverlay(snapshot, highwayX, playTop, highwayW, playH, opts, youCol);
    }
    ctx.restore();
  }

  // ===========================================================================
  // SHARED ATOMIC 4K HIGHWAY RENDERER (N1 PRISM CRYSTAL / CLASSIC BAR)
  // ===========================================================================
  private drawHighway(
    p: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    h: number,
    snapshot: MatchSnapshot,
    opts: RenderOptions,
    tuning: VisualTuningPrefs,
    cfg: { isPrimary: boolean; isMini: boolean; factionCol: string },
  ): void {
    const ctx = this.ctx;
    const laneW = w / 4;
    const rate = snapshot.playbackRate ?? 1;
    const judgeY = opts.upscroll ? y + Math.round(h * 0.16) : y + Math.round(h * 0.84);
    const travelDist = opts.upscroll ? y + h - judgeY : judgeY - y;
    const pxPerMs = travelDist / (opts.scrollApproachMs * rate);

    const timeToY = (tMs: number) => {
      const dt = tMs - snapshot.timeMs;
      return opts.upscroll ? judgeY + dt * pxPerMs : judgeY - dt * pxPerMs;
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // High-contrast dark interior protecting note visibility against peripheral Red/Blue wash
    ctx.fillStyle = `rgba(5, 7, 10, ${tuning.highwayDimAlpha.toFixed(2)})`;
    ctx.fillRect(x, y, w, h);

    // Subtle top/bottom faction lip glow
    const rgb = cfg.factionCol === C.red2P ? C.red2PLightRgb : C.blue1PLightRgb;
    const lipAlpha = cfg.isPrimary ? 0.16 : 0.08;
    const lipG = ctx.createLinearGradient(x, y, x, y + h);
    lipG.addColorStop(0, `rgba(${rgb}, ${lipAlpha})`);
    lipG.addColorStop(0.18, 'rgba(0, 0, 0, 0)');
    lipG.addColorStop(0.82, 'rgba(0, 0, 0, 0)');
    lipG.addColorStop(1, `rgba(${rgb}, ${lipAlpha * 1.1})`);
    ctx.fillStyle = lipG;
    ctx.fillRect(x, y, w, h);

    // Top hazard glow when player has active or imminent Junk
    if (p.activeJunkCount > 0 || p.pendingIncomingTotal > 0) {
      const topGrad = ctx.createLinearGradient(x, y, x, y + 60);
      topGrad.addColorStop(0, p.activeJunkCount > 0 ? 'rgba(255, 122, 26, 0.28)' : 'rgba(255, 122, 26, 0.12)');
      topGrad.addColorStop(1, 'rgba(255, 122, 26, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(x, y, w, 60);
    }

    const isEnhanced = opts.hitEffectStyle === 'enhanced';
    if (isEnhanced) {
      this.hitEffects.ingest(p.playerIndex, p.recentPopups, snapshot.timeMs, !cfg.isPrimary);
    }

    // Active key press beams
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

    // Lane dividers
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let l = 1; l < 4; l++) {
      ctx.beginPath();
      ctx.moveTo(x + l * laneW, y);
      ctx.lineTo(x + l * laneW, y + h);
      ctx.stroke();
    }

    // Multi-BPM Beat & Bar grid lines
    const minVisibleMs = snapshot.timeMs - 200 * rate;
    const maxVisibleMs = snapshot.timeMs + (opts.scrollApproachMs + 200) * rate;
    if (snapshot.beatTimesMs && snapshot.beatTimesMs.length > 0) {
      const beats = snapshot.beatTimesMs;
      const bars = new Set(snapshot.barTimesMs ?? []);
      let lo = 0;
      let hi = beats.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (beats[mid] < minVisibleMs) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < beats.length; i++) {
        const bt = beats[i];
        if (bt > maxVisibleMs) break;
        const by = timeToY(bt);
        if (by < y || by > y + h) continue;
        const isBar = bars.has(bt);
        ctx.strokeStyle = isBar ? 'rgba(148, 163, 184, 0.24)' : 'rgba(148, 163, 184, 0.08)';
        ctx.lineWidth = isBar ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x, by);
        ctx.lineTo(x + w, by);
        ctx.stroke();
      }
    }

    const noteH = cfg.isMini ? 9 : 16;

    // Atomic Receptors (N1 chamfered [ ━ ] or Classic bar)
    drawAtomicReceptors(
      ctx,
      tuning.noteSkin,
      x,
      laneW,
      judgeY,
      noteH,
      p.heldLanes,
      cfg.factionCol,
      cfg.isMini,
      opts.upscroll,
      cfg.isPrimary,
      4,
      opts.keyLabels,
    );

    // Draw Holds first, then Note Heads (Atomic Painters)
    const holdingLanes: ('original' | 'junk' | null)[] = [null, null, null, null];
    for (const st of p.activeNotes) {
      if (st.isHolding) holdingLanes[st.note.lane] = st.note.source;
      this.drawAtomicRuntimeNote(
        st,
        x,
        laneW,
        noteH,
        y,
        y + h,
        judgeY,
        timeToY,
        cfg.isMini,
        snapshot.timeMs,
        opts.upscroll,
        tuning.noteSkin,
      );
    }

    // Enhanced receptor burst, hold aura & micro-sparks
    if (isEnhanced) {
      this.hitEffects.renderReceptorEffects(
        ctx,
        p.playerIndex,
        x,
        laneW,
        judgeY,
        noteH,
        p.heldLanes,
        holdingLanes,
        snapshot.timeMs,
        !cfg.isPrimary,
      );
    }

    // Judgement Popup + Combo
    if (p.lastPopup && (snapshot.timeMs - p.lastPopup.timeMs) / rate < 580) {
      const age = Math.max(0, (snapshot.timeMs - p.lastPopup.timeMs) / rate);
      const alpha = Math.max(0, 1 - age / 580);
      const meta = JUDGEMENT_LABELS[p.lastPopup.judgement];
      const textColor = p.lastPopup.source === 'junk' && p.lastPopup.judgement !== 'miss'
        ? C.junk
        : meta.color;
      const label = p.lastPopup.holdEvent === 'hold_break'
        ? 'HOLD MISS'
        : p.lastPopup.source === 'junk' && p.lastPopup.judgement !== 'miss'
        ? `JUNK ${meta.text}`
        : meta.text;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      const popX = x + w / 2;
      const popY = (opts.upscroll ? y + h * 0.56 : y + h * 0.43) - age * 0.02;

      if (isEnhanced && cfg.isPrimary) {
        const scale = age < 80 ? 1.22 - 0.22 * (age / 80) : 1.0;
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
        ctx.font = `900 28px ${FONT_MONO}`;
        ctx.fillStyle = C.text;
        ctx.fillText(String(p.chartCombo), popX, popY + 32);
      }

      if (
        cfg.isPrimary &&
        opts.showHitErrorMs &&
        p.lastPopup.hitErrorMs !== null &&
        p.lastPopup.judgement !== 'miss'
      ) {
        const sign = p.lastPopup.hitErrorMs >= 0 ? '+' : '';
        ctx.font = `700 11px ${FONT_MONO}`;
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(`${sign}${Math.round(p.lastPopup.hitErrorMs)}ms`, popX, popY + (p.chartCombo > 1 ? 48 : 18));
      }
      ctx.restore();
    }

    // Enhanced Early/Late Hit-Error Timing Bar on Primary YOU Highway
    if (isEnhanced && cfg.isPrimary) {
      this.hitEffects.renderTimingBar(
        ctx,
        x + w / 2,
        opts.upscroll ? y + h * 0.68 : y + h * 0.57,
        Math.min(180, w * 0.58),
        snapshot.timeMs,
        opts.locale,
        snapshot.timing,
      );
    }

    ctx.restore();

    // F1 Outer Armor Border + Side Mechanical Clamps (tinted 1P Blue or 2P Red)
    ctx.save();
    ctx.strokeStyle = cfg.isPrimary
      ? cfg.factionCol
      : (cfg.factionCol === C.red2P ? 'rgba(255, 51, 85, 0.52)' : 'rgba(56, 189, 248, 0.52)');
    ctx.lineWidth = cfg.isPrimary ? 2.2 : 1.4;
    ctx.strokeRect(x, y, w, h);
    if (cfg.isPrimary) {
      ctx.fillStyle = cfg.factionCol;
      for (const py of [y + 26, y + h / 2, y + h - 26]) {
        ctx.fillRect(x - 4.5, py - 7, 4.5, 14);
        ctx.fillRect(x + w, py - 7, 4.5, 14);
      }
    }
    ctx.restore();
  }

  private drawAtomicRuntimeNote(
    st: NoteRuntimeState,
    highwayX: number,
    laneW: number,
    noteH: number,
    clipTop: number,
    clipBottom: number,
    judgeY: number,
    timeToY: (t: number) => number,
    isMini: boolean,
    songTimeMs: number,
    upscroll: boolean,
    skin: VisualTuningPrefs['noteSkin'],
  ): void {
    const ctx = this.ctx;
    const note = st.note;
    const pad = isMini ? 2 : 5;
    const nx = highwayX + note.lane * laneW + pad;
    const nw = laneW - pad * 2;
    const isJunk = note.source === 'junk';
    const isOuter = note.lane === 0 || note.lane === 3;
    const isOverhold = Boolean(st.isHolding && note.endMs !== null && songTimeMs > note.endMs);

    if (note.kind === 'hold' && note.endMs !== null) {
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
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = isMini ? 1 : 2;
      ctx.fillRect(nx, ny - noteH / 2, nw, noteH);
      ctx.strokeRect(nx, ny - noteH / 2, nw, noteH);
      ctx.restore();
    } else {
      drawAtomicNoteHead(ctx, skin, nx, ny, nw, noteH, isOuter, isJunk, isMini);
    }
  }

  private drawCountdownOverlay(
    snapshot: MatchSnapshot,
    highwayX: number,
    playTop: number,
    highwayW: number,
    playH: number,
    opts: RenderOptions,
    factionCol: string,
  ): void {
    const ctx = this.ctx;
    const sec = Math.ceil(Math.abs(snapshot.timeMs) / 1000);
    ctx.save();
    ctx.fillStyle = 'rgba(8, 11, 15, 0.62)';
    ctx.fillRect(highwayX, playTop, highwayW, playH);
    ctx.textAlign = 'center';
    ctx.font = `800 16px ${FONT_UI}`;
    ctx.fillStyle = C.text;
    ctx.fillText(
      `${snapshot.song.title} — ${snapshot.song.bpm} BPM`,
      highwayX + highwayW / 2,
      playTop + playH * 0.28,
    );
    if (opts.matchBanner) {
      ctx.font = `700 11px ${FONT_MONO}`;
      ctx.fillStyle = C.volt;
      ctx.fillText(opts.matchBanner, highwayX + highwayW / 2, playTop + playH * 0.34);
    }
    ctx.font = `900 58px ${FONT_MONO}`;
    ctx.fillStyle = factionCol;
    ctx.fillText(sec > 0 ? String(sec) : 'GO!', highwayX + highwayW / 2, playTop + playH * 0.48);
    ctx.font = `700 12px ${FONT_MONO}`;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      t(opts.locale, 'hud_countdown_hint', {
        lanes: (opts.keyLabels ?? ['D', 'F', 'J', 'K']).join('  '),
        fire: opts.fireKeyLabel ?? 'SPACE',
      }),
      highwayX + highwayW / 2,
      playTop + playH * 0.56,
    );
    ctx.restore();
  }
}
