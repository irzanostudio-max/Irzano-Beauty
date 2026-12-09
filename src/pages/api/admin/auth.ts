import type { APIRoute } from 'astro';
import { clientIpFromRequest, login, logout } from '../../../lib/admin-auth';

export const prerender = false;

const ACCOUNTS = new Set(['owner', 'denmark_partner']);

export const POST: APIRoute = async ({ request, cookies, redirect, clientAddress }) => {
  const form = await request.formData();
  const action = String(form.get('action') ?? 'login');

  if (action === 'logout') {
    await logout(cookies);
    return redirect('/admin/login');
  }

  const account = String(form.get('account') ?? '');
  const password = String(form.get('password') ?? '');
  if (!ACCOUNTS.has(account) || !password) return redirect('/admin/login?e=invalid');

  const ip = clientIpFromRequest(request, clientAddress);
  const result = await login(account, password, cookies, ip);
  if (!result.ok) return redirect(`/admin/login?e=${result.reason}`);
  return redirect('/admin');
};
