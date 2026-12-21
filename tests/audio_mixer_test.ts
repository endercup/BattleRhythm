import assert from 'node:assert/strict';
import {
  AUDIO_CHANNEL_IDS,
  AUDIO_PART_IDS,
  DEFAULT_VOLUME_SETTINGS,
  VOLUME_PRESETS,
  applyVolumePreset,
  clampVolumePercent,
  computeChannelGain,
  computeEffectivePartGain,
  computeEffectivePartPercent,
  inferSfxChannel,
  isPartAudible,
  matchesVolumePreset,
  percentToGain,
  sanitizeVolumeSettings,
  setChannelVolume,
  toggleChannelMute,
} from '../src/web/audio_mixer.ts';

Deno.test('audio_mixer: defaults and presets are valid integers in 0..100', () => {
  for (const ch of AUDIO_CHANNEL_IDS) {
    const val = DEFAULT_VOLUME_SETTINGS[ch];
    assert.equal(Number.isInteger(val), true, `${ch} default should be integer`);
    assert.ok(val >= 0 && val <= 100, `${ch} default out of range`);
    assert.equal(DEFAULT_VOLUME_SETTINGS.muted[ch], false);
  }

  assert.equal(VOLUME_PRESETS.length, 4);
  for (const preset of VOLUME_PRESETS) {
    for (const part of AUDIO_PART_IDS) {
      const val = preset.parts[part];
      assert.equal(Number.isInteger(val), true, `Preset ${preset.id}.${part} should be integer`);
      assert.ok(val >= 0 && val <= 100, `Preset ${preset.id}.${part} out of range`);
    }
  }
  assert.equal(matchesVolumePreset(DEFAULT_VOLUME_SETTINGS, 'balanced'), true);
});

Deno.test('audio_mixer: clampVolumePercent and sanitizeVolumeSettings handle partial, corrupt, and legacy data', () => {
  assert.equal(clampVolumePercent(125, 50), 100);
  assert.equal(clampVolumePercent(-12, 50), 0);
  assert.equal(clampVolumePercent(42.6, 50), 43);
  assert.equal(clampVolumePercent(Number.NaN, 80), 80);
  assert.equal(clampVolumePercent('75', 80), 80);

  assert.deepEqual(sanitizeVolumeSettings(null), DEFAULT_VOLUME_SETTINGS);
  assert.deepEqual(sanitizeVolumeSettings('invalid'), DEFAULT_VOLUME_SETTINGS);

  const partial = sanitizeVolumeSettings({
    master: 60.4,
    music: 150,
    combat: -5,
    muted: { music: true, combat: 'nope' },
  });
  assert.equal(partial.master, 60);
  assert.equal(partial.music, 100);
  assert.equal(partial.hitsound, DEFAULT_VOLUME_SETTINGS.hitsound);
  assert.equal(partial.combat, 0);
  assert.equal(partial.metronome, DEFAULT_VOLUME_SETTINGS.metronome);
  assert.equal(partial.muted.master, false);
  assert.equal(partial.muted.music, true);
  assert.equal(partial.muted.combat, false);

  // Legacy migration when hitsoundEnabled was stored as false before volume mixer existed
  const legacyOff = sanitizeVolumeSettings(undefined, false);
  assert.equal(legacyOff.muted.hitsound, true);

  // Explicit hitsoundEnabled === false forces hitsound mute consistency
  const syncedOff = sanitizeVolumeSettings({ muted: { hitsound: false } }, false);
  assert.equal(syncedOff.muted.hitsound, true);
});

