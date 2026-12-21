import assert from 'node:assert/strict';
import { drawAtomicReceptors } from '../src/web/atomic_painters.ts';
import { type Locale, t } from '../src/web/i18n.ts';
import {
  DEFAULT_FIRE_KEY,
  DEFAULT_KEYBIND_CONFIG,
  DEFAULT_LANE_KEYBINDS,
  KEYBIND_PRESETS,
  type KeybindConfig,
  type LaneKeybinds,
  applyLanePreset,
  assignKeybind,
  buildKeyToLaneMap,
  formatAllKeybindsSummary,
  formatKeyCodeLabel,
  formatKeybindsSummary,
  getKeyRejectionReason,
  getLaneForKeyCode,
  getLaneKeyLabels,
  isBindableKeyCode,
  keybindsEqual,
  sanitizeKeybindConfig,
  sanitizeLaneKeybinds,
} from '../src/web/keybinds.ts';

Deno.test('keybinds: defaults and presets are valid and distinct 4K + fire layouts', () => {
  assert.deepEqual(DEFAULT_LANE_KEYBINDS, ['KeyD', 'KeyF', 'KeyJ', 'KeyK']);
  assert.equal(DEFAULT_FIRE_KEY, 'Space');
  assert.deepEqual(DEFAULT_KEYBIND_CONFIG, {
    lanes: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
    fire: 'Space',
  });
  assert.equal(KEYBIND_PRESETS.length, 3);
  for (const preset of KEYBIND_PRESETS) {
    assert.equal(preset.keys.length, 4);
    assert.equal(new Set(preset.keys).size, 4);
    for (const code of preset.keys) {
      assert.equal(isBindableKeyCode(code), true, `Preset ${preset.id} has invalid key ${code}`);
    }
  }
});

Deno.test('keybinds: getKeyRejectionReason blocks reserved system keys while allowing Space and gameplay keys', () => {
  assert.equal(getKeyRejectionReason('Escape'), 'reserved_system');
  assert.equal(getKeyRejectionReason('F2'), 'reserved_system');
  assert.equal(getKeyRejectionReason('F12'), 'reserved_system');
  assert.equal(getKeyRejectionReason('Tab'), 'reserved_system');
  assert.equal(getKeyRejectionReason('Enter'), 'reserved_system');
  assert.equal(getKeyRejectionReason('MetaLeft'), 'reserved_system');
  assert.equal(getKeyRejectionReason('ControlLeft'), 'reserved_system');
  assert.equal(getKeyRejectionReason('AltRight'), 'reserved_system');
  assert.equal(getKeyRejectionReason(''), 'invalid');
  assert.equal(getKeyRejectionReason('Unidentified'), 'invalid');

  for (
    const ok of [
      'Space',
      'KeyA',
      'KeyZ',
      'Digit1',
      'Comma',
      'Period',
      'Slash',
      'Semicolon',
      'ArrowLeft',
      'ArrowRight',
      'Numpad4',
      'ShiftLeft',
      'ShiftRight',
    ]
  ) {
    assert.equal(getKeyRejectionReason(ok), null, `${ok} should be bindable`);
    assert.equal(isBindableKeyCode(ok), true);
  }
});

Deno.test('keybinds: sanitizeLaneKeybinds and sanitizeKeybindConfig handle valid, migrated, colliding, and corrupt data', () => {
  const custom: LaneKeybinds = ['KeyA', 'KeyS', 'Period', 'Slash'];
  assert.deepEqual(sanitizeLaneKeybinds(custom), custom);

  // Duplicates / wrong length / reserved / non-array
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'KeyD', 'KeyJ', 'KeyK']), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'KeyF', 'KeyJ']), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'Escape', 'KeyJ', 'KeyK']), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'KeyF', 'F2', 'KeyK']), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds(null), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds('DFJK'), DEFAULT_LANE_KEYBINDS);

  // Full 5-key valid config
  assert.deepEqual(sanitizeKeybindConfig(custom, 'KeyV'), { lanes: custom, fire: 'KeyV' });

  // Backwards-compatible migration when fireKey was not yet stored
  assert.deepEqual(sanitizeKeybindConfig(custom, undefined), { lanes: custom, fire: 'Space' });

  // Fire colliding with a lane falls back to Space (when Space is free)
  assert.deepEqual(sanitizeKeybindConfig(custom, 'KeyA'), { lanes: custom, fire: 'Space' });

  // If a lane holds Space and fire is invalid/colliding, fall back to full default config
  assert.deepEqual(
    sanitizeKeybindConfig(['Space', 'KeyF', 'KeyJ', 'KeyK'], 'Space'),
    DEFAULT_KEYBIND_CONFIG,
  );
  // If a lane holds Space and fire is a valid distinct key, preserve both
  assert.deepEqual(sanitizeKeybindConfig(['Space', 'KeyF', 'KeyJ', 'KeyK'], 'KeyV'), {
    lanes: ['Space', 'KeyF', 'KeyJ', 'KeyK'],
    fire: 'KeyV',
  });
});

