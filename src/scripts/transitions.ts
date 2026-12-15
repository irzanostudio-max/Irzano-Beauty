// Cross-document view transitions (CSS @view-transition) do the page cross-fade on their own.
// This file only names the one picture that should travel into the next page's product photograph.

const NAME = 'product-hero';

/** Gives `img` the shared transition name, after taking it off whatever had it before. */
export function markForMorph(img: Element | null): void {
  document.querySelectorAll<HTMLElement>('[data-vt-marked]').forEach((el) => {
    el.style.viewTransitionName = '';
    delete el.dataset.vtMarked;
  });
  if (!(img instanceof HTMLElement)) return;
  img.style.viewTransitionName = NAME;
  img.dataset.vtMarked = '';
}

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

// Links marked data-morph carry their picture along: the image inside the link, or inside the
// nearest [data-morph-root] (a product card, a brand card).
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || !isPlainClick(event)) return;
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[data-morph]');
  if (!link || link.hasAttribute('data-slide') || !link.pathname.includes('/product/')) return;
  const holder = link.closest('[data-morph-root]') ?? link;
  markForMorph(holder.querySelector('img'));
});

// The early pagereveal listener restores the matching card before the browser takes a snapshot.
window.addEventListener('pageshow', (event) => {
  if (event.persisted && !('onpagereveal' in window)) markForMorph(null);
  const own = document.querySelector('[data-vt-own]');
  if (own) markForMorph(own);
});
