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

/** The display name we keep in sync with the two name parts, so legacy `display_name` stays coherent. */
export function composeDisplayName(firstName: string, lastName: string, fallback = ''): string {
  const joined = `${firstName} ${lastName}`.replace(/\s+/g, ' ').trim();
  return joined || fallback;
}

export const localeSchema = z.enum(['', ...LANGS] as [string, ...string[]]);

export const notifySchema = z.object({
  order: z.boolean(),
  marketing: z.boolean(),
});

export const addressSchema = z.object({
  label: shortText(40).default(''),
  recipient: shortText(80),
  phone: shortText(32),
  city: shortText(60),
  region: shortText(60).default(''),
  line1: shortText(160),
  line2: shortText(160).default(''),
  postal: shortText(12).default(''),
  notes: shortText(300).default(''),
  isDefault: z.boolean().default(false),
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
