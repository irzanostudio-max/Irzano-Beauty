import { toast } from './toast';
import { actions } from '../i18n/actions';
import { formatRange, priceRange } from '../lib/price';
import { foldSearch, matchesSearchQuery } from '../lib/search';
import { catalogFeed } from './catalog-feed';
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

interface SearchBrand {
  key: string;
  slug: string;
  name: string;
  count: number;
  searchText: string;
}

interface SearchGuide {
  id: string;
  slug: string;
  title: string;
  summary: Record<'az' | 'ru' | 'en', string>;
  searchText: string;
}

interface SearchMeta {
  brands: SearchBrand[];
  guides: SearchGuide[];
}

interface SearchConfig {
  lang: 'az' | 'ru' | 'en';
  productBase: string;
  brandBase: string;
  guideBase: string;
  catalogUrl: string;
  priceAsk: string;
  bakuLabel: string;
  emptyLabel: string;
  allLabel: string;
  errorLabel: string;
  retryLabel: string;
  quickTitle: string;
  recentTitle: string;
  groupBrands: string;
  groupProducts: string;
  groupGuides: string;
  inBakuChip: string;
  chips: Array<{ label: string; query: string }>;
}

const RECENT_KEY = 'irzano-recent-v1';

const getDialog = () => document.querySelector<HTMLDialogElement>('#site-search');
const getInput = () => getDialog()?.querySelector<HTMLInputElement>('[data-search-input]') ?? null;
const getResultsEl = () => getDialog()?.querySelector<HTMLElement>('[data-search-results]') ?? null;

function readConfig(): SearchConfig {
  const dlg = getDialog();
  const raw = dlg?.querySelector('#search-discovery-config')?.textContent ?? '{}';
  try {
    const parsed = JSON.parse(raw) as Partial<SearchConfig>;
    return {
      lang: parsed.lang ?? 'az',
      productBase: parsed.productBase ?? dlg?.dataset.productBase ?? '/product/',
      brandBase: parsed.brandBase ?? '/brand/',
      guideBase: parsed.guideBase ?? '/guide/',
      catalogUrl: parsed.catalogUrl ?? dlg?.dataset.catalogUrl ?? '/catalog',
      priceAsk: parsed.priceAsk ?? dlg?.dataset.priceAsk ?? '',
      bakuLabel: parsed.bakuLabel ?? dlg?.dataset.bakuLabel ?? 'Bakı',
      emptyLabel: parsed.emptyLabel ?? dlg?.dataset.emptyLabel ?? '',
      allLabel: parsed.allLabel ?? dlg?.dataset.allLabel ?? '',
      errorLabel: parsed.errorLabel ?? dlg?.dataset.errorLabel ?? 'Load error',
      retryLabel: parsed.retryLabel ?? dlg?.dataset.retryLabel ?? 'Retry',
      quickTitle: parsed.quickTitle ?? '',
      recentTitle: parsed.recentTitle ?? '',
      groupBrands: parsed.groupBrands ?? '',
      groupProducts: parsed.groupProducts ?? '',
      groupGuides: parsed.groupGuides ?? '',
      inBakuChip: parsed.inBakuChip ?? '',
      chips: Array.isArray(parsed.chips) ? parsed.chips : [],
    };
  } catch {
    return {
      lang: 'az',
      productBase: '/product/',
      brandBase: '/brand/',
      guideBase: '/guide/',
      catalogUrl: '/catalog',
      priceAsk: '',
      bakuLabel: 'Bakı',
      emptyLabel: '',
      allLabel: '',
      errorLabel: 'Load error',
      retryLabel: 'Retry',
      quickTitle: '',
      recentTitle: '',
      groupBrands: '',
      groupProducts: '',
      groupGuides: '',
      inBakuChip: '',
      chips: [],
    };
  }
}

let cache: SearchEntry[] | null = null;
let metaCache: SearchMeta | null = null;
let loadingPromise: Promise<SearchEntry[] | null> | null = null;
let metaPromise: Promise<SearchMeta | null> | null = null;
let lastOpener: HTMLElement | null = null;
let searchLogTimer = 0;

async function ensureCatalog(force = false): Promise<SearchEntry[] | null> {
  if (cache && !force) return cache;
  if (loadingPromise && !force) return loadingPromise;
  loadingPromise = (async () => {
    try {
      cache = await catalogFeed();
      return cache;
    } catch {
      return null;
    } finally {
      loadingPromise = null;
    }
  })();
  return loadingPromise;
}

async function ensureMeta(force = false): Promise<SearchMeta | null> {
  if (metaCache && !force) return metaCache;
  if (metaPromise && !force) return metaPromise;
  metaPromise = (async () => {
    try {
      const res = await fetch('/search-meta.json');
      if (!res.ok) return null;
      metaCache = (await res.json()) as SearchMeta;
      return metaCache;
    } catch {
      return null;
    } finally {
      metaPromise = null;
    }
  })();
  return metaPromise;
}

