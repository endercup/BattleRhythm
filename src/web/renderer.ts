import type {
  AttackPacket,
  BurstTier,
  JudgementTier,
  MatchSnapshot,
  NoteRuntimeState,
  PlayerStateSnapshot,
} from '../core/types.ts';
import { type HitEffectStyle, HitEffectsManager } from './hit_effects.ts';
import { type Locale, t } from './i18n.ts';

export interface RenderOptions {
  scrollApproachMs: number;
  upscroll: boolean;
  showHitErrorMs: boolean;
  matchBanner?: string;
  locale: Locale;
  hitEffectStyle: HitEffectStyle;
  backgroundImage?: HTMLImageElement | null;
}

const JUDGEMENT_LABELS: Record<JudgementTier, { text: string; color: string }> = {
  purePerfect: { text: 'PURE PERFECT', color: '#38bdf8' },
  perfect: { text: 'PERFECT', color: '#fbbf24' },
  great: { text: 'GREAT', color: '#4ade80' },
  good: { text: 'GOOD', color: '#60a5fa' },
  meh: { text: 'BAD', color: '#c084fc' },
  miss: { text: 'MISS', color: '#f43f5e' },
};

const TIER_COLORS: Record<BurstTier, string> = {
  skirmish: '#fbbf24',
  assault: '#fb923c',
  overdrive: '#f43f5e',
};

const KEY_LABELS = ['D', 'F', 'J', 'K'];

/**
 * High-clarity 60fps+ Canvas 2D Battle Renderer.
 * Renders P1 full 4K Mania Highway, Incoming Garbage Queue, Attack Bank Gauge,
 * Beat-Grid bar lines, Opponent Live Mini-Highway, and combat animations.
 */
export class BattleRenderer {
  private ctx: CanvasRenderingContext2D;
  private width = 1200;
  private height = 740;
  private hitEffects = new HitEffectsManager();

  constructor(private readonly canvas: HTMLCanvasElement) {
    const c = canvas.getContext('2d');
    if (!c) throw new Error('2D Canvas context unavailable');
    this.ctx = c;
    this.resize();
  }

