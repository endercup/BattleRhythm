import { BOT_PROFILES, cloneBalanceConfig } from '../config/balance.ts';
import { MatchEngine } from '../core/match_engine.ts';
import { OszImportError, parseOszPackage } from '../core/osz_importer.ts';
import { hashSeed } from '../core/prng.ts';
import {
  SOLO_RATE_MAX,
  SOLO_RATE_MIN,
  SOLO_RATE_STEP,
  clampPlaybackRate,
  computeSoloClearLamp,
  computeSoloGrade,
  getSoloGradeColor,
} from '../core/solo_grade.ts';
import type {
  BalanceConfig,
  BotDifficultyId,
  BotFireStrategy,
  FireMode,
  Lane,
  MatchMode,
  MatchResult,
  MatchSnapshot,
  ReplayData,
  ScoringMode,
  SongDefinition,
} from '../core/types.ts';
import {
  getAllSongs,
  getSongById,
  getSongGroups,
  pickMatchSong,
  registerImportedPack,
  unregisterImportedPack,
} from '../songs/index.ts';
import { AudioClock } from './audio_clock.ts';
import {
  AudioMixerBus,
  type VolumeSettings,
  isPartAudible,
  sanitizeVolumeSettings,
  setChannelVolume,
  toggleChannelMute,
} from './audio_mixer.ts';
import { ProceduralAudioSynth } from './audio_synth.ts';
import { CalibrationModal } from './calibration_modal.ts';
import { DebugPanel } from './debug_panel.ts';
import { drawHitErrorHistogram } from './error_histogram.ts';
import type { HitEffectStyle } from './hit_effects.ts';
import {
  type Locale,
  applyDomTranslations,
  detectInitialLocale,
  saveLocale,
  t,
} from './i18n.ts';
import { InputManager } from './input_manager.ts';
import {
  type LaneKeybinds,
  formatAllKeybindsSummary,
  formatKeyCodeLabel,
  getLaneKeyLabels,
  sanitizeKeybindConfig,
} from './keybinds.ts';
import { KeybindsModal } from './keybinds_modal.ts';
import {
  deleteStoredOszPack,
  listStoredOszPacks,
  saveStoredOszPack,
} from './osz_store.ts';
import {
  animateModalOpenAfterLayout,
  animateSettingsPaneSwitch,
  closeModalAnimated,
  transitionBetweenScreens,
} from './page_transitions.ts';
import { BattleRenderer } from './renderer.ts';
import { ScrollSpeedModal, approachMsToOsuSpeed } from './scroll_modal.ts';
import {
  type RecordSoloRunOutcome,
  type SoloScoreRecord,
  getBestSoloRecordForSong,
  getSoloRecord,
  recordSoloRun,
} from './solo_scores.ts';
import { renderSongPickerList } from './song_picker.ts';
import { SongPreviewPlayer, computeSongPreviewStartMs } from './song_preview.ts';
import {
  type BattleLayoutId,
  type ChamferPreset,
  DEFAULT_VISUAL_TUNING,
  type NoteSkinId,
  type PlayerSide,
  type VisualTuningPrefs,
  applyVisualThemeToDocument,
  getPlayerIndexForSide,
  sanitizeVisualTuning,
} from './visual_theme.ts';
import { VolumeModal, syncRangeSliderVisual } from './volume_modal.ts';

type ScreenId =
  | 'title'
  | 'menu'
  | 'multiplayer'
  | 'singleplayer'
  | 'practice'
  | 'lobby'
  | 'settings'
  | 'match'
  | 'results';

interface AppSettings {
  locale: Locale;
  p1SongId: string;
  forceP1Song: boolean;
  botDifficulty: BotDifficultyId;
  botStrategy: BotFireStrategy;
  watchMode: boolean;
  practiceRate: number;
  practiceWatchMode: boolean;
  scoringMode: ScoringMode;
  fireMode: FireMode;
  hitEffectStyle: HitEffectStyle;
  hitsoundEnabled: boolean;
  scrollApproachMs: number;
  inputOffsetMs: number;
  hitsoundOffsetMs: number;
  upscroll: boolean;
  volume: VolumeSettings;
  devMode: boolean;
  visual: VisualTuningPrefs;
  keybinds: LaneKeybinds;
  fireKey: string;
}

const PREFS_KEY = 'battlerhythm_prefs_v1';

const HASH_BY_SCREEN: Record<ScreenId, string> = {
  title: '#/title',
  menu: '#/menu',
  multiplayer: '#/multiplayer',
  singleplayer: '#/singleplayer',
  practice: '#/singleplayer/practice',
  lobby: '#/singleplayer/sim',
  settings: '#/settings',
  match: '#/match',
  results: '#/results',
};

const PARENT_SCREEN: Partial<Record<ScreenId, ScreenId>> = {
  menu: 'title',
  multiplayer: 'menu',
  singleplayer: 'menu',
  practice: 'singleplayer',
  lobby: 'singleplayer',
  settings: 'menu',
  results: 'lobby',
};

function screenFromHash(hash: string): ScreenId | null {
  const norm = hash.trim().toLowerCase();
  for (const [id, h] of Object.entries(HASH_BY_SCREEN)) {
    if (h === norm) return id as ScreenId;
  }
  return null;
}

function loadSavedPrefs(): Partial<AppSettings> & { audioOffsetMs?: number } {
  try {
    const raw = globalThis.localStorage?.getItem(PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<AppSettings> & { audioOffsetMs?: number };
  } catch {
    return {};
  }
}

function savePrefs(s: AppSettings): void {
  try {
    globalThis.localStorage?.setItem(
      PREFS_KEY,
      JSON.stringify({
        hitEffectStyle: s.hitEffectStyle,
        hitsoundEnabled: s.hitsoundEnabled,
        scrollApproachMs: s.scrollApproachMs,
        inputOffsetMs: s.inputOffsetMs,
        hitsoundOffsetMs: s.hitsoundOffsetMs,
        upscroll: s.upscroll,
        scoringMode: s.scoringMode,
        fireMode: s.fireMode,
        devMode: s.devMode,
        visual: s.visual,
        keybinds: s.keybinds,
        fireKey: s.fireKey,
        volume: s.volume,
        practiceRate: s.practiceRate,
      }),
    );
  } catch {
    // ignore storage errors
  }
}

const savedPrefs = loadSavedPrefs();
const initialKeybinds = sanitizeKeybindConfig(savedPrefs.keybinds, savedPrefs.fireKey);
const initialVolume = sanitizeVolumeSettings(savedPrefs.volume, savedPrefs.hitsoundEnabled);

const settings: AppSettings = {
  locale: detectInitialLocale(),
  p1SongId: 'neon_pulse',
  forceP1Song: false,
  botDifficulty: 'club',
  botStrategy: 'adaptive',
  watchMode: false,
  practiceRate: clampPlaybackRate(savedPrefs.practiceRate ?? 1.0),
  practiceWatchMode: false,
  scoringMode: savedPrefs.scoringMode ?? 'leak_penalty',
  fireMode: savedPrefs.fireMode ?? 'manual',
  hitEffectStyle: savedPrefs.hitEffectStyle === 'classic' ? 'classic' : 'enhanced',
  hitsoundEnabled: !initialVolume.muted.hitsound,
  scrollApproachMs: savedPrefs.scrollApproachMs ?? 650,
  inputOffsetMs: savedPrefs.inputOffsetMs ?? savedPrefs.audioOffsetMs ?? 0,
  hitsoundOffsetMs: savedPrefs.hitsoundOffsetMs ?? 0,
  upscroll: savedPrefs.upscroll ?? false,
  volume: initialVolume,
  devMode: savedPrefs.devMode ?? true,
  visual: sanitizeVisualTuning(savedPrefs.visual),
  keybinds: initialKeybinds.lanes,
  fireKey: initialKeybinds.fire,
};

let currentScreen: ScreenId = 'title';
let activeMatchPlayerIndex: 0 | 1 = getPlayerIndexForSide(settings.visual.playerSide);

let audioCtx: AudioContext | null = null;
let mixerBus: AudioMixerBus | null = null;
let synth: ProceduralAudioSynth | null = null;
let clock: AudioClock | null = null;
let songPreview: SongPreviewPlayer | null = null;
let previewRequestSeq = 0;
let renderer: BattleRenderer | null = null;
let debugPanel: DebugPanel | null = null;
let calibrationModal: CalibrationModal | null = null;
let scrollModal: ScrollSpeedModal | null = null;
let keybindsModal: KeybindsModal | null = null;
let volumeModal: VolumeModal | null = null;
let inputManager: InputManager | null = null;

let activeEngine: MatchEngine | null = null;
let activeSong: SongDefinition | null = null;
let activeSongBuffer: AudioBuffer | null = null;
let activeConfig: BalanceConfig = cloneBalanceConfig();
let activeMatchMode: MatchMode = 'battle';
let activePlaybackRate = 1.0;
let activeSoloBest: SoloScoreRecord | null = null;
let lastMatchMode: MatchMode = 'battle';
let lastSoloOutcome: RecordSoloRunOutcome | null = null;
let activeMatchBanner = '';
let activeMatchBannerMode:
  | { type: 'locked'; songId: string }
  | { type: 'roulette'; p1Id: string; p2Id: string; pickedFrom: 1 | 2 }
  | { type: 'replay' }
  | null = null;
let lastReplay: ReplayData | null = null;
let lastMatchResult: MatchResult | null = null;
let replayPlaybackEvents: ReplayData['events'] | null = null;
let replayCursor = 0;

let rafId = 0;
let titleRafId = 0;
let lastSeenEffectId = 0;
const playedHitsoundIds = new Set<number>();

// Imported .osz audio & background caches
const importedAudioBytes = new Map<string, Uint8Array>();
const decodedAudioCache = new Map<string, AudioBuffer>();
const bgImageCache = new Map<string, HTMLImageElement>();
let activeBackgroundImage: HTMLImageElement | null = null;

// DOM references
const appEl = document.getElementById('app') as HTMLElement;
const screenEls: Record<ScreenId, HTMLElement> = {
  title: document.getElementById('title-screen') as HTMLElement,
  menu: document.getElementById('main-menu-screen') as HTMLElement,
  multiplayer: document.getElementById('multiplayer-screen') as HTMLElement,
  singleplayer: document.getElementById('singleplayer-screen') as HTMLElement,
  practice: document.getElementById('practice-screen') as HTMLElement,
  lobby: document.getElementById('lobby-screen') as HTMLElement,
  settings: document.getElementById('settings-screen') as HTMLElement,
  match: document.getElementById('match-screen') as HTMLElement,
  results: document.getElementById('results-screen') as HTMLElement,
};
const pauseModal = document.getElementById('pause-modal') as HTMLElement;
const songListEl = document.getElementById('song-list') as HTMLElement;
const practiceSongListEl = document.getElementById('practice-song-list') as HTMLElement;
const rouletteBanner = document.getElementById('roulette-banner') as HTMLElement;
const oszStatusEl = document.getElementById('osz-status') as HTMLElement;
const practiceOszStatusEl = document.getElementById('practice-osz-status') as HTMLElement;

function ensureAudio(): {
  ctx: AudioContext;
  synth: ProceduralAudioSynth;
  clock: AudioClock;
  mixer: AudioMixerBus;
} {
  if (!audioCtx) {
    const AudioCtor = window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtor();
    mixerBus = new AudioMixerBus(audioCtx, settings.volume);
    synth = new ProceduralAudioSynth(audioCtx, (ch) => mixerBus!.getNode(ch));
    clock = new AudioClock(audioCtx, mixerBus.getPartNode('music'));
    songPreview = new SongPreviewPlayer(audioCtx, mixerBus.getPartNode('music'));
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  clock!.userOffsetMs = settings.inputOffsetMs;
  clock!.setVolume(1.0, false);
  mixerBus!.applySettings(settings.volume, true);
  return { ctx: audioCtx, synth: synth!, clock: clock!, mixer: mixerBus! };
}

function drawTitleBackdropFrame(ts: number): void {
  if (currentScreen !== 'title') {
    titleRafId = 0;
    return;
  }
  const canvas = document.getElementById('title-bg-canvas') as HTMLCanvasElement | null;
  if (canvas) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || window.innerWidth));
    const h = Math.max(320, Math.floor(rect.height || window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const tSec = ts * 0.001;
      ctx.strokeStyle = 'rgba(212, 255, 51, 0.12)';
      ctx.lineWidth = 1;
      for (let i = -2; i <= 2; i++) {
        const off = ((tSec * 24 + i * 160) % (w + 260)) - 130;
        ctx.beginPath();
        ctx.moveTo(off, h);
        ctx.lineTo(off + 190, 0);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.72);
      ctx.lineTo(w * 0.30, h * 0.72);
      ctx.lineTo(w * 0.34, h * 0.68);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 51, 85, 0.24)';
      ctx.beginPath();
      ctx.moveTo(w, h * 0.28);
      ctx.lineTo(w * 0.70, h * 0.28);
      ctx.lineTo(w * 0.66, h * 0.32);
      ctx.stroke();
    }
  }
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!reduced) {
    titleRafId = requestAnimationFrame(drawTitleBackdropFrame);
  }
}

