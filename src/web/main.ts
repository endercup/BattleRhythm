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
import { ProceduralAudioSynth } from './audio_synth.ts';
import { CalibrationModal } from './calibration_modal.ts';
import { DebugPanel } from './debug_panel.ts';
import { ScrollSpeedModal, approachMsToOsuSpeed } from './scroll_modal.ts';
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
  deleteStoredOszPack,
  listStoredOszPacks,
  saveStoredOszPack,
} from './osz_store.ts';
import { BattleRenderer } from './renderer.ts';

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
  muted: boolean;
}

const PREFS_KEY = 'battlerhythm_prefs_v1';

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
      }),
    );
  } catch {
    // ignore
  }
}

const savedPrefs = loadSavedPrefs();

const settings: AppSettings = {
  locale: detectInitialLocale(),
  p1SongId: 'neon_pulse',
  forceP1Song: false,
  botDifficulty: 'club',
  botStrategy: 'adaptive',
  watchMode: false,
  scoringMode: 'leak_penalty',
  fireMode: 'manual',
  hitEffectStyle: savedPrefs.hitEffectStyle === 'classic' ? 'classic' : 'enhanced',
  hitsoundEnabled: savedPrefs.hitsoundEnabled ?? true,
  scrollApproachMs: savedPrefs.scrollApproachMs ?? 650,
  inputOffsetMs: savedPrefs.inputOffsetMs ?? savedPrefs.audioOffsetMs ?? 0,
  hitsoundOffsetMs: savedPrefs.hitsoundOffsetMs ?? 0,
  upscroll: savedPrefs.upscroll ?? false,
  muted: false,
};

let audioCtx: AudioContext | null = null;
let synth: ProceduralAudioSynth | null = null;
let clock: AudioClock | null = null;
let renderer: BattleRenderer | null = null;
let debugPanel: DebugPanel | null = null;
let calibrationModal: CalibrationModal | null = null;
let scrollModal: ScrollSpeedModal | null = null;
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
let lastSeenEffectId = 0;
const playedHitsoundIds = new Set<number>();

// Imported .osz audio & background caches
const importedAudioBytes = new Map<string, Uint8Array>();
const decodedAudioCache = new Map<string, AudioBuffer>();
const bgImageCache = new Map<string, HTMLImageElement>();
let activeBackgroundImage: HTMLImageElement | null = null;

// DOM references
const lobbyScreen = document.getElementById('lobby-screen') as HTMLElement;
const matchScreen = document.getElementById('match-screen') as HTMLElement;
const resultsScreen = document.getElementById('results-screen') as HTMLElement;
const pauseModal = document.getElementById('pause-modal') as HTMLElement;
const songListEl = document.getElementById('song-list') as HTMLElement;
const rouletteBanner = document.getElementById('roulette-banner') as HTMLElement;
const oszStatusEl = document.getElementById('osz-status') as HTMLElement;

function ensureAudio(): { ctx: AudioContext; synth: ProceduralAudioSynth; clock: AudioClock } {
  if (!audioCtx) {
    const AudioCtor = window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtor();
    synth = new ProceduralAudioSynth(audioCtx);
    clock = new AudioClock(audioCtx);
  }
  clock!.userOffsetMs = settings.inputOffsetMs;
  clock!.setVolume(0.75, settings.muted);
  return { ctx: audioCtx, synth: synth!, clock: clock! };
}

