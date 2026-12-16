// Filters and sorts the brand directory by category, Baku stock, instant name query, and house sort.
// Also binds optional category filter tabs inside individual /brand/[brand] house pages.

function bindBrandDirectory() {
  const root = document.querySelector<HTMLElement>('[data-brand-directory]');
  const bar = root?.querySelector<HTMLElement>('[data-brand-filter]');
  const grid = root?.querySelector<HTMLElement>('[data-brand-grid]');
  if (root && bar && grid && root.dataset.bound !== '1') {
    root.dataset.bound = '1';
    const cards = [...grid.querySelectorAll<HTMLElement>('[data-brand-card]')];
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>('button[data-filter]')];
    const bakuBtn = bar.querySelector<HTMLButtonElement>('[data-brand-baku]');
    const searchInput = root.querySelector<HTMLInputElement>('[data-brand-dir-search]');
    const clearBtn = root.querySelector<HTMLButtonElement>('[data-brand-search-clear]');
    const sortSelect = root.querySelector<HTMLSelectElement>('[data-brand-sort]');
    const countEl = root.querySelector<HTMLElement>('[data-brands-count]');
    const emptyEl = root.querySelector<HTMLElement>('[data-brands-empty]');
    const resetBtn = root.querySelector<HTMLButtonElement>('[data-brands-reset]');
    const tpl = countEl?.dataset.tpl ?? '{n} / {total}';
    let activeCategory = '';
    let bakuOnly = false;

    const sortCards = () => {
      const mode = sortSelect?.value ?? 'featured';
      const sorted = [...cards].sort((a, b) => {
        if (mode === 'az') {
          return (a.dataset.brandName ?? '').localeCompare(b.dataset.brandName ?? '', 'en');
        }
        if (mode === 'price') {
          const pa = a.dataset.priceMin ? Number(a.dataset.priceMin) : Number.POSITIVE_INFINITY;
          const pb = b.dataset.priceMin ? Number(b.dataset.priceMin) : Number.POSITIVE_INFINITY;
          return pa - pb || Number(a.dataset.order ?? 0) - Number(b.dataset.order ?? 0);
        }
        return Number(a.dataset.order ?? 0) - Number(b.dataset.order ?? 0);
      });
      const frag = document.createDocumentFragment();
      for (const c of sorted) frag.appendChild(c);
      grid.appendChild(frag);
    };

    const applyFilter = () => {
      const rawQ = searchInput?.value ?? '';
      const q = rawQ.trim().toLowerCase();
      if (clearBtn) clearBtn.hidden = rawQ.length === 0;
      let visible = 0;
      for (const card of cards) {
        const cats = (card.dataset.categories ?? card.dataset.category ?? '').split(',').filter(Boolean);
        const catOk = activeCategory === '' || cats.includes(activeCategory);
        const bakuOk = !bakuOnly || card.dataset.baku === '1';
        const name = (card.dataset.brandName ?? card.textContent ?? '').toLowerCase();
        const qOk = q === '' || name.includes(q);
        const show = catOk && bakuOk && qOk;
        card.hidden = !show;
        if (show) visible += 1;
      }
      if (countEl) {
        countEl.textContent = tpl.replace('{n}', String(visible)).replace('{total}', String(cards.length));
      }
      if (emptyEl) emptyEl.hidden = visible > 0;
    };

    bar.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const bakuToggle = target.closest<HTMLButtonElement>('[data-brand-baku]');
      if (bakuToggle) {
        bakuOnly = !bakuOnly;
        bakuToggle.setAttribute('aria-pressed', String(bakuOnly));
        applyFilter();
        return;
      }
      const button = target.closest<HTMLButtonElement>('button[data-filter]');
      if (!button) return;
      activeCategory = button.dataset.filter ?? '';
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      applyFilter();
    });

    searchInput?.addEventListener('input', applyFilter);
    clearBtn?.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      applyFilter();
      searchInput?.focus();
    });
    sortSelect?.addEventListener('change', () => {
      sortCards();
      applyFilter();
    });

    resetBtn?.addEventListener('click', () => {
      activeCategory = '';
      bakuOnly = false;
      if (searchInput) searchInput.value = '';
      if (sortSelect) sortSelect.value = 'featured';
      buttons.forEach((b, idx) => b.setAttribute('aria-pressed', String(idx === 0)));
      bakuBtn?.setAttribute('aria-pressed', 'false');
      sortCards();
      applyFilter();
    });
  }

  // Individual /brand/[brand] in-house category tabs
  document.querySelectorAll<HTMLElement>('[data-house-section]').forEach((sec) => {
    if (sec.dataset.bound === '1') return;
    sec.dataset.bound = '1';
    const filter = sec.querySelector<HTMLElement>('[data-house-filter]');
    const gridEl = sec.querySelector<HTMLElement>('.grid-products');
    if (!filter || !gridEl) return;
    const btns = [...filter.querySelectorAll<HTMLButtonElement>('button[data-house-cat]')];
    const cards = [...gridEl.querySelectorAll<HTMLElement>('.card')];
    filter.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-house-cat]');
      if (!btn) return;
      const cat = btn.dataset.houseCat ?? '';
      btns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      for (const c of cards) {
        c.hidden = cat !== '' && c.dataset.category !== cat;
      }
    });
  });
}

bindBrandDirectory();
document.addEventListener('astro:page-load', bindBrandDirectory);
