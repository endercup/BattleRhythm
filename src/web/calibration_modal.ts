import {
  classifyOsuTapHit,
  computeOsuManiaTimingWindows,
} from '../core/osu_judgement.ts';
import type { JudgementTier } from '../core/types.ts';
import {
  drawAtomicNoteHead,
  drawAtomicReceptors,
} from './atomic_painters.ts';
import type { AudioClock } from './audio_clock.ts';
import type { ProceduralAudioSynth } from './audio_synth.ts';
import { type Locale, t } from './i18n.ts';
import {
  DEFAULT_FIRE_KEY,
  DEFAULT_LANE_KEYBINDS,
  type LaneKeybinds,
  formatKeyCodeLabel,
  formatKeybindsSummary,
  getLaneForKeyCode,
} from './keybinds.ts';
import {
  animateModalOpenAfterLayout,
  closeModalAnimated,
} from './page_transitions.ts';
import {
  MASTER_THEME_TOKENS,
  type NoteSkinId,
  type PlayerSide,
} from './visual_theme.ts';

export interface CalibrationState {
  locale: Locale;
  inputOffsetMs: number;
  hitsoundOffsetMs: number;
  hitsoundEnabled: boolean;
  scrollApproachMs: number;
  upscroll: boolean;
  noteSkin?: NoteSkinId;
  playerSide?: PlayerSide;
  keybinds?: LaneKeybinds;
  fireKey?: string;
}

export interface CalibrationCallbacks {
  getAudio: () => { ctx: AudioContext; synth: ProceduralAudioSynth; clock: AudioClock };
  getState: () => CalibrationState;
  onChangeInputOffset: (nextMs: number) => void;
  onChangeHitsoundOffset: (nextMs: number) => void;
  onToggleHitsound: (enabled: boolean) => void;
  onClose?: () => void;
}

interface CalibFlash {
  startPerfMs: number;
  durationMs: number;
  color: string;
}

interface CalibSample {
  beatIdx: number;
  errorMs: number;
  tier: JudgementTier;
  timeMs: number;
}

const BEAT_MS = 500; // 120 BPM fixed practice pulse
const OD8_WINDOWS = computeOsuManiaTimingWindows(8);
const SCHED_INTERVAL_MS = 25;
const SCHED_LOOKAHEAD_SEC = 0.14;

