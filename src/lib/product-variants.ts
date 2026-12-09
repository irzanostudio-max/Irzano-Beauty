export interface ProductVariantOption {
  readonly label: string;
  readonly priceLabel: string;
}

/**
 * Extracts explicit variant choices ONLY when the product's own `priceText` lists multiple
 * labelled options (e.g. "Qab: 56 azn / Boya: 60–65 azn / Dəst: 105–110 azn" or
 * "60 azn (60 kapsul) / 100 azn (120 kapsul)"). Never invents options.
 */
export function parseProductVariants(priceText: string): ProductVariantOption[] {
  const raw = (priceText || '').trim();
  if (!raw || (!raw.includes('/') && !raw.includes('|'))) return [];
  const parts = raw
    .split(/\s*[/|]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) return [];

  const options: ProductVariantOption[] = [];
  for (const part of parts) {
    const colon = part.match(/^([^:]{2,32}):\s*(.+)$/);
    if (colon) {
      options.push({ label: colon[1].trim(), priceLabel: colon[2].trim() });
      continue;
    }
    const paren = part.match(/^(\d+(?:[.,–-]\d+)?\s*(?:azn|₼)?)\s*\(([^)]{2,36})\)$/i);
    if (paren) {
      options.push({ label: paren[2].trim(), priceLabel: paren[1].trim() });
      continue;
    }
    const trailingWord = part.match(/^(\d+(?:[.,–-]\d+)?\s*(?:azn|₼))\s+(.{2,36})$/i);
    if (trailingWord) {
      options.push({ label: trailingWord[2].trim(), priceLabel: trailingWord[1].trim() });
      continue;
    }
    options.push({ label: part, priceLabel: '' });
  }
  return options.length >= 2 ? options.slice(0, 8) : [];
}
