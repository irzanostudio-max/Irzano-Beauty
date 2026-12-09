// Filters the brand directory by category. Without script every brand stays visible.

const bar = document.querySelector<HTMLElement>('[data-brand-filter]');
const grid = document.querySelector<HTMLElement>('[data-brand-grid]');

if (bar && grid) {
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-brand-card]')];
  const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button[data-filter]')];

  bar.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-filter]');
    if (!button) return;
    const category = button.dataset.filter ?? '';
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    for (const card of cards) card.hidden = category !== '' && card.dataset.category !== category;
  });
}
