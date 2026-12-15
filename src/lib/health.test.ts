import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'irzano-health-'));
const dbFile = path.join(dir, 'health.db');
process.env.TURSO_DATABASE_URL = pathToFileURL(dbFile).href;
delete process.env.TURSO_AUTH_TOKEN;

let dbMod: typeof import('../db');
let healthMod: typeof import('../pages/api/health');

beforeAll(async () => {
  dbMod = await import('../db');
  await dbMod.ensureReady();
  healthMod = await import('../pages/api/health');
});

afterAll(() => {
  try {
    dbMod.client.close();
  } catch { /* closed */ }
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch { /* ignore */ }
});

describe('GET /api/health', () => {
  it('returns 200 ok with published product count and no-store caching', async () => {
    const res = await healthMod.GET({} as never);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, db: 'ok', products: 0 });
    expect(typeof body.ts).toBe('number');
  });
});
