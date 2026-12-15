import { toast } from './toast';
import { actions } from '../i18n/actions';
import { pluralRu } from '../lib/plural';
import { matchesSearchQuery } from '../lib/search';

const PAGE_SIZE = 24;

interface Filters {
  category: string;
  brand: string;
  goal: string;
  active: string;
  delivery: string;
  minPrice: string;
  maxPrice: string;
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
    goal: String(data.get('goal') ?? ''),
    active: String(data.get('active') ?? ''),
    delivery: String(data.get('delivery') ?? ''),
    minPrice: String(data.get('minPrice') ?? '').trim(),
    maxPrice: String(data.get('maxPrice') ?? '').trim(),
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
  if (filters.goal) params.set('goal', filters.goal);
  if (filters.active) params.set('active', filters.active);
  if (filters.delivery) params.set('delivery', filters.delivery);
  if (filters.minPrice) params.set('minPrice', filters.minPrice);
  if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);
  if (filters.q) params.set('q', filters.q);
  if (filters.sort && filters.sort !== 'featured') params.set('sort', filters.sort);
  if (filters.baku) params.set('baku', '1');
  if (filters.priced) params.set('priced', '1');
  const query = params.toString();
  const nextUrl = query ? `${location.pathname}?${query}` : location.pathname;
  const prevState = (history.state && typeof history.state === 'object' ? history.state : {}) as Record<string, unknown>;
  history.replaceState({ ...prevState, limit: visibleLimit }, '', nextUrl);
  document.querySelectorAll<HTMLAnchorElement>('.site-header .lang a').forEach((link) => {
    link.search = query;
  });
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
  ['category', 'brand', 'goal', 'active', 'delivery', 'minPrice', 'maxPrice', 'q', 'sort', 'baku', 'priced'].forEach((name) =>
    set(name, params.get(name)),
  );
}

function matches(card: HTMLElement, f: Filters): boolean {
  const d = card.dataset;
  if (f.category && d.category !== f.category) return false;
  if (f.brand && d.brand !== f.brand) return false;
  if (f.baku && d.baku !== '1') return false;
  if (f.priced && !d.price) return false;
  if (f.delivery && d.delivery !== f.delivery) return false;
  if (f.goal && !(d.goals ?? '').split(',').includes(f.goal)) return false;
  if (f.active && !(d.actives ?? '').split(',').includes(f.active)) return false;

  const minP = f.minPrice !== '' ? Number(f.minPrice) : null;
  const maxP = f.maxPrice !== '' ? Number(f.maxPrice) : null;
  const cardPrice = d.price ? Number(d.price) : null;
  if (minP !== null && Number.isFinite(minP) && (cardPrice === null || cardPrice < minP)) return false;
  if (maxP !== null && Number.isFinite(maxP) && (cardPrice === null || cardPrice > maxP)) return false;

  if (f.q && !matchesSearchQuery(d.search ?? '', f.q)) return false;
  return true;
}

