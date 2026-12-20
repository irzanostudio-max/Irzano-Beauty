import { closeDialog, openDialog } from './dialog';
import type { Lang } from '../lib/types';

interface QuickViewVariant {
  label: string;
  priceLabel: string;
  priceMin: number | null;
  priceMax: number | null;
}

interface QuickViewData {
  id: string;
  slug: string;
  brand: string;
  name: string;
  productUrl: string;
  imageUrl: string | null;
  imageWidth: number;
  imageHeight: number;
  shortSpec: string;
  basePriceDisplay: string;
  initialPriceDisplay: string;
  hasPrice: boolean;
  inStockBaku: boolean;
  outOfStock: boolean;
  singleConfirmed: boolean;
  isCollage: boolean;
  cardAction: 'add_to_basket' | 'select_variant' | 'ask_price' | 'out_of_stock';
  availability: string;
  etaLabel: string;
  variants: QuickViewVariant[];
}

const STYLES = `
.qv-dialog {
  margin: auto; padding: 0; border: 1px solid rgba(201, 169, 110, 0.34);
  width: min(640px, calc(100vw - 24px)); max-width: calc(100vw - 24px); max-height: 88dvh;
  background: #f8f6f1; background: rgb(248 246 241 / 0.96);
  -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
  color: var(--ink); box-shadow: 0 28px 80px rgba(15, 22, 16, 0.28); overscroll-behavior: contain;
}
.qv-dialog__shell { display: grid; grid-template-rows: auto minmax(0, 1fr); max-height: inherit; }
.qv-dialog__head {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 8px 10px 8px 18px; background: var(--surface); border-bottom: 1px solid var(--line);
}
.qv-dialog__kicker { font-size: 0.72rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--gold); font-weight: 600; margin: 0; }
.qv-dialog__close {
  display: grid; place-items: center; min-width: 44px; min-height: 44px; border: 1px solid transparent;
  background: transparent; font-size: 1.5rem; line-height: 1; color: var(--ink); cursor: pointer;
}
.qv-dialog__close:hover { background: var(--bg); border-color: var(--line); }
.qv-dialog__body { padding: 18px; overflow-y: auto; display: grid; gap: 16px; }
.qv-grid { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 18px; align-items: start; }
.qv-pic { aspect-ratio: 4/5; background: #f3efe6; border: 1px solid var(--line); padding: 10px; display: grid; place-items: center; }
.qv-pic img { width: 100%; height: 100%; object-fit: contain; }
.qv-info { display: grid; gap: 10px; min-width: 0; }
.qv-brand { font-size: 0.74rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--gold); font-weight: 600; }
.qv-title { font-family: var(--font-display); font-size: clamp(1.2rem, 1rem + 0.6vw, 1.5rem); font-weight: 400; line-height: 1.25; margin: 0; }
.qv-spec { font-size: var(--step-small); color: var(--muted); line-height: 1.45; }
.qv-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.qv-price { font-family: var(--font-display); font-size: 1.35rem; font-weight: 400; }
.qv-badge { padding: 3px 9px; font-size: 0.72rem; border: 1px solid var(--line); background: var(--surface); }
.qv-badge--baku { background: var(--forest); color: var(--champagne); border-color: var(--forest-line); }
.qv-eta { font-size: var(--step-small); color: var(--muted); }
.qv-actions { display: grid; gap: 10px; margin-top: 4px; }
.qv-form { display: grid; gap: 10px; }
.qv-form .btn { width: 100%; min-height: 46px; }
.qv-links { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.qv-detail-link {
  display: inline-flex; align-items: center; min-height: 44px; font-size: var(--step-small);
  font-weight: 500; color: var(--accent); text-decoration: underline; text-underline-offset: 0.24em;
}
.qv-err { padding: 14px; background: var(--surface); border-left: 3px solid var(--danger); display: grid; gap: 10px; justify-items: start; }
.qv-skel { min-height: 180px; display: grid; place-items: center; color: var(--muted); font-size: var(--step-small); }
@media (max-width: 759px) {
  .qv-dialog--sheet[open] {
    inset: auto 0 0 0; margin: auto 0 0 0; width: 100vw; max-width: 100vw; max-height: 90dvh;
    border: 0; border-top: 1px solid rgba(201, 169, 110, 0.4);
  }
  .qv-dialog--sheet[data-dialog-state='opening'] { animation: sheet-in var(--t-sheet-in) var(--ease-enter) both; }
  .qv-dialog--sheet[data-dialog-state='closing'] { pointer-events: none; animation: sheet-out var(--t-sheet-out) var(--ease-exit) both; }
  .qv-grid { grid-template-columns: 112px minmax(0, 1fr); gap: 14px; }
}
@supports not (backdrop-filter: blur(1px)) { .qv-dialog { background: #f8f6f1; } }
@media (prefers-reduced-transparency: reduce) { .qv-dialog { background: #f8f6f1; -webkit-backdrop-filter: none; backdrop-filter: none; } }
`;

