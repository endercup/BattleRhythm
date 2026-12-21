import type { BurstTier, JudgementPopup, JudgementTier, SongDefinition } from '../core/types.ts';
import { type AudioChannelId, inferSfxChannel } from './audio_mixer.ts';
import { ATTACK_FLIGHT_MS } from './combat_impact.ts';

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

  constructor(
    private readonly ctx: AudioContext,
    private readonly outputResolver?: (channel: AudioChannelId) => AudioNode,
  ) {
    this.initSfx();
  }

  private getOutputNode(channel: AudioChannelId): AudioNode {
    return this.outputResolver ? this.outputResolver(channel) : this.ctx.destination;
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

    // 2. Junk Defuse Chime (bright crystalline metallic chime + crisp crack snap)
    this.sfxBuffers.set('hit_junk', this.makeBuffer(sr, 0.10, (t, p) => {
      const atk = Math.exp(-p * 10);
      const snap = Math.sin(t * 98171.5) * Math.cos(t * 51349.2) * 0.48 * Math.exp(-p * 34);
      const chime =
        Math.sin(2 * Math.PI * 1920 * t) * 0.36 +
        Math.sin(2 * Math.PI * 2880 * t) * 0.25 +
        Math.sin(2 * Math.PI * 3840 * t) * 0.14;
      const sig = Math.tanh((chime * atk + snap) * 1.2);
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

    // 4. Attack Launch (crisp mechanical trigger latch click + accelerating plasma whip)
    this.sfxBuffers.set('send_skirmish', this.makeBuffer(sr, 0.20, (t, p) => {
      const latchEnv = Math.exp(-t * 145);
      const latch = (Math.sin(2 * Math.PI * (1450 - 700 * p) * t) * 0.55 + Math.sin(t * 94111.3) * 0.45) * latchEnv;
      const whooshEnv = Math.min(1, p * 9) * (1 - p * 0.65);
      const freq = 360 + 680 * p * p;
      const whip = Math.sin(2 * Math.PI * freq * t) * 0.32 * whooshEnv;
      const sig = Math.tanh((latch + whip) * 1.15);
      return [sig, sig];
    }));
    this.sfxBuffers.set('send_assault', this.makeBuffer(sr, 0.22, (t, p) => {
      const latchEnv = Math.exp(-t * 130);
      const latch = (Math.sin(2 * Math.PI * (1620 - 800 * p) * t) * 0.62 + Math.sin(t * 97313.7) * 0.52) * latchEnv;
      const whooshEnv = Math.min(1, p * 8) * (1 - p * 0.45);
      const freq = 300 + 960 * p * p;
      const whip = (Math.sin(2 * Math.PI * freq * t) + 0.45 * Math.sin(4 * Math.PI * freq * t)) * 0.30 * whooshEnv;
      const sig = Math.tanh((latch + whip) * 1.25);
      return [sig * 0.96, sig * 1.04];
    }));
    this.sfxBuffers.set('send_overdrive', this.makeBuffer(sr, 0.24, (t, p) => {
      const latchEnv = Math.exp(-t * 115);
      const latch = (Math.sin(2 * Math.PI * 1850 * t) * 0.65 + Math.sin(t * 101119.3) * 0.58) * latchEnv;
      const whooshEnv = Math.min(1, p * 7) * (1 - p * 0.35);
      const f1 = 220 + 1120 * p * p;
      const f2 = 330 + 1480 * p * p;
      const whip = (Math.sin(2 * Math.PI * f1 * t) + 0.65 * Math.sin(2 * Math.PI * f2 * t)) * 0.28 * whooshEnv;
      const sig = Math.tanh((latch + whip) * 1.32);
      return [sig * 0.94, sig * 1.06];
    }));

    // 4b. Tetris-Style "KA-LA!" Collision Crunch (rigid block/crystal 2-syllable slam)
    const makeKaLaImpact = (
      durSec: number,
      subAmp: number,
      clack2Sec: number,
      clack3Sec: number | null,
      drive: number,
    ): AudioBuffer =>
      this.makeBuffer(sr, durSec, (t) => {
        let s = 0;
        // Syllable 1: "KA" (0ms) — hard polycarbonate crack + woody-metal knock + chest thump
        const kaCrack = Math.sin(t * 97313.3) * Math.cos(t * 53197.1) * 0.72 * Math.exp(-t * 165);
        const kaKnock = Math.sin(2 * Math.PI * (1460 - 920 * Math.min(1, t / 0.038)) * t) * 0.52 * Math.exp(-t * 78);
        const kaSub = Math.sin(2 * Math.PI * (132 - 74 * Math.min(1, t / 0.085)) * t) * subAmp * Math.exp(-t * 28);
        s += kaCrack + kaKnock + kaSub;

        // Syllable 2: "LA!" (~40ms) — crisp higher-pitched Tetris lock-in clack + crystal ring
        if (t >= clack2Sec) {
          const lt = t - clack2Sec;
          const laSnap = Math.sin(lt * 104729.7) * Math.cos(lt * 43271.3) * 0.65 * Math.exp(-lt * 175);
          const laBody =
            (Math.sin(2 * Math.PI * (2180 - 1100 * Math.min(1, lt / 0.045)) * lt) * 0.50 +
              Math.sin(2 * Math.PI * 3260 * lt) * 0.26) *
            Math.exp(-lt * 46);
          s += laSnap + laBody;
        }

        // Optional Syllable 3 (Overdrive): heavy armor-lock crunch
        if (clack3Sec !== null && t >= clack3Sec) {
          const ct = t - clack3Sec;
          const cSnap = Math.sin(ct * 88211.1) * 0.45 * Math.exp(-ct * 140);
          const cRing =
            (Math.sin(2 * Math.PI * 1760 * ct) * 0.30 +
              Math.sin(2 * Math.PI * 2640 * ct) * 0.22 +
              Math.sin(2 * Math.PI * 74 * ct) * 0.48) *
            Math.exp(-ct * 18);
          s += cSnap + cRing;
        }

        const out = Math.tanh(s * drive);
        return [out * 0.97, out * 1.03];
      });

    this.sfxBuffers.set('impact_skirmish', makeKaLaImpact(0.17, 0.42, 0.042, null, 1.18));
    this.sfxBuffers.set('impact_assault', makeKaLaImpact(0.22, 0.58, 0.038, null, 1.30));
    this.sfxBuffers.set('impact_overdrive', makeKaLaImpact(0.30, 0.72, 0.036, 0.074, 1.42));

    // 5. Attack Cancel Clash ("KENG-KA!" metallic shield parry)
    this.sfxBuffers.set('cancel', this.makeBuffer(sr, 0.24, (t) => {
      const parry =
        (Math.sin(2 * Math.PI * 1960 * t) * 0.42 +
          Math.sin(2 * Math.PI * 2940 * t) * 0.30 +
          Math.sin(t * 91813.3) * 0.35 * Math.exp(-t * 140)) *
        Math.exp(-t * 26);
      const punch = Math.sin(2 * Math.PI * 112 * t) * 0.36 * Math.exp(-t * 32);
      let snap2 = 0;
      if (t >= 0.034) {
        const lt = t - 0.034;
        snap2 = Math.sin(2 * Math.PI * (1320 + 440 * Math.min(1, lt / 0.06)) * lt) * 0.38 * Math.exp(-lt * 34);
      }
      const sig = Math.tanh((parry + punch + snap2) * 1.22);
      return [sig, sig];
    }));

    // 6. Junk Rack-Lock Drop ("KA-DA!" mechanical garbage materialize)
    this.sfxBuffers.set('junk_lock', this.makeBuffer(sr, 0.19, (t) => {
      const c1 =
        (Math.sin(2 * Math.PI * (760 - 380 * Math.min(1, t / 0.035)) * t) * 0.52 +
          Math.sin(t * 87113.1) * 0.35 * Math.exp(-t * 160)) *
        Math.exp(-t * 58);
      let c2 = 0;
      if (t >= 0.044) {
        const lt = t - 0.044;
        c2 =
          (Math.sin(2 * Math.PI * (540 - 250 * Math.min(1, lt / 0.045)) * lt) * 0.55 +
            Math.sin(2 * Math.PI * 118 * lt) * 0.38) *
          Math.exp(-lt * 38);
      }
      const sig = Math.tanh((c1 + c2) * 1.18);
      return [sig, sig];
    }));

    // 7. Mixer Channel Preview Buffers (Music chord pluck & Master confirmation chime)
    this.sfxBuffers.set('preview_music', this.makeBuffer(sr, 0.55, (t, p) => {
      const notes = [
        { start: 0.0, freq: midiToFreq(62) }, // D4
        { start: 0.065, freq: midiToFreq(69) }, // A4
        { start: 0.13, freq: midiToFreq(76) }, // E5
        { start: 0.195, freq: midiToFreq(78) }, // F#5
      ];
      let l = 0;
      let r = 0;
      for (let idx = 0; idx < notes.length; idx++) {
        const n = notes[idx];
        if (t < n.start) continue;
        const nt = t - n.start;
        const env = Math.min(1, nt * 85) * Math.exp(-nt * 6.8);
        const sawL = ((nt * n.freq * 0.997) % 1) * 2 - 1;
        const sawR = ((nt * n.freq * 1.003) % 1) * 2 - 1;
        const sine = Math.sin(2 * Math.PI * n.freq * nt);
        const panBias = idx % 2 === 0 ? 0.92 : 1.08;
        l += (sawL * 0.22 + sine * 0.42) * env * panBias;
        r += (sawR * 0.22 + sine * 0.42) * env * (2 - panBias);
      }
      const subEnv = Math.min(1, t * 40) * Math.exp(-t * 4.5);
      const sub = Math.sin(2 * Math.PI * midiToFreq(38) * t) * 0.34 * subEnv;
      const tailFade = Math.min(1, (1 - p) * 10);
      return [Math.tanh((l + sub) * 0.85) * tailFade, Math.tanh((r + sub) * 0.85) * tailFade];
    }));

    this.sfxBuffers.set('preview_master', this.makeBuffer(sr, 0.32, (t, p) => {
      const env1 = Math.min(1, t * 140) * Math.exp(-t * 14);
      const tone1 = Math.sin(2 * Math.PI * 440 * t) * 0.46 + Math.sin(2 * Math.PI * 880 * t) * 0.2;
      let tone2 = 0;
      if (t >= 0.08) {
        const t2 = t - 0.08;
        const env2 = Math.min(1, t2 * 140) * Math.exp(-t2 * 12);
        tone2 = (Math.sin(2 * Math.PI * 659.25 * t2) * 0.48 + Math.sin(2 * Math.PI * 1318.5 * t2) * 0.22) * env2;
      }
      const fade = Math.min(1, (1 - p) * 12);
      const sig = Math.tanh((tone1 * env1 + tone2) * 0.92) * fade;
      return [sig, sig];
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

  playSfx(name: string, gainValue = 0.45, delayMs = 0, channel?: AudioChannelId): void {
    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    gain.connect(this.getOutputNode(channel ?? inferSfxChannel(name)));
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
    gain.connect(this.getOutputNode('metronome'));
    src.start(Math.max(this.ctx.currentTime, ctxTimeSec));
  }

  playPannedSfx(
    name: string,
    gainValue = 0.45,
    delayMs = 0,
    pan = 0,
    channel?: AudioChannelId,
  ): void {
    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain);
    const dest = this.getOutputNode(channel ?? inferSfxChannel(name));

    if (pan !== 0 && typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(panner);
      panner.connect(dest);
    } else {
      gain.connect(dest);
    }

    const delaySec = Math.max(0, delayMs) / 1000;
    src.start(delaySec > 0 ? this.ctx.currentTime + delaySec : 0);
  }

  playAttackSent(tier: BurstTier, gainValue = 0.48): void {
    this.playSfx(`send_${tier}`, gainValue, 0, 'combat');
  }

  /**
   * Plays the full 2-stage Tetris-style attack audio sequence:
   * 1) Immediate mechanical launch click + whip panned toward attacker (0ms)
   * 2) Sample-accurate "KA-LA!" collision crunch panned toward defender (+210ms)
   */
  playAttackImpactSequence(
    tier: BurstTier,
    attackerIndex: 0 | 1,
    isYouInvolved = true,
  ): void {
    const launchPan = attackerIndex === 0 ? -0.18 : 0.18;
    const impactPan = attackerIndex === 0 ? 0.24 : -0.24;
    const launchGain = isYouInvolved ? 0.46 : 0.30;
    const impactGain = isYouInvolved ? 0.64 : 0.44;
    this.playPannedSfx(`send_${tier}`, launchGain, 0, launchPan, 'combat');
    this.playPannedSfx(`impact_${tier}`, impactGain, ATTACK_FLIGHT_MS, impactPan, 'combat');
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
    this.playSfx(key, gainValue, delayMs, 'hitsound');
  }

  playHitSound(popup: JudgementPopup, gainValue = 0.62, delayMs = 0): void {
    if (popup.holdEvent === 'hold_complete') {
      this.playSfx('hit_hold_ok', gainValue * 0.72, delayMs, 'hitsound');
      return;
    }
    if (popup.holdEvent === 'hold_break') {
      this.playSfx('hit_hold_break', gainValue * 0.75, delayMs, 'hitsound');
      return;
    }
    if (popup.judgement === 'miss') return;
    if (popup.source === 'junk') {
      this.playSfx('hit_junk', gainValue, delayMs, 'hitsound');
      return;
    }
    this.playCalibrationHit(popup.judgement, gainValue, delayMs);
  }

  playChannelPreview(channel: AudioChannelId): void {
    switch (channel) {
      case 'master':
        this.playSfx('preview_master', 0.65, 0, 'master');
        return;
      case 'music':
        this.playSfx('preview_music', 0.78, 0, 'music');
        return;
      case 'hitsound':
        this.playSfx('hit_pure', 0.68, 0, 'hitsound');
        return;
      case 'combat':
        this.playPannedSfx('impact_assault', 0.64, 0, 0, 'combat');
        return;
      case 'metronome':
        this.playSfx('metro_accent', 0.60, 0, 'metronome');
        return;
    }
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
