import { randomUUID } from 'node:crypto';
import { client, ensureReady } from '../db';
import type { AddressInput } from './customer-input';

export interface CustomerAddress {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  region: string;
  city: string;
  line1: string;
  line2: string;
  postal: string;
  notes: string;
  latitude: number | null;
  longitude: number | null;
  placeName: string;
  isDefault: boolean;
}

function toCoord(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function toAddress(row: Record<string, unknown>): CustomerAddress {
  const latitude = toCoord(row.latitude, -90, 90);
  const longitude = toCoord(row.longitude, -180, 180);
  const hasPair = latitude !== null && longitude !== null;
  return {
    id: String(row.id),
    label: String(row.label ?? ''),
    recipient: String(row.recipient ?? ''),
    phone: String(row.phone ?? ''),
    region: String(row.region ?? ''),
    city: String(row.city ?? ''),
    line1: String(row.line1 ?? ''),
    line2: String(row.line2 ?? ''),
    postal: String(row.postal ?? ''),
    notes: String(row.notes ?? ''),
    latitude: hasPair ? latitude : null,
    longitude: hasPair ? longitude : null,
    placeName: String(row.place_name ?? ''),
    isDefault: row.is_default === 1,
  };
}

const MAX_ADDRESSES = 20;

export async function listAddresses(customerId: string): Promise<CustomerAddress[]> {
  await ensureReady();
  const rows = (
    await client.execute({
      sql: 'SELECT * FROM customer_addresses WHERE customer_id=? ORDER BY is_default DESC, created_at DESC',
      args: [customerId],
    })
  ).rows;
  return rows.map(toAddress);
}

export async function getAddress(customerId: string, id: string): Promise<CustomerAddress | null> {
  await ensureReady();
  const [row] = (
    await client.execute({ sql: 'SELECT * FROM customer_addresses WHERE id=? AND customer_id=?', args: [id, customerId] })
  ).rows;
  return row ? toAddress(row) : null;
}

/** Creates an address atomically inside a write transaction (prevents TOCTOU race on MAX_ADDRESSES). */
export async function createAddress(
  customerId: string,
  input: AddressInput,
  phone: string,
): Promise<CustomerAddress | null> {
  await ensureReady();
  const id = randomUUID();
  const now = Date.now();
  const tx = await client.transaction('write');
  try {
    const count = Number(
      (await tx.execute({ sql: 'SELECT COUNT(*) n FROM customer_addresses WHERE customer_id=?', args: [customerId] }))
        .rows[0]?.n ?? 0,
    );
    if (count >= MAX_ADDRESSES) return null;
    const makeDefault = input.isDefault || count === 0;
    if (makeDefault) {
      await tx.execute({ sql: 'UPDATE customer_addresses SET is_default=0 WHERE customer_id=?', args: [customerId] });
    }
    const hasCoords = input.latitude !== null && input.longitude !== null;
    await tx.execute({
      sql: `INSERT INTO customer_addresses
        (id,customer_id,label,recipient,phone,region,city,line1,line2,postal,notes,latitude,longitude,place_name,is_default,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [
        id, customerId, input.label, input.recipient, phone, input.region, input.city,
        input.line1, input.line2, input.postal, input.notes,
        hasCoords ? input.latitude : null,
        hasCoords ? input.longitude : null,
        input.placeName,
        makeDefault ? 1 : 0, now, now,
      ],
    });
    const [row] = (
      await tx.execute({ sql: 'SELECT * FROM customer_addresses WHERE id=? AND customer_id=?', args: [id, customerId] })
    ).rows;
    await tx.commit();
    return row ? toAddress(row) : null;
  } finally {
    tx.close();
  }
}

/** Updates an owned address. Conditional WHERE enforces ownership. */
export async function updateAddress(
  customerId: string,
  id: string,
  input: AddressInput,
  phone: string,
): Promise<CustomerAddress | null> {
  await ensureReady();
  const existing = await getAddress(customerId, id);
  if (!existing) return null;
  const now = Date.now();
  const makeDefault = input.isDefault;
  const stmts = [];
  if (makeDefault && !existing.isDefault)
    stmts.push({ sql: 'UPDATE customer_addresses SET is_default=0 WHERE customer_id=?', args: [customerId] });
  const hasCoords = input.latitude !== null && input.longitude !== null;
  stmts.push({
    sql: `UPDATE customer_addresses SET label=?,recipient=?,phone=?,region=?,city=?,line1=?,line2=?,postal=?,notes=?,
            latitude=?,longitude=?,place_name=?,
            is_default=CASE WHEN ? THEN 1 ELSE is_default END, updated_at=?
          WHERE id=? AND customer_id=?`,
    args: [
      input.label, input.recipient, phone, input.region, input.city, input.line1, input.line2,
      input.postal, input.notes,
      hasCoords ? input.latitude : null,
      hasCoords ? input.longitude : null,
      input.placeName,
      makeDefault ? 1 : 0, now, id, customerId,
    ],
  });
  await client.batch(stmts, 'write');
  return getAddress(customerId, id);
}

/** Deletes an owned address; if it was the default, promotes the newest remaining one. */
export async function deleteAddress(customerId: string, id: string): Promise<boolean> {
  await ensureReady();
  const existing = await getAddress(customerId, id);
  if (!existing) return false;
  await client.execute({ sql: 'DELETE FROM customer_addresses WHERE id=? AND customer_id=?', args: [id, customerId] });
  if (existing.isDefault) {
    await client.execute({
      sql: `UPDATE customer_addresses SET is_default=1 WHERE customer_id=? AND id=(
              SELECT id FROM customer_addresses WHERE customer_id=? ORDER BY created_at DESC LIMIT 1)`,
      args: [customerId, customerId],
    });
  }
  return true;
}

export async function setDefaultAddress(customerId: string, id: string): Promise<boolean> {
  await ensureReady();
  const existing = await getAddress(customerId, id);
  if (!existing) return false;
  await client.batch(
    [
      { sql: 'UPDATE customer_addresses SET is_default=0 WHERE customer_id=?', args: [customerId] },
      { sql: 'UPDATE customer_addresses SET is_default=1 WHERE id=? AND customer_id=?', args: [id, customerId] },
    ],
    'write',
  );
  return true;
}
