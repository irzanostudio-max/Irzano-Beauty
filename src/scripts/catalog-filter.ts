import { toast } from './toast';
import { openDialog, closeDialog } from './dialog';
import { actions } from '../i18n/actions';
import { pluralRu } from '../lib/plural';
import { matchesSearchQuery, scoreSearchMatch, suggestSearchTerms } from '../lib/search';

const PAGE_SIZE = 24;
const BASKET_KEY = 'irzano-basket-v1';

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

function matches(card: HTMLElement, f: Filters, skipDim?: keyof Filters): boolean {
  const d = card.dataset;
  if (skipDim !== 'category' && f.category && d.category !== f.category) return false;
  if (skipDim !== 'brand' && f.brand && d.brand !== f.brand) return false;
  if (skipDim !== 'baku' && f.baku && d.baku !== '1') return false;
  if (skipDim !== 'priced' && f.priced && !d.price) return false;
  if (skipDim !== 'delivery' && f.delivery && d.delivery !== f.delivery) return false;
  if (skipDim !== 'goal' && f.goal && !(d.goals ?? '').split(',').includes(f.goal)) return false;
  if (skipDim !== 'active' && f.active && !(d.actives ?? '').split(',').includes(f.active)) return false;

  if (skipDim !== 'minPrice') {
    const minP = f.minPrice !== '' ? Number(f.minPrice) : null;
    const maxP = f.maxPrice !== '' ? Number(f.maxPrice) : null;
    const cardPrice = d.price ? Number(d.price) : null;
    if (minP !== null && Number.isFinite(minP) && (cardPrice === null || cardPrice < minP)) return false;
    if (maxP !== null && Number.isFinite(maxP) && (cardPrice === null || cardPrice > maxP)) return false;
  }

  if (f.q && !matchesSearchQuery(d.search ?? '', f.q)) return false;
  return true;
}

