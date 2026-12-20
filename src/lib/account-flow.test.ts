import { sendCheckoutPhoneOtp, verifyCheckoutPhoneOtp } from './checkout-otp';
import { afterAll, expect, test, vi } from 'vitest';
import { latestOrder, favoriteCount, canClaim } from './account-data';
import sharp from 'sharp';
import { client } from '../db';
import { POST as account } from '../pages/api/account';
import { POST as auth } from '../pages/api/customer';
import { POST as upload, GET as photo } from '../pages/api/account/avatar';
import { initials } from './avatar';
import { processAvatar } from './avatar-image';
import { CUSTOMER_COOKIE } from './customer';

vi.mock('../db', async () => {
  const { createClient } = await import('@libsql/client');
  const { migrate } = await import('../db/migrate');
  const client = createClient({ url: ':memory:' });
  await migrate(client);
  return { client, ensureReady: async () => {} };
});
afterAll(() => {
  client.close();
  vi.unstubAllEnvs();
});
function browser() {
  const jar = new Map<string, { value: string; path: string }>();
  const cookies = {
    get: (key: string) => jar.get(key),
    set: (key: string, value: string, opts: { path: string }) => jar.set(key, { value, path: opts.path }),
    delete: (key: string) => jar.delete(key),
  };
  async function post(action: string, data: Record<string, string> = {}, route = account) {
    const url = new URL(route === account ? '/api/account' : '/api/customer', 'http://127.0.0.1:4396');
    const request = new Request(url, {
      method: 'POST',
      headers: { accept: 'application/json' },
      body: new URLSearchParams({ ...data, action }),
    });
    const response = await route({ cookies, url, request, clientAddress: '127.0.0.1' } as never);
    return response.json();
  }
  return { post, cookies, customer: (action: string, data: Record<string, string> = {}) => post(action, data, auth) };
}
test('account lifecycle uses a scoped challenge, rotates sessions and revokes after recovery', async () => {
  for (const key of ['RESEND_API_KEY', 'AUTH_EMAIL_WEBHOOK_URL']) vi.stubEnv(key, '');
  vi.stubEnv('STORAGE_DRIVER', 'turso');
  vi.stubEnv('TURSO_DATABASE_URL', 'file:local.db');
  vi.stubEnv('AUTH_DEV_OTP_PREVIEW', '1');
  const { post, cookies, customer } = browser();
  let email = 'test@example.test';
  const otp = await customer('otp-send', { email });
  expect(await customer('otp-verify', { email, code: otp.devCode })).toMatchObject({ success: true });
  expect(await post('profile-save', { phone: 'abc' })).toMatchObject({ success: false });
  expect(await post('profile-save', { firstName: 'Ayla', lastName: 'Ali', phone: '+994501112233' })).toMatchObject({
    success: true,
  });
  for (const action of ['locale-save', 'notify-save', 'sessions-revoke-others', 'email-cancel'])
    expect(await post(action, { locale: 'ru', order: 'on' }), action).toMatchObject({ success: true });
  expect(await post('sessions-revoke', { ref: 'missing' })).toMatchObject({ success: false });
  expect(
    await post('address-save', {
      recipient: 'Ayla',
      city: 'Bakı',
      region: 'Nəsimi rayonu',
      line1: '28 May küçəsi, 78G',
      postal: 'AZ1000',
      latitude: '40.377203',
      longitude: '49.851648',
      placeName: '28 May küçəsi, 78G, Nəsimi rayonu, Bakı',
    }),
  ).toMatchObject({ success: true });
  const savedAddr = (await client.execute('SELECT id, latitude, longitude, place_name FROM customer_addresses')).rows[0];
  expect(savedAddr?.latitude).toBeCloseTo(40.377203, 5);
  expect(savedAddr?.longitude).toBeCloseTo(49.851648, 5);
  expect(String(savedAddr?.place_name)).toContain('28 May');
  const id = String(savedAddr?.id);
  // Half coordinate pair must be rejected cleanly.
  expect(
    await post('address-save', {
      recipient: 'Ayla',
      city: 'Bakı',
      line1: 'Test 1',
      latitude: '40.377',
      longitude: '',
    }),
  ).toMatchObject({ success: false });
  for (const action of ['address-default', 'address-delete'])
    expect(await post(action, { id })).toMatchObject({ success: true });
  await client.execute(
    "INSERT INTO products(id,slug,type,status,idx,brand_key,title,official_name,category,subcategory,created_at,updated_at) VALUES ('item','item','product','published',1,'brand','Serum','Serum','skincare','',1,1)",
  );
  expect((await customer('save', { product: 'item' })).saved).toEqual(['item']);
  const owner = String((await client.execute('SELECT id FROM customers')).rows[0]?.id);
  expect(await favoriteCount(owner)).toBe(1);
  await client.execute("UPDATE products SET status='draft' WHERE id='item'");
  expect(await favoriteCount(owner)).toBe(0);
  expect((await customer('remove', { product: 'item' })).saved).toEqual([]);
  const png = await sharp({ create: { width: 400, height: 400, channels: 3, background: 'green' } })
    .png()
    .toBuffer();
  await expect(processAvatar(png, 'image/jpeg')).rejects.toThrow();
  const form = new FormData();
  form.set('file', new File([new Uint8Array(png)], 'a.png', { type: 'image/png' }));
  const request = new Request('http://localhost/api/account/avatar', {
    method: 'POST',
    body: form,
    headers: { 'content-length': String(png.length + 250) },
  });
  expect((await upload({ cookies, request } as never)).status).toBe(200);
  expect((await photo({ cookies } as never)).headers.get('content-type')).toBe('image/webp');
  expect(await post('avatar-remove')).toMatchObject({ success: true });
  const first = cookies.get(CUSTOMER_COOKIE)?.value;
  const currentPassword = 'LongPassword123!';
  expect(await post('password-save', { newPassword: currentPassword, confirmPassword: currentPassword })).toMatchObject(
    { success: true },
  );
  expect(cookies.get(CUSTOMER_COOKIE)?.value).not.toBe(first);
  expect(await post('account-delete', { confirm: 'DELETE' })).toMatchObject({ success: false });
  expect(await post('google-unlink', { currentPassword: 'bad' })).toMatchObject({ success: false });
  email = 'new@example.test';
  const sent = await post('email-start', { email, currentPassword });
  expect(sent).toMatchObject({ success: true });
  expect(cookies.get('irzano_chg_challenge')?.path).toBe('/api/account');
  expect(await post('email-resend', { currentPassword })).toMatchObject({ success: false });
  expect(await post('email-confirm', { code: sent.devCode })).toMatchObject({ success: true });
  const password = 'UpdatedPassword123!';
  const reset = await customer('reset-send', { email });
  const fields = { email, code: reset.devCode, newPassword: password };
  expect(await customer('reset-confirm', fields)).toMatchObject({ success: true });
  expect(await customer('reset-confirm', fields)).toMatchObject({ success: false });
  expect(await post('notify-save')).toMatchObject({ success: false });
  expect(await customer('login', { email, password })).toMatchObject({ success: true });
  expect(await customer('logout')).toMatchObject({ success: true });
  expect(await customer('login', { email, password })).toMatchObject({ success: true });
  await client.execute({
    sql: "INSERT INTO orders(id,code,customer_name,phone,contact,created_at,updated_at,customer_id) VALUES ('ord','IRZ-123456','Test','0000',?,1,1,?)",
    args: [email, owner],
  });
  expect((await latestOrder(owner))?.code).toBe('IRZ-123456');
  expect(await post('account-delete', { confirm: 'DELETE', currentPassword: password })).toMatchObject({
    success: true,
  });
  expect(await canClaim('0000', email)).toBe(false);
  expect((await client.execute("SELECT customer_id,claimable FROM orders WHERE id='ord'")).rows[0]).toMatchObject({
    customer_id: null,
    claimable: 0,
  });
}, 30000);
test('phone initials skip international prefix', () => expect(initials('', '', '', 'wa:+994501112233')).toBe('99'));

