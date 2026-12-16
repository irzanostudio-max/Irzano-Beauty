// Filters the brand directory by category and instant name query. Without script every brand stays visible.

const root = document.querySelector<HTMLElement>('[data-brand-directory]');
const bar = document.querySelector<HTMLElement>('[data-brand-filter]');
const grid = document.querySelector<HTMLElement>('[data-brand-grid]');

if (bar && grid) {
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-brand-card]')];
  const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button[data-filter]')];
  const searchInput = root?.querySelector<HTMLInputElement>('[data-brand-dir-search]') ?? null;
  const countEl = root?.querySelector<HTMLElement>('[data-brands-count]') ?? null;
  const emptyEl = root?.querySelector<HTMLElement>('[data-brands-empty]') ?? null;
  const resetBtn = root?.querySelector<HTMLButtonElement>('[data-brands-reset]') ?? null;
  const tpl = countEl?.dataset.tpl ?? '{n} / {total}';
  let activeCategory = '';

  const applyFilter = () => {
    const q = (searchInput?.value ?? '').trim().toLowerCase();
    let visible = 0;
    for (const card of cards) {
      const catOk = activeCategory === '' || card.dataset.category === activeCategory;
      const name = (card.dataset.brandName ?? card.textContent ?? '').toLowerCase();
      const qOk = q === '' || name.includes(q);
      const show = catOk && qOk;
      card.hidden = !show;
      if (show) visible += 1;
    }
    if (countEl) {
      countEl.textContent = tpl.replace('{n}', String(visible)).replace('{total}', String(cards.length));
    }
    if (emptyEl) emptyEl.hidden = visible > 0;
  };

  bar.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-filter]');
    if (!button) return;
    activeCategory = button.dataset.filter ?? '';
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    applyFilter();
  });

  searchInput?.addEventListener('input', applyFilter);

  resetBtn?.addEventListener('click', () => {
    activeCategory = '';
    if (searchInput) searchInput.value = '';
    buttons.forEach((b, idx) => b.setAttribute('aria-pressed', String(idx === 0)));
    applyFilter();
  });
}
