import { BOT_PROFILES, cloneBalanceConfig } from '../config/balance.ts';
import { MatchEngine } from '../core/match_engine.ts';
import {
  getStarRatingBorderColor,
  getStarRatingTextColor,
} from '../core/osu_difficulty.ts';
import { OszImportError, parseOszPackage } from '../core/osz_importer.ts';
import { hashSeed } from '../core/prng.ts';
import type {
  BalanceConfig,
  BotDifficultyId,
  BotFireStrategy,
  FireMode,
  Lane,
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
  lobby: '#/singleplayer/sim',
  settings: '#/settings',
  match: '#/match',
  results: '#/results',
};

const PARENT_SCREEN: Partial<Record<ScreenId, ScreenId>> = {
  menu: 'title',
  multiplayer: 'menu',
  singleplayer: 'menu',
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
  lobby: document.getElementById('lobby-screen') as HTMLElement,
  settings: document.getElementById('settings-screen') as HTMLElement,
  match: document.getElementById('match-screen') as HTMLElement,
  results: document.getElementById('results-screen') as HTMLElement,
};
const pauseModal = document.getElementById('pause-modal') as HTMLElement;
const songListEl = document.getElementById('song-list') as HTMLElement;
const rouletteBanner = document.getElementById('roulette-banner') as HTMLElement;
const oszStatusEl = document.getElementById('osz-status') as HTMLElement;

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

function showScreen(name: ScreenId, updateHash = true, animate = true): void {
  const prev = currentScreen;
  currentScreen = name;

  // Control Left-Blue / Right-Red ambient DOM wash (updated behind the 100%-covered curtain when animated)
  const washMode = name === 'lobby' || name === 'results'
    ? 'faction'
    : name === 'title'
    ? 'subtle'
    : 'none';
  transitionBetweenScreens(prev, name, screenEls, animate, () => {
    appEl.setAttribute('data-wash', washMode);
  });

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
    dbgBtn.classList.toggle('hidden', !settings.devMode);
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

function renderSongCards(): void {
  songListEl.innerHTML = '';
  const groups = getSongGroups();
  const allSongs = getAllSongs();
  if (!allSongs.some((s) => s.id === settings.p1SongId)) {
    settings.p1SongId = allSongs[0].id;
  }

  for (const group of groups) {
    let activeChartId = selectedDiffByGroup.get(group.groupId);
    if (!activeChartId || !group.charts.some((c) => c.id === activeChartId)) {
      activeChartId = group.charts[0].id;
      selectedDiffByGroup.set(group.groupId, activeChartId);
    }
    const directMatch = group.charts.find((c) => c.id === settings.p1SongId);
    if (directMatch) {
      activeChartId = directMatch.id;
      selectedDiffByGroup.set(group.groupId, activeChartId);
    }

    const activeChart = group.charts.find((c) => c.id === activeChartId) ?? group.charts[0];
    const isGroupSelected = group.charts.some((c) => c.id === settings.p1SongId);

    const activeSec = (activeChart.durationMs / 1000).toFixed(0);
    const diffText = t(settings.locale, `diff_${activeChart.difficulty}` as const);
    const notesUnit = t(settings.locale, 'song_notes_unit');
    const secUnit = t(settings.locale, 'song_sec_unit');
    const isOsu = group.sourceType === 'osu';
    const borderColor = getStarRatingBorderColor(activeChart.starRating);
    const badgeTextColor = getStarRatingTextColor(activeChart.starRating);
    const versionDisplay = activeChart.versionName ?? diffText;
    const artistLine = isOsu
      ? `${group.artist}${group.creator ? ` // ${group.creator}` : ''}`
      : group.artist;

    const card = document.createElement('div');
    card.className = `song-card ${isGroupSelected ? 'selected' : ''}`;
    card.dataset.groupId = group.groupId;
    card.dataset.selectedSongId = activeChart.id;
    card.style.setProperty('--diff-border-color', borderColor);
    card.setAttribute('role', 'button');
    card.tabIndex = 0;

    card.innerHTML = `
      <div class="song-card-top">
        <div>
          <div class="song-card-title">
            ${isOsu ? `<span class="osz-tag">${t(settings.locale, 'osz_badge')}</span>` : ''}${group.title}
          </div>
          <div class="song-card-sub">${artistLine}</div>
        </div>
        <span class="badge-chip" style="background:${activeChart.accentColor};color:${badgeTextColor}">★ ${activeChart.starRating.toFixed(2)} ${diffText}</span>
      </div>
      <div class="song-card-bottom">
        <div class="song-card-meta">
          ${versionDisplay} · ${activeChart.bpm} BPM · OD ${(activeChart.overallDifficulty ?? 8).toFixed(1)} · ${activeChart.notes.length} ${notesUnit} · ${activeSec}${secUnit}
        </div>
        <div class="diff-dots-row"></div>
      </div>
    `;

    card.addEventListener('click', () => {
      settings.p1SongId = activeChart.id;
      renderSongCards();
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        settings.p1SongId = activeChart.id;
        renderSongCards();
      }
    });

    const dotsWrap = card.querySelector('.diff-dots-row') as HTMLElement;
    for (const chart of group.charts) {
      const dotTier = t(settings.locale, `diff_${chart.difficulty}` as const);
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = `diff-dot-btn ${chart.id === activeChart.id ? 'active' : ''}`;
      dot.dataset.songId = chart.id;
      dot.style.backgroundColor = chart.accentColor;
      dot.title = `${chart.versionName ?? dotTier} • ★ ${chart.starRating.toFixed(2)} (${dotTier})`;
      dot.setAttribute('aria-label', dot.title);
      dot.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedDiffByGroup.set(group.groupId, chart.id);
        settings.p1SongId = chart.id;
        renderSongCards();
      });
      dotsWrap.appendChild(dot);
    }

    if (isOsu && group.packId) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'song-remove-btn';
      rmBtn.title = t(settings.locale, 'osz_remove_title');
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        removeImportedPack(group.packId!);
      });
      dotsWrap.appendChild(rmBtn);
    }

    songListEl.appendChild(card);
  }
}