function updateDocumentTitle(screen: ScreenId): void {
  const loc = settings.locale;
  const suffixByScreen: Partial<Record<ScreenId, string>> = {
    menu: t(loc, 'menu_heading'),
    multiplayer: t(loc, 'mp_heading'),
    singleplayer: t(loc, 'sp_heading'),
    practice: t(loc, 'practice_heading'),
    lobby: t(loc, 'sim_heading'),
    settings: t(loc, 'st_heading'),
    match: activeMatchMode === 'solo' ? t(loc, 'hud_solo_badge') : t(loc, 'sim_heading'),
    results: lastMatchMode === 'solo' ? t(loc, 'res_solo_complete') : t(loc, 'sim_heading'),
  };
  const part = suffixByScreen[screen];
  document.title = part ? `${part} | BattleRhythm` : 'BattleRhythm — 4K Mania × Junk Battle';
}

function stopSongPreview(): void {
  previewRequestSeq++;
  songPreview?.stop();
  renderSongCards();
}

async function resolveSongAudioBuffer(song: SongDefinition): Promise<AudioBuffer | null> {
  const { ctx, synth: s } = ensureAudio();
  if (song.sourceType === 'osu' && song.packId && song.audioFileName) {
    const audioKey = `${song.packId}:${song.audioFileName.toLowerCase()}`;
    let decoded = decodedAudioCache.get(audioKey);
    if (!decoded) {
      const rawBytes = importedAudioBytes.get(audioKey);
      if (!rawBytes) return null;
      try {
        const ab = rawBytes.slice().buffer;
        decoded = await ctx.decodeAudioData(ab);
        decodedAudioCache.set(audioKey, decoded);
      } catch {
        return null;
      }
    }
    song.durationMs = Math.max(song.durationMs, Math.ceil(decoded.duration * 1000));
    return decoded;
  }
  return s.synthesizeSong(song);
}

async function previewSongHighlight(song: SongDefinition): Promise<void> {
  const seq = ++previewRequestSeq;
  ensureAudio();
  const buf = await resolveSongAudioBuffer(song);
  if (seq !== previewRequestSeq || !buf || !songPreview) return;
  if (currentScreen !== 'practice' && currentScreen !== 'lobby') return;
  const startMs = computeSongPreviewStartMs(song);
  songPreview.play(song.id, buf, startMs, () => {
    renderSongCards();
  });
}

function toggleSongPreview(song: SongDefinition): void {
  const playingId = songPreview?.getPlayingSongId() ?? null;
  if (playingId === song.id) {
    stopSongPreview();
    return;
  }
  previewSongHighlight(song);
}

function showScreen(
  name: ScreenId,
  updateHash = true,
  animate = true,
  transitionStyle: 'auto' | 'blade' | 'shutter' = 'auto',
): void {
  const prev = currentScreen;
  currentScreen = name;

  if (name !== 'practice' && name !== 'lobby') {
    previewRequestSeq++;
    songPreview?.stop(false);
  }

  // Control Left-Blue / Right-Red ambient DOM wash (updated behind the 100%-covered curtain when animated)
  const washMode = name === 'lobby' || (name === 'results' && lastMatchMode === 'battle')
    ? 'faction'
    : name === 'title' || name === 'practice'
    ? 'subtle'
    : 'none';
  transitionBetweenScreens(prev, name, screenEls, animate, () => {
    appEl.setAttribute('data-wash', washMode);
  }, transitionStyle);

  updateDocumentTitle(name);

  if (updateHash && window.location.hash !== HASH_BY_SCREEN[name]) {
    try {
      history.replaceState(null, '', HASH_BY_SCREEN[name]);
    } catch {
      // ignore restricted history environments
    }
  }

  if (titleRafId) {
    cancelAnimationFrame(titleRafId);
    titleRafId = 0;
  }
  if (name === 'title') {
    titleRafId = requestAnimationFrame(drawTitleBackdropFrame);
  }
  if (name === 'practice' || name === 'lobby') {
    renderSongCards();
  }
}

function computeMatchBannerText(): string {
  if (!activeMatchBannerMode) return '';
  if (activeMatchBannerMode.type === 'replay') {
    return t(settings.locale, 'banner_replay');
  }
  if (activeMatchBannerMode.type === 'locked') {
    return t(settings.locale, 'banner_locked', {
      song: getSongById(activeMatchBannerMode.songId).title,
    });
  }
  const key = activeMatchBannerMode.pickedFrom === 1 ? 'banner_roulette_p1' : 'banner_roulette_p2';
  return t(settings.locale, key, {
    p1: getSongById(activeMatchBannerMode.p1Id).title,
    p2: getSongById(activeMatchBannerMode.p2Id).title,
  });
}

function syncToolbarLabels(): void {
  const hitFxBtn = document.getElementById('btn-hitfx');
  if (hitFxBtn) {
    hitFxBtn.textContent = t(
      settings.locale,
      settings.hitEffectStyle === 'enhanced' ? 'btn_fx_enhanced' : 'btn_fx_classic',
    );
  }
  const hsBtn = document.getElementById('btn-hitsound');
  if (hsBtn) {
    hsBtn.textContent = t(
      settings.locale,
      settings.hitsoundEnabled ? 'btn_hitsound_on' : 'btn_hitsound_off',
    );
  }
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) {
    const musicAudible = isPartAudible(settings.volume, 'music');
    muteBtn.textContent = t(settings.locale, musicAudible ? 'btn_music_on' : 'btn_music_off');
  }
  const dbgBtn = document.getElementById('btn-debug');
  if (dbgBtn) {
    dbgBtn.classList.toggle('hidden', !settings.devMode || activeMatchMode === 'solo');
  }
  const qrBtn = document.getElementById('btn-quick-restart');
  if (qrBtn) {
    qrBtn.classList.toggle('hidden', activeMatchMode !== 'solo' || Boolean(replayPlaybackEvents));
  }
}

function syncVisualControls(): void {
  applyVisualThemeToDocument(settings.visual, appEl);
  const isLeft = settings.visual.playerSide === 'left';

  // Sync Lobby & Settings 1P Blue / 2P Red side buttons
  for (const [leftId, rightId] of [
    ['btn-lobby-side-left', 'btn-lobby-side-right'],
    ['btn-st-side-left', 'btn-st-side-right'],
  ]) {
    const bL = document.getElementById(leftId);
    const bR = document.getElementById(rightId);
    if (bL) bL.classList.toggle('active-blue', isLeft);
    if (bR) bR.classList.toggle('active-red', !isLeft);
  }

  const cfgPanel = document.getElementById('lobby-config-panel');
  if (cfgPanel) {
    cfgPanel.classList.toggle('f1-blue', isLeft);
    cfgPanel.classList.toggle('f1-red', !isLeft);
  }

  const gradRange = document.getElementById('opt-grad-intensity') as HTMLInputElement | null;
  const gradVal = document.getElementById('val-grad-intensity');
  if (gradRange) gradRange.value = String(settings.visual.factionGradIntensity);
  if (gradVal) gradVal.textContent = `${settings.visual.factionGradIntensity}%`;

  const shakeRange = document.getElementById('opt-shake-intensity') as HTMLInputElement | null;
  const shakeVal = document.getElementById('val-shake-intensity');
  if (shakeRange) shakeRange.value = String(settings.visual.screenShakeIntensity);
  if (shakeVal) shakeVal.textContent = `${settings.visual.screenShakeIntensity}%`;

  const laySel = document.getElementById('opt-battle-layout') as HTMLSelectElement | null;
  if (laySel) laySel.value = settings.visual.battleLayout;

  const skinSel = document.getElementById('opt-note-skin') as HTMLSelectElement | null;
  if (skinSel) skinSel.value = settings.visual.noteSkin;

  const chamSel = document.getElementById('opt-chamfer-preset') as HTMLSelectElement | null;
  if (chamSel) chamSel.value = settings.visual.chamferPreset;

  const devChk = document.getElementById('opt-dev-mode') as HTMLInputElement | null;
  if (devChk) devChk.checked = settings.devMode;

  syncToolbarLabels();
  renderPausedMatchFrameIfActive();
}

function setPlayerSide(side: PlayerSide): void {
  settings.visual.playerSide = side;
  savePrefs(settings);
  syncVisualControls();
}

