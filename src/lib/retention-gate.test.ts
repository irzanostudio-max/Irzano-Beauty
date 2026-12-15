import { afterEach, expect, test, vi } from 'vitest';
import { GET } from '../pages/api/retention';
import { ensureReady } from '../db';
vi.mock('../db', () => ({ client: {}, ensureReady: vi.fn() }));
afterEach(() => {vi.unstubAllEnvs()});
test('retention denies missing or incorrect authorization and requires explicit activation', async () => {
  vi.stubEnv('CRON_SECRET','x'.repeat(32));
  vi.stubEnv('ANALYTICS_RETENTION_ENABLED','false');
  for(const [value, status] of [['',401],['y'.repeat(32),401],['x'.repeat(32),204]] as const) {
    const request = new Request('http://localhost/api/retention',{ headers:{ Authorization:'Bearer '+value } });
    const response = await GET({request} as Parameters<typeof GET>[0]);
    expect(response.status).toBe(status);
  }
  expect(ensureReady).not.toHaveBeenCalled();
});