function setOszStatus(message: string, isError = false): void {
  if (!message) {
    oszStatusEl.classList.add('hidden');
    return;
  }
  oszStatusEl.textContent = message;
  oszStatusEl.classList.toggle('error', isError);
  oszStatusEl.classList.remove('hidden');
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

  // .osz Dropzone
  const dropzone = document.getElementById('osz-dropzone') as HTMLElement;
  const fileInput = document.getElementById('osz-file-input') as HTMLInputElement;
  const browseBtn = document.getElementById('osz-browse-btn') as HTMLButtonElement;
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

  // Modal Open Triggers (both Simulated Battle Lobby and Settings)
  document.getElementById('btn-open-scroll')?.addEventListener('click', () => scrollModal?.open());
  document.getElementById('btn-settings-scroll')?.addEventListener('click', () => scrollModal?.open());
  document.getElementById('btn-open-calibration')?.addEventListener('click', () => calibrationModal?.open());
  document.getElementById('btn-settings-calib')?.addEventListener('click', () => calibrationModal?.open());
  document.getElementById('btn-open-keybinds')?.addEventListener('click', () => keybindsModal?.open());
  document.getElementById('btn-settings-keybinds')?.addEventListener('click', () => keybindsModal?.open());
  document.getElementById('btn-open-volume')?.addEventListener('click', () => volumeModal?.open());
  document.getElementById('btn-settings-volume')?.addEventListener('click', () => volumeModal?.open());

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
      const parent = PARENT_SCREEN[currentScreen];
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
    song: picked.song,
    seed,
    p1PickId: settings.p1SongId,
    p2PickId,
    isReplay: false,
  });
}

async function startReplayMatch(replay: ReplayData): Promise<void> {
  const song = getSongById(replay.songId);
  activeMatchBannerMode = { type: 'replay' };
  activeMatchBanner = computeMatchBannerText();
  await launchEngineWithConfig({
    song,
    seed: replay.matchSeed,
    p1PickId: replay.p1PickId,
    p2PickId: replay.p2PickId,
    isReplay: true,
    replayData: replay,
  });
}

async function launchEngineWithConfig(params: {
  song: SongDefinition;
  seed: number;
  p1PickId: string;
  p2PickId: string;
  isReplay: boolean;
  replayData?: ReplayData;
}): Promise<void> {
  stopCurrentMatch();

  const { ctx, synth: s, clock: clk } = ensureAudio();
  activeSong = params.song;

  if (params.song.sourceType === 'osu' && params.song.packId && params.song.audioFileName) {
    const audioKey = `${params.song.packId}:${params.song.audioFileName.toLowerCase()}`;
    let decoded = decodedAudioCache.get(audioKey);
    if (!decoded) {
      const rawBytes = importedAudioBytes.get(audioKey);
      if (!rawBytes) {
        setOszStatus(t(settings.locale, 'osz_err_audio_decode'), true);
        showScreen('lobby');
        return;
      }
      try {
        const ab = rawBytes.slice().buffer;
        decoded = await ctx.decodeAudioData(ab);
        decodedAudioCache.set(audioKey, decoded);
      } catch {
        setOszStatus(t(settings.locale, 'osz_err_audio_decode'), true);
        showScreen('lobby');
        return;
      }
    }
    activeSongBuffer = decoded;
    params.song.durationMs = Math.max(params.song.durationMs, Math.ceil(decoded.duration * 1000));
  } else {
    activeSongBuffer = s.synthesizeSong(params.song);
  }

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

  replayPlaybackEvents = params.isReplay && params.replayData
    ? params.replayData.events.slice().sort((a, b) => a.timeMs - b.timeMs)
    : null;
  replayCursor = 0;
  lastSeenEffectId = 0;
  playedHitsoundIds.clear();

  showScreen('match');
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
        if (!activeEngine) return;
        activeEngine.injectDebugAttack(activeMatchPlayerIndex, amt);
      },
      onToggleWatchMode: () => {
        if (!activeEngine || replayPlaybackEvents) return;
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
      onChangeFireMode: (mode) => {
        settings.fireMode = mode;
        activeConfig.fireMode = mode;
        if (activeEngine) activeEngine.config.fireMode = mode;
      },
      onChangeScoringMode: (mode) => {
        settings.scoringMode = mode;
        activeConfig.scoringMode = mode;
        if (activeEngine) activeEngine.config.scoringMode = mode;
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
    settings.watchMode && !params.isReplay,
    settings.hitEffectStyle,
    settings.hitsoundEnabled,
  );

  inputManager?.setEnabled(!params.isReplay);

  const leadInMs = Math.max(2200, params.song.audioLeadInMs ?? 0);
  await clk.start(activeSongBuffer, leadInMs);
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
  for (const id of ['lobby-scroll-summary', 'settings-scroll-summary']) {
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
  for (const id of ['lobby-offset-summary', 'settings-offset-summary']) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }
}

