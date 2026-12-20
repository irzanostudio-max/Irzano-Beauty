import { toast } from './toast';
import { openDialog, closeDialog } from './dialog';
import { actions } from '../i18n/actions';
import {
  MAX_QTY,
  addLine,
  buildOrderMessage,
  findWeightHeadroomSuggestions,
  isLineSelected,
  lineKey,
  linePriceRange,
  removeLineByKey,
  restoreLine,
  sanitizeLines,
  selectWithinCustomsLimit,
  setAllSelected,
  setNoteByKey,
  setQtyByKey,
  toggleLineSelected,
  whatsappLink,
  type BasketItemInfo,
  type BasketLine,
} from '../lib/basket';
import { buildOrderPlan, estimateCargoFeeAzn, type OrderableProduct } from '../lib/checkout';
import { t } from '../i18n/ui';
import { formatAzn, formatRange, summarizePricing, type PriceRange } from '../lib/price';
import type { Lang } from '../lib/types';
import { catalogFeed } from './catalog-feed';
import { trackEvent } from './analytics-client';

export interface ClientItem extends OrderableProduct {
  slug: string;
  thumb: string | null;
  inStockBaku: boolean;
  shortSpec?: string;
  singleVariant?: boolean;
  isCollage?: boolean;
}

interface PlusStrings {
  selectAll: string;
  deselectAll: string;
  selectedCount: (sel: number, total: number) => string;
  noneSelectedHint: string;
  splitLimitBtn: string;
  splitApplied: string;
  savedForLaterTag: string;
  weightHeadroomTitle: string;
  weightHeadroomLead: string;
  costSummaryTitle: string;
  costProducts: string;
  costCargo: string;
  costCustomsOk: string;
  costCustomsOver: string;
  costDelivery: string;
  lineToggledOn: string;
  lineToggledOff: string;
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
  addCta?: string;
  usdAzn?: number;
  customsLimitUsd?: number;
  plus?: Partial<PlusStrings>;
  alerts?: {
    saved: string;
    duplicate: string;
    invalidContact: string;
    contactPlaceholderPhone: string;
    contactPlaceholderEmail: string;
  };
  miniRail?: {
    proceedCheckoutTpl: string;
    goToBasket: string;
    subtotal: string;
    collapse: string;
    expandTpl: string;
    remove: string;
    qty: string;
  };
  reorder?: {
    addedAll: string;
    addedPartial: string;
    noneAvailable: string;
  };
}

const STORAGE_KEY = 'irzano-basket-v1';
const ADDED_FEEDBACK_MS = 2200;
const POST_CODE = /^[A-Za-z0-9_-]{5,40}$/;

const getDialog = () => document.querySelector<HTMLDialogElement>('#basket');
function getStrings(): Strings {
  try {
    return JSON.parse(document.querySelector('#basket-strings')?.textContent ?? '{}') as Strings;
  } catch {
    return {} as Strings;
  }
}
function getLang(): Lang {
  const raw = getDialog()?.dataset.lang || document.documentElement.lang || 'az';
  return raw === 'ru' || raw === 'en' ? raw : 'az';
}
function getFeedback() {
  return actions(getLang());
}

let items = new Map<string, ClientItem>();
let lines: BasketLine[] = readStorage();
let loadFailed = false;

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

function writeStorage(next: BasketLine[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('irzano:basket-update', { detail: { lines: next, items } }));
    return true;
  } catch {
    toast(getFeedback().storage, { type: 'error' });
    return false;
  }
}