function readRecentIds(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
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

function createHitNode(it: SearchEntry, cfg: SearchConfig): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'search-hit';
  a.href = `${cfg.productBase}${it.slug}`;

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
  price.textContent = priceText(it, cfg.priceAsk);
  right.append(price);
  if (it.inStockBaku) {
    const tag = document.createElement('span');
    tag.className = 'search-hit__baku';
    tag.textContent = cfg.bakuLabel;
    right.append(tag);
  }
  a.append(right);
  return a;
}

function renderHitNodes(
  container: HTMLElement,
  list: readonly SearchEntry[],
  query: string,
  maxItems: number,
  meta: SearchMeta | null = null,
  isModal = false,
): void {
  const cfg = readConfig();
  const clean = query.trim();
  container.replaceChildren();

  // Zero-state discovery inside modal
  if (isModal && !clean) {
    if (cfg.chips.length > 0) {
      const quickSec = document.createElement('section');
      quickSec.className = 'search-group';
      const h = document.createElement('h3');
      h.className = 'search-group__title';
      h.textContent = cfg.quickTitle;
      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'search-chips';

      for (const chip of cfg.chips) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-chip';
        btn.textContent = chip.label;
        btn.addEventListener('click', () => {
          const inp = getInput();
          if (inp) {
            inp.value = chip.query;
            inp.focus();
          }
          void renderModal(chip.query);
        });
        chipsWrap.append(btn);
      }

      if (cfg.inBakuChip) {
        const bakuLink = document.createElement('a');
        bakuLink.className = 'search-chip search-chip--accent';
        bakuLink.href = `${cfg.catalogUrl}?baku=1`;
        bakuLink.textContent = cfg.inBakuChip;
        chipsWrap.append(bakuLink);
      }
      quickSec.append(h, chipsWrap);
      container.append(quickSec);
    }

    const byId = new Map(list.map((p) => [p.id, p]));
    const recentItems = readRecentIds()
      .map((id) => byId.get(id))
      .filter((p): p is SearchEntry => Boolean(p))
      .slice(0, 6);

    if (recentItems.length > 0) {
      const recSec = document.createElement('section');
      recSec.className = 'search-group';
      const h = document.createElement('h3');
      h.className = 'search-group__title';
      h.textContent = cfg.recentTitle;
      recSec.append(h);
      for (const it of recentItems) recSec.append(createHitNode(it, cfg));
      container.append(recSec);
    } else {
      const featured = filterEntries(list, '').slice(0, 6);
      if (featured.length > 0) {
        const featSec = document.createElement('section');
        featSec.className = 'search-group';
        const h = document.createElement('h3');
        h.className = 'search-group__title';
        h.textContent = cfg.groupProducts;
        featSec.append(h);
        for (const it of featured) featSec.append(createHitNode(it, cfg));
        container.append(featSec);
      }
    }
    return;
  }

  const matchedBrands =
    isModal && clean && meta
      ? meta.brands.filter((b) => matchesSearchQuery(b.searchText, clean)).slice(0, 4)
      : [];
  const matches = filterEntries(list, clean);
  const top = matches.slice(0, maxItems);
  const matchedGuides =
    isModal && clean && meta
      ? meta.guides.filter((g) => matchesSearchQuery(g.searchText, clean)).slice(0, 3)
      : [];

  if (!matchedBrands.length && !top.length && !matchedGuides.length) {
    const emptyWrap = document.createElement('div');
    emptyWrap.className = 'search-dialog__empty';
    const p = document.createElement('p');
    p.textContent = cfg.emptyLabel;
    emptyWrap.append(p);
    container.append(emptyWrap);
    return;
  }

  if (matchedBrands.length > 0) {
    const brandSec = document.createElement('section');
    brandSec.className = 'search-group';
    const h = document.createElement('h3');
    h.className = 'search-group__title';
    h.textContent = cfg.groupBrands;
    const row = document.createElement('div');
    row.className = 'search-chips';
    for (const b of matchedBrands) {
      const a = document.createElement('a');
      a.className = 'search-chip';
      a.href = `${cfg.brandBase}${b.slug}`;
      a.textContent = `${b.name} (${b.count})`;
      row.append(a);
    }
    brandSec.append(h, row);
    container.append(brandSec);
  }

  if (top.length > 0) {
    const prodSec = document.createElement('section');
    prodSec.className = 'search-group';
    if (isModal && clean) {
      const h = document.createElement('h3');
      h.className = 'search-group__title';
      h.textContent = cfg.groupProducts;
      prodSec.append(h);
    }
    for (const it of top) prodSec.append(createHitNode(it, cfg));
    if (clean && matches.length > maxItems && cfg.allLabel) {
      const more = document.createElement('a');
      more.className = 'search-hit-all';
      more.href = `${cfg.catalogUrl}?q=${encodeURIComponent(clean)}`;
      more.textContent = `${cfg.allLabel} (${matches.length})`;
      prodSec.append(more);
    }
    container.append(prodSec);
  }

  if (matchedGuides.length > 0) {
    const guideSec = document.createElement('section');
    guideSec.className = 'search-group';
    const h = document.createElement('h3');
    h.className = 'search-group__title';
    h.textContent = cfg.groupGuides;
    guideSec.append(h);
    for (const g of matchedGuides) {
      const a = document.createElement('a');
      a.className = 'search-hit search-hit--guide';
      a.href = `${cfg.guideBase}${g.slug}`;
      const tag = document.createElement('span');
      tag.className = 'search-hit__baku';
      tag.textContent = cfg.groupGuides;
      const metaBox = document.createElement('div');
      metaBox.className = 'search-hit__meta';
      const title = document.createElement('span');
      title.className = 'search-hit__name';
      title.textContent = g.title;
      const sub = document.createElement('span');
      sub.className = 'search-hit__brand';
      sub.textContent = (g.summary[cfg.lang] || g.summary.az || '').slice(0, 90);
      metaBox.append(title, sub);
      a.append(tag, metaBox);
      guideSec.append(a);
    }
    container.append(guideSec);
  }
}