Deno.test('keybinds: assignKeybind handles lane/fire rebinds, 5-way swaps, same-key confirm, and rejections', () => {
  // Normal lane rebind
  const r1 = assignKeybind(DEFAULT_KEYBIND_CONFIG, 0, 'KeyA');
  assert.equal(r1.accepted, true);
  if (r1.accepted) {
    assert.deepEqual(r1.config, { lanes: ['KeyA', 'KeyF', 'KeyJ', 'KeyK'], fire: 'Space' });
    assert.equal(r1.swappedWith, null);
  }

  // Normal fire rebind
  const rFire = assignKeybind(DEFAULT_KEYBIND_CONFIG, 'fire', 'KeyV');
  assert.equal(rFire.accepted, true);
  if (rFire.accepted) {
    assert.deepEqual(rFire.config, { lanes: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], fire: 'KeyV' });
    assert.equal(rFire.swappedWith, null);
  }

  // Lane <-> Lane swap
  const r2 = assignKeybind(DEFAULT_KEYBIND_CONFIG, 0, 'KeyJ');
  assert.equal(r2.accepted, true);
  if (r2.accepted) {
    assert.deepEqual(r2.config, { lanes: ['KeyJ', 'KeyF', 'KeyD', 'KeyK'], fire: 'Space' });
    assert.equal(r2.swappedWith, 2);
  }

  // Lane <-> Fire swap (assigning Space to lane 0 moves KeyD to fire)
  const r3 = assignKeybind(DEFAULT_KEYBIND_CONFIG, 0, 'Space');
  assert.equal(r3.accepted, true);
  if (r3.accepted) {
    assert.deepEqual(r3.config, { lanes: ['Space', 'KeyF', 'KeyJ', 'KeyK'], fire: 'KeyD' });
    assert.equal(r3.swappedWith, 'fire');
  }

  // Fire <-> Lane swap (assigning KeyF to fire moves Space to lane 1)
  const r4 = assignKeybind(DEFAULT_KEYBIND_CONFIG, 'fire', 'KeyF');
  assert.equal(r4.accepted, true);
  if (r4.accepted) {
    assert.deepEqual(r4.config, { lanes: ['KeyD', 'Space', 'KeyJ', 'KeyK'], fire: 'KeyF' });
    assert.equal(r4.swappedWith, 1);
  }

  // Same key confirms without swap
  const r5 = assignKeybind(DEFAULT_KEYBIND_CONFIG, 'fire', 'Space');
  assert.equal(r5.accepted, true);
  if (r5.accepted) {
    assert.deepEqual(r5.config, DEFAULT_KEYBIND_CONFIG);
    assert.equal(r5.swappedWith, null);
  }

  // Rejecting reserved F2 leaves config untouched
  const r6 = assignKeybind(DEFAULT_KEYBIND_CONFIG, 'fire', 'F2');
  assert.equal(r6.accepted, false);
  if (!r6.accepted) {
    assert.equal(r6.reason, 'reserved_system');
    assert.deepEqual(r6.config, DEFAULT_KEYBIND_CONFIG);
  }
});

Deno.test('keybinds: applyLanePreset preserves non-colliding fire key and resolves collisions cleanly', () => {
  const withCustomFire: KeybindConfig = {
    lanes: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
    fire: 'ShiftRight',
  };
  assert.deepEqual(applyLanePreset(withCustomFire, ['KeyA', 'KeyS', 'KeyK', 'KeyL']), {
    lanes: ['KeyA', 'KeyS', 'KeyK', 'KeyL'],
    fire: 'ShiftRight',
  });

  const collidingFire: KeybindConfig = {
    lanes: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'],
    fire: 'KeyA',
  };
  assert.deepEqual(applyLanePreset(collidingFire, ['KeyA', 'KeyS', 'KeyK', 'KeyL']), {
    lanes: ['KeyA', 'KeyS', 'KeyK', 'KeyL'],
    fire: 'Space',
  });
});

