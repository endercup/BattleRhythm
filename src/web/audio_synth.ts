import type { BurstTier, JudgementPopup, JudgementTier, SongDefinition } from '../core/types.ts';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function addEnvelopeSample(
  bufL: Float32Array,
  bufR: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec: number,
  fn: (t: number, progress: number) => [number, number],
): void {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const endIdx = Math.min(bufL.length, Math.floor((startSec + durSec) * sampleRate));
  const total = Math.max(1, endIdx - startIdx);
  for (let i = startIdx; i < endIdx; i++) {
    const t = (i - startIdx) / sampleRate;
    const progress = (i - startIdx) / total;
    const [l, r] = fn(t, progress);
    bufL[i] += l;
    bufR[i] += r;
  }
}

/**
 * Deterministic stereo PCM Audio Synthesizer.
 * Synthesizes complete multi-track songs and tactile combat/rhythm SFX offline into AudioBuffers,
 * guaranteeing sample-accurate timing sync with SongDefinition note timestamps.
 */
export class ProceduralAudioSynth {
  private sfxBuffers: Map<string, AudioBuffer> = new Map();
  private songBufferCache: Map<string, AudioBuffer> = new Map();

  constructor(private readonly ctx: AudioContext) {
    this.initSfx();
  }

  private initSfx(): void {
    const sr = this.ctx.sampleRate;

    // 1. Crisp Original Hitsounds (woodblock / rim click + transient snap so they cut cleanly through BGM)
    this.sfxBuffers.set('hit_pure', this.makeBuffer(sr, 0.065, (t, p) => {
      const atk = Math.exp(-p * 12);
      const clickEnv = Math.exp(-p * 34);
      const noise = Math.sin(t * 91273.3) * Math.cos(t * 47311.7) * 0.45 * clickEnv;
      const body =
        Math.sin(2 * Math.PI * (2350 - 1150 * p) * t) * 0.55 +
        Math.sin(2 * Math.PI * 360 * t) * 0.35;
      const sig = Math.tanh((body * atk + noise) * 1.15);
      return [sig, sig];
    }));

    this.sfxBuffers.set('hit_perfect', this.makeBuffer(sr, 0.06, (t, p) => {
      const atk = Math.exp(-p * 13);
      const clickEnv = Math.exp(-p * 32);
      const noise = Math.sin(t * 84317.1) * Math.cos(t * 39113.9) * 0.38 * clickEnv;
      const body =
        Math.sin(2 * Math.PI * (1900 - 950 * p) * t) * 0.52 +
        Math.sin(2 * Math.PI * 300 * t) * 0.32;
      const sig = Math.tanh((body * atk + noise) * 1.1);
      return [sig, sig];
    }));

    this.sfxBuffers.set('hit_great', this.makeBuffer(sr, 0.055, (t, p) => {
      const atk = Math.exp(-p * 14);
      const body =
        Math.sin(2 * Math.PI * (1420 - 680 * p) * t) * 0.48 +
        Math.sin(2 * Math.PI * 240 * t) * 0.28;
      const sig = Math.tanh(body * atk);
      return [sig, sig];
    }));

    this.sfxBuffers.set('hit_good', this.makeBuffer(sr, 0.05, (t, p) => {
      const atk = Math.exp(-p * 15);
      const body = Math.sin(2 * Math.PI * (920 - 440 * p) * t) * 0.42;
      return [body * atk, body * atk];
    }));

    this.sfxBuffers.set('hit_meh', this.makeBuffer(sr, 0.045, (t, p) => {
      const atk = Math.exp(-p * 16);
      const body = Math.sin(2 * Math.PI * (640 - 260 * p) * t) * 0.34;
      return [body * atk, body * atk];
    }));

    // Metronome woodblock ticks for 1-lane Delay Calibration Modal
    this.sfxBuffers.set('metro_accent', this.makeBuffer(sr, 0.055, (t, p) => {
      const atk = Math.exp(-p * 16);
      const sig =
        (Math.sin(2 * Math.PI * 1320 * t) * 0.55 + Math.sin(2 * Math.PI * 2640 * t) * 0.25) * atk;
      return [sig, sig];
    }));

    this.sfxBuffers.set('metro_beat', this.makeBuffer(sr, 0.045, (t, p) => {
      const atk = Math.exp(-p * 18);
      const sig =
        (Math.sin(2 * Math.PI * 880 * t) * 0.48 + Math.sin(2 * Math.PI * 1760 * t) * 0.2) * atk;
      return [sig, sig];
    }));

    // 2. Junk Defuse Chime (bright crystalline metallic chime + snap)
    this.sfxBuffers.set('hit_junk', this.makeBuffer(sr, 0.095, (t, p) => {
      const atk = Math.exp(-p * 10);
      const snap = Math.sin(t * 98171.5) * 0.28 * Math.exp(-p * 30);
      const chime =
        Math.sin(2 * Math.PI * 1860 * t) * 0.34 +
        Math.sin(2 * Math.PI * 2790 * t) * 0.24 +
        Math.sin(2 * Math.PI * 3720 * t) * 0.14;
      const sig = Math.tanh((chime * atk + snap) * 1.1);
      return [sig * 0.96, sig * 1.04];
    }));

    // 3. Hold Complete & Hold Break
    this.sfxBuffers.set('hit_hold_ok', this.makeBuffer(sr, 0.075, (t, p) => {
      const atk = Math.exp(-p * 12);
      const sig =
        (Math.sin(2 * Math.PI * 1568 * t) * 0.28 + Math.sin(2 * Math.PI * 2349 * t) * 0.2) * atk;
      return [sig, sig];
    }));

    this.sfxBuffers.set('hit_hold_break', this.makeBuffer(sr, 0.09, (t, p) => {
      const atk = Math.exp(-p * 10);
      const sig = Math.sin(2 * Math.PI * (190 - 80 * p) * t) * 0.42 * atk;
      return [sig, sig];
    }));

    // Legacy aliases
    this.sfxBuffers.set('tap', this.sfxBuffers.get('hit_perfect')!);
    this.sfxBuffers.set('junk_hit', this.sfxBuffers.get('hit_junk')!);

    // 4. Attack Sent (skirmish / assault / overdrive)
    this.sfxBuffers.set('send_skirmish', this.makeBuffer(sr, 0.18, (t, p) => {
      const env = Math.sin(Math.PI * p) * (1 - p * 0.5);
      const freq = 420 + 520 * p;
      const sig = Math.sin(2 * Math.PI * freq * t) * 0.35;
      return [sig * env, sig * env];
    }));
    this.sfxBuffers.set('send_assault', this.makeBuffer(sr, 0.24, (t, p) => {
      const env = Math.sin(Math.PI * p) * (1 - p * 0.35);
      const freq = 340 + 780 * p;
      const sig = (Math.sin(2 * Math.PI * freq * t) + 0.5 * Math.sin(4 * Math.PI * freq * t)) * 0.28;
      return [sig * env, sig * env];
    }));
    this.sfxBuffers.set('send_overdrive', this.makeBuffer(sr, 0.32, (t, p) => {
      const env = Math.sin(Math.PI * p);
      const f1 = 220 + 980 * p;
      const f2 = 330 + 1200 * p;
      const sig = (Math.sin(2 * Math.PI * f1 * t) + Math.sin(2 * Math.PI * f2 * t)) * 0.25;
      return [sig * env, sig * env];
    }));

    // 4. Attack Cancel Clash
    this.sfxBuffers.set('cancel', this.makeBuffer(sr, 0.22, (t, p) => {
      const env = Math.exp(-p * 7);
      const sig = (Math.sin(2 * Math.PI * 880 * t) + Math.sin(2 * Math.PI * 1320 * t)) * 0.26;
      return [sig * env, sig * env];
    }));

    // 5. Junk Locked Warning
    this.sfxBuffers.set('junk_lock', this.makeBuffer(sr, 0.20, (t, p) => {
      const env = Math.exp(-p * 6);
      const freq = p < 0.5 ? 620 : 460;
      const sig = Math.sin(2 * Math.PI * freq * t) * 0.26;
      return [sig * env, sig * env];
    }));
  }