function setLocale(locale: Locale): void {
  settings.locale = locale;
  saveLocale(locale);
  applyDomTranslations(locale);

  document.querySelectorAll<HTMLButtonElement>('.lang-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === locale);
  });

  renderSongCards();
  syncToolbarLabels();
  syncScrollSummary();
  syncCalibrationSummary();
  syncKeybindsSummary();
  syncVolumeControls();
  calibrationModal?.syncUI();
  scrollModal?.syncUI();
  keybindsModal?.syncUI();
  volumeModal?.syncUI();
  activeMatchBanner = computeMatchBannerText();
  debugPanel?.setLocale(locale);
  updateDocumentTitle(currentScreen);
  renderPausedMatchFrameIfActive();
  if (lastMatchResult && currentScreen === 'results') {
    renderResultsBody(lastMatchResult);
  }
}

// Track active difficulty chart ID per song group card
const selectedDiffByGroup = new Map<string, string>([
  ['builtin_neon_pulse', 'neon_pulse'],
  ['builtin_cyber_overdrive', 'cyber_overdrive'],
  ['builtin_clockwork_tempest', 'clockwork_tempest'],
]);

function formatClockDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function syncPracticePanel(): void {
  const loc = settings.locale;
  const song = getSongById(settings.p1SongId);
  const rate = clampPlaybackRate(settings.practiceRate);
  settings.practiceRate = rate;

  const rateValEl = document.getElementById('practice-rate-val');
  if (rateValEl) rateValEl.textContent = `${rate.toFixed(2)}×`;

  const effBpm = Math.round(song.bpm * rate * 10) / 10;
  const effDur = formatClockDuration(song.durationMs / rate);
  const rateMetaEl = document.getElementById('practice-rate-meta');
  if (rateMetaEl) {
    rateMetaEl.textContent = t(loc, 'practice_rate_meta', {
      rate: rate.toFixed(2),
      bpm: effBpm,
      dur: effDur,
    });
  }

  const decBtn = document.getElementById('btn-rate-dec') as HTMLButtonElement | null;
  const incBtn = document.getElementById('btn-rate-inc') as HTMLButtonElement | null;
  if (decBtn) decBtn.disabled = rate <= SOLO_RATE_MIN + 1e-6;
  if (incBtn) incBtn.disabled = rate >= SOLO_RATE_MAX - 1e-6;

  document.querySelectorAll<HTMLButtonElement>('[data-practice-rate]').forEach((btn) => {
    const val = Number(btn.dataset.practiceRate || '1');
    const isActive = Math.abs(val - rate) < 0.005;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  const pbCard = document.getElementById('practice-pb-card');
  if (pbCard) {
    const exactPb = getSoloRecord(song.id, rate);
    const anyPb = exactPb ?? getBestSoloRecordForSong(song.id);
    if (exactPb) {
      const gradeCol = getSoloGradeColor(exactPb.grade);
      const lampText = t(loc, `res_lamp_${exactPb.clearLamp}` as const);
      pbCard.innerHTML = `
        <div class="practice-pb-top">
          <span class="mono-tag text-blue">${t(loc, 'practice_pb_heading')} · ${rate.toFixed(2)}×</span>
          <span class="solo-lamp-pill lamp-${exactPb.clearLamp}">${lampText}</span>
        </div>
        <div class="practice-pb-main">
          <span class="practice-pb-grade" style="color:${gradeCol}">${exactPb.grade}</span>
          <span class="practice-pb-acc">${exactPb.accuracy.toFixed(2)}%</span>
        </div>
        <div class="practice-pb-meta">
          EX ${exactPb.exPrecision.toFixed(1)}% · Max Combo ${exactPb.maxCombo} · UR ${exactPb.unstableRate.toFixed(1)} · ${exactPb.counts.purePerfect}/${exactPb.counts.perfect}/${exactPb.counts.great}/${exactPb.counts.good}/${exactPb.counts.meh}/${exactPb.counts.miss}
        </div>
      `;
    } else {
      const otherNote = anyPb
        ? `<div class="practice-pb-meta">${t(loc, 'practice_pb_other_rate', {
            grade: anyPb.grade,
            acc: anyPb.accuracy.toFixed(2),
            rate: anyPb.rate.toFixed(2),
          })}</div>`
        : '';
      pbCard.innerHTML = `
        <div class="practice-pb-top">
          <span class="mono-tag text-blue">${t(loc, 'practice_pb_heading')} · ${rate.toFixed(2)}×</span>
        </div>
        <div class="practice-pb-empty">${t(loc, 'practice_pb_empty', { rate: rate.toFixed(2) })}</div>
        ${otherNote}
      `;
    }
  }
}

function setPracticeRate(nextRate: number): void {
  settings.practiceRate = clampPlaybackRate(nextRate);
  savePrefs(settings);
  syncPracticePanel();
}

function renderSongCards(): void {
  const groups = getSongGroups();
  const allSongs = getAllSongs();
  if (!allSongs.some((s) => s.id === settings.p1SongId)) {
    settings.p1SongId = allSongs[0].id;
  }

  const playingPreviewSongId = songPreview?.getPlayingSongId() ?? null;
  const onSelectSong = (song: SongDefinition, autoPreview: boolean) => {
    const prevSong = getSongById(settings.p1SongId);
    const groupChanged = (prevSong.groupId ?? prevSong.id) !== (song.groupId ?? song.id);
    settings.p1SongId = song.id;
    renderSongCards();
    if (autoPreview && (groupChanged || playingPreviewSongId === null)) {
      previewSongHighlight(song);
    }
  };

  const sharedParams = {
    groups,
    selectedSongId: settings.p1SongId,
    selectedDiffByGroup,
    locale: settings.locale,
    playingPreviewSongId,
    getPbForChart: (songId: string) => getBestSoloRecordForSong(songId),
    onSelectSong,
    onTogglePreview: (song: SongDefinition) => toggleSongPreview(song),
    onRemovePack: (packId: string) => {
      removeImportedPack(packId);
    },
  };

  renderSongPickerList({ container: songListEl, ...sharedParams });
  renderSongPickerList({ container: practiceSongListEl, ...sharedParams });
  syncPracticePanel();
}

function setOszStatus(message: string, isError = false): void {
  for (const el of [oszStatusEl, practiceOszStatusEl]) {
    if (!el) continue;
    if (!message) {
      el.classList.add('hidden');
      continue;
    }
    el.textContent = message;
    el.classList.toggle('error', isError);
    el.classList.remove('hidden');
  }
}

function registerParsedPack(
  packId: string,
  songs: SongDefinition[],
  audioFiles: Map<string, Uint8Array>,
): void {
  registerImportedPack(packId, songs);
  for (const [audioKey, bytes] of audioFiles.entries()) {
    importedAudioBytes.set(`${packId}:${audioKey}`, bytes);
  }
}

async function removeImportedPack(packId: string): Promise<void> {
  unregisterImportedPack(packId);
  for (const key of Array.from(importedAudioBytes.keys())) {
    if (key.startsWith(`${packId}:`)) {
      importedAudioBytes.delete(key);
      decodedAudioCache.delete(key);
    }
  }
  await deleteStoredOszPack(packId);
  renderSongCards();
}

async function handleOszFiles(files: FileList | File[]): Promise<void> {
  const fileArr = Array.from(files);
  if (fileArr.length === 0) return;

  for (const file of fileArr) {
    setOszStatus(t(settings.locale, 'osz_loading', { file: file.name }), false);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const packId = `osz_${hashSeed(file.name, bytes.byteLength, Date.now()).toString(16)}`;
      const result = await parseOszPackage(bytes, file.name, packId);

      registerParsedPack(packId, result.songs, result.audioFiles);
      await saveStoredOszPack({
        packId,
        fileName: file.name,
        importedAt: Date.now(),
        bytes: buffer,
      });

      selectedDiffByGroup.set(packId, result.songs[0].id);
      settings.p1SongId = result.songs[0].id;
      settings.forceP1Song = true;
      const forceSongChk = document.getElementById('opt-force-song') as HTMLInputElement | null;
      if (forceSongChk) forceSongChk.checked = true;

      renderSongCards();

      const skippedStr = result.skippedCount > 0
        ? t(settings.locale, 'osz_imported_skipped', { n: result.skippedCount })
        : '';
      setOszStatus(
        t(settings.locale, 'osz_imported_ok', {
          count: result.songs.length,
          file: file.name,
          skipped: skippedStr,
        }),
        false,
      );
    } catch (err) {
      let msgKey:
        | 'osz_err_invalid_zip'
        | 'osz_err_no_osu'
        | 'osz_err_no_4k'
        | 'osz_err_missing_audio' = 'osz_err_invalid_zip';
      if (err instanceof OszImportError) {
        if (err.code === 'no_osu_files') msgKey = 'osz_err_no_osu';
        else if (err.code === 'no_4k_charts') msgKey = 'osz_err_no_4k';
        else if (err.code === 'missing_audio') msgKey = 'osz_err_missing_audio';
      }
      setOszStatus(t(settings.locale, msgKey, { file: file.name }), true);
    }
  }
}

async function restorePersistedOszPacks(): Promise<void> {
  const packs = await listStoredOszPacks();
  if (packs.length === 0) return;
  for (const pack of packs) {
    try {
      const bytes = new Uint8Array(pack.bytes);
      const result = await parseOszPackage(bytes, pack.fileName, pack.packId);
      registerParsedPack(pack.packId, result.songs, result.audioFiles);
    } catch {
      // Ignore corrupted cached entry
    }
  }
  renderSongCards();
}

function bindTreeAndControls(): void {
  // Title Screen gesture unlocks Web Audio and enters Main Menu
  const titleEl = screenEls.title;
  const enterFromTitle = () => {
    if (currentScreen !== 'title') return;
    ensureAudio();
    showScreen('menu');
  };
  titleEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-stop-title]')) return;
    enterFromTitle();
  });
  document.getElementById('btn-title-enter')?.addEventListener('click', (e) => {
    e.stopPropagation();
    enterFromTitle();
  });

  // Tree navigation buttons (strict guard against locked items)
  document.querySelectorAll<HTMLElement>('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => {
      if ((el as HTMLButtonElement).disabled || el.classList.contains('is-locked')) return;
      const dest = el.dataset.nav as ScreenId | undefined;
      if (dest && dest in screenEls) {
        showScreen(dest);
      }
    });
  });

  // Settings 6-category tabs
  document.querySelectorAll<HTMLButtonElement>('[data-st-tab]').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const targetTab = tabBtn.dataset.stTab;
      document.querySelectorAll<HTMLButtonElement>('[data-st-tab]').forEach((b) => {
        const active = b.dataset.stTab === targetTab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      let activePane: HTMLElement | null = null;
      document.querySelectorAll<HTMLElement>('[data-st-pane]').forEach((pane) => {
        const isTarget = pane.dataset.stPane === targetTab;
        pane.classList.toggle('hidden', !isTarget);
        if (isTarget) activePane = pane;
      });
      if (activePane) {
        animateSettingsPaneSwitch(activePane);
      }
    });
  });

  // Player Side selectors (Simulated Battle Setup & Settings -> Visuals)
  document.querySelectorAll<HTMLButtonElement>('[data-set-side]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const side = btn.dataset.setSide === 'right' ? 'right' : 'left';
      setPlayerSide(side);
    });
  });

  // Language buttons across all screens & pause modal
  document.querySelectorAll<HTMLButtonElement>('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const lang = btn.dataset.lang as Locale | undefined;
      if (lang) setLocale(lang);
    });
  });

  // .osz Dropzones (shared across Simulated Battle and Practice / Solo)
  const bindOszDropzone = (dropId: string, inputId: string, browseId: string) => {
    const dropzone = document.getElementById(dropId) as HTMLElement | null;
    const fileInput = document.getElementById(inputId) as HTMLInputElement | null;
    const browseBtn = document.getElementById(browseId) as HTMLButtonElement | null;
    if (!dropzone || !fileInput || !browseBtn) return;
    const openPicker = () => fileInput.click();
    browseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openPicker();
    });
    dropzone.addEventListener('click', openPicker);
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openPicker();
      }
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('drag-over');
    });
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      if (e.dataTransfer?.files) {
        handleOszFiles(e.dataTransfer.files);
      }
    });
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        handleOszFiles(fileInput.files);
        fileInput.value = '';
      }
    });
  };
  bindOszDropzone('osz-dropzone', 'osz-file-input', 'osz-browse-btn');
  bindOszDropzone('practice-osz-dropzone', 'practice-osz-file-input', 'practice-osz-browse-btn');

  // Lobby & Settings Form Controls
  const botDiffSel = document.getElementById('opt-bot-diff') as HTMLSelectElement;
  const botStratSel = document.getElementById('opt-bot-strat') as HTMLSelectElement;
  const scoringSel = document.getElementById('opt-scoring') as HTMLSelectElement;
  const fireSel = document.getElementById('opt-fire') as HTMLSelectElement;
  const hitFxSel = document.getElementById('opt-hit-fx') as HTMLSelectElement;
  const hitsoundChk = document.getElementById('opt-hitsound') as HTMLInputElement;
  const upscrollChk = document.getElementById('opt-upscroll') as HTMLInputElement;
  const watchChk = document.getElementById('opt-watch') as HTMLInputElement;
  const forceSongChk = document.getElementById('opt-force-song') as HTMLInputElement;
  const devModeChk = document.getElementById('opt-dev-mode') as HTMLInputElement;
  const gradRange = document.getElementById('opt-grad-intensity') as HTMLInputElement;
  const shakeRange = document.getElementById('opt-shake-intensity') as HTMLInputElement;
  const layoutSel = document.getElementById('opt-battle-layout') as HTMLSelectElement;
  const skinSel = document.getElementById('opt-note-skin') as HTMLSelectElement;
  const chamferSel = document.getElementById('opt-chamfer-preset') as HTMLSelectElement;

  // Hydrate persisted values
  scoringSel.value = settings.scoringMode;
  fireSel.value = settings.fireMode;
  hitFxSel.value = settings.hitEffectStyle;
  hitsoundChk.checked = settings.hitsoundEnabled;
  upscrollChk.checked = settings.upscroll;
  devModeChk.checked = settings.devMode;
  syncScrollSummary();
  syncCalibrationSummary();
  syncKeybindsSummary();
  syncVolumeControls();
  syncVisualControls();

  botDiffSel.addEventListener('change', () => {
    settings.botDifficulty = botDiffSel.value as BotDifficultyId;
  });
  botStratSel.addEventListener('change', () => {
    settings.botStrategy = botStratSel.value as BotFireStrategy;
  });
  scoringSel.addEventListener('change', () => {
    settings.scoringMode = scoringSel.value as ScoringMode;
    savePrefs(settings);
  });
  fireSel.addEventListener('change', () => {
    settings.fireMode = fireSel.value as FireMode;
    savePrefs(settings);
  });
  hitFxSel.addEventListener('change', () => {
    setHitEffectStyle(hitFxSel.value as HitEffectStyle);
  });
  hitsoundChk.addEventListener('change', () => {
    toggleHitsound(hitsoundChk.checked);
  });
  upscrollChk.addEventListener('change', () => {
    settings.upscroll = upscrollChk.checked;
    savePrefs(settings);
    scrollModal?.syncUI();
  });
  watchChk.addEventListener('change', () => {
    settings.watchMode = watchChk.checked;
  });
  forceSongChk.addEventListener('change', () => {
    settings.forceP1Song = forceSongChk.checked;
  });
  devModeChk.addEventListener('change', () => {
    settings.devMode = devModeChk.checked;
    savePrefs(settings);
    syncToolbarLabels();
    if (!settings.devMode) debugPanel?.toggle(false);
  });

  // Live Visual Fine-Tuning Controls ([1.3.3])
  gradRange.addEventListener('input', () => {
    settings.visual.factionGradIntensity = Number(gradRange.value);
    savePrefs(settings);
    syncVisualControls();
  });
  shakeRange.addEventListener('input', () => {
    settings.visual.screenShakeIntensity = Number(shakeRange.value);
    savePrefs(settings);
    syncVisualControls();
  });
  layoutSel.addEventListener('change', () => {
    settings.visual.battleLayout = layoutSel.value as BattleLayoutId;
    savePrefs(settings);
    syncVisualControls();
  });
  skinSel.addEventListener('change', () => {
    settings.visual.noteSkin = skinSel.value as NoteSkinId;
    savePrefs(settings);
    syncVisualControls();
  });
  chamferSel.addEventListener('change', () => {
    settings.visual.chamferPreset = chamferSel.value as ChamferPreset;
    savePrefs(settings);
    syncVisualControls();
  });
  document.getElementById('btn-reset-visual')?.addEventListener('click', () => {
    settings.visual = { ...DEFAULT_VISUAL_TUNING };
    savePrefs(settings);
    syncVisualControls();
  });

  // Settings direct Master Volume slider & mute button ([1.3.2])
  const masterVolRange = document.getElementById('opt-master-volume') as HTMLInputElement | null;
  masterVolRange?.addEventListener('input', () => {
    applyVolumeSettings(setChannelVolume(settings.volume, 'master', Number(masterVolRange.value)));
  });
  document.getElementById('btn-settings-master-mute')?.addEventListener('click', (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    applyVolumeSettings(toggleChannelMute(settings.volume, 'master'));
  });

  // Modal Open Triggers (Practice Studio, Simulated Battle Lobby, and Settings)
  const openScroll = () => {
    stopSongPreview();
    scrollModal?.open();
  };
  const openCalib = () => {
    stopSongPreview();
    calibrationModal?.open();
  };
  const openKeybinds = () => {
    keybindsModal?.open();
  };
  const openVolume = () => {
    stopSongPreview();
    volumeModal?.open();
  };
  document.getElementById('btn-open-scroll')?.addEventListener('click', openScroll);
  document.getElementById('btn-practice-scroll')?.addEventListener('click', openScroll);
  document.getElementById('btn-settings-scroll')?.addEventListener('click', openScroll);
  document.getElementById('btn-open-calibration')?.addEventListener('click', openCalib);
  document.getElementById('btn-practice-calibration')?.addEventListener('click', openCalib);
  document.getElementById('btn-settings-calib')?.addEventListener('click', openCalib);
  document.getElementById('btn-open-keybinds')?.addEventListener('click', openKeybinds);
  document.getElementById('btn-practice-keybinds')?.addEventListener('click', openKeybinds);
  document.getElementById('btn-settings-keybinds')?.addEventListener('click', openKeybinds);
  document.getElementById('btn-open-volume')?.addEventListener('click', openVolume);
  document.getElementById('btn-practice-volume')?.addEventListener('click', openVolume);
  document.getElementById('btn-settings-volume')?.addEventListener('click', openVolume);

  // Practice Studio Rate & Auto-Play Controls
  document.getElementById('btn-rate-dec')?.addEventListener('click', () => {
    setPracticeRate(settings.practiceRate - SOLO_RATE_STEP);
  });
  document.getElementById('btn-rate-inc')?.addEventListener('click', () => {
    setPracticeRate(settings.practiceRate + SOLO_RATE_STEP);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-practice-rate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setPracticeRate(Number(btn.dataset.practiceRate || '1'));
    });
  });
  const practiceWatchChk = document.getElementById('opt-practice-watch') as HTMLInputElement | null;
  if (practiceWatchChk) {
    practiceWatchChk.checked = settings.practiceWatchMode;
    practiceWatchChk.addEventListener('change', () => {
      settings.practiceWatchMode = practiceWatchChk.checked;
    });
  }
  document.getElementById('btn-start-practice')?.addEventListener('click', () => {
    startSoloPractice(true);
  });

  document.getElementById('btn-start-match')?.addEventListener('click', () => {
    startNewMatch();
  });

  // Global Keyboard Navigation (Enter on Title, hierarchical Esc outside Match)
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    const calibOpen = !document.getElementById('calibration-modal')?.classList.contains('hidden');
    const scrollOpen = !document.getElementById('scroll-modal')?.classList.contains('hidden');
    const keybindsOpen = Boolean(keybindsModal?.isModalOpen());
    const volumeOpen = Boolean(volumeModal?.isModalOpen());
    if (calibOpen || scrollOpen || keybindsOpen || volumeOpen) return;

    if (currentScreen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      e.preventDefault();
      enterFromTitle();
      return;
    }

    if (e.code === 'Escape' && currentScreen !== 'match') {
      const parent = currentScreen === 'results'
        ? (lastMatchMode === 'solo' ? 'practice' : 'lobby')
        : PARENT_SCREEN[currentScreen];
      if (parent) {
        e.preventDefault();
        showScreen(parent);
      }
    }
  });

  window.addEventListener('hashchange', () => {
    const target = screenFromHash(window.location.hash);
    if (!target || target === currentScreen) return;
    if (target === 'match' && !activeEngine) return;
    if (target === 'results' && !lastMatchResult) return;
    if (currentScreen === 'match' && target !== 'match') {
      stopCurrentMatch();
    }
    showScreen(target, false);
  });
}