  resetEffects(): void {
    this.hitEffects.reset();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(640, Math.floor(rect.width || 1160));
    const h = Math.max(520, Math.floor(rect.height || 720));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    this.width = w;
    this.height = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  render(snapshot: MatchSnapshot, opts: RenderOptions): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    // Background
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    if (opts.backgroundImage && opts.backgroundImage.complete && opts.backgroundImage.naturalWidth > 0) {
      const iw = opts.backgroundImage.naturalWidth;
      const ih = opts.backgroundImage.naturalHeight;
      const scale = Math.max(w / iw, h / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.drawImage(opts.backgroundImage, (w - dw) / 2, (h - dh) / 2, dw, dh);
      ctx.restore();
      ctx.fillStyle = 'rgba(9, 13, 22, 0.68)';
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle radial ambient glow
    const bgGrad = ctx.createRadialGradient(w * 0.42, h * 0.45, 40, w * 0.42, h * 0.45, w * 0.65);
    bgGrad.addColorStop(0, 'rgba(30, 58, 138, 0.14)');
    bgGrad.addColorStop(1, 'rgba(9, 13, 22, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Top Header Bar (Song progress, cutoff, live score race)
    this.drawTopBar(snapshot, w, opts.locale);

    const p1 = snapshot.players[0];
    const p2 = snapshot.players[1];

    // Layout geometry
    const playTop = 76;
    const playBottom = h - 24;
    const playH = playBottom - playTop;

    const highwayW = Math.min(352, Math.floor(w * 0.31));
    const highwayX = Math.floor(w * 0.41 - highwayW / 2);

    const garbageW = 54;
    const garbageX = highwayX - garbageW - 18;

    const bankW = 78;
    const bankX = highwayX + highwayW + 18;

    // Draw P1 Left Stats Column (only when viewport provides non-overlapping space)
    const statsW = garbageX - 28;
    if (statsW >= 130) {
      this.drawPlayerScoreCard(p1, 18, playTop + 12, statsW, snapshot, opts.locale);
    }

    // Draw P1 Garbage Bar
    this.drawGarbageBar(p1, garbageX, playTop + 8, garbageW, playH - 16, snapshot.timeMs, opts.locale);

    // Draw P1 4K Highway
    this.drawHighway(p1, highwayX, playTop, highwayW, playH, snapshot, opts, false);

    // Draw P1 Attack Bank Gauge
    this.drawAttackBankGauge(p1, bankX, playTop + 8, bankW, playH - 16, snapshot, opts.locale);

    // Draw Opponent Panel & Mini-Highway on Right
    const oppAreaX = bankX + bankW + 34;
    const oppAreaW = w - oppAreaX - 18;
    if (oppAreaW >= 210) {
      this.drawOpponentZone(p2, oppAreaX, playTop, oppAreaW, playH, snapshot, opts);
    }

    // Combat effects (attack beams & cancel flashes)
    this.drawCombatEffects(snapshot, highwayX, highwayW, oppAreaX, oppAreaW, playTop + playH * 0.48, opts.locale);

    // Countdown overlay before 0ms
    if (snapshot.timeMs < 0) {
      const sec = Math.ceil(Math.abs(snapshot.timeMs) / 1000);
      ctx.save();
      ctx.fillStyle = 'rgba(9, 13, 22, 0.56)';
      ctx.fillRect(highwayX, playTop, highwayW, playH);
      ctx.textAlign = 'center';
      ctx.font = '800 18px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(
        `${snapshot.song.title} — ${snapshot.song.bpm} BPM`,
        highwayX + highwayW / 2,
        playTop + playH * 0.28,
      );
      if (opts.matchBanner) {
        ctx.font = '700 11px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#fbbf24';
        ctx.fillText(opts.matchBanner, highwayX + highwayW / 2, playTop + playH * 0.33);
      }
      ctx.font = '800 56px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(sec > 0 ? String(sec) : 'GO!', highwayX + highwayW / 2, playTop + playH * 0.46);
      ctx.font = '600 13px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(t(opts.locale, 'hud_countdown_hint'), highwayX + highwayW / 2, playTop + playH * 0.54);
      ctx.restore();
    }
  }

  private drawTopBar(snapshot: MatchSnapshot, w: number, locale: Locale): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, 66);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.fillRect(0, 65, w, 1);

    // Progress bar geometry (used to bound left title/subtitle maxWidth)
    const barX = Math.floor(w * 0.27);
    const barW = Math.floor(w * 0.46);
    const leftMaxW = Math.max(120, barX - 30);

    // Song title & BPM
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(snapshot.song.title, 18, 25, leftMaxW);

    const diffLabel = t(locale, `diff_${snapshot.song.difficulty}` as const);
    const odVal = snapshot.timing?.overallDifficulty ?? snapshot.song.overallDifficulty ?? 8;
    const starTag = `★ ${snapshot.song.starRating.toFixed(2)} • OD ${odVal.toFixed(1)}`;
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.fillStyle = snapshot.song.accentColor || '#94a3b8';
    const starW = ctx.measureText(starTag).width;
    ctx.fillText(starTag, 18, 44, leftMaxW);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      ` • ${snapshot.song.bpm} BPM • ${snapshot.song.versionName ?? diffLabel} • ${snapshot.song.subtitle}`,
      18 + starW,
      44,
      Math.max(60, leftMaxW - starW),
    );

    // Progress bar with attack cutoff marker
    const barY = 18;
    const barH = 10;

    ctx.fillStyle = '#1e293b';
    this.roundRect(barX, barY, barW, barH, 5, true);