const lookup = (id: string): BasketItemInfo | undefined => {
  const item = items.get(id);
  const productBase = getDialog()?.dataset.productBase ?? '/product/';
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

function lineView(line: BasketLine, item: ClientItem, strings: Strings): HTMLLIElement {
  const productBase = getDialog()?.dataset.productBase ?? '/product/';
  const product = `${item.brand} ${item.name}`;
  const unitRange = linePriceRange(line, item);
  const lineTotalRange: PriceRange | null = unitRange
    ? { min: unitRange.min * line.qty, max: unitRange.max * line.qty }
    : null;
  const price = formatRange(lineTotalRange) ?? strings.priceTBDShort;
  const key = lineKey(line.id, line.note);
  const selected = isLineSelected(line);

  const checkWrap = el('label', { className: 'basket-line__check' });
  const checkbox = el('input', { type: 'checkbox', checked: selected });
  checkbox.dataset.action = 'select';
  checkbox.setAttribute('aria-label', product);
  checkWrap.append(checkbox);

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
    checkWrap,
    pic,
    el('p', { className: 'basket-line__brand', textContent: item.brand }),
    el('p', { className: 'basket-line__name' }, [el('a', { href: `${productBase}${item.slug}`, textContent: item.name })]),
  ];

  const variantText = line.note.trim() || (item.singleVariant ? item.shortSpec ?? '' : '');
  if (variantText) {
    children.push(el('p', { className: 'basket-line__variant', textContent: variantText }));
  }
  if (!selected && strings.plus?.savedForLaterTag) {
    children.push(el('p', { className: 'basket-line__saved-tag', textContent: strings.plus.savedForLaterTag }));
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
  li.dataset.selected = selected ? '1' : '0';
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

function renderSlips(strings: Strings): void {
  const lang = getLang();
  const phone = getDialog()?.dataset.whatsapp ?? '';
  const known = lines.filter((l) => items.has(l.id) && isLineSelected(l));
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

function renderHeadroom(plan: ReturnType<typeof buildOrderPlan>, strings: Strings): void {
  const wrap = document.querySelector<HTMLElement>('[data-basket-headroom]');
  const titleEl = document.querySelector<HTMLElement>('[data-headroom-title]');
  const listEl = document.querySelector<HTMLElement>('[data-headroom-list]');
  if (!wrap || !titleEl || !listEl) return;

  const euDry = plan.shipments.find((s) => s.parcelType === 'eu_dry');
  if (!euDry || euDry.totalWeightGrams <= 0 || euDry.totalWeightGrams >= 250) {
    wrap.hidden = true;
    listEl.replaceChildren();
    return;
  }

  const exclude = new Set(lines.map((l) => l.id));
  const { freeGrams, items: suggestions } = findWeightHeadroomSuggestions(
    euDry.totalWeightGrams,
    Array.from(items.values()),
    exclude,
    3,
  );
  if (!suggestions.length) {
    wrap.hidden = true;
    listEl.replaceChildren();
    return;
  }

  const lang = getLang();
  const unitG = lang === 'ru' ? 'г' : lang === 'en' ? 'g' : 'q';
  titleEl.textContent =
    lang === 'ru'
      ? `В вашей сухой посылке из Германии свободно ~${freeGrams} г без доплаты за вес`
      : lang === 'en'
        ? `Your EU dry parcel has ~${freeGrams} g left within its current weight bracket`
        : `Almaniya quru bağlamanızda əlavə karqo haqqı olmadan ~${freeGrams} q yer qalıb`;

  const productBase = getDialog()?.dataset.productBase ?? '/product/';
  listEl.replaceChildren(
    ...suggestions.map((sg) => {
      const link = el('a', { href: `${productBase}${sg.slug}`, textContent: `${sg.brand} ${sg.name}` });
      const priceStr = formatRange({ min: sg.priceMin ?? 0, max: sg.priceMax ?? sg.priceMin ?? 0 }) ?? '';
      const meta = el('div', { className: 'headroom-item__meta' }, [
        link,
        el('span', { className: 'num', textContent: `${priceStr} · ${sg.weightGrams} ${unitG}` }),
      ]);
      const addBtn = el('button', {
        type: 'button',
        className: 'btn btn--soft btn--small',
        textContent: strings.addCta ?? '+',
      });
      addBtn.dataset.addToBasket = sg.id;
      return el('div', { className: 'headroom-item' }, [meta, addBtn]);
    }),
  );
  wrap.hidden = false;
}

function renderMetaAndTotals(strings: Strings): void {
  const lang = getLang();
  const knownAll = lines.filter((l) => items.has(l.id));
  const selectedLines = knownAll.filter(isLineSelected);
  const resolved = selectedLines.flatMap((l) => {
    const product = items.get(l.id);
    return product
      ? [{ product, qty: l.qty, note: l.note, unitPriceMin: l.unitPriceMin, unitPriceMax: l.unitPriceMax }]
      : [];
  });

  const selectBar = document.querySelector<HTMLElement>('[data-basket-select-bar]');
  const selectAllCb = document.querySelector<HTMLInputElement>('[data-basket-select-all]');
  const selectAllLabel = document.querySelector<HTMLElement>('[data-basket-select-all-label]');
  const selectedCountEl = document.querySelector<HTMLElement>('[data-basket-selected-count]');

  if (selectBar && selectAllCb && selectedCountEl) {
    selectBar.hidden = knownAll.length === 0;
    const allChecked = knownAll.length > 0 && selectedLines.length === knownAll.length;
    selectAllCb.checked = allChecked;
    selectAllCb.indeterminate = selectedLines.length > 0 && selectedLines.length < knownAll.length;
    if (selectAllLabel && strings.plus) {
      selectAllLabel.textContent = allChecked ? (strings.plus.deselectAll ?? 'Deselect all') : (strings.plus.selectAll ?? 'Select all');
    }
    selectedCountEl.textContent =
      lang === 'ru'
        ? `Выбрано ${selectedLines.length} из ${knownAll.length}`
        : lang === 'en'
          ? `${selectedLines.length} of ${knownAll.length} selected`
          : `${selectedLines.length} / ${knownAll.length} seçilib`;
  }

  const metaWrap = document.querySelector<HTMLElement>('[data-basket-meta]');
  const splitEl = document.querySelector<HTMLElement>('[data-basket-split]');
  const customsEl = document.querySelector<HTMLElement>('[data-basket-customs]');
  const customsText = document.querySelector<HTMLElement>('[data-customs-text]');
  const customsFill = document.querySelector<HTMLElement>('[data-customs-fill]');
  const customsWarn = document.querySelector<HTMLElement>('[data-customs-warn]');
  const splitBtn = document.querySelector<HTMLButtonElement>('[data-split-customs]');

  const costDetails = document.querySelector<HTMLElement>('[data-basket-cost-details]');
  const costList = document.querySelector<HTMLElement>('[data-basket-cost-list]');
  const noneSelectedWarn = document.querySelector<HTMLElement>('[data-basket-none-selected]');

  const totalEl = document.querySelector<HTMLElement>('[data-basket-total]');
  const labelEl = document.querySelector<HTMLElement>('[data-basket-total-label]');
  const askEl = document.querySelector<HTMLElement>('[data-basket-ask]');
  const cargoEl = document.querySelector<HTMLElement>('[data-basket-cargo]');
  const checkoutBtn = document.querySelector<HTMLAnchorElement>('[data-basket-checkout]');
  const sendBtn = document.querySelector<HTMLAnchorElement>('[data-basket-send]');
  const usdAzn = strings.usdAzn && strings.usdAzn > 0 ? strings.usdAzn : 1.7;
  const limitUsd = strings.customsLimitUsd && strings.customsLimitUsd > 0 ? strings.customsLimitUsd : 300;

  if (resolved.length === 0) {
    if (metaWrap) metaWrap.hidden = true;
    if (costDetails) costDetails.hidden = true;
    renderHeadroom(buildOrderPlan([], usdAzn, limitUsd, lang), strings);
    if (labelEl) labelEl.textContent = strings.total;
    if (totalEl) totalEl.textContent = '0 ₼';
    if (askEl) askEl.hidden = true;
    if (cargoEl) cargoEl.hidden = true;
    if (noneSelectedWarn) noneSelectedWarn.hidden = knownAll.length === 0;
    for (const btn of [checkoutBtn, sendBtn]) {
      if (btn) {
        btn.setAttribute('aria-disabled', 'true');
        btn.tabIndex = -1;
      }
    }
    return;
  }

  if (noneSelectedWarn) noneSelectedWarn.hidden = true;
  for (const btn of [checkoutBtn, sendBtn]) {
    if (btn) {
      btn.removeAttribute('aria-disabled');
      btn.removeAttribute('tabindex');
    }
  }

  const plan = buildOrderPlan(resolved, usdAzn, limitUsd, lang);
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
    const selectedQty = selectedLines.reduce((sum, l) => sum + l.qty, 0);
    if (plan.unpricedCount > 0) {
      checkoutBtn.textContent = strings.checkoutInquiry;
    } else if (strings.miniRail?.proceedCheckoutTpl) {
      checkoutBtn.textContent = strings.miniRail.proceedCheckoutTpl.replace('{n}', String(selectedQty));
    } else {
      checkoutBtn.textContent = strings.checkoutOrder;
    }
  }

  if (metaWrap) metaWrap.hidden = !plan.requiresFin && plan.shipments.length <= 1;
  if (splitEl) {
    splitEl.hidden = plan.shipments.length <= 1;
    if (plan.shipments.length > 1) splitEl.textContent = t(lang).basket.splitNote(plan.shipments.length);
  }
  if (customsEl && customsText && customsFill && customsWarn) {
    customsEl.hidden = !plan.requiresFin;
    if (plan.requiresFin) {
      customsText.textContent = t(lang).basket.customsGauge(plan.crossBorderUsd, limitUsd);
      const pct = Math.min(100, Math.round((plan.crossBorderUsd / limitUsd) * 100));
      customsFill.style.width = `${pct}%`;
      customsFill.dataset.over = plan.exceedsCustomsLimit ? '1' : '0';
      customsWarn.hidden = !plan.exceedsCustomsLimit;
      if (splitBtn) splitBtn.hidden = !plan.exceedsCustomsLimit;
    }
  }

  if (costDetails && costList) {
    const plus = strings.plus;
    const rows: HTMLElement[] = [];
    const addRow = (k: string, v: string) => {
      rows.push(el('div', { className: 'cost-breakdown__row' }, [el('dt', { textContent: k }), el('dd', { className: 'num', textContent: v })]));
    };
    addRow(plus?.costProducts ?? 'Products', `${summary.primaryAmount || '—'}${plan.hasCrossBorder ? ` (~$${plan.crossBorderUsd.toFixed(0)} USD)` : ''}`);
    addRow(
      plus?.costCargo ?? 'Cargo',
      cargoMax > 0 ? `~${formatRange({ min: cargoMin, max: cargoMax })}` : formatAzn(0),
    );
    if (plan.requiresFin) {
      addRow(
        'Smart Customs',
        plan.exceedsCustomsLimit ? (plus?.costCustomsOver ?? 'Over 300 USD') : (plus?.costCustomsOk ?? '0 ₼'),
      );
    }
    costList.replaceChildren(...rows);
    costDetails.hidden = false;
  }

  renderHeadroom(plan, strings);
}

function renderDrawer(): void {
  const strings = getStrings();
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
      const ul = el('ul', { className: 'basket__lines' }, groupList.map(({ line, item }) => lineView(line, item, strings)));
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
  renderMetaAndTotals(strings);
}

function renderMiniRail(strings: Strings): void {
  const rail = document.querySelector<HTMLElement>('[data-mini-rail]');
  if (!rail) return;

  const known = lines.flatMap((l) => {
    const item = items.get(l.id);
    return item ? [{ line: l, item }] : [];
  });
  if (known.length === 0) {
    rail.hidden = true;
    return;
  }

  const selectedEntries = known.filter(({ line }) => isLineSelected(line));
  const selectedQty = selectedEntries.reduce((sum, { line }) => sum + line.qty, 0);

  const checkoutLink = rail.querySelector<HTMLAnchorElement>('[data-mini-checkout]');
  const basketLink = rail.querySelector<HTMLAnchorElement>('[data-mini-basket]');
  const subtotalEl = rail.querySelector<HTMLElement>('[data-mini-subtotal]');
  const itemsList = rail.querySelector<HTMLUListElement>('[data-mini-items]');

  if (checkoutLink) {
    const tpl = strings.miniRail?.proceedCheckoutTpl ?? 'Checkout ({n})';
    checkoutLink.textContent = tpl.replace('{n}', String(selectedQty));
    if (selectedQty === 0) {
      checkoutLink.setAttribute('aria-disabled', 'true');
      checkoutLink.tabIndex = -1;
    } else {
      checkoutLink.removeAttribute('aria-disabled');
      checkoutLink.removeAttribute('tabindex');
    }
  }
  if (basketLink && strings.miniRail?.goToBasket) {
    basketLink.textContent = strings.miniRail.goToBasket;
  }

  const usdAzn = strings.usdAzn && strings.usdAzn > 0 ? strings.usdAzn : 1.7;
  const limitUsd = strings.customsLimitUsd && strings.customsLimitUsd > 0 ? strings.customsLimitUsd : 300;
  const plan = buildOrderPlan(
    selectedEntries.map(({ line, item }) => ({
      product: item,
      qty: line.qty,
      note: line.note,
      unitPriceMin: line.unitPriceMin,
      unitPriceMax: line.unitPriceMax,
    })),
    usdAzn,
    limitUsd,
    getLang(),
  );
  if (subtotalEl) {
    subtotalEl.textContent = selectedQty === 0
      ? '0 ₼'
      : (formatRange({ min: plan.totalMinAzn, max: plan.totalMaxAzn }) ?? strings.priceTBDShort);
  }

  const productBase = getDialog()?.dataset.productBase ?? '/product/';
  if (itemsList) {
    itemsList.replaceChildren(
      ...known.map(({ line, item }) => {
        const key = lineKey(line.id, line.note);
        const selected = isLineSelected(line);
        const unitRange = linePriceRange(line, item);
        const lineTotalRange = unitRange
          ? { min: unitRange.min * line.qty, max: unitRange.max * line.qty }
          : null;
        const priceStr = formatRange(lineTotalRange) ?? strings.priceTBDShort;
        const href = `${productBase}${item.slug}`;

        const cb = el('input', { type: 'checkbox', checked: selected });
        cb.dataset.miniSelect = key;
        cb.setAttribute('aria-label', `${item.brand} ${item.name}`);

        const checkWrap = el('label', { className: 'mini-rail__check' }, [cb]);
        const thumbLink = el(
          'a',
          { className: 'mini-rail__thumb', href },
          item.thumb ? [el('img', { src: item.thumb, alt: `${item.brand} ${item.name}`, width: 52, height: 64, loading: 'lazy' })] : [],
        );

        const priceNode = el('span', { className: 'mini-rail__price num', textContent: priceStr });

        const qtySelect = el('select', { className: 'mini-rail__qty' });
        qtySelect.setAttribute('aria-label', strings.miniRail?.qty ?? 'Qty');
        qtySelect.dataset.miniQty = key;
        for (let n = 1; n <= Math.min(10, MAX_QTY); n += 1) {
          const opt = el('option', { value: String(n), textContent: String(n), selected: line.qty === n });
          qtySelect.append(opt);
        }
        if (line.qty > 10) {
          qtySelect.append(el('option', { value: String(line.qty), textContent: String(line.qty), selected: true }));
        }

        const rmBtn = el('button', {
          type: 'button',
          className: 'mini-rail__rm',
          title: strings.miniRail?.remove ?? strings.remove,
        });
        rmBtn.setAttribute('aria-label', `${strings.remove}: ${item.brand} ${item.name}`);
        rmBtn.dataset.miniRemove = key;
        rmBtn.textContent = '×';

        const controls = el('div', { className: 'mini-rail__controls' }, [qtySelect, rmBtn]);
        const bottomBar = el('div', { className: 'mini-rail__bottom' }, [priceNode, controls]);
        const infoCol = el('div', { className: 'mini-rail__info' }, [
          el('span', { className: 'mini-rail__brand', textContent: item.brand }),
          el('a', { className: 'mini-rail__name', href, textContent: item.name }),
          bottomBar,
        ]);

        const li = el('li', { className: 'mini-rail__item' }, [checkWrap, thumbLink, infoCol]);
        li.dataset.selected = selected ? '1' : '0';
        return li;
      }),
    );
  }
  rail.hidden = false;
}

function render(): void {
  const strings = getStrings();
  renderCount();
  renderDrawer();
  renderMiniRail(strings);
  renderSlips(strings);
}

function commit(next: BasketLine[]): boolean {
  if (!writeStorage(next)) return false;
  lines = next;
  render();
  window.dispatchEvent(new Event('irzano:basket-change'));
  return true;
}

function productName(id: string): string {
  const item = items.get(id);
  return item ? [item.brand, item.name].join(' ').trim() : '';
}

function confirmAdd(ids: string[], button: HTMLElement | null, open: boolean): void {
  const feedback = getFeedback();
  if (button) flashAdded(button);
  if (open) openDrawer(button);
  window.dispatchEvent(new CustomEvent('irzano:basket-added', { detail: { id: ids[0], source: button } }));
  toast(ids.length === 1 ? feedback.added(productName(ids[0])) : feedback.bundle, {
    id: 'basket-add',
    type: 'success',
    action: { label: feedback.view, run: () => openDrawer(button) },
  });
}

async function readyForAdd(button: HTMLButtonElement | null, ids: string[]): Promise<boolean> {
  const strings = getStrings();
  const feedback = getFeedback();
  if (!items.size) {
    if (button) button.disabled = true;
    try { await loading; }
    finally { if (button) button.disabled = false; }
  }
  if (!ids.length || ids.some((id) => !items.has(id))) {
    toast(strings.loadError, { type: 'error', action: { label: strings.retry, run: () => { loading = loadItems(); } } });
    return false;
  }
  if (ids.some((id) => items.get(id)?.fulfillmentMode === 'baku_stock' && !items.get(id)?.inStockBaku)) {
    toast(feedback.limit, { type: 'warning' });
    return false;
  }
  lines = readStorage();
  return true;
}

function capped(id: string, note: string, qty: number, basket = lines): boolean {
  const key = lineKey(id, note);
  if ((basket.find((line) => lineKey(line.id, line.note) === key)?.qty ?? 0) + qty <= MAX_QTY) return false;
  toast(getFeedback().limit, { type: 'warning' });
  return true;
}

const flashTimers = new WeakMap<HTMLElement, number>();

function applyAddedMorph(button: HTMLElement, addedText: string): void {
  const target = button.querySelector<HTMLElement>('[data-flash]') ?? button;
  const original = target.dataset.label ?? target.textContent ?? '';
  target.dataset.label = original;
  target.textContent = addedText;
  button.classList.add('is-added');
  const prevTimer = flashTimers.get(button);
  if (prevTimer) window.clearTimeout(prevTimer);
  const nextTimer = window.setTimeout(() => {
    target.textContent = original;
    button.classList.remove('is-added');
    flashTimers.delete(button);
  }, ADDED_FEEDBACK_MS);
  flashTimers.set(button, nextTimer);
}

function flashAdded(button: HTMLElement): void {
  const strings = getStrings();
  applyAddedMorph(button, strings.added);
  const formId = button.closest('form')?.id || button.getAttribute('form');
  if (formId) {
    document.querySelectorAll<HTMLElement>(`[form="${CSS.escape(formId)}"], #${CSS.escape(formId)} button[type="submit"]`).forEach((btn) => {
      if (btn !== button) applyAddedMorph(btn, strings.added);
    });
  }
}

function openDrawer(opener?: HTMLElement | null): void {
  const dialog = getDialog();
  if (!dialog) return;
  openDialog(dialog, { trigger: opener });
}

function restoreFocus(key: string, action: string, index: number): void {
  const container = document.querySelector<HTMLElement>('[data-basket-lines]');
  const same = container?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] [data-action="${action}"]`);
  if (same) return same.focus();
  const rows = container ? [...container.querySelectorAll<HTMLElement>('[data-key]')] : [];
  const neighbour = rows[Math.min(index, rows.length - 1)]?.querySelector<HTMLElement>('[data-action="remove"]');
  (neighbour ?? document.querySelector<HTMLElement>('[data-basket-close]'))?.focus();
}

document.addEventListener('click', async (event) => {
  const target = event.target as HTMLElement;
  const dialog = getDialog();
  const feedback = getFeedback();
  const strings = getStrings();
  const lang = getLang();

  if (target.closest('[data-basket-retry]')) {
    loading = loadItems();
    return;
  }

  if (target.closest('[data-split-customs]')) {
    const usdAzn = strings.usdAzn && strings.usdAzn > 0 ? strings.usdAzn : 1.7;
    const limitUsd = strings.customsLimitUsd && strings.customsLimitUsd > 0 ? strings.customsLimitUsd : 300;
    const res = selectWithinCustomsLimit(lines, (id) => items.get(id), usdAzn, limitUsd);
    if (res.uncheckedCount > 0 && commit(res.lines)) {
      const msg =
        lang === 'ru'
          ? `${res.uncheckedCount} поз. отложены для следующего заказа (в пределах ${limitUsd} USD).`
          : lang === 'en'
            ? `${res.uncheckedCount} item(s) saved for your next order to stay within ${limitUsd} USD.`
            : `${res.uncheckedCount} məhsul növbəti sifariş üçün saxlanıldı (${limitUsd} USD limiti daxilində).`;
      toast(msg, { type: 'success' });
    }
    return;
  }

  const reorderBtn = target.closest<HTMLButtonElement>('[data-reorder-ids]');
  if (reorderBtn?.dataset.reorderIds) {
    const reqIds = reorderBtn.dataset.reorderIds.split(',').map((s) => s.trim()).filter(Boolean);
    if (!items.size) {
      reorderBtn.disabled = true;
      try { await loading; }
      finally { reorderBtn.disabled = false; }
    }
    lines = readStorage();
    let next = lines;
    let added = 0;
    let skipped = 0;
    const details: {qty:number;note:string}[]=JSON.parse(reorderBtn.dataset.linesJson||'[]');
    for (const [i,pid] of reqIds.entries()) {
      const qty=details[i]?.qty ?? 1;
      const note=details[i]?.note ?? '';
      const item = items.get(pid);
      if (!item || (item.fulfillmentMode === 'baku_stock' && !item.inStockBaku)) {
        skipped += 1;
        continue;
      }
      if (!capped(pid, note, qty, next)) {
        next = addLine(next, pid, qty, note);
        added += 1;
      }
    }
    if (added === 0) {
      toast(strings.reorder?.noneAvailable ?? feedback.error, { type: 'warning' });
      return;
    }
    if (!commit(next)) return;
    openDrawer(reorderBtn);
    const msg =
      skipped > 0
        ? (lang === 'ru'
            ? `${added} добавлено · ${skipped} сейчас недоступны`
            : lang === 'en'
              ? `${added} added · ${skipped} currently unavailable`
              : `${added} məhsul səbətə əlavə edildi · ${skipped} məhsul hazırda mövcud deyil`)
        : (lang === 'ru'
            ? `${added} товаров добавлены по актуальным ценам`
            : lang === 'en'
              ? `${added} items added at current prices`
              : `${added} məhsul cari qiymətlərlə səbətə əlavə edildi`);
    toast(msg, { type: skipped > 0 ? 'warning' : 'success' });
    return;
  }

  const checkoutBtn = target.closest<HTMLAnchorElement>('[data-basket-checkout], [data-basket-send], [data-mini-checkout]');
  if (checkoutBtn?.getAttribute('aria-disabled') === 'true') {
    event.preventDefault();
    toast(strings.plus?.noneSelectedHint ?? feedback.error, { type: 'warning' });
    return;
  }

  const variantBtn = target.closest<HTMLButtonElement>('[data-variant-val]');
  if (variantBtn) {
    const val = variantBtn.dataset.variantVal ?? '';
    const pMin = variantBtn.dataset.priceMin;
    const pMax = variantBtn.dataset.priceMax;
    const scope = variantBtn.closest<HTMLElement>('.product__info, [data-qv-modal], [data-variant-scope]') ?? document.body;
    const form = scope.querySelector<HTMLFormElement>('[data-basket-form]');
    const noteInput = form?.querySelector<HTMLInputElement>('[data-pdp-note]');
    const hiddenNote = form?.querySelector<HTMLInputElement>('[data-pdp-variant-note]');
    const minInput = form?.querySelector<HTMLInputElement>('[data-pdp-price-min]');
    const maxInput = form?.querySelector<HTMLInputElement>('[data-pdp-price-max]');
    const priceDisplay = scope.querySelector<HTMLElement>('[data-pdp-price-display]');
    const stickyPrice = document.querySelector<HTMLElement>('[data-pdp-sticky-price]');
    const selectedLabel = scope.querySelector<HTMLElement>('[data-variant-selected]');
    const groupButtons = scope.querySelectorAll<HTMLButtonElement>('[data-variant-val]');

    groupButtons.forEach((b) => {
      b.setAttribute('aria-pressed', b === variantBtn ? 'true' : 'false');
    });
    if (selectedLabel) selectedLabel.textContent = val;
    if (hiddenNote) hiddenNote.value = val;
    if (noteInput && val) noteInput.value = val;
    if (minInput) minInput.value = pMin ?? '';
    if (maxInput) maxInput.value = pMax ?? '';

    const structuredLo = pMin ? Number(pMin) : NaN;
    const structuredHi = Number(pMax || pMin);
    const structuredText =
      pMin && Number.isFinite(structuredLo) && structuredLo > 0
        ? formatRange({ min: structuredLo, max: Number.isFinite(structuredHi) && structuredHi > 0 ? structuredHi : structuredLo })
        : null;
    const resolvedText = structuredText ?? priceDisplay?.dataset.basePrice ?? null;
    if (resolvedText) {
      if (priceDisplay) priceDisplay.textContent = resolvedText;
      if (stickyPrice && !scope.closest('[data-qv-modal]')) stickyPrice.textContent = resolvedText;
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
      input.value = String(Math.max(1, Math.min(MAX_QTY, cur + delta)));
      if (cur + delta > MAX_QTY) toast(feedback.limit, { type: 'warning' });
      else toast(feedback.qty(Number(input.value)), { type: 'info' });
    }
    return;
  }

  const bundleBtn = target.closest<HTMLButtonElement>('[data-add-bundle]');
  if (bundleBtn?.dataset.addBundle) {
    const ids = bundleBtn.dataset.addBundle.split(',').map((s) => s.trim()).filter(Boolean);
    if (!await readyForAdd(bundleBtn, ids)) return;
    let next = lines;
    for (const id of ids) {
      if (capped(id, '', 1, next)) return;
      next = addLine(next, id, 1);
    }
    if (!commit(next)) return;
    confirmAdd(ids, bundleBtn, false);
    trackEvent('routine_build', { meta: { count: ids.length }, fbqEvent: 'AddToCart', fbqPayload: { content_ids: ids, content_type: 'product' } });
    return;
  }

  const add = target.closest<HTMLButtonElement>('[data-add-to-basket]');
  if (add?.dataset.addToBasket) {
    const id = add.dataset.addToBasket;
    const variant = add.dataset.variant ?? '';
    if (!await readyForAdd(add, [id]) || capped(id, variant, 1)) return;
    if (!commit(addLine(lines, id, 1, variant))) return;
    confirmAdd([id], add, false);
    trackEvent('add_to_basket', { productId: id, fbqEvent: 'AddToCart', fbqPayload: { content_ids: [id], content_type: 'product' } });
    return;
  }

  const miniRemoveBtn = target.closest<HTMLButtonElement>('[data-mini-remove]');
  if (miniRemoveBtn?.dataset.miniRemove) {
    const key = miniRemoveBtn.dataset.miniRemove;
    const sourceIndex = lines.findIndex((l) => lineKey(l.id, l.note) === key);
    const current = lines[sourceIndex];
    if (current && commit(removeLineByKey(lines, key))) {
      toast(feedback.removed(productName(current.id)), {
        type: 'info',
        key,
        action: {
          label: feedback.undo,
          run() {
            const latest = readStorage();
            if (capped(current.id, current.note, current.qty, latest)) return;
            if (commit(restoreLine(latest, current, sourceIndex))) toast(feedback.restored);
          },
        },
      });
    }
    return;
  }

  const openBtn = target.closest<HTMLElement>('[data-basket-open]');
  if (openBtn) {
    event.preventDefault();
    openDrawer(openBtn);
    return;
  }

  if (target.closest('[data-basket-close]') || target === dialog) closeDialog(dialog);
});

document.addEventListener('change', (event) => {
  const target = event.target;
  const strings = getStrings();
  const feedback = getFeedback();

  if (target instanceof HTMLSelectElement && target.dataset.miniQty) {
    const key = target.dataset.miniQty;
    const qty = Number(target.value) || 1;
    if (commit(setQtyByKey(lines, key, qty))) {
      toast(feedback.qty(qty), { type: 'info' });
    }
    return;
  }

  if (target instanceof HTMLInputElement && target.dataset.miniSelect) {
    const key = target.dataset.miniSelect;
    if (commit(toggleLineSelected(lines, key))) {
      toast(target.checked ? (strings.plus?.lineToggledOn ?? 'Selected') : (strings.plus?.lineToggledOff ?? 'Saved for later'), { type: 'info' });
    }
    return;
  }

  if (target instanceof HTMLSelectElement && target.name === 'contactChannel') {
    const form = target.closest<HTMLFormElement>('[data-alert-form]');
    const contactInput = form?.querySelector<HTMLInputElement>('input[name="contactValue"]');
    if (contactInput && strings.alerts) {
      contactInput.type = target.value === 'email' ? 'email' : 'tel';
      contactInput.placeholder = target.value === 'email'
        ? strings.alerts.contactPlaceholderEmail
        : strings.alerts.contactPlaceholderPhone;
    }
    return;
  }

  if (!(target instanceof HTMLInputElement)) return;

  if (target.matches('[data-basket-select-all]')) {
    if (commit(setAllSelected(lines, target.checked))) {
      toast(target.checked ? (strings.plus?.lineToggledOn ?? 'Selected') : (strings.plus?.lineToggledOff ?? 'Saved for later'), { type: 'info' });
    }
    return;
  }

  if (target.dataset.action === 'select') {
    const row = target.closest<HTMLElement>('[data-key]');
    const key = row?.dataset.key;
    if (!key) return;
    if (commit(toggleLineSelected(lines, key))) {
      toast(target.checked ? (strings.plus?.lineToggledOn ?? 'Selected') : (strings.plus?.lineToggledOff ?? 'Saved for later'), { type: 'info' });
    }
    return;
  }
});

document.addEventListener('submit', async (event) => {
  const target = event.target as HTMLElement;
  const lang = getLang();
  const feedback = getFeedback();
  const strings = getStrings();

  const alertForm = target.closest<HTMLFormElement>('[data-alert-form]');
  if (alertForm) {
    event.preventDefault();
    const status = alertForm.querySelector<HTMLElement>('[data-alert-status]');
    const btn = alertForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (btn?.disabled) return;
    const fd = new FormData(alertForm);
    const contactChannel = String(fd.get('contactChannel') ?? 'whatsapp');
    const contactValue = String(fd.get('contactValue') ?? '').trim();
    if (!contactValue) {
      const msg = strings.alerts?.invalidContact ?? feedback.error;
      if (status) status.textContent = msg;
      toast(msg, { type: 'error' });
      return;
    }
    if (btn) btn.disabled = true;
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          productId: alertForm.dataset.productId,
          alertType: alertForm.dataset.alertType ?? 'price_ready',
          contactChannel,
          contactValue,
          lang,
        }),
      });
      if (res.status === 429) throw Error('rate_limit');
      const out = (await res.json()) as { success?: boolean; data?: { alreadySubscribed?: boolean }; error?: string };
      if (!res.ok || !out.success) throw new Error(out.error || 'error');
      const okMsg = out.data?.alreadySubscribed
        ? (strings.alerts?.duplicate ?? feedback.order)
        : (strings.alerts?.saved ?? feedback.order);
      if (status) status.textContent = okMsg;
      toast(okMsg, { type: out.data?.alreadySubscribed ? 'info' : 'success' });
      alertForm.reset();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const msg = code === 'rate_limit'
        ? feedback.rate
        : code === 'invalid_contact' || code === 'validation_failed'
          ? (strings.alerts?.invalidContact ?? feedback.error)
          : feedback.error;
      if (status) status.textContent = msg;
      toast(msg, { type: 'error' });
    } finally {
      if (btn) btn.disabled = false;
    }
    return;
  }

  const inquiryForm = target.closest<HTMLFormElement>('[data-inquiry-form]');
  if (inquiryForm) {
    event.preventDefault();
    const status = inquiryForm.querySelector<HTMLElement>('[data-inquiry-status]');
    const btn = inquiryForm.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (btn?.disabled) return;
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
      if (res.status === 429) throw Error('rate_limit');
      const out = (await res.json()) as { success?: boolean; data?: { code?: string }; error?: string };
      if (!res.ok || !out.success || !out.data?.code) throw new Error(out.error || 'error');
      const message = t(lang).product.inquirySent(out.data.code);
      if (status) status.textContent = message;
      toast(message, { type: 'success' });
      inquiryForm.reset();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const message = code === 'invalid_phone' ? t(lang).checkout.errPhone
        : code === 'rate_limit' ? feedback.rate
        : code === 'validation_failed' ? t(lang).checkout.errGeneric : feedback.error;
      if (status) status.textContent = message;
      toast(message, { type: 'error' });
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

  const submitBtn = event.submitter instanceof HTMLButtonElement ? event.submitter : form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!await readyForAdd(submitBtn, [id]) || capped(id, note, qty)) return;
  if (!commit(addLine(lines, id, qty, note, unitPrice))) return;
  confirmAdd([id], submitBtn, false);
  trackEvent('add_to_basket', { productId: id, meta: { qty }, fbqEvent: 'AddToCart', fbqPayload: { content_ids: [id], content_type: 'product' } });
});

let miniLeaveTimer = 0;
let miniEscBound = false;
function bindMiniBasket(): void {
  if (!miniEscBound) {
    miniEscBound = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const w = document.querySelector<HTMLElement>('[data-header-basket]');
      const p = w?.querySelector<HTMLElement>('[data-mini-rail]');
      const l = w?.querySelector<HTMLElement>('[data-header-basket-link]');
      if (!w || !p || p.hidden) return;
      const isVisible = w.classList.contains('is-mini-open') || w.matches(':hover,:focus-within');
      if (!isVisible) return;
      e.preventDefault();
      e.stopPropagation();
      w.dataset.miniDismissed = '1';
      w.classList.remove('is-mini-open');
      if (l && w.contains(document.activeElement) && document.activeElement !== l) {
        l.focus();
      }
    });
  }
  const wrap = document.querySelector<HTMLElement>('[data-header-basket]');
  if (!wrap || wrap.dataset.miniBound === '1') return;
  wrap.dataset.miniBound = '1';
  const pop = wrap.querySelector<HTMLElement>('[data-mini-rail]');

  wrap.addEventListener('mouseenter', () => {
    window.clearTimeout(miniLeaveTimer);
    delete wrap.dataset.miniDismissed;
    if (pop && !pop.hidden) wrap.classList.add('is-mini-open');
  });
  wrap.addEventListener('mouseleave', () => {
    window.clearTimeout(miniLeaveTimer);
    miniLeaveTimer = window.setTimeout(() => {
      wrap.classList.remove('is-mini-open');
      delete wrap.dataset.miniDismissed;
    }, 150);
  });
  wrap.addEventListener('focusin', () => {
    window.clearTimeout(miniLeaveTimer);
    delete wrap.dataset.miniDismissed;
    if (pop && !pop.hidden) wrap.classList.add('is-mini-open');
  });
  wrap.addEventListener('focusout', () => {
    queueMicrotask(() => {
      if (!wrap.contains(document.activeElement)) {
        wrap.classList.remove('is-mini-open');
        delete wrap.dataset.miniDismissed;
      }
    });
  });
}

function bindDrawer(): void {
  bindMiniBasket();
  const dialog = getDialog();
  if (dialog && dialog.dataset.bound !== '1') {
    dialog.dataset.bound = '1';
  }

  const listWrap = document.querySelector<HTMLElement>('[data-basket-lines]');
  if (listWrap && listWrap.dataset.bound !== '1') {
    listWrap.dataset.bound = '1';
    listWrap.addEventListener('click', (event) => {
      const feedback = getFeedback();
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      const row = button?.closest<HTMLElement>('[data-key]');
      const key = row?.dataset.key;
      const action = button?.dataset.action;
      if (!button || !row || !key || !action) return;
      const index = [...listWrap.querySelectorAll('[data-key]')].indexOf(row);
      const sourceIndex = lines.findIndex((l) => lineKey(l.id, l.note) === key);
      const current = lines[sourceIndex];
      if (!current) return;
      if (action === 'remove' || (action === 'dec' && current.qty === 1)) {
        if (!commit(removeLineByKey(lines, key))) return;
        const options = {
          type: 'info' as const,
          key,
          action: {
            label: feedback.undo,
            run() {
              const latest = readStorage();
              if (capped(current.id, current.note, current.qty, latest)) return;
              if (commit(restoreLine(latest, current, sourceIndex))) toast(feedback.restored);
            },
          },
        };
        toast(feedback.removed(productName(current.id)), options);
      } else if (action === 'inc' || action === 'dec') {
        if (action === 'inc' && capped(current.id, current.note, 1)) return;
        const qty = current.qty + (action === 'inc' ? 1 : -1);
        if (commit(setQtyByKey(lines, key, qty))) toast(feedback.qty(qty), { type: 'info' });
      }
      restoreFocus(key, action, index);
    });

    listWrap.addEventListener('input', (event) => {
      const input = event.target as HTMLInputElement;
      const row = input.closest<HTMLElement>('[data-key]');
      const key = row?.dataset.key;
      if (input.dataset.action !== 'note' || !key) return;
      const next = setNoteByKey(lines, key, input.value);
      if (!writeStorage(next)) return;
      lines = next;
      if (row) row.dataset.key = lineKey(row.dataset.id ?? '', input.value);
      renderSlips(getStrings());
      window.dispatchEvent(new Event('irzano:basket-change'));
    });
  }
}

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  lines = readStorage();
  render();
});

async function loadItems(): Promise<void> {
  loadFailed = false;
  try {
    const data = await catalogFeed();
    items = new Map(data.map((item) => [item.id, item]));
    lines = readStorage();
  } catch {
    loadFailed = true;
    const strings = getStrings();
    toast(strings.loadError, { type: 'error', action: { label: strings.retry, run: () => { loading = loadItems(); } } });
  }
  render();
  window.dispatchEvent(new CustomEvent('irzano:basket-ready', { detail: { items, lines } }));
}

bindDrawer();
renderCount();
let loading = loadItems();

document.addEventListener('astro:page-load', () => {
  bindDrawer();
  lines = readStorage();
  render();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    lines = readStorage();
    render();
  }
});