function syncKeybindsSummary(): void {
  const summary = formatAllKeybindsSummary({
    lanes: settings.keybinds,
    fire: settings.fireKey,
  });
  for (const id of ['lobby-keybinds-summary', 'settings-keybinds-summary', 'title-keybind-hint']) {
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

  const lobbySummary = document.getElementById('lobby-volume-summary');
  if (lobbySummary) {
    lobbySummary.textContent = t(loc, 'vol_summary_lobby', {
      master: fmtCh('master'),
      music: fmtCh('music'),
    });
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
  renderer.render(snapshot, {
    scrollApproachMs: settings.scrollApproachMs,
    upscroll: settings.upscroll,
    showHitErrorMs: true,
    matchBanner: activeMatchBanner,
    locale: settings.locale,
    hitEffectStyle: settings.hitEffectStyle,
    backgroundImage: activeBackgroundImage,
    visualTuning: settings.visual,
    interactiveYou: !settings.watchMode && !replayPlaybackEvents,
    keyLabels: getLaneKeyLabels(settings.keybinds),
    fireKeyLabel: formatKeyCodeLabel(settings.fireKey),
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
  const loc = settings.locale;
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
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      const popup = activeEngine.handleInputDown(activeMatchPlayerIndex, lane, clock.eventToSongTimeMs(ts));
      if (popup && settings.hitsoundEnabled && synth) {
        playedHitsoundIds.add(popup.id);
        synth.playHitSound(popup, 0.65, settings.hitsoundOffsetMs);
      }
    },
    onLaneUp: (lane: Lane, ts: number) => {
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      activeEngine.handleInputUp(activeMatchPlayerIndex, lane, clock.eventToSongTimeMs(ts));
    },
    onFire: (ts: number) => {
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      activeEngine.triggerFire(activeMatchPlayerIndex, clock.eventToSongTimeMs(ts));
    },
    onTogglePause: () => togglePause(),
    onToggleDebug: () => {
      if (settings.devMode) debugPanel?.toggle();
    },
  }, { lanes: settings.keybinds, fire: settings.fireKey });
  inputManager.attach();

  // Match toolbar buttons
  document.getElementById('btn-pause')?.addEventListener('click', () => togglePause());
  document.getElementById('btn-debug')?.addEventListener('click', () => {
    if (settings.devMode) debugPanel?.toggle();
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
    showScreen('lobby');
  });

  // Pause modal buttons
  document.getElementById('btn-resume')?.addEventListener('click', () => togglePause());
  document.getElementById('btn-pause-scroll')?.addEventListener('click', () => scrollModal?.open());
  document.getElementById('btn-pause-calibration')?.addEventListener('click', () => calibrationModal?.open());
  document.getElementById('btn-pause-keybinds')?.addEventListener('click', () => keybindsModal?.open());
  document.getElementById('btn-pause-volume')?.addEventListener('click', () => volumeModal?.open());
  document.getElementById('btn-restart')?.addEventListener('click', () => {
    if (activeSong) {
      activeMatchBannerMode = { type: 'locked', songId: activeSong.id };
      activeMatchBanner = computeMatchBannerText();
      launchEngineWithConfig({
        song: activeSong,
        seed: hashSeed(Date.now(), activeSong.id),
        p1PickId: settings.p1SongId,
        p2PickId: activeSong.id,
        isReplay: false,
      });
    }
  });
  document.getElementById('btn-abort')?.addEventListener('click', () => {
    stopCurrentMatch();
    showScreen('lobby');
  });

  // Results buttons
  document.getElementById('btn-watch-replay')?.addEventListener('click', () => {
    if (lastReplay) startReplayMatch(lastReplay);
  });
  document.getElementById('btn-rematch')?.addEventListener('click', () => startNewMatch());
  document.getElementById('btn-back-lobby')?.addEventListener('click', () => showScreen('lobby'));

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
