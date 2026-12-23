/**
 * Non-intrusive Two-Phase Zero-Flash Hybrid Page & Modal Transition Controller.
 *
 * Finalized choreography:
 * - Menu / Navigation transitions (`nextId !== 'match'`):
 *     Two-Phase Zero-Flash T1 Aegis Blade Wipe @ 2.4x (~840ms total).
 * - Battle Launch transitions (`nextId === 'match'`):
 *     Two-Phase Zero-Flash T4 Left-1P-Blue / Right-2P-Red Split Armor Shutter @ 4.0x (~1610ms total),
 *     structured so the 100%-covered midpoint hold can seamlessly double as an online matchmaking
 *     sync / chart-load gate in Phases 2–3.
 *
 * Guarantees:
 * 1. Zero layout mutations: `nextEl` loses `.hidden` synchronously at t=0ms (staged at opacity: 0)
 *    so `BattleRenderer.resize()` and `renderResultsBody()` measure exact full-viewport dimensions.
 * 2. Zero Screen-1 re-flash: Screen 1 stays 100% solid during Phase 1, is switched to `.hidden`
 *    ONLY after Phase 1 reaches 100% full-viewport coverage, and stays `display: none` before
 *    Phase 2 opens to reveal Screen 2.
 * 3. Preserves skewed geometry: Screen-2 micro-settle animates individual CSS `translate` with
 *    `fill: 'backwards'`, leaving `.l3-blade` / `.l3-runway` `transform: skewX(...)` untouched.
 * 4. Crisp modal canvases: modal animations run AFTER `resizeCanvas()`, and closing modals
 *    immediately get `data-closing="1"` (`pointer-events: none`).
 */

export type TransitionScreenId =
  | 'title'
  | 'menu'
  | 'multiplayer'
  | 'singleplayer'
  | 'practice'
  | 'lobby'
  | 'settings'
  | 'match'
  | 'results';

/** Tunable 2.4x timing spec for T1 Aegis Blade Wipe (~840ms total). */
export const BLADE_WIPE_2_4X = {
  wipeInMs: 360,
  holdMs: 60,
  flyOutMs: 385,
  settleMs: 275,
  settleDelayBaseMs: 48,
  settleStepMs: 28,
} as const;

/** Tunable 4.0x timing spec for T4 Blue/Red Split Armor Shutter on Battle Launch (~1610ms total). */
export const BATTLE_SHUTTER_4_0X = {
  closeMs: 660,
  holdMs: 160,
  openMs: 760,
  seamFlashMs: 440,
} as const;

const SCREEN_DEPTH: Record<TransitionScreenId, number> = {
  title: 0,
  menu: 1,
  multiplayer: 2,
  singleplayer: 2,
  settings: 2,
  practice: 3,
  lobby: 3,
  match: 4,
  results: 5,
};

const STAGGER_SELECTORS: Record<TransitionScreenId, string> = {
  title: '.title-top, .title-center, .title-foot',
  menu: '.tree-header, .l3-blade',
  multiplayer: '.tree-header, .tree-notice, .l3-runway',
  singleplayer: '.tree-header, .l3-blade',
  practice: '.tree-header, .practice-grid > .f1-panel',
  lobby: '.tree-header, .lobby-grid > .f1-panel',
  settings: '.tree-header, .settings-nav, .settings-body',
  match: '.match-toolbar, #battle-canvas',
  results: '.results-hero, .res-card, .results-actions',
};

let navSeq = 0;
let activeTxAnims: Animation[] = [];
const modalTokens = new WeakMap<HTMLElement, number>();

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cancelAnims(el: Element | null | undefined): void {
  if (!el || typeof el.getAnimations !== 'function') return;
  for (const anim of el.getAnimations()) {
    try {
      anim.cancel();
    } catch {
      // ignore already-finished animations
    }
  }
}

