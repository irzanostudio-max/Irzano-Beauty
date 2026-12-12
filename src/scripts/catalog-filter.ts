import { pluralRu } from '../lib/plural';
import { matchesSearchQuery } from '../lib/search';

const PAGE_SIZE = 24;

interface Filters {
  category: string;
  brand: string;
  q: string;
  sort: string;
  baku: boolean;
  priced: boolean;
}

function plural(n: number, forms: string[], lang: string): string {
  if (lang === 'ru') return pluralRu(n, forms[0], forms[1], forms[2]);
  return n === 1 ? forms[0] : forms[1];
}

function readForm(f: HTMLFormElement): Filters {
  const data = new FormData(f);
  return {
    category: String(data.get('category') ?? ''),
    brand: String(data.get('brand') ?? ''),
    q: String(data.get('q') ?? '').trim(),
    sort: String(data.get('sort') ?? 'featured'),
    baku: data.get('baku') === '1',
    priced: data.get('priced') === '1',
  };
}

function writeUrl(filters: Filters, visibleLimit: number): void {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.brand) params.set('brand', filters.brand);
  if (filters.q) params.set('q', filters.q);
  if (filters.sort && filters.sort !== 'featured') params.set('sort', filters.sort);
  if (filters.baku) params.set('baku', '1');
  if (filters.priced) params.set('priced', '1');
  const query = params.toString();
  const nextUrl = query ? `${location.pathname}?${query}` : location.pathname;
  const prevState = (history.state && typeof history.state === 'object' ? history.state : {}) as Record<string, unknown>;
  history.replaceState({ ...prevState, limit: visibleLimit }, '', nextUrl);
  try {
    sessionStorage.setItem('irzano-last-catalog', nextUrl);
  } catch {
    // Ignore storage unavailability.
  }
}

function readUrl(f: HTMLFormElement): void {
  const params = new URLSearchParams(location.search);
  const set = (name: string, value: string | null) => {
    const field = f.elements.namedItem(name);
    if (!field || value === null) return;
    if (field instanceof RadioNodeList) field.value = value;
    else if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = value === '1';
    else if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = value;
  };
  ['category', 'brand', 'q', 'sort', 'baku', 'priced'].forEach((name) => set(name, params.get(name)));
}

function matches(card: HTMLElement, f: Filters): boolean {
  const d = card.dataset;
  if (f.category && d.category !== f.category) return false;
  if (f.brand && d.brand !== f.brand) return false;
  if (f.baku && d.baku !== '1') return false;
  if (f.priced && !d.price) return false;
  if (f.q && !matchesSearchQuery(d.search ?? '', f.q)) return false;
  return true;
}

function compare(sort: string): (a: HTMLElement, b: HTMLElement) => number {
  const price = (el: HTMLElement) => (el.dataset.price ? Number(el.dataset.price) : null);
  const order = (el: HTMLElement) => Number(el.dataset.order);
  const baku = (el: HTMLElement) => (el.dataset.baku === '1' ? 1 : 0);

  if (sort === 'featured') {
    return (a, b) => {
      const ba = baku(a);
      const bb = baku(b);
      if (ba !== bb) return bb - ba;
      const pa = price(a) !== null ? 1 : 0;
      const pb = price(b) !== null ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return order(a) - order(b);
    };
  }
  if (sort === 'new') return (a, b) => order(a) - order(b);

  const direction = sort === 'price-down' ? -1 : 1;
  return (a, b) => {
    const pa = price(a);
    const pb = price(b);
    if (pa === null && pb === null) return order(a) - order(b);
    if (pa === null) return 1;
    if (pb === null) return -1;
    return (pa - pb) * direction || order(a) - order(b);
  };
}

