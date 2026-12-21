import type { Lane } from '../core/types.ts';
import { type Locale, t } from './i18n.ts';
import {
  DEFAULT_LANE_KEYBINDS,
  KEYBIND_PRESETS,
  type LaneKeybinds,
  assignLaneKeybind,
  formatKeyCodeLabel,
  getLaneForKeyCode,
  keybindsEqual,
} from './keybinds.ts';
import { animateModalOpenAfterLayout } from './page_transitions.ts';
import type { PlayerSide } from './visual_theme.ts';

export interface KeybindsModalState {
  locale: Locale;
  keybinds: LaneKeybinds;
  playerSide?: PlayerSide;
}

export interface KeybindsModalCallbacks {
  getState: () => KeybindsModalState;
  onChangeKeybinds: (next: LaneKeybinds) => void;
  onClose?: () => void;
}

type StatusFeedback =
  | { kind: 'idle' }
  | { kind: 'listening'; lane: Lane }
  | { kind: 'bound'; lane: Lane; label: string }
  | { kind: 'swapped'; lane: Lane; label: string; otherLane: Lane }
  | { kind: 'rejected_space' }
  | { kind: 'rejected_system' }
  | { kind: 'cancelled' }
  | { kind: 'preset'; label: string }
  | { kind: 'reset' };

/**
 * Native <dialog>-backed 4K Keybinds Configuration Modal.
 * Displays all 4 lanes with dedicated per-lane Record controls, duplicate auto-swap,
 * Escape-to-cancel recording (without closing dialog), and live idle key-test highlights.
 */
export class KeybindsModal {
  private isOpen = false;
  private recordingLane: Lane | null = null;
  private suppressNextCancel = false;
  private heldLanes: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  private statusFeedback: StatusFeedback = { kind: 'idle' };

  private slotEls: HTMLElement[] = [];
  private laneLabelEls: HTMLElement[] = [];
  private keyTextEls: HTMLElement[] = [];
  private keyCodeEls: HTMLElement[] = [];
  private recordBtnEls: HTMLButtonElement[] = [];
  private recordTextEls: HTMLElement[] = [];
  private presetBtnEls: HTMLButtonElement[] = [];
  private statusEl: HTMLElement;

