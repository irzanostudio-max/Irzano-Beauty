export interface ProductVariantOption {
  readonly label: string;
  readonly priceLabel: string;
}

export interface DetailedVariantOption extends ProductVariantOption {
  readonly priceMin: number | null;
  readonly priceMax: number | null;
}

function parseNumericBounds(priceLabel: string): { priceMin: number | null; priceMax: number | null } {
  if (!priceLabel) return { priceMin: null, priceMax: null };
  const rangeMatch = priceLabel.match(/(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)\s*(?:azn|₼)/i);
  if (rangeMatch) {
    const a = Number(rangeMatch[1].replace(',', '.'));
    const b = Number(rangeMatch[2].replace(',', '.'));
    if (Number.isFinite(a) && Number.isFinite(b)) {
      return { priceMin: Math.min(a, b), priceMax: Math.max(a, b) };
    }
  }
  const singleMatch = priceLabel.match(/(\d+(?:[.,]\d+)?)\s*(?:azn|₼)/i);
  if (singleMatch) {
    const n = Number(singleMatch[1].replace(',', '.'));
    if (Number.isFinite(n)) return { priceMin: n, priceMax: n };
  }
  return { priceMin: null, priceMax: null };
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

    // 1. "30 ml: 180 azn" or "Qab: 56 azn"
    const colon = part.match(/^([^:]{2,36}):\s*(.+)$/);
    if (colon) {
      options.push({ label: colon[1].trim(), priceLabel: colon[2].trim() });
      continue;
    }
    // 2. "60 azn (60 kapsul)"
    const parenPriceFirst = part.match(/^(\d+(?:[.,–-]\d+)?\s*(?:azn|₼)?)\s*\(([^)]{2,36})\)$/i);
    if (parenPriceFirst && hasPrice) {
      options.push({ label: parenPriceFirst[2].trim(), priceLabel: parenPriceFirst[1].trim() });
      continue;
    }
    // 3. "14 ml (69 azn)" -> label first, price in parens
    const parenLabelFirst = part.match(/^([^(]{2,36}?)\s*\((\d+(?:[.,–-]\d+)?\s*(?:azn|₼))\)$/i);
    if (parenLabelFirst) {
      options.push({ label: parenLabelFirst[1].trim(), priceLabel: parenLabelFirst[2].trim() });
      continue;
    }
    // 4. "35 azn Retinal"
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
  if (primary.length >= 2 && primary.some((o) => o.label && o.priceLabel)) return primary;
  if (fallbackCopy) {
    for (const line of fallbackCopy.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.includes('|') && !trimmed.includes('/')) continue;
      const fromCopy = extractOptions(trimmed, true);
      if (fromCopy.length >= 2) return fromCopy;
    }
  }
  return primary;
}

/**
 * Richer variant extractor that checks `volumeText` (e.g. "14 ml (69 azn) / 28 ml (100 azn)")
 * before bare `priceText` (e.g. "69 azn / 100 azn"), and attaches parsed numeric AZN bounds.
 */
export function parseDetailedVariants(
  priceText: string,
  volumeText = '',
  fallbackCopy = '',
): DetailedVariantOption[] {
  // Check volume segments split by | or newline first for priced options
  const candidates: ProductVariantOption[][] = [];
  if (volumeText) {
    for (const seg of volumeText.split(/\r?\n|\s*\|\s*/)) {
      const s = seg.trim();
      if (!s) continue;
      // Handle "Rouge G (Qab: 56 azn / Boya: 60–65 azn / Dəst: 105–110 azn)"
      const inner = s.match(/\(([^)]*(?:azn|₼)[^)]*)\)/i);
      if (inner && (inner[1].includes('/') || inner[1].includes('|'))) {
        const opts = extractOptions(inner[1], true);
        if (opts.length >= 2) candidates.push(opts);
      }
      if (s.includes('/') || s.includes('|')) {
        const opts = extractOptions(s, true);
        if (opts.length >= 2) candidates.push(opts);
      }
    }
    if (volumeText.includes('|')) {
      const opts = extractOptions(volumeText, true);
      if (opts.length >= 2) candidates.push(opts);
    }
  }

  const fromPrimary = parseProductVariants(priceText, fallbackCopy);
  const labelledPrimary = fromPrimary.filter((o) => !/^\d+(?:[.,–-]\d+)?\s*(?:azn|₼)$/i.test(o.label));
  const best =
    candidates[0] ??
    (labelledPrimary.length >= 2 ? labelledPrimary : fromPrimary.length >= 2 ? fromPrimary : []);

  return best.map((opt) => {
    const { priceMin, priceMax } = parseNumericBounds(opt.priceLabel);
    return { ...opt, priceMin, priceMax };
  });
}
