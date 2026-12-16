import { eq } from 'drizzle-orm';
import { db, ensureReady } from '../db';
import { settings } from '../db/schema';
import { parsePromoRulesJson, type PromoRule } from './promo';

export interface CargoRule {
  carriers: string[];
  days: string;
}

export interface SiteSettings {
  usdAzn: number;
  eurAzn: number;
  dkkAzn: number;
  customsFreeLimitUsd: number;
  customsDutyRate: number;
  customsDeclarationFeeAzn: number;
  paymentMode: 'manual' | 'gateway';
  installmentMonths: number;
  installmentMinAzn: number;
  courierBaseFeeAzn: number;
  freeCourierThresholdAzn: number;
  whatsapp: string;
  bakuHubAddress: string;
  nextLiquidFlightDate: string;
  nextEuDispatchLabel: string;
  cargoRules: Record<string, CargoRule>;
  promoRules: PromoRule[];
}

export const DEFAULT_SETTINGS: SiteSettings = {
  usdAzn: 1.7,
  eurAzn: 1.85,
  dkkAzn: 0.25,
  customsFreeLimitUsd: 300,
  customsDutyRate: 0.36,
  customsDeclarationFeeAzn: 10,
  paymentMode: 'manual',
  installmentMonths: 0,
  installmentMinAzn: 100,
  courierBaseFeeAzn: 5,
  freeCourierThresholdAzn: 150,
  whatsapp: '994997270599',
  bakuHubAddress: 'Bakı şəhəri, mərkəzi təhvil məntəqəsi (təsdiqdən sonra ünvan göndərilir)',
  nextLiquidFlightDate: '',
  nextEuDispatchLabel: 'Hər Cümə axşamı 22:00-dək toplanır → Bazar ertəsi Almaniya anbarında',
  cargoRules: {
    standard_cosmetics_bags: { carriers: ['Aser', 'Colibri', 'Expargo', 'Postlink', 'KoliPlus'], days: '5–10' },
    supplements_vitamins: { carriers: ['Aser', 'Colibri', 'Expargo', 'Postlink', 'KoliPlus'], days: '7–14' },
    perfume_aerosol_liquid: { carriers: ['Aser', 'Colibri', 'Expargo'], days: '15–30' },
  },
  promoRules: [],
};

function positiveOr(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function nonNegativeIntOr(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

const SETTINGS_TTL_MS = 60_000;
let settingsCache: { value: SiteSettings; expiresAt: number } | null = null;
let settingsInFlight: Promise<SiteSettings> | null = null;

export function invalidateSiteSettingsCache(): void {
  settingsCache = null;
}

export async function getSiteSettings(): Promise<SiteSettings> {
  const now = Date.now();
  if (settingsCache && settingsCache.expiresAt > now) return settingsCache.value;
  if (settingsInFlight) return settingsInFlight;
  settingsInFlight = (async () => {
    try {
      await ensureReady();
      const rows = await db.select().from(settings);
      const map = new Map(rows.map((r) => [r.key, r.value]));
      let cargoRules = DEFAULT_SETTINGS.cargoRules;
      const rawCargo = map.get('cargo_rules');
      if (rawCargo) {
        try {
          cargoRules = JSON.parse(rawCargo) as Record<string, CargoRule>;
        } catch {
          // Keep defaults on malformed JSON.
        }
      }
      const value: SiteSettings = {
        usdAzn: positiveOr(map.get('USD_AZN'), DEFAULT_SETTINGS.usdAzn),
        eurAzn: positiveOr(map.get('EUR_AZN'), DEFAULT_SETTINGS.eurAzn),
        dkkAzn: positiveOr(map.get('DKK_AZN'), DEFAULT_SETTINGS.dkkAzn),
        customsFreeLimitUsd: positiveOr(map.get('customs_free_limit_usd'), DEFAULT_SETTINGS.customsFreeLimitUsd),
        customsDutyRate: positiveOr(map.get('customs_duty_rate'), DEFAULT_SETTINGS.customsDutyRate),
        customsDeclarationFeeAzn: positiveOr(map.get('customs_declaration_fee_azn'), DEFAULT_SETTINGS.customsDeclarationFeeAzn),
        paymentMode: map.get('payment_mode') === 'gateway' ? 'gateway' : 'manual',
        installmentMonths: nonNegativeIntOr(map.get('installment_months'), DEFAULT_SETTINGS.installmentMonths),
        installmentMinAzn: positiveOr(map.get('installment_min_azn'), DEFAULT_SETTINGS.installmentMinAzn),
        courierBaseFeeAzn: nonNegativeIntOr(map.get('courier_base_fee_azn'), DEFAULT_SETTINGS.courierBaseFeeAzn),
        freeCourierThresholdAzn: nonNegativeIntOr(map.get('free_courier_threshold_azn'), DEFAULT_SETTINGS.freeCourierThresholdAzn),
        whatsapp: (map.get('whatsapp') || DEFAULT_SETTINGS.whatsapp).replace(/\D/g, '') || DEFAULT_SETTINGS.whatsapp,
        bakuHubAddress: map.get('baku_hub_address') || DEFAULT_SETTINGS.bakuHubAddress,
        nextLiquidFlightDate: map.get('next_liquid_flight_date') || '',
        nextEuDispatchLabel: map.get('next_eu_dispatch_label') || DEFAULT_SETTINGS.nextEuDispatchLabel,
        cargoRules,
        promoRules: parsePromoRulesJson(map.get('promo_rules')),
      };
      settingsCache = { value, expiresAt: Date.now() + SETTINGS_TTL_MS };
      return value;
    } catch {
      return DEFAULT_SETTINGS;
    } finally {
      settingsInFlight = null;
    }
  })();
  return settingsInFlight;
}

export async function saveSetting(key: string, value: string): Promise<void> {
  await ensureReady();
  const now = Date.now();
  const [existing] = await db.select().from(settings).where(eq(settings.key, key)).limit(1);
  if (existing) {
    await db.update(settings).set({ value, updatedAt: now }).where(eq(settings.key, key));
  } else {
    await db.insert(settings).values({ key, value, updatedAt: now });
  }
  invalidateSiteSettingsCache();
}