async function startNewMatch(): Promise<void> {
  const seed = (Date.now() ^ Math.floor(Math.random() * 1_000_000)) >>> 0;
  const allSongs = getAllSongs();
  const botPickIdx = seed % allSongs.length;
  const p2PickId = settings.forceP1Song ? settings.p1SongId : allSongs[botPickIdx].id;
  const picked = pickMatchSong(settings.p1SongId, p2PickId, seed);

  rouletteBanner.textContent = settings.forceP1Song
    ? t(settings.locale, 'roulette_locked', { song: picked.song.title })
    : t(settings.locale, 'roulette_picked', {
        p1: getSongById(settings.p1SongId).title,
        p2: getSongById(p2PickId).title,
        selected: picked.song.title,
        from: picked.pickedFrom,
      });

  activeMatchBannerMode = settings.forceP1Song
    ? { type: 'locked', songId: picked.song.id }
    : { type: 'roulette', p1Id: settings.p1SongId, p2Id: p2PickId, pickedFrom: picked.pickedFrom };
  activeMatchBanner = computeMatchBannerText();

  await launchEngineWithConfig({
    mode: 'battle',
    playbackRate: 1.0,
    song: picked.song,
    seed,
    p1PickId: settings.p1SongId,
    p2PickId,
    isReplay: false,
    animate: true,
  });
}

