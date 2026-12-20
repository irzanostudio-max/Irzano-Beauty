import {
  CARGO_COMPANIES,
  PARCEL_TYPES,
  SHIPMENT_STATUSES,
  estimateCargoFeeAzn,
  parcelEtaLabel,
  type CargoCompany,
  type ParcelType,
  type ShipmentStatus,
} from './checkout';
import { buildPickupNetwork } from './pickup-network';
import type { LiveCatalog } from './live-catalog';
import type { SiteSettings } from './settings-repo';
import type { Product } from './types';

export interface BlueprintCategoryStat {
  readonly key: string;
  readonly label: string;
  readonly count: number;
  readonly pct: string;
  readonly barWidth: number;
  readonly color: string;
}

export interface BlueprintPriceBracket {
  readonly label: string;
  readonly count: number;
  readonly tone: 'emerald' | 'surface' | 'gold' | 'muted';
}

export interface BlueprintParcelRule {
  readonly type: ParcelType;
  readonly title: string;
  readonly warehouseLabel: string;
  readonly eta: string;
  readonly note: string;
}

export interface BlueprintShipmentStage {
  readonly status: ShipmentStatus;
  readonly stepNo: string;
  readonly shortLabel: string;
  readonly subLabel: string;
  readonly title: string;
  readonly desc: string;
  readonly notify: string;
}

export interface BlueprintCarrierRow {
  readonly company: CargoCompany;
  readonly displayName: string;
  readonly hasDe: boolean;
  readonly hasUk: boolean;
  readonly supportsLiquid: boolean;
  readonly note: string;
}

export interface BlueprintSimItem {
  readonly id: string;
  readonly brand: string;
  readonly name: string;
  readonly mode: 'baku_stock' | 'europe_preorder';
  readonly country: string;
  readonly cargoClass: string;
  readonly priceAzn: number;
  readonly grams: number;
  readonly checked: boolean;
}

export interface BusinessBlueprint {
  readonly generatedAtIso: string;
  readonly stats: {
    readonly fromDb: boolean;
    readonly totalProducts: number;
    readonly guidesCount: number;
    readonly brandsCount: number;
    readonly pricedCount: number;
    readonly unpricedCount: number;
    readonly bakuStockCount: number;
    readonly euPreorderCount: number;
    readonly discountCount: number;
    readonly minPriceAzn: number;
    readonly maxPriceAzn: number;
    readonly medianPriceAzn: number;
    readonly pricedPct: string;
    readonly unpricedPct: string;
    readonly midRangePct: number;
    readonly donutPricedDash: number;
    readonly donutUnpricedDash: number;
  };
  readonly architecture: {
    readonly dbModeLabel: string;
    readonly catalogLabel: string;
    readonly databaseLabel: string;
    readonly mediaStore: string;
    readonly accessLabel: string;
  };
  readonly settings: {
    readonly usdAzn: number;
    readonly eurAzn: number;
    readonly dkkAzn: number;
    readonly customsFreeLimitUsd: number;
    readonly customsLimitAzn: number;
    readonly customsDutyRate: number;
    readonly customsDutyPct: number;
    readonly paymentMode: 'manual' | 'gateway';
    readonly paymentPhaseText: string;
    readonly courierBaseFeeAzn: number;
    readonly freeCourierThresholdAzn: number;
    readonly promoRulesCount: number;
    readonly pickupHubCount: number;
    readonly nextEuDispatchLabel: string;
    readonly nextLiquidFlightDate: string;
  };
  readonly categories: readonly BlueprintCategoryStat[];
  readonly priceBrackets: readonly BlueprintPriceBracket[];
  readonly parcelRules: readonly BlueprintParcelRule[];
  readonly weightTiers: {
    readonly upTo250: string;
    readonly upTo500: string;
    readonly upTo1000: string;
    readonly extraPer500: string;
  };
  readonly shipmentStages: readonly BlueprintShipmentStage[];
  readonly carriers: readonly BlueprintCarrierRow[];
  readonly simulatorItems: readonly BlueprintSimItem[];
}