const TEXT = {
  az: {
    kicker: 'Sürətli baxış',
    close: 'Bağla',
    loading: 'Məhsul məlumatları yüklənir…',
    variants: 'Variant / Çalar seçin',
    chooseHint: 'Seçilməyib',
    confirmPrompt: 'Əvvəlcə variant seçin',
    add: 'Səbətə əlavə et',
    ask: 'Qiyməti soruş',
    detail: 'Ətraflı bax',
    outOfStock: 'Bitib',
    retry: 'Yenidən cəhd et',
    err: 'Məhsul məlumatları yüklənə bilmədi. Variant seçiminiz qorunur.',
  },
  ru: {
    kicker: 'Быстрый просмотр',
    close: 'Закрыть',
    loading: 'Загрузка товара…',
    variants: 'Выберите вариант / оттенок',
    chooseHint: 'Не выбран',
    confirmPrompt: 'Сначала выберите вариант',
    add: 'В корзину',
    ask: 'Узнать цену',
    detail: 'Подробнее',
    outOfStock: 'Нет в наличии',
    retry: 'Повторить',
    err: 'Не удалось загрузить данные. Выбранный вариант сохранён.',
  },
  en: {
    kicker: 'Quick view',
    close: 'Close',
    loading: 'Loading product…',
    variants: 'Select option / shade',
    chooseHint: 'Select an option',
    confirmPrompt: 'Select an option first',
    add: 'Add to basket',
    ask: 'Ask price',
    detail: 'View details',
    outOfStock: 'Out of stock',
    retry: 'Retry',
    err: 'Could not load product details. Your selected option is preserved.',
  },
};

let stylesInjected = false;
let modalEl: HTMLDialogElement | null = null;
let lastVariantState: { id: string; note: string; min: string; max: string } | null = null;

function ensureStyles(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const st = document.createElement('style');
  st.textContent = STYLES;
  document.head.append(st);
}

function getLang(): Lang {
  const l = document.documentElement.lang;
  return l === 'ru' || l === 'en' ? l : 'az';
}