function resetTxOverlays(): void {
  for (const anim of activeTxAnims) {
    try {
      anim.cancel();
    } catch {
      // ignore
    }
  }
  activeTxAnims = [];
  for (
    const id of [
      'page-tx-blade',
      'page-tx-shutter-l',
      'page-tx-shutter-r',
      'page-tx-shutter-seam',
    ]
  ) {
    const el = document.getElementById(id);
    if (!el) continue;
    cancelAnims(el);
    el.style.opacity = '0';
  }
}

function nextPaintFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      window.setTimeout(resolve, 16);
    }
  });
}

function waitTxMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, Math.max(0, ms)));
}

function focusPrimaryHeading(screenEl: HTMLElement): void {
  const heading = screenEl.querySelector<HTMLElement>('h1, h2');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) {
    heading.setAttribute('tabindex', '-1');
  }
  try {
    heading.focus({ preventScroll: true });
  } catch {
    // ignore focus errors in headless environments
  }
}

export function transitionBetweenScreens(
  prevId: TransitionScreenId,
  nextId: TransitionScreenId,
  screenEls: Record<TransitionScreenId, HTMLElement>,
  animate: boolean,
  onMidpointSwap?: () => void,
  transitionStyle: 'auto' | 'blade' | 'shutter' = 'auto',
): void {
  const seq = ++navSeq;
  resetTxOverlays();

  for (const [id, el] of Object.entries(screenEls) as [TransitionScreenId, HTMLElement][]) {
    cancelAnims(el);
    el.classList.remove('screen-tx-cover', 'screen-tx-staged');
    if (id !== nextId && id !== prevId) {
      el.classList.add('hidden');
    }
  }

  const prevEl = screenEls[prevId];
  const nextEl = screenEls[nextId];

  // Always reveal target screen synchronously in layout so Canvas resize & DOM builders measure exact dimensions
  nextEl.classList.remove('hidden');

  const useT4BattleShutter = transitionStyle === 'shutter' ||
    (transitionStyle === 'auto' && nextId === 'match');
  const blade = document.getElementById('page-tx-blade');
  const shL = document.getElementById('page-tx-shutter-l');
  const shR = document.getElementById('page-tx-shutter-r');
  const seam = document.getElementById('page-tx-shutter-seam');

  const overlayReady = useT4BattleShutter
    ? Boolean(shL && shR && typeof shL.animate === 'function')
    : Boolean(blade && typeof blade.animate === 'function');

  const canAnimate = animate &&
    prevId !== nextId &&
    !prefersReducedMotion() &&
    typeof nextEl.animate === 'function' &&
    overlayReady;

  if (!canAnimate) {
    if (prevId !== nextId) {
      prevEl.classList.add('hidden');
    }
    onMidpointSwap?.();
    return;
  }

  // Stage Screen 2 invisibly underneath while Screen 1 stays 100% solid & unmoved
  nextEl.classList.add('screen-tx-staged');
  prevEl.classList.remove('hidden');
  prevEl.classList.add('screen-tx-cover');

  if (useT4BattleShutter && shL && shR) {
    // =========================================================================
    // T4: LEFT-1P-BLUE & RIGHT-2P-RED SPLIT ARMOR SHUTTER @ 4.0x (BATTLE LAUNCH)
    // =========================================================================
    const { closeMs, holdMs, openMs, seamFlashMs } = BATTLE_SHUTTER_4_0X;

    const p1L = shL.animate(
      [
        { transform: 'translateX(-106%)', opacity: 1 },
        { transform: 'translateX(0%)', opacity: 1 },
      ],
      { duration: closeMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
    );
    const p1R = shR.animate(
      [
        { transform: 'translateX(106%)', opacity: 1 },
        { transform: 'translateX(0%)', opacity: 1 },
      ],
      { duration: closeMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
    );
    activeTxAnims.push(p1L, p1R);

    void (async () => {
      await Promise.all([p1L.finished.catch(() => {}), p1R.finished.catch(() => {})]);
      if (seq !== navSeq) return;

      // MIDPOINT SWAP (100% COVERED BY OVERLAPPING BLUE/RED SHUTTERS)
      prevEl.classList.remove('screen-tx-cover');
      prevEl.classList.add('hidden');
      nextEl.classList.remove('screen-tx-staged');
      onMidpointSwap?.();

      if (seam && typeof seam.animate === 'function') {
        const seamAnim = seam.animate(
          [
            { opacity: 0, transform: 'skewX(-6deg) scaleY(0.18)' },
            { opacity: 1, transform: 'skewX(-6deg) scaleY(1)', offset: 0.32 },
            { opacity: 0, transform: 'skewX(-6deg) scaleY(1)' },
          ],
          { duration: seamFlashMs, easing: 'ease-out', fill: 'none' },
        );
        activeTxAnims.push(seamAnim);
      }

      await nextPaintFrame();
      if (seq !== navSeq) return;
      await nextPaintFrame();
      if (seq !== navSeq) return;
      await waitTxMs(holdMs);
      if (seq !== navSeq) return;

      // PHASE 2: Shutters pull open cleanly revealing the live V3 Red/Blue battle stage
      const p2L = shL.animate(
        [
          { transform: 'translateX(0%)', opacity: 1 },
          { transform: 'translateX(-108%)', opacity: 1, offset: 0.96 },
          { transform: 'translateX(-108%)', opacity: 0 },
        ],
        { duration: openMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' },
      );
      const p2R = shR.animate(
        [
          { transform: 'translateX(0%)', opacity: 1 },
          { transform: 'translateX(108%)', opacity: 1, offset: 0.96 },
          { transform: 'translateX(108%)', opacity: 0 },
        ],
        { duration: openMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' },
      );
      activeTxAnims.push(p2L, p2R);
      try {
        p1L.cancel();
      } catch {
        // ignore
      }
      try {
        p1R.cancel();
      } catch {
        // ignore
      }

      await Promise.all([p2L.finished.catch(() => {}), p2R.finished.catch(() => {})]);
      if (seq === navSeq) {
        resetTxOverlays();
      }
    })();
    return;
  }

  // ===========================================================================
  // T1: TWO-PHASE ZERO-FLASH VOLT BLADE WIPE @ 2.4x (ALL MENU & NAV PAGES)
  // ===========================================================================
  if (!blade) return;
  const dir = SCREEN_DEPTH[nextId] >= SCREEN_DEPTH[prevId] ? 1 : -1;
  const { wipeInMs, holdMs, flyOutMs, settleMs, settleDelayBaseMs, settleStepMs } = BLADE_WIPE_2_4X;

  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const bladeW = blade.offsetWidth || vw * 1.7;
  const skewShift = Math.ceil(vh * 0.16);
  const travelPx = Math.ceil((vw + bladeW) * 0.5 + skewShift + 24);
  const startX = -dir * travelPx;
  const endX = dir * travelPx;

  const p1 = blade.animate(
    [
      { transform: `skewX(-14deg) translateX(${startX}px)`, opacity: 1 },
      { transform: 'skewX(-14deg) translateX(0px)', opacity: 1 },
    ],
    { duration: wipeInMs, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
  );
  activeTxAnims.push(p1);

  void (async () => {
    await p1.finished.catch(() => {});
    if (seq !== navSeq) return;

    // MIDPOINT SWAP (100% COVERED): Screen 1 removed completely BEFORE curtain flies out
    prevEl.classList.remove('screen-tx-cover');
    prevEl.classList.add('hidden');
    nextEl.classList.remove('screen-tx-staged');
    onMidpointSwap?.();

    await nextPaintFrame();
    if (seq !== navSeq) return;
    await nextPaintFrame();
    if (seq !== navSeq) return;
    await waitTxMs(holdMs);
    if (seq !== navSeq) return;

    const p2 = blade.animate(
      [
        { transform: 'skewX(-14deg) translateX(0px)', opacity: 1 },
        { transform: `skewX(-14deg) translateX(${endX}px)`, opacity: 1, offset: 0.96 },
        { transform: `skewX(-14deg) translateX(${endX}px)`, opacity: 0 },
      ],
      { duration: flyOutMs, easing: 'cubic-bezier(0.42, 0, 0.2, 1)', fill: 'none' },
    );
    activeTxAnims.push(p2);
    try {
      p1.cancel();
    } catch {
      // ignore
    }

    const selector = STAGGER_SELECTORS[nextId];
    const items = Array.from(nextEl.querySelectorAll<HTMLElement>(selector));
    items.forEach((el, idx) => {
      cancelAnims(el);
      el.animate(
        [
          { opacity: 0.88, translate: `${dir > 0 ? 14 : -14}px 0px` },
          { opacity: 1, translate: '0px 0px' },
        ],
        {
          duration: settleMs,
          delay: settleDelayBaseMs + idx * settleStepMs,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'backwards',
        },
      );
    });

    focusPrimaryHeading(nextEl);

    await p2.finished.catch(() => {});
    if (seq === navSeq) {
      resetTxOverlays();
    }
  })();
}

export function animateSettingsPaneSwitch(paneEl: HTMLElement): void {
  if (prefersReducedMotion() || typeof paneEl.animate !== 'function') return;
  const rows = Array.from(paneEl.querySelectorAll<HTMLElement>('.st-row'));
  rows.forEach((row, idx) => {
    cancelAnims(row);
    row.animate(
      [
        { opacity: 0, translate: '14px 0px' },
        { opacity: 1, translate: '0px 0px' },
      ],
      {
        duration: 185,
        delay: idx * 20,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'backwards',
      },
    );
  });
}

export function animateModalOpenAfterLayout(modalEl: HTMLElement): void {
  const tok = (modalTokens.get(modalEl) ?? 0) + 1;
  modalTokens.set(modalEl, tok);
  modalEl.removeAttribute('data-closing');
  cancelAnims(modalEl);
  const card = modalEl.querySelector<HTMLElement>('.modal-card');
  cancelAnims(card);

  if (prefersReducedMotion() || typeof modalEl.animate !== 'function') return;

  modalEl.animate(
    [{ opacity: 0 }, { opacity: 1 }],
    { duration: 180, easing: 'ease-out', fill: 'none' },
  );
  if (card && typeof card.animate === 'function') {
    card.animate(
      [
        { opacity: 0, translate: '0px 16px', scale: '0.95' },
        { opacity: 1, translate: '0px 0px', scale: '1' },
      ],
      { duration: 230, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' },
    );
  }
}

export function closeModalAnimated(modalEl: HTMLElement, immediate = false): void {
  const tok = (modalTokens.get(modalEl) ?? 0) + 1;
  modalTokens.set(modalEl, tok);
  const card = modalEl.querySelector<HTMLElement>('.modal-card');

  if (
    immediate ||
    prefersReducedMotion() ||
    modalEl.classList.contains('hidden') ||
    typeof modalEl.animate !== 'function'
  ) {
    cancelAnims(modalEl);
    cancelAnims(card);
    modalEl.removeAttribute('data-closing');
    modalEl.classList.add('hidden');
    return;
  }

  modalEl.setAttribute('data-closing', '1');
  cancelAnims(modalEl);
  cancelAnims(card);

  const bgAnim = modalEl.animate(
    [{ opacity: 1 }, { opacity: 0 }],
    { duration: 160, easing: 'ease-in', fill: 'forwards' },
  );
  if (card && typeof card.animate === 'function') {
    card.animate(
      [
        { opacity: 1, translate: '0px 0px', scale: '1' },
        { opacity: 0, translate: '0px 12px', scale: '0.96' },
      ],
      { duration: 160, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' },
    );
  }

  bgAnim.finished.catch(() => {}).finally(() => {
    if (modalTokens.get(modalEl) !== tok) return;
    cancelAnims(modalEl);
    cancelAnims(card);
    modalEl.removeAttribute('data-closing');
    modalEl.classList.add('hidden');
  });
}