  constructor(
    private readonly dialogEl: HTMLDialogElement,
    private readonly callbacks: KeybindsModalCallbacks,
  ) {
    for (let i = 0; i < 4; i++) {
      this.slotEls.push(dialogEl.querySelector(`[data-lane="${i}"]`) as HTMLElement);
      this.laneLabelEls.push(dialogEl.querySelector(`[data-lane-label="${i}"]`) as HTMLElement);
      this.keyTextEls.push(dialogEl.querySelector(`[data-key-text="${i}"]`) as HTMLElement);
      this.keyCodeEls.push(dialogEl.querySelector(`[data-key-code="${i}"]`) as HTMLElement);
      this.recordBtnEls.push(
        dialogEl.querySelector(`button[data-record-lane="${i}"]`) as HTMLButtonElement,
      );
      this.recordTextEls.push(dialogEl.querySelector(`[data-record-text="${i}"]`) as HTMLElement);
    }
    this.presetBtnEls = Array.from(
      dialogEl.querySelectorAll<HTMLButtonElement>('button[data-keybind-preset]'),
    );
    this.statusEl = dialogEl.querySelector('#keybinds-status') as HTMLElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.dialogEl.querySelector('#btn-keybinds-close')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });
    this.dialogEl.querySelector('#btn-keybinds-done')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });

    // Dedicated Record button per lane
    this.recordBtnEls.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        btn.blur();
        this.toggleRecording(idx as Lane);
      });
    });

    // Clicking the keycap itself also toggles recording for that lane
    this.dialogEl.querySelectorAll<HTMLButtonElement>('button[data-keycap-lane]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const lane = Number(btn.dataset.keycapLane) as Lane;
        this.toggleRecording(lane);
      });
    });

    // Quick preset chips (DFJK / ASKL / ZX./)
    this.presetBtnEls.forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const presetId = btn.dataset.keybindPreset;
        const preset = KEYBIND_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        this.recordingLane = null;
        this.statusFeedback = { kind: 'preset', label: preset.label };
        this.callbacks.onChangeKeybinds([...preset.keys] as LaneKeybinds);
        this.syncUI();
      });
    });

    // Reset Defaults button
    this.dialogEl.querySelector('#btn-keybinds-reset')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.recordingLane = null;
      this.statusFeedback = { kind: 'reset' };
      this.callbacks.onChangeKeybinds([...DEFAULT_LANE_KEYBINDS] as LaneKeybinds);
      this.syncUI();
    });

    // Prevent Escape from closing <dialog> while recording a key
    this.dialogEl.addEventListener('cancel', (e) => {
      if (this.recordingLane !== null || this.suppressNextCancel) {
        e.preventDefault();
      }
    });

    // Synchronize state whenever <dialog> closes (button, Esc, or light dismiss)
    this.dialogEl.addEventListener('close', () => {
      this.isOpen = false;
      this.recordingLane = null;
      this.suppressNextCancel = false;
      this.heldLanes = [false, false, false, false];
      this.dialogEl.returnValue = '';
      this.syncPressedState();
      this.callbacks.onClose?.();
    });

    // Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g. Safari)
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e: PointerEvent): boolean => {
        const r = this.dialogEl.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      this.dialogEl.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e);
      });
      this.dialogEl.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e)) {
          this.close();
        }
        pressedOutside = false;
      });
    }

    window.addEventListener('keydown', this.handleKeyDown, true);
    window.addEventListener('keyup', this.handleKeyUp, true);
    window.addEventListener('blur', this.handleBlur);
  }

  private toggleRecording(lane: Lane): void {
    this.heldLanes = [false, false, false, false];
    if (this.recordingLane === lane) {
      this.recordingLane = null;
      this.statusFeedback = { kind: 'cancelled' };
    } else {
      this.recordingLane = lane;
      this.statusFeedback = { kind: 'listening', lane };
    }
    this.syncUI();
  }

  private handleBlur = (): void => {
    if (!this.isModalOpen()) return;
    this.heldLanes = [false, false, false, false];
    this.syncPressedState();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.isModalOpen()) return;

    if (this.recordingLane !== null) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;

      if (e.code === 'Escape') {
        this.suppressNextCancel = true;
        window.setTimeout(() => {
          this.suppressNextCancel = false;
        }, 0);
        this.recordingLane = null;
        this.statusFeedback = { kind: 'cancelled' };
        this.syncUI();
        return;
      }

      const st = this.callbacks.getState();
      const targetLane = this.recordingLane;
      const result = assignLaneKeybind(st.keybinds, targetLane, e.code);
      if (!result.accepted) {
        this.statusFeedback = {
          kind: result.reason === 'reserved_space' ? 'rejected_space' : 'rejected_system',
        };
        this.syncUI();
        return;
      }

      this.recordingLane = null;
      const label = formatKeyCodeLabel(e.code);
      if (result.swappedWithLane !== null) {
        this.statusFeedback = {
          kind: 'swapped',
          lane: targetLane,
          label,
          otherLane: result.swappedWithLane,
        };
      } else {
        this.statusFeedback = { kind: 'bound', lane: targetLane, label };
      }
      this.callbacks.onChangeKeybinds(result.keybinds);
      this.syncUI();
      return;
    }

    // Idle mode: let <dialog> handle Escape natively, but prevent main screen navigation from seeing it
    if (e.code === 'Escape') {
      e.stopPropagation();
      return;
    }

    // Idle mode: live key-test flash for the 4 currently bound lane keys
    const st = this.callbacks.getState();
    const lane = getLaneForKeyCode(st.keybinds, e.code);
    if (lane !== undefined) {
      e.preventDefault();
      e.stopPropagation();
      if (!this.heldLanes[lane]) {
        this.heldLanes[lane] = true;
        this.syncPressedState();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (!this.isModalOpen() || this.recordingLane !== null) return;
    const st = this.callbacks.getState();
    const lane = getLaneForKeyCode(st.keybinds, e.code);
    if (lane !== undefined) {
      e.preventDefault();
      e.stopPropagation();
      if (this.heldLanes[lane]) {
        this.heldLanes[lane] = false;
        this.syncPressedState();
      }
    }
  };

  open(): void {
    if (this.isModalOpen()) return;
    this.recordingLane = null;
    this.suppressNextCancel = false;
    this.heldLanes = [false, false, false, false];
    this.statusFeedback = { kind: 'idle' };
    this.isOpen = true;

    if (!this.dialogEl.open) {
      this.dialogEl.showModal();
    }
    animateModalOpenAfterLayout(this.dialogEl);
    this.syncUI();
  }

  close(): void {
    this.recordingLane = null;
    if (this.dialogEl.open) {
      this.dialogEl.close();
    } else {
      this.isOpen = false;
    }
  }

  isModalOpen(): boolean {
    return this.isOpen && this.dialogEl.open;
  }

  private syncPressedState(): void {
    for (let i = 0; i < 4; i++) {
      this.slotEls[i]?.classList.toggle('is-pressed', this.heldLanes[i]);
    }
  }

  syncUI(): void {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const keys = st.keybinds;

    for (let i = 0; i < 4; i++) {
      const isRecording = this.recordingLane === i;
      const code = keys[i];
      const label = formatKeyCodeLabel(code);

      this.slotEls[i].classList.toggle('is-recording', isRecording);
      this.slotEls[i].classList.toggle('is-pressed', !isRecording && this.heldLanes[i]);
      this.laneLabelEls[i].textContent = t(loc, 'keybinds_lane_label', { n: i + 1 });
      this.keyTextEls[i].textContent = isRecording ? t(loc, 'keybinds_press_any') : label;
      this.keyTextEls[i].classList.toggle('is-prompt', isRecording);
      this.keyCodeEls[i].textContent = isRecording ? 'ESC' : code;

      const recBtn = this.recordBtnEls[i];
      recBtn.classList.toggle('is-recording', isRecording);
      recBtn.setAttribute('aria-pressed', String(isRecording));
      this.recordTextEls[i].textContent = t(
        loc,
        isRecording ? 'keybinds_btn_recording' : 'keybinds_btn_record',
      );
    }

    this.presetBtnEls.forEach((btn) => {
      const preset = KEYBIND_PRESETS.find((p) => p.id === btn.dataset.keybindPreset);
      btn.classList.toggle('active', Boolean(preset && keybindsEqual(preset.keys, keys)));
    });

    this.renderStatus(loc);
  }

  private renderStatus(loc: Locale): void {
    const fb = this.statusFeedback;
    let text = '';
    let toneClass = '';

    switch (fb.kind) {
      case 'idle':
        text = t(loc, 'keybinds_status_idle');
        break;
      case 'listening':
        text = t(loc, 'keybinds_status_listening', { n: fb.lane + 1 });
        toneClass = 'is-listening';
        break;
      case 'bound':
        text = t(loc, 'keybinds_status_bound', { n: fb.lane + 1, key: fb.label });
        toneClass = 'is-ok';
        break;
      case 'swapped':
        text = t(loc, 'keybinds_status_swapped', {
          n: fb.lane + 1,
          key: fb.label,
          other: fb.otherLane + 1,
        });
        toneClass = 'is-ok';
        break;
      case 'rejected_space':
        text = t(loc, 'keybinds_status_rejected_space');
        toneClass = 'is-error';
        break;
      case 'rejected_system':
        text = t(loc, 'keybinds_status_rejected_system');
        toneClass = 'is-error';
        break;
      case 'cancelled':
        text = t(loc, 'keybinds_status_cancelled');
        break;
      case 'preset':
        text = t(loc, 'keybinds_status_preset', { preset: fb.label });
        toneClass = 'is-ok';
        break;
      case 'reset':
        text = t(loc, 'keybinds_status_reset');
        toneClass = 'is-ok';
        break;
    }

    this.statusEl.textContent = text;
    this.statusEl.className = toneClass ? `keybinds-status ${toneClass}` : 'keybinds-status';
  }
}
