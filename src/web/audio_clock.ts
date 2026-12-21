/**
 * Hardware-anchored Audio Clock for Web Audio API playback.
 * Supports pre-song countdown (-2200ms -> 0ms), outputLatency + user audioOffsetMs,
 * and clean pause/resume without drift.
 */
export class AudioClock {
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode;
  private started = false;
  private paused = false;

  /** AudioContext.currentTime when songTimeMs === 0 */
  private anchorCtxTime = 0;
  private countdownStartPerfMs = 0;
  private pausedAtSongMs = 0;
  private leadInMs = 2200;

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

  setVolume(vol: number, muted = this.muted): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    this.gainNode.gain.value = this.muted ? 0 : this.volume;
  }

  async start(songBuffer: AudioBuffer, leadInMs = 2200): Promise<void> {
    this.stop();
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    this.leadInMs = leadInMs;
    this.paused = false;
    this.started = true;

    const nowCtx = this.ctx.currentTime;
    const delaySec = leadInMs / 1000;
    this.anchorCtxTime = nowCtx + delaySec;
    this.countdownStartPerfMs = performance.now();

    const src = this.ctx.createBufferSource();
    src.buffer = songBuffer;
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
    if (this.pausedAtSongMs < 0) {
      const remLeadSec = Math.abs(this.pausedAtSongMs) / 1000;
      this.anchorCtxTime = nowCtx + remLeadSec;
      const src = this.ctx.createBufferSource();
      src.buffer = songBuffer;
      src.connect(this.gainNode);
      src.start(this.anchorCtxTime);
      this.source = src;
    } else {
      const offsetSec = this.pausedAtSongMs / 1000;
      this.anchorCtxTime = nowCtx - offsetSec;
      const src = this.ctx.createBufferSource();
      src.buffer = songBuffer;
      src.connect(this.gainNode);
      src.start(nowCtx, offsetSec);
      this.source = src;
    }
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
    if (!this.started) return -this.leadInMs;
    if (this.paused) return this.pausedAtSongMs;
    const outputLatencyMs = ((this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0) * 1000;
    const rawMs = (this.ctx.currentTime - this.anchorCtxTime) * 1000;
    return rawMs - outputLatencyMs - this.userOffsetMs;
  }

  /** Maps a DOM KeyboardEvent timestamp to accurate audio-clock song time. */
  eventToSongTimeMs(eventTimeStamp: number): number {
    if (!this.started || this.paused) return this.getSongTimeMs();
    const ageMs = Math.max(0, Math.min(40, performance.now() - eventTimeStamp));
    return this.getSongTimeMs() - ageMs;
  }
}
