import { initials } from '../../lib/avatar';
import { composeDisplayName, formatPersonName, maskedPhone } from '../../lib/customer-input';
import type { APIRoute } from 'astro';
import { customer, CUSTOMER_COOKIE, logout } from '../../lib/customer';
import { addressErrors, addressSchema, localeSchema, normalizePhone, profileSchema } from '../../lib/customer-input';
import { setLocalePref, setNotifyPrefs, updateProfile } from '../../lib/customer-profile';
import { createAddress, deleteAddress, setDefaultAddress, updateAddress } from '../../lib/customer-address';
import {
  cancelEmailChange,
  reauthenticate,
  revokeSession,
  unlinkGoogle,
  changePassword,
  confirmEmailChange,
  deleteAccount,
  revokeOtherSessions,
  startEmailChange,
} from '../../lib/customer-security';
import { avatarStorage } from '../../lib/avatar-storage';
import { localePath } from '../../i18n/ui';
import { resolveLang } from '../../lib/routes';

export const prerender = false;
const headers = { 'Cache-Control': 'private, no-store' };

const DELETE_WORDS = new Set(['SİL', 'SIL', 'УДАЛИТЬ', 'DELETE']);

export const POST: APIRoute = async (ctx) => {
  const { request, cookies, redirect, clientAddress, url } = ctx;
  const data = await request.formData().catch(() => null);
  if (!data) return Response.json({ success: false, error: 'invalid' }, { status: 400, headers });
  const value = (key: string) => String(data.get(key) ?? '');
  const bool = (key: string) => {
    const v = value(key);
    return v === 'on' || v === 'true' || v === '1';
  };
  const lang = resolveLang(value('lang')) ?? 'az';
  const action = value('action');
  const wantsJson = request.headers.get('accept')?.includes('application/json') ?? false;

  const user = await customer(cookies);
  if (!user)
    return wantsJson
      ? Response.json({ success: false, error: 'unauthorized' }, { status: 401, headers })
      : redirect(localePath(lang, '/account'), 303);

  const to = (slug: string) => localePath(lang, slug ? `/account/${slug}` : '/account');
  const ok = (slug: string, code: string) =>
    wantsJson ? Response.json({ success: true, code }, { headers }) : redirect(to(slug) + '?ok=' + code, 303);
  const err = (slug: string, code: string, status = code === 'limit' ? 429 : code === 'unavailable' ? 503 : 422) =>
    wantsJson
      ? Response.json({ success: false, error: code }, { status, headers })
      : redirect(to(slug) + '?err=' + code, 303);

  try {
    const token = cookies.get(CUSTOMER_COOKIE)?.value ?? '';
    if (
      ['account-delete', 'google-unlink'].includes(action) &&
      !(await reauthenticate(user.id, token, value('currentPassword')))
    )
      return err('tehlukesizlik', 'wrong');
    switch (action) {
      case 'profile-save': {
        const parsed = profileSchema.safeParse({
          firstName: value('firstName'),
          lastName: value('lastName'),
          phone: value('phone'),
        });
        if (!parsed.success) return err('profil', 'invalid');
        const phone = normalizePhone(parsed.data.phone);
        if (phone === null) return err('profil', 'phone');
        const firstName = formatPersonName(parsed.data.firstName, lang);
        const lastName = formatPersonName(parsed.data.lastName, lang);
        await updateProfile(user.id, { firstName, lastName, phone });
        if (wantsJson) {
          const display = composeDisplayName(firstName, lastName, user.firstName || user.lastName ? '' : user.name, lang);
          return Response.json(
            {
              success: true,
              code: 'profile',
              profile: {
                firstName,
                lastName,
                phone,
                masked: maskedPhone(phone, user.email),
                name: display || user.email.replace(/^wa:/, ''),
                initials: initials(firstName, lastName, display, user.email),
              },
            },
            { headers },
          );
        }
        return ok('profil', 'profile');
      }

      case 'avatar-remove': {
        await avatarStorage.delForCustomer(user.id);
        return ok('profil', 'avatar');
      }

      case 'locale-save': {
        const parsed = localeSchema.safeParse(value('locale'));
        if (!parsed.success) return err('profil', 'invalid');
        await setLocalePref(user.id, parsed.data);
        const chosen = parsed.data;
        if (chosen === 'az' || chosen === 'ru' || chosen === 'en') {
          cookies.set('irzano_lang', chosen, {
            path: '/',
            sameSite: 'lax',
            secure: import.meta.env.PROD,
            httpOnly: false,
            maxAge: 60 * 60 * 24 * 365,
          });
        } else {
          cookies.delete('irzano_lang', { path: '/' });
        }
        const targetLang = chosen === 'az' || chosen === 'ru' || chosen === 'en' ? chosen : lang;
        const targetUrl = localePath(targetLang, '/account/profil') + '?ok=locale';
        return wantsJson
          ? Response.json({ success: true, code: 'locale', lang: targetLang, redirect: targetUrl }, { headers })
          : redirect(targetUrl, 303);
      }

      case 'notify-save': {
        await setNotifyPrefs(user.id, bool('order'), bool('marketing'));
        return ok('bildirisler', 'prefs');
      }

      case 'address-save': {
        const parsed = addressSchema.safeParse({
          label: value('label'),
          recipient: value('recipient'),
          phone: value('phone'),
          city: value('city'),
          region: value('region'),
          line1: value('line1'),
          line2: value('line2'),
          postal: value('postal'),
          notes: value('notes'),
          latitude: value('latitude'),
          longitude: value('longitude'),
          placeName: value('placeName'),
          isDefault: bool('isDefault'),
        });
        if (!parsed.success) return err('unvanlarim', 'invalid');
        const phone = normalizePhone(parsed.data.phone);
        const fieldErrors = addressErrors(parsed.data, phone);
        if (phone === null) return err('unvanlarim', 'phone');
        if (Object.keys(fieldErrors).length) return err('unvanlarim', 'invalid');
        const id = value('id');
        const saved = id
          ? await updateAddress(user.id, id, parsed.data, phone ?? '')
          : await createAddress(user.id, parsed.data, phone ?? '');
        if (!saved) return err('unvanlarim', 'unavailable');
        return ok('unvanlarim', 'address');
      }

      case 'address-delete': {
        const done = await deleteAddress(user.id, value('id'));
        return done ? ok('unvanlarim', 'address-del') : err('unvanlarim', 'unavailable');
      }

      case 'address-default': {
        const done = await setDefaultAddress(user.id, value('id'));
        return done ? ok('unvanlarim', 'address-def') : err('unvanlarim', 'unavailable');
      }

      case 'password-save': {
        const next = value('newPassword');
        if (next !== value('confirmPassword')) return err('tehlukesizlik', 'mismatch');
        const result = await changePassword(cookies, user.id, value('currentPassword'), next);
        if (result === 'limit') return err('tehlukesizlik', result);
        if (result === 'weak') return err('tehlukesizlik', 'weak');
        if (result === 'wrong') return err('tehlukesizlik', 'wrong');
        if (result !== 'ok') return err('tehlukesizlik', 'unavailable');
        return ok('tehlukesizlik', 'password');
      }

      case 'email-resend':
      case 'email-start': {
        let devCode = '';
        const result = await startEmailChange(
          cookies,
          user.id,
          user.email,
          action === 'email-resend' ? user.pendingEmail : value('email'),
          clientAddress,
          lang,
          url.origin,
          value('currentPassword'),
          action === 'email-resend',
          (code) => {
            devCode = code;
          },
        );
        if (wantsJson && devCode && result === 'ok')
          return Response.json({ success: true, code: 'email-sent', devCode }, { headers });
        if (result === 'ok') return ok('tehlukesizlik', 'email-sent');
        return err('tehlukesizlik', result);
      }

      case 'email-confirm': {
        const result = await confirmEmailChange(cookies, user.id, clientAddress, value('code'), lang, url.origin);
        if (result === 'ok') return ok('tehlukesizlik', 'email');
        return err('tehlukesizlik', result);
      }

      case 'email-cancel': {
        await cancelEmailChange(user.id, cookies);
        return ok('tehlukesizlik', 'email-cancel');
      }

      case 'sessions-revoke':
        return (await revokeSession(user.id, token, value('ref')))
          ? ok('tehlukesizlik', 'sessions')
          : err('tehlukesizlik', 'invalid');
      case 'google-unlink':
        return (await unlinkGoogle(user.id)) ? ok('tehlukesizlik', 'unlinked') : err('tehlukesizlik', 'guard');
      case 'sessions-revoke-others': {
        const token = cookies.get(CUSTOMER_COOKIE)?.value ?? '';
        await revokeOtherSessions(user.id, token);
        return ok('tehlukesizlik', 'sessions');
      }

      case 'account-delete': {
        if (!DELETE_WORDS.has(value('confirm').trim().toUpperCase())) return err('tehlukesizlik', 'confirm');
        await deleteAccount(user.id);
        await logout(cookies);
        return wantsJson
          ? Response.json({ success: true, code: 'deleted' }, { headers })
          : redirect(localePath(lang, '/account') + '?deleted=1', 303);
      }

      default:
        return new Response(null, { status: 400 });
    }
  } catch {
    return err(sectionFor(action), 'unavailable');
  }
};

/** Best-effort section slug for an action, so an error redirect lands on the right page. */
function sectionFor(action: string): string {
  if (action.startsWith('address')) return 'unvanlarim';
  if (action.startsWith('notify')) return 'bildirisler';
  if (
    action.startsWith('password') ||
    action.startsWith('email') ||
    action.startsWith('sessions') ||
    action.startsWith('account')
  )
    return 'tehlukesizlik';
  return 'profil';
}