async function startSoloPractice(animate = true): Promise<void> {
  const song = getSongById(settings.p1SongId);
  const seed = (Date.now() ^ Math.floor(Math.random() * 1_000_000)) >>> 0;
  activeMatchBannerMode = null;
  activeMatchBanner = '';

  await launchEngineWithConfig({
    mode: 'solo',
    playbackRate: settings.practiceRate,
    song,
    seed,
    p1PickId: song.id,
    p2PickId: song.id,
    isReplay: false,
    animate,
  });
}

async function restartActiveRun(animate = false): Promise<void> {
  if (!activeSong) return;
  if (activeMatchMode === 'solo') {
    await launchEngineWithConfig({
      mode: 'solo',
      playbackRate: activePlaybackRate,
      song: activeSong,
      seed: hashSeed(Date.now(), activeSong.id),
      p1PickId: activeSong.id,
      p2PickId: activeSong.id,
      isReplay: false,
      animate,
    });
    return;
  }

  activeMatchBannerMode = { type: 'locked', songId: activeSong.id };
  activeMatchBanner = computeMatchBannerText();
  await launchEngineWithConfig({
    mode: 'battle',
    playbackRate: 1.0,
    song: activeSong,
    seed: hashSeed(Date.now(), activeSong.id),
    p1PickId: settings.p1SongId,
    p2PickId: activeSong.id,
    isReplay: false,
    animate,
  });
}

async function startReplayMatch(replay: ReplayData): Promise<void> {
  const song = getSongById(replay.songId);
  const mode: MatchMode = replay.mode ?? 'battle';
  const rate = mode === 'solo' ? clampPlaybackRate(replay.playbackRate ?? 1.0) : 1.0;
  activeMatchBannerMode = mode === 'solo' ? null : { type: 'replay' };
  activeMatchBanner = computeMatchBannerText();
  await launchEngineWithConfig({
    mode,
    playbackRate: rate,
    song,
    seed: replay.matchSeed,
    p1PickId: replay.p1PickId,
    p2PickId: replay.p2PickId,
    isReplay: true,
    replayData: replay,
    animate: true,
  });
}

async function launchEngineWithConfig(params: {
  mode?: MatchMode;
  playbackRate?: number;
  song: SongDefinition;
  seed: number;
  p1PickId: string;
  p2PickId: string;
  isReplay: boolean;
  replayData?: ReplayData;
  animate?: boolean;
}): Promise<void> {
  stopCurrentMatch();
  previewRequestSeq++;
  songPreview?.stop(false);

  const mode: MatchMode = params.mode ?? 'battle';
  const rate = mode === 'solo' ? clampPlaybackRate(params.playbackRate ?? 1.0) : 1.0;
  activeMatchMode = mode;
  activePlaybackRate = rate;

  const { clock: clk } = ensureAudio();
  activeSong = params.song;

  const decodedBuffer = await resolveSongAudioBuffer(params.song);
  if (!decodedBuffer) {
    setOszStatus(t(settings.locale, 'osz_err_audio_decode'), true);
    showScreen(mode === 'solo' ? 'practice' : 'lobby');
    return;
  }
  activeSongBuffer = decodedBuffer;

  activeBackgroundImage = null;
  if (params.song.backgroundDataUrl) {
    const cachedBg = bgImageCache.get(params.song.backgroundDataUrl);
    if (cachedBg) {
      activeBackgroundImage = cachedBg;
    } else {
      const img = new Image();
      img.src = params.song.backgroundDataUrl;
      bgImageCache.set(params.song.backgroundDataUrl, img);
      activeBackgroundImage = img;
    }
  }

  activeConfig = params.isReplay && params.replayData
    ? cloneBalanceConfig(params.replayData.balanceSnapshot)
    : cloneBalanceConfig({
        scoringMode: settings.scoringMode,
        fireMode: settings.fireMode,
        scrollApproachMs: settings.scrollApproachMs,
      });

  if (mode === 'solo') {
    activeMatchPlayerIndex = 0;
    activeSoloBest = getSoloRecord(params.song.id, rate);
    const soloAutoProfile = !params.isReplay && settings.practiceWatchMode
      ? { ...BOT_PROFILES.ace, name: t(settings.locale, 'label_autoplay_ai'), fireStrategy: 'adaptive' as const }
      : undefined;

    activeEngine = new MatchEngine({
      mode: 'solo',
      playbackRate: rate,
      song: params.song,
      matchSeed: params.seed,
      p1PickId: params.p1PickId,
      p2PickId: params.p2PickId,
      p1: params.isReplay
        ? { label: t(settings.locale, 'hud_solo_replay') }
        : {
            label: settings.practiceWatchMode
              ? t(settings.locale, 'label_autoplay_ai')
              : t(settings.locale, 'label_player1'),
            botProfile: soloAutoProfile,
          },
      p2: { label: '—' },
      config: activeConfig,
      recordReplay: !params.isReplay,
    });
  } else {
    activeSoloBest = null;
    // Route human player cleanly to Left (0 = 1P Blue) or Right (1 = 2P Red)
    activeMatchPlayerIndex = getPlayerIndexForSide(settings.visual.playerSide);
    const oppProfile = {
      ...BOT_PROFILES[settings.botDifficulty],
      fireStrategy: settings.botStrategy,
    };
    const watchProfile = settings.watchMode
      ? { ...BOT_PROFILES.ace, name: t(settings.locale, 'label_autoplay_ai'), fireStrategy: 'adaptive' as const }
      : undefined;

    const humanSetup = {
      label: settings.watchMode
        ? t(settings.locale, 'label_autoplay_ai')
        : t(settings.locale, 'label_player1'),
      botProfile: watchProfile,
    };
    const rivalSetup = {
      label: oppProfile.name,
      botProfile: oppProfile,
    };

    activeEngine = new MatchEngine({
      mode: 'battle',
      playbackRate: 1.0,
      song: params.song,
      matchSeed: params.seed,
      p1PickId: params.p1PickId,
      p2PickId: params.p2PickId,
      p1: params.isReplay
        ? { label: t(settings.locale, 'label_replay_p1') }
        : activeMatchPlayerIndex === 0
        ? humanSetup
        : rivalSetup,
      p2: params.isReplay
        ? { label: t(settings.locale, 'label_replay_p2') }
        : activeMatchPlayerIndex === 1
        ? humanSetup
        : rivalSetup,
      config: activeConfig,
      recordReplay: !params.isReplay,
    });
  }

  replayPlaybackEvents = params.isReplay && params.replayData
    ? params.replayData.events.slice().sort((a, b) => a.timeMs - b.timeMs)
    : null;
  replayCursor = 0;
  lastSeenEffectId = 0;
  playedHitsoundIds.clear();

  if (mode === 'solo') {
    debugPanel?.toggle(false);
  }

  showScreen('match', true, params.animate ?? true, mode === 'solo' ? 'blade' : 'shutter');
  closeModalAnimated(pauseModal, true);
  syncToolbarLabels();

  if (!renderer) {
    const canvas = document.getElementById('battle-canvas') as HTMLCanvasElement;
    renderer = new BattleRenderer(canvas);
    window.addEventListener('resize', () => {
      renderer?.resize();
      renderPausedMatchFrameIfActive();
    });
  }
  renderer.resetEffects();
  renderer.resize();
  renderMatchSnapshot(activeEngine.getSnapshot());

  if (!debugPanel) {
    debugPanel = new DebugPanel(screenEls.match, settings.locale, {
      onInjectBurst: (amt) => {
        if (!activeEngine || activeMatchMode === 'solo') return;
        activeEngine.injectDebugAttack(activeMatchPlayerIndex, amt);
      },
      onToggleWatchMode: () => {
        if (!activeEngine || replayPlaybackEvents || activeMatchMode === 'solo') return;
        const snap = activeEngine.getSnapshot();
        const nextWatch = !snap.players[activeMatchPlayerIndex].isBot;
        settings.watchMode = nextWatch;
        activeEngine.setPlayerBot(
          activeMatchPlayerIndex,
          nextWatch
            ? { ...BOT_PROFILES.ace, name: t(settings.locale, 'label_autoplay_ai'), fireStrategy: 'adaptive' }
            : undefined,
        );
        debugPanel?.syncConfig(
          activeConfig,
          nextWatch,
          settings.hitEffectStyle,
          settings.hitsoundEnabled,
        );
      },
      onChangeFireMode: (nextFireMode) => {
        settings.fireMode = nextFireMode;
        activeConfig.fireMode = nextFireMode;
        if (activeEngine) activeEngine.config.fireMode = nextFireMode;
      },
      onChangeScoringMode: (nextScoringMode) => {
        settings.scoringMode = nextScoringMode;
        activeConfig.scoringMode = nextScoringMode;
        if (activeEngine) activeEngine.config.scoringMode = nextScoringMode;
      },
      onChangeHitFx: (style) => {
        setHitEffectStyle(style);
      },
      onToggleHitsound: () => {
        toggleHitsound();
      },
    });
  }
  debugPanel.syncConfig(
    activeConfig,
    (mode === 'solo' ? settings.practiceWatchMode : settings.watchMode) && !params.isReplay,
    settings.hitEffectStyle,
    settings.hitsoundEnabled,
  );

  inputManager?.setEnabled(!params.isReplay);

  const leadInMs = Math.max(2200, params.song.audioLeadInMs ?? 0);
  await clk.start(activeSongBuffer, leadInMs, rate);
  rafId = requestAnimationFrame(gameLoop);
}

function setHitEffectStyle(style: HitEffectStyle): void {
  settings.hitEffectStyle = style;
  savePrefs(settings);
  const hitFxSel = document.getElementById('opt-hit-fx') as HTMLSelectElement | null;
  if (hitFxSel) hitFxSel.value = style;
  syncToolbarLabels();
  if (debugPanel && activeEngine) {
    debugPanel.syncConfig(
      activeConfig,
      activeEngine.getSnapshot().players[activeMatchPlayerIndex].isBot,
      settings.hitEffectStyle,
      settings.hitsoundEnabled,
    );
  }
  renderPausedMatchFrameIfActive();
}