    const prog = Math.max(0, Math.min(1, snapshot.timeMs / Math.max(1, snapshot.durationMs)));
    ctx.fillStyle = snapshot.attacksLocked ? '#f43f5e' : '#38bdf8';
    if (prog > 0) {
      this.roundRect(barX, barY, Math.max(6, barW * prog), barH, 5, true);
    }

    const cutoffFrac = Math.max(0, Math.min(1, snapshot.attackCutoffMs / Math.max(1, snapshot.durationMs)));
    const cutoffX = barX + barW * cutoffFrac;
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(cutoffX - 1, barY - 3, 2, barH + 6);

    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (snapshot.attacksLocked) {
      ctx.fillStyle = '#fb7185';
      ctx.fillText(t(locale, 'hud_final_stretch'), barX + barW / 2, 46);
    } else {
      const remSec = Math.max(0, Math.ceil((snapshot.durationMs - snapshot.timeMs) / 1000));
      const cutSec = Math.max(0, Math.ceil((snapshot.attackCutoffMs - snapshot.timeMs) / 1000));
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(t(locale, 'hud_time_left', { sec: remSec, cut: cutSec }), barX + barW / 2, 46);
    }

    // Live Match Score vs Pill on right
    const p1Score = snapshot.players[0].score.matchScore;
    const p2Score = snapshot.players[1].score.matchScore;
    ctx.textAlign = 'right';
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillStyle = p1Score >= p2Score ? '#38bdf8' : '#cbd5e1';
    ctx.fillText(`${p1Score.toFixed(2)}%`, w - 130, 29);
    ctx.fillStyle = '#64748b';
    ctx.fillText(t(locale, 'hud_vs'), w - 98, 29);
    ctx.fillStyle = p2Score > p1Score ? '#f43f5e' : '#cbd5e1';
    ctx.fillText(`${p2Score.toFixed(2)}%`, w - 18, 29);