const CATEGORY_META: ReadonlyArray<{ key: string; label: string; color: string }> = [
  { key: '01_Skincare_Deri_Baximi', label: 'Dəri Baxımı (Skincare)', color: '#0f1610' },
  { key: '02_Makeup_Dekorativ_Kosmetika', label: 'Dekorativ Kosmetika (Makeup)', color: '#9a804f' },
  { key: '03_Hair_Care_Sac_Baximi', label: 'Saç Baxımı (Hair Care)', color: '#2b3821' },
  { key: '05_Supplements_Qida_Elaveleri', label: 'Vitamin & Qida Əlavələri', color: '#165335' },
  { key: '04_Fragrance_and_Body', label: 'Ətir & Bədən (Maye Reysi)', color: '#c9a96e' },
  { key: '06_Kids_LEGO_and_Accessories', label: 'Orijinal LEGO & Aksesuar', color: '#6c655a' },
];

const PARCEL_META: Readonly<Record<ParcelType, { title: string; warehouseLabel: string; note: string }>> = {
  baku_stock: {
    title: 'Bakı Hazır Stok',
    warehouseLabel: 'Bakı Anbarı',
    note: 'Karqo: 0 ₼ · Gömrük: $0 (limitə sayılmır)',
  },
  eu_dry: {
    title: '27 Aİ Ölkəsi · Quru',
    warehouseLabel: 'Almaniya Anbarı',
    note: 'Krem, serum, vitamin (0% Aİ gömrük vergisi)',
  },
  eu_liquid: {
    title: '27 Aİ Ölkəsi · Maye',
    warehouseLabel: 'DE Aylıq Maye Reysi',
    note: 'Parfüm, sprey (quru malları gözlətmir)',
  },
  uk_dry: {
    title: 'Böyük Britaniya (UK) · Quru',
    warehouseLabel: 'Birbaşa UK Anbarı',
    note: 'Brexit · Almaniyaya getmir (19% vergi blok)',
  },
  uk_liquid: {
    title: 'Böyük Britaniya (UK) · Maye',
    warehouseLabel: 'UK Xüsusi Reys',
    note: 'Yalnız UK anbarı icazəli maye yüklər',
  },
};

const STAGE_META: Readonly<
  Record<
    ShipmentStatus,
    { shortLabel: string; subLabel: string; title: string; desc: string; notify: string }
  >
> = {
  pending_buy: {
    shortLabel: 'Qəbul',
    subLabel: 'IRZ-XXXXXX',
    title: 'Sifariş Qəbul Edildi',
    desc: 'Müştəri IRZ-XXXXXX kodu aldı; Bakı stoku varsa dərhal rezerv olunur.',
    notify: 'Mesaj: “Sifarişiniz qəbul olundu.”',
  },
  bought_in_eu: {
    shortLabel: 'Alındı',
    subLabel: 'Samira + Qəbz',
    title: 'Avropada Alındı',
    desc: 'Samira (Danimarka) rəsmi mağazadan aldı və alış qəbzini yüklədi.',
    notify: 'Mesaj: “Məhsulunuz Avropada alındı.”',
  },
  at_warehouse: {
    shortLabel: 'Anbarda',
    subLabel: 'DE / UK + Track',
    title: 'Karqo Anbarındadır',
    desc: 'Bağlama Almaniya və ya UK anbarına çatdı, çəkisi ölçüldü və tracking yazıldı.',
    notify: 'Mesaj: “Anbara çatdı + Smart Customs təlimatı.”',
  },
  in_transit: {
    shortLabel: 'Yoldadır',
    subLabel: 'Bakıya Reys',
    title: 'Bakıya Yoldadır',
    desc: 'Bağlama hava reysi ilə Azərbaycana göndərildi (quru və maye ayrı).',
    notify: 'Mesaj: “Bağlamanız Bakıya yoldadır.”',
  },
  customs_ready: {
    shortLabel: 'Gömrük',
    subLabel: 'Smart Customs',
    title: 'Gömrükdə (Smart Customs)',
    desc: 'Müştəri telefonunda SİMA / ASAN İmza ilə bəyanatı təsdiqləyir.',
    notify: 'Mesaj: “Gömrükdə — FİN təsdiqinizi yoxlayın.”',
  },
  at_baku_hub: {
    shortLabel: 'Bakı Hub',
    subLabel: 'Filial Hazır',
    title: 'Bakı Filialındadır',
    desc: 'Bağlama seçilmiş filialdadır; müştəri çəki haqqını ödəyib təhvil ala bilər.',
    notify: 'Mesaj: “Bakıdadır! Filial ünvanı və iş saatı...”',
  },
  out_for_delivery: {
    shortLabel: 'Kuryerdə',
    subLabel: 'Ünvana Gedir',
    title: 'Kuryerdədir',
    desc: 'Bakı daxili kuryer seçilibsə bağlama müştərinin ünvanına aparılır.',
    notify: 'Mesaj: “Kuryerimiz sizinlə əlaqə saxlayacaq.”',
  },
  delivered: {
    shortLabel: 'Təhvil',
    subLabel: 'Rəy & Təkrar',
    title: 'Təhvil Verildi',
    desc: 'Təhvil tamamlandı; müştəri fotolu rəy yaza və 1 kliklə təkrar sifariş verə bilir.',
    notify: 'Mesaj: “Sağlıqla işlədin! Rəyinizi gözləyirik.”',
  },
};

