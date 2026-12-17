import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';

import { expect, test } from 'vitest';

test('seed protects new credentials, existing users and admin-edited search text', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'irzano-seed-'));
  const owner = randomBytes(24).toString('hex');
  const partner = randomBytes(24).toString('hex');
  const seed = (ownerValue = '', partnerValue = '') => {
    const result = spawnSync(process.execPath, [resolve('scripts/seed-db.mjs')], {
      cwd,
      encoding: 'utf8',
      timeout: 30000,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        TURSO_DATABASE_URL: 'file:test.db',
        ADMIN_OWNER_PASSWORD: ownerValue,
        ADMIN_PARTNER_PASSWORD: partnerValue,
      },
    });
    const output = result.stdout + result.stderr;
    expect(output.includes(owner) || output.includes(partner)).toBe(false);
    expect(output).not.toContain('GENERATED ADMIN PASSWORDS');
    return result.status;
  };
  const open = () => new DatabaseSync(join(cwd, 'test.db'));
  try {
    expect(seed(owner, '  ')).toBe(1);
    const empty = open();
    try {
      expect(empty.prepare('SELECT role FROM users').all()).toHaveLength(0);
    } finally {
      empty.close();
    }
    expect(seed(owner, partner)).toBe(0);
    const initial = open();
    let hashes;
    let id;
    try {
      hashes = initial.prepare('SELECT password_hash FROM users ORDER BY role').all();
      expect(hashes).toHaveLength(2);
      id = initial.prepare('SELECT id FROM products ORDER BY id DESC LIMIT 1').get().id;
      initial.prepare("UPDATE products SET official_name = 'AdminEditedFixture', search_blob = '' WHERE id = ?").run(id);
    } finally {
      initial.close();
    }
    expect(seed()).toBe(0);
    const final = open();
    try {
      const row = final.prepare('SELECT official_name, search_blob FROM products WHERE id = ?').get(id);
      expect(row.official_name).toBe('AdminEditedFixture');
      expect(row.search_blob).toContain('admineditedfixture');
      expect(final.prepare('SELECT password_hash FROM users ORDER BY role').all()).toEqual(hashes);
    } finally {
      final.close();
    }

    // --sync-content refreshes Zone-B knowledge fields while strictly preserving Zone-A price/stock/cost edits
    const prep = open();
    try {
      prep.prepare("UPDATE products SET price_min = 999, baku_stock_qty = 7, fulfillment_mode = 'baku_stock', cost_eur = 42.5 WHERE id = ?").run(id);
    } finally {
      prep.close();
    }
    const syncRun = spawnSync(process.execPath, [resolve('scripts/seed-db.mjs'), '--sync-content'], {
      cwd,
      encoding: 'utf8',
      timeout: 30000,
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TURSO_DATABASE_URL: 'file:test.db' },
    });
    expect(syncRun.status).toBe(0);
    const afterSync = open();
    try {
      const row = afterSync.prepare('SELECT official_name, price_min, baku_stock_qty, fulfillment_mode, cost_eur FROM products WHERE id = ?').get(id);
      expect(row.official_name).not.toBe('AdminEditedFixture');
      expect(row.price_min).toBe(999);
      expect(row.baku_stock_qty).toBe(7);
      expect(row.fulfillment_mode).toBe('baku_stock');
      expect(row.cost_eur).toBe(42.5);
    } finally {
      afterSync.close();
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}, 90000);

