import type { SongDefinition } from '../core/types.ts';

const DEFAULT_PREVIEW_DURATION_SEC = 14;
const FADE_IN_SEC = 0.18;
const FADE_OUT_SEC = 0.7;

/**
 * Resolves a musical highlight start offset (ms) for song-select audio preview.
 * Uses osu! PreviewTime when valid, otherwise picks the first high-intensity drop
 * section or 25% into the track.
 */
export function computeSongPreviewStartMs(song: SongDefinition): number {
  const maxStartMs = Math.max(0, song.durationMs - 4000);
  if (
    typeof song.previewTimeMs === 'number' &&
    Number.isFinite(song.previewTimeMs) &&
    song.previewTimeMs >= 0
  ) {
    return Math.min(maxStartMs, Math.round(song.previewTimeMs));
  }

  if (song.sections.length > 0 && song.bpm > 0) {
    const beatsPerBar = song.timeSignature[0] || 4;
    const barMs = (60000 / song.bpm) * beatsPerBar;
    const drop = song.sections.find((sec) => sec.intensity >= 0.85 && sec.startBar > 0);
    if (drop) {
      return Math.min(maxStartMs, Math.max(0, Math.round(drop.startBar * barMs)));
    }
  }

  return Math.min(maxStartMs, Math.round(song.durationMs * 0.25));
}

/**
 * Smooth Web Audio song highlight preview player routed through the Music bus.
 * Ensures only one preview plays at a time and fades out cleanly on stop or screen exit.
 */
export class SongPreviewPlayer {
  private source: AudioBufferSourceNode | null = null;
  private fadeGain: GainNode | null = null;
  private playingSongId: string | null = null;
  private onChangeCallback: ((playingSongId: string | null) => void) | null = null;
  private playSeq = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly outputNode: AudioNode,
  ) {}

  getPlayingSongId(): string | null {
    return this.playingSongId;
  }

  play(
    songId: string,
    buffer: AudioBuffer,
    startMs: number,
    onStateChange?: (playingSongId: string | null) => void,
  ): void {
    this.stop(false);
    const seq = ++this.playSeq;
    this.playingSongId = songId;
    this.onChangeCallback = onStateChange ?? null;
    this.onChangeCallback?.(songId);

    const safeStartSec = Math.max(0, Math.min(Math.max(0, buffer.duration - 2), startMs / 1000));
    const remainingSec = Math.max(0.5, buffer.duration - safeStartSec);
    const playDurSec = Math.min(DEFAULT_PREVIEW_DURATION_SEC, remainingSec);

    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.82, now + Math.min(FADE_IN_SEC, playDurSec * 0.25));
    const fadeOutStart = now + Math.max(FADE_IN_SEC, playDurSec - FADE_OUT_SEC);
    gain.gain.setValueAtTime(0.82, fadeOutStart);
    gain.gain.linearRampToValueAtTime(0.0001, now + playDurSec);
    gain.connect(this.outputNode);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(gain);
    src.onended = () => {
      if (this.playSeq !== seq) return;
      this.cleanupNodes();
      this.playingSongId = null;
      this.onChangeCallback?.(null);
    };

    this.source = src;
    this.fadeGain = gain;
    src.start(now, safeStartSec, playDurSec);
  }

  stop(notify = true): void {
    this.playSeq++;
    const hadPlaying = this.playingSongId !== null;
    this.playingSongId = null;

    if (this.source && this.fadeGain) {
      const src = this.source;
      const gain = this.fadeGain;
      this.source = null;
      this.fadeGain = null;
      try {
        const now = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
        gain.gain.linearRampToValueAtTime(0.0001, now + 0.09);
        src.stop(now + 0.1);
      } catch {
        try {
          src.stop();
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      }
    } else {
      this.cleanupNodes();
    }

    if (notify && hadPlaying) {
      this.onChangeCallback?.(null);
    }
  }

  private cleanupNodes(): void {
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.disconnect();
      } catch {
        // ignore
      }
      this.source = null;
    }
    if (this.fadeGain) {
      try {
        this.fadeGain.disconnect();
      } catch {
        // ignore
      }
      this.fadeGain = null;
    }
  }
}
