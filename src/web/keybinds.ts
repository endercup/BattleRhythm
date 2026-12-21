import type { Lane } from '../core/types.ts';

export type LaneKeybinds = [string, string, string, string];

export const DEFAULT_LANE_KEYBINDS: LaneKeybinds = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
export const DEFAULT_FIRE_KEY = 'Space';

export interface KeybindConfig {
  lanes: LaneKeybinds;
  fire: string;
}

export const DEFAULT_KEYBIND_CONFIG: KeybindConfig = {
  lanes: [...DEFAULT_LANE_KEYBINDS],
  fire: DEFAULT_FIRE_KEY,
};

export type KeybindTarget = Lane | 'fire';

export interface KeybindPreset {
  id: 'dfjk' | 'askl' | 'zxdot';
  label: string;
  keys: LaneKeybinds;
}

export const KEYBIND_PRESETS: readonly KeybindPreset[] = [
  { id: 'dfjk', label: 'DFJK', keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'] },
  { id: 'askl', label: 'ASKL', keys: ['KeyA', 'KeyS', 'KeyK', 'KeyL'] },
  { id: 'zxdot', label: 'ZX./', keys: ['KeyZ', 'KeyX', 'Period', 'Slash'] },
];

export type KeyRejectionReason = 'reserved_system' | 'invalid';

const RESERVED_SYSTEM_CODES = new Set<string>([
  'Escape',
  'Tab',
  'Enter',
  'NumpadEnter',
  'Backspace',
  'Delete',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'ContextMenu',
  'PrintScreen',
  'Pause',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
]);

const FUNCTION_KEY_RE = /^F([1-9]|1[0-2])$/;

export function getKeyRejectionReason(code: string): KeyRejectionReason | null {
  if (!code || code === 'Unidentified') return 'invalid';
  if (RESERVED_SYSTEM_CODES.has(code) || FUNCTION_KEY_RE.test(code)) {
    return 'reserved_system';
  }
  return null;
}

export function isBindableKeyCode(code: string): boolean {
  return getKeyRejectionReason(code) === null;
}

export function sanitizeLaneKeybinds(raw: unknown): LaneKeybinds {
  if (!Array.isArray(raw) || raw.length !== 4) {
    return [...DEFAULT_LANE_KEYBINDS];
  }
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !isBindableKeyCode(item) || seen.has(item)) {
      return [...DEFAULT_LANE_KEYBINDS];
    }
    seen.add(item);
    normalized.push(item);
  }
  return [normalized[0], normalized[1], normalized[2], normalized[3]];
}

export function sanitizeKeybindConfig(rawLanes: unknown, rawFire?: unknown): KeybindConfig {
  const lanes = sanitizeLaneKeybinds(rawLanes);
  if (typeof rawFire === 'string' && isBindableKeyCode(rawFire) && !lanes.includes(rawFire)) {
    return { lanes, fire: rawFire };
  }
  if (!lanes.includes(DEFAULT_FIRE_KEY)) {
    return { lanes, fire: DEFAULT_FIRE_KEY };
  }
  return {
    lanes: [...DEFAULT_LANE_KEYBINDS],
    fire: DEFAULT_FIRE_KEY,
  };
}

export type AssignKeybindResult =
  | { accepted: true; config: KeybindConfig; swappedWith: KeybindTarget | null }
  | { accepted: false; config: KeybindConfig; reason: KeyRejectionReason };

function cloneConfig(c: KeybindConfig): KeybindConfig {
  return {
    lanes: [c.lanes[0], c.lanes[1], c.lanes[2], c.lanes[3]],
    fire: c.fire,
  };
}

export function assignKeybind(
  current: KeybindConfig,
  target: KeybindTarget,
  code: string,
): AssignKeybindResult {
  const next = cloneConfig(current);
  const reason = getKeyRejectionReason(code);
  if (reason !== null) {
    return { accepted: false, config: next, reason };
  }

  const prevCode = target === 'fire' ? current.fire : current.lanes[target];
  if (prevCode === code) {
    return { accepted: true, config: next, swappedWith: null };
  }

  let other: KeybindTarget | null = null;
  for (let i = 0; i < 4; i++) {
    if (target !== i && current.lanes[i] === code) {
      other = i as Lane;
      break;
    }
  }
  if (other === null && target !== 'fire' && current.fire === code) {
    other = 'fire';
  }

  if (target === 'fire') {
    next.fire = code;
  } else {
    next.lanes[target] = code;
  }

  if (other !== null) {
    if (other === 'fire') {
      next.fire = prevCode;
    } else {
      next.lanes[other] = prevCode;
    }
  }

  return { accepted: true, config: next, swappedWith: other };
}

export function applyLanePreset(
  current: KeybindConfig,
  presetKeys: LaneKeybinds,
): KeybindConfig {
  const lanes: LaneKeybinds = [presetKeys[0], presetKeys[1], presetKeys[2], presetKeys[3]];
  const fire = lanes.includes(current.fire) ? DEFAULT_FIRE_KEY : current.fire;
  return { lanes, fire };
}

export function buildKeyToLaneMap(keybinds: LaneKeybinds): Record<string, Lane> {
  return {
    [keybinds[0]]: 0,
    [keybinds[1]]: 1,
    [keybinds[2]]: 2,
    [keybinds[3]]: 3,
  };
}

export function getLaneForKeyCode(keybinds: LaneKeybinds, code: string): Lane | undefined {
  for (let i = 0; i < 4; i++) {
    if (keybinds[i] === code) return i as Lane;
  }
  return undefined;
}

const KEY_CODE_LABELS: Record<string, string> = {
  Space: 'SPACE',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  IntlBackslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ShiftLeft: 'L⇧',
  ShiftRight: 'R⇧',
  NumpadAdd: 'N+',
  NumpadSubtract: 'N-',
  NumpadMultiply: 'N*',
  NumpadDivide: 'N/',
  NumpadDecimal: 'N.',
};

export function formatKeyCodeLabel(code: string): string {
  if (code in KEY_CODE_LABELS) return KEY_CODE_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `N${code.slice(6)}`;
  return code.trim().toUpperCase().slice(0, 6) || '?';
}

export function getLaneKeyLabels(keybinds: LaneKeybinds): [string, string, string, string] {
  return [
    formatKeyCodeLabel(keybinds[0]),
    formatKeyCodeLabel(keybinds[1]),
    formatKeyCodeLabel(keybinds[2]),
    formatKeyCodeLabel(keybinds[3]),
  ];
}

export function formatKeybindsSummary(keybinds: LaneKeybinds, separator = ' · '): string {
  return getLaneKeyLabels(keybinds).join(separator);
}

export function formatAllKeybindsSummary(config: KeybindConfig): string {
  return `${formatKeybindsSummary(config.lanes)} + ${formatKeyCodeLabel(config.fire)}`;
}

export function keybindsEqual(a: LaneKeybinds, b: LaneKeybinds): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}
