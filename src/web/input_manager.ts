import type { Lane } from '../core/types.ts';
import {
  DEFAULT_KEYBIND_CONFIG,
  type KeybindConfig,
  buildKeyToLaneMap,
} from './keybinds.ts';

export interface InputCallbacks {
  onLaneDown: (lane: Lane, eventTimeStamp: number) => void;
  onLaneUp: (lane: Lane, eventTimeStamp: number) => void;
  onFire: (eventTimeStamp: number) => void;
  onTogglePause: () => void;
  onToggleDebug: () => void;
  onQuickRestart?: () => void;
}

/**
 * Low-latency 4K Mania + Battle Attack Keyboard Input Manager.
 * Default layout: D / F / J / K for lanes 0..3, Space for Attack/Cancel Burst (all customizable).
 */
export class InputManager {
  private activeKeys = new Set<string>();
  private enabled = false;
  private keyToLane: Record<string, Lane>;
  private fireKeyCode: string;

  constructor(
    private readonly callbacks: InputCallbacks,
    initialKeybinds: KeybindConfig = DEFAULT_KEYBIND_CONFIG,
  ) {
    this.keyToLane = buildKeyToLaneMap(initialKeybinds.lanes);
    this.fireKeyCode = initialKeybinds.fire;
  }

  setKeybinds(config: KeybindConfig): void {
    this.releaseAll();
    this.keyToLane = buildKeyToLaneMap(config.lanes);
    this.fireKeyCode = config.fire;
  }

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.releaseAll();
    }
  }

  private releaseAll(): void {
    const now = performance.now();
    for (const code of Array.from(this.activeKeys)) {
      const lane = this.keyToLane[code];
      if (lane !== undefined) {
        this.callbacks.onLaneUp(lane, now);
      }
    }
    this.activeKeys.clear();
  }

  private handleBlur = (): void => {
    this.releaseAll();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'F2') {
      e.preventDefault();
      this.callbacks.onToggleDebug();
      return;
    }
    if (!this.enabled) return;

    if (e.code === 'Escape') {
      e.preventDefault();
      this.callbacks.onTogglePause();
      return;
    }

    if (e.repeat) return;

    const lane = this.keyToLane[e.code];
    if (lane !== undefined) {
      e.preventDefault();
      this.activeKeys.add(e.code);
      this.callbacks.onLaneDown(lane, e.timeStamp);
      return;
    }

    if (e.code === this.fireKeyCode) {
      e.preventDefault();
      this.callbacks.onFire(e.timeStamp);
      return;
    }

    if (
      e.code === 'Backquote' &&
      this.callbacks.onQuickRestart &&
      this.keyToLane[e.code] === undefined &&
      this.fireKeyCode !== e.code
    ) {
      e.preventDefault();
      this.callbacks.onQuickRestart();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    const lane = this.keyToLane[e.code];
    if (lane !== undefined) {
      e.preventDefault();
      this.activeKeys.delete(e.code);
      this.callbacks.onLaneUp(lane, e.timeStamp);
    }
  };
}
