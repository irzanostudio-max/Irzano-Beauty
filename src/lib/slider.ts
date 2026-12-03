/** Pure helpers for the accordion slider (src/scripts/slider.ts). */

/** Horizontal travel, in CSS pixels, that counts as a swipe. */
export const SWIPE_THRESHOLD = 40;

/** The next active index, clamped to the slides that exist (no wrapping). */
export function stepIndex(active: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, active + delta));
}

/**
 * Where a slide sits relative to the active one, or null when it is collapsed.
 * The row always holds `visible` slides (or all of them, if fewer): the active one, then the ones after it;
 * once too few follow, the ones before it fill the left side, so the row never ends in empty space.
 */
export function slideOffset(index: number, active: number, count: number, visible: number): number | null {
  const shown = Math.max(1, Math.min(visible, count));
  const after = Math.min(shown - 1, count - 1 - active);
  const before = shown - 1 - after;
  const offset = index - active;
  return offset >= -before && offset <= after ? offset : null;
}

/**
 * The size class of every slide: 0 for the active one, 1 for the largest of the rest and so on, null when collapsed.
 * Nearer slides are larger whichever side they are on (ties go to the right), and each rank is used once,
 * so the fixed widths of the ranks always add up to the full row.
 */
export function sizeRanks(active: number, count: number, visible: number): (number | null)[] {
  const offsets = Array.from({ length: count }, (_, i) => slideOffset(i, active, count, visible));
  const order = offsets
    .map((offset, index) => ({ offset, index }))
    .filter((s): s is { offset: number; index: number } => s.offset !== null && s.offset !== 0)
    .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset) || b.offset - a.offset);
  const ranks: (number | null)[] = offsets.map((o) => (o === 0 ? 0 : null));
  order.forEach((s, i) => (ranks[s.index] = i + 1));
  return ranks;
}

/** +1 for a swipe towards the left (next), -1 towards the right (previous), 0 for anything else. */
export function swipeStep(dx: number, dy: number, threshold = SWIPE_THRESHOLD): number {
  if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

const SENTENCE_END = /([.!?…])\s+(?=["“«(]?[A-ZÇƏĞIİÖŞÜА-ЯЁ0-9])/u;

/** The first sentence of a text, shortened at a word boundary to at most `max` characters. */
export function firstSentence(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const match = SENTENCE_END.exec(clean);
  const sentence = match ? clean.slice(0, match.index + 1) : clean;
  if (sentence.length <= max) return sentence;
  const cut = sentence.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,;:–—-]+$/, '')}…`;
}
