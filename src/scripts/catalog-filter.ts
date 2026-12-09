import { pluralRu } from '../lib/plural';

// Client-side filtering + progressive pagination for the catalogue.

const PAGE_SIZE = 24;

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
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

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

function writeUrl(filters: Filters): void {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.brand) params.set('brand', filters.brand);
  if (filters.q) params.set('q', filters.q);
  if (filters.sort && filters.sort !== 'featured') params.set('sort', filters.sort);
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
  const drawer = document.querySelector<HTMLDetailsElement>('[data-filter-drawer]');
  const cards = [...grid.querySelectorAll<HTMLElement>('[data-card]')];
  cards.forEach((card, i) => (card.dataset.order = String(i)));

  let visibleLimit = PAGE_SIZE;

  const syncMobileDrawer = () => {
    if (!drawer) return;
    if (window.matchMedia('(max-width: 760px)').matches) {
      const f = readForm(form);
      const hasSecondary = Boolean(f.brand || f.baku || f.priced || (f.sort && f.sort !== 'featured'));
      if (!hasSecondary) drawer.removeAttribute('open');
    } else {
      drawer.setAttribute('open', '');
    }
  };

  const apply = () => {
    const filters = readForm(form);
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

    if (countEl) {
      const forms = JSON.parse(countEl.dataset.forms ?? '[]') as string[];
      countEl.textContent = `${matched} ${plural(matched, forms, countEl.dataset.lang ?? 'az')}`;
    }
    if (none) none.hidden = matched > 0;

    const remaining = Math.max(0, matched - visibleLimit);
    if (pager && loadMoreBtn) {
      pager.hidden = matched === 0 || (remaining === 0 && matched <= PAGE_SIZE);
      loadMoreBtn.hidden = remaining === 0;
      if (remaining > 0) {
        const lang = countEl?.dataset.lang ?? 'az';
        const nextBatch = Math.min(PAGE_SIZE, remaining);
        loadMoreBtn.textContent =
          lang === 'ru'
            ? `Показать ещё ${nextBatch} (осталось ${remaining})`
            : lang === 'en'
              ? `Show ${nextBatch} more (${remaining} left)`
              : `Daha ${nextBatch} məhsul göstər (${remaining} qalıb)`;
      }
    }
    writeUrl(filters);
  };

  const run = (resetPage = false) => {
    if (resetPage) visibleLimit = PAGE_SIZE;
    apply();
  };

  readUrl(form);
  syncMobileDrawer();

  form.addEventListener('input', () => run(true));
  form.addEventListener('change', (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
      run(true);
    }
  });
  form.addEventListener('submit', (event) => event.preventDefault());

  document.querySelector('[data-reset]')?.addEventListener('click', () => {
    form.reset();
    run(true);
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

  run(true);
}

initCatalog();
document.addEventListener('astro:page-load', initCatalog);
