import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'irzano-notify-'));
const dbFile = path.join(dir, 'notify-test.db');
process.env.TURSO_DATABASE_URL = pathToFileURL(dbFile).href;
delete process.env.TURSO_AUTH_TOKEN;
delete process.env.NOTIFICATION_WEBHOOK_URL;

let mod: typeof import('./notifications');
let dbMod: typeof import('../db');

beforeAll(async () => {
  dbMod = await import('../db');
  await dbMod.ensureReady();
  mod = await import('./notifications');
});

afterAll(async () => {
  try {
    dbMod.client.close();
  } catch { /* closed */ }
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch { /* ignore */ }
});

describe('notifications event bus', () => {
  it('queues non-PII notification records with smart-customs guide link on customs_ready', async () => {
    const captured: unknown[] = [];
    const spyProvider = {
      channel: 'test_bus',
      async dispatch(payload: unknown) {
        captured.push(payload);
        return { channel: 'test_bus', status: 'queued' as const };
      },
    };

    const res = await mod.emitOrderNotification(
      { orderId: 'ord_1', orderCode: 'IRZ-123456', eventType: 'customs_ready', trackingId: 'AS999', cargoCompany: 'Aser', lang: 'az' },
      spyProvider,
    );
    expect(res.status).toBe('queued');
    expect(captured[0]).toMatchObject({
      orderId: 'ord_1',
      eventType: 'customs_ready',
      customsGuideUrl: '/policies#smart-customs',
    });

    const rows = await dbMod.client.execute('SELECT order_id, event_type, channel, status FROM order_notifications WHERE order_id = ?', ['ord_1']);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ order_id: 'ord_1', event_type: 'customs_ready', channel: 'test_bus', status: 'queued' });
  });
});
