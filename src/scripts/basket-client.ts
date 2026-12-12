import {
  addLine,
  buildOrderMessage,
  lineKey,
  linePriceRange,
  removeLineByKey,
  sanitizeLines,
  setNoteByKey,
  setQtyByKey,
  whatsappLink,
  type BasketItemInfo,
  type BasketLine,
} from '../lib/basket';
import { buildOrderPlan, estimateCargoFeeAzn, type OrderableProduct } from '../lib/checkout';
import { t } from '../i18n/ui';
import { formatRange, summarizePricing, type PriceRange } from '../lib/price';
import type { Lang } from '../lib/types';
import { trackEvent } from './analytics-client';

export interface ClientItem extends OrderableProduct {
  slug: string;
  thumb: string | null;
  inStockBaku: boolean;
  shortSpec?: string;
  singleVariant?: boolean;
  isCollage?: boolean;
}

interface Strings {
  remove: string;
  decrease: string;
  increase: string;
  note: string;
  notePlaceholder: string;
  total: string;
  partial: string;
  priceOnRequest: string;
  priceTBDShort: string;
  added: string;
  slipEmpty: string;
  customsOver: string;
  groupBaku: string;
  groupEurope: string;
  checkoutOrder: string;
  checkoutInquiry: string;
  loadError: string;
  retry: string;
}

const STORAGE_KEY = 'irzano-basket-v1';
const ADDED_FEEDBACK_MS = 1600;
const POST_CODE = /^[A-Za-z0-9_-]{5,40}$/;

const dialog = document.querySelector<HTMLDialogElement>('#basket');
const strings: Strings = JSON.parse(document.querySelector('#basket-strings')?.textContent ?? '{}');
const lang = (dialog?.dataset.lang ?? 'az') as Lang;
const phone = dialog?.dataset.whatsapp ?? '';
const productBase = dialog?.dataset.productBase ?? '/product/';

let items = new Map<string, ClientItem>();
let lines: BasketLine[] = readStorage();
let loadFailed = false;
let lastOpener: HTMLElement | null = null;

function readStorage(): BasketLine[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (items.size > 0) return sanitizeLines(raw, new Set(items.keys()));
    const ids = Array.isArray(raw)
      ? raw.map((e) => (e as { id?: unknown })?.id).filter((id): id is string => typeof id === 'string' && POST_CODE.test(id))
      : [];
    return sanitizeLines(raw, new Set(ids));
  } catch {
    return [];
  }
}

function writeStorage(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    // Private browsing or full quota.
  }
}

