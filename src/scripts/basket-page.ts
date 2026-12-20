import { actions } from '../i18n/actions';
import {
  MAX_QTY,
  addLine,
  findWeightHeadroomSuggestions,
  isLineSelected,
  lineKey,
  linePriceRange,
  removeLineByKey,
  restoreLine,
  sanitizeLines,
  selectWithinCustomsLimit,
  setAllSelected,
  setQtyByKey,
  toggleLineSelected,
  type BasketLine,
} from '../lib/basket';
import {
  buildOrderPlan,
  estimateCargoFeeAzn,
  estimateDeliveryWindow,
  type OrderableProduct,
} from '../lib/checkout';
import { formatAzn, formatRange, summarizePricing } from '../lib/price';
import { computeLocalDeliveryFee, normalizePromoCode } from '../lib/promo';
import type { Lang } from '../lib/types';
import { catalogFeed } from './catalog-feed';
import { toast } from './toast';

interface CatalogCardItem extends OrderableProduct {
  slug: string;
  thumb: string | null;
  inStockBaku: boolean;
  shortSpec?: string;
  singleVariant?: boolean;
  isCollage?: boolean;
}

interface AppliedPromoState {
  code: string;
  discountPct: number;
}

const STORAGE_KEY = 'irzano-basket-v1';
const PROMO_STORAGE_KEY = 'irzano-promo-v1';

function readPromoStorage(): AppliedPromoState | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(PROMO_STORAGE_KEY) || 'null') as Partial<AppliedPromoState> | null;
    if (raw && typeof raw.code === 'string' && raw.code && Number(raw.discountPct) > 0) {
      return { code: raw.code, discountPct: Number(raw.discountPct) };
    }
  } catch { /* ignore */ }
  return null;
}