const TIER_META: Record<JudgementTier, { label: string; color: string }> = {
  purePerfect: { label: 'PURE PERFECT', color: '#38bdf8' },
  perfect: { label: 'PERFECT', color: '#fbbf24' },
  great: { label: 'GREAT', color: '#4ade80' },
  good: { label: 'GOOD', color: '#60a5fa' },
  meh: { label: 'BAD', color: '#c084fc' },
  miss: { label: 'MISS', color: '#f43f5e' },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatSignedMs(ms: number, decimals = 0): string {
  const fixed = decimals > 0 ? ms.toFixed(decimals) : String(Math.round(ms));
  return ms > 0 ? `+${fixed} ms` : `${fixed} ms`;
}

/**
 * In-page Delay Calibration Overlay Modal with a 1-lane 120 BPM metronome practice track,
 * real-time tap latency readout, ±1ms/±10ms steppers for Input Delay and Hitsound Delay,
 * and automatic dimming/locking of Hitsound Delay when Hitsounds are disabled.
 */
export class CalibrationModal {
  private isOpen = false;
  private isRunning = false;
  private anchorCtxTime = 0;
  private pausedTrackMs = 0;
  private nextBeatToSchedule = 0;
  private schedTimerId = 0;
  private rafId = 0;

  private heldLane = false;
  private flashes: CalibFlash[] = [];
  private samples: CalibSample[] = [];
  private judgedBeats = new Set<number>();
  private lastDeltaMs: number | null = null;
  private lastTier: JudgementTier | null = null;

  private canvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;
  private canvasW = 240;
  private canvasH = 380;

  private inputValEl: HTMLElement;
  private hitsoundValEl: HTMLElement;
  private hitsoundGroupEl: HTMLElement;
  private hitsoundDisabledBadgeEl: HTMLElement;
  private hitsoundToggleEl: HTMLInputElement;
  private instantDelayEl: HTMLElement;
  private instantBadgeEl: HTMLElement;
  private avgDelayEl: HTMLElement;
  private sampleCountEl: HTMLElement;
  private togglePlayBtn: HTMLButtonElement;
  private applyAvgBtn: HTMLButtonElement;
  private subtitleEl: HTMLElement | null;

  constructor(
    private readonly rootEl: HTMLElement,
    private readonly callbacks: CalibrationCallbacks,
  ) {
    this.canvas = rootEl.querySelector('#calibration-canvas') as HTMLCanvasElement;
    const c2d = this.canvas.getContext('2d');
    if (!c2d) throw new Error('2D Canvas context unavailable for CalibrationModal');
    this.ctx2d = c2d;

    this.inputValEl = rootEl.querySelector('#calib-input-val') as HTMLElement;
    this.hitsoundValEl = rootEl.querySelector('#calib-hitsound-val') as HTMLElement;
    this.hitsoundGroupEl = rootEl.querySelector('#calib-hitsound-group') as HTMLElement;
    this.hitsoundDisabledBadgeEl = rootEl.querySelector('#calib-hitsound-off-badge') as HTMLElement;
    this.hitsoundToggleEl = rootEl.querySelector('#calib-hitsound-toggle') as HTMLInputElement;
    this.instantDelayEl = rootEl.querySelector('#calib-instant-delay') as HTMLElement;
    this.instantBadgeEl = rootEl.querySelector('#calib-instant-badge') as HTMLElement;
    this.avgDelayEl = rootEl.querySelector('#calib-avg-delay') as HTMLElement;
    this.sampleCountEl = rootEl.querySelector('#calib-sample-count') as HTMLElement;
    this.togglePlayBtn = rootEl.querySelector('#btn-calib-toggle') as HTMLButtonElement;
    this.applyAvgBtn = rootEl.querySelector('#btn-calib-apply') as HTMLButtonElement;
    this.subtitleEl = rootEl.querySelector('#calib-subtitle');

    this.bindEvents();
  }

  private bindEvents(): void {
    this.rootEl.querySelector('#btn-calib-close')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });
    this.rootEl.querySelector('#btn-calib-done')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });

    // Backdrop click closes modal
    this.rootEl.addEventListener('click', (e) => {
      if (e.target === this.rootEl) {
        this.close();
      }
    });

    // Stepper buttons (-10, -1, +1, +10)
    this.rootEl.querySelectorAll<HTMLButtonElement>('button[data-calib-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur(); // Prevent Space from re-triggering this button
        const target = btn.dataset.calibTarget;
        const delta = Number(btn.dataset.calibStep || 0);
        const st = this.callbacks.getState();
        if (target === 'input') {
          const next = clamp(Math.round(st.inputOffsetMs + delta), -300, 300);
          this.callbacks.onChangeInputOffset(next);
          this.syncUI();
        } else if (target === 'hitsound' && st.hitsoundEnabled) {
          const next = clamp(Math.round(st.hitsoundOffsetMs + delta), 0, 200);
          this.callbacks.onChangeHitsoundOffset(next);
          this.syncUI();
        }
      });
    });

    this.hitsoundToggleEl.addEventListener('change', () => {
      this.hitsoundToggleEl.blur();
      this.callbacks.onToggleHitsound(this.hitsoundToggleEl.checked);
      this.syncUI();
    });

    this.togglePlayBtn.addEventListener('click', () => {
      this.togglePlayBtn.blur();
      if (this.isRunning) {
        this.pauseMetronome();
      } else {
        this.startMetronome();
      }
    });

    this.rootEl.querySelector('#btn-calib-reset')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.resetStats();
    });

    this.applyAvgBtn.addEventListener('click', () => {
      this.applyAvgBtn.blur();
      if (this.samples.length === 0) return;
      const mean = this.getMeanErrorMs();
      const st = this.callbacks.getState();
      const next = clamp(Math.round(st.inputOffsetMs + mean), -300, 300);
      this.callbacks.onChangeInputOffset(next);
      this.resetStats();
      this.syncUI();
    });

    // Allow clicking/tapping directly on the practice canvas
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.isOpen) return;
      e.preventDefault();
      this.heldLane = true;
      this.handlePracticeTap(e.timeStamp);
    });
    window.addEventListener('pointerup', () => {
      this.heldLane = false;
    });

    window.addEventListener('keydown', this.handleKeyDown, true);
    window.addEventListener('keyup', this.handleKeyUp, true);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;

    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close();
      return;
    }

    const st = this.callbacks.getState();
    const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
    const fireKey = st.fireKey ?? DEFAULT_FIRE_KEY;
    if (getLaneForKeyCode(keybinds, e.code) !== undefined || e.code === fireKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      this.heldLane = true;
      if (!this.isRunning) {
        this.startMetronome();
      }
      this.handlePracticeTap(e.timeStamp);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;
    const st = this.callbacks.getState();
    const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
    const fireKey = st.fireKey ?? DEFAULT_FIRE_KEY;
    if (getLaneForKeyCode(keybinds, e.code) !== undefined || e.code === fireKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.heldLane = false;
    }
  };

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.rootEl.classList.remove('hidden');
    this.resizeCanvas();
    animateModalOpenAfterLayout(this.rootEl);
    this.resetStats();
    this.syncUI();
    this.startMetronome();
    this.rafId = requestAnimationFrame(this.renderLoop);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.heldLane = false;
    this.stopMetronome();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    closeModalAnimated(this.rootEl);
    this.callbacks.onClose?.();
  }

  isModalOpen(): boolean {
    return this.isOpen;
  }

  private resetStats(): void {
    this.samples = [];
    this.judgedBeats.clear();
    this.lastDeltaMs = null;
    this.lastTier = null;
    this.syncReadout();
  }

  private startMetronome(): void {
    const { ctx } = this.callbacks.getAudio();
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    this.stopSchedulerOnly();
    this.isRunning = true;

    const resumeMs = Math.max(0, this.pausedTrackMs);
    const nowCtx = ctx.currentTime;
    // Small 120ms pre-roll if starting fresh so beat 1 aligns cleanly
    if (resumeMs === 0) {
      this.anchorCtxTime = nowCtx + 0.12;
      this.nextBeatToSchedule = 0;
    } else {
      this.anchorCtxTime = nowCtx - resumeMs / 1000;
      this.nextBeatToSchedule = Math.ceil(resumeMs / BEAT_MS);
    }

    this.scheduleLoop();
    this.schedTimerId = window.setInterval(() => this.scheduleLoop(), SCHED_INTERVAL_MS);
    this.syncUI();
  }

  private pauseMetronome(): void {
    if (!this.isRunning) return;
    this.pausedTrackMs = Math.max(0, this.getTrackTimeMs());
    this.isRunning = false;
    this.stopSchedulerOnly();
    this.syncUI();
  }

  private stopMetronome(): void {
    this.isRunning = false;
    this.pausedTrackMs = 0;
    this.nextBeatToSchedule = 0;
    this.stopSchedulerOnly();
  }

  private stopSchedulerOnly(): void {
    if (this.schedTimerId) {
      window.clearInterval(this.schedTimerId);
      this.schedTimerId = 0;
    }
  }

  private scheduleLoop(): void {
    if (!this.isRunning) return;
    const { ctx, synth } = this.callbacks.getAudio();
    const horizonCtx = ctx.currentTime + SCHED_LOOKAHEAD_SEC;
    while (true) {
      const beatCtxTime = this.anchorCtxTime + (this.nextBeatToSchedule * BEAT_MS) / 1000;
      if (beatCtxTime > horizonCtx) break;
      if (beatCtxTime >= ctx.currentTime - 0.02) {
        const isAccent = ((this.nextBeatToSchedule % 4) + 4) % 4 === 0;
        synth.playMetronomeAt(isAccent, beatCtxTime, isAccent ? 0.55 : 0.42);
      }
      this.nextBeatToSchedule++;
    }
  }

  private getTrackTimeMs(): number {
    if (!this.isRunning) return this.pausedTrackMs;
    const { ctx } = this.callbacks.getAudio();
    const st = this.callbacks.getState();
    const outputLatencyMs =
      ((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0) * 1000;
    const rawMs = (ctx.currentTime - this.anchorCtxTime) * 1000;
    return rawMs - outputLatencyMs - st.inputOffsetMs;
  }

  private eventToTrackTimeMs(eventTimeStamp: number): number {
    if (!this.isRunning) return this.pausedTrackMs;
    const ageMs = clamp(performance.now() - eventTimeStamp, 0, 40);
    return this.getTrackTimeMs() - ageMs;
  }

  private handlePracticeTap(eventTimeStamp: number): void {
    if (!this.isRunning) return;
    const st = this.callbacks.getState();
    const { synth } = this.callbacks.getAudio();
    const tapTrackMs = this.eventToTrackTimeMs(eventTimeStamp);

    const nearestBeatIdx = Math.max(0, Math.round(tapTrackMs / BEAT_MS));
    const beatMs = nearestBeatIdx * BEAT_MS;
    const deltaMs = tapTrackMs - beatMs;

    if (Math.abs(deltaMs) > 220) {
      return;
    }

    const rawTier = classifyOsuTapHit(deltaMs, OD8_WINDOWS);
    const tier: JudgementTier = rawTier === 'ignore' ? 'miss' : rawTier;

    if (!this.judgedBeats.has(nearestBeatIdx)) {
      this.judgedBeats.add(nearestBeatIdx);
      this.samples.push({
        beatIdx: nearestBeatIdx,
        errorMs: deltaMs,
        tier,
        timeMs: performance.now(),
      });
      if (this.samples.length > 16) {
        this.samples.shift();
      }
    }

    this.lastDeltaMs = deltaMs;
    this.lastTier = tier;
    this.flashes.push({
      startPerfMs: performance.now(),
      durationMs: 210,
      color: TIER_META[tier].color,
    });

    if (st.hitsoundEnabled) {
      const soundTier = tier === 'miss' ? 'meh' : tier;
      synth.playCalibrationHit(soundTier, 0.65, st.hitsoundOffsetMs);
    }

    this.syncReadout();
  }

  private getMeanErrorMs(): number {
    if (this.samples.length === 0) return 0;
    let sum = 0;
    for (const s of this.samples) sum += s.errorMs;
    return sum / this.samples.length;
  }

  syncUI(): void {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
    const fireKey = st.fireKey ?? DEFAULT_FIRE_KEY;

    if (this.subtitleEl) {
      this.subtitleEl.textContent = t(loc, 'calib_subtitle', {
        keys: formatKeybindsSummary(keybinds, ' / '),
        fire: formatKeyCodeLabel(fireKey),
      });
    }

    this.inputValEl.textContent = formatSignedMs(st.inputOffsetMs, 0);
    this.hitsoundValEl.textContent = `${Math.round(st.hitsoundOffsetMs)} ms`;
    this.hitsoundToggleEl.checked = st.hitsoundEnabled;

    // Dim & disable Hitsound Delay controls when Hitsound is OFF
    this.hitsoundGroupEl.classList.toggle('is-disabled', !st.hitsoundEnabled);
    this.hitsoundDisabledBadgeEl.classList.toggle('hidden', st.hitsoundEnabled);
    this.hitsoundGroupEl
      .querySelectorAll<HTMLButtonElement>('button[data-calib-target="hitsound"]')
      .forEach((btn) => {
        btn.disabled = !st.hitsoundEnabled;
      });

    this.togglePlayBtn.textContent = t(
      loc,
      this.isRunning ? 'calib_btn_pause' : 'calib_btn_start',
    );
    this.syncReadout();
  }

  private syncReadout(): void {
    const st = this.callbacks.getState();
    const loc = st.locale;

    if (this.lastDeltaMs === null || this.lastTier === null) {
      this.instantDelayEl.textContent = '-- ms';
      this.instantDelayEl.style.color = '#94a3b8';
      this.instantBadgeEl.textContent = t(loc, 'calib_wait_tap');
      this.instantBadgeEl.style.color = '#94a3b8';
      this.instantBadgeEl.style.borderColor = 'rgba(148, 163, 184, 0.3)';
    } else {
      const meta = TIER_META[this.lastTier];
      const sideText =
        Math.abs(this.lastDeltaMs) < 1
          ? 'EXACT'
          : this.lastDeltaMs < 0
          ? t(loc, 'hud_early')
          : t(loc, 'hud_late');
      this.instantDelayEl.textContent = formatSignedMs(this.lastDeltaMs, 1);
      this.instantDelayEl.style.color = meta.color;
      this.instantBadgeEl.textContent = `${meta.label} • ${sideText}`;
      this.instantBadgeEl.style.color = meta.color;
      this.instantBadgeEl.style.borderColor = meta.color;
    }

    const mean = this.getMeanErrorMs();
    this.avgDelayEl.textContent =
      this.samples.length === 0 ? '-- ms' : formatSignedMs(mean, 1);
    this.sampleCountEl.textContent = String(this.samples.length);
    this.applyAvgBtn.disabled = this.samples.length < 3;
  }

  private resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(180, Math.floor(rect.width || 220));
    const h = Math.max(280, Math.floor(rect.height || 360));
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
    }
    this.canvasW = w;
    this.canvasH = h;
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private renderLoop = (): void => {
    if (!this.isOpen) return;
    this.renderPracticeLane();
    this.rafId = requestAnimationFrame(this.renderLoop);
  };

  private renderPracticeLane(): void {
    const ctx = this.ctx2d;
    const w = this.canvasW;
    const h = this.canvasH;
    const st = this.callbacks.getState();
    const trackMs = this.getTrackTimeMs();
    const nowPerf = performance.now();

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    // Practice lane box
    const lanePadX = Math.floor((w - 110) / 2);
    const laneW = w - lanePadX * 2;
    const topY = 12;
    const botY = h - 46; // reserve bottom 46px for embedded hit-error bar
    const laneH = botY - topY;
    const judgeY = st.upscroll ? topY + Math.round(laneH * 0.2) : topY + Math.round(laneH * 0.8);
    const travelDist = st.upscroll ? botY - judgeY : judgeY - topY;
    const pxPerMs = travelDist / st.scrollApproachMs;

    const timeToY = (tMs: number) => {
      const dt = tMs - trackMs;
      return st.upscroll ? judgeY + dt * pxPerMs : judgeY - dt * pxPerMs;
    };

    // Lane background & borders
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(lanePadX, topY, laneW, laneH);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(lanePadX, topY, laneW, laneH);

    // Key hold beam
    if (this.heldLane) {
      const beam = ctx.createLinearGradient(lanePadX, topY, lanePadX, judgeY);
      beam.addColorStop(0, 'rgba(56, 189, 248, 0)');
      beam.addColorStop(1, 'rgba(56, 189, 248, 0.28)');
      ctx.fillStyle = beam;
      ctx.fillRect(lanePadX + 1, topY, laneW - 2, laneH);
    }

    // Clip scrolling beats inside lane
    ctx.save();
    ctx.beginPath();
    ctx.rect(lanePadX, topY, laneW, laneH);
    ctx.clip();

    const minBeat = Math.max(0, Math.floor((trackMs - 200) / BEAT_MS));
    const maxBeat = Math.ceil((trackMs + st.scrollApproachMs + 200) / BEAT_MS);

    for (let b = minBeat; b <= maxBeat; b++) {
      const bt = b * BEAT_MS;
      const by = timeToY(bt);
      const isDownbeat = b % 4 === 0;

      // Subtle measure line
      ctx.strokeStyle = isDownbeat
        ? 'rgba(251, 191, 36, 0.35)'
        : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = isDownbeat ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(lanePadX, by);
      ctx.lineTo(lanePadX + laneW, by);
      ctx.stroke();

      if (this.judgedBeats.has(b)) continue;

      // Single-lane practice note (atomic skin synced with BattleRenderer)
      const noteW = laneW - 14;
      const noteH = 16;
      const nx = lanePadX + 7;
      drawAtomicNoteHead(ctx, st.noteSkin ?? 'n1_prism', nx, by, noteW, noteH, !isDownbeat, false, false);
    }

    // Receptor (single-lane atomic receptor)
    const calFaction = st.playerSide === 'right'
      ? MASTER_THEME_TOKENS.colors.red2P
      : MASTER_THEME_TOKENS.colors.blue1P;
    drawAtomicReceptors(
      ctx,
      st.noteSkin ?? 'n1_prism',
      lanePadX,
      laneW,
      judgeY,
      16,
      [this.heldLane],
      calFaction,
      false,
      st.upscroll,
      false,
      1,
    );

    // Tap shockwave flashes
    this.flashes = this.flashes.filter((f) => nowPerf - f.startPerfMs <= f.durationMs);
    for (const f of this.flashes) {
      const p = clamp((nowPerf - f.startPerfMs) / f.durationMs, 0, 1);
      const inv = 1 - p;
      const expand = 14 * (1 - Math.pow(inv, 2));
      ctx.save();
      ctx.globalAlpha = inv * 0.85;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2.2;
      this.roundRect(
        lanePadX + 6 - expand / 2,
        judgeY - 8 - expand * 0.35,
        laneW - 12 + expand,
        16 + expand * 0.7,
        5,
        false,
        true,
      );
      ctx.restore();
    }

    // Center instant ms floating feedback on lane
    if (this.lastDeltaMs !== null && this.lastTier !== null && this.samples.length > 0) {
      const latest = this.samples[this.samples.length - 1];
      const age = nowPerf - latest.timeMs;
      if (age < 750) {
        const meta = TIER_META[this.lastTier];
        ctx.save();
        ctx.globalAlpha = clamp(1 - age / 750, 0, 1);
        ctx.textAlign = 'center';
        ctx.font = `800 17px ${MASTER_THEME_TOKENS.fontUi}`;
        ctx.fillStyle = meta.color;
        const textY = st.upscroll ? topY + laneH * 0.62 : topY + laneH * 0.42;
        ctx.fillText(meta.label, lanePadX + laneW / 2, textY);
        ctx.font = `700 12px ${MASTER_THEME_TOKENS.fontMono}`;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(formatSignedMs(this.lastDeltaMs, 1), lanePadX + laneW / 2, textY + 17);
        ctx.restore();
      }
    }

    ctx.restore();

    // Bottom embedded Hit Error Scatter Bar (±127ms OD8 scale)
    const barW = Math.min(w - 28, 220);
    const barX = (w - barW) / 2;
    const barY = h - 24;
    const halfW = barW / 2;
    const maxMs = OD8_WINDOWS.mehMs;

    ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
    ctx.fillRect(barX, barY - 4, barW, 8);
    const gW = (OD8_WINDOWS.goodMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(96, 165, 250, 0.28)';
    ctx.fillRect(w / 2 - gW, barY - 4, gW * 2, 8);
    const grW = (OD8_WINDOWS.greatMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(74, 222, 128, 0.30)';
    ctx.fillRect(w / 2 - grW, barY - 4, grW * 2, 8);
    const pW = (OD8_WINDOWS.perfectMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(251, 191, 36, 0.36)';
    ctx.fillRect(w / 2 - pW, barY - 4, pW * 2, 8);
    const ppW = (OD8_WINDOWS.purePerfectMs / maxMs) * halfW;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.fillRect(w / 2 - ppW, barY - 4, ppW * 2, 8);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(w / 2 - 1, barY - 7, 2, 14);

    for (const s of this.samples) {
      const tx = w / 2 + clamp(s.errorMs / maxMs, -1, 1) * halfW;
      ctx.fillStyle = TIER_META[s.tier].color;
      ctx.fillRect(tx - 1, barY - 5, 2, 10);
    }

    if (this.samples.length > 0) {
      const meanX = w / 2 + clamp(this.getMeanErrorMs() / maxMs, -1, 1) * halfW;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(meanX, barY - 6);
      ctx.lineTo(meanX - 4, barY - 11);
      ctx.lineTo(meanX + 4, barY - 11);
      ctx.closePath();
      ctx.fill();
    }

    ctx.font = `700 9px ${MASTER_THEME_TOKENS.fontMono}`;
    ctx.fillStyle = MASTER_THEME_TOKENS.colors.muted;
    ctx.textAlign = 'left';
    ctx.fillText(t(st.locale, 'hud_early'), barX, barY + 14);
    ctx.textAlign = 'center';
    ctx.fillText('120 BPM', w / 2, barY + 14);
    ctx.textAlign = 'right';
    ctx.fillText(t(st.locale, 'hud_late'), barX + barW, barY + 14);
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
    const ctx = this.ctx2d;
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
