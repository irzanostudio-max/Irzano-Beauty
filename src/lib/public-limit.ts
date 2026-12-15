import { createHash } from 'node:crypto';
import type { Client } from '@libsql/client';

/** Reuse the expiring counter table, namespaced separately from authentication. */
export async function allowAction(client: Client, route: string, ip: string, now = Date.now()) {
  const bucket = route.replace(/^\/(?:ru|en)\//, '/');
  const digest = createHash('sha256').update('action:' + bucket + ':' + ip).digest('hex');
  const limit = bucket === '/api/customer' ? 90 : bucket === '/api/events' ? 240 : 15;
  const [, count] = await client.batch([
    {sql:'DELETE FROM customer_limits WHERE expires <= ?',args:[now]},
    {sql:'INSERT INTO customer_limits(digest,attempts,expires) VALUES(?,1,?) ON CONFLICT(digest) DO UPDATE SET attempts=attempts+1 RETURNING attempts',args:[digest,now+60000]},
  ], 'write');
  return Number(count.rows[0]?.attempts) <= limit;
}
