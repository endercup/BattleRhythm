/**
 * Non-intrusive Page-to-Page & Modal Transition Controller for BattleRhythm.
 *
 * Design guarantees:
 * 1. Zero layout mutations: `nextEl` always loses `.hidden` synchronously at t=0ms
 *    so Canvas sizing (`BattleRenderer.resize()`) and dynamic DOM renders
 *    (`renderResultsBody()`) always measure 100% real viewport dimensions.
 * 2. Preserves skewed geometry: child entrances animate individual CSS `translate`
 *    (not `transform`) with `fill: 'backwards'`, leaving `.l3-blade` / `.l3-runway`
 *    `transform: skewX(...)` untouched and leaving zero residual inline styles.
 * 3. Zero stuck overlays: `#page-tx-blade` stays at CSS `opacity: 0` and animates
 *    opacity strictly inside WAAPI keyframes with monotonic `navSeq` cancellation.
 * 4. Crisp modal canvases: modal animations run AFTER `resizeCanvas()`, and closing
 *    modals immediately receive `data-closing="1"` (`pointer-events: none`).
 */

export type TransitionScreenId =
  | 'title'
  | 'menu'
  | 'multiplayer'
  | 'singleplayer'
  | 'lobby'
  | 'settings'
  | 'match'
  | 'results';

const SCREEN_DEPTH: Record<TransitionScreenId, number> = {
  title: 0,
  menu: 1,
  multiplayer: 2,
  singleplayer: 2,
  settings: 2,
  lobby: 3,
  match: 4,
  results: 5,
};

const STAGGER_SELECTORS: Record<TransitionScreenId, string> = {
  title: '.title-top, .title-center, .title-foot',
  menu: '.tree-header, .l3-blade',
  multiplayer: '.tree-header, .tree-notice, .l3-runway',
  singleplayer: '.tree-header, .l3-blade',
  lobby: '.tree-header, .lobby-grid > .f1-panel',
  settings: '.tree-header, .settings-nav, .settings-body',
  match: '.match-toolbar, #battle-canvas',
  results: '.results-hero, .res-card, .results-actions',
};

let navSeq = 0;
let leavingTimerId = 0;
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
): void {
  const seq = ++navSeq;
  if (leavingTimerId) {
    window.clearTimeout(leavingTimerId);
    leavingTimerId = 0;
  }

  const blade = document.getElementById('page-tx-blade');
  if (blade) {
    cancelAnims(blade);
    blade.style.opacity = '0';
  }

  // Clean any in-flight leaving screen or child animations immediately
  for (const [id, el] of Object.entries(screenEls) as [TransitionScreenId, HTMLElement][]) {
    cancelAnims(el);
    el.classList.remove('screen-tx-leaving');
    if (id !== nextId && id !== prevId) {
      el.classList.add('hidden');
    }
  }

  const prevEl = screenEls[prevId];
  const nextEl = screenEls[nextId];

  // Always reveal target screen synchronously so Canvas resize & DOM builders see real dimensions
  nextEl.classList.remove('hidden');

  const canAnimate = animate &&
    prevId !== nextId &&
    !prefersReducedMotion() &&
    typeof nextEl.animate === 'function';

  if (!canAnimate) {
    if (prevId !== nextId) {
      prevEl.classList.add('hidden');
    }
    return;
  }

  const dir = SCREEN_DEPTH[nextId] >= SCREEN_DEPTH[prevId] ? 1 : -1;

  // 1. Outgoing screen glides & fades cleanly under the sweeping Volt blade (0..150ms)
  prevEl.classList.remove('hidden');
  prevEl.classList.add('screen-tx-leaving');
  const leaveAnim = prevEl.animate(
    [
      { opacity: 1, translate: '0px 0px' },
      { opacity: 0.08, translate: `${dir > 0 ? -28 : 28}px 0px` },
    ],
    {
      duration: 150,
      easing: 'cubic-bezier(0.4, 0, 1, 1)',
      fill: 'forwards',
    },
  );

  leavingTimerId = window.setTimeout(() => {
    if (seq !== navSeq) return;
    leavingTimerId = 0;
    try {
      leaveAnim.cancel();
    } catch {
      // ignore
    }
    prevEl.classList.remove('screen-tx-leaving');
    prevEl.classList.add('hidden');
  }, 152);

  // 2. Full-coverage 45° Chrono-Prism Volt Light-Blade sweep (0..350ms, opacity strictly inside keyframes)
  if (blade && typeof blade.animate === 'function') {
    const fromX = dir > 0 ? '-118%' : '118%';
    const toX = dir > 0 ? '118%' : '-118%';
    const bladeAnim = blade.animate(
      [
        { transform: `skewX(-14deg) translateX(${fromX})`, opacity: 1 },
        { transform: 'skewX(-14deg) translateX(0%)', opacity: 1, offset: 0.44 },
        { transform: `skewX(-14deg) translateX(${toX})`, opacity: 1, offset: 0.94 },
        { transform: `skewX(-14deg) translateX(${toX})`, opacity: 0 },
      ],
      {
        duration: 350,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'none',
      },
    );
    bladeAnim.finished.catch(() => {}).finally(() => {
      if (seq === navSeq) blade.style.opacity = '0';
    });
  }

  // 3. Directional staggered element entrance via individual `translate` (preserves skewX & layout)
  queueMicrotask(() => {
    if (seq !== navSeq) return;
    const selector = STAGGER_SELECTORS[nextId];
    const items = Array.from(nextEl.querySelectorAll<HTMLElement>(selector));
    items.forEach((el, idx) => {
      cancelAnims(el);
      el.animate(
        [
          { opacity: 0, translate: `${dir > 0 ? 26 : -26}px 0px` },
          { opacity: 1, translate: '0px 0px' },
        ],
        {
          duration: 260,
          delay: 90 + idx * 32,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'backwards',
        },
      );
    });

    if (nextId !== 'match') {
      focusPrimaryHeading(nextEl);
    }
  });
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
