import type { AudioClock } from './audio_clock.ts';
import {
  AUDIO_CHANNEL_IDS,
  type AudioChannelId,
  type AudioMixerBus,
  DEFAULT_VOLUME_SETTINGS,
  type VolumePresetId,
  type VolumeSettings,
  applyVolumePreset,
  cloneVolumeSettings,
  computeEffectivePartPercent,
  isPartAudible,
  matchesVolumePreset,
  setChannelVolume,
  toggleChannelMute,
} from './audio_mixer.ts';
import type { ProceduralAudioSynth } from './audio_synth.ts';
import { type Locale, type TranslationKey, t } from './i18n.ts';
import { animateModalOpenAfterLayout } from './page_transitions.ts';

export interface VolumeModalState {
  locale: Locale;
  volume: VolumeSettings;
}

export interface VolumeModalCallbacks {
  getAudio: () => {
    ctx: AudioContext;
    synth: ProceduralAudioSynth;
    clock: AudioClock;
    mixer: AudioMixerBus;
  };
  getState: () => VolumeModalState;
  onChangeVolume: (next: VolumeSettings) => void;
  onClose?: () => void;
}

type VolumeStatusFeedback =
  | { kind: 'idle' }
  | { kind: 'tested'; channel: AudioChannelId; pct: number }
  | { kind: 'tested_silent'; channel: AudioChannelId }
  | { kind: 'preset'; presetId: VolumePresetId }
  | { kind: 'reset' };

const CHANNEL_LABEL_KEYS: Record<AudioChannelId, TranslationKey> = {
  master: 'vol_ch_master',
  music: 'vol_ch_music',
  hitsound: 'vol_ch_hitsound',
  combat: 'vol_ch_combat',
  metronome: 'vol_ch_metronome',
};

const PRESET_LABEL_KEYS: Record<VolumePresetId, TranslationKey> = {
  balanced: 'vol_preset_balanced',
  rhythm: 'vol_preset_rhythm',
  combat: 'vol_preset_combat',
  music: 'vol_preset_music',
};

/**
 * Syncs custom CSS range progress variables (--attr-min / --attr-max / --control-value)
 * and aria-valuetext so native <input type="range"> renders identically across Chrome,
 * Firefox, and Safari (including where CSS typed attr() or progress() is unavailable).
 */
export function syncRangeSliderVisual(input: HTMLInputElement, valueText: string): void {
  input.style.setProperty('--attr-min', input.min || '0');
  input.style.setProperty('--attr-max', input.max || '100');
  input.style.setProperty('--control-value', input.value);
  input.setAttribute('aria-valuetext', valueText);
}

/**
 * Native <dialog>-backed Fine-Grained Audio Volume Mixer Modal.
 * Exposes Master plus 4 independent sub-channels (Music, Hitsounds, Combat SFX, Metronome)
 * with live perceptual gain updates, per-channel mute, live audio preview buttons,
 * quick mix presets, and Safari light-dismiss fallback.
 */
export class VolumeModal {
  private isOpen = false;
  private statusFeedback: VolumeStatusFeedback = { kind: 'idle' };

  private rowEls: Partial<Record<AudioChannelId, HTMLElement>> = {};
  private sliderEls: Partial<Record<AudioChannelId, HTMLInputElement>> = {};
  private valEls: Partial<Record<AudioChannelId, HTMLElement>> = {};
  private muteBtnEls: Partial<Record<AudioChannelId, HTMLButtonElement>> = {};
  private testBtnEls: Partial<Record<AudioChannelId, HTMLButtonElement>> = {};
  private presetBtnEls: HTMLButtonElement[] = [];
  private statusEl: HTMLElement;

