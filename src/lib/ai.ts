import Anthropic from '@anthropic-ai/sdk';
import { SUPPLEMENT_SAFETY } from './product-input';

/**
 * AI description studio. Generates AZ/RU/EN product copy from the product's OWN facts only.
 * Pure helpers (prompt building, parsing, guardrail enforcement) are unit-tested; the network call
 * {@link generateDescriptions} is not, because it costs tokens. The endpoint degrades gracefully when
 * no credentials are set, so the site runs out-of-the-box before an Anthropic key is added.
 */

/** Default model — override with AI_MODEL env (never downgraded silently; the operator's choice). */
export const AI_MODEL = process.env.AI_MODEL || 'claude-opus-5-5';

const MAX_SUMMARY_CHARS = 600;
const MAX_LIST_ITEMS = 6;
const MAX_ITEM_CHARS = 90;
const SUPPLEMENT_CATEGORY = '05_Supplements_Qida_Elaveleri';

export interface ProductCopyInput {
  readonly name: string;
  readonly brand: string;
  readonly category: string;
  readonly subcategory?: string;
  /** Partner-provided raw facts (ingredients, volume, usage) — the only source of truth for claims. */
  readonly sourceText?: string;
  /** Whether a price is known; the model must never invent or mention a specific price. */
  readonly priceKnown?: boolean;
}

export interface ProductCopy {
  summaryAz: string;
  summaryRu: string;
  summaryEn: string;
  keyActives: string[];
  benefits: string[];
  howToUse: string;
  target: string;
}

/** True when the Anthropic SDK can authenticate from the environment. */
export function isAiConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export const SYSTEM_PROMPT = [
  'You are the copywriter for Irzano Beauty Studio, a boutique that brings European beauty products to Baku.',
  'Voice: quiet luxury, editorial, precise. Azerbaijani-first. Never hype, never salesy superlatives.',
  '',
  'HARD RULES (a violation makes the output unusable):',
  '- Use ONLY the facts given in the product brief. Invent nothing.',
  '- Never fabricate reviews, ratings, star counts, sales numbers, popularity claims, or stock levels.',
  '- Never state or imply a specific price, discount, or currency amount.',
  '- Never make medical or treatment claims. Do not say a product treats, cures, heals, or prevents any disease or condition.',
  '- For food supplements, describe only general wellbeing/support in neutral terms; add no health promises.',
  '- If a fact is not provided, omit it rather than guessing. Shorter and true beats longer and invented.',
  '',
  'Write in three languages: Azerbaijani (az), Russian (ru), English (en).',
  'Return ONLY a single JSON object, no markdown fences, with exactly these keys:',
  '{"summaryAz": string, "summaryRu": string, "summaryEn": string, "keyActives": string[], "benefits": string[], "howToUse": string, "target": string}',
  'summaries: 2–4 sentences each. keyActives/benefits: short noun phrases. howToUse/target: one or two sentences in Azerbaijani. Use "" or [] when unknown.',
].join('\n');

/** Builds the per-product brief sent as the user turn. */
export function buildUserPrompt(input: ProductCopyInput): string {
  const lines = [
    `Brand: ${input.brand}`,
    `Product name: ${input.name}`,
    `Category: ${input.category}`,
  ];
  if (input.subcategory) lines.push(`Subcategory: ${input.subcategory}`);
  if (input.category === SUPPLEMENT_CATEGORY) {
    lines.push('This is a food supplement. Apply the supplement rules strictly: no medical or treatment claims.');
  }
  lines.push('', 'Facts provided by the partner (the only source of truth):');
  lines.push(input.sourceText?.trim() ? input.sourceText.trim() : '(none provided — write only from the brand, name and category above; keep it minimal)');
  return lines.join('\n');
}

const asText = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const asList = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [])
    .map((x) => asText(x).slice(0, MAX_ITEM_CHARS))
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS);

/**
 * Parses the model's reply and clamps every field to safe bounds. Tolerant of stray prose or code
 * fences around the JSON. Throws if no JSON object can be found.
 */
export function normalizeCopy(raw: string): ProductCopy {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('model did not return a JSON object');
  const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  return {
    summaryAz: asText(parsed.summaryAz).slice(0, MAX_SUMMARY_CHARS),
    summaryRu: asText(parsed.summaryRu).slice(0, MAX_SUMMARY_CHARS),
    summaryEn: asText(parsed.summaryEn).slice(0, MAX_SUMMARY_CHARS),
    keyActives: asList(parsed.keyActives),
    benefits: asList(parsed.benefits),
    howToUse: asText(parsed.howToUse).slice(0, MAX_SUMMARY_CHARS),
    target: asText(parsed.target).slice(0, MAX_ITEM_CHARS * 2),
  };
}

/** The safety note a supplement must always carry, independent of the model's output. */
export function safetyFor(category: string): string {
  return category === SUPPLEMENT_CATEGORY ? SUPPLEMENT_SAFETY : '';
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

/** Test seam: inject a fake client (or null to reset). */
export function setAiClient(c: Anthropic | null): void {
  client = c;
}

/** Calls Claude to draft AZ/RU/EN copy. Network + billed — never call from tests. */
export async function generateDescriptions(input: ProductCopyInput): Promise<ProductCopy> {
  if (!isAiConfigured()) throw new Error('ai_not_configured');
  const response = await getClient().messages.create({
    model: AI_MODEL,
    max_tokens: 4096,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium' },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildUserPrompt(input) }],
  });
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
  if (response.stop_reason === 'refusal') throw new Error('ai_refused');
  return normalizeCopy(text);
}
