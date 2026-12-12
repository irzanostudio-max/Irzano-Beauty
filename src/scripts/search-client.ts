import { formatRange, priceRange } from '../lib/price';
import { foldSearch, matchesSearchQuery } from '../lib/search';
import { trackEvent } from './analytics-client';

interface SearchEntry {
  id: string;
  brand: string;
  name: string;
  priceMin: number | null;
  priceMax: number | null;
  slug: string;
  thumb: string | null;
  inStockBaku: boolean;
  shortSpec?: string;
  searchText?: string;
}

const dialog = document.querySelector<HTMLDialogElement>('#site-search');
const input = dialog?.querySelector<HTMLInputElement>('[data-search-input]');
const resultsEl = dialog?.querySelector<HTMLElement>('[data-search-results]');
const dialogForm = dialog?.querySelector<HTMLFormElement>('[data-search-dialog-form]');

let cache: SearchEntry[] | null = null;
let loadingPromise: Promise<SearchEntry[] | null> | null = null;
let lastOpener: HTMLElement | null = null;
let searchLogTimer = 0;

async function ensureCatalog(force = false): Promise<SearchEntry[] | null> {
  if (cache && !force) return cache;
  if (loadingPromise && !force) return loadingPromise;
  loadingPromise = (async () => {
    try {
      const res = await fetch('/basket-data.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      cache = (await res.json()) as SearchEntry[];
      return cache;
    } catch {
      return null;
    } finally {
      loadingPromise = null;
    }
  })();
  return loadingPromise;
}

function priceText(item: SearchEntry, askLabel: string): string {
  return formatRange(priceRange({ priceMin: item.priceMin, priceMax: item.priceMax })) ?? askLabel;
}

function filterEntries(list: readonly SearchEntry[], query: string): SearchEntry[] {
  const clean = query.trim();
  const matches = clean
    ? list.filter((it) => {
        const hay = it.searchText || foldSearch(`${it.brand} ${it.name} ${it.shortSpec ?? ''}`);
        return matchesSearchQuery(hay, clean);
      })
    : list.filter((it) => it.priceMin !== null);

  return [...matches].sort((a, b) => {
    if (a.inStockBaku !== b.inStockBaku) return a.inStockBaku ? -1 : 1;
    const pa = a.priceMin !== null ? 1 : 0;
    const pb = b.priceMin !== null ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return 0;
  });
}

function renderHitNodes(
  container: HTMLElement,
  list: readonly SearchEntry[],
  query: string,
  maxItems: number,
): void {
  const base = dialog?.dataset.productBase ?? '/product/';
  const catalogUrl = dialog?.dataset.catalogUrl ?? '/catalog';
  const askLabel = dialog?.dataset.priceAsk ?? '';
  const bakuLabel = dialog?.dataset.bakuLabel ?? 'Bakı';
  const emptyLabel = dialog?.dataset.emptyLabel ?? '';
  const allLabel = dialog?.dataset.allLabel ?? '';

  const matches = filterEntries(list, query);
  const top = matches.slice(0, maxItems);
  container.replaceChildren();

  if (!top.length) {
    const emptyWrap = document.createElement('div');
    emptyWrap.className = 'search-dialog__empty';
    const p = document.createElement('p');
    p.textContent = emptyLabel;
    emptyWrap.append(p);
    container.append(emptyWrap);
    return;
  }

  for (const it of top) {
    const a = document.createElement('a');
    a.className = 'search-hit';
    a.href = `${base}${it.slug}`;

    if (it.thumb) {
      const img = document.createElement('img');
      img.className = 'search-hit__img';
      img.src = it.thumb;
      img.alt = '';
      img.width = 52;
      img.height = 65;
      a.append(img);
    } else {
      const ph = document.createElement('span');
      ph.className = 'search-hit__img';
      a.append(ph);
    }

    const meta = document.createElement('div');
    meta.className = 'search-hit__meta';
    const brand = document.createElement('span');
    brand.className = 'search-hit__brand';
    brand.textContent = it.brand;
    const name = document.createElement('span');
    name.className = 'search-hit__name';
    name.textContent = it.shortSpec ? `${it.name} · ${it.shortSpec}` : it.name;
    meta.append(brand, name);
    a.append(meta);

    const right = document.createElement('div');
    right.className = 'search-hit__right';
    const price = document.createElement('span');
    price.className = 'num';
    price.textContent = priceText(it, askLabel);
    right.append(price);
    if (it.inStockBaku) {
      const tag = document.createElement('span');
      tag.className = 'search-hit__baku';
      tag.textContent = bakuLabel;
      right.append(tag);
    }
    a.append(right);
    container.append(a);
  }

  if (query.trim() && matches.length > maxItems && allLabel) {
    const more = document.createElement('a');
    more.className = 'search-hit-all';
    more.href = `${catalogUrl}?q=${encodeURIComponent(query.trim())}`;
    more.textContent = `${allLabel} (${matches.length})`;
    container.append(more);
  }
}

function renderError(container: HTMLElement, onRetry: () => void): void {
  const errLabel = dialog?.dataset.errorLabel ?? 'Load error';
  const retryLabel = dialog?.dataset.retryLabel ?? 'Retry';
  const box = document.createElement('div');
  box.className = 'search-dialog__empty';
  const msg = document.createElement('p');
  msg.textContent = errLabel;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn--soft btn--small';
  btn.textContent = retryLabel;
  btn.addEventListener('click', onRetry);
  box.append(msg, btn);
  container.replaceChildren(box);
}

async function renderModal(query: string, force = false): Promise<void> {
  if (!resultsEl) return;
  const list = await ensureCatalog(force);
  if (!list) {
    renderError(resultsEl, () => void renderModal(input?.value ?? '', true));
    return;
  }
  renderHitNodes(resultsEl, list, query, 12);
}

async function openSearch(opener?: HTMLElement | null): Promise<void> {
  if (!dialog) return;
  lastOpener = opener ?? (document.activeElement as HTMLElement | null);
  if (!dialog.open) dialog.showModal();
  input?.focus();
  await renderModal(input?.value ?? '');
}

dialog?.addEventListener('close', () => {
  if (lastOpener && document.contains(lastOpener)) {
    lastOpener.focus();
  }
  lastOpener = null;
});

dialogForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = input?.value.trim() ?? '';
  const catalogUrl = dialog?.dataset.catalogUrl ?? '/catalog';
  if (q) {
    window.location.href = `${catalogUrl}?q=${encodeURIComponent(q)}`;
  }
});

