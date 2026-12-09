// Product cards: the second photograph is requested the first time a mouse rests on a card,
// so the catalogue does not download 70 extra pictures that nobody may look at.

const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

document.addEventListener('pointerover', (event) => {
  if (event.pointerType !== 'mouse' || !finePointer.matches) return;
  const card = (event.target as Element).closest?.('[data-card]');
  const alt = card?.querySelector<HTMLImageElement>('img.card__alt[data-src]');
  if (!alt?.dataset.src) return;
  alt.src = alt.dataset.src;
  delete alt.dataset.src;
});
