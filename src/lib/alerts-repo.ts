import { randomBytes } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, ensureReady } from '../db';
import { productAlerts, products } from '../db/schema';
import { normalizeAzPhone } from './checkout';

export const alertInputSchema = z.object({
  productId: z.string().trim().min(1).max(60),
  alertType: z.enum(['price_ready', 'back_in_stock']),
  contactChannel: z.enum(['whatsapp', 'email']),
  contactValue: z.string().trim().min(4).max(160),
  lang: z.enum(['az', 'ru', 'en']).default('az'),
});

export type AlertInput = z.infer<typeof alertInputSchema>;

function uid(): string {
  return `al_${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
}

export function normalizeAlertContact(channel: 'whatsapp' | 'email', raw: string): string | null {
  if (channel === 'whatsapp') {
    return normalizeAzPhone(raw);
  }
  const email = raw.trim().toLowerCase();
  return z.email().max(160).safeParse(email).success ? email : null;
}

export async function subscribeAlert(input: AlertInput): Promise<{ id: string; alreadySubscribed: boolean }> {
  await ensureReady();
  const normalizedContact = normalizeAlertContact(input.contactChannel, input.contactValue);
  if (!normalizedContact) {
    throw new Error('invalid_contact');
  }

  const [prod] = await db
    .select({ id: products.id, status: products.status })
    .from(products)
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!prod || prod.status !== 'published') {
    throw new Error('unknown_product');
  }

  const [existing] = await db
    .select({ id: productAlerts.id })
    .from(productAlerts)
    .where(
      and(
        eq(productAlerts.productId, input.productId),
        eq(productAlerts.alertType, input.alertType),
        eq(productAlerts.contactChannel, input.contactChannel),
        eq(productAlerts.contactValue, normalizedContact),
        eq(productAlerts.status, 'active'),
      ),
    )
    .limit(1);

  if (existing) {
    return { id: existing.id, alreadySubscribed: true };
  }

  const id = uid();
  await db.insert(productAlerts).values({
    id,
    productId: input.productId,
    alertType: input.alertType,
    contactChannel: input.contactChannel,
    contactValue: normalizedContact,
    lang: input.lang,
    status: 'active',
    createdAt: Date.now(),
    notifiedAt: null,
  });
  return { id, alreadySubscribed: false };
}

export async function activeAlertCountsByProduct(): Promise<Map<string, number>> {
  await ensureReady();
  const rows = await db
    .select({
      productId: productAlerts.productId,
      count: sql<number>`count(*)`,
    })
    .from(productAlerts)
    .where(eq(productAlerts.status, 'active'))
    .groupBy(productAlerts.productId);

  return new Map(rows.map((r) => [r.productId, Number(r.count)]));
}

export async function listProductAlerts(productId: string) {
  await ensureReady();
  return db
    .select()
    .from(productAlerts)
    .where(eq(productAlerts.productId, productId))
    .orderBy(desc(productAlerts.createdAt))
    .limit(50);
}

export async function markProductAlertsNotified(productId: string): Promise<number> {
  await ensureReady();
  const res = await db
    .update(productAlerts)
    .set({ status: 'notified', notifiedAt: Date.now() })
    .where(and(eq(productAlerts.productId, productId), eq(productAlerts.status, 'active')));
  return res.rowsAffected ?? 0;
}
