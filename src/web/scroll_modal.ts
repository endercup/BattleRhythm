import type { Lane } from '../core/types.ts';
import {
  drawAtomicHoldBody,
  drawAtomicNoteHead,
  drawAtomicReceptors,
} from './atomic_painters.ts';
import type { AudioClock } from './audio_clock.ts';
import type { ProceduralAudioSynth } from './audio_synth.ts';
import { type Locale, t } from './i18n.ts';
import {
  DEFAULT_LANE_KEYBINDS,
  type LaneKeybinds,
  formatKeybindsSummary,
  getLaneForKeyCode,
  getLaneKeyLabels,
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

export interface ScrollModalState {
  locale: Locale;
  scrollApproachMs: number;
  upscroll: boolean;
  hitsoundEnabled: boolean;
  hitsoundOffsetMs: number;
  noteSkin?: NoteSkinId;
  playerSide?: PlayerSide;
  keybinds?: LaneKeybinds;
}

export interface ScrollModalCallbacks {
  getAudio: () => { ctx: AudioContext; synth: ProceduralAudioSynth; clock: AudioClock };
  getState: () => ScrollModalState;
  onChangeScrollApproachMs: (nextMs: number) => void;
  onToggleUpscroll: (upscroll: boolean) => void;
  onClose?: () => void;
}

interface PreviewNotePattern {
  step16: number;
  lane: Lane;
  isHold?: boolean;
  holdSteps?: number;
  isJunk?: boolean;
}

interface PreviewFlash {
  lane: Lane;
  startPerfMs: number;
  durationMs: number;
  color: string;
}

interface ActivePreviewHold {
  key: string;
  lane: Lane;
  endMs: number;
  isJunk: boolean;
}

const MIN_APPROACH_MS = 250;
const MAX_APPROACH_MS = 1200;

// Repeating 16-step (4-beat) 4K musical pattern with chords, holds, and occasional Junk preview
const PREVIEW_PATTERN: readonly PreviewNotePattern[] = [
  { step16: 0, lane: 0 },
  { step16: 0, lane: 3 },
  { step16: 2, lane: 1 },
  { step16: 4, lane: 2 },
  { step16: 6, lane: 1 },
  { step16: 7, lane: 3, isJunk: true },
  { step16: 8, lane: 0, isHold: true, holdSteps: 3 },
  { step16: 10, lane: 2 },
  { step16: 12, lane: 1 },
  { step16: 12, lane: 2 },
  { step16: 14, lane: 3 },
  { step16: 15, lane: 0, isJunk: true },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Converts approach travel time (ms) into an approximate osu!mania Scroll Speed rating.
 * 650ms ≈ 21.1, 480ms ≈ 28.6, 360ms ≈ 38.1.
 */
export function approachMsToOsuSpeed(approachMs: number): number {
  return Math.round((13720 / Math.max(150, approachMs)) * 10) / 10;
}

/**
 * In-page Scroll Speed Adjustment Overlay Modal with symmetric ±10ms/±50ms steppers,
 * quick presets, Upscroll toggle, and a live interactive 4K Mania preview highway.
 */
export class ScrollSpeedModal {
  private isOpen = false;
  private isPaused = false;
  private previewBpm = 150;
  private previewOriginPerfMs = 0;
  private pausedTrackMs = 0;
  private rafId = 0;

  private heldLanes: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  private activeHoldsByLane: [
    ActivePreviewHold | null,
    ActivePreviewHold | null,
    ActivePreviewHold | null,
    ActivePreviewHold | null,
  ] = [null, null, null, null];
  private clearedNoteKeys = new Set<string>();
  private flashes: PreviewFlash[] = [];

  private canvas: HTMLCanvasElement;
  private ctx2d: CanvasRenderingContext2D;
  private canvasW = 220;
  private canvasH = 336;

  private msValEl: HTMLElement;
  private speedBigEl: HTMLElement;
  private osuEquivEl: HTMLElement;
  private speedBadgeEl: HTMLElement;
  private togglePlayBtn: HTMLButtonElement;
  private upscrollToggleEl: HTMLInputElement;
  private subtitleEl: HTMLElement | null;

  constructor(
    private readonly rootEl: HTMLElement,
    private readonly callbacks: ScrollModalCallbacks,
  ) {
    this.canvas = rootEl.querySelector('#scroll-canvas') as HTMLCanvasElement;
    const c2d = this.canvas.getContext('2d');
    if (!c2d) throw new Error('2D Canvas context unavailable for ScrollSpeedModal');
    this.ctx2d = c2d;

    this.msValEl = rootEl.querySelector('#scroll-ms-val') as HTMLElement;
    this.speedBigEl = rootEl.querySelector('#scroll-big-val') as HTMLElement;
    this.osuEquivEl = rootEl.querySelector('#scroll-osu-equiv') as HTMLElement;
    this.speedBadgeEl = rootEl.querySelector('#scroll-tier-badge') as HTMLElement;
    this.togglePlayBtn = rootEl.querySelector('#btn-scroll-toggle') as HTMLButtonElement;
    this.upscrollToggleEl = rootEl.querySelector('#scroll-upscroll-toggle') as HTMLInputElement;
    this.subtitleEl = rootEl.querySelector('#scroll-subtitle');

    this.bindEvents();
  }

  private bindEvents(): void {
    this.rootEl.querySelector('#btn-scroll-close')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });
    this.rootEl.querySelector('#btn-scroll-done')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });

    this.rootEl.addEventListener('click', (e) => {
      if (e.target === this.rootEl) {
        this.close();
      }
    });

    // Stepper buttons (-50, -10, +10, +50)
    this.rootEl.querySelectorAll<HTMLButtonElement>('button[data-scroll-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const delta = Number(btn.dataset.scrollStep || 0);
        const st = this.callbacks.getState();
        const next = clamp(Math.round(st.scrollApproachMs + delta), MIN_APPROACH_MS, MAX_APPROACH_MS);
        this.callbacks.onChangeScrollApproachMs(next);
        this.syncUI();
      });
    });

    // Quick preset buttons (900 / 650 / 480 / 360)
    this.rootEl.querySelectorAll<HTMLButtonElement>('button[data-scroll-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const val = clamp(Number(btn.dataset.scrollPreset || 650), MIN_APPROACH_MS, MAX_APPROACH_MS);
        this.callbacks.onChangeScrollApproachMs(val);
        this.syncUI();
      });
    });

    // Preview BPM buttons (120 / 150 / 180)
    this.rootEl.querySelectorAll<HTMLButtonElement>('button[data-scroll-bpm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const nextBpm = Number(btn.dataset.scrollBpm || 150);
        if (nextBpm !== this.previewBpm) {
          this.previewBpm = nextBpm;
          this.previewOriginPerfMs = performance.now();
          this.pausedTrackMs = 0;
          this.activeHoldsByLane = [null, null, null, null];
          this.clearedNoteKeys.clear();
          this.syncUI();
        }
      });
    });

    this.togglePlayBtn.addEventListener('click', () => {
      this.togglePlayBtn.blur();
      if (this.isPaused) {
        this.previewOriginPerfMs = performance.now() - this.pausedTrackMs;
        this.isPaused = false;
      } else {
        this.pausedTrackMs = this.getTrackTimeMs();
        this.isPaused = true;
      }
      this.syncUI();
    });

    this.upscrollToggleEl.addEventListener('change', () => {
      this.upscrollToggleEl.blur();
      this.callbacks.onToggleUpscroll(this.upscrollToggleEl.checked);
      this.syncUI();
    });

    // Click on preview canvas taps lane matching horizontal coordinate
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.isOpen) return;
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const relX = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 0.999);
      const lane = Math.floor(relX * 4) as Lane;
      this.triggerLaneTap(lane);
    });
    window.addEventListener('pointerup', () => {
      if (this.isOpen) {
        for (let lane = 0; lane < 4; lane++) {
          if (this.heldLanes[lane]) {
            this.triggerLaneRelease(lane as Lane);
          }
        }
      }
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
    const lane = getLaneForKeyCode(keybinds, e.code);
    if (lane !== undefined) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      this.triggerLaneTap(lane);
      return;
    }

    if (e.code === 'ArrowLeft' || e.code === 'ArrowDown') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.callbacks.onChangeScrollApproachMs(
        clamp(st.scrollApproachMs + 10, MIN_APPROACH_MS, MAX_APPROACH_MS),
      );
      this.syncUI();
    } else if (e.code === 'ArrowRight' || e.code === 'ArrowUp') {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.callbacks.onChangeScrollApproachMs(
        clamp(st.scrollApproachMs - 10, MIN_APPROACH_MS, MAX_APPROACH_MS),
      );
      this.syncUI();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (!this.isOpen) return;
    const st = this.callbacks.getState();
    const lane = getLaneForKeyCode(st.keybinds ?? DEFAULT_LANE_KEYBINDS, e.code);
    if (lane !== undefined) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.triggerLaneRelease(lane);
    }
  };

  private triggerLaneTap(lane: Lane): void {
    this.heldLanes[lane] = true;
    const trackMs = this.getTrackTimeMs();
    const st = this.callbacks.getState();

    // Find closest note in this lane within ±140ms to give crisp visual/audio feedback
    const beatMs = 60000 / this.previewBpm;
    const stepMs = beatMs / 4;
    const barMs = stepMs * 16;
    const centerBar = Math.floor(trackMs / barMs);

    let hitKey: string | null = null;
    let hitPattern: PreviewNotePattern | null = null;
    let hitNoteMs = 0;
    let bestErr = 145;

    for (let bar = Math.max(0, centerBar - 1); bar <= centerBar + 1; bar++) {
      for (let i = 0; i < PREVIEW_PATTERN.length; i++) {
        const p = PREVIEW_PATTERN[i];
        if (p.lane !== lane) continue;
        const key = `${bar}_${i}`;
        if (this.clearedNoteKeys.has(key) || this.activeHoldsByLane[lane]?.key === key) continue;
        const noteMs = bar * barMs + p.step16 * stepMs;
        const err = Math.abs(trackMs - noteMs);
        if (err < bestErr) {
          bestErr = err;
          hitKey = key;
          hitPattern = p;
          hitNoteMs = noteMs;
        }
      }
    }

    const isJunkHit = Boolean(hitPattern?.isJunk);
    if (hitKey && hitPattern) {
      if (hitPattern.isHold && hitPattern.holdSteps) {
        this.activeHoldsByLane[lane] = {
          key: hitKey,
          lane,
          endMs: hitNoteMs + hitPattern.holdSteps * stepMs,
          isJunk: isJunkHit,
        };
      } else {
        this.clearedNoteKeys.add(hitKey);
        if (this.clearedNoteKeys.size > 160) {
          this.clearedNoteKeys.clear();
        }
      }
    }

    const flashColor = hitKey ? (isJunkHit ? '#fb923c' : '#38bdf8') : '#94a3b8';
    this.flashes.push({
      lane,
      startPerfMs: performance.now(),
      durationMs: 185,
      color: flashColor,
    });

    if (hitKey && st.hitsoundEnabled) {
      const { ctx, synth } = this.callbacks.getAudio();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      if (isJunkHit) {
        synth.playSfx('hit_junk', 0.58, st.hitsoundOffsetMs);
      } else {
        synth.playCalibrationHit('purePerfect', 0.58, st.hitsoundOffsetMs);
      }
    }
  }

  private triggerLaneRelease(lane: Lane): void {
    this.heldLanes[lane] = false;
    const hold = this.activeHoldsByLane[lane];
    if (!hold) return;

    const trackMs = this.getTrackTimeMs();
    const st = this.callbacks.getState();
    this.activeHoldsByLane[lane] = null;
    this.clearedNoteKeys.add(hold.key);

    const isOk = Math.abs(trackMs - hold.endMs) <= 190;
    this.flashes.push({
      lane,
      startPerfMs: performance.now(),
      durationMs: 185,
      color: isOk ? (hold.isJunk ? '#fb923c' : '#38bdf8') : '#f43f5e',
    });

    if (st.hitsoundEnabled) {
      const { ctx, synth } = this.callbacks.getAudio();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      synth.playSfx(isOk ? 'hit_hold_ok' : 'hit_hold_break', 0.45, st.hitsoundOffsetMs);
    }
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.isPaused = false;
    this.heldLanes = [false, false, false, false];
    this.activeHoldsByLane = [null, null, null, null];
    this.clearedNoteKeys.clear();
    this.flashes = [];
    this.pausedTrackMs = 0;
    this.previewOriginPerfMs = performance.now();

    this.rootEl.classList.remove('hidden');
    this.resizeCanvas();
    animateModalOpenAfterLayout(this.rootEl);
    this.syncUI();
    this.rafId = requestAnimationFrame(this.renderLoop);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.heldLanes = [false, false, false, false];
    this.activeHoldsByLane = [null, null, null, null];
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

  private getTrackTimeMs(): number {
    if (this.isPaused) return this.pausedTrackMs;
    return Math.max(0, performance.now() - this.previewOriginPerfMs);
  }

  syncUI(): void {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const keybinds = st.keybinds ?? DEFAULT_LANE_KEYBINDS;
    const ms = Math.round(st.scrollApproachMs);
    const osuSpd = approachMsToOsuSpeed(ms);

    if (this.subtitleEl) {
      this.subtitleEl.textContent = t(loc, 'scroll_subtitle', {
        keys: formatKeybindsSummary(keybinds, ' / '),
      });
    }

    this.msValEl.textContent = `${ms} ms`;
    this.speedBigEl.textContent = `${ms} ms`;
    this.osuEquivEl.textContent = t(loc, 'scroll_osu_equiv', { spd: osuSpd.toFixed(1) });
    this.upscrollToggleEl.checked = st.upscroll;

    let tierKey:
      | 'scroll_tier_slow'
      | 'scroll_tier_standard'
      | 'scroll_tier_fast'
      | 'scroll_tier_hyper' = 'scroll_tier_standard';
    let badgeColor = '#38bdf8';
    if (ms >= 800) {
      tierKey = 'scroll_tier_slow';
      badgeColor = '#4ade80';
    } else if (ms >= 550) {
      tierKey = 'scroll_tier_standard';
      badgeColor = '#38bdf8';
    } else if (ms >= 400) {
      tierKey = 'scroll_tier_fast';
      badgeColor = '#fbbf24';
    } else {
      tierKey = 'scroll_tier_hyper';
      badgeColor = '#f43f5e';
    }
    this.speedBadgeEl.textContent = t(loc, tierKey);
    this.speedBadgeEl.style.color = badgeColor;
    this.speedBadgeEl.style.borderColor = badgeColor;

    this.togglePlayBtn.textContent = t(
      loc,
      this.isPaused ? 'scroll_btn_resume' : 'scroll_btn_pause',
    );

    this.rootEl.querySelectorAll<HTMLButtonElement>('button[data-scroll-preset]').forEach((btn) => {
      const pVal = Number(btn.dataset.scrollPreset || 0);
      btn.classList.toggle('active', Math.abs(pVal - ms) <= 5);
    });

    this.rootEl.querySelectorAll<HTMLButtonElement>('button[data-scroll-bpm]').forEach((btn) => {
      const bVal = Number(btn.dataset.scrollBpm || 150);
      btn.classList.toggle('active', bVal === this.previewBpm);
    });
  }

  private resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(180, Math.floor(rect.width || 220));
    const h = Math.max(260, Math.floor(rect.height || 336));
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
    this.renderPreviewHighway();
    this.rafId = requestAnimationFrame(this.renderLoop);
  };

  private renderPreviewHighway(): void {
    const ctx = this.ctx2d;
    const w = this.canvasW;
    const h = this.canvasH;
    const st = this.callbacks.getState();
    const trackMs = this.getTrackTimeMs();
    const nowPerf = performance.now();

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const padX = 12;
    const topY = 10;
    const botY = h - 10;
    const highW = w - padX * 2;
    const highH = botY - topY;
    const laneW = highW / 4;
    const judgeY = st.upscroll ? topY + Math.round(highH * 0.16) : topY + Math.round(highH * 0.84);
    const travelDist = st.upscroll ? botY - judgeY : judgeY - topY;
    const pxPerMs = travelDist / st.scrollApproachMs;

    const timeToY = (tMs: number) => {
      const dt = tMs - trackMs;
      return st.upscroll ? judgeY + dt * pxPerMs : judgeY - dt * pxPerMs;
    };

    // Highway background
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(padX, topY, highW, highH);

    // Key beams
    for (let lane = 0; lane < 4; lane++) {
      if (!this.heldLanes[lane]) continue;
      const lx = padX + lane * laneW;
      const isOuter = lane === 0 || lane === 3;
      const grad = ctx.createLinearGradient(lx, topY, lx, judgeY);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(1, isOuter ? 'rgba(248, 250, 252, 0.24)' : 'rgba(56, 189, 248, 0.28)');
      ctx.fillStyle = grad;
      ctx.fillRect(lx, topY, laneW, highH);
    }

    // Lane dividers
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let l = 1; l < 4; l++) {
      ctx.beginPath();
      ctx.moveTo(padX + l * laneW, topY);
      ctx.lineTo(padX + l * laneW, botY);
      ctx.stroke();
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(padX, topY, highW, highH);
    ctx.clip();

    const beatMs = 60000 / this.previewBpm;
    const stepMs = beatMs / 4;
    const barMs = stepMs * 16;

    // Beat & bar grid lines
    const minVisibleMs = trackMs - 200;
    const maxVisibleMs = trackMs + st.scrollApproachMs + 220;
    const minBeat = Math.max(0, Math.floor(minVisibleMs / beatMs));
    const maxBeat = Math.ceil(maxVisibleMs / beatMs);
    for (let b = minBeat; b <= maxBeat; b++) {
      const bt = b * beatMs;
      const by = timeToY(bt);
      const isBar = b % 4 === 0;
      ctx.strokeStyle = isBar ? 'rgba(148, 163, 184, 0.26)' : 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = isBar ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(padX, by);
      ctx.lineTo(padX + highW, by);
      ctx.stroke();
    }

    const noteSkin: NoteSkinId = st.noteSkin ?? 'n1_prism';
    const factionCol = st.playerSide === 'right'
      ? MASTER_THEME_TOKENS.colors.red2P
      : MASTER_THEME_TOKENS.colors.blue1P;
    const noteH = 13;

    // Judgement line & atomic receptors
    drawAtomicReceptors(
      ctx,
      noteSkin,
      padX,
      laneW,
      judgeY,
      noteH,
      this.heldLanes,
      factionCol,
      false,
      st.upscroll,
      true,
      4,
      getLaneKeyLabels(st.keybinds ?? DEFAULT_LANE_KEYBINDS),
    );

    // Auto-expire overheld preview LNs past endMs + 190ms
    for (let lane = 0; lane < 4; lane++) {
      const hold = this.activeHoldsByLane[lane];
      if (hold && trackMs > hold.endMs + 190) {
        this.activeHoldsByLane[lane] = null;
        this.clearedNoteKeys.add(hold.key);
        this.flashes.push({
          lane: lane as Lane,
          startPerfMs: nowPerf,
          durationMs: 185,
          color: '#ff3355',
        });
      }
    }

    // Preview notes over visible bars
    const minBar = Math.max(0, Math.floor((minVisibleMs - barMs) / barMs));
    const maxBar = Math.ceil(maxVisibleMs / barMs);
    for (let bar = minBar; bar <= maxBar; bar++) {
      for (let i = 0; i < PREVIEW_PATTERN.length; i++) {
        const p = PREVIEW_PATTERN[i];
        const key = `${bar}_${i}`;
        if (this.clearedNoteKeys.has(key)) continue;

        const isHolding = this.activeHoldsByLane[p.lane]?.key === key;
        const noteMs = bar * barMs + p.step16 * stepMs;
        const endMs = p.isHold && p.holdSteps ? noteMs + p.holdSteps * stepMs : null;
        if (!isHolding && ((endMs ?? noteMs) < trackMs - 40 || noteMs > maxVisibleMs)) continue;

        const nx = padX + p.lane * laneW + 4;
        const nw = laneW - 8;
        const isOuter = p.lane === 0 || p.lane === 3;
        const ny = isHolding ? judgeY : timeToY(noteMs);
        const isOverhold = Boolean(isHolding && endMs !== null && trackMs > endMs);

        if (endMs !== null) {
          const tailY = timeToY(endMs);
          const validBody = !isHolding || (st.upscroll ? tailY >= judgeY : tailY <= judgeY);
          if (validBody) {
            const bodyTop = Math.min(ny, tailY);
            const bodyBot = Math.max(ny, tailY);
            drawAtomicHoldBody(ctx, noteSkin, nx, nw, bodyTop, bodyBot, isOuter, Boolean(p.isJunk), false);
          }
        }

        if (isOverhold) {
          ctx.fillStyle = '#fbbf24';
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.5;
          this.roundRect(nx, ny - noteH / 2, nw, noteH, 3, true, true);
        } else {
          drawAtomicNoteHead(ctx, noteSkin, nx, ny, nw, noteH, isOuter, Boolean(p.isJunk), false);
        }
      }
    }

    // Active hold sustain aura at receptor
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let lane = 0; lane < 4; lane++) {
      const hold = this.activeHoldsByLane[lane];
      if (!hold) continue;
      const cx = padX + lane * laneW + laneW / 2;
      const pulse = 0.65 + 0.35 * Math.sin(trackMs * 0.032);
      const rad = laneW * 0.55 * pulse;
      const grad = ctx.createRadialGradient(cx, judgeY, 2, cx, judgeY, rad);
      grad.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
      grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.36)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, judgeY, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Tap shockwaves
    this.flashes = this.flashes.filter((f) => nowPerf - f.startPerfMs <= f.durationMs);
    for (const f of this.flashes) {
      const p = clamp((nowPerf - f.startPerfMs) / f.durationMs, 0, 1);
      const inv = 1 - p;
      const expand = 10 * (1 - inv * inv);
      const cx = padX + f.lane * laneW + laneW / 2;
      const fw = laneW - 6 + expand;
      const fh = noteH + expand * 0.7;
      ctx.save();
      ctx.globalAlpha = inv * 0.85;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2;
      this.roundRect(cx - fw / 2, judgeY - fh / 2, fw, fh, 4, false, true);
      ctx.restore();
    }

    ctx.restore();

    // Outer border (faction-tinted)
    ctx.strokeStyle = factionCol;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(padX, topY, highW, highH);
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
