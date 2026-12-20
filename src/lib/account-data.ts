import { client } from '../db';

/** One line item within a customer's order, as shown in the account area. */
export interface OrderLine {
  productId: string;
  qty: number;
  note: string;
  brand: string;
  name: string;
  slug: string | null;
}

/** A customer order grouped by its public code. */
export interface OrderGroup {
  code: string;
  createdAt: number;
  status: string;
  items: OrderLine[];
}

/**
 * The authenticated customer's order history, newest first, grouped by order code. Reads only orders
 * already linked to this customer id — guest orders stay invisible until claimed.
 */
export async function orderHistory(customerId: string): Promise<OrderGroup[]> {
  const rows = (
    await client.execute({
      sql: `SELECT o.code,o.created_at,o.status,i.qty,i.note,i.product_id,i.brand_snapshot,i.name_snapshot,p.slug
        FROM orders o JOIN order_items i ON i.order_id=o.id
        LEFT JOIN products p ON p.id=i.product_id AND p.status='published'
        WHERE o.customer_id=? ORDER BY o.created_at DESC,o.code`,
      args: [customerId],
    })
  ).rows;
  const groups = new Map<string, OrderGroup>();
  for (const row of rows) {
    const code = String(row.code);
    let group = groups.get(code);
    if (!group) {
      group = { code, createdAt: Number(row.created_at), status: String(row.status ?? 'new'), items: [] };
      groups.set(code, group);
    }
    group.items.push({
      qty: Number(row.qty), note: String(row.note),
      productId: String(row.product_id),
      brand: String(row.brand_snapshot),
      name: String(row.name_snapshot),
      slug: row.slug ? String(row.slug) : null,
    });
  }
  return [...groups.values()];
}

export async function latestOrder(id:string) {
  const [r]=(await client.execute({sql:'SELECT code,status,created_at FROM orders WHERE customer_id=? ORDER BY created_at DESC LIMIT 1',args:[id]})).rows;
  return r && {code:String(r.code),status:String(r.status),createdAt:Number(r.created_at)};
}
export async function favoriteCount(id:string) {
  const [r]=(await client.execute({sql:"SELECT count(*) n FROM favorites f JOIN products p ON p.id=f.product_id WHERE f.customer_id=? AND p.status='published'",args:[id]})).rows;
  return Number(r.n);
}
export async function canClaim(verifiedPhone: string, verifiedEmail: string): Promise<boolean> {
  if (!verifiedPhone && !verifiedEmail) return false;
  return !!(
    await client.execute({
      sql: "SELECT 1 FROM orders WHERE claimable=1 AND customer_id IS NULL AND ((?<>'' AND phone=?) OR (?<>'' AND lower(trim(contact))=?)) LIMIT 1",
      args: [verifiedPhone, verifiedPhone, verifiedEmail, verifiedEmail],
    })
  ).rows.length;
}
