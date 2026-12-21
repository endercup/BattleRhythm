import assert from 'node:assert/strict';
import {
  DEFAULT_LANE_KEYBINDS,
  KEYBIND_PRESETS,
  type LaneKeybinds,
  assignLaneKeybind,
  buildKeyToLaneMap,
  formatKeyCodeLabel,
  formatKeybindsSummary,
  getKeyRejectionReason,
  getLaneForKeyCode,
  getLaneKeyLabels,
  isBindableKeyCode,
  keybindsEqual,
  sanitizeLaneKeybinds,
} from '../src/web/keybinds.ts';

Deno.test('keybinds: defaults and presets are valid and distinct 4K layouts', () => {
  assert.deepEqual(DEFAULT_LANE_KEYBINDS, ['KeyD', 'KeyF', 'KeyJ', 'KeyK']);
  assert.equal(KEYBIND_PRESETS.length, 3);
  for (const preset of KEYBIND_PRESETS) {
    assert.equal(preset.keys.length, 4);
    assert.equal(new Set(preset.keys).size, 4);
    for (const code of preset.keys) {
      assert.equal(isBindableKeyCode(code), true, `Preset ${preset.id} has invalid key ${code}`);
    }
  }
});

Deno.test('keybinds: getKeyRejectionReason blocks Space and reserved system keys while allowing gameplay keys', () => {
  assert.equal(getKeyRejectionReason('Space'), 'reserved_space');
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

Deno.test('keybinds: sanitizeLaneKeybinds preserves valid layouts and falls back on malformed/duplicate/reserved inputs', () => {
  const custom: LaneKeybinds = ['KeyA', 'KeyS', 'Period', 'Slash'];
  assert.deepEqual(sanitizeLaneKeybinds(custom), custom);

  // Duplicates
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'KeyD', 'KeyJ', 'KeyK']), DEFAULT_LANE_KEYBINDS);
  // Wrong length
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'KeyF', 'KeyJ']), DEFAULT_LANE_KEYBINDS);
  // Reserved Space / Escape / F2
  assert.deepEqual(sanitizeLaneKeybinds(['Space', 'KeyF', 'KeyJ', 'KeyK']), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'Escape', 'KeyJ', 'KeyK']), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds(['KeyD', 'KeyF', 'F2', 'KeyK']), DEFAULT_LANE_KEYBINDS);
  // Non-array
  assert.deepEqual(sanitizeLaneKeybinds(null), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds(undefined), DEFAULT_LANE_KEYBINDS);
  assert.deepEqual(sanitizeLaneKeybinds('DFJK'), DEFAULT_LANE_KEYBINDS);
});

Deno.test('keybinds: assignLaneKeybind rebinds, auto-swaps duplicates, handles same key, and rejects reserved keys', () => {
  // Normal rebind
  const r1 = assignLaneKeybind(DEFAULT_LANE_KEYBINDS, 0, 'KeyA');
  assert.equal(r1.accepted, true);
  if (r1.accepted) {
    assert.deepEqual(r1.keybinds, ['KeyA', 'KeyF', 'KeyJ', 'KeyK']);
    assert.equal(r1.swappedWithLane, null);
  }

  // Duplicate key auto-swaps with existing lane
  const r2 = assignLaneKeybind(DEFAULT_LANE_KEYBINDS, 0, 'KeyJ');
  assert.equal(r2.accepted, true);
  if (r2.accepted) {
    assert.deepEqual(r2.keybinds, ['KeyJ', 'KeyF', 'KeyD', 'KeyK']);
    assert.equal(r2.swappedWithLane, 2);
  }

  // Rebinding to the exact same key succeeds with no swap
  const r3 = assignLaneKeybind(DEFAULT_LANE_KEYBINDS, 1, 'KeyF');
  assert.equal(r3.accepted, true);
  if (r3.accepted) {
    assert.deepEqual(r3.keybinds, DEFAULT_LANE_KEYBINDS);
    assert.equal(r3.swappedWithLane, null);
  }

  // Rejecting reserved Space leaves layout untouched
  const r4 = assignLaneKeybind(DEFAULT_LANE_KEYBINDS, 3, 'Space');
  assert.equal(r4.accepted, false);
  if (!r4.accepted) {
    assert.equal(r4.reason, 'reserved_space');
    assert.deepEqual(r4.keybinds, DEFAULT_LANE_KEYBINDS);
  }

  // Rejecting reserved F2 leaves layout untouched
  const r5 = assignLaneKeybind(DEFAULT_LANE_KEYBINDS, 2, 'F2');
  assert.equal(r5.accepted, false);
  if (!r5.accepted) {
    assert.equal(r5.reason, 'reserved_system');
    assert.deepEqual(r5.keybinds, DEFAULT_LANE_KEYBINDS);
  }
});

Deno.test('keybinds: formatting, lane lookup, and equality helpers work cleanly', () => {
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