function showScreen(name: 'lobby' | 'match' | 'results'): void {
  lobbyScreen.classList.toggle('hidden', name !== 'lobby');
  matchScreen.classList.toggle('hidden', name !== 'match');
  resultsScreen.classList.toggle('hidden', name !== 'results');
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
  const hitsoundBtn = document.getElementById('btn-hitsound') as HTMLButtonElement | null;
  const hitFxBtn = document.getElementById('btn-hitfx') as HTMLButtonElement | null;
  const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement | null;

  if (hitsoundBtn) {
    hitsoundBtn.textContent = t(
      settings.locale,
      settings.hitsoundEnabled ? 'btn_hitsound_on' : 'btn_hitsound_off',
    );
    hitsoundBtn.classList.toggle('is-off', !settings.hitsoundEnabled);
  }
  if (hitFxBtn) {
    hitFxBtn.textContent = t(
      settings.locale,
      settings.hitEffectStyle === 'enhanced' ? 'btn_fx_enhanced' : 'btn_fx_classic',
    );
  }
  if (muteBtn) {
    muteBtn.textContent = t(
      settings.locale,
      settings.muted ? 'btn_music_off' : 'btn_music_on',
    );
    muteBtn.classList.toggle('is-off', settings.muted);
  }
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
  syncCalibrationSummary();
  syncScrollSummary();
  calibrationModal?.syncUI();
  scrollModal?.syncUI();
  debugPanel?.setLocale(locale);
  if (debugPanel && activeEngine) {
    const snap = activeEngine.getSnapshot();
    debugPanel.syncConfig(
      activeConfig,
      snap.players[0].isBot,
      settings.hitEffectStyle,
      settings.hitsoundEnabled,
    );
  }
  activeMatchBanner = computeMatchBannerText();
  if (!resultsScreen.classList.contains('hidden') && lastMatchResult) {
    renderResultsBody(lastMatchResult);
  }
}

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
    // Resolve active difficulty within this song card
    let activeChartId = selectedDiffByGroup.get(group.groupId);
    if (!activeChartId || !group.charts.some((c) => c.id === activeChartId)) {
      activeChartId = group.charts[0].id;
      selectedDiffByGroup.set(group.groupId, activeChartId);
    }
    // Keep group's selected diff synced if global p1SongId points to one of its charts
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
    card.className = `song-group-card ${isGroupSelected ? 'selected' : ''}`;
    card.dataset.groupId = group.groupId;
    card.dataset.selectedSongId = activeChart.id;
    card.style.setProperty('--diff-color', borderColor);
    card.setAttribute('role', 'button');
    card.tabIndex = 0;

    card.innerHTML = `
      <div class="song-card-head">
        <div>
          <div class="song-title-row">
            <span class="song-title">${group.title}</span>
            ${isOsu ? `<span class="song-osu-tag">${t(settings.locale, 'osz_badge')}</span>` : ''}
          </div>
          <div class="song-sub">${artistLine}</div>
        </div>
      </div>
      <div class="song-card-bottom">
        <div class="song-diff-info">
          <div class="song-diff-pill-row">
            <span class="song-star-badge" style="background:${activeChart.accentColor};color:${badgeTextColor}">★ ${activeChart.starRating.toFixed(2)} ${diffText}</span>
            <span class="song-diff-ver">${versionDisplay}</span>
          </div>
          <div class="song-meta">
            <span>${activeChart.bpm} BPM</span>
            <span>OD ${(activeChart.overallDifficulty ?? 8).toFixed(1)}</span>
            <span>${activeChart.notes.length} ${notesUnit}</span>
            <span>${activeSec}${secUnit}</span>
          </div>
        </div>
        <div class="song-diff-dots"></div>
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

    const dotsWrap = card.querySelector('.song-diff-dots') as HTMLElement;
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
      card.appendChild(rmBtn);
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

      // Auto-select the first newly imported 4K chart & lock pick for direct play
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

function bindLobbyControls(): void {
  const botDiffSel = document.getElementById('opt-bot-diff') as HTMLSelectElement;
  const botStratSel = document.getElementById('opt-bot-strat') as HTMLSelectElement;
  const scoringSel = document.getElementById('opt-scoring') as HTMLSelectElement;
  const fireSel = document.getElementById('opt-fire') as HTMLSelectElement;
  const hitFxSel = document.getElementById('opt-hit-fx') as HTMLSelectElement;
  const hitsoundChk = document.getElementById('opt-hitsound') as HTMLInputElement;
  const upscrollChk = document.getElementById('opt-upscroll') as HTMLInputElement;
  const watchChk = document.getElementById('opt-watch') as HTMLInputElement;
  const forceSongChk = document.getElementById('opt-force-song') as HTMLInputElement;
  const startBtn = document.getElementById('btn-start-match') as HTMLButtonElement;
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

  // Hydrate persisted controls
  hitFxSel.value = settings.hitEffectStyle;
  hitsoundChk.checked = settings.hitsoundEnabled;
  syncScrollSummary();
  syncCalibrationSummary();
  upscrollChk.checked = settings.upscroll;

  document.querySelectorAll<HTMLButtonElement>('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lang = btn.dataset.lang as Locale | undefined;
      if (lang) setLocale(lang);
    });
  });

  botDiffSel.addEventListener('change', () => {
    settings.botDifficulty = botDiffSel.value as BotDifficultyId;
  });
  botStratSel.addEventListener('change', () => {
    settings.botStrategy = botStratSel.value as BotFireStrategy;
  });
  scoringSel.addEventListener('change', () => {
    settings.scoringMode = scoringSel.value as ScoringMode;
  });
  fireSel.addEventListener('change', () => {
    settings.fireMode = fireSel.value as FireMode;
  });
  hitFxSel.addEventListener('change', () => {
    settings.hitEffectStyle = hitFxSel.value as HitEffectStyle;
    savePrefs(settings);
    syncToolbarLabels();
  });
  hitsoundChk.addEventListener('change', () => {
    settings.hitsoundEnabled = hitsoundChk.checked;
    savePrefs(settings);
    syncToolbarLabels();
    syncCalibrationSummary();
    calibrationModal?.syncUI();
  });
  document.getElementById('btn-open-scroll')?.addEventListener('click', () => {
    scrollModal?.open();
  });
  document.getElementById('btn-open-calibration')?.addEventListener('click', () => {
    calibrationModal?.open();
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

  startBtn.addEventListener('click', () => {
    startNewMatch();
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
        // decodeAudioData detaches the passed ArrayBuffer, so pass a fresh copy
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
    // Extend song duration if audio track is slightly longer than chart tail
    params.song.durationMs = Math.max(params.song.durationMs, Math.ceil(decoded.duration * 1000));
  } else {
    activeSongBuffer = s.synthesizeSong(params.song);
  }

  // Load optional background image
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

  const p2BaseProfile = BOT_PROFILES[settings.botDifficulty];
  const p2Profile = { ...p2BaseProfile, fireStrategy: settings.botStrategy };
  const p1WatchProfile = settings.watchMode
    ? { ...BOT_PROFILES.ace, name: t(settings.locale, 'label_autoplay_ai'), fireStrategy: 'adaptive' as const }
    : undefined;

  activeEngine = new MatchEngine({
    song: params.song,
    matchSeed: params.seed,
    p1PickId: params.p1PickId,
    p2PickId: params.p2PickId,
    p1: params.isReplay
      ? { label: t(settings.locale, 'label_replay_p1') }
      : {
          label: settings.watchMode
            ? t(settings.locale, 'label_autoplay_ai')
            : t(settings.locale, 'label_player1'),
          botProfile: p1WatchProfile,
        },
    p2: params.isReplay
      ? { label: t(settings.locale, 'label_replay_p2') }
      : { label: p2Profile.name, botProfile: p2Profile },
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
  pauseModal.classList.add('hidden');
  syncToolbarLabels();

  if (!renderer) {
    const canvas = document.getElementById('battle-canvas') as HTMLCanvasElement;
    renderer = new BattleRenderer(canvas);
    window.addEventListener('resize', () => renderer?.resize());
  }
  renderer.resetEffects();
  renderer.resize();

  if (!debugPanel) {
    debugPanel = new DebugPanel(matchScreen, settings.locale, {
      onInjectBurst: (amt) => {
        if (!activeEngine) return;
        activeEngine.injectDebugAttack(0, amt);
        if (!settings.muted) {
          synth?.playAttackSent(amt > 10 ? 'overdrive' : amt > 5 ? 'assault' : 'skirmish', 0.4);
        }
      },
      onToggleWatchMode: () => {
        if (!activeEngine || replayPlaybackEvents) return;
        const snap = activeEngine.getSnapshot();
        const nextWatch = !snap.players[0].isBot;
        settings.watchMode = nextWatch;
        activeEngine.setPlayerBot(
          0,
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
      activeEngine.getSnapshot().players[0].isBot,
      settings.hitEffectStyle,
      settings.hitsoundEnabled,
    );
  }
}

function syncScrollSummary(): void {
  const summaryEl = document.getElementById('lobby-scroll-summary');
  if (!summaryEl) return;
  const ms = Math.round(settings.scrollApproachMs);
  const spd = approachMsToOsuSpeed(ms).toFixed(1);
  summaryEl.textContent = t(settings.locale, 'scroll_summary_fmt', { ms, spd });
}

function syncCalibrationSummary(): void {
  const summaryEl = document.getElementById('lobby-offset-summary');
  if (!summaryEl) return;
  const inStr = `${settings.inputOffsetMs >= 0 ? '+' : ''}${settings.inputOffsetMs}`;
  const hsStr = settings.hitsoundEnabled
    ? `${settings.hitsoundOffsetMs}ms`
    : t(settings.locale, 'calib_hitsound_off_badge');
  summaryEl.textContent = t(settings.locale, 'calib_summary_fmt', {
    in: inStr,
    hs: hsStr,
  });
}

function toggleHitsound(forced?: boolean): void {
  settings.hitsoundEnabled = forced ?? !settings.hitsoundEnabled;
  savePrefs(settings);
  const hitsoundChk = document.getElementById('opt-hitsound') as HTMLInputElement | null;
  if (hitsoundChk) hitsoundChk.checked = settings.hitsoundEnabled;
  syncToolbarLabels();
  syncCalibrationSummary();
  calibrationModal?.syncUI();
  if (debugPanel && activeEngine) {
    debugPanel.syncConfig(
      activeConfig,
      activeEngine.getSnapshot().players[0].isBot,
      settings.hitEffectStyle,
      settings.hitsoundEnabled,
    );
  }
}

function gameLoop(): void {
  if (!activeEngine || !clock || !renderer) return;

  if (!clock.isPaused()) {
    const songTimeMs = clock.getSongTimeMs();

    // Feed recorded replay events if in Replay mode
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

    // Trigger hitsounds for Watch AI / Replay / Hold completes / Hold breaks (per-note ID deduplicated)
    if (settings.hitsoundEnabled && synth) {
      for (const popup of snapshot.players[0].recentPopups) {
        if (!playedHitsoundIds.has(popup.id)) {
          playedHitsoundIds.add(popup.id);
          synth.playHitSound(popup, 0.62, settings.hitsoundOffsetMs);
        }
      }
      if (playedHitsoundIds.size > 128) {
        // Keep bounded memory
        const oldest = playedHitsoundIds.values().next().value;
        if (oldest !== undefined) playedHitsoundIds.delete(oldest);
      }
    }

    // Combat SFX (controlled independently by Music/Combat mute)
    if (!settings.muted && synth) {
      for (const ef of snapshot.effects) {
        if (ef.id > lastSeenEffectId) {
          lastSeenEffectId = ef.id;
          if (ef.type === 'attack_sent') {
            synth.playAttackSent(ef.tier ?? 'skirmish', ef.playerIndex === 0 ? 0.45 : 0.3);
          } else if (ef.type === 'attack_canceled' && ef.playerIndex === 0) {
            synth.playSfx('cancel', 0.42);
          } else if (ef.type === 'junk_spawned' && ef.playerIndex === 0) {
            synth.playSfx('junk_lock', 0.38);
          }
        }
      }
    }

    renderer.render(snapshot, {
      scrollApproachMs: settings.scrollApproachMs,
      upscroll: settings.upscroll,
      showHitErrorMs: true,
      matchBanner: activeMatchBanner,
      locale: settings.locale,
      hitEffectStyle: settings.hitEffectStyle,
      backgroundImage: activeBackgroundImage,
    });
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
    pauseModal.classList.add('hidden');
    inputManager?.setEnabled(!replayPlaybackEvents);
  } else {
    clock.pause();
    pauseModal.classList.remove('hidden');
    inputManager?.setEnabled(false);
  }
}

function renderResultsBody(result: MatchResult): void {
  const banner = document.getElementById('res-winner-banner') as HTMLElement;
  const sub = document.getElementById('res-winner-sub') as HTMLElement;
  const gridEl = document.getElementById('res-grid') as HTMLElement;
  const loc = settings.locale;

  if (result.winner === 0) {
    banner.textContent = t(loc, 'res_victory');
    banner.className = 'res-banner win';
  } else if (result.winner === 1) {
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

  const renderCol = (idx: 0 | 1, title: string) => {
    const s = result.scores[idx];
    const tStats = result.telemetry.players[idx];
    const junkCleared = s.junkPerfect + s.junkGreat;
    const junkClearPct = s.junkReceived === 0 ? '100.0%' : `${((junkCleared / s.junkReceived) * 100).toFixed(1)}%`;
    return `
      <div class="res-card ${result.winner === idx ? 'winner-card' : ''}">
        <h3>${title}</h3>
        <div class="res-big-score">${s.matchScore.toFixed(2)}%</div>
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

  gridEl.innerHTML =
    renderCol(0, settings.watchMode ? t(loc, 'res_p1_auto') : t(loc, 'res_p1_you')) +
    renderCol(1, t(loc, 'res_opponent', { name: BOT_PROFILES[settings.botDifficulty].name }));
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
    }),
    onChangeScrollApproachMs: (nextMs) => {
      settings.scrollApproachMs = nextMs;
      activeConfig.scrollApproachMs = nextMs;
      if (activeEngine) activeEngine.config.scrollApproachMs = nextMs;
      savePrefs(settings);
      syncScrollSummary();
    },
    onToggleUpscroll: (upscroll) => {
      settings.upscroll = upscroll;
      const upscrollChk = document.getElementById('opt-upscroll') as HTMLInputElement | null;
      if (upscrollChk) upscrollChk.checked = upscroll;
      savePrefs(settings);
    },
  });

  bindLobbyControls();
  setLocale(settings.locale);

  inputManager = new InputManager({
    onLaneDown: (lane: Lane, ts: number) => {
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      const popup = activeEngine.handleInputDown(0, lane, clock.eventToSongTimeMs(ts));
      // Immediate zero-frame-delay (or calibrated delay) hitsound on physical key press
      if (popup && settings.hitsoundEnabled && synth) {
        playedHitsoundIds.add(popup.id);
        synth.playHitSound(popup, 0.65, settings.hitsoundOffsetMs);
      }
    },
    onLaneUp: (lane: Lane, ts: number) => {
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      activeEngine.handleInputUp(0, lane, clock.eventToSongTimeMs(ts));
    },
    onFire: (ts: number) => {
      if (!activeEngine || !clock || clock.isPaused() || settings.watchMode) return;
      activeEngine.triggerFire(0, clock.eventToSongTimeMs(ts));
    },
    onTogglePause: () => togglePause(),
    onToggleDebug: () => debugPanel?.toggle(),
  });
  inputManager.attach();

  // Match toolbar buttons
  document.getElementById('btn-pause')?.addEventListener('click', () => togglePause());
  document.getElementById('btn-debug')?.addEventListener('click', () => debugPanel?.toggle());
  document.getElementById('btn-hitsound')?.addEventListener('click', () => toggleHitsound());
  document.getElementById('btn-hitfx')?.addEventListener('click', () => {
    setHitEffectStyle(settings.hitEffectStyle === 'enhanced' ? 'classic' : 'enhanced');
  });
  document.getElementById('btn-mute')?.addEventListener('click', () => {
    settings.muted = !settings.muted;
    clock?.setVolume(0.75, settings.muted);
    syncToolbarLabels();
  });
  document.getElementById('btn-quit-match')?.addEventListener('click', () => {
    stopCurrentMatch();
    showScreen('lobby');
  });

  // Pause modal buttons
  document.getElementById('btn-resume')?.addEventListener('click', () => togglePause());
  document.getElementById('btn-pause-scroll')?.addEventListener('click', () => {
    scrollModal?.open();
  });
  document.getElementById('btn-pause-calibration')?.addEventListener('click', () => {
    calibrationModal?.open();
  });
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

  showScreen('lobby');
  restorePersistedOszPacks();
}

init();