test('checkout phone challenge is one-use and separate from customer sign-in', async () => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('VERCEL', '');
  vi.stubEnv('TURSO_DATABASE_URL', 'file:local.db');
  vi.stubEnv('AUTH_DEV_OTP_PREVIEW', '1');
  const { cookies } = browser();
  const phone = '+994501112233';
  const sent = await sendCheckoutPhoneOtp(cookies as never, phone, '127.0.0.1', 'az', 'http://127.0.0.1:4396');
  if (!('devCode' in sent) || !sent.devCode) throw Error('No preview');
  expect(await verifyCheckoutPhoneOtp(cookies as never, phone, '127.0.0.1', sent.devCode)).toBe('success');
  expect(await verifyCheckoutPhoneOtp(cookies as never, phone, '127.0.0.1', sent.devCode)).toBe('invalid');
});
test('WhatsApp reset keeps phone authentication and rejects email changes', async () => {
  vi.stubEnv('AUTH_DEV_OTP_PREVIEW', '1');
  vi.stubEnv('TURSO_DATABASE_URL', 'file:local.db');
  vi.stubEnv('WHATSAPP_CLOUD_TOKEN', '');
  vi.stubEnv('WHATSAPP_OTP_WEBHOOK_URL', '');
  const { customer, post } = browser();
  const target = { channel: 'whatsapp', phone: '+994501112234' };
  const challenge = await customer('otp-send', target);
  expect(await customer('otp-verify', { ...target, code: challenge.devCode })).toMatchObject({ success: true });
  expect(await post('email-start', { email: 'new@example.test' })).toMatchObject({ success: false });
  expect(await customer('reset-send', { channel: 'email', email: 'wa:' + target.phone })).toMatchObject({
    success: false,
  });
  const reset = await customer('reset-send', target);
  const password = 'LongPassword112!';
  expect(await customer('reset-confirm', { ...target, code: reset.devCode, newPassword: password })).toMatchObject({
    success: true,
  });
  expect(await customer('login', { ...target, password })).toMatchObject({ success: true });
});

test('checkout uses the selected webhook token and never returns a production preview', async () => {
  vi.stubEnv('SMS_OTP_WEBHOOK_URL', 'invalid');
  vi.stubEnv('SMS_OTP_WEBHOOK_TOKEN', 'sms-fixture');
  vi.stubEnv('WHATSAPP_OTP_WEBHOOK_URL', 'https://example.test/whatsapp');
  vi.stubEnv('WHATSAPP_OTP_WEBHOOK_TOKEN', 'wa-fixture');
  const mock = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', mock);
  try {
    const sent = await sendCheckoutPhoneOtp(
      browser().cookies as never,
      '+994501112222',
      '127.0.0.1',
      'az',
      'https://example.test',
    );
    expect(sent.success).toBe(true);
    expect(sent).not.toHaveProperty('devCode');
    expect(mock).toHaveBeenCalledWith(
      'https://example.test/whatsapp',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer wa-fixture' }),
      }),
    );
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
