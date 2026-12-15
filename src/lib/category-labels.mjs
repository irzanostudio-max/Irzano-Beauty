/**
 * The display name of each catalog category, in all three languages.
 *
 * Plain ESM, and deliberately not inside `src/i18n/ui.ts`, because three different things need it
 * and one of them is a `.mjs` script that cannot import TypeScript: the UI renders these labels,
 * the search matcher folds them into a product's haystack, and `scripts/seed-db.mjs` writes that
 * haystack into `products.search_blob`.
 *
 * Keeping one copy is what makes a category word ("ətir", "Уход за кожей", "supplements") find the
 * same products however the page is rendered. When the client filters in the browser and when the
 * server answers `/api/catalog-cards`, both searches have to look at the same text.
 *
 * @type {Readonly<Record<string, { az: string, ru: string, en: string }>>}
 */
export const CATEGORY_LABELS = {
  '01_Skincare_Deri_Baximi': { az: 'Dəri baxımı', ru: 'Уход за кожей', en: 'Skincare' },
  '02_Makeup_Dekorativ_Kosmetika': { az: 'Makiyaj', ru: 'Макияж', en: 'Makeup' },
  '03_Hair_Care_Sac_Baximi': { az: 'Saç baxımı', ru: 'Уход за волосами', en: 'Hair care' },
  '04_Fragrance_and_Body': { az: 'Ətir və bədən', ru: 'Парфюм и тело', en: 'Fragrance and body' },
  '05_Supplements_Qida_Elaveleri': { az: 'Qida əlavələri', ru: 'БАДы и витамины', en: 'Supplements' },
  '06_Kids_LEGO_and_Accessories': { az: 'Uşaqlar üçün', ru: 'Детям', en: 'For children' },
  '07_Skincare_and_Health_Guides': { az: 'Bələdçilər', ru: 'Гиды', en: 'Guides' },
};

/**
 * The labels for one category, in every language, as the search haystack wants them.
 *
 * @param {string} category
 * @returns {string[]}
 */
export function categoryLabelsFor(category) {
  const entry = CATEGORY_LABELS[category];
  return entry ? Object.values(entry) : [];
}
