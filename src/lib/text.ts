const AZ_LETTERS: Readonly<Record<string, string>> = {
  ə: 'e', Ə: 'e', ı: 'i', İ: 'i', ş: 's', Ş: 's', ç: 'c', Ç: 'c', ğ: 'g', Ğ: 'g', ö: 'o', Ö: 'o', ü: 'u', Ü: 'u',
};

const MAX_SLUG_LENGTH = 60;

/** Lowercase, ASCII, hyphenated, cut at a word boundary within 60 characters. */
export function slugify(text: string): string {
  const ascii = [...text]
    .map((ch) => AZ_LETTERS[ch] ?? ch)
    .join('')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii.length <= MAX_SLUG_LENGTH) return ascii;
  const cut = ascii.slice(0, MAX_SLUG_LENGTH);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 20 ? cut.slice(0, lastDash) : cut).replace(/-+$/g, '');
}

/** Readable slug that ends with the Instagram post code, so repeated product names stay unique. */
export function productSlug(name: string, id: string): string {
  return `${slugify(name)}-${slugify(id)}`;
}

/** Removes markers that were written for the studio, not for customers. */
export function cleanName(officialName: string): string {
  return officialName
    .replace(/\s*\(\s*BAKU IN-STOCK!?\s*\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const fold = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`]/g, "'").toLowerCase();

/** The product name without a leading brand, for places where the brand is shown beside it. */
export function shortName(name: string, brand: string): string {
  const folded = fold(name);
  const prefix = fold(brand);
  if (!folded.startsWith(prefix)) return name;
  // The brand must end at a word boundary: "Diorshow" is not "Dior" + "show".
  if (/[\p{L}\p{N}]/u.test(folded.charAt(prefix.length))) return name;
  const rest = name.slice(brand.length).replace(/^[\s:–—-]+/, '');
  return rest.length > 0 ? rest : name;
}

const BRAND_NAMES: Readonly<Record<string, string>> = {
  Allies_of_Skin: 'Allies of Skin',
  Avene: 'Avène',
  Balmain_Hair: 'Balmain Hair',
  Bobbi_Brown: 'Bobbi Brown',
  Dolce_and_Gabbana: 'Dolce & Gabbana',
  Estee_Lauder: 'Estée Lauder',
  EuroHealthBeautyTravel: 'Euro Health Beauty Travel',
  Giorgio_Armani: 'Giorgio Armani',
  Hermes: 'Hermès',
  Kerastase: 'Kérastase',
  Kiehls: "Kiehl's",
  Kiko_Milano: 'KIKO Milano',
  LOccitane: "L'Occitane en Provence",
  Lancome: 'Lancôme',
  MAC_Cosmetics: 'MAC',
  'Multi-Brand': 'Multi-brand',
  Paulas_Choice: "Paula's Choice",
  Peter_Thomas_Roth: 'Peter Thomas Roth',
  The_Ordinary: 'The Ordinary',
  Yves_Saint_Laurent: 'Yves Saint Laurent',
  ZOEVA: 'ZOEVA',
};

/** Customer-facing spelling of a studio brand key. */
export function brandName(key: string): string {
  return BRAND_NAMES[key] ?? key.replace(/_/g, ' ').trim();
}
