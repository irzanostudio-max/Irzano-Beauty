import { actions as actionStrings } from '../i18n/actions';
import { commerce } from '../i18n/commerce';
import { formatAzLocalMask, maskAzPhoneForOtp } from '../lib/az-regions';
import { isLineSelected, lineKey, linePriceRange, sanitizeLines, type BasketLine } from '../lib/basket';
import {
  buildOrderPlan,
  estimateCargoFeeAzn,
  isValidFinCode,
  normalizeAzPhone,
  normalizeFinCode,
  type OrderableProduct,
} from '../lib/checkout';
import { formatAzn, formatRange, summarizePricing } from '../lib/price';
import { computeLocalDeliveryFee } from '../lib/promo';
import type { Lang } from '../lib/types';
import { trackEvent } from './analytics-client';
import { catalogFeed } from './catalog-feed';
import { toast } from './toast';
import { openDialog, closeDialog } from './dialog';

interface ClientCatalogItem extends OrderableProduct {
  slug: string;
  thumb: string | null;
  inStockBaku: boolean;
  shortSpec?: string;
}

interface SavedAddress {
  id: string;
  firstName: string;
  lastName: string;
  finCode: string;
  finForeignResident: boolean;
  phone: string;
  phoneVerified: boolean;
  city: string;
  cityLabel: string;
  rayon: string;
  rayonLabel: string;
  address: string;
  addressTitle: string;
}

interface PromoCache {
  code: string;
  discountPct: number;
}

const STORAGE_KEY = 'irzano-basket-v1';
const ADDR_STORAGE_KEY = 'irzano-addresses-v1';
const PROMO_STORAGE_KEY = 'irzano-promo-v1';

function readPromo(): PromoCache | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(PROMO_STORAGE_KEY) || 'null') as Partial<PromoCache> | null;
    if (raw && typeof raw.code === 'string' && raw.code && Number(raw.discountPct) > 0) {
      return { code: raw.code, discountPct: Number(raw.discountPct) };
    }
  } catch { /* ignore */ }
  return null;
}

function readSavedAddresses(): SavedAddress[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(ADDR_STORAGE_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (a): a is SavedAddress =>
        Boolean(a) &&
        typeof (a as SavedAddress).id === 'string' &&
        typeof (a as SavedAddress).firstName === 'string' &&
        typeof (a as SavedAddress).address === 'string',
    );
  } catch {
    return [];
  }
}

function writeSavedAddresses(list: SavedAddress[]): void {
  try {
    localStorage.setItem(ADDR_STORAGE_KEY, JSON.stringify(list));
  } catch { /* ignore */ }
}

