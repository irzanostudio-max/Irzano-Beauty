import { client, ensureReady } from '../db';

/** Strictly scoped private avatar key format stored inside Turso (`customer_avatars` table). */
export const isValidAvatarKey = (key: string): boolean => /^avatars\/[a-f0-9-]{36}\.webp$/.test(key);

function toUint8Array(value: unknown): Uint8Array | null {
  if (!value) return null;
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return null;
}

/**
 * Private customer avatar storage backed exclusively by Turso / libSQL (`customer_avatars`).
 * Zero external object storage, zero public URLs, and atomic consistency with `customers.avatar_key`.
 */
export const avatarStorage = {
  /** Atomically stores the avatar bytes and updates `customers.avatar_key` in one write transaction. */
  async saveForCustomer(customerId: string, key: string, data: Buffer | Uint8Array): Promise<string> {
    if (!customerId) throw Error('customer id');
    if (!isValidAvatarKey(key)) throw Error('avatar key');
    await ensureReady();
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const now = Date.now();
    const tx = await client.transaction('write');
    try {
      const [row] = (
        await tx.execute({ sql: 'SELECT avatar_key FROM customers WHERE id=?', args: [customerId] })
      ).rows;
      if (!row) throw Error('account unavailable');
      await tx.execute({
        sql: `INSERT INTO customer_avatars (customer_id, key, content_type, bytes, size, updated_at)
              VALUES (?, ?, 'image/webp', ?, ?, ?)
              ON CONFLICT(customer_id) DO UPDATE SET
                key = excluded.key,
                content_type = excluded.content_type,
                bytes = excluded.bytes,
                size = excluded.size,
                updated_at = excluded.updated_at`,
        args: [customerId, key, bytes, bytes.byteLength, now],
      });
      await tx.execute({ sql: 'UPDATE customers SET avatar_key=? WHERE id=?', args: [key, customerId] });
      await tx.commit();
      const prev = String(row.avatar_key || '');
      return prev === key ? '' : prev;
    } finally {
      tx.close();
    }
  },

  /** Reads the authenticated customer's avatar bytes from Turso (never leaks another user's avatar). */
  async readForCustomer(
    customerId: string,
    key: string,
  ): Promise<{ contentType: string; bytes: Uint8Array } | null> {
    if (!customerId || !isValidAvatarKey(key)) return null;
    await ensureReady();
    const [row] = (
      await client.execute({
        sql: 'SELECT content_type, bytes FROM customer_avatars WHERE customer_id=? AND key=?',
        args: [customerId, key],
      })
    ).rows;
    if (!row) return null;
    const bytes = toUint8Array(row.bytes);
    if (!bytes || bytes.byteLength === 0) return null;
    return { contentType: String(row.content_type || 'image/webp'), bytes };
  },

  /** Atomically clears `customers.avatar_key` and deletes the stored bytes from `customer_avatars`. */
  async delForCustomer(customerId: string): Promise<string> {
    if (!customerId) return '';
    await ensureReady();
    const tx = await client.transaction('write');
    try {
      const [row] = (
        await tx.execute({ sql: 'SELECT avatar_key FROM customers WHERE id=?', args: [customerId] })
      ).rows;
      if (!row) return '';
      await tx.execute({ sql: 'DELETE FROM customer_avatars WHERE customer_id=?', args: [customerId] });
      await tx.execute({ sql: "UPDATE customers SET avatar_key='' WHERE id=?", args: [customerId] });
      await tx.commit();
      return String(row.avatar_key || '');
    } finally {
      tx.close();
    }
  },
};