function compare(sort: string): (a: HTMLElement, b: HTMLElement) => number {
  const price = (el: HTMLElement) => (el.dataset.price ? Number(el.dataset.price) : null);
  const order = (el: HTMLElement) => Number(el.dataset.order);
  const baku = (el: HTMLElement) => (el.dataset.baku === '1' ? 1 : 0);
  const rating = (el: HTMLElement) => (el.dataset.rating ? Number(el.dataset.rating) : 0);
  const ratingCount = (el: HTMLElement) => (el.dataset.ratingCount ? Number(el.dataset.ratingCount) : 0);

  const featuredCmp = (a: HTMLElement, b: HTMLElement) => {
    const ba = baku(a);
    const bb = baku(b);
    if (ba !== bb) return bb - ba;
    const pa = price(a) !== null ? 1 : 0;
    const pb = price(b) !== null ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return order(a) - order(b);
  };

  if (sort === 'featured') return featuredCmp;
  if (sort === 'new') return (a, b) => order(a) - order(b);
  if (sort === 'rating') {
    return (a, b) => rating(b) - rating(a) || ratingCount(b) - ratingCount(a) || featuredCmp(a, b);
  }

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
  const brandSearchInput = form.querySelector<HTMLInputElement>('[data-brand-search]');
  const brandSelect = form.querySelector<HTMLSelectElement>('[data-brand-select]');
  const minInput = form.querySelector<HTMLInputElement>('input[name="minPrice"]');
  const maxInput = form.querySelector<HTMLInputElement>('input[name="maxPrice"]');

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
  const feedback = actions(lang === 'en' || lang === 'ru' ? lang : 'az');
  const forms = JSON.parse(countEl?.dataset.forms ?? '[]') as string[];

  const syncPresetStates = (f: Filters) => {
    form.querySelectorAll<HTMLButtonElement>('[data-price-preset]').forEach((btn) => {
      const pMin = btn.dataset.min ?? '';
      const pMax = btn.dataset.max ?? '';
      const active = f.minPrice === pMin && f.maxPrice === pMax && (pMin !== '' || pMax !== '');
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  };

  const radioLabel = (name: string, val: string): string => {
    const checkedRadio = form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${CSS.escape(val)}"]`);
    return checkedRadio?.nextElementSibling?.childNodes[0]?.textContent?.trim() ?? val;
  };

  const resetRadio = (name: string) => {
    const allRadio = form.querySelector<HTMLInputElement>(`input[name="${name}"][value=""]`);
    if (allRadio) allRadio.checked = true;
  };

  const renderChips = (f: Filters) => {
    if (!chipsWrap) return;
    const chips: Array<{ label: string; clear: () => void }> = [];

    if (f.q) {
      chips.push({ label: `“${f.q}”`, clear: () => { if (searchInput) searchInput.value = ''; } });
    }
    if (f.category) {
      chips.push({ label: radioLabel('category', f.category), clear: () => resetRadio('category') });
    }
    if (f.goal) {
      chips.push({ label: radioLabel('goal', f.goal), clear: () => resetRadio('goal') });
    }
    if (f.active) {
      chips.push({ label: radioLabel('active', f.active), clear: () => resetRadio('active') });
    }
    if (f.delivery) {
      chips.push({ label: radioLabel('delivery', f.delivery), clear: () => resetRadio('delivery') });
    }
    if (f.minPrice || f.maxPrice) {
      const lbl = `${f.minPrice || '0'}–${f.maxPrice || '∞'} ₼`;
      chips.push({
        label: lbl,
        clear: () => {
          if (minInput) minInput.value = '';
          if (maxInput) maxInput.value = '';
        },
      });
    }
    if (f.brand) {
      const sel = form.elements.namedItem('brand') as HTMLSelectElement | null;
      const text = sel?.selectedOptions[0]?.textContent?.replace(/\s*\(\d+\)$/, '') ?? f.brand;
      chips.push({ label: text, clear: () => { if (sel) sel.value = ''; } });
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

    const filterCount = [
      f.category,
      f.brand,
      f.goal,
      f.active,
      f.delivery,
      f.minPrice || f.maxPrice,
      f.baku,
      f.priced,
    ].filter(Boolean).length;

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
        resetBrandFilter();
        run(true);
      });
      chipsWrap.append(clearAll);
    }
  };

  const resetBrandFilter = () => {
    if (brandSearchInput) brandSearchInput.value = '';
    if (brandSelect) {
      for (const opt of brandSelect.options) opt.hidden = false;
    }
  };

  brandSearchInput?.addEventListener('input', () => {
    if (!brandSelect) return;
    const term = brandSearchInput.value.trim().toLowerCase();
    for (const opt of brandSelect.options) {
      if (!opt.value) { opt.hidden = false; continue; }
      const hay = opt.dataset.brandName ?? opt.textContent?.toLowerCase() ?? '';
      opt.hidden = Boolean(term) && !hay.includes(term);
    }
  });

  form.querySelectorAll<HTMLButtonElement>('[data-price-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pMin = btn.dataset.min ?? '';
      const pMax = btn.dataset.max ?? '';
      const same = (minInput?.value ?? '') === pMin && (maxInput?.value ?? '') === pMax;
      if (minInput) minInput.value = same ? '' : pMin;
      if (maxInput) maxInput.value = same ? '' : pMax;
      run(true);
    });
  });

  form.addEventListener('reset', () => {
    toast(feedback.reset, { type: 'success' });
    setTimeout(resetBrandFilter, 0);
  });

  let lastSort = '';
  let sortedCards: HTMLElement[] = [...cards];
  const apply = () => {
    const filters = readForm(form);
    if (searchClearBtn) searchClearBtn.hidden = filters.q.length === 0;
    syncPresetStates(filters);
    if (filters.sort !== lastSort) {
      lastSort = filters.sort;
      sortedCards = [...cards].sort(compare(filters.sort));
      const frag = document.createDocumentFragment();
      for (const c of sortedCards) frag.append(c);
      grid.append(frag);
    }

    let matched = 0;
    for (const card of sortedCards) {
      const ok = matches(card, filters);
      if (ok) {
        matched += 1;
        const hide = matched > visibleLimit;
        if (card.hidden !== hide) {
          card.hidden = hide;
          card.style.display = hide ? 'none' : '';
        }
      } else if (!card.hidden) {
        card.hidden = true;
        card.style.display = 'none';
      }
    }

    const word = plural(matched, forms, lang);
    if (countEl) countEl.textContent = `${matched} ${word}`;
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

  const serverMode = form.dataset.mode === 'server';
  const pageSize = Number(form.dataset.pageSize) || PAGE_SIZE;
  let requestToken = 0;
  const errorBox = document.querySelector<HTMLElement>('[data-page-error]');
  let retryAppend = false;
  let activeRequest: AbortController | undefined;
  const seededOffset = Number(form.dataset.nextOffset);
  let loaded = Number.isFinite(seededOffset) && seededOffset > 0 ? seededOffset : cards.length;
  let serverTotal = Number(form.dataset.total) || 0;

  const buildQuery = (filters: Filters, offset: number, limit: number): string => {
    const params = new URLSearchParams();
    if (filters.category) params.set('category', filters.category);
    if (filters.brand) params.set('brand', filters.brand);
    if (filters.goal) params.set('goal', filters.goal);
    if (filters.active) params.set('active', filters.active);
    if (filters.delivery) params.set('delivery', filters.delivery);
    if (filters.minPrice) params.set('minPrice', filters.minPrice);
    if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);
    if (filters.q) params.set('q', filters.q);
    if (filters.sort && filters.sort !== 'featured') params.set('sort', filters.sort);
    if (filters.baku) params.set('baku', '1');
    if (filters.priced) params.set('priced', '1');
    params.set('lang', lang);
    params.set('offset', String(offset));
    params.set('limit', String(limit));
    return params.toString();
  };

  const renderServerChrome = (filters: Filters, matched: number): void => {
    syncPresetStates(filters);
    const word = plural(matched, forms, lang);
    if (countEl) countEl.textContent = `${matched} ${word}`;
    if (applyFiltersBtn) {
      const tpl = applyFiltersBtn.dataset.showTpl ?? '{n} məhsulu göstər';
      applyFiltersBtn.textContent = tpl.replace('{n}', String(matched)).replace('{word}', word);
    }
    if (none) none.hidden = matched > 0;
    renderChips(filters);

    const remaining = Math.max(0, matched - loaded);
    if (pager && loadMoreBtn) {
      pager.hidden = matched === 0 || (remaining === 0 && matched <= pageSize);
      loadMoreBtn.hidden = remaining === 0;
      if (remaining > 0) {
        const nextBatch = Math.min(pageSize, remaining);
        loadMoreBtn.textContent =
          lang === 'ru'
            ? `Показать ещё ${nextBatch} (осталось ${remaining})`
            : lang === 'en'
              ? `Show ${nextBatch} more (${remaining} left)`
              : `Daha ${nextBatch} məhsul göstər (${remaining} qalıb)`;
      }
    }
    writeUrl(filters, loaded);
  };

  const fetchPage = async (append: boolean): Promise<void> => {
    const filters = readForm(form);
    if (searchClearBtn) searchClearBtn.hidden = filters.q.length === 0;

    const offset = append ? loaded : 0;
    const token = ++requestToken;
    activeRequest = new AbortController();
    grid.setAttribute('aria-busy', 'true');

    try {
      const res = await fetch(`/api/catalog-cards?${buildQuery(filters, offset, pageSize)}`, {
        headers: { Accept: 'text/html' },
        signal: activeRequest.signal,
      });
      if (!res.ok) throw new Error(`catalog-cards ${res.status}`);
      const html = await res.text();
      if (token !== requestToken) return;

      const holder = document.createElement('div');
      holder.innerHTML = html;
      const wrapper = holder.querySelector<HTMLElement>('[data-cards]');
      if (!wrapper) throw new Error('Missing catalogue fragment');
      const fresh = [...wrapper.children] as HTMLElement[];
      grid.hidden = false;

      const nextOffset = Number(wrapper?.dataset.nextOffset);
      if (append) {
        grid.append(...fresh);
        loaded = Number.isFinite(nextOffset) ? nextOffset : loaded + fresh.length;
      } else {
        grid.replaceChildren(...fresh);
        loaded = Number.isFinite(nextOffset) ? nextOffset : fresh.length;
      }
      serverTotal = Number(wrapper?.dataset.total) || 0;
      renderServerChrome(filters, serverTotal);
    } catch {
      if (token !== requestToken) return;
      toast(feedback.error, {type:'error',action:{
        label: document.querySelector('[data-page-retry]')?.textContent?.trim() || feedback.reset,
        run: () => run(!append),
      }});
      retryAppend = append;
      if (errorBox) errorBox.hidden = false;
      if (!append) {
        grid.hidden = true;
        if (countEl) countEl.textContent = '—';
        if (none) none.hidden = true;
        if (pager) pager.hidden = true;
      }
    } finally {
      if (token === requestToken) {
        grid.removeAttribute('aria-busy');
        if (loadMoreBtn) loadMoreBtn.disabled = false;
      }
    }
  };

  let debounce: ReturnType<typeof setTimeout> | undefined;
  let serverPrimed = false;

  const run = (resetPage = false) => {
    if (serverMode) {
      if (!serverPrimed) {
        serverPrimed = true;
        renderServerChrome(readForm(form), serverTotal);
        return;
      }
      clearTimeout(debounce);
      ++requestToken;
      activeRequest?.abort();
      if (errorBox) errorBox.hidden = true;
      if (loadMoreBtn) loadMoreBtn.disabled = true;
      const append = !resetPage;
      debounce = setTimeout(() => void fetchPage(append), resetPage ? 180 : 0);
      return;
    }
    if (resetPage) visibleLimit = PAGE_SIZE;
    apply();
  };

  document.querySelector('[data-page-retry]')?.addEventListener('click', () => run(!retryAppend));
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

  let inputDebounce = 0;
  form.addEventListener('input', (event) => {
    if (event.target === searchInput || event.target === minInput || event.target === maxInput) {
      window.clearTimeout(inputDebounce);
      inputDebounce = window.setTimeout(() => run(true), 140);
    }
  });
  form.addEventListener('change', (e) => {
    const target = e.target;
    if (target instanceof HTMLSelectElement && target.name === 'sort') {
      toast(target.selectedOptions[0].text, {type:'info'});
    }
    if (
      target !== searchInput &&
      target !== brandSearchInput &&
      (target instanceof HTMLInputElement || target instanceof HTMLSelectElement)
    ) {
      run(true);
    }
  });
  form.addEventListener('submit', (event) => event.preventDefault());

  searchClearBtn?.addEventListener('click', () => {
    toast(feedback.cleared, { type: 'info' });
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