function syncScrollSummary(): void {
  const ms = Math.round(settings.scrollApproachMs);
  const spd = approachMsToOsuSpeed(ms).toFixed(1);
  const text = t(settings.locale, 'scroll_summary_fmt', { ms, spd });
  for (const id of ['lobby-scroll-summary', 'practice-scroll-summary', 'settings-scroll-summary']) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}

function syncCalibrationSummary(): void {
  const inStr = `${settings.inputOffsetMs >= 0 ? '+' : ''}${settings.inputOffsetMs}`;
  const hsStr = settings.hitsoundEnabled
    ? `${settings.hitsoundOffsetMs}ms`
    : t(settings.locale, 'calib_hitsound_off_badge');
  const text = t(settings.locale, 'calib_summary_fmt', { in: inStr, hs: hsStr });
  for (const id of ['lobby-offset-summary', 'practice-offset-summary', 'settings-offset-summary']) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}

function syncKeybindsSummary(): void {
  const summary = formatAllKeybindsSummary({
    lanes: settings.keybinds,
    fire: settings.fireKey,
  });
  for (const id of ['lobby-keybinds-summary', 'practice-keybinds-summary', 'settings-keybinds-summary', 'title-keybind-hint']) {
    const el = document.getElementById(id);
    if (el) el.textContent = summary;
  }
}

function syncVolumeControls(): void {
  const loc = settings.locale;
  const vol = settings.volume;
  const mutedBadge = t(loc, 'vol_muted_badge');
  const fmtCh = (ch: 'master' | 'music' | 'hitsound' | 'combat' | 'metronome') =>
    vol.muted[ch] ? mutedBadge : `${vol[ch]}%`;

  const masterRange = document.getElementById('opt-master-volume') as HTMLInputElement | null;
  if (masterRange) {
    masterRange.value = String(vol.master);
    const valText = vol.muted.master ? `${vol.master}% (${mutedBadge})` : `${vol.master}%`;
    syncRangeSliderVisual(masterRange, valText);
  }

  const masterValEl = document.getElementById('val-master-volume');
  if (masterValEl) {
    masterValEl.textContent = fmtCh('master');
    masterValEl.classList.toggle('is-muted-readout', vol.muted.master || vol.master === 0);
  }

  const masterMuteBtn = document.getElementById('btn-settings-master-mute') as HTMLButtonElement | null;
  if (masterMuteBtn) {
    masterMuteBtn.classList.toggle('is-muted', vol.muted.master || vol.master === 0);
    masterMuteBtn.setAttribute('aria-pressed', String(vol.muted.master));
    const label = t(loc, 'vol_btn_mute_aria', { channel: t(loc, 'vol_ch_master') });
    masterMuteBtn.setAttribute('aria-label', label);
    masterMuteBtn.title = label;
  }

  const settingsSummary = document.getElementById('settings-volume-summary');
  if (settingsSummary) {
    settingsSummary.textContent = t(loc, 'vol_summary_parts', {
      music: fmtCh('music'),
      hit: fmtCh('hitsound'),
      sfx: fmtCh('combat'),
      metro: fmtCh('metronome'),
    });
  }

  const lobbySummaryText = t(loc, 'vol_summary_lobby', {
    master: fmtCh('master'),
    music: fmtCh('music'),
  });
  for (const id of ['lobby-volume-summary', 'practice-volume-summary']) {
    const el = document.getElementById(id);
    if (el) el.textContent = lobbySummaryText;
  }
}

function applyVolumeSettings(next: VolumeSettings, options?: { immediate?: boolean }): void {
  settings.volume = next;
  settings.hitsoundEnabled = !next.muted.hitsound;
  mixerBus?.applySettings(settings.volume, Boolean(options?.immediate));
  savePrefs(settings);

  const hitsoundChk = document.getElementById('opt-hitsound') as HTMLInputElement | null;
  if (hitsoundChk) hitsoundChk.checked = settings.hitsoundEnabled;

  syncVolumeControls();
  syncToolbarLabels();
  syncCalibrationSummary();
  calibrationModal?.syncUI();
  volumeModal?.syncUI();

  if (debugPanel && activeEngine) {
    debugPanel.syncConfig(
      activeConfig,
      activeEngine.getSnapshot().players[activeMatchPlayerIndex].isBot,
      settings.hitEffectStyle,
      settings.hitsoundEnabled,
    );
  }
}

function toggleHitsound(forced?: boolean): void {
  const nextEnabled = forced ?? !settings.hitsoundEnabled;
  applyVolumeSettings(toggleChannelMute(settings.volume, 'hitsound', !nextEnabled));
}

function renderMatchSnapshot(snapshot: MatchSnapshot): void {
  if (!renderer) return;
  const isAuto = activeMatchMode === 'solo' ? settings.practiceWatchMode : settings.watchMode;
  renderer.render(snapshot, {
    scrollApproachMs: settings.scrollApproachMs,
    upscroll: settings.upscroll,
    showHitErrorMs: true,
    matchBanner: activeMatchBanner,
    locale: settings.locale,
    hitEffectStyle: settings.hitEffectStyle,
    backgroundImage: activeBackgroundImage,
    visualTuning: settings.visual,
    interactiveYou: !isAuto && !replayPlaybackEvents,
    keyLabels: getLaneKeyLabels(settings.keybinds),
    fireKeyLabel: formatKeyCodeLabel(settings.fireKey),
    soloBestRecord: activeSoloBest,
    quickRestartKeyLabel: '~',
    isReplay: Boolean(replayPlaybackEvents),
  });
}

function renderPausedMatchFrameIfActive(): void {
  if (!activeEngine || !renderer || !clock?.isPaused()) return;
  renderMatchSnapshot(activeEngine.getSnapshot());
}

function gameLoop(): void {
  if (!activeEngine || !clock || !renderer) return;

  if (!clock.isPaused()) {
    const songTimeMs = clock.getSongTimeMs();

    if (replayPlaybackEvents) {
      while (replayCursor < replayPlaybackEvents.length && replayPlaybackEvents[replayCursor].timeMs <= songTimeMs) {
        const ev = replayPlaybackEvents[replayCursor++];
        if (ev.type === 'lane_down' && ev.lane !== undefined) {
          activeEngine.handleInputDown(ev.playerIndex, ev.lane, ev.timeMs);
        } else if (ev.type === 'lane_up' && ev.lane !== undefined) {
          activeEngine.handleInputUp(ev.playerIndex, ev.lane, ev.timeMs);
        } else if (ev.type === 'fire') {
          activeEngine.triggerFire(ev.playerIndex, ev.timeMs);
        }
      }
    }

    activeEngine.step(songTimeMs);
    const snapshot = activeEngine.getSnapshot();
    const yIdx = activeMatchPlayerIndex;

    if (settings.hitsoundEnabled && synth) {
      for (const popup of snapshot.players[yIdx].recentPopups) {
        if (!playedHitsoundIds.has(popup.id)) {
          playedHitsoundIds.add(popup.id);
          synth.playHitSound(popup, 0.62, settings.hitsoundOffsetMs);
        }
      }
      if (playedHitsoundIds.size > 128) {
        const oldest = playedHitsoundIds.values().next().value;
        if (oldest !== undefined) playedHitsoundIds.delete(oldest);
      }
    }

    if (synth) {
      const combatAudible = isPartAudible(settings.volume, 'combat');
      for (const ef of snapshot.effects) {
        if (ef.id > lastSeenEffectId) {
          lastSeenEffectId = ef.id;
          if (!combatAudible) continue;
          if (ef.type === 'attack_sent') {
            synth.playAttackImpactSequence(ef.tier ?? 'skirmish', ef.playerIndex, true);
          } else if (ef.type === 'attack_canceled') {
            synth.playPannedSfx('cancel', ef.playerIndex === yIdx ? 0.54 : 0.36, 40, 0, 'combat');
          } else if (ef.type === 'junk_spawned') {
            const pan = ef.playerIndex === 0 ? -0.22 : 0.22;
            synth.playPannedSfx('junk_lock', ef.playerIndex === yIdx ? 0.48 : 0.28, 0, pan, 'combat');
          }
        }
      }
    }

    renderMatchSnapshot(snapshot);
    debugPanel?.update(snapshot, activeConfig);

    if (snapshot.finished && snapshot.result) {
      if (!replayPlaybackEvents) {
        lastReplay = activeEngine.exportReplay();
      }
      showResults(snapshot.result);
      return;
    }
  }

  rafId = requestAnimationFrame(gameLoop);
}

function stopCurrentMatch(): void {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  clock?.stop();
  inputManager?.setEnabled(false);
}

function togglePause(): void {
  if (!clock || !activeSongBuffer || !activeEngine || activeEngine.isFinished()) return;
  if (clock.isPaused()) {
    clock.resume(activeSongBuffer);
    closeModalAnimated(pauseModal);
    inputManager?.setEnabled(!replayPlaybackEvents);
  } else {
    clock.pause();
    pauseModal.classList.remove('hidden');
    animateModalOpenAfterLayout(pauseModal);
    inputManager?.setEnabled(false);
  }
}