Deno.test('audio_mixer: perceptual gain curve and effective master x part calculations', () => {
  assert.equal(percentToGain(0), 0);
  assert.equal(percentToGain(100), 1);
  assert.ok(percentToGain(50) > 0.3 && percentToGain(50) < 0.4);
  assert.ok(percentToGain(25) < percentToGain(50));
  assert.ok(percentToGain(50) < percentToGain(80));

  const custom = {
    master: 50,
    music: 80,
    hitsound: 100,
    combat: 0,
    metronome: 60,
    muted: {
      master: false,
      music: false,
      hitsound: true,
      combat: false,
      metronome: false,
    },
  };

  assert.equal(computeChannelGain(custom, 'hitsound'), 0);
  assert.equal(computeChannelGain(custom, 'combat'), 0);
  assert.equal(
    computeEffectivePartGain(custom, 'music'),
    percentToGain(50) * percentToGain(80),
  );
  assert.equal(computeEffectivePartPercent(custom, 'music'), 40);
  assert.equal(computeEffectivePartPercent(custom, 'hitsound'), 0);
  assert.equal(isPartAudible(custom, 'music'), true);
  assert.equal(isPartAudible(custom, 'hitsound'), false);
  assert.equal(isPartAudible(custom, 'combat'), false);

  // Master mute silences every part
  const masterMuted = toggleChannelMute(custom, 'master', true);
  for (const part of AUDIO_PART_IDS) {
    assert.equal(computeEffectivePartGain(masterMuted, part), 0);
    assert.equal(computeEffectivePartPercent(masterMuted, part), 0);
    assert.equal(isPartAudible(masterMuted, part), false);
  }
});

Deno.test('audio_mixer: setChannelVolume clamps, preserves immutability, and auto-unmutes when raised above 0', () => {
  const mutedMusic = toggleChannelMute(DEFAULT_VOLUME_SETTINGS, 'music', true);
  assert.equal(mutedMusic.muted.music, true);
  assert.equal(DEFAULT_VOLUME_SETTINGS.muted.music, false);

  // Setting to 0 keeps mute flag intact
  const atZero = setChannelVolume(mutedMusic, 'music', 0);
  assert.equal(atZero.music, 0);
  assert.equal(atZero.muted.music, true);

  // Raising above 0 auto-unmutes that channel without touching others
  const raised = setChannelVolume(atZero, 'music', 64.7);
  assert.equal(raised.music, 65);
  assert.equal(raised.muted.music, false);

  // Out-of-bounds clamping
  assert.equal(setChannelVolume(raised, 'master', 999).master, 100);
  assert.equal(setChannelVolume(raised, 'master', -50).master, 0);
});

Deno.test('audio_mixer: applyVolumePreset preserves master settings and inferSfxChannel routes all SFX cleanly', () => {
  const base = toggleChannelMute(
    setChannelVolume(toggleChannelMute(DEFAULT_VOLUME_SETTINGS, 'combat', true), 'master', 55),
    'master',
    true,
  );
  const rhythm = applyVolumePreset(base, 'rhythm');

  assert.equal(rhythm.master, 55);
  assert.equal(rhythm.muted.master, true);
  assert.equal(rhythm.music, 75);
  assert.equal(rhythm.hitsound, 100);
  assert.equal(rhythm.combat, 45);
  assert.equal(rhythm.metronome, 95);
  assert.equal(rhythm.muted.combat, false);
  assert.equal(matchesVolumePreset(rhythm, 'rhythm'), true);
  assert.equal(matchesVolumePreset(rhythm, 'balanced'), false);

  assert.equal(inferSfxChannel('hit_pure'), 'hitsound');
  assert.equal(inferSfxChannel('hit_junk'), 'hitsound');
  assert.equal(inferSfxChannel('hit_hold_ok'), 'hitsound');
  assert.equal(inferSfxChannel('tap'), 'hitsound');
  assert.equal(inferSfxChannel('junk_hit'), 'hitsound');
  assert.equal(inferSfxChannel('metro_accent'), 'metronome');
  assert.equal(inferSfxChannel('metro_beat'), 'metronome');
  assert.equal(inferSfxChannel('preview_music'), 'music');
  assert.equal(inferSfxChannel('send_overdrive'), 'combat');
  assert.equal(inferSfxChannel('impact_assault'), 'combat');
  assert.equal(inferSfxChannel('cancel'), 'combat');
  assert.equal(inferSfxChannel('junk_lock'), 'combat');
});