const CARRIER_META: Readonly<Record<CargoCompany, Omit<BlueprintCarrierRow, 'company'>>> = {
  Aser: { displayName: 'Aser Cargo', hasDe: true, hasUk: true, supportsLiquid: true, note: '€4.35/250q-dan · UK quru' },
  Colibri: { displayName: 'Colibri Express', hasDe: true, hasUk: true, supportsLiquid: true, note: 'Eyni mal max 2 ədəd' },
  Expargo: { displayName: 'Expargo', hasDe: true, hasUk: false, supportsLiquid: true, note: 'Maye/quru ayrı hesab' },
  Postlink: { displayName: 'Postlink.az', hasDe: true, hasUk: false, supportsLiquid: true, note: 'Qapıdan-qapıya kuryer' },
  KoliPlus: { displayName: 'KoliPlus', hasDe: true, hasUk: false, supportsLiquid: true, note: 'Bəzən MSDS tələbi' },
  Baku_Local: { displayName: 'Bakı Yerli Çatdırılma', hasDe: false, hasUk: false, supportsLiquid: true, note: 'Yerli anbar / kuryer' },
};

function formatTierRange(grams: number): string {
  const { minAzn, maxAzn } = estimateCargoFeeAzn(grams, 'DE');
  return `${minAzn}–${maxAzn} ₼`;
}

function shortProductName(raw: string): string {
  return raw.replace(/\s*\([^)]*BAKU[^)]*\)\s*/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 38);
}

