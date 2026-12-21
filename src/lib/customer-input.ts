import { z } from 'zod';
import { normalizeWhatsappPhone } from './customer-otp';
import { LANGS } from './types';

/**
 * Validation + normalisation for customer-editable profile and address data.
 * Boundary rule: never trust the form — every field is trimmed, length-capped,
 * and phones are normalised to E.164 (+994… for local input) before anything reaches the database.
 */

const shortText = (max: number) => z.string().trim().max(max);

/** A phone the customer typed: '' stays '', otherwise it must normalise to a valid number. */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return normalizeWhatsappPhone(trimmed);
}

export const profileSchema = z.object({
  firstName: shortText(60),
  lastName: shortText(60),
  phone: shortText(32),
});
export type ProfileInput = z.infer<typeof profileSchema>;

/**
 * Formats a person's name into clean Title Case while preserving intentional mixed-case surnames
 * (e.g. McDonald, DeVries), emails, and phone fallbacks. Respects Azerbaijani `i → İ` when lang='az'.
 */
export function formatPersonName(raw: string, lang: string = 'az'): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean || clean.includes('@') || /^wa:/i.test(clean) || /^\+?\d[\d\s\-()]*$/.test(clean)) {
    return clean;
  }
  const locale = lang === 'ru' ? 'ru-RU' : lang === 'en' ? 'en-US' : 'az-AZ';
  const capWord = (word: string) =>
    word
      .split(/([-’'])/)
      .map((part) => {
        if (!part || /^[-’']$/.test(part) || !/\p{L}/u.test(part)) return part;
        const lower = part.toLocaleLowerCase(locale);
        const upper = part.toLocaleUpperCase(locale);
        // Preserve deliberate mixed case like McDonald or DeVries.
        if (part !== lower && part !== upper) return part;
        const chars = Array.from(lower);
        chars[0] = chars[0].toLocaleUpperCase(locale);
        return chars.join('');
      })
      .join('');
  return clean.split(' ').map(capWord).join(' ');
}

/** The display name we keep in sync with the two name parts, so legacy `display_name` stays coherent. */
export function composeDisplayName(firstName: string, lastName: string, fallback = '', lang = 'az'): string {
  const joined = [formatPersonName(firstName, lang), formatPersonName(lastName, lang)].filter(Boolean).join(' ');
  return joined || (fallback.includes('@') || /^wa:/i.test(fallback) ? fallback : formatPersonName(fallback, lang));
}

export const localeSchema = z.enum(['', ...LANGS] as [string, ...string[]]);

export const notifySchema = z.object({
  order: z.boolean(),
  marketing: z.boolean(),
});

const coordSchema = (min: number, max: number) =>
  z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((v) => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'string') {
        const s = v.trim();
        if (!s) return null;
        const n = Number(s);
        return Number.isFinite(n) ? n : Number.NaN;
      }
      return Number.isFinite(v) ? v : Number.NaN;
    })
    .refine((v) => v === null || (Number.isFinite(v) && v >= min && v <= max), {
      message: 'invalid_coordinate',
    });

export const addressSchema = z
  .object({
    label: shortText(40).default(''),
    recipient: shortText(80),
    phone: shortText(32),
    city: shortText(60),
    region: shortText(60).default(''),
    line1: shortText(160),
    line2: shortText(160).default(''),
    postal: shortText(12).default(''),
    notes: shortText(300).default(''),
    latitude: coordSchema(-90, 90).default(null),
    longitude: coordSchema(-180, 180).default(null),
    placeName: shortText(200).default(''),
    isDefault: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    const hasLat = val.latitude !== null;
    const hasLon = val.longitude !== null;
    if (hasLat !== hasLon) {
      ctx.addIssue({ code: 'custom', message: 'incomplete_coordinates', path: ['latitude'] });
    }
  });
export type AddressInput = z.infer<typeof addressSchema>;

/** Field-level requiredness for an address, returned as error keys the UI maps to localised copy. */
export function addressErrors(input: AddressInput, normalizedPhone: string | null): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!input.recipient) errors.recipient = 'required';
  if (!input.city) errors.city = 'required';
  if (!input.line1) errors.line1 = 'required';
  if (normalizedPhone === null) errors.phone = 'phone';
  return errors;
}

/** Mask phone numbers consistently in the initial and updated account views. */
export function maskedPhone(phone: string, email: string) {
  const value = phone || (email.startsWith('wa:') ? email.slice(3) : '');
  if (!value) return '';
  const az = /^([+]994)([0-9]{2})[0-9]{5}([0-9]{2})$/.exec(value);
  return az ? az[1]+' '+az[2]+' ••• •• '+az[3] : value.length >= 8 ? value.slice(0,3)+' ••• •• '+value.slice(-2) : '••••';
}