    ctx.font = '500 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(t(locale, 'hud_match_score'), w - 18, 47);
  }

  private drawPlayerScoreCard(
    p: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    snapshot: MatchSnapshot,
    locale: Locale,
  ): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    this.roundRect(x, y, w, 290, 10, true, true);

    ctx.textAlign = 'left';
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(p.label.toUpperCase(), x + 14, y + 26);

    ctx.font = '800 28px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${p.score.matchScore.toFixed(2)}%`, x + 14, y + 60);

    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(t(locale, 'hud_orig_chart', { val: p.score.chartScore.toFixed(2) }), x + 14, y + 84);
    ctx.fillStyle = p.score.junkLeakagePct > 0 ? '#fb7185' : '#4ade80';
    ctx.fillText(t(locale, 'hud_junk_leak', { val: p.score.junkLeakagePct.toFixed(2) }), x + 14, y + 104);

    // Chart Combo vs Combat Streak
    ctx.fillStyle = 'rgba(30, 41, 59, 0.75)';
    this.roundRect(x + 12, y + 120, w - 24, 62, 8, true);
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(t(locale, 'hud_chart_combo'), x + 22, y + 140);
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(String(p.chartCombo), x + 22, y + 168);

    ctx.textAlign = 'right';
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(t(locale, 'hud_streak'), x + w - 22, y + 140);
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.fillText(String(p.combatStreak), x + w - 22, y + 168);

    // Local NPS & Junk stats
    ctx.textAlign = 'left';
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(
      t(locale, 'hud_local_nps', { merged: p.localMergedNPS, base: p.localOriginalNPS }),
      x + 14,
      y + 208,
    );
    ctx.fillStyle = '#fb923c';
    ctx.fillText(
      t(locale, 'hud_junk_cleared', {
        cleared: p.score.junkPerfect + p.score.junkGreat,
        total: p.score.junkReceived,
      }),
      x + 14,
      y + 228,
    );
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      t(locale, 'hud_ap_sent_cancel', {
        sent: p.telemetry.totalAPSent,
        canceled: p.telemetry.totalAPCanceled,
      }),
      x + 14,
      y + 248,
    );

    const timeMs = snapshot.timeMs;
    if (p.activeJunkCount > 0 && timeMs > 0) {
      ctx.fillStyle = '#fb923c';
      ctx.font = '700 12px Inter, system-ui, sans-serif';
      ctx.fillText(t(locale, 'hud_junk_active', { count: p.activeJunkCount }), x + 14, y + 272);
    }
  }

  private drawGarbageBar(
    p: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    h: number,
    timeMs: number,
    locale: Locale,
  ): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = p.pendingIncomingTotal > 0 ? 'rgba(249, 115, 22, 0.7)' : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.5;
    this.roundRect(x, y, w, h, 8, true, true);

    ctx.textAlign = 'center';
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(t(locale, 'hud_incoming'), x + w / 2, y + 16);

    ctx.font = '800 16px Inter, system-ui, sans-serif';
    ctx.fillStyle = p.pendingIncomingTotal > 0 ? '#fb923c' : '#475569';
    ctx.fillText(String(p.pendingIncomingTotal), x + w / 2, y + 34);

    // Draw individual queued packets from bottom up sorted by soonest settleAtMs
    const barBottom = y + h - 10;
    const usableH = h - 54;
    const maxDisplayAP = 20;
    const pxPerAP = usableH / maxDisplayAP;
    let cursorY = barBottom;

    const packets = p.incomingQueue
      .slice()
      .sort((a: AttackPacket, b: AttackPacket) => a.settleAtMs - b.settleAtMs);

    for (const pkt of packets) {
      const segH = Math.max(14, Math.min(cursorY - (y + 44), pkt.remainingAmount * pxPerAP - 3));
      if (segH < 8) break;
      const topY = cursorY - segH;
      const remMs = Math.max(0, pkt.settleAtMs - timeMs);
      const urgent = remMs < 850;
      const flash = urgent && Math.floor(timeMs / 110) % 2 === 0;

      ctx.fillStyle = flash ? '#ef4444' : urgent ? '#dc2626' : '#f97316';
      this.roundRect(x + 6, topY, w - 12, segH, 4, true);

      ctx.fillStyle = '#fff';
      ctx.font = '700 10px Inter, system-ui, sans-serif';
      if (segH >= 22) {
        ctx.fillText(`${pkt.remainingAmount}AP`, x + w / 2, topY + segH / 2 - 1);
        ctx.font = '600 9px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#fef3c7';
        ctx.fillText(`${(remMs / 1000).toFixed(1)}s`, x + w / 2, topY + segH / 2 + 10);
      } else {
        ctx.fillText(`${pkt.remainingAmount}`, x + w / 2, topY + segH / 2 + 3);
      }

      cursorY = topY - 4;
    }
  }

  private drawAttackBankGauge(
    p: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    h: number,
    snapshot: MatchSnapshot,
    locale: Locale,
  ): void {
    const ctx = this.ctx;
    const tier =
      p.attackBank <= 5 ? 'skirmish' : p.attackBank <= 10 ? 'assault' : 'overdrive';
    const ready = p.canFireOffensive || p.canFireDefensive;

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = ready ? TIER_COLORS[tier] : 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = ready ? 2 : 1.5;
    this.roundRect(x, y, w, h, 8, true, true);

    ctx.textAlign = 'center';
    ctx.font = '700 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(t(locale, 'hud_attack_ap'), x + w / 2, y + 16);

    ctx.font = '800 22px Inter, system-ui, sans-serif';
    ctx.fillStyle = ready ? TIER_COLORS[tier] : '#cbd5e1';
    ctx.fillText(`${p.attackBank}`, x + w / 2, y + 40);

    // Segmented AP bar
    const segBottom = y + h - 62;
    const segTop = y + 54;
    const segTotalH = segBottom - segTop;
    const stepH = segTotalH / p.maxBank;

    for (let i = 0; i < p.maxBank; i++) {
      const sy = segBottom - (i + 1) * stepH + 2;
      const sh = Math.max(4, stepH - 3);
      if (i < p.attackBank) {
        ctx.fillStyle = i >= 10 ? '#f43f5e' : i >= 5 ? '#fb923c' : '#38bdf8';
      } else {
        ctx.fillStyle = '#1e293b';
      }
      this.roundRect(x + 10, sy, w - 20, sh, 2, true);
    }

    // Fractional charge bar below bank
    const fracY = segBottom + 8;
    ctx.fillStyle = '#1e293b';
    this.roundRect(x + 10, fracY, w - 20, 8, 4, true);
    if (p.attackCharge > 0) {
      ctx.fillStyle = '#22d3ee';
      this.roundRect(x + 10, fracY, Math.max(4, (w - 20) * p.attackCharge), 8, 4, true);
    }

    // Action hint
    ctx.font = '800 10px Inter, system-ui, sans-serif';
    if (snapshot.attacksLocked) {
      ctx.fillStyle = '#64748b';
      ctx.fillText(t(locale, 'hud_locked'), x + w / 2, y + h - 18);
    } else if (p.canFireDefensive) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('SPACE', x + w / 2, y + h - 26);
      ctx.fillText(t(locale, 'hud_space_cancel'), x + w / 2, y + h - 13);
    } else if (p.canFireOffensive) {
      ctx.fillStyle = TIER_COLORS[tier];
      ctx.fillText(t(locale, `hud_tier_${tier}` as const), x + w / 2, y + h - 26);
      ctx.fillText(t(locale, 'hud_space_key'), x + w / 2, y + h - 13);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillText(t(locale, 'hud_build_ap'), x + w / 2, y + h - 18);
    }
  }

  private drawHighway(
    p: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    h: number,
    snapshot: MatchSnapshot,
    opts: RenderOptions,
    isMini: boolean,
  ): void {
    const ctx = this.ctx;
    const laneW = w / 4;
    const judgeY = opts.upscroll ? y + Math.round(h * 0.14) : y + Math.round(h * 0.86);
    const travelDist = opts.upscroll ? y + h - judgeY : judgeY - y;
    const pxPerMs = travelDist / opts.scrollApproachMs;

    const timeToY = (tMs: number) => {
      const dt = tMs - snapshot.timeMs;
      return opts.upscroll ? judgeY + dt * pxPerMs : judgeY - dt * pxPerMs;
    };

    // Highway container
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    ctx.fillStyle = isMini ? 'rgba(15, 23, 42, 0.92)' : '#0b1120';
    ctx.fillRect(x, y, w, h);

    // Top hazard glow if player has active or imminent Junk
    if (p.activeJunkCount > 0 || p.pendingIncomingTotal > 0) {
      const topGrad = ctx.createLinearGradient(x, y, x, y + 60);
      topGrad.addColorStop(0, p.activeJunkCount > 0 ? 'rgba(249, 115, 22, 0.25)' : 'rgba(249, 115, 22, 0.10)');
      topGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(x, y, w, 60);
    }

    const isEnhanced = opts.hitEffectStyle === 'enhanced';
    if (isEnhanced) {
      this.hitEffects.ingest(p.playerIndex, p.recentPopups, snapshot.timeMs, isMini);
    }

    // Key press beams
    for (let lane = 0; lane < 4; lane++) {
      if (p.heldLanes[lane]) {
        const lx = x + lane * laneW;
        const beamGrad = ctx.createLinearGradient(lx, y, lx, judgeY);
        const isOuter = lane === 0 || lane === 3;
        beamGrad.addColorStop(0, 'rgba(56, 189, 248, 0.0)');
        if (isEnhanced) {
          beamGrad.addColorStop(
            1,
            isOuter ? 'rgba(248, 250, 252, 0.25)' : 'rgba(56, 189, 248, 0.28)',
          );
        } else {
          beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0.22)');
        }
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

    // Beat lines (uses exact multi-BPM grid from snapshot when available)
    const minVisibleMs = snapshot.timeMs - 200;
    const maxVisibleMs = snapshot.timeMs + opts.scrollApproachMs + 200;

    if (snapshot.beatTimesMs && snapshot.beatTimesMs.length > 0) {
      const beats = snapshot.beatTimesMs;
      const bars = new Set(snapshot.barTimesMs ?? []);
      // Binary search first visible beat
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
    } else {
      const beatMs = 60000 / snapshot.song.bpm;
      const firstNoteMs = snapshot.song.notes[0]?.timeMs ?? 2000;
      const startBeat = Math.floor((minVisibleMs - firstNoteMs) / beatMs);
      const endBeat = Math.ceil((maxVisibleMs - firstNoteMs) / beatMs);
      for (let b = startBeat; b <= endBeat; b++) {
        const bt = firstNoteMs + b * beatMs;
        const by = timeToY(bt);
        if (by < y || by > y + h) continue;
        const isBar = ((b % 4) + 4) % 4 === 0;
        ctx.strokeStyle = isBar ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.07)';
        ctx.lineWidth = isBar ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x, by);
        ctx.lineTo(x + w, by);
        ctx.stroke();
      }
    }

    // Judgement line & receptors
    ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
    ctx.fillRect(x, judgeY - 2, w, 4);

    const noteH = isMini ? 9 : 16;
    for (let lane = 0; lane < 4; lane++) {
      const rx = x + lane * laneW + 4;
      const rw = laneW - 8;
      ctx.fillStyle = p.heldLanes[lane] ? 'rgba(56, 189, 248, 0.5)' : 'rgba(30, 41, 59, 0.75)';
      ctx.strokeStyle = p.heldLanes[lane] ? '#38bdf8' : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 2;
      this.roundRect(rx, judgeY - noteH / 2, rw, noteH, 4, true, true);

      if (!isMini) {
        ctx.font = '700 13px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = p.heldLanes[lane] ? '#38bdf8' : '#64748b';
        ctx.fillText(KEY_LABELS[lane], x + lane * laneW + laneW / 2, judgeY + (opts.upscroll ? -18 : 30));
      }
    }

    // Notes (Original vs Junk)
    const holdingLanes: ('original' | 'junk' | null)[] = [null, null, null, null];
    for (const st of p.activeNotes) {
      if (st.isHolding) holdingLanes[st.note.lane] = st.note.source;
      this.drawNote(
        st,
        x,
        laneW,
        noteH,
        y,
        y + h,
        judgeY,
        timeToY,
        isMini,
        snapshot.timeMs,
        opts.upscroll,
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
        isMini,
      );
    }

    // Judgement popup (P1 primary)
    if (!isMini && p.lastPopup && snapshot.timeMs - p.lastPopup.timeMs < 550) {
      const age = snapshot.timeMs - p.lastPopup.timeMs;
      const alpha = Math.max(0, 1 - age / 550);
      const meta = JUDGEMENT_LABELS[p.lastPopup.judgement];
      const textColor = p.lastPopup.source === 'junk' && p.lastPopup.judgement !== 'miss'
        ? '#fb923c'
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
      const popY = y + h * 0.44 - age * 0.02;

      if (isEnhanced) {
        const scale = age < 80 ? 1.24 - 0.24 * (age / 80) : 1.0;
        ctx.save();
        ctx.translate(popX, popY);
        ctx.scale(scale, scale);
        ctx.shadowColor = textColor;
        ctx.shadowBlur = 14;
        ctx.font = '800 23px Inter, system-ui, sans-serif';
        ctx.fillStyle = textColor;
        ctx.fillText(label, 0, 0);
        ctx.restore();
      } else {
        ctx.font = '800 22px Inter, system-ui, sans-serif';
        ctx.fillStyle = textColor;
        ctx.fillText(label, popX, popY);
      }

      if (opts.showHitErrorMs && p.lastPopup.hitErrorMs !== null && p.lastPopup.judgement !== 'miss') {
        const sign = p.lastPopup.hitErrorMs >= 0 ? '+' : '';
        ctx.font = '600 12px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(`${sign}${Math.round(p.lastPopup.hitErrorMs)}ms`, popX, popY + 18);
      }
      ctx.restore();
    }

    // Enhanced Early/Late Hit-Error Timing Bar
    if (isEnhanced && !isMini) {
      this.hitEffects.renderTimingBar(
        ctx,
        x + w / 2,
        y + h * 0.52,
        Math.min(180, w * 0.56),
        snapshot.timeMs,
        opts.locale,
        snapshot.timing,
      );
    }

    ctx.restore();

    // Outer border
    ctx.strokeStyle = isMini ? 'rgba(148, 163, 184, 0.25)' : 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = isMini ? 1.5 : 2;
    ctx.strokeRect(x, y, w, h);
  }

  private drawNote(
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
  ): void {
    const ctx = this.ctx;
    const note = st.note;
    const nx = highwayX + note.lane * laneW + (isMini ? 3 : 5);
    const nw = laneW - (isMini ? 6 : 10);
    const isJunk = note.source === 'junk';
    const isOuter = note.lane === 0 || note.lane === 3;
    const isOverhold = Boolean(st.isHolding && note.endMs !== null && songTimeMs > note.endMs);

    // Hold body
    if (note.kind === 'hold' && note.endMs !== null) {
      const headY = st.isHolding ? judgeY : timeToY(note.timeMs);
      const tailY = timeToY(note.endMs);
      // Do not invert hold body once songTimeMs passes endMs while still holding
      const validBody = !st.isHolding || (upscroll ? tailY >= headY : tailY <= headY);
      if (validBody) {
        const top = Math.min(headY, tailY);
        const bot = Math.max(headY, tailY);
        if (bot >= clipTop && top <= clipBottom) {
          ctx.fillStyle = isJunk
            ? 'rgba(249, 115, 22, 0.42)'
            : isOuter
            ? 'rgba(248, 250, 252, 0.34)'
            : 'rgba(56, 189, 248, 0.40)';
          ctx.fillRect(nx + 4, top, nw - 8, bot - top);
          ctx.strokeStyle = isJunk ? '#fb923c' : isOuter ? '#e2e8f0' : '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(nx + 4, top, nw - 8, bot - top);
        }
      }
    }

    if (st.judged && !st.isHolding) return;
    const ny = st.isHolding ? judgeY : timeToY(note.timeMs);
    if (ny < clipTop - 20 || ny > clipBottom + 20) return;

    if (isOverhold) {
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = isMini ? 1 : 2;
      this.roundRect(nx, ny - noteH / 2, nw, noteH, 4, true, true);
    } else if (isJunk) {
      // Unmistakable Hazard Orange/Amber Junk note with chevron stripes
      ctx.fillStyle = '#f97316';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = isMini ? 1 : 2;
      this.roundRect(nx, ny - noteH / 2, nw, noteH, 4, true, true);

      if (!isMini) {
        ctx.fillStyle = '#431407';
        ctx.fillRect(nx + 6, ny - 2, nw - 12, 4);
      }
    } else {
      // Classic 4K Mania White-Blue-Blue-White Original notes
      ctx.fillStyle = isOuter ? '#ffffff' : '#38bdf8';
      ctx.strokeStyle = isOuter ? '#cbd5e1' : '#0284c7';
      ctx.lineWidth = isMini ? 1 : 1.5;
      this.roundRect(nx, ny - noteH / 2, nw, noteH, 4, true, true);
    }
  }

  private drawOpponentZone(
    p2: PlayerStateSnapshot,
    x: number,
    y: number,
    w: number,
    h: number,
    snapshot: MatchSnapshot,
    opts: RenderOptions,
  ): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.28)';
    ctx.lineWidth = 1.5;
    this.roundRect(x, y, w, h, 10, true, true);

    // Opponent header stats
    ctx.textAlign = 'left';
    ctx.font = '700 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#fb7185';
    ctx.fillText(p2.label.toUpperCase(), x + 14, y + 24);

    ctx.textAlign = 'right';
    ctx.font = '800 18px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`${p2.score.matchScore.toFixed(2)}%`, x + w - 14, y + 26);

    ctx.textAlign = 'left';
    ctx.font = '500 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      t(opts.locale, 'hud_opp_stats', {
        chart: p2.score.chartScore.toFixed(1),
        bank: p2.attackBank,
        queue: p2.pendingIncomingTotal,
      }),
      x + 14,
      y + 44,
    );

    // Opponent mini highway + mini incoming bar
    const miniTop = y + 58;
    const miniH = h - 98;
    const miniBarW = 24;
    const miniHighW = Math.min(200, w - miniBarW - 42);
    const miniHighX = x + (w - miniHighW + miniBarW) / 2;
    const miniBarX = miniHighX - miniBarW - 8;

    this.drawGarbageBar(p2, miniBarX, miniTop, miniBarW, miniH, snapshot.timeMs, opts.locale);
    this.drawHighway(p2, miniHighX, miniTop, miniHighW, miniH, snapshot, opts, true);

    // Opponent bottom summary
    ctx.textAlign = 'center';
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.fillStyle = p2.activeJunkCount > 0 ? '#fb923c' : '#94a3b8';
    ctx.fillText(
      p2.activeJunkCount > 0
        ? t(opts.locale, 'hud_opp_defending', { count: p2.activeJunkCount })
        : t(opts.locale, 'hud_opp_combo_streak', { combo: p2.chartCombo, streak: p2.combatStreak }),
      x + w / 2,
      y + h - 16,
    );
  }

  private drawCombatEffects(
    snapshot: MatchSnapshot,
    p1HighX: number,
    p1HighW: number,
    oppX: number,
    oppW: number,
    midY: number,
    locale: Locale,
  ): void {
    const ctx = this.ctx;
    for (const ef of snapshot.effects) {
      const age = snapshot.timeMs - ef.timeMs;
      if (age < 0 || age > 750) continue;
      const p = age / 750;
      const alpha = 1 - p;

      ctx.save();
      ctx.globalAlpha = alpha;
      if (ef.type === 'attack_sent') {
        const fromX = ef.playerIndex === 0 ? p1HighX + p1HighW : oppX;
        const toX = ef.playerIndex === 0 ? oppX : p1HighX + p1HighW / 2;
        const cx = fromX + (toX - fromX) * Math.min(1, p * 1.6);
        const color = ef.tier ? TIER_COLORS[ef.tier] : '#fb923c';
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(fromX, midY);
        ctx.lineTo(cx, midY - Math.sin(p * Math.PI) * 50);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.font = '800 14px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        const tierText = ef.tier ? t(locale, `hud_tier_${ef.tier}` as const) : '';
        ctx.fillText(`+${ef.amount} AP ${tierText}!`, cx, midY - Math.sin(p * Math.PI) * 56 - 10);
      } else if (ef.type === 'attack_canceled') {
        const cx = ef.playerIndex === 0 ? p1HighX - 30 : oppX + 20;
        ctx.fillStyle = '#38bdf8';
        ctx.font = '800 14px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t(locale, 'hud_shield_cancel', { amount: ef.amount }), cx, midY - age * 0.06);
      }
      ctx.restore();
    }
  }

  private roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill = false,
    stroke = false,
  ): void {
    const ctx = this.ctx;
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }
}
