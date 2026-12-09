import { pluralRu } from './plural';
import { formatAzn, formatRange, priceRange } from './price';
import type { Lang } from './types';

export const MAX_QTY = 20;
export const MAX_NOTE = 200;

export interface BasketLine {
  readonly id: string;
  readonly qty: number;
  readonly note: string;
}

/** What the basket needs to know about a product. */
export interface BasketItemInfo {
  readonly id: string;
  readonly brand: string;
  readonly name: string;
  readonly priceMin: number | null;
  readonly priceMax: number | null;
  readonly path: string;
}

export type ItemLookup = (id: string) => BasketItemInfo | undefined;

export interface BasketTotals {
  readonly min: number;
  readonly max: number;
  readonly pricedLines: number;
  readonly unpricedLines: number;
  /** Number of pieces, quantities included. */
  readonly count: number;
}

/** A quantity between 0 and MAX_QTY; anything that is not a finite number counts as one. */
const clampQty = (qty: number): number => Math.max(0, Math.min(MAX_QTY, Math.floor(Number.isFinite(qty) ? qty : 1)));

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Replaces lone UTF-16 surrogates, which would make encodeURIComponent throw. */
export function wellFormed(text: string): string {
  return text.replace(LONE_SURROGATE, '�');
}

const cleanNote = (note: string): string => wellFormed(note).slice(0, MAX_NOTE);

export function removeLine(lines: readonly BasketLine[], id: string): BasketLine[] {
  return lines.filter((line) => line.id !== id);
}

export function addLine(lines: readonly BasketLine[], id: string, qty = 1): BasketLine[] {
  const existing = lines.find((line) => line.id === id);
  if (!existing) {
    const first = clampQty(qty);
    return first > 0 ? [...lines, { id, qty: first, note: '' }] : [...lines];
  }
  const next = clampQty(existing.qty + (Number.isFinite(qty) ? qty : 1));
  if (next === 0) return removeLine(lines, id);
  return lines.map((line) => (line.id === id ? { ...line, qty: next } : line));
}

export function setQty(lines: readonly BasketLine[], id: string, qty: number): BasketLine[] {
  const next = clampQty(qty);
  if (next === 0) return removeLine(lines, id);
  return lines.map((line) => (line.id === id ? { ...line, qty: next } : line));
}

export function setNote(lines: readonly BasketLine[], id: string, note: string): BasketLine[] {
  return lines.map((line) => (line.id === id ? { ...line, note: cleanNote(note) } : line));
}

/** Joins a new note to an existing one instead of replacing it ("shade 219; shade 220"). */
export function mergeNote(existing: string, incoming: string): string {
  const add = incoming.trim();
  const base = existing.trim();
  if (!add) return base;
  if (!base) return cleanNote(add);
  if (base.split('; ').includes(add)) return base;
  return cleanNote(`${base}; ${add}`);
}

/** Validates a basket read from storage: unknown products and malformed entries are dropped. */
export function sanitizeLines(raw: unknown, knownIds: ReadonlySet<string>): BasketLine[] {
  if (!Array.isArray(raw)) return [];
  const lines: BasketLine[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { id, qty, note } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !knownIds.has(id)) continue;
    if (lines.some((line) => line.id === id)) continue;
    const safeQty = typeof qty === 'number' && Number.isFinite(qty) ? Math.max(1, clampQty(qty)) : 1;
    const safeNote = typeof note === 'string' ? cleanNote(note) : '';
    lines.push({ id, qty: safeQty, note: safeNote });
  }
  return lines;
}

export function basketTotals(lines: readonly BasketLine[], lookup: ItemLookup): BasketTotals {
  return lines.reduce<BasketTotals>(
    (acc, line) => {
      const item = lookup(line.id);
      if (!item) return acc;
      const range = priceRange(item);
      if (!range) return { ...acc, unpricedLines: acc.unpricedLines + 1, count: acc.count + line.qty };
      return {
        min: acc.min + range.min * line.qty,
        max: acc.max + range.max * line.qty,
        pricedLines: acc.pricedLines + 1,
        unpricedLines: acc.unpricedLines,
        count: acc.count + line.qty,
      };
    },
    { min: 0, max: 0, pricedLines: 0, unpricedLines: 0, count: 0 },
  );
}

interface MessageStrings {
  readonly greeting: string;
  readonly qty: string;
  readonly price: string;
  readonly askPrice: string;
  readonly note: string;
  readonly total: string;
  readonly partialTotal: string;
  readonly askPrices: (n: number) => string;
}

const MESSAGE_STRINGS: Readonly<Record<Lang, MessageStrings>> = {
  az: {
    greeting: 'Salam! Irzano Beauty Studio saytından sifariş vermək istəyirəm:',
    qty: 'Say',
    price: 'Qiymət',
    askPrice: 'soruşuram',
    note: 'Qeyd',
    total: 'Cəmi',
    partialTotal: 'Qiyməti bilinənlərin cəmi',
    askPrices: (n) => `${n} məhsulun qiymətini soruşuram.`,
  },
  ru: {
    greeting: 'Здравствуйте! Хочу оформить заказ с сайта Irzano Beauty Studio:',
    qty: 'Количество',
    price: 'Цена',
    askPrice: 'уточнить',
    note: 'Комментарий',
    total: 'Итого',
    partialTotal: 'Итого по известным ценам',
    askPrices: (n) => `Прошу уточнить цену ${n} ${pluralRu(n, 'товара', 'товаров', 'товаров')}.`,
  },
  en: {
    greeting: "Hello! I'd like to order from the Irzano Beauty Studio website:",
    qty: 'Qty',
    price: 'Price',
    askPrice: 'please confirm',
    note: 'Note',
    total: 'Total',
    partialTotal: 'Total for priced items',
    askPrices: (n) => `Please tell me the price of ${n} ${n === 1 ? 'item' : 'items'}.`,
  },
};

function describeLine(line: BasketLine, item: BasketItemInfo, index: number, s: MessageStrings, baseUrl: string): string[] {
  const price = formatRange(priceRange(item)) ?? s.askPrice;
  const rows = [`${index + 1}. ${item.brand}: ${item.name}`, `   ${s.qty}: ${line.qty} · ${s.price}: ${price}`];
  if (line.note.trim()) rows.push(`   ${s.note}: ${line.note.trim()}`);
  if (baseUrl) rows.push(`   ${baseUrl.replace(/\/+$/, '')}${item.path}`);
  return rows;
}

function describeTotals(totals: BasketTotals, s: MessageStrings): string[] {
  const rows: string[] = [];
  if (totals.pricedLines > 0) {
    const sum = totals.min === totals.max ? formatAzn(totals.min) : formatRange({ min: totals.min, max: totals.max });
    rows.push(`${totals.unpricedLines > 0 ? s.partialTotal : s.total}: ${sum}`);
  }
  if (totals.unpricedLines > 0) rows.push(s.askPrices(totals.unpricedLines));
  return rows;
}

/** The exact WhatsApp message for this basket, in the visitor's language. */
export function buildOrderMessage(lines: readonly BasketLine[], lookup: ItemLookup, lang: Lang, baseUrl: string): string {
  const s = MESSAGE_STRINGS[lang];
  const known = lines.flatMap((line) => {
    const item = lookup(line.id);
    return item ? [{ line, item }] : [];
  });
  const body = known.flatMap(({ line, item }, i) => [...describeLine(line, item, i, s, baseUrl), '']);
  return [s.greeting, '', ...body, ...describeTotals(basketTotals(lines, lookup), s)].join('\n');
}

export function whatsappLink(phone: string, message: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(wellFormed(message))}`;
}