document.addEventListener('click', (e) => {
  const t = e.target as Element;
  const opener = t.closest<HTMLElement>('[data-search-open]');
  if (opener) {
    void openSearch(opener);
    return;
  }
  if (t.closest('[data-search-close]') || e.target === dialog) {
    dialog?.close();
    return;
  }
  // Close mobile menu when clicking outside
  const openMenu = document.querySelector<HTMLDetailsElement>('[data-mobile-menu][open]');
  if (openMenu && !openMenu.contains(t)) {
    openMenu.removeAttribute('open');
  }
  // Close inline search suggestions when clicking outside
  document.querySelectorAll<HTMLElement>('[data-inline-search]').forEach((wrap) => {
    if (!wrap.contains(t)) {
      const drop = wrap.querySelector<HTMLElement>('[data-inline-results]');
      if (drop) drop.hidden = true;
    }
  });
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const openMenu = document.querySelector<HTMLDetailsElement>('[data-mobile-menu][open]');
    if (openMenu) {
      openMenu.removeAttribute('open');
      openMenu.querySelector<HTMLElement>('summary')?.focus();
      return;
    }
    document.querySelectorAll<HTMLElement>('[data-inline-results]').forEach((drop) => {
      drop.hidden = true;
    });
  }
  const active = document.activeElement;
  const typing =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    void openSearch();
  } else if (!typing && e.key === '/' && !dialog?.open) {
    e.preventDefault();
    void openSearch();
  }
});

input?.addEventListener('input', () => {
  const val = input.value;
  void renderModal(val);
  window.clearTimeout(searchLogTimer);
  if (val.trim().length >= 3) {
    searchLogTimer = window.setTimeout(() => {
      trackEvent('search_query', { meta: { q: val.trim().slice(0, 60) }, fbqEvent: 'Search' });
    }, 650);
  }
});

/* ---------- Inline Home / Top Search Suggestions ---------- */
function bindInlineSearch(): void {
  document.querySelectorAll<HTMLElement>('[data-inline-search]').forEach((wrap) => {
    if (wrap.dataset.bound === '1') return;
    wrap.dataset.bound = '1';
    const inp = wrap.querySelector<HTMLInputElement>('[data-inline-input]');
    const drop = wrap.querySelector<HTMLElement>('[data-inline-results]');
    const clearBtn = wrap.querySelector<HTMLButtonElement>('[data-inline-clear]');
    if (!inp || !drop) return;

    const syncClear = () => {
      if (clearBtn) clearBtn.hidden = inp.value.length === 0;
    };

    const showSuggestions = async (force = false) => {
      const q = inp.value.trim();
      syncClear();
      if (q.length < 2) {
        drop.hidden = true;
        drop.replaceChildren();
        return;
      }
      const list = await ensureCatalog(force);
      if (!list) {
        drop.hidden = false;
        renderError(drop, () => void showSuggestions(true));
        return;
      }
      renderHitNodes(drop, list, q, 6);
      drop.hidden = false;
    };

    inp.addEventListener('input', () => void showSuggestions());
    inp.addEventListener('focus', () => {
      if (inp.value.trim().length >= 2) void showSuggestions();
    });
    clearBtn?.addEventListener('click', () => {
      inp.value = '';
      syncClear();
      drop.hidden = true;
      drop.replaceChildren();
      inp.focus();
    });
    syncClear();
  });
}

bindInlineSearch();
document.addEventListener('astro:page-load', bindInlineSearch);
