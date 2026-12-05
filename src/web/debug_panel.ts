import type { BalanceConfig, FireMode, MatchSnapshot, ScoringMode } from '../core/types.ts';
import type { HitEffectStyle } from './hit_effects.ts';
import { type Locale, t } from './i18n.ts';

export interface DebugPanelCallbacks {
  onInjectBurst: (amount: number) => void;
  onToggleWatchMode: () => void;
  onChangeFireMode: (mode: FireMode) => void;
  onChangeScoringMode: (mode: ScoringMode) => void;
  onChangeHitFx: (style: HitEffectStyle) => void;
  onToggleHitsound: () => void;
}

/**
 * Live Debug & Balance Sandbox Overlay (toggled with F2).
 * Displays real-time audio sync, NPS, Junk charge/rebound metrics, queue state,
 * and allows injecting Skirmish/Assault/Overdrive bursts and comparing FX/Hitsound live.
 */
export class DebugPanel {
  private visible = false;
  private el: HTMLElement;
  private statsEl: HTMLElement;
  private watchBtn: HTMLButtonElement;
  private hitsoundBtn: HTMLButtonElement;
  private locale: Locale;

  constructor(
    container: HTMLElement,
    locale: Locale,
    private readonly callbacks: DebugPanelCallbacks,
  ) {
    this.locale = locale;
    this.el = document.createElement('div');
    this.el.className = 'debug-panel hidden';
    this.el.innerHTML = `
      <div class="debug-header">
        <strong class="dbg-title"></strong>
        <button class="dbg-close" type="button">×</button>
      </div>
      <div class="debug-actions">
        <button type="button" data-inject="4"></button>
        <button type="button" data-inject="9"></button>
        <button type="button" data-inject="14"></button>
        <button type="button" class="dbg-watch"></button>
      </div>
      <div class="debug-selects">
        <label><span class="dbg-lbl-scoring"></span>
          <select class="dbg-scoring">
            <option value="leak_penalty"></option>
            <option value="pure_pressure"></option>
            <option value="junk_bonus"></option>
          </select>
        </label>
        <label><span class="dbg-lbl-fire"></span>
          <select class="dbg-fire">
            <option value="manual"></option>
            <option value="hybrid"></option>
            <option value="auto_phrase"></option>
          </select>
        </label>
        <label><span class="dbg-lbl-fx"></span>
          <select class="dbg-fx">
            <option value="enhanced"></option>
            <option value="classic"></option>
          </select>
        </label>
        <label><span class="dbg-lbl-hitsound"></span>
          <button type="button" class="dbg-hitsound-btn"></button>
        </label>
      </div>
      <pre class="debug-stats"></pre>
    `;
    container.appendChild(this.el);

    this.statsEl = this.el.querySelector('.debug-stats') as HTMLElement;
    this.watchBtn = this.el.querySelector('.dbg-watch') as HTMLButtonElement;
    this.hitsoundBtn = this.el.querySelector('.dbg-hitsound-btn') as HTMLButtonElement;

    this.el.querySelector('.dbg-close')?.addEventListener('click', () => this.toggle(false));
    this.el.querySelectorAll('button[data-inject]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const amt = Number((btn as HTMLElement).dataset.inject || 4);
        this.callbacks.onInjectBurst(amt);
      });
    });
    this.watchBtn.addEventListener('click', () => this.callbacks.onToggleWatchMode());
    this.hitsoundBtn.addEventListener('click', () => this.callbacks.onToggleHitsound());

    const scoringSel = this.el.querySelector('.dbg-scoring') as HTMLSelectElement;
    scoringSel.addEventListener('change', () => {
      this.callbacks.onChangeScoringMode(scoringSel.value as ScoringMode);
    });
    const fireSel = this.el.querySelector('.dbg-fire') as HTMLSelectElement;
    fireSel.addEventListener('change', () => {
      this.callbacks.onChangeFireMode(fireSel.value as FireMode);
    });
    const fxSel = this.el.querySelector('.dbg-fx') as HTMLSelectElement;
    fxSel.addEventListener('change', () => {
      this.callbacks.onChangeHitFx(fxSel.value as HitEffectStyle);
    });

    this.setLocale(locale);
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    (this.el.querySelector('.dbg-title') as HTMLElement).textContent = t(locale, 'dbg_title');
    (this.el.querySelector('button[data-inject="4"]') as HTMLElement).textContent = t(locale, 'dbg_inject_skirmish');
    (this.el.querySelector('button[data-inject="9"]') as HTMLElement).textContent = t(locale, 'dbg_inject_assault');
    (this.el.querySelector('button[data-inject="14"]') as HTMLElement).textContent = t(locale, 'dbg_inject_overdrive');
    (this.el.querySelector('.dbg-lbl-scoring') as HTMLElement).textContent = t(locale, 'dbg_scoring_label');
    (this.el.querySelector('.dbg-lbl-fire') as HTMLElement).textContent = t(locale, 'dbg_fire_label');
    (this.el.querySelector('.dbg-lbl-fx') as HTMLElement).textContent = t(locale, 'dbg_fx_label');
    (this.el.querySelector('.dbg-lbl-hitsound') as HTMLElement).textContent = t(locale, 'dbg_hitsound_label');

    const scoringSel = this.el.querySelector('.dbg-scoring') as HTMLSelectElement;
    scoringSel.options[0].text = t(locale, 'score_leak_penalty');
    scoringSel.options[1].text = t(locale, 'score_pure_pressure');
    scoringSel.options[2].text = t(locale, 'score_junk_bonus');

    const fireSel = this.el.querySelector('.dbg-fire') as HTMLSelectElement;
    fireSel.options[0].text = t(locale, 'fire_manual');
    fireSel.options[1].text = t(locale, 'fire_hybrid');
    fireSel.options[2].text = t(locale, 'fire_auto_phrase');

    const fxSel = this.el.querySelector('.dbg-fx') as HTMLSelectElement;
    fxSel.options[0].text = t(locale, 'fx_enhanced');
    fxSel.options[1].text = t(locale, 'fx_classic');
  }

  toggle(force?: boolean): void {
    this.visible = force ?? !this.visible;
    this.el.classList.toggle('hidden', !this.visible);
  }

  isVisible(): boolean {
    return this.visible;
  }

  syncConfig(
    config: BalanceConfig,
    p1IsBot: boolean,
    hitEffectStyle: HitEffectStyle,
    hitsoundEnabled: boolean,
  ): void {
    const scoringSel = this.el.querySelector('.dbg-scoring') as HTMLSelectElement;
    const fireSel = this.el.querySelector('.dbg-fire') as HTMLSelectElement;
    const fxSel = this.el.querySelector('.dbg-fx') as HTMLSelectElement;
    scoringSel.value = config.scoringMode;
    fireSel.value = config.fireMode;
    fxSel.value = hitEffectStyle;
    this.watchBtn.textContent = t(this.locale, p1IsBot ? 'dbg_watch_on' : 'dbg_watch_off');
    this.hitsoundBtn.textContent = t(this.locale, hitsoundEnabled ? 'btn_hitsound_on' : 'btn_hitsound_off');
  }

  update(snapshot: MatchSnapshot, config: BalanceConfig): void {
    if (!this.visible) return;
    const p1 = snapshot.players[0];
    const p2 = snapshot.players[1];
    const reboundPct = p1.telemetry.totalChargeEarned > 0
      ? (((p1.telemetry.chargeFromJunk + p1.telemetry.chargeFromMerged) / p1.telemetry.totalChargeEarned) * 100).toFixed(1)
      : '0.0';

    this.watchBtn.textContent = t(this.locale, p1.isBot ? 'dbg_watch_on' : 'dbg_watch_off');

    const w = config.timing;
    this.statsEl.textContent = [
      `SongTime: ${Math.round(snapshot.timeMs)}ms / ${snapshot.durationMs}ms | Cutoff: ${snapshot.attackCutoffMs}ms`,
      `OD ${w.overallDifficulty.toFixed(1)} | Tap PP/P/Gr/Gd/B: ±${w.purePerfectMs}/${w.perfectMs}/${w.greatMs}/${w.goodMs}/${w.mehMs}ms (LN ${w.holdReleaseMultiplier}x)`,
      `Mode: ${config.scoringMode} | Fire: ${config.fireMode}`,
      `P1 NPS: Orig=${p1.localOriginalNPS} Merged=${p1.localMergedNPS} Peak=${p1.telemetry.peakLocalMergedNPS}`,
      `P1 Bank: ${p1.attackBank}/${p1.maxBank} (${(p1.attackCharge * 100).toFixed(0)}%) | Streak: ${p1.combatStreak}`,
      `P1 Junk: Spawn=${p1.telemetry.totalJunkSpawned} Ovfl=${p1.telemetry.totalJunkOverflow.toFixed(1)} Rebound=${reboundPct}%`,
      `P1 Queue: ${p1.incomingQueue.map((q) => `${q.remainingAmount}AP@${Math.round(q.settleAtMs - snapshot.timeMs)}ms`).join(', ') || 'empty'}`,
      `P2 Score: ${p2.score.matchScore.toFixed(2)}% | P2 Junk=${p2.telemetry.totalJunkSpawned} | P2 Bank=${p2.attackBank}`,
    ].join('\n');
  }
}
