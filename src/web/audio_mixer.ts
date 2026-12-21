export type AudioPartId = 'music' | 'hitsound' | 'combat' | 'metronome';
export type AudioChannelId = 'master' | AudioPartId;

export const AUDIO_PART_IDS: readonly AudioPartId[] = [
  'music',
  'hitsound',
  'combat',
  'metronome',
] as const;

export const AUDIO_CHANNEL_IDS: readonly AudioChannelId[] = [
  'master',
  'music',
  'hitsound',
  'combat',
  'metronome',
] as const;

export interface VolumeMuteState {
  master: boolean;
  music: boolean;
  hitsound: boolean;
  combat: boolean;
  metronome: boolean;
}

export interface VolumeSettings {
  master: number;
  music: number;
  hitsound: number;
  combat: number;
  metronome: number;
  muted: VolumeMuteState;
}

export const DEFAULT_VOLUME_SETTINGS: VolumeSettings = {
  master: 80,
  music: 85,
  hitsound: 100,
  combat: 85,
  metronome: 85,
  muted: {
    master: false,
    music: false,
    hitsound: false,
    combat: false,
    metronome: false,
  },
};

export type VolumePresetId = 'balanced' | 'rhythm' | 'combat' | 'music';

export interface VolumePreset {
  id: VolumePresetId;
  parts: Record<AudioPartId, number>;
}

export const VOLUME_PRESETS: readonly VolumePreset[] = [
  {
    id: 'balanced',
    parts: { music: 85, hitsound: 100, combat: 85, metronome: 85 },
  },
  {
    id: 'rhythm',
    parts: { music: 75, hitsound: 100, combat: 45, metronome: 95 },
  },
  {
    id: 'combat',
    parts: { music: 85, hitsound: 90, combat: 100, metronome: 80 },
  },
  {
    id: 'music',
    parts: { music: 100, hitsound: 55, combat: 50, metronome: 75 },
  },
];

export function clampVolumePercent(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return Math.round(Math.max(0, Math.min(100, fallback)));
  }
  return Math.round(Math.max(0, Math.min(100, value)));
}

export function cloneVolumeSettings(v: VolumeSettings): VolumeSettings {
  return {
    master: v.master,
    music: v.music,
    hitsound: v.hitsound,
    combat: v.combat,
    metronome: v.metronome,
    muted: {
      master: v.muted.master,
      music: v.muted.music,
      hitsound: v.muted.hitsound,
      combat: v.muted.combat,
      metronome: v.muted.metronome,
    },
  };
}

export function sanitizeVolumeSettings(
  raw: unknown,
  hitsoundEnabled?: boolean,
): VolumeSettings {
  const base = cloneVolumeSettings(DEFAULT_VOLUME_SETTINGS);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;

  if (src) {
    base.master = clampVolumePercent(src.master, DEFAULT_VOLUME_SETTINGS.master);
    base.music = clampVolumePercent(src.music, DEFAULT_VOLUME_SETTINGS.music);
    base.hitsound = clampVolumePercent(src.hitsound, DEFAULT_VOLUME_SETTINGS.hitsound);
    base.combat = clampVolumePercent(src.combat, DEFAULT_VOLUME_SETTINGS.combat);
    base.metronome = clampVolumePercent(src.metronome, DEFAULT_VOLUME_SETTINGS.metronome);
  }

  const rawMuted = src?.muted && typeof src.muted === 'object'
    ? (src.muted as Record<string, unknown>)
    : null;

  if (rawMuted) {
    for (const ch of AUDIO_CHANNEL_IDS) {
      if (typeof rawMuted[ch] === 'boolean') {
        base.muted[ch] = rawMuted[ch] as boolean;
      }
    }
  }

  if (typeof hitsoundEnabled === 'boolean') {
    const hasExplicitHitsoundMute = Boolean(rawMuted && typeof rawMuted.hitsound === 'boolean');
    if (!hasExplicitHitsoundMute || hitsoundEnabled === false) {
      base.muted.hitsound = !hitsoundEnabled;
    }
  }

  return base;
}

/**
 * Perceptual volume taper (power 1.5): exact 0 at 0%, exact 1 at 100%,
 * smoother perceived attenuation than linear gain across the mid-range.
 */
export function percentToGain(percent: number): number {
  const p = clampVolumePercent(percent, 0);
  return p <= 0 ? 0 : Math.pow(p / 100, 1.5);
}

export function computeChannelGain(settings: VolumeSettings, channel: AudioChannelId): number {
  if (settings.muted[channel]) return 0;
  return percentToGain(settings[channel]);
}

export function computeEffectivePartGain(settings: VolumeSettings, part: AudioPartId): number {
  return computeChannelGain(settings, 'master') * computeChannelGain(settings, part);
}