function initCheckout(): void {
  const form = document.querySelector<HTMLFormElement>('[data-checkout-form]');
  if (!form || form.dataset.bound === '1') return;
  form.dataset.bound = '1';

  const cfg = JSON.parse(document.querySelector('#checkout-config')?.textContent ?? '{}');
  const lang = (cfg.lang || 'az') as Lang;
  const feedback = actionStrings(lang);
  const cm = commerce(lang);

  const emptyBox = document.querySelector<HTMLElement>('[data-checkout-empty]');
  const loadErrBox = document.querySelector<HTMLElement>('[data-checkout-load-err]');
  const retryBtn = document.querySelector<HTMLButtonElement>('[data-checkout-retry]');
  const gridWrap = document.querySelector<HTMLElement>('[data-checkout-wrap]');
  const doneBox = document.querySelector<HTMLElement>('[data-checkout-done]');
  const errEl = document.querySelector<HTMLElement>('[data-checkout-err]');
  const submitBtn = document.querySelector<HTMLButtonElement>('[data-checkout-submit]');
  const addrTooltip = document.querySelector<HTMLElement>('[data-co-address-tooltip]');
  const deliveryCard = document.querySelector<HTMLElement>('[data-co-delivery-card]');

  const finWrap = document.querySelector<HTMLElement>('[data-fin-field]');
  const finInput = form.querySelector<HTMLInputElement>('input[name="finCode"]');
  const finDeferInput = form.querySelector<HTMLInputElement>('[data-fin-defer]');
  const finForeignInput = form.querySelector<HTMLInputElement>('[data-fin-foreign]');
  const addrWrap = document.querySelector<HTMLElement>('[data-address-field]');
  const addrInput = form.querySelector<HTMLInputElement>('input[name="address"]');
  const nameInput = form.querySelector<HTMLInputElement>('input[name="customerName"]');
  const phoneInput = form.querySelector<HTMLInputElement>('input[name="phone"]');
  const cityHidden = form.querySelector<HTMLInputElement>('input[name="city"]');
  const rayonHidden = form.querySelector<HTMLInputElement>('input[name="rayon"]');
  const titleHidden = form.querySelector<HTMLInputElement>('input[name="addressTitle"]');
  const phoneVerifiedHidden = form.querySelector<HTMLInputElement>('input[name="phoneVerified"]');
  const promoHidden = form.querySelector<HTMLInputElement>('input[name="promoCode"]');

  const courierPanel = document.querySelector<HTMLElement>('[data-courier-panel]');
  const pickupPanel = document.querySelector<HTMLElement>('[data-pickup-panel]');
  const savedAddrsBox = document.querySelector<HTMLElement>('[data-saved-addrs]');
  const pickupCitySelect = document.querySelector<HTMLSelectElement>('[data-pickup-city-select]');
  const pickupPointsList = document.querySelector<HTMLElement>('[data-pickup-points-list]');

  const itemsAccTitle = document.querySelector<HTMLElement>('[data-co-items-title]');
  const itemsThumbs = document.querySelector<HTMLElement>('[data-co-items-thumbs]');
  const groupsEl = document.querySelector<HTMLElement>('[data-parcel-groups]');
  const verifiedStrip = document.querySelector<HTMLElement>('[data-co-verified-strip]');
  const verifiedPhonePill = document.querySelector<HTMLElement>('[data-verified-phone-pill]');
  const verifiedFinPill = document.querySelector<HTMLElement>('[data-verified-fin-pill]');

  const tipBtn = document.querySelector<HTMLButtonElement>('[data-co-delivery-tip-btn]');
  const tipBox = document.querySelector<HTMLElement>('[data-co-delivery-tip-box]');

  // Modals
  const addrModal = document.querySelector<HTMLDialogElement>('[data-co-address-modal]');
  const addrModalForm = document.querySelector<HTMLFormElement>('[data-addr-modal-form]');
  const finHelpModal = document.querySelector<HTMLDialogElement>('[data-co-fin-help-modal]');
  const finConfirmModal = document.querySelector<HTMLDialogElement>('[data-co-fin-confirm-modal]');
  const phoneOtpModal = document.querySelector<HTMLDialogElement>('[data-co-phone-otp-modal]');
  const gelAlModal = document.querySelector<HTMLDialogElement>('[data-co-gel-al-modal]');

  let catalogMap = new Map<string, ClientCatalogItem>();
  let lines: BasketLine[] = [];
  const dbAddresses=document.querySelector<HTMLElement>('[data-db-addresses]');
  let savedAddresses: SavedAddress[] = dbAddresses ? JSON.parse(dbAddresses.dataset.dbAddresses || '[]') : readSavedAddresses();
  let selectedAddressId = savedAddresses[0]?.id ?? '';
  let editingAddressId = '';
  let activePromo: PromoCache | null = readPromo();
  let currentRequiresFin = false;
  let currentHasUnpriced = false;
  let confirmed = false;

  let previousPayload = '';
  let idempotencyKey = '';
  const retrySlot = 'irzano:pending-checkout';
  async function retryKey(payload: string) {
    if (previousPayload === payload && idempotencyKey) return idempotencyKey;
    previousPayload = payload;
    idempotencyKey =
      globalThis.crypto?.randomUUID?.() ??
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      const fingerprint = Array.from(new Uint8Array(digest)).join('-');
      const saved = JSON.parse(sessionStorage.getItem(retrySlot) || 'null');
      if (saved?.fingerprint === fingerprint && typeof saved.key === 'string') idempotencyKey = saved.key;
      sessionStorage.setItem(retrySlot, JSON.stringify({ fingerprint, key: idempotencyKey }));
    } catch { /* ignore */ }
    return idempotencyKey;
  }

  function loadBasketLines(): void {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      const allLines =
        catalogMap.size > 0
          ? sanitizeLines(raw, new Set(catalogMap.keys()))
          : Array.isArray(raw)
            ? raw.filter((l) => l && typeof l.id === 'string' && Number(l.qty) > 0)
            : [];
      lines = allLines.filter(isLineSelected);
    } catch {
      lines = [];
    }
  }

  function showTooltip(msg: string): void {
    if (!addrTooltip) return;
    addrTooltip.textContent = msg;
    addrTooltip.hidden = false;
    deliveryCard?.classList.remove('is-attention');
    void deliveryCard?.offsetWidth;
    deliveryCard?.classList.add('is-attention');
    deliveryCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      if (addrTooltip) addrTooltip.hidden = true;
    }, 4500);
  }

  function hideTooltip(): void {
    if (addrTooltip) addrTooltip.hidden = true;
    deliveryCard?.classList.remove('is-attention');
  }

  function clearFieldErrors(): void {
    form?.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    form?.querySelectorAll<HTMLElement>('[data-field-err]').forEach((el) => {
      el.hidden = true;
      el.textContent = '';
    });
    if (errEl) {
      errEl.hidden = true;
      errEl.textContent = '';
    }
    hideTooltip();
  }

  function setFieldError(fieldName: string, message: string): HTMLInputElement | null {
    const input = form?.querySelector<HTMLInputElement>(`[name="${CSS.escape(fieldName)}"]`) ?? null;
    const msgEl = form?.querySelector<HTMLElement>(`[data-field-err="${CSS.escape(fieldName)}"]`);
    if (input) input.setAttribute('aria-invalid', 'true');
    if (msgEl) {
      msgEl.textContent = message;
      msgEl.hidden = false;
    }
    return input;
  }

  function applySavedAddressToForm(addr: SavedAddress): void {
    if (nameInput) nameInput.value = `${addr.firstName} ${addr.lastName}`.trim();
    if (phoneInput) phoneInput.value = addr.phone;
    if (finInput) finInput.value = addr.finCode;
    if (finForeignInput) finForeignInput.checked = addr.finForeignResident;
    if (finDeferInput && addr.finCode) finDeferInput.checked = false;
    if (addrInput) addrInput.value = `${addr.cityLabel}, ${addr.rayonLabel}, ${addr.address}`;
    if (cityHidden) cityHidden.value = addr.cityLabel;
    if (rayonHidden) rayonHidden.value = addr.rayonLabel;
    if (titleHidden) titleHidden.value = addr.addressTitle;
    if (phoneVerifiedHidden) phoneVerifiedHidden.value = addr.phoneVerified ? '1' : '0';

    if (verifiedStrip && verifiedPhonePill && verifiedFinPill) {
      verifiedPhonePill.hidden = !addr.phoneVerified;
      verifiedFinPill.hidden = !addr.finCode;
      verifiedStrip.hidden = !addr.phoneVerified && !addr.finCode;
    }
  }

  function renderSavedAddresses(): void {
    if (!savedAddrsBox) return;
    if (savedAddresses.length === 0) {
      const hint = document.createElement('p');
      hint.className = 'checkout__hint';
      hint.textContent = cfg.checkoutUi.noAddressSaved;
      savedAddrsBox.replaceChildren(hint);
      return;
    }
    savedAddrsBox.replaceChildren(
      ...savedAddresses.map((addr) => {
        const card = document.createElement('label');
        card.className = 'radio-card co-addr-card';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'savedAddressChoice';
        radio.value = addr.id;
        radio.checked = addr.id === selectedAddressId;
        radio.addEventListener('change', () => {
          selectedAddressId = addr.id;
          applySavedAddressToForm(addr);
          hideTooltip();
          renderSummary();
        });

        const top = document.createElement('div');
        top.className = 'radio-card__top';
        const title = document.createElement('strong');
        title.textContent = addr.addressTitle;
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'co-link-btn';
        editBtn.textContent = cfg.checkoutUi.editAddress;
        editBtn.addEventListener('click', (e) => {
          e.preventDefault();
          openAddressModal(addr);
        });
        top.append(title);
        if (!addr.id.startsWith('db:')) top.append(editBtn);

        const line1 = document.createElement('small');
        line1.className = 'checkout__hint';
        const maskedFin = addr.finCode ? ` · FİN: ***${addr.finCode.slice(-3)}` : '';
        const phoneMark = addr.phoneVerified ? ' ✓' : '';
        line1.textContent = `${addr.firstName} ${addr.lastName} · ${addr.phone}${phoneMark}${maskedFin}`;

        const line2 = document.createElement('small');
        line2.className = 'checkout__hint';
        line2.textContent = `${addr.cityLabel}, ${addr.rayonLabel} — ${addr.address}`;

        const body = document.createElement('span');
        body.className = 'radio-card__body';
        body.append(top, line1, line2);
        card.append(radio, body);
        return card;
      }),
    );
  }

  function syncPickupCityFilter(): void {
    if (!pickupCitySelect || !pickupPointsList) return;
    const cityId = pickupCitySelect.value || 'baku';
    const cards = [...pickupPointsList.querySelectorAll<HTMLElement>('.co-pickup-card')];
    let visibleChecked = false;
    for (const card of cards) {
      const match = card.dataset.pickupCity === cityId;
      card.hidden = !match;
      const radio = card.querySelector<HTMLInputElement>('input[name="pickupPointId"]');
      if (match && radio?.checked) visibleChecked = true;
    }
    if (!visibleChecked) {
      const firstVisible = cards.find((c) => !c.hidden)?.querySelector<HTMLInputElement>('input[name="pickupPointId"]');
      if (firstVisible) firstVisible.checked = true;
    }
  }

  function toggleDeliveryFields(): void {
    const method = form?.querySelector<HTMLInputElement>('input[name="deliveryMethod"]:checked')?.value ?? 'pickup';
    const isCourier = method === 'courier';
    if (courierPanel) courierPanel.hidden = !isCourier;
    if (pickupPanel) pickupPanel.hidden = isCourier;
    if (addrWrap) addrWrap.hidden = !isCourier;
    if (addrInput) addrInput.required = isCourier;
    document.querySelectorAll<HTMLElement>('[data-delivery-opt]').forEach((opt) => {
      opt.classList.toggle('is-active', opt.dataset.deliveryOpt === method);
    });
  }

  function renderSummary(): void {
    const resolved = lines.flatMap((l) => {
      const product = catalogMap.get(l.id);
      return product
        ? [{ product, qty: Number(l.qty) || 1, note: String(l.note ?? ''), unitPriceMin: l.unitPriceMin, unitPriceMax: l.unitPriceMax }]
        : [];
    });
    if (resolved.length === 0) {
      if (emptyBox) emptyBox.hidden = false;
      if (gridWrap) gridWrap.hidden = true;
      return;
    }
    if (emptyBox) emptyBox.hidden = true;
    if (gridWrap) gridWrap.hidden = false;

    const totalItemsQty = resolved.reduce((sum, r) => sum + r.qty, 0);
    if (itemsAccTitle) {
      itemsAccTitle.textContent =
        lang === 'ru'
          ? `Товары в корзине (${totalItemsQty})`
          : lang === 'en'
            ? `Items in basket (${totalItemsQty})`
            : `Səbətimdəki məhsullar (${totalItemsQty})`;
    }
    if (itemsThumbs) {
      itemsThumbs.replaceChildren(
        ...resolved.map(({ product, qty, note, unitPriceMin, unitPriceMax }) => {
          const card = document.createElement('a');
          card.className = 'co-thumb-chip';
          card.href = `${cfg.productBase}${product.slug}`;
          if (product.thumb) {
            const pic = document.createElement('div');
            pic.className = 'co-thumb-chip__pic';
            const img = document.createElement('img');
            img.src = product.thumb;
            img.alt = `${product.brand} ${product.name}`;
            img.width = 56;
            img.height = 70;
            const qtyBadge = document.createElement('span');
            qtyBadge.className = 'co-thumb-chip__qty num';
            qtyBadge.textContent = `×${qty}`;
            pic.append(img, qtyBadge);
            card.append(pic);
          }
          const meta = document.createElement('div');
          meta.className = 'co-thumb-chip__meta';
          const title = document.createElement('span');
          title.className = 'co-thumb-chip__name';
          title.textContent = `${product.brand} ${product.name}${note ? ` (${note})` : ''}`;
          const range = linePriceRange({ unitPriceMin, unitPriceMax }, product);
          const lineRange = range ? { min: range.min * qty, max: range.max * qty } : null;
          const price = document.createElement('strong');
          price.className = 'co-thumb-chip__price num';
          price.textContent = formatRange(lineRange) ?? cfg.basketLabels.priceTBDShort;
          meta.append(title, price);
          card.append(meta);
          return card;
        }),
      );
    }

    const plan = buildOrderPlan(resolved, cfg.usdAzn || 1.7, cfg.customsLimitUsd || 300, lang);
    currentRequiresFin = plan.requiresFin;
    currentHasUnpriced = plan.unpricedCount > 0;
    const isDeferred = Boolean(finDeferInput?.checked);

    if (finWrap && finInput) {
      finWrap.hidden = !plan.requiresFin;
      finInput.disabled = isDeferred;
      finInput.required = plan.requiresFin && !isDeferred;
    }

    const dispatchEl = document.querySelector<HTMLElement>('[data-co-dispatch]');
    if (dispatchEl) dispatchEl.hidden = !plan.hasCrossBorder;

    let cargoMin = 0;
    let cargoMax = 0;
    for (const s of plan.shipments) {
      const est = estimateCargoFeeAzn(s.totalWeightGrams, s.warehouse);
      cargoMin += est.minAzn;
      cargoMax += est.maxAzn;
    }

    const method = (form?.querySelector<HTMLInputElement>('input[name="deliveryMethod"]:checked')?.value === 'courier'
      ? 'courier'
      : 'pickup') as 'pickup' | 'courier';
    const ratio = activePromo ? 1 - activePromo.discountPct / 100 : 1;
    const netMin = Math.max(0, Math.round(plan.totalMinAzn * ratio * 100) / 100);
    const netMax = Math.max(0, Math.round(plan.totalMaxAzn * ratio * 100) / 100);
    const promoSavings = Math.max(0, Math.round((plan.totalMaxAzn - netMax) * 100) / 100);

    const deliverySummary = computeLocalDeliveryFee({
      deliveryMethod: method,
      subtotalAzn: netMax,
      courierBaseFeeAzn: Number(cfg.courierBaseFeeAzn ?? 5),
      freeCourierThresholdAzn: Number(cfg.freeCourierThresholdAzn ?? 150),
    });
    const totalSavings = Math.round((promoSavings + deliverySummary.deliverySavingsAzn) * 100) / 100;

    if (promoHidden) promoHidden.value = activePromo?.code ?? '';

    const subtotalEl = document.querySelector<HTMLElement>('[data-co-subtotal]');
    if (subtotalEl) {
      subtotalEl.textContent = formatRange({ min: plan.totalMinAzn, max: plan.totalMaxAzn }) ?? cfg.basketLabels.priceTBDShort;
    }

    const delStrike = document.querySelector<HTMLElement>('[data-co-delivery-strike]');
    const delFree = document.querySelector<HTMLElement>('[data-co-delivery-free]');
    const delPaid = document.querySelector<HTMLElement>('[data-co-delivery-paid]');
    if (delStrike && delFree && delPaid) {
      if (deliverySummary.isFree) {
        delStrike.hidden = deliverySummary.baseCourierFeeAzn <= 0;
        delStrike.textContent = formatAzn(deliverySummary.baseCourierFeeAzn);
        delFree.hidden = false;
        delPaid.hidden = true;
      } else {
        delStrike.hidden = true;
        delFree.hidden = true;
        delPaid.hidden = false;
        delPaid.textContent = formatAzn(deliverySummary.chargedFeeAzn);
      }
    }

    const savBox = document.querySelector<HTMLElement>('[data-co-savings-box]');
    const savTotal = document.querySelector<HTMLElement>('[data-co-savings-total]');
    const savList = document.querySelector<HTMLElement>('[data-co-savings-list]');
    if (savBox && savTotal && savList) {
      if (totalSavings > 0) {
        savTotal.textContent = `−${formatAzn(totalSavings)}`;
        const rows: HTMLElement[] = [];
        if (deliverySummary.deliverySavingsAzn > 0) {
          const row = document.createElement('div');
          row.className = 'cost-breakdown__row';
          const dt = document.createElement('dt');
          dt.textContent = cfg.basketPage.savingsDeliveryRow;
          const dd = document.createElement('dd');
          dd.className = 'num';
          dd.textContent = `−${formatAzn(deliverySummary.deliverySavingsAzn)}`;
          row.append(dt, dd);
          rows.push(row);
        }
        if (promoSavings > 0 && activePromo) {
          const row = document.createElement('div');
          row.className = 'cost-breakdown__row';
          const dt = document.createElement('dt');
          dt.textContent = `${cfg.basketPage.savingsPromoRow} (${activePromo.code})`;
          const dd = document.createElement('dd');
          dd.className = 'num';
          dd.textContent = `−${formatAzn(promoSavings)}`;
          row.append(dt, dd);
          rows.push(row);
        }
        savList.replaceChildren(...rows);
        savBox.hidden = false;
      } else {
        savBox.hidden = true;
      }
    }

    const cargoBox = document.querySelector<HTMLElement>('[data-co-cargo-box]');
    const cargoTopText = document.querySelector<HTMLElement>('[data-co-cargo-text]');
    const summaryPricing = summarizePricing(
      {
        min: netMin,
        max: netMax,
        pricedLines: plan.pricedLines,
        unpricedLines: plan.unpricedCount,
        hasCrossBorder: plan.hasCrossBorder,
        cargoMinAzn: cargoMin,
        cargoMaxAzn: cargoMax,
      },
      lang,
    );
    if (cargoTopText) {
      const baseCargo = summaryPricing.cargoNote;
      cargoTopText.textContent = method === 'courier' ? `${baseCargo} · ${cfg.labels.courierFeeNote}` : baseCargo;
    }
    if (cargoBox) cargoBox.hidden = !summaryPricing.cargoNote;

    if (groupsEl) {
      groupsEl.replaceChildren(
        ...plan.shipments.map((s) => {
          const box = document.createElement('div');
          box.className = 'parcel-box';
          const head = document.createElement('div');
          head.className = 'parcel-box__head';
          const title = document.createElement('span');
          title.textContent = cfg.labels.parcelLabels[s.parcelType] ?? s.parcelType;
          const eta = document.createElement('span');
          eta.className = 'parcel-box__eta num';
          const est = estimateCargoFeeAzn(s.totalWeightGrams, s.warehouse);
          const estRange = est.maxAzn > 0 ? formatRange({ min: est.minAzn, max: est.maxAzn }) : null;
          eta.textContent = estRange ? `${s.etaText} · ~${estRange}` : s.etaText;
          head.append(title, eta);

          const ul = document.createElement('ul');
          ul.className = 'parcel-box__items';
          for (const lineItem of s.lines) {
            const product = catalogMap.get(lineItem.id);
            if (!product) continue;
            const li = document.createElement('li');
            const range = linePriceRange(
              { unitPriceMin: lineItem.unitPriceMin, unitPriceMax: lineItem.unitPriceMax },
              product,
            );
            const lineRange = range ? { min: range.min * lineItem.qty, max: range.max * lineItem.qty } : null;
            const priceStr = formatRange(lineRange) ?? cfg.basketLabels.priceTBDShort;
            const variantStr = lineItem.note ? ` (${lineItem.note})` : '';
            li.textContent = `${product.brand} ${product.name}${variantStr} ×${lineItem.qty} · ${priceStr}`;
            ul.append(li);
          }
          box.append(head, ul);
          return box;
        }),
      );
    }

    const customsBox = document.querySelector<HTMLElement>('[data-co-customs]');
    const customsText = document.querySelector<HTMLElement>('[data-co-customs-text]');
    const customsFill = document.querySelector<HTMLElement>('[data-co-customs-fill]');
    const customsWarn = document.querySelector<HTMLElement>('[data-co-customs-warn]');
    if (customsBox && customsText && customsFill && customsWarn) {
      customsBox.hidden = !plan.requiresFin;
      if (plan.requiresFin) {
        const limit = cfg.customsLimitUsd || 300;
        customsText.textContent =
          lang === 'ru'
            ? `Таможенный лимит: ~${plan.crossBorderUsd.toFixed(0)} / ${limit} USD`
            : lang === 'en'
              ? `Est. customs limit: ${plan.crossBorderUsd.toFixed(0)} / ${limit} USD`
              : `Gömrük limiti təxmini: ${plan.crossBorderUsd.toFixed(0)} / ${limit} USD`;
        customsFill.style.width = `${Math.min(100, Math.round((plan.crossBorderUsd / limit) * 100))}%`;
        customsFill.dataset.over = plan.exceedsCustomsLimit ? '1' : '0';
        customsWarn.hidden = !plan.exceedsCustomsLimit;
      }
    }

    const qtyWarn = document.querySelector<HTMLElement>('[data-co-qty-warn]');
    if (qtyWarn) qtyWarn.hidden = plan.highQtyItems.length === 0;

    const totalsWrap = document.querySelector<HTMLElement>('[data-co-totals]');
    const totalLabelEl = document.querySelector<HTMLElement>('[data-co-total-label]');
    const totalEl = document.querySelector<HTMLElement>('[data-co-total]');
    const askEl = document.querySelector<HTMLElement>('[data-co-ask]');
    const instEl = document.querySelector<HTMLElement>('[data-co-installment]');
    const cargoSummaryEl = document.querySelector<HTMLElement>('[data-co-cargo-summary]');

    if (totalsWrap) totalsWrap.removeAttribute('aria-busy');
    if (totalLabelEl) totalLabelEl.textContent = summaryPricing.primaryLabel;
    if (totalEl) totalEl.textContent = summaryPricing.primaryAmount || '—';
    if (askEl) {
      askEl.hidden = !summaryPricing.unpricedNote;
      askEl.textContent = summaryPricing.unpricedNote;
    }
    if (instEl) {
      const showInst =
        cfg.installmentMonths > 0 &&
        cfg.installmentTpl &&
        netMin >= (cfg.installmentMinAzn || 100) &&
        plan.unpricedCount === 0;
      instEl.hidden = !showInst;
      if (showInst) {
        const monthly = Math.ceil(netMax / cfg.installmentMonths);
        instEl.textContent = cfg.installmentTpl.replace('{monthly}', String(monthly));
      }
    }
    if (cargoSummaryEl) {
      cargoSummaryEl.hidden = !summaryPricing.cargoNote;
      cargoSummaryEl.textContent =
        method === 'courier' ? `${summaryPricing.cargoNote} · ${cfg.labels.courierFeeNote}` : summaryPricing.cargoNote;
    }

    const costDetailsEl = document.querySelector<HTMLElement>('[data-co-cost-details]');
    const costListEl = document.querySelector<HTMLElement>('[data-co-cost-list]');
    if (costDetailsEl && costListEl) {
      const plus = cfg.plusLabels ?? {};
      const mkRow = (k: string, v: string) => {
        const div = document.createElement('div');
        div.className = 'cost-breakdown__row';
        const dt = document.createElement('dt');
        dt.textContent = k;
        const dd = document.createElement('dd');
        dd.className = 'num';
        dd.textContent = v;
        div.append(dt, dd);
        return div;
      };
      const rows = [
        mkRow(
          plus.costProducts ?? 'Products',
          `${summaryPricing.primaryAmount || '—'}${plan.hasCrossBorder ? ` (~$${plan.crossBorderUsd.toFixed(0)} USD)` : ''}`,
        ),
        mkRow(
          plus.costCargo ?? 'Cargo',
          cargoMax > 0 ? `~${formatRange({ min: cargoMin, max: cargoMax })}` : '0 ₼',
        ),
        mkRow(
          method === 'courier' ? cfg.labels.courier : cfg.labels.pickup,
          method === 'courier'
            ? (deliverySummary.isFree ? cfg.basketPage.deliveryFree : formatAzn(deliverySummary.chargedFeeAzn))
            : cfg.labels.pickupFree,
        ),
      ];
      if (plan.requiresFin) {
        rows.push(
          mkRow(
            'Smart Customs',
            plan.exceedsCustomsLimit ? (plus.costCustomsOver ?? 'Over 300 USD') : (plus.costCustomsOk ?? '0 ₼'),
          ),
        );
      }
      costListEl.replaceChildren(...rows);
      costDetailsEl.hidden = false;
    }

    if (submitBtn) {
      submitBtn.textContent = plan.unpricedCount > 0 ? cfg.labels.submitInquiry : cfg.checkoutUi.payBtn;
    }
  }

  // ---------- Modals Choreography (Add Address -> FIN Help -> Confirm FIN -> Phone OTP) ----------

  function populateModalRayons(cityId: string, selectedRayon = ''): void {
    const rayonSel = addrModalForm?.querySelector<HTMLSelectElement>('select[name="rayon"]');
    if (!rayonSel) return;
    const city = (cfg.azCities as Array<{ id: string; label: string; districts: Array<{ id: string; label: string }> }>).find(
      (c) => c.id === cityId,
    );
    const opts = [new Option(cfg.checkoutUi.addressModal.chooseOpt, '')];
    if (city?.districts?.length) {
      rayonSel.disabled = false;
      for (const d of city.districts) opts.push(new Option(d.label, d.id));
    } else {
      rayonSel.disabled = true;
    }
    rayonSel.replaceChildren(...opts);
    if (selectedRayon) rayonSel.value = selectedRayon;
  }

  function clearModalErrors(): void {
    addrModalForm?.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    addrModalForm?.querySelectorAll<HTMLElement>('[data-m-err]').forEach((el) => {
      el.hidden = true;
      el.textContent = '';
    });
  }

  function setModalError(field: string, msg: string): HTMLElement | null {
    const inp = addrModalForm?.querySelector<HTMLElement>(`[name="${CSS.escape(field)}"]`) ?? null;
    const err = addrModalForm?.querySelector<HTMLElement>(`[data-m-err="${CSS.escape(field)}"]`);
    if (inp) inp.setAttribute('aria-invalid', 'true');
    if (err) {
      err.textContent = msg;
      err.hidden = false;
    }
    return inp;
  }

  function openAddressModal(existing?: SavedAddress): void {
    if (!addrModal || !addrModalForm) return;
    clearModalErrors();
    editingAddressId = existing?.id ?? '';
    const titleEl = addrModal.querySelector<HTMLElement>('[data-addr-modal-title]');
    if (titleEl) {
      titleEl.textContent = existing ? cfg.checkoutUi.addressModal.editTitle : cfg.checkoutUi.addressModal.title;
    }
    const setVal = (name: string, val: string) => {
      const inp = addrModalForm.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${name}"]`);
      if (inp) inp.value = val;
    };
    setVal('firstName', existing?.firstName ?? '');
    setVal('lastName', existing?.lastName ?? '');
    setVal('finCode', existing?.finCode ?? (finInput?.value ?? ''));
    const fCb = addrModalForm.querySelector<HTMLInputElement>('[data-m-fin-foreign]');
    if (fCb) {
      fCb.checked = existing?.finForeignResident ?? Boolean(finForeignInput?.checked);
      const mFin = addrModalForm.querySelector<HTMLInputElement>('input[name="finCode"]');
      if (mFin) mFin.maxLength = fCb.checked ? 6 : 7;
    }
    setVal('phoneLocal', existing ? formatAzLocalMask(existing.phone) : '');
    setVal('city', existing?.city ?? '');
    populateModalRayons(existing?.city ?? '', existing?.rayon ?? '');
    setVal('address', existing?.address ?? '');
    setVal('addressTitle', existing?.addressTitle ?? '');
    const countEl = addrModalForm.querySelector<HTMLElement>('[data-m-addr-count]');
    if (countEl) countEl.textContent = `${(existing?.address ?? '').length} / 250`;

    openDialog(addrModal);
  }

  // Address modal inputs sync
  const mCitySel = addrModalForm?.querySelector<HTMLSelectElement>('select[name="city"]');
  mCitySel?.addEventListener('change', () => populateModalRayons(mCitySel.value));

  const mPhoneInp = addrModalForm?.querySelector<HTMLInputElement>('input[name="phoneLocal"]');
  mPhoneInp?.addEventListener('input', () => {
    mPhoneInp.value = formatAzLocalMask(mPhoneInp.value);
  });

  const mFinInp = addrModalForm?.querySelector<HTMLInputElement>('input[name="finCode"]');
  const mFinForeign = addrModalForm?.querySelector<HTMLInputElement>('[data-m-fin-foreign]');
  mFinInp?.addEventListener('input', () => {
    mFinInp.value = normalizeFinCode(mFinInp.value);
  });
  mFinForeign?.addEventListener('change', () => {
    if (mFinInp) mFinInp.maxLength = mFinForeign.checked ? 6 : 7;
  });

  const mAddrTxt = addrModalForm?.querySelector<HTMLTextAreaElement>('textarea[name="address"]');
  const mAddrCount = addrModalForm?.querySelector<HTMLElement>('[data-m-addr-count]');
  mAddrTxt?.addEventListener('input', () => {
    if (mAddrCount) mAddrCount.textContent = `${mAddrTxt.value.length} / 250`;
  });

  addrModalForm?.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    const nm = t.getAttribute('name');
    if (nm) {
      t.removeAttribute('aria-invalid');
      const err = addrModalForm.querySelector<HTMLElement>(`[data-m-err="${CSS.escape(nm)}"]`);
      if (err) err.hidden = true;
    }
  });

  let pendingAddressDraft: SavedAddress | null = null;
  let otpInterval = 0;

  function finalizeSaveAddress(draft: SavedAddress, phoneVerified: boolean): void {
    const finalAddr: SavedAddress = { ...draft, phoneVerified };
    const idx = savedAddresses.findIndex((a) => a.id === finalAddr.id);
    if (idx >= 0) savedAddresses[idx] = finalAddr;
    else savedAddresses.unshift(finalAddr);
    selectedAddressId = finalAddr.id;
    if(!dbAddresses) writeSavedAddresses(savedAddresses);
    renderSavedAddresses();
    applySavedAddressToForm(finalAddr);

    // Also switch deliveryMethod to courier if they added a street address via modal
    const courierRadio = form?.querySelector<HTMLInputElement>('input[name="deliveryMethod"][value="courier"]');
    if (courierRadio) {
      courierRadio.checked = true;
      toggleDeliveryFields();
    }
    renderSummary();
    hideTooltip();
    closeDialog(phoneOtpModal, { immediate: true });
    closeDialog(finConfirmModal, { immediate: true });
    closeDialog(addrModal);
    toast(cfg.checkoutUi.verifiedPhoneBadge, { type: 'success' });
  }

  async function startPhoneOtpFlow(draft: SavedAddress): Promise<void> {
    if (!phoneOtpModal) {
      finalizeSaveAddress(draft, false);
      return;
    }
    const desc = phoneOtpModal.querySelector<HTMLElement>('[data-otp-desc]');
    const timerEl = phoneOtpModal.querySelector<HTMLElement>('[data-otp-timer]');
    const devBox = phoneOtpModal.querySelector<HTMLElement>('[data-otp-dev-note]');
    const fallbackBox = phoneOtpModal.querySelector<HTMLElement>('[data-otp-fallback-note]');
    const otpForm = phoneOtpModal.querySelector<HTMLFormElement>('[data-otp-form]');
    const errBox = phoneOtpModal.querySelector<HTMLElement>('[data-otp-err]');
    const submitOtp = phoneOtpModal.querySelector<HTMLButtonElement>('[data-otp-submit]');
    const resendBtn = phoneOtpModal.querySelector<HTMLButtonElement>('[data-otp-resend]');
    const digits = [...phoneOtpModal.querySelectorAll<HTMLInputElement>('[data-otp-digit]')];

    if (desc) desc.textContent = cm.checkoutUi.phoneOtpModal.desc(maskAzPhoneForOtp(draft.phone));
    if (errBox) errBox.hidden = true;
    if (devBox) devBox.hidden = true;
    if (fallbackBox) fallbackBox.hidden = true;
    if (otpForm) otpForm.hidden = false;
    digits.forEach((d) => { d.value = ''; });
    if (submitOtp) submitOtp.disabled = true;

    window.clearInterval(otpInterval);
    let secs = 300;
    const tick = () => {
      if (!timerEl) return;
      if (secs > 0) {
        timerEl.textContent = cm.checkoutUi.phoneOtpModal.codeLabel(secs);
        secs -= 1;
      } else {
        timerEl.textContent = cm.checkoutUi.phoneOtpModal.expiredLabel;
        window.clearInterval(otpInterval);
      }
      if (resendBtn) resendBtn.disabled = secs > 240;
    };

    try {
      const res = await fetch('/api/checkout/phone-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'send', phone: draft.phone, lang }),
      });
      const out = (await res.json()) as {
        success?: boolean;
        mode?: 'otp' | 'deferred_carrier_check';
        devCode?: string;
        ttlSeconds?: number;
        error?: string;
      };
      if (!res.ok || !out.success) {
        toast(out.error === 'limit' ? feedback.rate : feedback.error, { type: 'error' });
        return;
      }
      if (out.mode === 'deferred_carrier_check') {
        if (otpForm) otpForm.hidden = true;
        if (fallbackBox) fallbackBox.hidden = false;
      } else {
        secs = out.ttlSeconds ?? 300;
        tick();
        otpInterval = window.setInterval(tick, 1000);
        if (out.devCode && devBox) {
          devBox.textContent = cm.checkoutUi.phoneOtpModal.devPreviewNote(out.devCode);
          devBox.hidden = false;
        }
      }
      openDialog(phoneOtpModal, { allowNested: true, initialFocus: digits[0] });
    } catch {
      toast(feedback.error, { type: 'error' });
    }
  }

  addrModalForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!addrModalForm) return;
    clearModalErrors();
    const fd = new FormData(addrModalForm);
    const ui = cfg.checkoutUi.addressModal;
    const firstName = String(fd.get('firstName') ?? '').trim();
    const lastName = String(fd.get('lastName') ?? '').trim();
    const finForeign = Boolean(mFinForeign?.checked);
    const finCode = normalizeFinCode(String(fd.get('finCode') ?? ''));
    const phoneRaw = String(fd.get('phoneLocal') ?? '').trim();
    const normalizedPhone = normalizeAzPhone(phoneRaw);
    const city = String(fd.get('city') ?? '').trim();
    const rayon = String(fd.get('rayon') ?? '').trim();
    const address = String(fd.get('address') ?? '').trim();
    const addressTitle = String(fd.get('addressTitle') ?? '').trim();

    let firstBad: HTMLElement | null = null;
    if (firstName.length < 2) firstBad ??= setModalError('firstName', ui.errFirstName);
    if (lastName.length < 2) firstBad ??= setModalError('lastName', ui.errLastName);
    if (finCode && !isValidFinCode(finCode, finForeign)) {
      firstBad ??= setModalError('finCode', finForeign ? ui.errFinForeign : ui.errFinCitizen);
    } else if (currentRequiresFin && !finCode) {
      firstBad ??= setModalError('finCode', finForeign ? ui.errFinForeign : ui.errFinCitizen);
    }
    if (!normalizedPhone) firstBad ??= setModalError('phoneLocal', ui.errPhone);
    if (!city) firstBad ??= setModalError('city', ui.errCity);
    if (!rayon) firstBad ??= setModalError('rayon', ui.errRayon);
    if (address.length < 10 || address.length > 250) firstBad ??= setModalError('address', ui.errAddressRange);
    if (addressTitle.length < 2) firstBad ??= setModalError('addressTitle', ui.errAddressTitle);

    if (firstBad) {
      firstBad.focus();
      return;
    }

    const cityObj = (cfg.azCities as Array<{ id: string; label: string; districts: Array<{ id: string; label: string }> }>).find(
      (c) => c.id === city,
    );
    const rayonObj = cityObj?.districts.find((d) => d.id === rayon);

    pendingAddressDraft = {
      id: editingAddressId || `addr_${Date.now().toString(36)}`,
      firstName,
      lastName,
      finCode,
      finForeignResident: finForeign,
      phone: normalizedPhone!,
      phoneVerified: false,
      city,
      cityLabel: cityObj?.label ?? city,
      rayon,
      rayonLabel: rayonObj?.label ?? rayon,
      address,
      addressTitle,
    };

    // Open Nested Modal 3 ("Fin Kodunu Təsdiqlə") if FIN provided, else proceed straight to Phone OTP
    if (finCode && finConfirmModal) {
      const qEl = finConfirmModal.querySelector<HTMLElement>('[data-fin-confirm-q]');
      if (qEl) {
        const tpl =
          lang === 'ru'
            ? `Подтверждаете ПИН-код {fin}?`
            : lang === 'en'
              ? `Do you confirm FIN code {fin}?`
              : `{fin} şəklində daxil etdiyin Fin kodu təsdiqləyirsən?`;
        const parts = tpl.split('{fin}');
        const strong = document.createElement('strong');
        strong.className = 'co-fin-highlight num';
        strong.textContent = finCode;
        qEl.replaceChildren(parts[0] ?? '', strong, parts[1] ?? '');
      }
      openDialog(finConfirmModal, { allowNested: true });
    } else {
      void startPhoneOtpFlow(pendingAddressDraft);
    }
  });

  // FIN Confirm Modal actions
  document.querySelector('[data-fin-confirm-yes]')?.addEventListener('click', () => {
    closeDialog(finConfirmModal, { immediate: true });
    if (pendingAddressDraft) void startPhoneOtpFlow(pendingAddressDraft);
  });
  document.querySelector('[data-fin-confirm-edit]')?.addEventListener('click', () => {
    closeDialog(finConfirmModal, { immediate: true });
    mFinInp?.focus();
  });

  // Phone OTP 6-digit inputs + submit + resend
  if (phoneOtpModal) {
    const digits = [...phoneOtpModal.querySelectorAll<HTMLInputElement>('[data-otp-digit]')];
    const otpForm = phoneOtpModal.querySelector<HTMLFormElement>('[data-otp-form]');
    const submitOtp = phoneOtpModal.querySelector<HTMLButtonElement>('[data-otp-submit]');
    const errBox = phoneOtpModal.querySelector<HTMLElement>('[data-otp-err]');
    const resendBtn = phoneOtpModal.querySelector<HTMLButtonElement>('[data-otp-resend]');
    const fallbackSave = phoneOtpModal.querySelector<HTMLButtonElement>('[data-otp-fallback-save]');

    const updateSubmitState = () => {
      const full = digits.map((d) => d.value).join('');
      if (submitOtp) submitOtp.disabled = !/^\d{6}$/.test(full);
    };

    digits.forEach((inp, idx) => {
      inp.addEventListener('input', () => {
        const clean = inp.value.replace(/\D/g, '');
        if (clean.length > 1) {
          clean.slice(0, 6).split('').forEach((ch, offset) => {
            if (digits[idx + offset]) digits[idx + offset].value = ch;
          });
          digits[Math.min(5, idx + clean.length)]?.focus();
        } else {
          inp.value = clean;
          if (clean && idx < 5) digits[idx + 1]?.focus();
        }
        if (errBox) errBox.hidden = true;
        updateSubmitState();
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !inp.value && idx > 0) {
          digits[idx - 1].value = '';
          digits[idx - 1]?.focus();
          updateSubmitState();
        }
      });
    });

    otpForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!pendingAddressDraft || !submitOtp) return;
      const code = digits.map((d) => d.value).join('');
      if (!/^\d{6}$/.test(code)) return;
      submitOtp.disabled = true;
      try {
        const res = await fetch('/api/checkout/phone-otp', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'verify', phone: pendingAddressDraft.phone, code, lang }),
        });
        if (!res.ok) {
          if (errBox) {
            errBox.textContent = cfg.checkoutUi.phoneOtpModal.errInvalid;
            errBox.hidden = false;
          }
          submitOtp.disabled = false;
          return;
        }
        window.clearInterval(otpInterval);
        finalizeSaveAddress(pendingAddressDraft, true);
      } catch {
        if (errBox) {
          errBox.textContent = feedback.error;
          errBox.hidden = false;
        }
        submitOtp.disabled = false;
      }
    });

    resendBtn?.addEventListener('click', () => {
      if (pendingAddressDraft) void startPhoneOtpFlow(pendingAddressDraft);
    });

    fallbackSave?.addEventListener('click', () => {
      if (pendingAddressDraft) finalizeSaveAddress(pendingAddressDraft, false);
    });

    phoneOtpModal.addEventListener('close', () => window.clearInterval(otpInterval));
  }

  // Global modal open/close triggers on checkout
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-open-addr-modal]')) {
      openAddressModal();
      return;
    }
    if (target.closest('[data-open-fin-help]')) {
      openDialog(finHelpModal);
      return;
    }
    if (target.closest('[data-open-gel-al-help]')) {
      openDialog(gelAlModal);
      return;
    }
    const closeId = target.closest<HTMLElement>('[data-modal-close]')?.dataset.modalClose;
    if (closeId) {
      closeDialog(document.getElementById(closeId)?.closest('dialog') ?? null);
      return;
    }
    if (target instanceof HTMLDialogElement && target.classList.contains('co-modal')) {
      closeDialog(target);
    }
  });

  tipBtn?.addEventListener('click', () => {
    if (!tipBox) return;
    const open = tipBox.hidden;
    tipBox.hidden = !open;
    tipBtn.setAttribute('aria-expanded', String(open));
  });

  pickupCitySelect?.addEventListener('change', () => {
    syncPickupCityFilter();
    renderSummary();
  });

  form.addEventListener('change', () => {
    toggleDeliveryFields();
    hideTooltip();
    renderSummary();
  });
  form.addEventListener('input', (e) => {
    const target = e.target;
    if (target instanceof HTMLInputElement && target.name) {
      target.removeAttribute('aria-invalid');
      const msgEl = form.querySelector<HTMLElement>(`[data-field-err="${CSS.escape(target.name)}"]`);
      if (msgEl) msgEl.hidden = true;
      hideTooltip();
    }
  });

  finInput?.addEventListener('input', () => {
    finInput.value = normalizeFinCode(finInput.value);
  });
  finForeignInput?.addEventListener('change', () => {
    if (finInput) finInput.maxLength = finForeignInput.checked ? 6 : 7;
  });

  function validateClient(fd: FormData): { field: HTMLInputElement | null; missingAddressOnly: boolean } {
    let firstInvalid: HTMLInputElement | null = null;
    const nameVal = String(fd.get('customerName') ?? '').trim();
    const phoneVal = String(fd.get('phone') ?? '').trim();
    const method = String(fd.get('deliveryMethod') ?? 'pickup');
    const addrVal = String(fd.get('address') ?? '').trim();
    const finDeferred = fd.get('finDeferred') === '1';
    const finForeign = fd.get('finForeignResident') === '1';
    const finVal = normalizeFinCode(String(fd.get('finCode') ?? ''));

    const missingAddress = method === 'courier' && addrVal.length < 5;
    if (missingAddress) {
      const field = setFieldError('address', cfg.labels.errAddress);
      firstInvalid ??= field;
    }
    if (nameVal.length < 2) {
      const field = setFieldError('customerName', cfg.labels.errName);
      firstInvalid ??= field;
    }
    if (!normalizeAzPhone(phoneVal)) {
      const field = setFieldError('phone', cfg.labels.errPhone);
      firstInvalid ??= field;
    }
    if (currentRequiresFin && !finDeferred && !isValidFinCode(finVal, finForeign)) {
      const field = setFieldError('finCode', cfg.labels.errFin);
      firstInvalid ??= field;
    }
    const onlyMissingAddress = Boolean(missingAddress && nameVal.length >= 2 && normalizeAzPhone(phoneVal));
    return { field: firstInvalid, missingAddressOnly: onlyMissingAddress };
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!submitBtn || submitBtn.disabled || confirmed || !catalogMap.size) return;
    const displayed = JSON.stringify(lines);
    loadBasketLines();
    if (!lines.length || displayed !== JSON.stringify(lines)) {
      renderSummary();
      toast(feedback.changed, { type: 'warning' });
      if (errEl) {
        errEl.textContent = feedback.changed;
        errEl.hidden = false;
      }
      return;
    }
    clearFieldErrors();

    const fd = new FormData(form);
    const { field: invalidField, missingAddressOnly } = validateClient(fd);
    if (invalidField) {
      if (missingAddressOnly) {
        showTooltip(cm.checkoutUi.selectAddressTooltip);
      } else {
        toast(cfg.labels.errGeneric, { type: 'error' });
      }
      if (errEl) {
        errEl.textContent = missingAddressOnly ? cm.checkoutUi.selectAddressTooltip : cfg.labels.errGeneric;
        errEl.hidden = false;
      }
      invalidField.scrollIntoView({ behavior: 'instant', block: 'center' });
      invalidField.focus();
      return;
    }

    submitBtn.disabled = true;
    const prevLabel = submitBtn.textContent;
    submitBtn.textContent = cfg.labels.submitting;

    try {
      const method = String(fd.get('deliveryMethod') ?? 'pickup') === 'courier' ? 'courier' : 'pickup';
      const payload = {
        lang: cfg.lang,
        customerName: String(fd.get('customerName') ?? ''),
        phone: String(fd.get('phone') ?? ''),
        contact: String(fd.get('contact') ?? ''),
        finCode: fd.get('finDeferred') === '1' ? '' : String(fd.get('finCode') ?? ''),
        finDeferred: fd.get('finDeferred') === '1',
        finForeignResident: fd.get('finForeignResident') === '1',
        deliveryMethod: method,
        address: String(fd.get('address') ?? ''),
        city: String(fd.get('city') ?? ''),
        rayon: String(fd.get('rayon') ?? ''),
        addressTitle: String(fd.get('addressTitle') ?? ''),
        pickupCity: method === 'pickup' ? String(fd.get('pickupCity') ?? 'baku') : '',
        pickupPointId: method === 'pickup' ? String(fd.get('pickupPointId') ?? 'pickup') : '',
        promoCode: String(fd.get('promoCode') ?? ''),
        phoneVerified: fd.get('phoneVerified') === '1',
        customerNote: String(fd.get('customerNote') ?? ''),
        items: lines.map((l) => {
          const product = catalogMap.get(l.id);
          if (!product) throw new Error('unavailable_product');
          const range = linePriceRange(l, product);
          return {
            id: l.id,
            qty: l.qty,
            note: l.note,
            ...(range ? { unitPriceMin: range.min, unitPriceMax: range.max } : { quotedUnpriced: true }),
          };
        }),
      };
      const key = await retryKey(JSON.stringify(payload));
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, idempotencyKey: key }),
      });
      if (res.status === 429) throw new Error('rate_limit');
      const out = (await res.json()) as {
        success?: boolean;
        error?: string;
        issues?: Record<string, string[]>;
        data?: { order: { code: string }; payment: { redirectUrl: string | null } };
      };
      if (!res.ok || !out.success || !out.data?.order) throw out;

      idempotencyKey = '';
      previousPayload = '';
      try { sessionStorage.removeItem(retrySlot); } catch { /* ignore */ }
      try { sessionStorage.removeItem(PROMO_STORAGE_KEY); } catch { /* ignore */ }
      const orderCode = out.data.order.code;
      toast(feedback.order + ' · ' + orderCode, { type: 'success' });
      try {
        confirmed = true;
        const checkedOutKeys = new Set(lines.map((l) => lineKey(l.id, l.note)));
        const rawAll = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
        const allStored = Array.isArray(rawAll) ? rawAll : [];
        const remaining = allStored.filter((l: BasketLine) => !checkedOutKeys.has(lineKey(l.id, l.note)));
        if (remaining.length === 0) localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
      } catch { /* ignore */ }
      if (out.data.payment?.redirectUrl) {
        location.href = out.data.payment.redirectUrl;
        return;
      }
      const phoneDigits = String(fd.get('phone') ?? '').replace(/\D/g, '').slice(-4);
      if (gridWrap) gridWrap.hidden = true;
      if (doneBox) {
        doneBox.hidden = false;
        doneBox.scrollIntoView({ behavior: 'instant', block: 'center' });
      }
      const doneTitleEl = document.querySelector<HTMLElement>('[data-done-title]');
      const doneHintEl = document.querySelector<HTMLElement>('[data-done-hint]');
      if (doneTitleEl) {
        doneTitleEl.textContent = currentHasUnpriced ? cfg.labels.doneTitleInquiry : cfg.labels.doneTitle;
      }
      if (doneHintEl) {
        doneHintEl.textContent = currentHasUnpriced ? cfg.labels.doneHintInquiry : cfg.labels.doneHint;
      }
      const codeEl = document.querySelector<HTMLElement>('[data-done-code]');
      if (codeEl) codeEl.textContent = orderCode;
      const copyButton = doneBox?.querySelector<HTMLButtonElement>('[data-copy-code]');
      if (copyButton) copyButton.dataset.copyCode = orderCode;
      const lookup = document.querySelector<HTMLFormElement>('[data-track-form]');
      if (lookup) {
        (lookup.elements.namedItem('code') as HTMLInputElement).value = orderCode;
        (lookup.elements.namedItem('phone4') as HTMLInputElement).value = phoneDigits;
      }
      const waLink = document.querySelector<HTMLAnchorElement>('[data-done-wa]');
      if (waLink) {
        const msg = `${feedback.orderMessage} · ${orderCode}`;
        waLink.href = `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(msg)}`;
      }
    } catch (err) {
      const code = (err as { error?: string })?.error ?? (err instanceof Error ? err.message : 'error');
      let focusTarget: HTMLInputElement | null = null;
      if (code === 'invalid_phone') focusTarget = setFieldError('phone', cfg.labels.errPhone);
      else if (code === 'fin_required') focusTarget = setFieldError('finCode', cfg.labels.errFin);
      else if (code === 'address_required') {
        focusTarget = setFieldError('address', cfg.labels.errAddress);
        showTooltip(cfg.checkoutUi.selectAddressTooltip);
      } else if (code === 'validation_failed') {
        const issues = (err as { issues?: Record<string, string[]> })?.issues ?? {};
        if (issues.customerName) focusTarget = setFieldError('customerName', cfg.labels.errName);
        if (issues.phone) focusTarget = focusTarget ?? setFieldError('phone', cfg.labels.errPhone);
      }
      if (errEl) {
        errEl.textContent =
          code === 'invalid_phone'
            ? cfg.labels.errPhone
            : code === 'fin_required'
              ? cfg.labels.errFin
              : code === 'address_required'
                ? cfg.labels.errAddress
                : code === 'validation_failed'
                  ? cfg.labels.errGeneric
                  : code === 'rate_limit'
                    ? feedback.rate
                    : code === 'zoll_routing_forbidden'
                      ? feedback.route
                      : feedback.error;
        errEl.hidden = false;
      }
      if (errEl && /^(insufficient_stock|invalid_variant_price|unknown_product|unavailable_product|idempotency_conflict)/.test(code)) {
        errEl.textContent = {
          az: 'Səbətdəki məlumat dəyişib. Məhsulu, qiyməti və sayı yenidən yoxlayın.',
          en: 'Your basket has changed. Check the item, price and quantity before trying again.',
          ru: 'Корзина изменилась. Проверьте товар, цену и количество перед повторной отправкой.',
        }[lang];
      }
      if (errEl && code.startsWith('insufficient_stock')) errEl.textContent = feedback.limit;
      toast(errEl?.textContent || feedback.error, { type: 'error' });
      if (focusTarget) {
        focusTarget.scrollIntoView({ behavior: 'instant', block: 'center' });
        focusTarget.focus();
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = prevLabel;
      if (!confirmed) refreshBasket();
    }
  });

  function refreshBasket() {
    if (confirmed || !catalogMap.size || submitBtn?.disabled) return;
    loadBasketLines();
    activePromo = readPromo();
    renderSummary();
  }

  window.addEventListener('irzano:basket-change', refreshBasket);
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) refreshBasket();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refreshBasket();
  });

  async function init(): Promise<void> {
    if (loadErrBox) loadErrBox.hidden = true;
    try {
      const list = await catalogFeed();
      catalogMap = new Map(list.map((p) => [p.id, p]));
      loadBasketLines();
      renderSavedAddresses();
      if (savedAddresses[0]) {
        const preserved=Array.from(form!.querySelectorAll<HTMLInputElement>('input')).filter(i=>i.value && i.value!==i.defaultValue && i.type!=='radio' && i.type!=='checkbox' && i.type!=='hidden').map(i=>[i,i.value] as const);
        applySavedAddressToForm(savedAddresses[0]);
        for(const [input,value] of preserved) input.value=value;
        if (phoneInput && phoneInput.value !== savedAddresses[0].phone) {
          if (phoneVerifiedHidden) phoneVerifiedHidden.value = '0';
          if (verifiedPhonePill) verifiedPhonePill.hidden = true;
          if (verifiedStrip && !savedAddresses[0].finCode) verifiedStrip.hidden = true;
        }
      }
      syncPickupCityFilter();
      toggleDeliveryFields();
      renderSummary();
      if (lines.length > 0) {
        trackEvent('checkout_start', { meta: { items: lines.length }, fbqEvent: 'InitiateCheckout' });
      }
    } catch {
      toast(feedback.error, { type: 'error' });
      if (loadErrBox) loadErrBox.hidden = false;
      if (gridWrap) gridWrap.hidden = true;
    }
  }

  retryBtn?.addEventListener('click', () => void init());
  void init();
}

initCheckout();
document.addEventListener('astro:page-load', initCheckout);