function renderError(container: HTMLElement, onRetry: () => void): void {
  const cfg = readConfig();
  toast(cfg.errorLabel, { type: 'error' });
  const box = document.createElement('div');
  box.className = 'search-dialog__empty';
  const msg = document.createElement('p');
  msg.textContent = cfg.errorLabel;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn--soft btn--small';
  btn.textContent = cfg.retryLabel;
  btn.addEventListener('click', onRetry);
  box.append(msg, btn);
  container.replaceChildren(box);
}

async function renderModal(query: string, force = false): Promise<void> {
  const resultsEl = getResultsEl();
  if (!resultsEl) return;
  const [list, meta] = await Promise.all([ensureCatalog(force), ensureMeta(force)]);
  if (!list) {
    renderError(resultsEl, () => void renderModal(getInput()?.value ?? '', true));
    return;
  }
  renderHitNodes(resultsEl, list, query, 8, meta, true);
}

async function openSearch(opener?: HTMLElement | null): Promise<void> {
  const dialog = getDialog();
  if (!dialog) return;
  lastOpener = opener ?? (document.activeElement as HTMLElement | null);
  if (!dialog.open) dialog.showModal();
  const input = getInput();
  input?.focus();
  await renderModal(input?.value ?? '');
}

document.addEventListener('click', (e) => {
  const t = e.target as Element;
  const opener = t.closest<HTMLElement>('[data-search-open]');
  if (opener) {
    void openSearch(opener);
    return;
  }
  const dialog = getDialog();
  if (t.closest('[data-search-close]') || e.target === dialog) {
    dialog?.close();
    return;
  }
  const openMenu = document.querySelector<HTMLDetailsElement>('[data-mobile-menu][open]');
  if (openMenu && !openMenu.contains(t)) {
    openMenu.removeAttribute('open');
  }
  document.querySelectorAll<HTMLElement>('[data-inline-search]').forEach((wrap) => {
    if (!wrap.contains(t)) {
      const drop = wrap.querySelector<HTMLElement>('[data-inline-results]');
      if (drop) drop.hidden = true;
    }
  });
});

document.addEventListener('keydown', (e) => {
  const dialog = getDialog();
  if (e.key === 'Escape') {
    if (dialog?.open) {
      e.preventDefault();
      dialog.close();
      return;
    }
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

function bindSearchDialog(): void {
  const dialog = getDialog();
  if (!dialog || dialog.dataset.bound === '1') return;
  dialog.dataset.bound = '1';

  dialog.addEventListener('close', () => {
    if (lastOpener && document.contains(lastOpener)) {
      lastOpener.focus();
    }
    lastOpener = null;
  });

  const dialogForm = getDialog()?.querySelector<HTMLFormElement>('[data-search-dialog-form]');
  dialogForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = getInput()?.value.trim() ?? '';
    const cfg = readConfig();
    if (q) {
      window.location.href = `${cfg.catalogUrl}?q=${encodeURIComponent(q)}`;
    }
  });

  const input = getInput();
  input?.addEventListener('input', () => {
    const val = input.value;
    void renderModal(val);
    window.clearTimeout(searchLogTimer);
    if (val.trim().length >= 3) {
      searchLogTimer = window.setTimeout(() => {
        trackEvent('search_query', { meta: { length: Math.min(60, val.trim().length) }, fbqEvent: 'Search' });
      }, 650);
    }
  });
}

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
      if (q !== inp.value.trim()) return;
      if (!list) {
        drop.hidden = false;
        renderError(drop, () => void showSuggestions(true));
        return;
      }
      renderHitNodes(drop, list, q, 6, null, false);
      drop.hidden = false;
    };

    inp.addEventListener('input', () => void showSuggestions());
    inp.addEventListener('focus', () => {
      if (inp.value.trim().length >= 2) void showSuggestions();
    });
    clearBtn?.addEventListener('click', () => {
      const lang = document.documentElement.lang;
      toast(actions(lang === 'ru' || lang === 'en' ? lang : 'az').cleared, { type: 'info' });
      inp.value = '';
      syncClear();
      drop.hidden = true;
      drop.replaceChildren();
      inp.focus();
    });
    syncClear();
  });
}

function initSearch(): void {
  bindSearchDialog();
  bindInlineSearch();
}

initSearch();
document.addEventListener('astro:page-load', initSearch);