function ensureModal(): HTMLDialogElement {
  if (modalEl && modalEl.isConnected) return modalEl;
  ensureStyles();
  const dlg = document.createElement('dialog');
  dlg.className = 'qv-dialog qv-dialog--sheet';
  dlg.setAttribute('data-qv-modal', '');
  dlg.setAttribute('aria-labelledby', 'qv-title');

  const shell = document.createElement('div');
  shell.className = 'qv-dialog__shell';

  const head = document.createElement('div');
  head.className = 'qv-dialog__head';
  const kicker = document.createElement('p');
  kicker.className = 'qv-dialog__kicker';
  kicker.setAttribute('data-qv-kicker', '');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'qv-dialog__close';
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => closeDialog(dlg));
  head.append(kicker, closeBtn);

  const body = document.createElement('div');
  body.className = 'qv-dialog__body';
  body.setAttribute('data-qv-body', '');
  shell.append(head, body);
  dlg.append(shell);
  document.body.append(dlg);

  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) closeDialog(dlg);
  });

  // Preserve chosen variant if modal stays open on error and close smoothly once basket add succeeds
  dlg.addEventListener('change', () => {
    const note = dlg.querySelector<HTMLInputElement>('[data-pdp-variant-note]')?.value ?? '';
    const min = dlg.querySelector<HTMLInputElement>('[data-pdp-price-min]')?.value ?? '';
    const max = dlg.querySelector<HTMLInputElement>('[data-pdp-price-max]')?.value ?? '';
    const id = dlg.querySelector<HTMLFormElement>('[data-basket-form]')?.dataset.id ?? '';
    if (id) lastVariantState = { id, note, min, max };
  });

  window.addEventListener('irzano:basket-added', (ev) => {
    const detail = (ev as CustomEvent<{ id?: string; source?: HTMLElement | null }>).detail;
    if (dlg.open && detail?.source && dlg.contains(detail.source)) {
      lastVariantState = null;
      closeDialog(dlg);
    }
  });

  modalEl = dlg;
  return dlg;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderData(body: HTMLElement, data: QuickViewData, labels: typeof TEXT.az, dlg: HTMLDialogElement): void {
  const grid = el('div', 'qv-grid');
  const pic = el('div', 'qv-pic');
  if (data.imageUrl) {
    const img = el('img');
    img.src = data.imageUrl;
    img.alt = `${data.brand}: ${data.name}`;
    img.width = data.imageWidth;
    img.height = data.imageHeight;
    pic.append(img);
  }

  const info = el('div', 'qv-info');
  info.append(el('p', 'qv-brand', data.brand));
  const title = el('h2', 'qv-title', data.name);
  title.id = 'qv-title';
  info.append(title);
  if (data.shortSpec) info.append(el('p', 'qv-spec', data.shortSpec));

  const meta = el('div', 'qv-meta');
  const priceEl = el('p', 'qv-price num', data.initialPriceDisplay);
  priceEl.setAttribute('data-pdp-price-display', '');
  priceEl.dataset.basePrice = data.basePriceDisplay;
  meta.append(priceEl);
  const badge = el('span', `qv-badge${data.inStockBaku && !data.outOfStock ? ' qv-badge--baku' : ''}`, data.availability);
  meta.append(badge);
  info.append(meta);
  info.append(el('p', 'qv-eta', data.etaLabel));
  grid.append(pic, info);

  const actionsWrap = el('div', 'qv-actions');

  let activeNote = '';
  let activeMin = '';
  let activeMax = '';
  if (lastVariantState && lastVariantState.id === data.id && lastVariantState.note) {
    const matched = data.variants.find((v) => v.label === lastVariantState?.note);
    if (matched) {
      activeNote = matched.label;
      activeMin = matched.priceMin != null ? String(matched.priceMin) : '';
      activeMax = matched.priceMax != null ? String(matched.priceMax) : '';
    }
  } else if (data.variants.length < 2 && data.singleConfirmed) {
    activeNote = data.variants[0]?.label ?? '';
    activeMin = data.variants[0]?.priceMin != null ? String(data.variants[0].priceMin) : '';
    activeMax = data.variants[0]?.priceMax != null ? String(data.variants[0].priceMax) : '';
  }

  // Update visible price display if a variant was already preserved
  if (activeMin) {
    const m = data.variants.find((v) => v.label === activeNote);
    if (m?.priceLabel) priceEl.textContent = m.priceLabel;
  } else {
    priceEl.textContent = data.basePriceDisplay;
  }

  let confirmWarn: HTMLElement | null = null;
  let firstPill: HTMLButtonElement | null = null;
  if (data.variants.length >= 2) {
    const vWrap = el('div', 'product__variants');
    const vHead = el('div', 'product__variants-head');
    vHead.append(el('span', 'field__label', labels.variants));
    const selLbl = el('span', 'variant-selected', activeNote || labels.chooseHint);
    selLbl.setAttribute('data-variant-selected', '');
    vHead.append(selLbl);
    const pills = el('div', 'variant-pills');
    for (const v of data.variants) {
      const btn = el('button', 'variant-pill');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', v.label === activeNote ? 'true' : 'false');
      btn.dataset.variantVal = v.label;
      btn.dataset.priceMin = v.priceMin != null ? String(v.priceMin) : '';
      btn.dataset.priceMax = v.priceMax != null ? String(v.priceMax) : '';
      btn.append(el('span', '', v.label));
      if (v.priceLabel) btn.append(el('span', 'num variant-pill__price', v.priceLabel));
      btn.addEventListener('click', () => {
        if (confirmWarn) confirmWarn.hidden = true;
        lastVariantState = {
          id: data.id,
          note: btn.dataset.variantVal ?? '',
          min: btn.dataset.priceMin ?? '',
          max: btn.dataset.priceMax ?? '',
        };
      });
      if (!firstPill) firstPill = btn;
      pills.append(btn);
    }
    vWrap.append(vHead, pills);
    actionsWrap.append(vWrap);
  }

  const canBuy = !data.outOfStock && data.cardAction !== 'ask_price' && data.hasPrice;
  if (data.outOfStock) {
    const dis = el('button', 'btn product__add', labels.outOfStock);
    dis.type = 'button';
    dis.disabled = true;
    actionsWrap.append(dis);
  } else if (canBuy) {
    const form = el('form', 'qv-form');
    form.method = 'post';
    form.setAttribute('data-basket-form', '');
    form.dataset.id = data.id;
    const qty = el('input');
    qty.type = 'hidden';
    qty.name = 'qty';
    qty.value = '1';
    const noteIn = el('input');
    noteIn.type = 'hidden';
    noteIn.name = 'variantNote';
    noteIn.setAttribute('data-pdp-variant-note', '');
    noteIn.value = activeNote;
    const minIn = el('input');
    minIn.type = 'hidden';
    minIn.name = 'unitPriceMin';
    minIn.setAttribute('data-pdp-price-min', '');
    minIn.value = activeMin;
    const maxIn = el('input');
    maxIn.type = 'hidden';
    maxIn.name = 'unitPriceMax';
    maxIn.setAttribute('data-pdp-price-max', '');
    maxIn.value = activeMax;
    confirmWarn = el('p', 'qv-eta', labels.confirmPrompt);
    confirmWarn.hidden = true;
    confirmWarn.setAttribute('role', 'status');
    const submit = el('button', 'btn');
    submit.type = 'submit';
    submit.append(el('span', '', labels.add));
    submit.firstElementChild!.setAttribute('data-flash', '');
    if (data.variants.length >= 2) {
      form.addEventListener(
        'submit',
        (ev) => {
          if (!noteIn.value.trim()) {
            ev.preventDefault();
            ev.stopPropagation();
            if (confirmWarn) confirmWarn.hidden = false;
            firstPill?.focus();
          }
        },
        true,
      );
    }
    form.append(qty, noteIn, minIn, maxIn, confirmWarn, submit);
    actionsWrap.append(form);
  } else {
    const ask = el('a', 'btn', labels.ask);
    ask.href = `${data.productUrl}#inquiry`;
    ask.addEventListener('click', () => closeDialog(dlg, { immediate: true }));
    actionsWrap.append(ask);
  }

  const links = el('div', 'qv-links');
  const full = el('a', 'qv-detail-link', `${labels.detail} →`);
  full.href = data.productUrl;
  full.addEventListener('click', () => closeDialog(dlg, { immediate: true }));
  links.append(full);
  actionsWrap.append(links);

  body.replaceChildren(grid, actionsWrap);
}

