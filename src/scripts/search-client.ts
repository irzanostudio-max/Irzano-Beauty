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
  actives?: string;
}

const fold = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const dialog = document.querySelector<HTMLDialogElement>('#site-search');
const input = dialog?.querySelector<HTMLInputElement>('[data-search-input]');
const resultsEl = dialog?.querySelector<HTMLElement>('[data-search-results]');

let cache: SearchEntry[] | null = null;
let loading = false;
let searchLogTimer = 0;

async function ensureCatalog(): Promise<SearchEntry[]> {
  if (cache) return cache;
  if (loading) return [];
  loading = true;
  try {
    const res = await fetch('/basket-data.json');
    if (res.ok) cache = (await res.json()) as SearchEntry[];
  } catch {
    // Ignore transient network errors.
  } finally {
    loading = false;
  }
  return cache ?? [];
}

function priceText(item: SearchEntry, askLabel: string): string {
  if (item.priceMin === null) return askLabel;
  if (item.priceMax && item.priceMax > item.priceMin) return `${item.priceMin}–${item.priceMax} AZN`;
  return `${item.priceMin} AZN`;
}

function render(query: string): void {
  if (!dialog || !resultsEl || !cache) return;
  const base = dialog.dataset.productBase ?? '/product/';
  const askLabel = dialog.dataset.priceAsk ?? '';
  const bakuLabel = dialog.dataset.bakuLabel ?? 'Bakı';
  const emptyLabel = dialog.dataset.emptyLabel ?? '';
  const q = fold(query.trim());

  const matches = q
    ? cache.filter((it) => fold(`${it.brand} ${it.name} ${it.actives ?? ''}`).includes(q))
    : cache.filter((it) => it.priceMin !== null);

  matches.sort((a, b) => {
    if (a.inStockBaku !== b.inStockBaku) return a.inStockBaku ? -1 : 1;
    const pa = a.priceMin !== null ? 1 : 0;
    const pb = b.priceMin !== null ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return 0;
  });

  const top = matches.slice(0, 12);
  resultsEl.replaceChildren();
  if (!top.length) {
    const p = document.createElement('p');
    p.className = 'search-dialog__empty';
    p.textContent = emptyLabel;
    resultsEl.append(p);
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
    name.textContent = it.name;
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
    resultsEl.append(a);
  }
}

async function openSearch(): Promise<void> {
  if (!dialog) return;
  if (!dialog.open) dialog.showModal();
  input?.focus();
  await ensureCatalog();
  render(input?.value ?? '');
}

document.addEventListener('click', (e) => {
  const t = e.target as Element;
  if (t.closest('[data-search-open]')) {
    void openSearch();
  } else if (t.closest('[data-search-close]') || e.target === dialog) {
    dialog?.close();
  }
});

document.addEventListener('keydown', (e) => {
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
  render(val);
  window.clearTimeout(searchLogTimer);
  if (val.trim().length >= 3) {
    searchLogTimer = window.setTimeout(() => {
      trackEvent('search_query', { meta: { q: val.trim().slice(0, 60) }, fbqEvent: 'Search' });
    }, 650);
  }
});