function compare(sort: string, query = ''): (a: HTMLElement, b: HTMLElement) => number {
  const price = (el: HTMLElement) => (el.dataset.price ? Number(el.dataset.price) : null);
  const order = (el: HTMLElement) => Number(el.dataset.order);
  const baku = (el: HTMLElement) => (el.dataset.baku === '1' ? 1 : 0);
  const studio = (el: HTMLElement) => (el.dataset.studio === '1' ? 1 : 0);
  const rating = (el: HTMLElement) => (el.dataset.rating ? Number(el.dataset.rating) : 0);
  const ratingCount = (el: HTMLElement) => (el.dataset.ratingCount ? Number(el.dataset.ratingCount) : 0);

  const featuredCmp = (a: HTMLElement, b: HTMLElement) => {
    const ba = baku(a);
    const bb = baku(b);
    if (ba !== bb) return bb - ba;
    const pa = price(a) !== null ? 1 : 0;
    const pb = price(b) !== null ? 1 : 0;
    if (pa !== pb) return pb - pa;
    const sa = studio(a);
    const sb = studio(b);
    if (sa !== sb) return sb - sa;
    return order(a) - order(b);
  };

  if (sort === 'featured') {
    const cleanQ = query.trim();
    if (!cleanQ) return featuredCmp;
    return (a, b) => {
      const ra = scoreSearchMatch(
        { brand: a.dataset.brand ?? '', name: a.dataset.title ?? '', actives: a.dataset.actives ?? '', studio: studio(a) === 1, baku: baku(a) === 1 },
        cleanQ,
      );
      const rb = scoreSearchMatch(
        { brand: b.dataset.brand ?? '', name: b.dataset.title ?? '', actives: b.dataset.actives ?? '', studio: studio(b) === 1, baku: baku(b) === 1 },
        cleanQ,
      );
      if (ra !== rb) return rb - ra;
      return featuredCmp(a, b);
    };
  }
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

function initCustomsHud(cards: readonly HTMLElement[]): void {
  const hud = document.querySelector<HTMLElement>('[data-customs-hud]');
  if (!hud) return;
  const statusEl = hud.querySelector<HTMLElement>('[data-customs-status]');
  const barEl = hud.querySelector<HTMLElement>('[data-customs-bar]');
  if (!statusEl || !barEl) return;

  const limitUsd = Number(hud.dataset.limitUsd) || 300;
  const usdAzn = Number(hud.dataset.usdAzn) || 1.7;
  const lang = hud.dataset.lang ?? 'az';

  const cardPriceMap = new Map<string, { price: number; baku: boolean }>();
  for (const c of cards) {
    const id = c.dataset.id;
    const p = c.dataset.price ? Number(c.dataset.price) : 0;
    if (id && Number.isFinite(p) && p > 0) {
      cardPriceMap.set(id, { price: p, baku: c.dataset.baku === '1' });
    }
  }

  const formatStatus = (usedUsd: number): { text: string; over: boolean } => {
    const rem = Math.max(0, Math.round(limitUsd - usedUsd));
    if (usedUsd > limitUsd) {
      const over = Math.round(usedUsd - limitUsd);
      return {
        over: true,
        text:
          lang === 'ru'
            ? `Лимит +${over} USD превышен`
            : lang === 'en'
              ? `Over by +${over} USD · split parcel`
              : `+${over} USD limit aşılır · hissəli göndəriş`,
      };
    }
    return {
      over: false,
      text:
        lang === 'ru'
          ? `осталось ${rem} / ${limitUsd} USD`
          : lang === 'en'
            ? `${rem} / ${limitUsd} USD left`
            : `${rem} / ${limitUsd} USD qalıb`,
    };
  };

  const renderHud = (detail?: { lines?: Array<{ id?: string; qty?: number; selected?: boolean }>; items?: Map<string, { priceMin?: number | null; inStockBaku?: boolean }> }) => {
    let lines: Array<{ id?: string; qty?: number; selected?: boolean }> = detail?.lines ?? [];
    if (!detail?.lines) {
      try {
        const raw = JSON.parse(localStorage.getItem(BASKET_KEY) ?? '[]');
        if (Array.isArray(raw)) lines = raw;
      } catch {
        lines = [];
      }
    }

    let euAzn = 0;
    for (const ln of lines) {
      if (ln.selected === false || !ln.id) continue;
      const qty = Math.max(1, Number(ln.qty) || 1);
      const itemInfo = detail?.items?.get(ln.id);
      if (itemInfo) {
        if (!itemInfo.inStockBaku && itemInfo.priceMin) euAzn += itemInfo.priceMin * qty;
      } else {
        const fallback = cardPriceMap.get(ln.id);
        if (fallback && !fallback.baku) euAzn += fallback.price * qty;
      }
    }

    const usedUsd = euAzn / usdAzn;
    const ratio = Math.min(1, Math.max(0, usedUsd / limitUsd));
    const formatted = formatStatus(usedUsd);
    statusEl.textContent = formatted.text;
    statusEl.dataset.over = formatted.over ? '1' : '0';
    barEl.style.transform = `scaleX(${ratio.toFixed(3)})`;
  };

  window.addEventListener('irzano:basket-ready', (ev) => renderHud((ev as CustomEvent).detail));
  window.addEventListener('irzano:basket-update', (ev) => renderHud((ev as CustomEvent).detail));
  window.addEventListener('storage', (ev) => {
    if (ev.key === BASKET_KEY || ev.key === null) renderHud();
  });
  renderHud();
}

function initCatalog(): void {
  const form = document.querySelector<HTMLFormElement>('[data-filters]');
  const grid = document.querySelector<HTMLElement>('[data-grid]');
  if (!form || !grid || form.dataset.bound === '1') return;
  form.dataset.bound = '1';

  const countEl = document.querySelector<HTMLElement>('[data-count]');
  const none = document.querySelector<HTMLElement>('[data-none]');
  const didYouMeanEl = document.querySelector<HTMLElement>('[data-didyoumean]');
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

  const asideHost = document.querySelector<HTMLElement>('[data-aside-host]');
  const filterPanel = document.querySelector<HTMLElement>('[data-filter-panel]');
  const dialogSlot = document.querySelector<HTMLElement>('[data-dialog-slot]');
  const sheet = document.querySelector<HTMLDialogElement>('[data-filter-sheet]');
  const openFiltersBtn = document.querySelector<HTMLButtonElement>('[data-open-filters]');
  const closeFiltersBtn = document.querySelector<HTMLButtonElement>('[data-close-filters]');
  const applyFiltersBtn = document.querySelector<HTMLButtonElement>('[data-apply-filters]');
  const filterBadge = document.querySelector<HTMLElement>('[data-filter-badge]');
  const sideBadge = document.querySelector<HTMLElement>('[data-filter-badge-side]');
  const sideResetBtn = document.querySelector<HTMLButtonElement>('[data-filter-panel] [data-reset]');

  const cards = [...grid.querySelectorAll<HTMLElement>('[data-card]')];
  cards.forEach((card, i) => (card.dataset.order = String(i)));

  let vocab: string[] = [];
  try {
    const parsed = JSON.parse(form.dataset.vocab ?? '[]');
    if (Array.isArray(parsed)) vocab = parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    vocab = [];
  }

  initCustomsHud(cards);

  const savedLimit = Number((history.state as { limit?: unknown } | null)?.limit);
  let visibleLimit = Number.isFinite(savedLimit) && savedLimit >= PAGE_SIZE ? savedLimit : PAGE_SIZE;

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

  const syncRibbon = (f: Filters) => {
    form.querySelectorAll<HTMLButtonElement>('[data-ribbon-cat]').forEach((btn) => {
      const cat = btn.dataset.ribbonCat ?? '';
      btn.setAttribute('aria-pressed', f.category === cat ? 'true' : 'false');
    });
    form.querySelector<HTMLButtonElement>('[data-ribbon-baku]')?.setAttribute('aria-pressed', f.baku ? 'true' : 'false');
    form.querySelector<HTMLButtonElement>('[data-ribbon-priced]')?.setAttribute('aria-pressed', f.priced ? 'true' : 'false');

    const mast = document.querySelector<HTMLElement>('[data-catalog-mast]');
    if (mast) {
      mast.classList.toggle('catalog-mast--baku', f.baku);
      const eyebrow = mast.querySelector<HTMLElement>('[data-mast-eyebrow]');
      const title = mast.querySelector<HTMLElement>('[data-mast-title]');
      const lead = mast.querySelector<HTMLElement>('[data-mast-lead]');
      if (eyebrow) eyebrow.textContent = (f.baku ? mast.dataset.bakuEyebrow : mast.dataset.defaultEyebrow) ?? '';
      if (title) title.textContent = (f.baku ? mast.dataset.bakuTitle : mast.dataset.defaultTitle) ?? '';
      if (lead) lead.textContent = (f.baku ? mast.dataset.bakuLead : mast.dataset.defaultLead) ?? '';
    }
  };

  const openActiveAccordions = (f: Filters) => {
    const openMap: Record<string, boolean> = {
      category: true,
      goal: true,
      active: Boolean(f.active),
      price: Boolean(f.minPrice || f.maxPrice),
      delivery: Boolean(f.delivery),
      brand: Boolean(f.brand),
    };
    form.querySelectorAll<HTMLDetailsElement>('[data-acc]').forEach((acc) => {
      const key = acc.dataset.acc ?? '';
      if (openMap[key]) acc.open = true;
    });
  };

  const radioLabel = (name: string, val: string): string => {
    const checkedRadio = form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${CSS.escape(val)}"]`);
    return checkedRadio?.nextElementSibling?.firstElementChild?.textContent?.trim() ?? val;
  };

  const resetRadio = (name: string) => {
    const allRadio = form.querySelector<HTMLInputElement>(`input[name="${name}"][value=""]`);
    if (allRadio) allRadio.checked = true;
  };

  const renderChips = (f: Filters) => {
    const clearLabel = form.dataset.clearLabel ?? 'Təmizlə';
    const bakuLabel = form.dataset.bakuLabel ?? 'Bakıda';
    const pricedLabel = form.dataset.pricedLabel ?? 'Qiymətli';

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
    if (sideBadge) {
      sideBadge.hidden = filterCount === 0;
      sideBadge.textContent = String(filterCount);
    }
    if (sideResetBtn) {
      sideResetBtn.hidden = filterCount === 0 && !f.q;
    }

    if (!chipsWrap) return;
    const chips: Array<{ label: string; clear: () => void }> = [];

    if (f.q) chips.push({ label: `“${f.q}”`, clear: () => { if (searchInput) searchInput.value = ''; } });
    if (f.category) chips.push({ label: radioLabel('category', f.category), clear: () => resetRadio('category') });
    if (f.goal) chips.push({ label: radioLabel('goal', f.goal), clear: () => resetRadio('goal') });
    if (f.active) chips.push({ label: radioLabel('active', f.active), clear: () => resetRadio('active') });
    if (f.delivery) chips.push({ label: radioLabel('delivery', f.delivery), clear: () => resetRadio('delivery') });
    if (f.minPrice || f.maxPrice) {
      chips.push({
        label: `${f.minPrice || '0'}–${f.maxPrice || '∞'} ₼`,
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
        label: bakuLabel,
        clear: () => {
          const cb = form.querySelector<HTMLInputElement>('input[name="baku"]');
          if (cb) cb.checked = false;
        },
      });
    }
    if (f.priced) {
      chips.push({
        label: pricedLabel,
        clear: () => {
          const cb = form.querySelector<HTMLInputElement>('input[name="priced"]');
          if (cb) cb.checked = false;
        },
      });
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
      btn.setAttribute('aria-label', `${clearLabel}: ${c.label}`);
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
      clearAll.textContent = clearLabel;
      clearAll.addEventListener('click', () => {
        form.reset();
        resetBrandFilter();
        run(true);
      });
      chipsWrap.append(clearAll);
    }
  };

  /** Computes live dynamic cross-facet counts across every filter dimension. */
  const updateDynamicCounts = (f: Filters) => {
    const dims: Array<{ dim: 'category' | 'goal' | 'active' | 'delivery' | 'baku' | 'priced'; items: HTMLElement[] }> = [
      { dim: 'category', items: [...form.querySelectorAll<HTMLElement>('[data-facet-item="category"]')] },
      { dim: 'goal', items: [...form.querySelectorAll<HTMLElement>('[data-facet-item="goal"]')] },
      { dim: 'active', items: [...form.querySelectorAll<HTMLElement>('[data-facet-item="active"]')] },
      { dim: 'delivery', items: [...form.querySelectorAll<HTMLElement>('[data-facet-item="delivery"]')] },
      { dim: 'baku', items: [...form.querySelectorAll<HTMLElement>('[data-facet-item="baku"]')] },
      { dim: 'priced', items: [...form.querySelectorAll<HTMLElement>('[data-facet-item="priced"]')] },
    ];

    const ribbonCounts = new Map<string, number>();

    for (const { dim, items } of dims) {
      if (items.length === 0) continue;
      const baseMatches = cards.filter((c) => matches(c, f, dim));
      const tally = new Map<string, number>();
      for (const c of baseMatches) {
        const d = c.dataset;
        if (dim === 'category' && d.category) tally.set(d.category, (tally.get(d.category) ?? 0) + 1);
        else if (dim === 'delivery' && d.delivery) tally.set(d.delivery, (tally.get(d.delivery) ?? 0) + 1);
        else if (dim === 'baku' && d.baku === '1') tally.set('1', (tally.get('1') ?? 0) + 1);
        else if (dim === 'priced' && d.price) tally.set('1', (tally.get('1') ?? 0) + 1);
        else if (dim === 'goal' && d.goals) {
          for (const g of d.goals.split(',')) if (g) tally.set(g, (tally.get(g) ?? 0) + 1);
        } else if (dim === 'active' && d.actives) {
          for (const a of d.actives.split(',')) if (a) tally.set(a, (tally.get(a) ?? 0) + 1);
        }
      }

      if (dim === 'category') {
        ribbonCounts.set('', baseMatches.length);
        for (const [k, v] of tally.entries()) ribbonCounts.set(k, v);
      }
      if (dim === 'baku') {
        const bakuRibbonNum = form.querySelector<HTMLElement>('[data-ribbon-baku] .num');
        if (bakuRibbonNum) bakuRibbonNum.textContent = String(tally.get('1') ?? 0);
      }

      for (const el of items) {
        const val = el.dataset.facetVal ?? '';
        const count = val === '' ? baseMatches.length : (tally.get(val) ?? 0);
        const numEl = el.querySelector<HTMLElement>('[data-facet-count]');
        if (numEl) numEl.textContent = String(count);
        const checked = el.querySelector<HTMLInputElement>('input')?.checked ?? false;
        el.dataset.empty = count === 0 && val !== '' && !checked ? '1' : '0';
      }
    }

    form.querySelectorAll<HTMLButtonElement>('[data-ribbon-cat]').forEach((btn) => {
      const cat = btn.dataset.ribbonCat ?? '';
      const count = cat === '' ? (ribbonCounts.get('') ?? 0) : (ribbonCounts.get(cat) ?? 0);
      const numEl = btn.querySelector<HTMLElement>('[data-ribbon-count]');
      if (numEl) numEl.textContent = String(count);
      btn.dataset.empty = count === 0 && cat !== '' ? '1' : '0';
    });
  };

  const renderDidYouMean = (f: Filters, matched: number) => {
    if (!didYouMeanEl) return;
    if (matched > 0 || f.q.length < 3) {
      didYouMeanEl.hidden = true;
      didYouMeanEl.replaceChildren();
      return;
    }
    const suggestions = suggestSearchTerms(f.q, vocab, 4);
    if (suggestions.length === 0) {
      didYouMeanEl.hidden = true;
      didYouMeanEl.replaceChildren();
      return;
    }
    const label = document.createElement('span');
    label.textContent = didYouMeanEl.dataset.label ?? 'Did you mean:';
    const nodes: HTMLElement[] = [label];
    for (const term of suggestions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'catalog__suggest-chip';
      btn.textContent = term;
      btn.addEventListener('click', () => {
        if (searchInput) {
          searchInput.value = term;
          searchInput.focus();
        }
        run(true);
      });
      nodes.push(btn);
    }
    didYouMeanEl.replaceChildren(...nodes);
    didYouMeanEl.hidden = false;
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

  form.querySelectorAll<HTMLButtonElement>('[data-ribbon-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetCat = btn.dataset.ribbonCat ?? '';
      const radio = form.querySelector<HTMLInputElement>(`input[name="category"][value="${CSS.escape(targetCat)}"]`);
      if (radio) {
        radio.checked = true;
        run(true);
      }
    });
  });
  form.querySelector<HTMLButtonElement>('[data-ribbon-baku]')?.addEventListener('click', () => {
    const cb = form.querySelector<HTMLInputElement>('input[name="baku"]');
    if (cb) {
      cb.checked = !cb.checked;
      run(true);
    }
  });
  form.querySelector<HTMLButtonElement>('[data-ribbon-priced]')?.addEventListener('click', () => {
    const cb = form.querySelector<HTMLInputElement>('input[name="priced"]');
    if (cb) {
      cb.checked = !cb.checked;
      run(true);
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

  let lastSortKey = '';
  let sortedCards: HTMLElement[] = [...cards];
  const apply = () => {
    const filters = readForm(form);
    if (searchClearBtn) searchClearBtn.hidden = filters.q.length === 0;
    syncPresetStates(filters);
    syncRibbon(filters);

    const sortKey = `${filters.sort}|${filters.q.toLowerCase()}`;
    if (sortKey !== lastSortKey) {
      lastSortKey = sortKey;
      sortedCards = [...cards].sort(compare(filters.sort, filters.q));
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
    updateDynamicCounts(filters);
    renderDidYouMean(filters, matched);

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
    syncRibbon(filters);
    const word = plural(matched, forms, lang);
    if (countEl) countEl.textContent = `${matched} ${word}`;
    if (applyFiltersBtn) {
      const tpl = applyFiltersBtn.dataset.showTpl ?? '{n} məhsulu göstər';
      applyFiltersBtn.textContent = tpl.replace('{n}', String(matched)).replace('{word}', word);
    }
    if (none) none.hidden = matched > 0;
    renderChips(filters);
    renderDidYouMean(filters, matched);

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
    } catch (err) {
      if (token !== requestToken) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      toast(feedback.error, {
        type: 'error',
        action: {
          label: document.querySelector('[data-page-retry]')?.textContent?.trim() || feedback.reset,
          run: () => run(!append),
        },
      });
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

  let navRestored = false;
  let lastClickedProductId = '';
  let savedNav: { url: string; limit: number; scrollY: number; productId: string } | null = null;
  const NAV_STORAGE_KEY = 'irzano-catalog-nav';

  const focusSavedCard = (productId: string) => {
    if (!productId) return;
    const cardLink = grid.querySelector<HTMLElement>(
      `[data-card][data-id="${CSS.escape(productId)}"] a[data-morph]`,
    );
    if (cardLink) {
      try { cardLink.focus({ preventScroll: true }); } catch { cardLink.focus(); }
    }
  };

  const saveNavState = (productId = '') => {
    try {
      const lim = serverMode ? Math.max(loaded, freshLimit()) : visibleLimit;
      const snapshot = {
        url: location.pathname + location.search, limit: lim, scrollY: window.scrollY, productId,
      };
      history.replaceState({ ...history.state, catalogReturn: snapshot }, '');
      sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage unavailability.
    }
  };
  const freshLimit = () => Math.max(pageSize, loaded);

  const readNavEntryType = () => {
    const entries = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    return entries[0]?.type ?? 'navigate';
  };

  // Detect product -> Back return
  try {
    const rawNav = sessionStorage.getItem(NAV_STORAGE_KEY);
    const entry = history.state?.catalogReturn;
    const parsedNav = entry ?? (rawNav ? (JSON.parse(rawNav) as { url?: string; limit?: number; scrollY?: number; productId?: string }) : null);
    const isBack = Boolean(entry?.productId) || readNavEntryType() === 'back_forward' || document.referrer.includes('/product/');
    if (isBack && parsedNav && parsedNav.url === location.pathname + location.search) {
      savedNav = {
        url: parsedNav.url,
        limit: Number(parsedNav.limit) || pageSize,
        scrollY: Number(parsedNav.scrollY) || 0,
        productId: parsedNav.productId ?? '',
      };
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      if (!serverMode && savedNav.limit > visibleLimit) visibleLimit = savedNav.limit;
    }
  } catch {
    savedNav = null;
  }

  let userScrolledOrInteracted = false;
  const markInteracted = () => { userScrolledOrInteracted = true; };
  window.addEventListener('wheel', markInteracted, { passive: true, once: true });
  window.addEventListener('touchstart', markInteracted, { passive: true, once: true });
  window.addEventListener('pointerdown', markInteracted, { passive: true, once: true });

  const restoreScrollAndFocus = () => {
    if (navRestored || !savedNav) return;
    navRestored = true;
    const targetY = savedNav.scrollY;
    const targetId = savedNav.productId;
    document.querySelectorAll<HTMLElement>('.catalog [data-reveal], .catalog [data-reveal-group], [data-card]').forEach((el) => {
      el.classList.add('is-in');
    });
    const applyRestore = () => {
      if (userScrolledOrInteracted) return;
      window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
      focusSavedCard(targetId);
    };
    applyRestore();
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => requestAnimationFrame(applyRestore));
    }
    if (document.readyState !== 'complete') {
      window.addEventListener('load', () => requestAnimationFrame(applyRestore), { once: true });
    }
  };

  grid.addEventListener('click', (e) => {
    const t = e.target as Element;
    const link = t.closest<HTMLElement>('a[href*="/product/"], [data-quick-view]');
    const card = link?.closest<HTMLElement>('[data-card]');
    if (link && card) {
      lastClickedProductId = card.dataset.id ?? '';
      saveNavState(lastClickedProductId);
    }
  });
  window.addEventListener('pagehide', () => saveNavState(lastClickedProductId || savedNav?.productId || ''));
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted || !lastClickedProductId) return;
    requestAnimationFrame(() => focusSavedCard(lastClickedProductId));
  });

  let debounce: ReturnType<typeof setTimeout> | undefined;
  let serverPrimed = false;

  const run = (resetPage = false) => {
    if (serverMode) {
      if (!serverPrimed) {
        serverPrimed = true;
        if (savedNav && savedNav.limit > loaded) {
          void (async () => {
            try {
              const filters = readForm(form);
              const res = await fetch(`/api/catalog-cards?${buildQuery(filters, 0, savedNav!.limit)}`, {
                headers: { Accept: 'text/html' },
              });
              if (res.ok) {
                const holder = document.createElement('div');
                holder.innerHTML = await res.text();
                const wrapper = holder.querySelector<HTMLElement>('[data-cards]');
                if (wrapper) {
                  const fresh = [...wrapper.children] as HTMLElement[];
                  grid.replaceChildren(...fresh);
                  loaded = fresh.length;
                  serverTotal = Number(wrapper.dataset.total) || serverTotal;
                }
              }
            } catch { /* fall back gracefully */ }
            renderServerChrome(readForm(form), serverTotal);
            restoreScrollAndFocus();
          })();
          return;
        }
        renderServerChrome(readForm(form), serverTotal);
        if (savedNav) requestAnimationFrame(restoreScrollAndFocus);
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
    if (savedNav && !resetPage) requestAnimationFrame(restoreScrollAndFocus);
  };

  document.querySelector('[data-page-retry]')?.addEventListener('click', () => run(!retryAppend));
  readUrl(form);
  openActiveAccordions(readForm(form));

  openFiltersBtn?.addEventListener('click', () => {
    if (!sheet || sheet.open) return;
    if (filterPanel && dialogSlot) dialogSlot.append(filterPanel);
    openDialog(sheet, {
      trigger: openFiltersBtn,
      exitMs: 180,
      onAfterClose: () => {
        if (filterPanel && asideHost) asideHost.append(filterPanel);
      },
    });
  });

  const closeSheet = () => {
    closeDialog(sheet);
  };

  closeFiltersBtn?.addEventListener('click', closeSheet);
  applyFiltersBtn?.addEventListener('click', closeSheet);
  sheet?.addEventListener('click', (e) => {
    if (e.target === sheet) closeSheet();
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
      toast(target.selectedOptions[0].text, { type: 'info' });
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

  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target as HTMLElement | null)?.isContentEditable) return;
    if (!searchInput || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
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
