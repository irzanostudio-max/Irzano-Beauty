export interface ProductVariantOption {
  readonly label: string;
  readonly priceLabel: string;
}

function extractOptions(rawText: string, requirePriceInSegments: boolean): ProductVariantOption[] {
  const raw = (rawText || '').trim();
  if (!raw || (!raw.includes('/') && !raw.includes('|'))) return [];
  const delimiter = raw.includes('|') ? /\s*\|\s*/ : /\s*\/\s*/;
  const parts = raw
    .split(delimiter)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) return [];

  const options: ProductVariantOption[] = [];
  for (const part of parts) {
    if (part.length > 72) continue;
    const hasPrice = /\d+(?:[.,–-]\d+)?\s*(?:azn|₼)/i.test(part);
    if (requirePriceInSegments && !hasPrice) continue;

    const colon = part.match(/^([^:]{2,36}):\s*(.+)$/);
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
    if (!requirePriceInSegments) options.push({ label: part, priceLabel: '' });
  }
  return options.length >= 2 ? options.slice(0, 8) : [];
}

/**
 * Extracts explicit variant choices ONLY when the product's own `priceText` (or an explicit
 * pipe/slash price line inside `fallbackCopy`) lists multiple labelled options with AZN prices.
 * Never fabricates options.
 */
export function parseProductVariants(priceText: string, fallbackCopy = ''): ProductVariantOption[] {
  const primary = extractOptions(priceText, false);
  if (primary.length >= 2) return primary;
  if (!fallbackCopy) return [];

  for (const line of fallbackCopy.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.includes('|') && !trimmed.includes('/')) continue;
    const fromCopy = extractOptions(trimmed, true);
    if (fromCopy.length >= 2) return fromCopy;
  }
  return [];
}
