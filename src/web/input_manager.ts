import type { Lane } from '../core/types.ts';

export interface InputCallbacks {
  onLaneDown: (lane: Lane, eventTimeStamp: number) => void;
  onLaneUp: (lane: Lane, eventTimeStamp: number) => void;
  onFire: (eventTimeStamp: number) => void;
  onTogglePause: () => void;
  onToggleDebug: () => void;
}

const KEY_TO_LANE: Record<string, Lane> = {
  KeyD: 0,
  KeyF: 1,
  KeyJ: 2,
  KeyK: 3,
};

/**
 * Low-latency 4K Mania + Battle Attack Keyboard Input Manager.
 * Default layout: D / F / J / K for lanes 0..3, Space for Attack/Cancel Burst.
 */
export class InputManager {
  private activeKeys = new Set<string>();
  private enabled = false;

  constructor(private readonly callbacks: InputCallbacks) {}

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
      const lane = KEY_TO_LANE[code];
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

    const lane = KEY_TO_LANE[e.code];
    if (lane !== undefined) {
      e.preventDefault();
      this.activeKeys.add(e.code);
      this.callbacks.onLaneDown(lane, e.timeStamp);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.callbacks.onFire(e.timeStamp);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (!this.enabled) return;
    const lane = KEY_TO_LANE[e.code];
    if (lane !== undefined) {
      e.preventDefault();
      this.activeKeys.delete(e.code);
      this.callbacks.onLaneUp(lane, e.timeStamp);
    }
  };
}
