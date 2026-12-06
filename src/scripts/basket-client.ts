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
import { t } from '../i18n/ui';
import { formatAzn, formatRange, priceRange } from '../lib/price';
import type { Lang } from '../lib/types';

interface ClientItem {
  id: string;
  brand: string;
  name: string;
  priceMin: number | null;
  priceMax: number | null;
  slug: string;
  thumb: string | null;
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
}

const STORAGE_KEY = 'irzano-basket-v1';
const ADDED_FEEDBACK_MS = 1600;
/** Instagram post codes: letters, digits, "_" and "-". */
const POST_CODE = /^[A-Za-z0-9_-]{5,40}$/;

const dialog = document.querySelector<HTMLDialogElement>('#basket');
const strings: Strings = JSON.parse(document.querySelector('#basket-strings')?.textContent ?? '{}');
const lang = (dialog?.dataset.lang ?? 'az') as Lang;
const phone = dialog?.dataset.whatsapp ?? '';
const productBase = dialog?.dataset.productBase ?? '/product/';

let items = new Map<string, ClientItem>();
let lines: BasketLine[] = readStorage();

/** Reads the stored basket. Until the catalogue has loaded, any id shaped like a post code is kept. */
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
    // Private browsing or a full quota: the basket still works for this page view.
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

  const li = el('li', { className: 'basket-line' }, [
    pic,
    el('p', { className: 'basket-line__brand', textContent: item.brand }),
    el('p', { className: 'basket-line__name' }, [el('a', { href: `${productBase}${item.slug}`, textContent: item.name })]),
    el('div', { className: 'basket-line__row' }, [qty, el('span', { className: 'num', textContent: price }), remove]),
    note,
  ]);
  li.dataset.id = line.id;
  return li;
}

function renderCount(): void {
  const shown = items.size > 0 ? lines.filter((l) => items.has(l.id)) : lines;
  const count = shown.reduce((sum, l) => sum + l.qty, 0);
  document.querySelectorAll<HTMLElement>('[data-basket-count]').forEach((n) => (n.textContent = String(count)));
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

function renderTotals(): void {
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
  renderTotals();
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
  // Change only the label element when there is one, so an icon beside it survives the swap.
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

/** After the list is rebuilt, focus returns to the same control, or to a sensible neighbour after a removal. */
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
  const add = target.closest<HTMLElement>('[data-add-to-basket]');
  if (add?.dataset.addToBasket) {
    commit(addLine(lines, add.dataset.addToBasket));
    flashAdded(add);
    return;
  }
  if (target.closest('[data-basket-open]')) openDrawer();
  if (target.closest('[data-basket-close]') || target === dialog) dialog?.close();
});

document.addEventListener('submit', (event) => {
  const form = (event.target as HTMLElement).closest<HTMLFormElement>('[data-basket-form]');
  const id = form?.dataset.id;
  if (!form || !id) return;
  event.preventDefault();
  const data = new FormData(form);
  const qty = Number(data.get('qty')) || 1;
  const note = String(data.get('note') ?? '');
  const next = addLine(lines, id, qty);
  const existing = next.find((l) => l.id === id)?.note ?? '';
  commit(setNote(next, id, mergeNote(existing, note)));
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
  // readStorage only checks against the catalogue once it has loaded, so a change made in
  // another tab can never empty this basket while the catalogue is still on its way.
  lines = readStorage();
  render();
});

async function loadItems(): Promise<void> {
  try {
    const response = await fetch('/basket-data.json');
    if (!response.ok) throw new Error(`basket data ${response.status}`);
    const data = (await response.json()) as ClientItem[];
    items = new Map(data.map((item) => [item.id, item]));
    // Re-read storage rather than trusting memory: another tab may have changed it meanwhile.
    lines = readStorage();
    writeStorage();
  } catch {
    // Offline or blocked: the basket keeps its lines and shows them once data is available.
  }
  render();
}

renderCount();
void loadItems();