function initCatalog(): void {
  const form = document.querySelector<HTMLFormElement>('[data-filters]');
  const grid = document.querySelector<HTMLElement>('[data-grid]');
  if (!form || !grid || form.dataset.bound === '1') return;
  form.dataset.bound = '1';

  const countEl = document.querySelector<HTMLElement>('[data-count]');
  const none = document.querySelector<HTMLElement>('[data-none]');
  const pager = document.querySelector<HTMLElement>('[data-pager]');
  const loadMoreBtn = document.querySelector<HTMLButtonElement>('[data-load-more]');
  const scrollTopBtn = document.querySelector<HTMLButtonElement>('[data-scroll-top]');
  const searchInput = form.querySelector<HTMLInputElement>('[data-catalog-search]');
  const searchClearBtn = form.querySelector<HTMLButtonElement>('[data-search-clear]');
  const chipsWrap = document.querySelector<HTMLElement>('[data-active-chips]');

  const sheet = document.querySelector<HTMLDialogElement>('[data-filter-sheet]');
  const openFiltersBtn = document.querySelector<HTMLButtonElement>('[data-open-filters]');
  const closeFiltersBtn = document.querySelector<HTMLButtonElement>('[data-close-filters]');
  const applyFiltersBtn = document.querySelector<HTMLButtonElement>('[data-apply-filters]');
  const filterBadge = document.querySelector<HTMLElement>('[data-filter-badge]');

  const cards = [...grid.querySelectorAll<HTMLElement>('[data-card]')];
  cards.forEach((card, i) => (card.dataset.order = String(i)));

  const savedLimit = Number((history.state as { limit?: unknown } | null)?.limit);
  let visibleLimit = Number.isFinite(savedLimit) && savedLimit >= PAGE_SIZE ? savedLimit : PAGE_SIZE;
  let sheetOpener: HTMLElement | null = null;

  const lang = countEl?.dataset.lang ?? 'az';
  const forms = JSON.parse(countEl?.dataset.forms ?? '[]') as string[];

  const renderChips = (f: Filters) => {
    if (!chipsWrap) return;
    const chips: Array<{ label: string; clear: () => void }> = [];

    if (f.q) {
      chips.push({
        label: `“${f.q}”`,
        clear: () => {
          if (searchInput) searchInput.value = '';
        },
      });
    }
    if (f.category) {
      const checkedRadio = form.querySelector<HTMLInputElement>(`input[name="category"][value="${CSS.escape(f.category)}"]`);
      const text = checkedRadio?.nextElementSibling?.childNodes[0]?.textContent?.trim() ?? f.category;
      chips.push({
        label: text,
        clear: () => {
          const allRadio = form.querySelector<HTMLInputElement>('input[name="category"][value=""]');
          if (allRadio) allRadio.checked = true;
        },
      });
    }
    if (f.brand) {
      const sel = form.elements.namedItem('brand') as HTMLSelectElement | null;
      const text = sel?.selectedOptions[0]?.textContent ?? f.brand;
      chips.push({
        label: text,
        clear: () => {
          if (sel) sel.value = '';
        },
      });
    }
    if (f.baku) {
      chips.push({
        label: sheet?.dataset.bakuLabel ?? 'Bakıda',
        clear: () => {
          const cb = form.querySelector<HTMLInputElement>('input[name="baku"]');
          if (cb) cb.checked = false;
        },
      });
    }
    if (f.priced) {
      chips.push({
        label: sheet?.dataset.pricedLabel ?? 'Qiymətli',
        clear: () => {
          const cb = form.querySelector<HTMLInputElement>('input[name="priced"]');
          if (cb) cb.checked = false;
        },
      });
    }

    const filterCount = [f.category, f.brand, f.baku, f.priced].filter(Boolean).length;
    if (filterBadge) {
      filterBadge.hidden = filterCount === 0;
      filterBadge.textContent = String(filterCount);
    }

    chipsWrap.replaceChildren();
    chipsWrap.hidden = chips.length === 0;
    for (const c of chips) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'active-chip';
      btn.innerHTML = '';
      const txt = document.createElement('span');
      txt.textContent = c.label;
      const x = document.createElement('span');
      x.setAttribute('aria-hidden', 'true');
      x.textContent = '×';
      btn.append(txt, x);
      btn.setAttribute('aria-label', `${sheet?.dataset.clearLabel ?? 'Clear'}: ${c.label}`);
      btn.addEventListener('click', () => {
        c.clear();
        run(true);
      });
      chipsWrap.append(btn);
    }
    if (chips.length >= 2) {
      const clearAll = document.createElement('button');
      clearAll.type = 'button';
      clearAll.className = 'active-chip active-chip--clear';
      clearAll.textContent = sheet?.dataset.clearLabel ?? 'Təmizlə';
      clearAll.addEventListener('click', () => {
        form.reset();
        run(true);
      });
      chipsWrap.append(clearAll);
    }
  };

  const apply = () => {
    const filters = readForm(form);
    if (searchClearBtn) searchClearBtn.hidden = filters.q.length === 0;
    const sorted = [...cards].sort(compare(filters.sort));
    grid.append(...sorted);

    let matched = 0;
    for (const card of sorted) {
      const ok = matches(card, filters);
      if (ok) {
        matched += 1;
        const hide = matched > visibleLimit;
        card.hidden = hide;
        card.style.display = hide ? 'none' : '';
      } else {
        card.hidden = true;
        card.style.display = 'none';
      }
    }

    const word = plural(matched, forms, lang);
    if (countEl) {
      countEl.textContent = `${matched} ${word}`;
    }
    if (applyFiltersBtn) {
      const tpl = applyFiltersBtn.dataset.showTpl ?? '{n} məhsulu göstər';
      applyFiltersBtn.textContent = tpl.replace('{n}', String(matched)).replace('{word}', word);
    }
    if (none) none.hidden = matched > 0;

    renderChips(filters);

    const remaining = Math.max(0, matched - visibleLimit);
    if (pager && loadMoreBtn) {
      pager.hidden = matched === 0 || (remaining === 0 && matched <= PAGE_SIZE);
      loadMoreBtn.hidden = remaining === 0;
      if (remaining > 0) {
        const nextBatch = Math.min(PAGE_SIZE, remaining);
        loadMoreBtn.textContent =
          lang === 'ru'
            ? `Показать ещё ${nextBatch} (осталось ${remaining})`
            : lang === 'en'
              ? `Show ${nextBatch} more (${remaining} left)`
              : `Daha ${nextBatch} məhsul göstər (${remaining} qalıb)`;
      }
    }
    writeUrl(filters, visibleLimit);
  };

  const run = (resetPage = false) => {
    if (resetPage) visibleLimit = PAGE_SIZE;
    apply();
  };

  readUrl(form);

  openFiltersBtn?.addEventListener('click', () => {
    if (!sheet || sheet.open) return;
    sheetOpener = openFiltersBtn;
    sheet.showModal();
  });

  const closeSheet = () => {
    if (sheet?.open) sheet.close();
  };

  closeFiltersBtn?.addEventListener('click', closeSheet);
  applyFiltersBtn?.addEventListener('click', closeSheet);
  sheet?.addEventListener('click', (e) => {
    if (e.target === sheet) closeSheet();
  });
  sheet?.addEventListener('close', () => {
    if (sheetOpener && document.contains(sheetOpener)) {
      sheetOpener.focus();
    }
    sheetOpener = null;
  });

  form.addEventListener('input', () => run(true));
  form.addEventListener('change', (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
      run(true);
    }
  });
  form.addEventListener('submit', (event) => event.preventDefault());

  searchClearBtn?.addEventListener('click', () => {
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    run(true);
  });

  document.querySelectorAll('[data-reset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      form.reset();
      run(true);
    });
  });

  document.querySelector('[data-edit-search]')?.addEventListener('click', () => {
    searchInput?.focus();
    searchInput?.select();
  });

  loadMoreBtn?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    visibleLimit += PAGE_SIZE;
    run(false);
  });

  scrollTopBtn?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  run(false);
}

initCatalog();
document.addEventListener('astro:page-load', initCatalog);