function renderResultsBody(result: MatchResult): void {
  const banner = document.getElementById('res-winner-banner') as HTMLElement;
  const sub = document.getElementById('res-winner-sub') as HTMLElement;
  const gridEl = document.getElementById('res-grid') as HTMLElement;
  const rematchBtn = document.getElementById('btn-rematch') as HTMLButtonElement | null;
  const backBtn = document.getElementById('btn-back-lobby') as HTMLButtonElement | null;
  const loc = settings.locale;

  if (lastMatchMode === 'solo') {
    const s = result.scores[0];
    const tStats = result.telemetry.players[0];
    const song = activeSong ?? getSongById(result.telemetry.songId);
    const rate = result.telemetry.playbackRate ?? activePlaybackRate;
    const grade = computeSoloGrade(s);
    const lamp = computeSoloClearLamp(s);
    const gradeCol = getSoloGradeColor(grade);
    const effBpm = Math.round(song.bpm * rate * 10) / 10;
    const diffText = t(loc, `diff_${song.difficulty}` as const);
    const isReplayRun = Boolean(replayPlaybackEvents);
    const isAutoRun = !isReplayRun && settings.practiceWatchMode;

    banner.textContent = isReplayRun
      ? t(loc, 'res_solo_replay')
      : isAutoRun
      ? t(loc, 'res_solo_autoplay')
      : t(loc, 'res_solo_complete');
    banner.className = `res-banner ${isAutoRun || isReplayRun ? 'draw' : 'win'}`;

    const newBestHtml = lastSoloOutcome?.isNewBest
      ? `<span class="solo-new-best-pill">${t(loc, 'res_solo_new_best')}</span>`
      : '';
    const lampHtml = `<span class="solo-lamp-pill lamp-${lamp}">${t(loc, `res_lamp_${lamp}` as const)}</span>`;
    sub.innerHTML = `
      <div>${t(loc, 'res_solo_sub', {
        song: song.title,
        stars: song.starRating.toFixed(2),
        diff: diffText,
        od: (song.overallDifficulty ?? 8).toFixed(1),
        rate: rate.toFixed(2),
        bpm: effBpm,
      })}</div>
      <div class="solo-res-hero-badges">${newBestHtml}${lampHtml}</div>
    `;

    let pbNote = t(loc, 'res_solo_not_saved');
    if (!isAutoRun && !isReplayRun && lastSoloOutcome) {
      if (lastSoloOutcome.previousBest) {
        const delta = s.chartScore - lastSoloOutcome.previousBest.accuracy;
        const deltaStr = `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}%`;
        pbNote = t(loc, 'res_solo_pb_delta', {
          delta: deltaStr,
          pb: lastSoloOutcome.previousBest.accuracy.toFixed(2),
        });
      } else {
        pbNote = t(loc, 'res_solo_first_pb');
      }
    }

    const pureCount = s.originalPurePerfect;
    const perfCount = Math.max(0, s.originalPerfect - s.originalPurePerfect);
    const totalJudged = Math.max(1, s.originalJudged);
    const judgeRows: Array<{ label: string; count: number; color: string }> = [
      { label: 'PURE PERFECT', count: pureCount, color: '#38bdf8' },
      { label: 'PERFECT', count: perfCount, color: '#fbbf24' },
      { label: 'GREAT', count: s.originalGreat, color: '#4ade80' },
      { label: 'GOOD', count: s.originalGood, color: '#60a5fa' },
      { label: 'BAD', count: s.originalMeh, color: '#c084fc' },
      { label: 'MISS', count: s.originalMiss, color: '#ff3355' },
    ];
    const judgeBarsHtml = judgeRows.map((row) => {
      const pct = Math.min(100, (row.count / totalJudged) * 100);
      return `
        <div class="solo-judge-row">
          <div class="solo-judge-row-head">
            <span style="color:${row.color}">${row.label}</span>
            <span>${row.count}</span>
          </div>
          <div class="solo-judge-track">
            <div class="solo-judge-fill" style="width:${pct.toFixed(1)}%;background:${row.color}"></div>
          </div>
        </div>
      `;
    }).join('');

    const hitErrors = result.hitErrors?.[0] ?? [];
    const timing = activeConfig.timing;

    gridEl.innerHTML = `
      <div class="f1-panel f1-reticle f1-blue res-card">
        <div class="res-card-head">
          <div>
            <div class="mono-tag text-blue">${t(loc, 'hud_solo_badge')} · ${rate.toFixed(2)}×</div>
            <h3>${t(loc, 'res_solo_perf_title')}</h3>
          </div>
        </div>
        <div class="solo-res-top-row">
          <div class="solo-grade-emblem" style="color:${gradeCol}">${grade}</div>
          <div class="solo-res-acc-col">
            <div class="res-big-score text-blue">${s.chartScore.toFixed(2)}%</div>
            <div class="solo-res-pb-note">${pbNote}</div>
          </div>
        </div>
        <div class="solo-judge-bars">${judgeBarsHtml}</div>
        <div class="res-rows">
          <div><span>${t(loc, 'res_row_ex')}</span><strong>${s.exPrecision.toFixed(1)}%</strong></div>
          <div><span>${t(loc, 'hud_solo_combo')}</span><strong>${tStats.maxChartCombo}</strong></div>
          <div><span>${t(loc, 'res_row_mean_err')}</span><strong>${s.meanAbsErrorMs.toFixed(1)} ms</strong></div>
        </div>
      </div>
      <div class="f1-panel f1-reticle f1-volt res-card">
        <div class="res-card-head">
          <div>
            <div class="mono-tag volt-text">TELEMETRY // OD ${(song.overallDifficulty ?? 8).toFixed(1)}</div>
            <h3>${t(loc, 'res_solo_hist_title')}</h3>
          </div>
        </div>
        <figure class="solo-hist-figure">
          <canvas id="solo-error-histogram" class="solo-hist-canvas" aria-label="${t(loc, 'res_solo_hist_title')}"></canvas>
          <figcaption id="solo-hist-caption" class="solo-hist-caption"></figcaption>
        </figure>
        <div id="solo-hist-stats" class="solo-hist-stats"></div>
        <div id="solo-offset-suggest-slot"></div>
      </div>
    `;

    const histCanvas = document.getElementById('solo-error-histogram') as HTMLCanvasElement | null;
    if (histCanvas) {
      const hist = drawHitErrorHistogram(histCanvas, hitErrors, timing, {
        early: t(loc, 'res_hist_early'),
        late: t(loc, 'res_hist_late'),
        noData: t(loc, 'res_hist_no_data'),
        meanPrefix: t(loc, 'res_hist_mean_prefix'),
      });
      const meanSignedStr = `${hist.meanMs >= 0 ? '+' : ''}${hist.meanMs.toFixed(1)} ms`;
      const capEl = document.getElementById('solo-hist-caption');
      if (capEl) {
        capEl.textContent = hist.sampleCount === 0
          ? t(loc, 'res_hist_no_data')
          : t(loc, 'res_hist_caption', {
              mean: meanSignedStr,
              ur: hist.unstableRate.toFixed(1),
              early: hist.earlyPct.toFixed(0),
              late: hist.latePct.toFixed(0),
              n: hist.sampleCount,
            });
      }
      const statsEl = document.getElementById('solo-hist-stats');
      if (statsEl) {
        statsEl.innerHTML = `
          <div class="solo-hist-stat"><span>${t(loc, 'res_hist_stat_mean')}</span><strong>${hist.sampleCount === 0 ? '--' : meanSignedStr}</strong></div>
          <div class="solo-hist-stat"><span>${t(loc, 'res_hist_stat_ur')}</span><strong>${hist.sampleCount === 0 ? '--' : hist.unstableRate.toFixed(1)}</strong></div>
          <div class="solo-hist-stat"><span>${t(loc, 'res_hist_stat_split')}</span><strong>${hist.earlyPct.toFixed(0)}% / ${hist.latePct.toFixed(0)}%</strong></div>
        `;
      }
      const suggestSlot = document.getElementById('solo-offset-suggest-slot');
      if (suggestSlot) {
        const curOff = settings.inputOffsetMs;
        const fmtOff = (v: number) => `${v >= 0 ? '+' : ''}${v}ms`;
        if (hist.suggestedOffsetDeltaMs !== null) {
          const nextOff = Math.max(-300, Math.min(300, curOff + hist.suggestedOffsetDeltaMs));
          suggestSlot.innerHTML = `
            <div class="solo-offset-suggest">
              <button type="button" id="btn-apply-suggested-offset" class="primary-btn">${t(loc, 'res_hist_suggest_btn', { cur: fmtOff(curOff), next: fmtOff(nextOff) })}</button>
              <button type="button" id="btn-solo-open-calib" class="ghost-btn">${t(loc, 'res_hist_open_calib')}</button>
              <span id="solo-offset-status" class="solo-offset-status" role="status" aria-live="polite"></span>
            </div>
          `;
          const applyBtn = document.getElementById('btn-apply-suggested-offset') as HTMLButtonElement | null;
          const statusEl = document.getElementById('solo-offset-status');
          applyBtn?.addEventListener('click', () => {
            settings.inputOffsetMs = nextOff;
            if (clock) clock.userOffsetMs = nextOff;
            savePrefs(settings);
            syncCalibrationSummary();
            calibrationModal?.syncUI();
            if (applyBtn) applyBtn.disabled = true;
            if (statusEl) {
              statusEl.textContent = t(loc, 'res_hist_suggest_applied', { next: fmtOff(nextOff) });
            }
          });
          document.getElementById('btn-solo-open-calib')?.addEventListener('click', () => {
            calibrationModal?.open();
          });
        } else {
          suggestSlot.innerHTML = `
            <button type="button" id="btn-solo-open-calib" class="ghost-btn">${t(loc, 'res_hist_open_calib')}</button>
          `;
          document.getElementById('btn-solo-open-calib')?.addEventListener('click', () => {
            calibrationModal?.open();
          });
        }
      }
    }

    if (rematchBtn) rematchBtn.textContent = t(loc, 'btn_retry_practice');
    if (backBtn) backBtn.textContent = t(loc, 'btn_back_practice');
    return;
  }

  if (rematchBtn) rematchBtn.textContent = t(loc, 'btn_rematch');
  if (backBtn) backBtn.textContent = t(loc, 'btn_back_lobby');

  const yIdx = activeMatchPlayerIndex;

  if (result.winner === yIdx) {
    banner.textContent = t(loc, 'res_victory');
    banner.className = 'res-banner win';
  } else if (result.winner === (1 - yIdx)) {
    banner.textContent = t(loc, 'res_defeat');
    banner.className = 'res-banner lose';
  } else {
    banner.textContent = t(loc, 'res_draw');
    banner.className = 'res-banner draw';
  }

  const reasonText = t(loc, `res_reason_${result.winReason}` as const);
  sub.textContent = t(loc, 'res_sub_meta', {
    song: activeSong?.title ?? '',
    reason: reasonText,
    viol: result.telemetry.auditViolations,
  });

  const renderCol = (idx: 0 | 1) => {
    const s = result.scores[idx];
    const tStats = result.telemetry.players[idx];
    const isYou = idx === yIdx;
    const isBlue = idx === 0;
    const factionLabel = isBlue ? t(loc, 'res_blue_1p') : t(loc, 'res_red_2p');
    const title = isYou
      ? (settings.watchMode ? t(loc, 'res_p1_auto') : t(loc, 'res_p1_you'))
      : t(loc, 'res_opponent', { name: BOT_PROFILES[settings.botDifficulty].name });
    const junkCleared = s.junkPerfect + s.junkGreat;
    const junkClearPct = s.junkReceived === 0 ? '100.0%' : `${((junkCleared / s.junkReceived) * 100).toFixed(1)}%`;

    return `
      <div class="f1-panel f1-reticle ${isBlue ? 'f1-blue' : 'f1-red'} res-card">
        <div class="res-card-head">
          <div>
            <div class="mono-tag ${isBlue ? 'text-blue' : 'text-red'}">${factionLabel}</div>
            <h3>${title}</h3>
          </div>
          ${isYou ? `<span class="brand-tag">${t(loc, 'hud_you')}</span>` : ''}
        </div>
        <div class="res-big-score ${isBlue ? 'text-blue' : 'text-red'}">${s.matchScore.toFixed(2)}%</div>
        <div class="res-rows">
          <div><span>${t(loc, 'res_row_orig_score')}</span><strong>${s.chartScore.toFixed(2)}%</strong></div>
          <div><span>${t(loc, 'res_row_ex')}</span><strong>${s.exPrecision.toFixed(1)}%</strong></div>
          <div><span>${t(loc, 'res_row_leak')}</span><strong class="${s.junkLeakagePct > 0 ? 'bad' : 'good'}">-${s.junkLeakagePct.toFixed(2)}%</strong></div>
          <div><span>${t(loc, 'res_row_orig_counts')}</span><strong>${s.originalPurePerfect} / ${s.originalPerfect - s.originalPurePerfect} / ${s.originalGreat} / ${s.originalGood} / ${s.originalMeh} / ${s.originalMiss}</strong></div>
          <div><span>${t(loc, 'res_row_junk_handled')}</span><strong>${junkCleared} / ${s.junkReceived} (${junkClearPct})</strong></div>
          <div><span>${t(loc, 'res_row_junk_miss')}</span><strong class="${s.junkMiss > 0 ? 'bad' : ''}">${s.junkMiss}</strong></div>
          <div><span>${t(loc, 'res_row_combo_streak')}</span><strong>${tStats.maxChartCombo} / ${tStats.maxCombatStreak}⚡</strong></div>
          <div><span>${t(loc, 'res_row_ap_stats')}</span><strong>${tStats.totalAPGenerated} / ${tStats.totalAPSent} / ${tStats.totalAPCanceled}</strong></div>
          <div><span>${t(loc, 'res_row_peak_nps')}</span><strong>${tStats.peakLocalMergedNPS} NPS</strong></div>
          <div><span>${t(loc, 'res_row_mean_err')}</span><strong>${s.meanAbsErrorMs.toFixed(1)} ms</strong></div>
        </div>
      </div>
    `;
  };

  gridEl.innerHTML = renderCol(0) + renderCol(1);
}