export async function openQuickView(trigger: HTMLElement): Promise<void> {
  const id = trigger.dataset.quickView ?? '';
  if (!id) return;
  const lang = getLang();
  const labels = TEXT[lang];
  const dlg = ensureModal();
  const kicker = dlg.querySelector<HTMLElement>('[data-qv-kicker]');
  const closeBtn = dlg.querySelector<HTMLButtonElement>('.qv-dialog__close');
  const body = dlg.querySelector<HTMLElement>('[data-qv-body]')!;
  if (kicker) kicker.textContent = labels.kicker;
  if (closeBtn) closeBtn.setAttribute('aria-label', labels.close);

  body.replaceChildren(el('p', 'qv-skel', labels.loading));
  openDialog(dlg, { trigger, exitMs: window.innerWidth < 760 ? 180 : 160, initialFocus: closeBtn });

  const load = async () => {
    try {
      const res = await fetch(`/api/quick-view.json?id=${encodeURIComponent(id)}&lang=${encodeURIComponent(lang)}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`qv ${res.status}`);
      const data = (await res.json()) as QuickViewData;
      if (!dlg.open) return;
      renderData(body, data, labels, dlg);
    } catch {
      if (!dlg.open) return;
      const errBox = el('div', 'qv-err');
      errBox.append(el('p', '', labels.err));
      const retry = el('button', 'btn btn--outline btn--small', labels.retry);
      retry.type = 'button';
      retry.addEventListener('click', () => {
        body.replaceChildren(el('p', 'qv-skel', labels.loading));
        void load();
      });
      errBox.append(retry);
      body.replaceChildren(errBox);
    }
  };
  await load();
}
