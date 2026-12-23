import {
  getStarRatingBorderColor,
  getStarRatingTextColor,
} from '../core/osu_difficulty.ts';
import { getSoloGradeColor } from '../core/solo_grade.ts';
import type { SongDefinition, SongGroup } from '../core/types.ts';
import { type Locale, t } from './i18n.ts';
import type { SoloScoreRecord } from './solo_scores.ts';

export interface SongPickerRenderParams {
  container: HTMLElement;
  groups: readonly SongGroup[];
  selectedSongId: string;
  selectedDiffByGroup: Map<string, string>;
  locale: Locale;
  playingPreviewSongId: string | null;
  getPbForChart: (songId: string) => SoloScoreRecord | null;
  onSelectSong: (song: SongDefinition, autoPreview: boolean) => void;
  onTogglePreview: (song: SongDefinition) => void;
  onRemovePack: (packId: string) => void;
}

/**
 * Shared Chrono-Prism grouped 1-card-per-song renderer used by both
 * Practice / Solo ([1.2.1]) and Simulated Battle ([1.2.2]).
 */
export function renderSongPickerList(params: SongPickerRenderParams): void {
  const {
    container,
    groups,
    selectedSongId,
    selectedDiffByGroup,
    locale,
    playingPreviewSongId,
    getPbForChart,
    onSelectSong,
    onTogglePreview,
    onRemovePack,
  } = params;

  container.innerHTML = '';

  for (const group of groups) {
    let activeChartId = selectedDiffByGroup.get(group.groupId);
    if (!activeChartId || !group.charts.some((c) => c.id === activeChartId)) {
      activeChartId = group.charts[0].id;
      selectedDiffByGroup.set(group.groupId, activeChartId);
    }
    const directMatch = group.charts.find((c) => c.id === selectedSongId);
    if (directMatch) {
      activeChartId = directMatch.id;
      selectedDiffByGroup.set(group.groupId, activeChartId);
    }

    const activeChart = group.charts.find((c) => c.id === activeChartId) ?? group.charts[0];
    const isGroupSelected = group.charts.some((c) => c.id === selectedSongId);
    const isPreviewing = playingPreviewSongId !== null &&
      group.charts.some((c) => c.id === playingPreviewSongId);
    const pb = getPbForChart(activeChart.id);

    const activeSec = (activeChart.durationMs / 1000).toFixed(0);
    const diffText = t(locale, `diff_${activeChart.difficulty}` as const);
    const notesUnit = t(locale, 'song_notes_unit');
    const secUnit = t(locale, 'song_sec_unit');
    const isOsu = group.sourceType === 'osu';
    const borderColor = getStarRatingBorderColor(activeChart.starRating);
    const badgeTextColor = getStarRatingTextColor(activeChart.starRating);
    const versionDisplay = activeChart.versionName ?? diffText;
    const artistLine = isOsu
      ? `${group.artist}${group.creator ? ` // ${group.creator}` : ''}`
      : group.artist;

    const pbBadgeHtml = pb
      ? `<span class="song-pb-pill" style="color:${getSoloGradeColor(pb.grade)};border-color:${getSoloGradeColor(pb.grade)}">${pb.grade} ${pb.accuracy.toFixed(1)}%${pb.clearLamp !== 'CLEAR' ? ` · ${pb.clearLamp}` : ''}</span>`
      : '';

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
            ${isOsu ? `<span class="osz-tag">${t(locale, 'osz_badge')}</span>` : ''}${group.title}
          </div>
          <div class="song-card-sub">${artistLine}</div>
        </div>
        <div class="song-card-badges">
          ${pbBadgeHtml}
          <span class="badge-chip" style="background:${activeChart.accentColor};color:${badgeTextColor}">★ ${activeChart.starRating.toFixed(2)} ${diffText}</span>
        </div>
      </div>
      <div class="song-card-bottom">
        <div class="song-card-meta">
          ${versionDisplay} · ${activeChart.bpm} BPM · OD ${(activeChart.overallDifficulty ?? 8).toFixed(1)} · ${activeChart.notes.length} ${notesUnit} · ${activeSec}${secUnit}
        </div>
        <div class="diff-dots-row"></div>
      </div>
    `;

    card.addEventListener('click', () => {
      onSelectSong(activeChart, true);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onSelectSong(activeChart, true);
      } else if (e.key === ' ') {
        e.preventDefault();
      }
    });
    card.addEventListener('keyup', (e) => {
      if (e.key === ' ') {
        onSelectSong(activeChart, true);
      }
    });

    const dotsWrap = card.querySelector('.diff-dots-row') as HTMLElement;

    // Song Highlight Preview Toggle Button
    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = `song-preview-btn ${isPreviewing ? 'is-playing' : ''}`;
    previewBtn.setAttribute('aria-pressed', String(isPreviewing));
    previewBtn.setAttribute(
      'aria-label',
      t(locale, isPreviewing ? 'song_preview_stop_aria' : 'song_preview_play_aria'),
    );
    previewBtn.title = t(locale, isPreviewing ? 'song_preview_stop_aria' : 'song_preview_play_aria');
    previewBtn.textContent = isPreviewing ? `■ ${t(locale, 'song_preview_playing')}` : '▶';
    previewBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onTogglePreview(activeChart);
    });
    dotsWrap.appendChild(previewBtn);

    for (const chart of group.charts) {
      const dotTier = t(locale, `diff_${chart.difficulty}` as const);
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
        onSelectSong(chart, !isGroupSelected);
      });
      dotsWrap.appendChild(dot);
    }

    if (isOsu && group.packId) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'song-remove-btn';
      rmBtn.title = t(locale, 'osz_remove_title');
      rmBtn.setAttribute('aria-label', t(locale, 'osz_remove_title'));
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onRemovePack(group.packId!);
      });
      dotsWrap.appendChild(rmBtn);
    }

    container.appendChild(card);
  }
}