export function computeEffectivePartPercent(settings: VolumeSettings, part: AudioPartId): number {
  if (settings.muted.master || settings.muted[part]) return 0;
  const master = clampVolumePercent(settings.master, 0);
  const sub = clampVolumePercent(settings[part], 0);
  return Math.round((master * sub) / 100);
}

export function isPartAudible(settings: VolumeSettings, part: AudioPartId): boolean {
  return computeEffectivePartGain(settings, part) > 0;
}

export function setChannelVolume(
  current: VolumeSettings,
  channel: AudioChannelId,
  percent: number,
): VolumeSettings {
  const next = cloneVolumeSettings(current);
  const clamped = clampVolumePercent(percent, current[channel]);
  next[channel] = clamped;
  if (clamped > 0 && next.muted[channel]) {
    next.muted[channel] = false;
  }
  return next;
}

export function toggleChannelMute(
  current: VolumeSettings,
  channel: AudioChannelId,
  forced?: boolean,
): VolumeSettings {
  const next = cloneVolumeSettings(current);
  next.muted[channel] = forced ?? !current.muted[channel];
  return next;
}

export function applyVolumePreset(
  current: VolumeSettings,
  presetId: VolumePresetId,
): VolumeSettings {
  const preset = VOLUME_PRESETS.find((p) => p.id === presetId);
  if (!preset) return cloneVolumeSettings(current);
  const next = cloneVolumeSettings(current);
  for (const part of AUDIO_PART_IDS) {
    next[part] = preset.parts[part];
    next.muted[part] = false;
  }
  return next;
}

export function matchesVolumePreset(
  settings: VolumeSettings,
  presetId: VolumePresetId,
): boolean {
  const preset = VOLUME_PRESETS.find((p) => p.id === presetId);
  if (!preset) return false;
  for (const part of AUDIO_PART_IDS) {
    if (settings[part] !== preset.parts[part] || settings.muted[part]) {
      return false;
    }
  }
  return true;
}

export function inferSfxChannel(sfxName: string): AudioPartId {
  if (sfxName.startsWith('hit_') || sfxName === 'tap' || sfxName === 'junk_hit') {
    return 'hitsound';
  }
  if (sfxName.startsWith('metro_')) {
    return 'metronome';
  }
  if (sfxName === 'preview_music') {
    return 'music';
  }
  return 'combat';
}

/**
 * Web Audio multi-bus gain mixer:
 * [music | hitsound | combat | metronome] GainNodes -> masterGain -> ctx.destination.
 * Smoothly ramps active gain changes to avoid zipper clicks while remaining exact when suspended.
 */
export class AudioMixerBus {
  private readonly masterGain: GainNode;
  private readonly partGains: Record<AudioPartId, GainNode>;
  private lastSettings: VolumeSettings;

  constructor(
    private readonly ctx: AudioContext,
    initial: VolumeSettings = DEFAULT_VOLUME_SETTINGS,
  ) {
    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(this.ctx.destination);

    this.partGains = {
      music: this.ctx.createGain(),
      hitsound: this.ctx.createGain(),
      combat: this.ctx.createGain(),
      metronome: this.ctx.createGain(),
    };
    for (const part of AUDIO_PART_IDS) {
      this.partGains[part].connect(this.masterGain);
    }

    this.lastSettings = cloneVolumeSettings(initial);
    this.applySettings(initial, true);
  }

  getNode(channel: AudioChannelId): GainNode {
    return channel === 'master' ? this.masterGain : this.partGains[channel];
  }

  getMasterNode(): GainNode {
    return this.masterGain;
  }

  getPartNode(part: AudioPartId): GainNode {
    return this.partGains[part];
  }

  getSettings(): VolumeSettings {
    return cloneVolumeSettings(this.lastSettings);
  }

  isPartAudible(part: AudioPartId): boolean {
    return isPartAudible(this.lastSettings, part);
  }

  applySettings(next: VolumeSettings, immediate = false): void {
    this.lastSettings = cloneVolumeSettings(next);
    const now = this.ctx.currentTime;
    const direct = immediate || this.ctx.state !== 'running';

    this.setParam(this.masterGain.gain, computeChannelGain(next, 'master'), now, direct);
    for (const part of AUDIO_PART_IDS) {
      this.setParam(this.partGains[part].gain, computeChannelGain(next, part), now, direct);
    }
  }

  private setParam(param: AudioParam, target: number, now: number, direct: boolean): void {
    if (direct || typeof param.setTargetAtTime !== 'function') {
      if (typeof param.cancelScheduledValues === 'function') {
        param.cancelScheduledValues(now);
      }
      param.value = target;
      return;
    }
    param.setTargetAtTime(target, now, 0.015);
  }
}