  constructor(
    private readonly dialogEl: HTMLDialogElement,
    private readonly callbacks: VolumeModalCallbacks,
  ) {
    for (const ch of AUDIO_CHANNEL_IDS) {
      this.rowEls[ch] = dialogEl.querySelector(`[data-vol-row="${ch}"]`) as HTMLElement;
      this.sliderEls[ch] = dialogEl.querySelector(
        `input[data-vol-slider="${ch}"]`,
      ) as HTMLInputElement;
      this.valEls[ch] = dialogEl.querySelector(`[data-vol-val="${ch}"]`) as HTMLElement;
      this.muteBtnEls[ch] = dialogEl.querySelector(
        `button[data-vol-mute="${ch}"]`,
      ) as HTMLButtonElement;
      this.testBtnEls[ch] = dialogEl.querySelector(
        `button[data-vol-test="${ch}"]`,
      ) as HTMLButtonElement;
    }

    this.presetBtnEls = Array.from(
      dialogEl.querySelectorAll<HTMLButtonElement>('button[data-vol-preset]'),
    );
    this.statusEl = dialogEl.querySelector('#volume-status') as HTMLElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.dialogEl.querySelector('#btn-volume-close')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });
    this.dialogEl.querySelector('#btn-volume-done')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.close();
    });

    for (const ch of AUDIO_CHANNEL_IDS) {
      const slider = this.sliderEls[ch];
      slider?.addEventListener('input', () => {
        const st = this.callbacks.getState();
        const next = setChannelVolume(st.volume, ch, Number(slider.value));
        this.statusFeedback = { kind: 'idle' };
        this.callbacks.onChangeVolume(next);
        this.syncUI();
      });

      const muteBtn = this.muteBtnEls[ch];
      muteBtn?.addEventListener('click', () => {
        muteBtn.blur();
        const st = this.callbacks.getState();
        const next = toggleChannelMute(st.volume, ch);
        this.statusFeedback = { kind: 'idle' };
        this.callbacks.onChangeVolume(next);
        this.syncUI();
      });

      const testBtn = this.testBtnEls[ch];
      testBtn?.addEventListener('click', () => {
        testBtn.blur();
        const st = this.callbacks.getState();
        const { ctx, synth, mixer } = this.callbacks.getAudio();
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        mixer.applySettings(st.volume, true);

        const audible = ch === 'master'
          ? !st.volume.muted.master && st.volume.master > 0
          : isPartAudible(st.volume, ch);
        const pct = ch === 'master'
          ? (st.volume.muted.master ? 0 : st.volume.master)
          : computeEffectivePartPercent(st.volume, ch);

        if (audible) {
          synth.playChannelPreview(ch);
          this.statusFeedback = { kind: 'tested', channel: ch, pct };
        } else {
          this.statusFeedback = { kind: 'tested_silent', channel: ch };
        }
        this.syncUI();
      });
    }

    this.presetBtnEls.forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const presetId = btn.dataset.volPreset as VolumePresetId | undefined;
        if (!presetId) return;
        const st = this.callbacks.getState();
        this.statusFeedback = { kind: 'preset', presetId };
        this.callbacks.onChangeVolume(applyVolumePreset(st.volume, presetId));
        this.syncUI();
      });
    });

    this.dialogEl.querySelector('#btn-volume-reset')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).blur();
      this.statusFeedback = { kind: 'reset' };
      this.callbacks.onChangeVolume(cloneVolumeSettings(DEFAULT_VOLUME_SETTINGS));
      this.syncUI();
    });

    this.dialogEl.addEventListener('close', () => {
      this.isOpen = false;
      this.dialogEl.returnValue = '';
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
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (!this.isModalOpen()) return;
    // Allow native <dialog> Escape dismissal, while preventing main window back-navigation
    if (e.code === 'Escape') {
      e.stopPropagation();
    }
  };

  open(): void {
    if (this.isModalOpen()) return;
    this.statusFeedback = { kind: 'idle' };
    this.isOpen = true;

    if (!this.dialogEl.open) {
      this.dialogEl.showModal();
    }
    animateModalOpenAfterLayout(this.dialogEl);
    this.syncUI();
  }

  close(): void {
    if (this.dialogEl.open) {
      this.dialogEl.close();
    } else {
      this.isOpen = false;
    }
  }

  isModalOpen(): boolean {
    return this.isOpen && this.dialogEl.open;
  }

  syncUI(): void {
    const st = this.callbacks.getState();
    const loc = st.locale;
    const vol = st.volume;
    const masterMuted = vol.muted.master || vol.master === 0;
    const mutedBadge = t(loc, 'vol_muted_badge');

    for (const ch of AUDIO_CHANNEL_IDS) {
      const pct = vol[ch];
      const isMuted = vol.muted[ch];
      const row = this.rowEls[ch];
      const slider = this.sliderEls[ch];
      const valEl = this.valEls[ch];
      const muteBtn = this.muteBtnEls[ch];
      const channelName = t(loc, CHANNEL_LABEL_KEYS[ch]);

      row?.classList.toggle('is-muted', isMuted || pct === 0);
      row?.classList.toggle('is-master-muted', ch !== 'master' && masterMuted);

      if (slider) {
        slider.value = String(pct);
        const valueText = isMuted ? `${pct}% (${mutedBadge})` : `${pct}%`;
        syncRangeSliderVisual(slider, valueText);
      }

      if (valEl) {
        valEl.textContent = isMuted ? mutedBadge : `${pct}%`;
        valEl.classList.toggle('is-muted-readout', isMuted || pct === 0);
      }

      if (muteBtn) {
        muteBtn.classList.toggle('is-muted', isMuted || pct === 0);
        muteBtn.setAttribute('aria-pressed', String(isMuted));
        const label = t(loc, 'vol_btn_mute_aria', { channel: channelName });
        muteBtn.setAttribute('aria-label', label);
        muteBtn.title = label;
      }
    }

    this.presetBtnEls.forEach((btn) => {
      const presetId = btn.dataset.volPreset as VolumePresetId | undefined;
      btn.classList.toggle('active', Boolean(presetId && matchesVolumePreset(vol, presetId)));
    });

    this.renderStatus(loc, vol);
  }

  private renderStatus(loc: Locale, vol: VolumeSettings): void {
    const fb = this.statusFeedback;
    let text = '';
    let toneClass = '';

    if (fb.kind === 'idle' && vol.muted.master) {
      text = t(loc, 'vol_status_master_muted');
      toneClass = 'is-error';
    } else {
      switch (fb.kind) {
        case 'idle':
          text = t(loc, 'vol_status_idle');
          break;
        case 'tested':
          text = t(loc, 'vol_status_tested', {
            channel: t(loc, CHANNEL_LABEL_KEYS[fb.channel]),
            pct: fb.pct,
          });
          toneClass = 'is-ok';
          break;
        case 'tested_silent':
          text = t(loc, 'vol_status_tested_silent', {
            channel: t(loc, CHANNEL_LABEL_KEYS[fb.channel]),
          });
          toneClass = 'is-error';
          break;
        case 'preset':
          text = t(loc, 'vol_status_preset', {
            preset: t(loc, PRESET_LABEL_KEYS[fb.presetId]),
          });
          toneClass = 'is-ok';
          break;
        case 'reset':
          text = t(loc, 'vol_status_reset');
          toneClass = 'is-ok';
          break;
      }
    }

    this.statusEl.textContent = text;
    this.statusEl.className = toneClass ? `keybinds-status ${toneClass}` : 'keybinds-status';
  }
}
