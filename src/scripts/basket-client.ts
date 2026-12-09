import {
  addLine,
  basketTotals,
  buildOrderMessage,
  mergeNote,
  removeLine,
  sanitizeLines,
  setNote,
  setQty,
  whatsappLink,
  type BasketItemInfo,
  type BasketLine,
} from '../lib/basket';
import { buildOrderPlan, type OrderableProduct } from '../lib/checkout';
import { t } from '../i18n/ui';
import { formatAzn, formatRange, priceRange } from '../lib/price';
import type { Lang } from '../lib/types';
import { trackEvent } from './analytics-client';

export interface ClientItem extends OrderableProduct {
  slug: string;
  thumb: string | null;
  inStockBaku: boolean;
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
  added: string;
  slipEmpty: string;
  customsOver: string;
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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, children: (Node | string)[] = []): HTMLElementTagNameMap[K] {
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
  const price = formatRange(priceRange(item)) ?? strings.priceOnRequest;
  const pic = el('div', { className: 'basket-line__pic' }, item.thumb ? [el('img', { src: item.thumb, alt: '', width: 72, height: 90, loading: 'lazy' })] : []);
  const qty = el('div', { className: 'qty' }, [
    actionButton('−', `${strings.decrease}: ${product}`, 'dec'),
    el('output', { textContent: String(line.qty) }),
    actionButton('+', `${strings.increase}: ${product}`, 'inc'),
  ]);
  const remove = actionButton(strings.remove, `${strings.remove}: ${product}`, 'remove', 'basket-line__remove');
  const note = el('input', { type: 'text', className: 'basket-line__note', value: line.note, placeholder: strings.notePlaceholder, maxLength: 200 });
  note.setAttribute('aria-label', `${strings.note}: ${product}`);
  note.dataset.action = 'note';

  const priceBlock = el('div', { className: 'basket-line__price-col' }, [
    el('span', { className: 'num basket-line__price', textContent: price }),
    remove,
  ]);

  const li = el('li', { className: 'basket-line' }, [
    pic,
    el('p', { className: 'basket-line__brand', textContent: item.brand }),
    el('p', { className: 'basket-line__name' }, [el('a', { href: `${productBase}${item.slug}`, textContent: item.name })]),
    el('div', { className: 'basket-line__row' }, [qty, priceBlock]),
    note,
  ]);
  li.dataset.id = line.id;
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
  const totals = basketTotals(lines, lookup);
  const total = document.querySelector<HTMLElement>('[data-basket-total]');
  const label = document.querySelector<HTMLElement>('[data-basket-total-label]');
  const ask = document.querySelector<HTMLElement>('[data-basket-ask]');
  if (total) total.textContent = totals.pricedLines ? formatRange({ min: totals.min, max: totals.max }) ?? formatAzn(0) : strings.priceOnRequest;
  if (label) label.textContent = totals.unpricedLines && totals.pricedLines ? strings.partial : strings.total;
  if (ask) {
    ask.hidden = totals.unpricedLines === 0;
    ask.textContent = totals.unpricedLines ? t(lang).basket.ask(totals.unpricedLines) : '';
  }

  const resolved = lines.flatMap((l) => {
    const product = items.get(l.id);
    return product ? [{ product, qty: l.qty }] : [];
  });
  const metaWrap = document.querySelector<HTMLElement>('[data-basket-meta]');
  const splitEl = document.querySelector<HTMLElement>('[data-basket-split]');
  const customsEl = document.querySelector<HTMLElement>('[data-basket-customs]');
  const customsText = document.querySelector<HTMLElement>('[data-customs-text]');
  const customsFill = document.querySelector<HTMLElement>('[data-customs-fill]');
  const customsWarn = document.querySelector<HTMLElement>('[data-customs-warn]');

  if (resolved.length === 0) {
    if (metaWrap) metaWrap.hidden = true;
    return;
  }

  const plan = buildOrderPlan(resolved, 1.7, 300);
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
  const list = document.querySelector<HTMLUListElement>('[data-basket-lines]');
  const known = lines.flatMap((l) => {
    const item = items.get(l.id);
    return item ? [{ line: l, item }] : [];
  });
  list?.replaceChildren(...known.map(({ line, item }) => lineView(line, item)));
  const empty = known.length === 0;
  document.querySelector<HTMLElement>('[data-basket-empty]')?.toggleAttribute('hidden', !empty);
  document.querySelector<HTMLElement>('[data-basket-foot]')?.toggleAttribute('hidden', empty);
  document.querySelector<HTMLElement>('[data-basket-preview]')?.toggleAttribute('hidden', empty);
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

function openDrawer(): void {
  if (dialog && !dialog.open) dialog.showModal();
}

function restoreFocus(id: string, action: string, index: number): void {
  const list = document.querySelector<HTMLUListElement>('[data-basket-lines]');
  const same = list?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] [data-action="${action}"]`);
  if (same) return same.focus();
  const rows = list ? [...list.querySelectorAll<HTMLElement>('[data-id]')] : [];
  const neighbour = rows[Math.min(index, rows.length - 1)]?.querySelector<HTMLElement>('[data-action="remove"]');
  (neighbour ?? document.querySelector<HTMLElement>('[data-basket-close]'))?.focus();
}

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;

  const variantBtn = target.closest<HTMLButtonElement>('[data-variant-val]');
  if (variantBtn) {
    const val = variantBtn.dataset.variantVal ?? '';
    const noteInput = document.querySelector<HTMLInputElement>('[data-pdp-note]');
    document.querySelectorAll<HTMLButtonElement>('[data-variant-val]').forEach((b) => {
      b.setAttribute('aria-pressed', b === variantBtn ? 'true' : 'false');
    });
    if (noteInput && val) noteInput.value = val;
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
    openDrawer();
    return;
  }

  const add = target.closest<HTMLElement>('[data-add-to-basket]');
  if (add?.dataset.addToBasket) {
    const id = add.dataset.addToBasket;
    commit(addLine(lines, id));
    flashAdded(add);
    trackEvent('add_to_basket', { productId: id, fbqEvent: 'AddToCart', fbqPayload: { content_ids: [id], content_type: 'product' } });
    return;
  }
  const openBtn = target.closest<HTMLElement>('[data-basket-open]');
  if (openBtn) {
    event.preventDefault();
    openDrawer();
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
      if (status) status.textContent = 'Xəta: adı və +994 nömrəsini düzgün daxil edin.';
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
  const note = String(data.get('note') ?? '');
  const next = addLine(lines, id, qty);
  const existing = next.find((l) => l.id === id)?.note ?? '';
  commit(setNote(next, id, mergeNote(existing, note)));
  trackEvent('add_to_basket', { productId: id, meta: { qty }, fbqEvent: 'AddToCart', fbqPayload: { content_ids: [id], content_type: 'product' } });
  openDrawer();
});

const list = document.querySelector<HTMLUListElement>('[data-basket-lines]');
list?.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
  const row = button?.closest<HTMLElement>('[data-id]');
  const id = row?.dataset.id;
  const action = button?.dataset.action;
  if (!button || !row || !id || !action) return;
  const index = [...list.querySelectorAll('[data-id]')].indexOf(row);
  const current = lines.find((l) => l.id === id)?.qty ?? 0;
  if (action === 'inc') commit(setQty(lines, id, current + 1));
  if (action === 'dec') commit(setQty(lines, id, current - 1));
  if (action === 'remove') commit(removeLine(lines, id));
  restoreFocus(id, action, index);
});
list?.addEventListener('input', (event) => {
  const input = event.target as HTMLInputElement;
  const id = input.closest<HTMLElement>('[data-id]')?.dataset.id;
  if (input.dataset.action !== 'note' || !id) return;
  lines = setNote(lines, id, input.value);
  writeStorage();
  renderSlips();
});

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return;
  lines = readStorage();
  render();
});

async function loadItems(): Promise<void> {
  try {
    const response = await fetch('/basket-data.json');
    if (!response.ok) throw new Error(`basket data ${response.status}`);
    const data = (await response.json()) as ClientItem[];
    items = new Map(data.map((item) => [item.id, item]));
    lines = readStorage();
    writeStorage();
  } catch {
    // Offline or blocked.
  }
  render();
  window.dispatchEvent(new CustomEvent('irzano:basket-ready', { detail: { items, lines } }));
}

renderCount();
void loadItems();
