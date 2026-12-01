import { pluralRu } from '../lib/plural';

// Client-side filtering of the pre-rendered catalogue. Without script every product stays visible.

const form = document.querySelector<HTMLFormElement>('[data-filters]');
const grid = document.querySelector<HTMLElement>('[data-grid]');
const countEl = document.querySelector<HTMLElement>('[data-count]');
const none = document.querySelector<HTMLElement>('[data-none]');

interface Filters {
  category: string;
  brand: string;
  q: string;
  sort: string;
  baku: boolean;
  priced: boolean;
}

const fold = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ö/g, 'o').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');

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
    sort: String(data.get('sort') ?? 'new'),
    baku: data.get('baku') === '1',
    priced: data.get('priced') === '1',
  };
}

function writeUrl(filters: Filters): void {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.brand) params.set('brand', filters.brand);
  if (filters.q) params.set('q', filters.q);
  if (filters.sort !== 'new') params.set('sort', filters.sort);
  if (filters.baku) params.set('baku', '1');
  if (filters.priced) params.set('priced', '1');
  const query = params.toString();
  history.replaceState(null, '', query ? `?${query}` : location.pathname);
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
  if (f.q && !fold(d.search ?? '').includes(fold(f.q))) return false;
  return true;
}

function compare(sort: string): (a: HTMLElement, b: HTMLElement) => number {
  const price = (el: HTMLElement) => (el.dataset.price ? Number(el.dataset.price) : null);
  const order = (el: HTMLElement) => Number(el.dataset.order);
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

function apply(f: HTMLFormElement, g: HTMLElement, cards: HTMLElement[]): void {
  const filters = readForm(f);
  let shown = 0;
  for (const card of cards) {
    const visible = matches(card, filters);
    card.hidden = !visible;
    if (visible) shown += 1;
  }
  g.append(...[...cards].sort(compare(filters.sort)));
  if (countEl) {
    const forms = JSON.parse(countEl.dataset.forms ?? '[]') as string[];
    countEl.textContent = `${shown} ${plural(shown, forms, countEl.dataset.lang ?? 'az')}`;
  }
  if (none) none.hidden = shown > 0;
  writeUrl(filters);
}

if (form && grid) {
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-card]')];
  cards.forEach((card, i) => (card.dataset.order = String(i)));
  const run = () => apply(form, grid, cards);
  readUrl(form);
  form.addEventListener('input', run);
  form.addEventListener('change', run);
  form.addEventListener('submit', (event) => event.preventDefault());
  document.querySelector('[data-reset]')?.addEventListener('click', () => {
    form.reset();
    run();
  });
  run();
}