Deno.test('keybinds: formatting, lane lookup, and equality helpers work cleanly', () => {
  assert.equal(formatKeyCodeLabel('Space'), 'SPACE');
  assert.equal(formatKeyCodeLabel('KeyD'), 'D');
  assert.equal(formatKeyCodeLabel('Digit5'), '5');
  assert.equal(formatKeyCodeLabel('Numpad7'), 'N7');
  assert.equal(formatKeyCodeLabel('Period'), '.');
  assert.equal(formatKeyCodeLabel('Slash'), '/');
  assert.equal(formatKeyCodeLabel('ArrowLeft'), '←');
  assert.equal(formatKeyCodeLabel('ShiftLeft'), 'L⇧');

  const zx: LaneKeybinds = ['KeyZ', 'KeyX', 'Period', 'Slash'];
  assert.deepEqual(getLaneKeyLabels(zx), ['Z', 'X', '.', '/']);
  assert.equal(formatKeybindsSummary(zx), 'Z · X · . · /');
  assert.equal(formatKeybindsSummary(zx, ' / '), 'Z / X / . / /');
  assert.equal(formatAllKeybindsSummary({ lanes: zx, fire: 'KeyB' }), 'Z · X · . · / + B');

  const map = buildKeyToLaneMap(zx);
  assert.equal(map.KeyZ, 0);
  assert.equal(map.KeyX, 1);
  assert.equal(map.Period, 2);
  assert.equal(map.Slash, 3);
  assert.equal(map.KeyD, undefined);

  assert.equal(getLaneForKeyCode(zx, 'Period'), 2);
  assert.equal(getLaneForKeyCode(zx, 'KeyD'), undefined);

  assert.equal(keybindsEqual(zx, ['KeyZ', 'KeyX', 'Period', 'Slash']), true);
  assert.equal(keybindsEqual(zx, DEFAULT_LANE_KEYBINDS), false);
});

Deno.test('keybinds: drawAtomicReceptors renders custom key labels instead of default D/F/J/K', () => {
  function captureLabels(
    keyLabels: readonly string[] | undefined,
    opts?: { isMini?: boolean; showKeycaps?: boolean },
  ): Array<{ text: string; font: string }> {
    const drawn: Array<{ text: string; font: string }> = [];
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      save() {},
      restore() {},
      fillRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      closePath() {},
      fill() {},
      stroke() {},
      fillText(text: string) {
        drawn.push({ text, font: mockCtx.font });
      },
    };

    drawAtomicReceptors(
      mockCtx as unknown as CanvasRenderingContext2D,
      'n1_prism',
      0,
      70,
      400,
      16,
      [false, false, false, false],
      '#38bdf8',
      opts?.isMini ?? false,
      false,
      opts?.showKeycaps ?? true,
      4,
      keyLabels,
    );
    return drawn;
  }

  // Default fallback when omitted
  assert.deepEqual(
    captureLabels(undefined).map((d) => d.text),
    ['D', 'F', 'J', 'K'],
  );

  // Custom letters replace D/F/J/K completely
  const custom = captureLabels(getLaneKeyLabels(['KeyQ', 'KeyW', 'KeyO', 'KeyP']));
  assert.deepEqual(custom.map((d) => d.text), ['Q', 'W', 'O', 'P']);
  assert.ok(custom.every((d) => d.font.includes('11px')));

  // Multi-character labels (e.g. SPACE) use compact 9px font
  const mixed = captureLabels(getLaneKeyLabels(['ShiftLeft', 'Numpad1', 'Space', 'ArrowRight']));
  assert.deepEqual(mixed.map((d) => d.text), ['L⇧', 'N1', 'SPACE', '→']);
  assert.ok(mixed[2].font.includes('9px'));

  // Rival / mini highway suppresses keycaps
  assert.deepEqual(captureLabels(['Q', 'W', 'O', 'P'], { showKeycaps: false }), []);
  assert.deepEqual(captureLabels(['Q', 'W', 'O', 'P'], { isMini: true }), []);
});

Deno.test('keybinds: hud_countdown_hint interpolates custom lane and attack keys across all locales', () => {
  const locales: Locale[] = ['en', 'zh-TW', 'zh-CN'];
  for (const loc of locales) {
    const hint = t(loc, 'hud_countdown_hint', { lanes: 'Q  W  O  P', fire: 'B' });
    assert.ok(hint.includes('Q  W  O  P'), `${loc} countdown hint missing custom lanes: ${hint}`);
    assert.ok(hint.includes('B'), `${loc} countdown hint missing custom fire key: ${hint}`);
    assert.ok(!hint.includes('SPACE'), `${loc} countdown hint should not contain SPACE: ${hint}`);
  }
});
