// Cross-document view transitions (CSS @view-transition) do the 160ms content fade on their own.
// This file names only the clicked ready primary product image for the 240ms shared transition,
// and stores exact card metadata so forward and Back navigations never collide or stretch.

const NAME = 'product-hero';
const VT_KEY = 'irzano-vt-source';

function pickPrimaryImg(holder: Element | null): HTMLImageElement | null {
  if (!holder) return null;
  if (holder instanceof HTMLImageElement && !holder.classList.contains('card__alt')) return holder;
  return (
    holder.querySelector<HTMLImageElement>('.card__pic picture img') ??
    holder.querySelector<HTMLImageElement>('.card__pic > img:not(.card__alt)') ??
    holder.querySelector<HTMLImageElement>('img:not(.card__alt)')
  );
}

/** Gives `img` the shared transition name only if loaded and ready, clearing any prior marker. */
export function markForMorph(img: Element | null): boolean {
  document.querySelectorAll<HTMLElement>('[data-vt-marked]').forEach((el) => {
    el.style.viewTransitionName = '';
    delete el.dataset.vtMarked;
  });
  if (!(img instanceof HTMLImageElement)) return false;
  if (!img.complete || img.naturalWidth <= 0) return false;
  img.style.viewTransitionName = NAME;
  img.dataset.vtMarked = '';
  return true;
}

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || !isPlainClick(event)) return;
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-morph]');
  if (!link || link.hasAttribute('data-slide') || !link.pathname.includes('/product/')) return;
  const holder = link.closest<HTMLElement>('[data-morph-root]') ?? link;
  const primary = pickPrimaryImg(holder);
  const ready = markForMorph(primary);
  try {
    sessionStorage.setItem(
      VT_KEY,
      JSON.stringify({
        path: link.pathname,
        id: holder.dataset.id ?? '',
        ready,
        ts: Date.now(),
      }),
    );
  } catch {
    // Storage unavailable: fallback safely.
  }
});

window.addEventListener('pageshow', (event) => {
  if (event.persisted && !('onpagereveal' in window)) markForMorph(null);
  const own = document.querySelector<HTMLElement>('[data-vt-own]');
  if (own && own instanceof HTMLImageElement && own.complete && own.naturalWidth > 0) {
    markForMorph(own);
  }
});