function showResults(result: MatchResult): void {
  stopCurrentMatch();
  lastMatchResult = result;
  lastMatchMode = activeMatchMode;
  if (lastMatchMode === 'solo') {
    const songId = activeSong?.id ?? result.telemetry.songId;
    lastSoloOutcome = recordSoloRun({
      songId,
      rate: result.telemetry.playbackRate ?? activePlaybackRate,
      score: result.scores[0],
      maxCombo: result.telemetry.players[0].maxChartCombo,
      isAutoPlay: settings.practiceWatchMode,
      isReplay: Boolean(replayPlaybackEvents),
    });
    renderSongCards();
  } else {
    lastSoloOutcome = null;
  }

  showScreen('results');
  renderResultsBody(result);

  const replayBtn = document.getElementById('btn-watch-replay') as HTMLButtonElement;
  replayBtn.disabled = lastReplay === null;
}

function init(): void {
  const calibEl = document.getElementById('calibration-modal') as HTMLElement;
  calibrationModal = new CalibrationModal(calibEl, {
    getAudio: () => ensureAudio(),
    getState: () => ({
      locale: settings.locale,
      inputOffsetMs: settings.inputOffsetMs,
      hitsoundOffsetMs: settings.hitsoundOffsetMs,
      hitsoundEnabled: settings.hitsoundEnabled,
      scrollApproachMs: settings.scrollApproachMs,
      upscroll: settings.upscroll,
      noteSkin: settings.visual.noteSkin,
      playerSide: settings.visual.playerSide,
      keybinds: settings.keybinds,
      fireKey: settings.fireKey,
    }),
    onChangeInputOffset: (nextMs) => {
      settings.inputOffsetMs = nextMs;
      if (clock) clock.userOffsetMs = nextMs;
      savePrefs(settings);
      syncCalibrationSummary();
    },
    onChangeHitsoundOffset: (nextMs) => {
      settings.hitsoundOffsetMs = nextMs;
      savePrefs(settings);
      syncCalibrationSummary();
    },
    onToggleHitsound: (enabled) => {
      toggleHitsound(enabled);
    },
  });

  const scrollEl = document.getElementById('scroll-modal') as HTMLElement;
  scrollModal = new ScrollSpeedModal(scrollEl, {
    getAudio: () => ensureAudio(),
    getState: () => ({
      locale: settings.locale,
      scrollApproachMs: settings.scrollApproachMs,
      upscroll: settings.upscroll,
      hitsoundEnabled: settings.hitsoundEnabled,
      hitsoundOffsetMs: settings.hitsoundOffsetMs,
      noteSkin: settings.visual.noteSkin,
      playerSide: settings.visual.playerSide,
      keybinds: settings.keybinds,
    }),
    onChangeScrollApproachMs: (nextMs) => {
      settings.scrollApproachMs = nextMs;
      activeConfig.scrollApproachMs = nextMs;
      if (activeEngine) activeEngine.config.scrollApproachMs = nextMs;
      savePrefs(settings);
      syncScrollSummary();
      renderPausedMatchFrameIfActive();
    },
    onToggleUpscroll: (upscroll) => {
      settings.upscroll = upscroll;
      const upscrollChk = document.getElementById('opt-upscroll') as HTMLInputElement | null;
      if (upscrollChk) upscrollChk.checked = upscroll;
      savePrefs(settings);
      renderPausedMatchFrameIfActive();
    },
  });

  const keybindsEl = document.getElementById('keybinds-modal') as HTMLDialogElement;
  keybindsModal = new KeybindsModal(keybindsEl, {
    getState: () => ({
      locale: settings.locale,
      keybinds: {
        lanes: settings.keybinds,
        fire: settings.fireKey,
      },
      playerSide: settings.visual.playerSide,
    }),
    onChangeKeybinds: (nextConfig) => {
      settings.keybinds = nextConfig.lanes;
      settings.fireKey = nextConfig.fire;
      inputManager?.setKeybinds(nextConfig);
      savePrefs(settings);
      syncKeybindsSummary();
      scrollModal?.syncUI();
      calibrationModal?.syncUI();
      renderPausedMatchFrameIfActive();
    },
  });

  const volumeEl = document.getElementById('volume-modal') as HTMLDialogElement;
  volumeModal = new VolumeModal(volumeEl, {
    getAudio: () => ensureAudio(),
    getState: () => ({
      locale: settings.locale,
      volume: settings.volume,
    }),
    onChangeVolume: (nextVol) => {
      applyVolumeSettings(nextVol);
    },
  });

  bindTreeAndControls();
  setLocale(settings.locale);

  inputManager = new InputManager({
    onLaneDown: (lane: Lane, ts: number) => {
      const isAuto = activeMatchMode === 'solo' ? settings.practiceWatchMode : settings.watchMode;
      if (!activeEngine || !clock || clock.isPaused() || isAuto) return;
      const popup = activeEngine.handleInputDown(activeMatchPlayerIndex, lane, clock.eventToSongTimeMs(ts));
      if (popup && settings.hitsoundEnabled && synth) {
        playedHitsoundIds.add(popup.id);
        synth.playHitSound(popup, 0.65, settings.hitsoundOffsetMs);
      }
    },
    onLaneUp: (lane: Lane, ts: number) => {
      const isAuto = activeMatchMode === 'solo' ? settings.practiceWatchMode : settings.watchMode;
      if (!activeEngine || !clock || clock.isPaused() || isAuto) return;
      activeEngine.handleInputUp(activeMatchPlayerIndex, lane, clock.eventToSongTimeMs(ts));
    },
    onFire: (ts: number) => {
      if (activeMatchMode === 'solo') return;
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      activeEngine.triggerFire(activeMatchPlayerIndex, clock.eventToSongTimeMs(ts));
    },
    onTogglePause: () => togglePause(),
    onToggleDebug: () => {
      if (settings.devMode && activeMatchMode === 'battle') debugPanel?.toggle();
    },
    onQuickRestart: () => {
      if (activeMatchMode === 'solo' && activeEngine && !replayPlaybackEvents && !clock?.isPaused()) {
        restartActiveRun(false);
      }
    },
  }, { lanes: settings.keybinds, fire: settings.fireKey });
  inputManager.attach();

  // Match toolbar buttons
  document.getElementById('btn-pause')?.addEventListener('click', () => togglePause());
  document.getElementById('btn-quick-restart')?.addEventListener('click', () => {
    if (activeMatchMode === 'solo' && !replayPlaybackEvents) {
      restartActiveRun(false);
    }
  });
  document.getElementById('btn-debug')?.addEventListener('click', () => {
    if (settings.devMode && activeMatchMode === 'battle') debugPanel?.toggle();
  });
  document.getElementById('btn-hitsound')?.addEventListener('click', () => toggleHitsound());
  document.getElementById('btn-hitfx')?.addEventListener('click', () => {
    setHitEffectStyle(settings.hitEffectStyle === 'enhanced' ? 'classic' : 'enhanced');
  });
  document.getElementById('btn-mute')?.addEventListener('click', () => {
    applyVolumeSettings(toggleChannelMute(settings.volume, 'music'));
  });
  document.getElementById('btn-quit-match')?.addEventListener('click', () => {
    stopCurrentMatch();
    showScreen(activeMatchMode === 'solo' ? 'practice' : 'lobby');
  });

  // Pause modal buttons
  document.getElementById('btn-resume')?.addEventListener('click', () => togglePause());
  document.getElementById('btn-pause-scroll')?.addEventListener('click', () => scrollModal?.open());
  document.getElementById('btn-pause-calibration')?.addEventListener('click', () => calibrationModal?.open());
  document.getElementById('btn-pause-keybinds')?.addEventListener('click', () => keybindsModal?.open());
  document.getElementById('btn-pause-volume')?.addEventListener('click', () => volumeModal?.open());
  document.getElementById('btn-restart')?.addEventListener('click', () => {
    restartActiveRun(false);
  });
  document.getElementById('btn-abort')?.addEventListener('click', () => {
    stopCurrentMatch();
    showScreen(activeMatchMode === 'solo' ? 'practice' : 'lobby');
  });

  // Results buttons
  document.getElementById('btn-watch-replay')?.addEventListener('click', () => {
    if (lastReplay) startReplayMatch(lastReplay);
  });
  document.getElementById('btn-rematch')?.addEventListener('click', () => {
    if (lastMatchMode === 'solo') startSoloPractice(true);
    else startNewMatch();
  });
  document.getElementById('btn-back-lobby')?.addEventListener('click', () => {
    showScreen(lastMatchMode === 'solo' ? 'practice' : 'lobby');
  });

  // Resolve initial route (default Title Screen per UI_ARCHITECTURE.md)
  const initialHashScreen = screenFromHash(window.location.hash);
  const safeInitial: ScreenId =
    initialHashScreen && initialHashScreen !== 'match' && initialHashScreen !== 'results'
      ? initialHashScreen
      : 'title';
  showScreen(safeInitial, true, false);
  restorePersistedOszPacks();
}

init();