  private makeBuffer(
    sampleRate: number,
    durSec: number,
    fn: (t: number, p: number) => [number, number],
  ): AudioBuffer {
    const len = Math.max(1, Math.floor(durSec * sampleRate));
    const buf = this.ctx.createBuffer(2, len, sampleRate);
    const l = buf.getChannelData(0);
    const r = buf.getChannelData(1);
    for (let i = 0; i < len; i++) {
      const [lv, rv] = fn(i / sampleRate, i / len);
      l[i] = lv;
      r[i] = rv;
    }
    return buf;
  }

  playSfx(name: string, gainValue = 0.45, delayMs = 0): void {
    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    const delaySec = Math.max(0, delayMs) / 1000;
    src.start(delaySec > 0 ? this.ctx.currentTime + delaySec : 0);
  }

  playMetronomeAt(isAccent: boolean, ctxTimeSec: number, gainValue = 0.55): void {
    const buf = this.sfxBuffers.get(isAccent ? 'metro_accent' : 'metro_beat');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(Math.max(this.ctx.currentTime, ctxTimeSec));
  }

  playAttackSent(tier: BurstTier, gainValue = 0.48): void {
    this.playSfx(`send_${tier}`, gainValue);
  }

  playCalibrationHit(tier: JudgementTier, gainValue = 0.62, delayMs = 0): void {
    if (tier === 'miss') return;
    const key =
      tier === 'purePerfect'
        ? 'hit_pure'
        : tier === 'perfect'
        ? 'hit_perfect'
        : tier === 'great'
        ? 'hit_great'
        : tier === 'good'
        ? 'hit_good'
        : 'hit_meh';
    this.playSfx(key, gainValue, delayMs);
  }