function writePromoStorage(promo: AppliedPromoState | null): void {
  try {
    if (!promo) sessionStorage.removeItem(PROMO_STORAGE_KEY);
    else sessionStorage.setItem(PROMO_STORAGE_KEY, JSON.stringify(promo));
  } catch { /* ignore */ }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function initBasketPage(): void {
  const root = document.querySelector<HTMLElement>('[data-basket-page-root]');
  if (!root || root.dataset.bound === '1') return;
  root.dataset.bound = '1';

  const cfg = JSON.parse(document.querySelector('#basket-page-config')?.textContent ?? '{}');
  const lang = (cfg.lang || 'az') as Lang;
  const lbl = cfg.labels;
  const feedback = actions(lang);

  const headingEl = root.querySelector<HTMLElement>('[data-cart-heading]');
  const topActions = root.querySelector<HTMLElement>('[data-cart-top-actions]');
  const selectAllCb = root.querySelector<HTMLInputElement>('[data-cart-select-all]');
  const clearSelectedBtn = root.querySelector<HTMLButtonElement>('[data-cart-clear-selected]');
  const customsWrap = root.querySelector<HTMLElement>('[data-cart-customs]');
  const customsText = root.querySelector<HTMLElement>('[data-cart-customs-text]');
  const customsFill = root.querySelector<HTMLElement>('[data-cart-customs-fill]');
  const customsWarn = root.querySelector<HTMLElement>('[data-cart-customs-warn]');
  const splitBtn = root.querySelector<HTMLButtonElement>('[data-cart-split-customs]');
  const emptyBox = root.querySelector<HTMLElement>('[data-cart-empty]');
  const gridBox = root.querySelector<HTMLElement>('[data-cart-grid]');
  const groupsBox = root.querySelector<HTMLElement>('[data-cart-groups]');
  const headroomWrap = root.querySelector<HTMLElement>('[data-cart-headroom]');
  const headroomTitle = root.querySelector<HTMLElement>('[data-cart-headroom-title]');
  const headroomList = root.querySelector<HTMLElement>('[data-cart-headroom-list]');
  const recoWrap = root.querySelector<HTMLElement>('[data-cart-reco]');
  const recoTrack = root.querySelector<HTMLElement>('[data-cart-reco-track]');
  const recoPrev = root.querySelector<HTMLButtonElement>('[data-reco-prev]');
  const recoNext = root.querySelector<HTMLButtonElement>('[data-reco-next]');

  const promoForm = root.querySelector<HTMLFormElement>('[data-promo-form]');
  const promoInput = root.querySelector<HTMLInputElement>('[data-promo-input]');
  const promoSubmit = root.querySelector<HTMLButtonElement>('[data-promo-submit]');
  const promoErr = root.querySelector<HTMLElement>('[data-promo-err]');
  const promoChip = root.querySelector<HTMLElement>('[data-promo-chip]');
  const promoCodeText = root.querySelector<HTMLElement>('[data-promo-code-text]');
  const promoPctText = root.querySelector<HTMLElement>('[data-promo-pct-text]');
  const promoRemove = root.querySelector<HTMLButtonElement>('[data-promo-remove]');

  const sumSubtotal = root.querySelector<HTMLElement>('[data-sum-subtotal]');
  const sumDeliveryStrike = root.querySelector<HTMLElement>('[data-sum-delivery-strike]');
  const sumDeliveryFree = root.querySelector<HTMLElement>('[data-sum-delivery-free]');
  const sumDeliveryPaid = root.querySelector<HTMLElement>('[data-sum-delivery-paid]');
  const tipToggle = root.querySelector<HTMLButtonElement>('[data-delivery-tip-toggle]');
  const tipBox = root.querySelector<HTMLElement>('[data-delivery-tip-box]');
  const sumSavingsBox = root.querySelector<HTMLElement>('[data-sum-savings-box]');
  const sumSavingsTotal = root.querySelector<HTMLElement>('[data-sum-savings-total]');
  const sumSavingsList = root.querySelector<HTMLElement>('[data-sum-savings-list]');
  const sumTotal = root.querySelector<HTMLElement>('[data-sum-total]');
  const sumCargoNote = root.querySelector<HTMLElement>('[data-sum-cargo-note]');
  const sumNoneWarn = root.querySelector<HTMLElement>('[data-sum-none-warn]');
  const confirmLink = root.querySelector<HTMLAnchorElement>('[data-cart-confirm]');

  let catalogMap = new Map<string, CatalogCardItem>();
  let lines: BasketLine[] = [];
  let activePromo: AppliedPromoState | null = readPromoStorage();

  function readStorage(): BasketLine[] {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      return catalogMap.size > 0 ? sanitizeLines(raw, new Set(catalogMap.keys())) : [];
    } catch {
      return [];
    }
  }

  function writeStorage(next: BasketLine[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      lines = next;
      window.dispatchEvent(new Event('storage'));
      render();
    } catch {
      toast(feedback.storage, { type: 'error' });
    }
  }

  function renderHeading(count: number): void {
    if (!headingEl) return;
    headingEl.textContent =
      lang === 'ru'
        ? `Моя корзина (${count})`
        : lang === 'en'
          ? `My Basket (${count})`
          : `Səbətim (${count} məhsul)`;
  }

  function renderRecommendations(): void {
    if (!recoWrap || !recoTrack) return;
    const inCart = new Set(lines.map((l) => l.id));
    const inCartBrands = new Set(
      lines.map((l) => catalogMap.get(l.id)?.brand).filter((b): b is string => Boolean(b)),
    );
    const candidates = Array.from(catalogMap.values())
      .filter((p) => !inCart.has(p.id) && p.priceMin !== null && p.priceMin > 0 && !(p.fulfillmentMode === 'baku_stock' && !p.inStockBaku))
      .sort((a, b) => {
        const aScore = (a.inStockBaku ? 3 : 0) + (inCartBrands.has(a.brand) ? 2 : 0) + (a.priceMin && a.priceMin <= 140 ? 1 : 0);
        const bScore = (b.inStockBaku ? 3 : 0) + (inCartBrands.has(b.brand) ? 2 : 0) + (b.priceMin && b.priceMin <= 140 ? 1 : 0);
        return bScore - aScore;
      })
      .slice(0, 12);

    if (!candidates.length) {
      recoWrap.hidden = true;
      return;
    }

    recoTrack.replaceChildren(
      ...candidates.map((p) => {
        const href = `${cfg.productBase}${p.slug}`;
        const pic = el(
          'a',
          { className: 'cart-reco-card__pic', href },
          p.thumb ? [el('img', { src: p.thumb, alt: `${p.brand} ${p.name}`, width: 160, height: 200, loading: 'lazy' })] : [],
        );
        if (p.inStockBaku) {
          pic.append(el('span', { className: 'cart-reco-card__baku', textContent: lbl.product.inBaku }));
        }
        const priceStr = formatRange({ min: p.priceMin ?? 0, max: p.priceMax ?? p.priceMin ?? 0 }) ?? '';
        const addBtn = el('button', {
          type: 'button',
          className: 'btn btn--outline btn--small cart-reco-card__btn',
        });
        addBtn.dataset.recoAdd = p.id;
        addBtn.dataset.variant = p.singleVariant && p.shortSpec ? p.shortSpec : '';
        addBtn.textContent = lbl.product.add;

        return el('article', { className: 'cart-reco-card' }, [
          pic,
          el('div', { className: 'cart-reco-card__body' }, [
            el('p', { className: 'cart-reco-card__brand', textContent: p.brand }),
            el('h3', { className: 'cart-reco-card__name' }, [el('a', { href, textContent: p.name })]),
            el('p', { className: 'cart-reco-card__price num', textContent: priceStr }),
            addBtn,
          ]),
        ]);
      }),
    );
    recoWrap.hidden = false;
  }

  function render(): void {
    const known = lines.flatMap((l) => {
      const item = catalogMap.get(l.id);
      return item ? [{ line: l, item }] : [];
    });
    const totalCount = known.reduce((s, e) => s + e.line.qty, 0);
    renderHeading(totalCount);

    const empty = known.length === 0;
    if (emptyBox) emptyBox.hidden = !empty;
    if (gridBox) gridBox.hidden = empty;
    if (topActions) topActions.hidden = empty;
    if (empty) {
      if (customsWrap) customsWrap.hidden = true;
      return;
    }

    const selectedEntries = known.filter(({ line }) => isLineSelected(line));
    const selectedLines = selectedEntries.map(({ line }) => line);
    if (selectAllCb) {
      selectAllCb.checked = selectedEntries.length === known.length;
      selectAllCb.indeterminate = selectedEntries.length > 0 && selectedEntries.length < known.length;
    }

    const usdAzn = cfg.usdAzn > 0 ? cfg.usdAzn : 1.7;
    const limitUsd = cfg.customsLimitUsd > 0 ? cfg.customsLimitUsd : 300;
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
      lang,
    );

    if (customsWrap && customsText && customsFill && customsWarn) {
      customsWrap.hidden = !plan.requiresFin;
      if (plan.requiresFin) {
        customsText.textContent = lbl.basket.customsGauge
          ? (lang === 'ru'
              ? `Таможенный лимит: ~${plan.crossBorderUsd.toFixed(0)} / ${limitUsd} USD`
              : lang === 'en'
                ? `Est. customs limit: ${plan.crossBorderUsd.toFixed(0)} / ${limitUsd} USD`
                : `Gömrük limiti təxmini: ${plan.crossBorderUsd.toFixed(0)} / ${limitUsd} USD`)
          : '';
        customsFill.style.width = `${Math.min(100, Math.round((plan.crossBorderUsd / limitUsd) * 100))}%`;
        customsFill.dataset.over = plan.exceedsCustomsLimit ? '1' : '0';
        customsWarn.hidden = !plan.exceedsCustomsLimit;
        if (splitBtn) splitBtn.hidden = !plan.exceedsCustomsLimit;
      }
    }

    // Group items visually by parcel type (Baku vs EU Dry vs EU Liquid vs UK)
    const groupOrder = ['baku_stock', 'eu_dry', 'uk_dry', 'eu_liquid', 'uk_liquid'] as const;
    const buckets = new Map<string, typeof known>();
    for (const entry of known) {
      const p = entry.item;
      const gKey =
        p.fulfillmentMode === 'baku_stock' || p.inStockBaku
          ? 'baku_stock'
          : p.sourceCountry === 'GB'
            ? p.cargoClass === 'perfume_aerosol_liquid'
              ? 'uk_liquid'
              : 'uk_dry'
            : p.cargoClass === 'perfume_aerosol_liquid'
              ? 'eu_liquid'
              : 'eu_dry';
      const arr = buckets.get(gKey) ?? [];
      arr.push(entry);
      buckets.set(gKey, arr);
    }

    if (groupsBox) {
      const groupNodes: HTMLElement[] = [];
      for (const gKey of groupOrder) {
        const list = buckets.get(gKey);
        if (!list?.length) continue;
        const parcelTitle = lbl.checkout.parcelLabels?.[gKey] ?? gKey;
        const deliveryWin = estimateDeliveryWindow(gKey, new Date(), lang);
        const groupHead = el('div', { className: 'cart-group__head' }, [
          el('span', { className: 'cart-group__title', textContent: parcelTitle }),
          el('span', { className: 'cart-group__eta num', textContent: deliveryWin.label }),
        ]);

        const strip = el('div', { className: 'cart-group__strip' }, [
          el('span', {
            className: 'cart-group__strip-badge',
            textContent: gKey === 'baku_stock' ? lbl.page.freeShippingBadge : lbl.page.inBakuFast.replace('Bakı Anbarı · Sürətli təhvil', deliveryWin.label),
          }),
        ]);
        if (gKey === 'baku_stock') {
          strip.firstElementChild!.textContent = lbl.page.freeShippingBadge;
        } else {
          strip.firstElementChild!.textContent = `${lbl.page.estDelivery}: ${deliveryWin.label}`;
        }

        const ul = el(
          'ul',
          { className: 'cart-group__list' },
          list.map(({ line, item }) => {
            const key = lineKey(line.id, line.note);
            const selected = isLineSelected(line);
            const unitRange = linePriceRange(line, item);
            const lineMax = unitRange ? unitRange.max * line.qty : 0;
            const lineMin = unitRange ? unitRange.min * line.qty : 0;
            const discountPct = activePromo && unitRange ? activePromo.discountPct : 0;
            const netMin = discountPct > 0 ? Math.round(lineMin * (1 - discountPct / 100) * 100) / 100 : lineMin;
            const netMax = discountPct > 0 ? Math.round(lineMax * (1 - discountPct / 100) * 100) / 100 : lineMax;
            const savedAmt = Math.round((lineMax - netMax) * 100) / 100;

            const cb = el('input', { type: 'checkbox', checked: selected });
            cb.dataset.cartAction = 'select';
            cb.setAttribute('aria-label', `${item.brand} ${item.name}`);

            const href = `${cfg.productBase}${item.slug}`;
            const pic = el(
              'a',
              { className: 'cart-item__pic', href },
              item.thumb ? [el('img', { src: item.thumb, alt: `${item.brand} ${item.name}`, width: 84, height: 105, loading: 'lazy' })] : [],
            );

            const metaChildren: (Node | string)[] = [
              el('span', { className: 'cart-item__brand', textContent: item.brand }),
              el('a', { className: 'cart-item__name', href, textContent: item.name }),
            ];
            if (line.note.trim() || (item.singleVariant && item.shortSpec)) {
              metaChildren.push(el('span', { className: 'cart-item__variant', textContent: line.note.trim() || item.shortSpec || '' }));
            }
            metaChildren.push(
              el('span', {
                className: 'cart-item__eta num',
                textContent: `${lbl.page.estDelivery}: ${deliveryWin.label}`,
              }),
            );

            const qtyDec = el('button', { type: 'button', textContent: '−' });
            qtyDec.dataset.cartAction = 'dec';
            qtyDec.setAttribute('aria-label', lbl.basket.decrease);
            const qtyOut = el('output', { textContent: String(line.qty) });
            const qtyInc = el('button', { type: 'button', textContent: '+' });
            qtyInc.dataset.cartAction = 'inc';
            qtyInc.setAttribute('aria-label', lbl.basket.increase);
            const stepper = el('div', { className: 'qty' }, [qtyDec, qtyOut, qtyInc]);

            const rmBtn = el('button', { type: 'button', className: 'cart-item__remove', textContent: lbl.basket.remove });
            rmBtn.dataset.cartAction = 'remove';

            const priceWrap = el('div', { className: 'cart-item__prices' });
            if (unitRange) {
              if (savedAmt > 0) {
                priceWrap.append(
                  el('s', { className: 'cart-item__old-price num', textContent: formatRange({ min: lineMin, max: lineMax }) ?? '' }),
                  el('strong', { className: 'cart-item__price num', textContent: formatRange({ min: netMin, max: netMax }) ?? '' }),
                  el('span', { className: 'cart-item__saved num', textContent: `−${formatAzn(savedAmt)}` }),
                );
              } else {
                priceWrap.append(
                  el('strong', { className: 'cart-item__price num', textContent: formatRange({ min: lineMin, max: lineMax }) ?? '' }),
                );
              }
            } else {
              priceWrap.append(el('span', { className: 'cart-item__tbd', textContent: lbl.basket.priceTBDShort }));
            }

            const li = el('li', { className: 'cart-item' }, [
              el('label', { className: 'cart-item__check' }, [cb]),
              pic,
              el('div', { className: 'cart-item__info' }, metaChildren),
              el('div', { className: 'cart-item__right' }, [rmBtn, stepper, priceWrap]),
            ]);
            li.dataset.key = key;
            li.dataset.selected = selected ? '1' : '0';
            return li;
          }),
        );

        groupNodes.push(el('section', { className: 'cart-group' }, [groupHead, strip, ul]));
      }
      groupsBox.replaceChildren(...groupNodes);
    }

    // Weight headroom upsell (< 250g EU dry)
    const euDry = plan.shipments.find((s) => s.parcelType === 'eu_dry');
    if (headroomWrap && headroomTitle && headroomList) {
      if (euDry && euDry.totalWeightGrams > 0 && euDry.totalWeightGrams < 250) {
        const exclude = new Set(lines.map((l) => l.id));
        const { freeGrams, items: sgList } = findWeightHeadroomSuggestions(euDry.totalWeightGrams, Array.from(catalogMap.values()), exclude, 3);
        if (sgList.length) {
          const unitG = lang === 'ru' ? 'г' : lang === 'en' ? 'g' : 'q';
          headroomTitle.textContent =
            lang === 'ru'
              ? `В вашей сухой посылке из Германии свободно ~${freeGrams} г без доплаты за вес`
              : lang === 'en'
                ? `Your EU dry parcel has ~${freeGrams} g left within its current weight bracket`
                : `Almaniya quru bağlamanızda əlavə karqo haqqı olmadan ~${freeGrams} q yer qalıb`;
          headroomList.replaceChildren(
            ...sgList.map((sg) => {
              const priceStr = formatRange({ min: sg.priceMin ?? 0, max: sg.priceMax ?? sg.priceMin ?? 0 }) ?? '';
              const addBtn = el('button', { type: 'button', className: 'btn btn--soft btn--small', textContent: lbl.product.addCompact });
              addBtn.dataset.recoAdd = sg.id;
              return el('div', { className: 'headroom-item' }, [
                el('div', { className: 'headroom-item__meta' }, [
                  el('a', { href: `${cfg.productBase}${sg.slug}`, textContent: `${sg.brand} ${sg.name}` }),
                  el('span', { className: 'num', textContent: `${priceStr} · ${sg.weightGrams} ${unitG}` }),
                ]),
                addBtn,
              ]);
            }),
          );
          headroomWrap.hidden = false;
        } else {
          headroomWrap.hidden = true;
        }
      } else {
        headroomWrap.hidden = true;
      }
    }

    // Promo chip state
    if (promoChip && promoCodeText && promoPctText) {
      if (activePromo) {
        promoCodeText.textContent = activePromo.code;
        promoPctText.textContent = `-${activePromo.discountPct}%`;
        promoChip.hidden = false;
      } else {
        promoChip.hidden = true;
      }
    }

    // Totals & savings summary
    const ratio = activePromo ? 1 - activePromo.discountPct / 100 : 1;
    const netMin = Math.max(0, Math.round(plan.totalMinAzn * ratio * 100) / 100);
    const netMax = Math.max(0, Math.round(plan.totalMaxAzn * ratio * 100) / 100);
    const promoSavings = Math.max(0, Math.round((plan.totalMaxAzn - netMax) * 100) / 100);

    const deliverySummary = computeLocalDeliveryFee({
      deliveryMethod: 'pickup',
      subtotalAzn: netMax,
      courierBaseFeeAzn: Number(cfg.courierBaseFeeAzn ?? 5),
      freeCourierThresholdAzn: Number(cfg.freeCourierThresholdAzn ?? 150),
    });

    const totalSavings = Math.round((promoSavings + deliverySummary.deliverySavingsAzn) * 100) / 100;

    if (sumSubtotal) {
      sumSubtotal.textContent = selectedLines.length === 0 ? '0 ₼' : (formatRange({ min: plan.totalMinAzn, max: plan.totalMaxAzn }) ?? lbl.basket.priceTBDShort);
    }
    if (sumDeliveryStrike && sumDeliveryFree && sumDeliveryPaid) {
      if (selectedLines.length === 0) {
        sumDeliveryStrike.hidden = true;
        sumDeliveryFree.hidden = true;
        sumDeliveryPaid.hidden = false;
        sumDeliveryPaid.textContent = '0 ₼';
      } else if (deliverySummary.isFree) {
        sumDeliveryStrike.hidden = deliverySummary.baseCourierFeeAzn <= 0;
        sumDeliveryStrike.textContent = formatAzn(deliverySummary.baseCourierFeeAzn);
        sumDeliveryFree.hidden = false;
        sumDeliveryPaid.hidden = true;
      } else {
        sumDeliveryStrike.hidden = true;
        sumDeliveryFree.hidden = true;
        sumDeliveryPaid.hidden = false;
        sumDeliveryPaid.textContent = formatAzn(deliverySummary.chargedFeeAzn);
      }
    }

    if (sumSavingsBox && sumSavingsTotal && sumSavingsList) {
      if (selectedLines.length > 0 && totalSavings > 0) {
        sumSavingsTotal.textContent = `−${formatAzn(totalSavings)}`;
        const rows: HTMLElement[] = [];
        if (deliverySummary.deliverySavingsAzn > 0) {
          rows.push(
            el('div', { className: 'cost-breakdown__row' }, [
              el('dt', { textContent: lbl.page.savingsDeliveryRow }),
              el('dd', { className: 'num', textContent: `−${formatAzn(deliverySummary.deliverySavingsAzn)}` }),
            ]),
          );
        }
        if (promoSavings > 0 && activePromo) {
          rows.push(
            el('div', { className: 'cost-breakdown__row' }, [
              el('dt', { textContent: `${lbl.page.savingsPromoRow} (${activePromo.code})` }),
              el('dd', { className: 'num', textContent: `−${formatAzn(promoSavings)}` }),
            ]),
          );
        }
        sumSavingsList.replaceChildren(...rows);
        sumSavingsBox.hidden = false;
      } else {
        sumSavingsBox.hidden = true;
      }
    }

    let cargoMin = 0;
    let cargoMax = 0;
    for (const s of plan.shipments) {
      const est = estimateCargoFeeAzn(s.totalWeightGrams, s.warehouse);
      cargoMin += est.minAzn;
      cargoMax += est.maxAzn;
    }
    const pricing = summarizePricing(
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

    if (sumTotal) {
      sumTotal.textContent = selectedLines.length === 0 ? '0 ₼' : (pricing.primaryAmount || lbl.basket.priceTBDShort);
    }
    if (sumCargoNote) {
      sumCargoNote.hidden = selectedLines.length === 0 || !pricing.cargoNote;
      sumCargoNote.textContent = pricing.cargoNote;
    }
    if (sumNoneWarn) sumNoneWarn.hidden = selectedLines.length > 0;
    if (confirmLink) {
      if (selectedLines.length === 0) {
        confirmLink.setAttribute('aria-disabled', 'true');
        confirmLink.tabIndex = -1;
      } else {
        confirmLink.removeAttribute('aria-disabled');
        confirmLink.removeAttribute('tabindex');
      }
    }

    renderRecommendations();
  }

  // Interactive events
  selectAllCb?.addEventListener('change', () => {
    writeStorage(setAllSelected(lines, selectAllCb.checked));
  });

  clearSelectedBtn?.addEventListener('click', () => {
    const remaining = lines.filter((l) => !isLineSelected(l));
    writeStorage(remaining);
  });

  splitBtn?.addEventListener('click', () => {
    const usdAzn = cfg.usdAzn > 0 ? cfg.usdAzn : 1.7;
    const limitUsd = cfg.customsLimitUsd > 0 ? cfg.customsLimitUsd : 300;
    const res = selectWithinCustomsLimit(lines, (id) => catalogMap.get(id), usdAzn, limitUsd);
    if (res.uncheckedCount > 0) {
      writeStorage(res.lines);
      toast(
        lang === 'ru'
          ? `${res.uncheckedCount} поз. отложены для следующего заказа`
          : lang === 'en'
            ? `${res.uncheckedCount} item(s) saved for next order`
            : `${res.uncheckedCount} məhsul növbəti sifariş üçün saxlanıldı`,
        { type: 'success' },
      );
    }
  });

  groupsBox?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const btn = target.closest<HTMLButtonElement>('[data-cart-action]');
    const row = target.closest<HTMLElement>('[data-key]');
    const key = row?.dataset.key;
    if (!btn || !key) return;
    const action = btn.dataset.cartAction;
    const idx = lines.findIndex((l) => lineKey(l.id, l.note) === key);
    const cur = lines[idx];
    if (!cur) return;
    const item = catalogMap.get(cur.id);
    const label = item ? `${item.brand} ${item.name}` : '';

    if (action === 'remove' || (action === 'dec' && cur.qty === 1)) {
      writeStorage(removeLineByKey(lines, key));
      toast(feedback.removed(label), {
        type: 'info',
        key,
        action: {
          label: feedback.undo,
          run: () => {
            writeStorage(restoreLine(lines, cur, idx));
            toast(feedback.restored);
          },
        },
      });
    } else if (action === 'inc') {
      if (cur.qty >= MAX_QTY) {
        toast(feedback.limit, { type: 'warning' });
        return;
      }
      writeStorage(setQtyByKey(lines, key, cur.qty + 1));
    } else if (action === 'dec') {
      writeStorage(setQtyByKey(lines, key, cur.qty - 1));
    }
  });

  groupsBox?.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.dataset.cartAction !== 'select') return;
    const key = input.closest<HTMLElement>('[data-key]')?.dataset.key;
    if (!key) return;
    writeStorage(toggleLineSelected(lines, key));
  });

  root.addEventListener('click', (e) => {
    const addBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-reco-add]');
    if (!addBtn?.dataset.recoAdd) return;
    const id = addBtn.dataset.recoAdd;
    const variant = addBtn.dataset.variant ?? '';
    const item = catalogMap.get(id);
    if (!item) return;
    const next = addLine(lines, id, 1, variant);
    writeStorage(next);
    const orig = addBtn.textContent;
    addBtn.textContent = lbl.addedBtn;
    addBtn.classList.add('is-added');
    window.setTimeout(() => {
      addBtn.textContent = orig;
      addBtn.classList.remove('is-added');
    }, 2000);
    toast(feedback.added(`${item.brand} ${item.name}`), { type: 'success' });
  });

  recoPrev?.addEventListener('click', () => {
    recoTrack?.scrollBy({ left: -320, behavior: 'smooth' });
  });
  recoNext?.addEventListener('click', () => {
    recoTrack?.scrollBy({ left: 320, behavior: 'smooth' });
  });

  tipToggle?.addEventListener('click', () => {
    if (!tipBox) return;
    const nextOpen = tipBox.hidden;
    tipBox.hidden = !nextOpen;
    tipToggle.setAttribute('aria-expanded', String(nextOpen));
  });

  promoForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!promoInput || !promoSubmit) return;
    const code = normalizePromoCode(promoInput.value);
    if (promoErr) promoErr.hidden = true;
    const subtotal = lines.filter(isLineSelected).reduce((sum, l) => {
      const item = catalogMap.get(l.id);
      if (!item) return sum;
      const r = linePriceRange(l, item);
      return sum + (r ? r.max * l.qty : 0);
    }, 0);
    promoSubmit.disabled = true;
    try {
      const res = await fetch('/api/promo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, subtotalAzn: subtotal, lang }),
      });
      const out = (await res.json()) as {
        success?: boolean;
        message?: string;
        data?: { code: string; discountPct: number };
      };
      if (!res.ok || !out.success || !out.data) {
        if (promoErr) {
          promoErr.textContent = out.message ?? feedback.error;
          promoErr.hidden = false;
        }
        return;
      }
      activePromo = { code: out.data.code, discountPct: out.data.discountPct };
      writePromoStorage(activePromo);
      promoInput.value = '';
      render();
      toast(`${activePromo.code} (−${activePromo.discountPct}%)`, { type: 'success' });
    } catch {
      if (promoErr) {
        promoErr.textContent = feedback.error;
        promoErr.hidden = false;
      }
    } finally {
      promoSubmit.disabled = false;
    }
  });

  promoRemove?.addEventListener('click', () => {
    activePromo = null;
    writePromoStorage(null);
    render();
  });

  confirmLink?.addEventListener('click', (e) => {
    if (confirmLink.getAttribute('aria-disabled') === 'true') {
      e.preventDefault();
      toast(lbl.plus.noneSelectedHint, { type: 'warning' });
    }
  });

  window.addEventListener('irzano:basket-update', () => {
    if (!catalogMap.size) return;
    lines = readStorage();
    render();
  });

  void catalogFeed()
    .then((list) => {
      catalogMap = new Map(list.map((p) => [p.id, p as CatalogCardItem]));
      lines = readStorage();
      render();
    })
    .catch(() => {
      toast(feedback.error, { type: 'error' });
    });
}

initBasketPage();
document.addEventListener('astro:page-load', initBasketPage);