function pickSimItems(products: readonly Product[]): readonly BlueprintSimItem[] {
  const priced = products.filter((p) => p.priceMin !== null && p.priceMin > 0);
  const baku = priced.find((p) => p.inStockBaku);
  const euDry = priced.find((p) => !p.inStockBaku && p.category === '01_Skincare_Deri_Baximi' && (p.priceMin ?? 0) >= 100 && (p.priceMin ?? 0) <= 180 && p.id !== baku?.id);
  const supp = priced.find((p) => !p.inStockBaku && p.category === '05_Supplements_Qida_Elaveleri' && p.id !== baku?.id);
  const liq = priced.find((p) => !p.inStockBaku && (p.cargoClass === 'perfume_aerosol_liquid' || p.category === '04_Fragrance_and_Body') && p.id !== baku?.id);
  const ukSet = priced.find((p) => !p.inStockBaku && (p.priceMin ?? 0) >= 200 && p.id !== euDry?.id && p.id !== liq?.id);

  const toSimItem = (
    p: Product,
    labelTag: string,
    opts: {
      mode: 'baku_stock' | 'europe_preorder';
      country: string;
      cargoClass: BlueprintSimItem['cargoClass'];
      fallbackPrice: number;
      fallbackGrams: number;
      checked: boolean;
    },
  ): BlueprintSimItem => ({
    id: p.id,
    brand: p.brand,
    name: `${shortProductName(p.name)} (${labelTag})`,
    mode: opts.mode,
    country: opts.country,
    cargoClass: opts.cargoClass,
    priceAzn: Math.round(p.priceMin ?? opts.fallbackPrice),
    grams: p.weightGrams && p.weightGrams > 0 ? p.weightGrams : opts.fallbackGrams,
    checked: opts.checked,
  });

  const items: BlueprintSimItem[] = [];
  if (baku) {
    items.push(
      toSimItem(baku, 'Bakı Stoku', {
        mode: 'baku_stock',
        country: 'AZ',
        cargoClass: 'standard_cosmetics_bags',
        fallbackPrice: 105,
        fallbackGrams: 60,
        checked: true,
      }),
    );
  }
  if (euDry) {
    items.push(
      toSimItem(euDry, 'Avropa Quru', {
        mode: 'europe_preorder',
        country: euDry.sourceCountry === 'GB' ? 'DK' : (euDry.sourceCountry || 'DK'),
        cargoClass: 'standard_cosmetics_bags',
        fallbackPrice: 149,
        fallbackGrams: 105,
        checked: true,
      }),
    );
  }
  if (supp) {
    items.push(
      toSimItem(supp, 'Avropa Quru', {
        mode: 'europe_preorder',
        country: supp.sourceCountry === 'GB' ? 'DE' : (supp.sourceCountry || 'DE'),
        cargoClass: 'supplements_vitamins',
        fallbackPrice: 75,
        fallbackGrams: 120,
        checked: false,
      }),
    );
  }
  if (liq) {
    items.push(
      toSimItem(liq, 'Avropa Maye', {
        mode: 'europe_preorder',
        country: liq.sourceCountry === 'GB' ? 'FR' : (liq.sourceCountry || 'FR'),
        cargoClass: 'perfume_aerosol_liquid',
        fallbackPrice: 115,
        fallbackGrams: 178,
        checked: false,
      }),
    );
  }
  if (ukSet) {
    items.push(
      toSimItem(ukSet, 'UK Ssenari', {
        mode: 'europe_preorder',
        country: 'GB',
        cargoClass: 'standard_cosmetics_bags',
        fallbackPrice: 265,
        fallbackGrams: 240,
        checked: true,
      }),
    );
  }
  return items;
}

/**
 * Builds the live, self-updating Business Logic Presentation model directly from
 * catalog data, checkout routing rules, and Turso settings.
 */
