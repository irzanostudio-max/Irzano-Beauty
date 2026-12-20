import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'irzano-alerts-'));
const dbFile = path.join(dir, 'alerts-test.db');
process.env.TURSO_DATABASE_URL = pathToFileURL(dbFile).href;
delete process.env.TURSO_AUTH_TOKEN;

let mod: typeof import('./alerts-repo');

beforeAll(async () => {
  const { client, ensureReady } = await import('../db');
  await ensureReady();
  const now = Date.now();
  await client.execute({
    sql: `INSERT INTO products (
            id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory,
            created_at, updated_at
          ) VALUES ('al_p1', 'al-p1', 'product', 'published', 'studio', 0, 'Dior', 'Lip Oil', 'Dior Lip Oil', '02_Makeup_Dekorativ_Kosmetika', '', ?, ?)`,
    args: [now, now],
  });
  mod = await import('./alerts-repo');
});

afterAll(async () => {
  try {
    const { client } = await import('../db');
    client.close();
  } catch { /* closed */ }
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch { /* ignore */ }
});

describe('alerts-repo', () => {
  it('validates whatsapp phone and email contacts cleanly', async () => {
    await expect(
      mod.subscribeAlert({
        productId: 'al_p1',
        alertType: 'price_ready',
        contactChannel: 'whatsapp',
        contactValue: '1234',
        lang: 'az',
      }),
    ).rejects.toThrow('invalid_contact');

    await expect(
      mod.subscribeAlert({
        productId: 'al_p1',
        alertType: 'price_ready',
        contactChannel: 'email',
        contactValue: 'not-an-email',
        lang: 'az',
      }),
    ).rejects.toThrow('invalid_contact');
  });

  it('deduplicates active subscriptions and marks them notified', async () => {
    const first = await mod.subscribeAlert({
      productId: 'al_p1',
      alertType: 'price_ready',
      contactChannel: 'whatsapp',
      contactValue: '050 111 22 33',
      lang: 'az',
    });
    expect(first.alreadySubscribed).toBe(false);

    const dup = await mod.subscribeAlert({
      productId: 'al_p1',
      alertType: 'price_ready',
      contactChannel: 'whatsapp',
      contactValue: '+994501112233',
      lang: 'az',
    });
    expect(dup.alreadySubscribed).toBe(true);
    expect(dup.id).toBe(first.id);

    const counts = await mod.activeAlertCountsByProduct();
    expect(counts.get('al_p1')).toBe(1);

    const notified = await mod.markProductAlertsNotified('al_p1');
    expect(notified).toBe(1);
    expect((await mod.activeAlertCountsByProduct()).get('al_p1')).toBeUndefined();
  });
});
