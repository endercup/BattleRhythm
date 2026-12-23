import { clampPlaybackRate } from '../core/solo_grade.ts';

export function computeClockSongTimeMs(
  ctxNowSec: number,
  anchorCtxSec: number,
  outputLatencySec: number,
  userOffsetMs: number,
  playbackRate: number,
): number {
  const rate = clampPlaybackRate(playbackRate);
  const effectiveSec = ctxNowSec - anchorCtxSec - outputLatencySec - userOffsetMs / 1000;
  return effectiveSec * 1000 * rate;
}

export interface ClockResumeParams {
  anchorCtxSec: number;
  startAtSec: number;
  bufferOffsetSec: number;
}

export function computeClockResumeParams(
  ctxNowSec: number,
  pausedAtSongMs: number,
  outputLatencySec: number,
  userOffsetMs: number,
  playbackRate: number,
): ClockResumeParams {
  const rate = clampPlaybackRate(playbackRate);
  const compRealSec = outputLatencySec + userOffsetMs / 1000;
  const rawSongSec = pausedAtSongMs / 1000 + compRealSec * rate;
  if (rawSongSec < 0) {
    const anchorCtxSec = ctxNowSec + Math.abs(rawSongSec) / rate;
    return { anchorCtxSec, startAtSec: anchorCtxSec, bufferOffsetSec: 0 };
  }
  const anchorCtxSec = ctxNowSec - rawSongSec / rate;
  return { anchorCtxSec, startAtSec: ctxNowSec, bufferOffsetSec: rawSongSec };
}

/**
 * Hardware-anchored Audio Clock for Web Audio API playback.
 * Supports pre-song countdown (-2200ms -> 0ms), outputLatency + user audioOffsetMs,
 * variable playbackRate (0.75x-1.25x), and clean pause/resume without drift.
 */
export class AudioClock {
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode;
  private started = false;
  private paused = false;

  /** AudioContext.currentTime when songTimeMs === 0 */
  private anchorCtxTime = 0;
  private pausedAtSongMs = 0;
  private leadInMs = 2200;
  private playbackRate = 1.0;

  userOffsetMs = 0;
  volume = 0.72;
  muted = false;

  constructor(private readonly ctx: AudioContext, outputNode?: AudioNode) {
    this.gainNode = this.ctx.createGain();
    if (outputNode) {
      this.volume = 1.0;
    }
    this.gainNode.gain.value = this.volume;
    this.gainNode.connect(outputNode ?? this.ctx.destination);
  }

  private getOutputLatencySec(): number {
    return (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
  }

  getPlaybackRate(): number {
    return this.playbackRate;
  }

  setVolume(vol: number, muted = this.muted): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    this.gainNode.gain.value = this.muted ? 0 : this.volume;
  }

  async start(songBuffer: AudioBuffer, leadInMs = 2200, playbackRate = 1.0): Promise<void> {
    this.stop();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.leadInMs = leadInMs;
    this.playbackRate = clampPlaybackRate(playbackRate);
    this.paused = false;
    this.started = true;

    const nowCtx = this.ctx.currentTime;
    const delaySec = leadInMs / 1000;
    this.anchorCtxTime = nowCtx + delaySec;

    const src = this.ctx.createBufferSource();
    src.buffer = songBuffer;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.gainNode);
    src.start(this.anchorCtxTime);
    this.source = src;
  }

  pause(): void {
    if (!this.started || this.paused) return;
    this.pausedAtSongMs = this.getSongTimeMs();
    this.paused = true;
    this.stopSourceOnly();
  }

  resume(songBuffer: AudioBuffer): void {
    if (!this.started || !this.paused) return;
    this.paused = false;
    const nowCtx = this.ctx.currentTime;
    const params = computeClockResumeParams(
      nowCtx,
      this.pausedAtSongMs,
      this.getOutputLatencySec(),
      this.userOffsetMs,
      this.playbackRate,
    );
    this.anchorCtxTime = params.anchorCtxSec;
    const src = this.ctx.createBufferSource();
    src.buffer = songBuffer;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.gainNode);
    if (params.bufferOffsetSec > 0) {
      src.start(params.startAtSec, params.bufferOffsetSec);
    } else {
      src.start(params.startAtSec);
    }
    this.source = src;
  }

  stop(): void {
    this.started = false;
    this.paused = false;
    this.stopSourceOnly();
  }

  private stopSourceOnly(): void {
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {
        // ignore already stopped
      }
      this.source = null;
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  getSongTimeMs(): number {
    if (!this.started) return -this.leadInMs * this.playbackRate;
    if (this.paused) return this.pausedAtSongMs;
    return computeClockSongTimeMs(
      this.ctx.currentTime,
      this.anchorCtxTime,
      this.getOutputLatencySec(),
      this.userOffsetMs,
      this.playbackRate,
    );
  }

  /** Maps a DOM KeyboardEvent timestamp to accurate audio-clock song time. */
  eventToSongTimeMs(eventTimeStamp: number): number {
    if (!this.started || this.paused) return this.getSongTimeMs();
    const ageMs = Math.max(0, Math.min(40, performance.now() - eventTimeStamp));
    return this.getSongTimeMs() - ageMs * this.playbackRate;
  }
}