export function buildBusinessBlueprint(catalog: LiveCatalog, settings: SiteSettings): BusinessBlueprint {
  const products = catalog.products;
  const totalProducts = products.length;
  const guidesCount = catalog.guides.length;
  const brandsCount = catalog.brands.length;
  const bakuStockCount = catalog.inBaku.length;
  const euPreorderCount = Math.max(0, totalProducts - bakuStockCount);
  const discountCount = products.filter((p) => p.isDiscount).length;

  const prices: number[] = [];
  let pricedCount = 0;
  let b0_50 = 0;
  let b50_100 = 0;
  let b100_200 = 0;
  let b200p = 0;

  const catCounts = new Map<string, number>();
  for (const p of products) {
    catCounts.set(p.category, (catCounts.get(p.category) ?? 0) + 1);
    if (p.priceMin !== null && p.priceMin > 0) {
      pricedCount += 1;
      prices.push(p.priceMin);
      if (p.priceMin < 50) b0_50 += 1;
      else if (p.priceMin < 100) b50_100 += 1;
      else if (p.priceMin < 200) b100_200 += 1;
      else b200p += 1;
    }
  }
  const unpricedCount = Math.max(0, totalProducts - pricedCount);
  prices.sort((a, b) => a - b);
  const minPriceAzn = prices.length ? Math.round(prices[0]) : 0;
  const maxPriceAzn = prices.length ? Math.round(Math.max(...products.map((p) => p.priceMax ?? p.priceMin ?? 0))) : 0;
  const medianPriceAzn = prices.length ? Math.round(prices[Math.floor(prices.length / 2)]) : 0;

  const safeTotal = Math.max(1, totalProducts);
  const safePriced = Math.max(1, pricedCount);
  const donutCircumference = 402.1;
  const donutPricedDash = Math.round((pricedCount / safeTotal) * donutCircumference * 10) / 10;
  const donutUnpricedDash = Math.round((donutCircumference - donutPricedDash) * 10) / 10;

  const categories: BlueprintCategoryStat[] = CATEGORY_META.map((c) => {
    const count = catCounts.get(c.key) ?? 0;
    const pctNum = (count / safeTotal) * 100;
    return {
      key: c.key,
      label: c.label,
      count,
      pct: `${pctNum.toFixed(1)}%`,
      barWidth: count > 0 ? Math.max(8, Math.round((count / safeTotal) * 488)) : 0,
      color: c.color,
    };
  });

  const parcelRules: BlueprintParcelRule[] = PARCEL_TYPES.map((type) => ({
    type,
    title: PARCEL_META[type].title,
    warehouseLabel: PARCEL_META[type].warehouseLabel,
    eta: parcelEtaLabel(type, 'az'),
    note: PARCEL_META[type].note,
  }));

  const shipmentStages: BlueprintShipmentStage[] = SHIPMENT_STATUSES.map((status, idx) => ({
    status,
    stepNo: String(idx + 1).padStart(2, '0'),
    ...STAGE_META[status],
  }));

  const carriers: BlueprintCarrierRow[] = CARGO_COMPANIES.filter((c) => c !== 'Baku_Local').map((company) => ({
    company,
    ...CARRIER_META[company],
  }));

  const customsLimitAzn = Math.round(settings.customsFreeLimitUsd * settings.usdAzn);
  const customsDutyPct = Math.round(settings.customsDutyRate * 100);

  return {
    generatedAtIso: new Date().toISOString().slice(0, 10),
    stats: {
      fromDb: catalog.fromDb,
      totalProducts,
      guidesCount,
      brandsCount,
      pricedCount,
      unpricedCount,
      bakuStockCount,
      euPreorderCount,
      discountCount,
      minPriceAzn,
      maxPriceAzn,
      medianPriceAzn,
      pricedPct: `${((pricedCount / safeTotal) * 100).toFixed(1)}%`,
      unpricedPct: `${((unpricedCount / safeTotal) * 100).toFixed(1)}%`,
      midRangePct: Math.round(((b50_100 + b100_200) / safePriced) * 100),
      donutPricedDash,
      donutUnpricedDash,
    },
    architecture: {
      dbModeLabel: catalog.fromDb ? 'Turso DB Canlı Qoşulu' : 'Turso DB Gözləmə Rejimi',
      catalogLabel: 'Müstəqil Turso DB Memarlığı',
      databaseLabel: 'Turso / libSQL (Yeganə Həqiqət Mənbəyi)',
      mediaStore: 'Turso BLOB (media_blobs & customer_avatars)',
      accessLabel: 'RBAC (Cavid / Samira / Müştəri)',
    },
    settings: {
      usdAzn: settings.usdAzn,
      eurAzn: settings.eurAzn,
      dkkAzn: settings.dkkAzn,
      customsFreeLimitUsd: settings.customsFreeLimitUsd,
      customsLimitAzn,
      customsDutyRate: settings.customsDutyRate,
      customsDutyPct,
      paymentMode: settings.paymentMode,
      paymentPhaseText:
        settings.paymentMode === 'gateway'
          ? 'Faza 2 Aktiv: Onlayn Bank Kartı (Epoint / Payriff)'
          : 'Faza 1: WA / Kart · Faza 2: VÖEN ilə Epoint / Payriff',
      courierBaseFeeAzn: settings.courierBaseFeeAzn,
      freeCourierThresholdAzn: settings.freeCourierThresholdAzn,
      promoRulesCount: settings.promoRules.filter((r) => r.active).length,
      pickupHubCount: buildPickupNetwork(settings.bakuHubAddress).length,
      nextEuDispatchLabel: settings.nextEuDispatchLabel,
      nextLiquidFlightDate: settings.nextLiquidFlightDate,
    },
    categories,
    priceBrackets: [
      { label: '50 – 100 ₼ (Əsas Kütlə)', count: b50_100, tone: 'emerald' },
      { label: '100 – 200 ₼ (Lüks Baxım)', count: b100_200, tone: 'surface' },
      { label: '200+ ₼ (Dəstlər / Eksklüziv)', count: b200p, tone: 'gold' },
      { label: '0 – 50 ₼ (Əlçatan)', count: b0_50, tone: 'muted' },
    ],
    parcelRules,
    weightTiers: {
      upTo250: formatTierRange(250),
      upTo500: formatTierRange(500),
      upTo1000: formatTierRange(1000),
      extraPer500: '+6–9 ₼',
    },
    shipmentStages,
    carriers,
    simulatorItems: pickSimItems(products),
  };
}
