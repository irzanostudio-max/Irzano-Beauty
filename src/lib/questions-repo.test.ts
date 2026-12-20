import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const dir = mkdtempSync(path.join(tmpdir(), 'irzano-qa-'));
const dbFile = path.join(dir, 'qa-test.db');
process.env.TURSO_DATABASE_URL = pathToFileURL(dbFile).href;
delete process.env.TURSO_AUTH_TOKEN;

let mod: typeof import('./questions-repo');

beforeAll(async () => {
  const { client, ensureReady } = await import('../db');
  await ensureReady();
  const now = Date.now();
  await client.execute({
    sql: `INSERT INTO products (
            id, slug, type, status, source, idx, brand_key, title, official_name, category, subcategory,
            created_at, updated_at
          ) VALUES ('qa_p1', 'qa-p1', 'product', 'published', 'studio', 0, 'Medik8', 'Retinal', 'Medik8 Retinal', '01_Skincare_Deri_Baximi', '', ?, ?)`,
    args: [now, now],
  });
  mod = await import('./questions-repo');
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

describe('questions-repo', () => {
  it('masks asker names cleanly', () => {
    expect(mod.maskAskerName('Aynur Mammadova')).toBe('A***');
    expect(mod.maskAskerName('  ')).toBe('***');
  });

  it('rejects unknown product IDs', async () => {
    await expect(
      mod.submitQuestion({ productId: 'missing', topic: 'usage', askerName: 'Leyla', questionText: 'Necə istifadə olunur?' }),
    ).rejects.toThrow('unknown_product');
  });

  it('submits pending question, moderates, and exposes only published masked rows', async () => {
    const { id } = await mod.submitQuestion({
      productId: 'qa_p1',
      topic: 'usage',
      askerName: 'Nigar',
      questionText: 'Axşam neçə dəfə tətbiq etmək olar?',
    });
    expect(id).toMatch(/^qa_/);

    const beforePub = await mod.listPublishedQuestions('qa_p1');
    expect(beforePub.items).toHaveLength(0);

    await expect(
      mod.moderateQuestion({ id, status: 'published', answerText: '', actorName: 'Owner' }),
    ).rejects.toThrow('answer_required');

    const ok = await mod.moderateQuestion({
      id,
      status: 'published',
      answerText: 'Həftədə 2 axşamdan başlayın və gündüz SPF 50 çəkin.',
      actorName: 'Owner',
    });
    expect(ok).toBe(true);

    const afterPub = await mod.listPublishedQuestions('qa_p1');
    expect(afterPub.items).toHaveLength(1);
    expect(afterPub.items[0].maskedAsker).toBe('N***');
    expect(afterPub.items[0].responseMinutes).toBeGreaterThanOrEqual(1);
    expect(afterPub.topicCounts.usage).toBe(1);
  });
});