  playHitSound(popup: JudgementPopup, gainValue = 0.62, delayMs = 0): void {
    if (popup.holdEvent === 'hold_complete') {
      this.playSfx('hit_hold_ok', gainValue * 0.72, delayMs);
      return;
    }
    if (popup.holdEvent === 'hold_break') {
      this.playSfx('hit_hold_break', gainValue * 0.75, delayMs);
      return;
    }
    if (popup.judgement === 'miss') return;
    if (popup.source === 'junk') {
      this.playSfx('hit_junk', gainValue, delayMs);
      return;
    }
    this.playCalibrationHit(popup.judgement, gainValue, delayMs);
  }

  synthesizeSong(song: SongDefinition): AudioBuffer {
    const cacheKey = song.groupId ?? song.id;
    const cached = this.songBufferCache.get(cacheKey);
    if (cached) return cached;

    const sr = this.ctx.sampleRate;
    const totalSamples = Math.ceil(((song.durationMs + 500) / 1000) * sr);
    const buf = this.ctx.createBuffer(2, totalSamples, sr);
    const bufL = buf.getChannelData(0);
    const bufR = buf.getChannelData(1);

    // 1. Pads (warm stereo detuned triangle/sine)
    for (const ev of song.padEvents) {
      const freq = midiToFreq(ev.midi);
      const startSec = ev.timeMs / 1000;
      const durSec = ev.durationMs / 1000;
      const vel = ev.velocity * 0.16;
      addEnvelopeSample(bufL, bufR, sr, startSec, durSec, (t, p) => {
        const atk = Math.min(1, p * 8);
        const rel = Math.min(1, (1 - p) * 6);
        const env = atk * rel * vel;
        const l = Math.sin(2 * Math.PI * freq * 0.997 * t) + 0.35 * Math.sin(4 * Math.PI * freq * t);
        const r = Math.sin(2 * Math.PI * freq * 1.003 * t) + 0.35 * Math.sin(4 * Math.PI * freq * t);
        return [l * env, r * env];
      });
    }

    // 2. Bass (punchy saw/sub blend)
    for (const ev of song.bassEvents) {
      const freq = midiToFreq(ev.midi);
      const startSec = ev.timeMs / 1000;
      const durSec = ev.durationMs / 1000;
      const vel = ev.velocity * 0.28;
      addEnvelopeSample(bufL, bufR, sr, startSec, durSec, (t, p) => {
        const env = Math.min(1, p * 25) * Math.exp(-p * 3.2) * vel;
        const phase = (t * freq) % 1;
        const saw = (phase * 2 - 1) * 0.35;
        const sub = Math.sin(2 * Math.PI * freq * t) * 0.75;
        const s = (saw + sub) * env;
        return [s, s];
      });
    }

    // 3. Lead melody (bright synth pluck with stereo width)
    for (const ev of song.leadEvents) {
      const freq = midiToFreq(ev.midi);
      const startSec = ev.timeMs / 1000;
      const durSec = ev.durationMs / 1000;
      const vel = ev.velocity * 0.24;
      addEnvelopeSample(bufL, bufR, sr, startSec, durSec, (t, p) => {
        const env = Math.min(1, p * 35) * Math.exp(-p * 3.8) * vel;
        const p1 = ((t * freq) % 1) * 2 - 1;
        const p2 = ((t * freq * 1.005) % 1) * 2 - 1;
        const sq = Math.sin(2 * Math.PI * freq * t) > 0 ? 0.3 : -0.3;
        const l = (p1 * 0.5 + sq * 0.35 + Math.sin(2 * Math.PI * freq * t) * 0.4) * env;
        const r = (p2 * 0.5 + sq * 0.35 + Math.sin(2 * Math.PI * freq * t) * 0.4) * env;
        return [l, r];
      });
    }

    // 4. Drums (kick, snare, hat, crash) using deterministic noise hash
    for (const d of song.drumEvents) {
      const startSec = d.timeMs / 1000;
      if (d.type === 'kick') {
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.16, (t, p) => {
          const freq = 48 + 115 * Math.exp(-p * 18);
          const env = Math.exp(-p * 9) * d.velocity * 0.48;
          const s = Math.sin(2 * Math.PI * freq * t) * env;
          return [s, s];
        });
      } else if (d.type === 'snare') {
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.14, (t, p) => {
          const env = Math.exp(-p * 11) * d.velocity * 0.28;
          const body = Math.sin(2 * Math.PI * (190 - 40 * p) * t) * 0.55;
          const noise = Math.sin(t * 98713.17) * Math.cos(t * 43117.31) * 0.75;
          const s = (body + noise) * env;
          return [s * 0.96, s * 1.04];
        });
      } else if (d.type === 'hat') {
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.045, (t, p) => {
          const env = Math.exp(-p * 16) * d.velocity * 0.14;
          const noise = Math.sin(t * 141317.9) * Math.cos(t * 79111.7);
          return [noise * env * 0.9, noise * env * 1.1];
        });
      } else {
        // crash
        addEnvelopeSample(bufL, bufR, sr, startSec, 0.65, (t, p) => {
          const env = Math.exp(-p * 4.5) * d.velocity * 0.22;
          const noise = Math.sin(t * 123457.1) * Math.cos(t * 67311.9);
          return [noise * env * 1.05, noise * env * 0.95];
        });
      }
    }

    // 5. Soft limiter / master normalization so zero clipping occurs
    for (let i = 0; i < totalSamples; i++) {
      bufL[i] = Math.tanh(bufL[i] * 0.95);
      bufR[i] = Math.tanh(bufR[i] * 0.95);
    }

    this.songBufferCache.set(cacheKey, buf);
    return buf;
  }
}