const lookup = (id: string): BasketItemInfo | undefined => {
  const item = items.get(id);
  return item && { ...item, path: `${productBase}${item.slug}` };
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function actionButton(text: string, label: string, action: string, className?: string): HTMLButtonElement {
  const button = el('button', { type: 'button', textContent: text });
  if (className) button.className = className;
  button.setAttribute('aria-label', label);
  button.dataset.action = action;
  return button;
}

function lineView(line: BasketLine, item: ClientItem): HTMLLIElement {
  const product = `${item.brand} ${item.name}`;
  const unitRange = linePriceRange(line, item);
  const lineTotalRange: PriceRange | null = unitRange
    ? { min: unitRange.min * line.qty, max: unitRange.max * line.qty }
    : null;
  const price = formatRange(lineTotalRange) ?? strings.priceTBDShort;
  const key = lineKey(line.id, line.note);

  const pic = el(
    'div',
    { className: 'basket-line__pic' },
    item.thumb ? [el('img', { src: item.thumb, alt: '', width: 64, height: 80, loading: 'lazy' })] : [],
  );
  const qty = el('div', { className: 'qty' }, [
    actionButton('−', `${strings.decrease}: ${product}`, 'dec'),
    el('output', { textContent: String(line.qty) }),
    actionButton('+', `${strings.increase}: ${product}`, 'inc'),
  ]);
  const remove = actionButton(strings.remove, `${strings.remove}: ${product}`, 'remove', 'basket-line__remove');
  const priceBlock = el('div', { className: 'basket-line__price-col' }, [
    el('span', {
      className: unitRange ? 'num basket-line__price' : 'basket-line__price basket-line__price--tbd',
      textContent: price,
    }),
    remove,
  ]);

  const children: (Node | string)[] = [
    pic,
    el('p', { className: 'basket-line__brand', textContent: item.brand }),
    el('p', { className: 'basket-line__name' }, [el('a', { href: `${productBase}${item.slug}`, textContent: item.name })]),
  ];

  const variantText = line.note.trim() || (item.singleVariant ? item.shortSpec ?? '' : '');
  if (variantText) {
    children.push(el('p', { className: 'basket-line__variant', textContent: variantText }));
  }

  children.push(el('div', { className: 'basket-line__row' }, [qty, priceBlock]));

  if (!item.singleVariant && !line.note.trim()) {
    const note = el('input', {
      type: 'text',
      className: 'basket-line__note',
      value: line.note,
      placeholder: strings.notePlaceholder,
      maxLength: 200,
    });
    note.setAttribute('aria-label', `${strings.note}: ${product}`);
    note.dataset.action = 'note';
    children.push(note);
  }

  const li = el('li', { className: 'basket-line' }, children);
  li.dataset.id = line.id;
  li.dataset.key = key;
  return li;
}

let lastCount = -1;

function renderCount(): void {
  const shown = items.size > 0 ? lines.filter((l) => items.has(l.id)) : lines;
  const count = shown.reduce((sum, l) => sum + l.qty, 0);
  document.querySelectorAll<HTMLElement>('[data-basket-count]').forEach((n) => (n.textContent = String(count)));

  if (count > lastCount && lastCount >= 0) {
    for (const button of document.querySelectorAll<HTMLElement>('.basket-btn')) {
      button.classList.remove('is-bumped');
      void button.offsetWidth;
      button.classList.add('is-bumped');
    }
  }
  lastCount = count;
}

function renderSlips(): void {
  const known = lines.filter((l) => items.has(l.id));
  const message = known.length ? buildOrderMessage(known, lookup, lang, location.origin) : '';
  document.querySelectorAll<HTMLElement>('[data-slip-text]').forEach((n) => {
    n.textContent = message || n.dataset.emptyText || strings.slipEmpty;
  });
  document.querySelectorAll<HTMLAnchorElement>('[data-basket-send], [data-slip-send]').forEach((a) => {
    a.href = whatsappLink(phone, message);
    a.toggleAttribute('hidden', a.hasAttribute('data-slip-send') && !message);
  });
  document.querySelectorAll<HTMLElement>('[data-slip-try]').forEach((b) => b.toggleAttribute('hidden', Boolean(message)));
}

function renderMetaAndTotals(): void {
  const resolved = lines.flatMap((l) => {
    const product = items.get(l.id);
    return product
      ? [{ product, qty: l.qty, note: l.note, unitPriceMin: l.unitPriceMin, unitPriceMax: l.unitPriceMax }]
      : [];
  });

  const metaWrap = document.querySelector<HTMLElement>('[data-basket-meta]');
  const splitEl = document.querySelector<HTMLElement>('[data-basket-split]');
  const customsEl = document.querySelector<HTMLElement>('[data-basket-customs]');
  const customsText = document.querySelector<HTMLElement>('[data-customs-text]');
  const customsFill = document.querySelector<HTMLElement>('[data-customs-fill]');
  const customsWarn = document.querySelector<HTMLElement>('[data-customs-warn]');

  const totalEl = document.querySelector<HTMLElement>('[data-basket-total]');
  const labelEl = document.querySelector<HTMLElement>('[data-basket-total-label]');
  const askEl = document.querySelector<HTMLElement>('[data-basket-ask]');
  const cargoEl = document.querySelector<HTMLElement>('[data-basket-cargo]');
  const checkoutBtn = document.querySelector<HTMLAnchorElement>('[data-basket-checkout]');

  if (resolved.length === 0) {
    if (metaWrap) metaWrap.hidden = true;
    return;
  }

  const plan = buildOrderPlan(resolved, 1.7, 300, lang);
  let cargoMin = 0;
  let cargoMax = 0;
  for (const s of plan.shipments) {
    const est = estimateCargoFeeAzn(s.totalWeightGrams, s.warehouse);
    cargoMin += est.minAzn;
    cargoMax += est.maxAzn;
  }

  const summary = summarizePricing(
    {
      min: plan.totalMinAzn,
      max: plan.totalMaxAzn,
      pricedLines: plan.pricedLines,
      unpricedLines: plan.unpricedCount,
      hasCrossBorder: plan.hasCrossBorder,
      cargoMinAzn: cargoMin,
      cargoMaxAzn: cargoMax,
    },
    lang,
  );

  if (labelEl) labelEl.textContent = summary.primaryLabel;
  if (totalEl) totalEl.textContent = summary.primaryAmount;
  if (askEl) {
    askEl.hidden = !summary.unpricedNote;
    askEl.textContent = summary.unpricedNote;
  }
  if (cargoEl) {
    cargoEl.hidden = !summary.cargoNote;
    cargoEl.textContent = summary.cargoNote;
  }
  if (checkoutBtn) {
    checkoutBtn.textContent = plan.unpricedCount > 0 ? strings.checkoutInquiry : strings.checkoutOrder;
  }

  if (metaWrap) metaWrap.hidden = !plan.requiresFin && plan.shipments.length <= 1;
  if (splitEl) {
    splitEl.hidden = plan.shipments.length <= 1;
    if (plan.shipments.length > 1) splitEl.textContent = t(lang).basket.splitNote(plan.shipments.length);
  }
  if (customsEl && customsText && customsFill && customsWarn) {
    customsEl.hidden = !plan.requiresFin;
    if (plan.requiresFin) {
      customsText.textContent = t(lang).basket.customsGauge(plan.crossBorderUsd, 300);
      const pct = Math.min(100, Math.round((plan.crossBorderUsd / 300) * 100));
      customsFill.style.width = `${pct}%`;
      customsFill.dataset.over = plan.exceedsCustomsLimit ? '1' : '0';
      customsWarn.hidden = !plan.exceedsCustomsLimit;
    }
  }
}

function renderDrawer(): void {
  const container = document.querySelector<HTMLElement>('[data-basket-lines]');
  const errorBox = document.querySelector<HTMLElement>('[data-basket-error]');
  const emptyBox = document.querySelector<HTMLElement>('[data-basket-empty]');
  const footBox = document.querySelector<HTMLElement>('[data-basket-foot]');
  const previewBox = document.querySelector<HTMLElement>('[data-basket-preview]');

  if (errorBox) errorBox.hidden = !loadFailed;

  const known = lines.flatMap((l) => {
    const item = items.get(l.id);
    return item ? [{ line: l, item }] : [];
  });

  if (container) {
    container.replaceChildren();
    const bakuItems = known.filter(({ item }) => item.fulfillmentMode === 'baku_stock' || item.inStockBaku);
    const euItems = known.filter(({ item }) => item.fulfillmentMode !== 'baku_stock' && !item.inStockBaku);

    const appendGroup = (groupList: typeof known, headingText?: string) => {
      if (!groupList.length) return;
      if (headingText) {
        container.append(el('p', { className: 'basket__group-title', textContent: headingText }));
      }
      const ul = el('ul', { className: 'basket__lines' }, groupList.map(({ line, item }) => lineView(line, item)));
      container.append(ul);
    };

    if (bakuItems.length > 0 && euItems.length > 0) {
      appendGroup(bakuItems, strings.groupBaku);
      appendGroup(euItems, strings.groupEurope);
    } else {
      appendGroup(known);
    }
  }

  const empty = known.length === 0;
  if (emptyBox) emptyBox.hidden = !empty || loadFailed;
  if (footBox) footBox.hidden = empty;
  if (previewBox) previewBox.hidden = empty;
  renderMetaAndTotals();
}

function render(): void {
  renderCount();
  renderDrawer();
  renderSlips();
}

function commit(next: BasketLine[]): void {
  lines = next;
  writeStorage();
  render();
}

function flashAdded(button: HTMLElement): void {
  const target = button.querySelector<HTMLElement>('[data-flash]') ?? button;
  const original = target.dataset.label ?? target.textContent ?? '';
  target.dataset.label = original;
  target.textContent = strings.added;
  button.classList.add('is-added');
  window.setTimeout(() => {
    target.textContent = original;
    button.classList.remove('is-added');
  }, ADDED_FEEDBACK_MS);
}

function openDrawer(opener?: HTMLElement | null): void {
  if (!dialog) return;
  lastOpener = opener ?? (document.activeElement as HTMLElement | null);
  if (!dialog.open) dialog.showModal();
}

dialog?.addEventListener('close', () => {
  if (lastOpener && document.contains(lastOpener)) {
    lastOpener.focus();
  }
  lastOpener = null;
});

function restoreFocus(key: string, action: string, index: number): void {
  const container = document.querySelector<HTMLElement>('[data-basket-lines]');
  const same = container?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] [data-action="${action}"]`);
  if (same) return same.focus();
  const rows = container ? [...container.querySelectorAll<HTMLElement>('[data-key]')] : [];
  const neighbour = rows[Math.min(index, rows.length - 1)]?.querySelector<HTMLElement>('[data-action="remove"]');
  (neighbour ?? document.querySelector<HTMLElement>('[data-basket-close]'))?.focus();
}

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;

  if (target.closest('[data-basket-retry]')) {
    void loadItems();
    return;
  }

  const variantBtn = target.closest<HTMLButtonElement>('[data-variant-val]');
  if (variantBtn) {
    const val = variantBtn.dataset.variantVal ?? '';
    const pMin = variantBtn.dataset.priceMin;
    const pMax = variantBtn.dataset.priceMax;
    const form = variantBtn.closest('.product__info')?.querySelector<HTMLFormElement>('[data-basket-form]');
    const noteInput = form?.querySelector<HTMLInputElement>('[data-pdp-note]');
    const hiddenNote = form?.querySelector<HTMLInputElement>('[data-pdp-variant-note]');
    const minInput = form?.querySelector<HTMLInputElement>('[data-pdp-price-min]');
    const maxInput = form?.querySelector<HTMLInputElement>('[data-pdp-price-max]');
    const priceDisplay = document.querySelector<HTMLElement>('[data-pdp-price-display]');

    document.querySelectorAll<HTMLButtonElement>('[data-variant-val]').forEach((b) => {
      b.setAttribute('aria-pressed', b === variantBtn ? 'true' : 'false');
    });
    if (hiddenNote) hiddenNote.value = val;
    if (noteInput && val) noteInput.value = val;
    if (minInput) minInput.value = pMin ?? '';
    if (maxInput) maxInput.value = pMax ?? '';
    if (priceDisplay && pMin) {
      const lo = Number(pMin);
      const hi = Number(pMax || pMin);
      const formatted = formatRange({ min: lo, max: hi });
      if (formatted) priceDisplay.textContent = formatted;
    }
    return;
  }

  const pdpQtyBtn = target.closest<HTMLButtonElement>('[data-pdp-qty]');
  if (pdpQtyBtn) {
    const form = pdpQtyBtn.closest<HTMLFormElement>('[data-basket-form]');
    const input = form?.querySelector<HTMLInputElement>('input[name="qty"]');
    if (input) {
      const delta = Number(pdpQtyBtn.dataset.pdpQty) || 0;
      const cur = Number(input.value) || 1;
      input.value = String(Math.max(1, Math.min(20, cur + delta)));
    }
    return;
  }

  const bundleBtn = target.closest<HTMLButtonElement>('[data-add-bundle]');
  if (bundleBtn?.dataset.addBundle) {
    const ids = bundleBtn.dataset.addBundle.split(',').map((s) => s.trim()).filter(Boolean);
    let next = lines;
    for (const id of ids) next = addLine(next, id, 1);
    commit(next);
    if (bundleBtn.dataset.bundleDone) bundleBtn.textContent = bundleBtn.dataset.bundleDone;
    trackEvent('routine_build', { meta: { count: ids.length }, fbqEvent: 'AddToCart', fbqPayload: { content_ids: ids, content_type: 'product' } });
    openDrawer(bundleBtn);
    return;
  }

  const add = target.closest<HTMLElement>('[data-add-to-basket]');
  if (add?.dataset.addToBasket) {
    const id = add.dataset.addToBasket;
    const variant = add.dataset.variant ?? '';
    commit(addLine(lines, id, 1, variant));
    flashAdded(add);
    trackEvent('add_to_basket', { productId: id, fbqEvent: 'AddToCart', fbqPayload: { content_ids: [id], content_type: 'product' } });
    return;
  }

  const openBtn = target.closest<HTMLElement>('[data-basket-open]');
  if (openBtn) {
    event.preventDefault();
    openDrawer(openBtn);
    return;
  }

  if (target.closest('[data-basket-close]') || target === dialog) dialog?.close();
});

document.addEventListener('submit', async (event) => {
  const target = event.target as HTMLElement;

  const inquiryForm = target.closest<HTMLFormElement>('[data-inquiry-form]');
  if (inquiryForm) {
    event.preventDefault();
    const status = inquiryForm.querySelector<HTMLElement>('[data-inquiry-status]');
    const btn = inquiryForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    const fd = new FormData(inquiryForm);
    if (btn) btn.disabled = true;
    try {
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          productId: inquiryForm.dataset.productId,
          customerName: String(fd.get('customerName') ?? ''),
          phone: String(fd.get('phone') ?? ''),
          note: String(fd.get('note') ?? ''),
        }),
      });
      const out = (await res.json()) as { success?: boolean; data?: { code?: string }; error?: string };
      if (!res.ok || !out.success || !out.data?.code) throw new Error(out.error || 'error');
      if (status) status.textContent = t(lang).product.inquirySent(out.data.code);
      inquiryForm.reset();
    } catch {
      if (status) status.textContent = t(lang).checkout.errPhone;
    } finally {
      if (btn) btn.disabled = false;
    }
    return;
  }

  const form = target.closest<HTMLFormElement>('[data-basket-form]');
  const id = form?.dataset.id;
  if (!form || !id) return;
  event.preventDefault();
  const data = new FormData(form);
  const qty = Number(data.get('qty')) || 1;
  const note = String(data.get('note') ?? data.get('variantNote') ?? '').trim();
  const rawMin = String(data.get('unitPriceMin') ?? '').trim();
  const rawMax = String(data.get('unitPriceMax') ?? '').trim();
  const unitPrice: PriceRange | null =
    rawMin && Number.isFinite(Number(rawMin)) && Number(rawMin) > 0
      ? { min: Number(rawMin), max: Number(rawMax || rawMin) }
      : null;

  commit(addLine(lines, id, qty, note, unitPrice));
  trackEvent('add_to_basket', { productId: id, meta: { qty }, fbqEvent: 'AddToCart', fbqPayload: { content_ids: [id], content_type: 'product' } });
  const submitBtn = form.querySelector<HTMLElement>('button[type="submit"]');
  openDrawer(submitBtn);
});

const listWrap = document.querySelector<HTMLElement>('[data-basket-lines]');
listWrap?.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
  const row = button?.closest<HTMLElement>('[data-key]');
  const key = row?.dataset.key;
  const action = button?.dataset.action;
  if (!button || !row || !key || !action) return;
  const index = [...listWrap.querySelectorAll('[data-key]')].indexOf(row);
  const current = lines.find((l) => lineKey(l.id, l.note) === key)?.qty ?? 0;
  if (action === 'inc') commit(setQtyByKey(lines, key, current + 1));
  if (action === 'dec') commit(setQtyByKey(lines, key, current - 1));
  if (action === 'remove') commit(removeLineByKey(lines, key));
  restoreFocus(key, action, index);
});
listWrap?.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement;
  const row = input.closest<HTMLElement>('[data-key]');
  const key = row?.dataset.key;
  if (input.dataset.action !== 'note' || !key) return;
  lines = setNoteByKey(lines, key, input.value);
  if (row) row.dataset.key = lineKey(row.dataset.id ?? '', input.value);
  writeStorage();
  renderSlips();
});

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return;
  lines = readStorage();
  render();
});

async function loadItems(): Promise<void> {
  loadFailed = false;
  try {
    const response = await fetch('/basket-data.json');
    if (!response.ok) throw new Error(`basket data ${response.status}`);
    const data = (await response.json()) as ClientItem[];
    items = new Map(data.map((item) => [item.id, item]));
    lines = readStorage();
    writeStorage();
  } catch {
    loadFailed = true;
  }
  render();
  window.dispatchEvent(new CustomEvent('irzano:basket-ready', { detail: { items, lines } }));
}

renderCount();
void loadItems();
