// Product cards: request the second photograph on hover and only crossfade once loaded;
// also lazy-load Quick View strictly on interaction so initial route JS budget stays minimal.

const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

document.addEventListener('pointerover', (event) => {
  if (event.pointerType !== 'mouse' || !finePointer.matches) return;
  const card = (event.target as Element).closest<HTMLElement>('[data-card]');
  const alt = card?.querySelector<HTMLImageElement>('img.card__alt');
  if (!card || !alt) return;
  if (alt.dataset.src) {
    const markReady = () => {
      if (alt.naturalWidth > 0) {
        alt.dataset.ready = '1';
        card.dataset.hasAltReady = '1';
      }
    };
    alt.addEventListener('load', markReady, { once: true });
    alt.src = alt.dataset.src;
    delete alt.dataset.src;
    if (alt.complete && alt.naturalWidth > 0) markReady();
  } else if (alt.complete && alt.naturalWidth > 0) {
    alt.dataset.ready = '1';
    card.dataset.hasAltReady = '1';
  }
});

document.addEventListener('click', (event) => {
  const trigger = (event.target as Element).closest<HTMLElement>('[data-quick-view]');
  if (!trigger) return;
  event.preventDefault();
  void import('./quick-view').then((mod) => mod.openQuickView(trigger));
});
