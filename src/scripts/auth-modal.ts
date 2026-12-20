import { authText } from '../i18n/auth';
import { actions } from '../i18n/actions';
import { member } from '../i18n/member';
import { flash, toast } from './toast';
import { openDialog, closeDialog } from './dialog';

const language = document.documentElement.lang;
const lang = language === 'ru' || language === 'en' ? language : 'az';
const a = authText(lang);
const words = actions(lang);
const account = (lang === 'az' ? '' : '/' + lang) + '/account';
const panel = document.querySelector<HTMLElement>('.auth-panel');
const modal = panel instanceof HTMLDialogElement ? panel : null;
const pendingKey = 'irzano-pending-fav';

function destination() {
  const here = new URL(location.href);
  const next = here.searchParams.get('next') || '';
  if (here.pathname.replace(/\/$/, '') === account) {
    return /^\/(?:en\/|ru\/)?(?:checkout|catalog|product\/[\w%-]+)\/?(?:\?[^#\s\\]*)?(?:#reviews)?$/.test(next)
      ? next
      : account;
  }
  const path = here.pathname;
  if (panel?.dataset.reviews === 'yes') return path + '#reviews';
  return path + (/\/catalog\/?$/.test(path) ? here.search : '');
}

export function openAuth(favorite = '', reviews = false) {
  if (!panel) {
    location.assign(account);
    return;
  }
  panel.dataset.reviews = reviews ? 'yes' : '';
  panel.dataset.pending = favorite;
  if (modal) {
    openDialog(modal, { initialFocus: panel.querySelector<HTMLInputElement>('[name=email]') });
  }
  if (favorite) toast(words.signIn, { id: 'auth-fav-hint', type: 'info' });
}

function bind(panel: HTMLElement) {
  const form = panel.querySelector<HTMLFormElement>('[data-auth-form]')!;
  const channelInput = form.querySelector<HTMLInputElement>('input[name=channel]');
  const emailField = form.querySelector<HTMLElement>('[data-email-field]');
  const phoneField = form.querySelector<HTMLElement>('[data-phone-field]');
  const email = form.querySelector<HTMLInputElement>('input[name=email]')!;
  const phone = form.querySelector<HTMLInputElement>('input[name=phone]');
  const code = form.querySelector<HTMLInputElement>('input[name=code]')!;
  const pw = form.querySelector<HTMLInputElement>('input[name=password]')!;
  const submit = form.querySelector<HTMLButtonElement>('[data-auth-submit]')!;
  const resend = form.querySelector<HTMLButtonElement>('[data-resend]')!;
  const changeBtn = form.querySelector<HTMLButtonElement>('[data-change]')!;
  const mode = form.querySelector<HTMLButtonElement>('[data-mode]')!;
  const message = form.querySelector<HTMLElement>('[data-auth-error]')!;
  const preview = form.querySelector<HTMLElement>('[data-preview]')!;
  const tabs = Array.from(form.querySelectorAll<HTMLButtonElement>('[data-channel]'));
  let channel: 'email' | 'whatsapp' = 'email';
  let step: 'email' | 'otp' | 'password' = 'email';
  let resetting = false;
  const forgot = form.querySelector<HTMLButtonElement>('[data-forgot]')!;
  const fresh = form.querySelector<HTMLInputElement>('[name=newPassword]')!;
  let busy = false;
  let cooldown = 0;
  let timer = 0;
  const retry = () => {
    const seconds = Math.ceil((cooldown - Date.now()) / 1000);
    resend.disabled = busy || seconds > 0;
    resend.textContent = a.resend + (seconds > 0 ? ' (' + seconds + ')' : '');
    if (seconds <= 0) clearInterval(timer);
  };
  function setChannel(next: 'email' | 'whatsapp', focus = true) {
    channel = next;
    if (channelInput) channelInput.value = next;
    tabs.forEach((t) => t.setAttribute('aria-pressed', t.dataset.channel === next ? 'true' : 'false'));
    if (emailField) emailField.hidden = next !== 'email';
    if (phoneField) phoneField.hidden = next !== 'whatsapp';
    email.disabled = next !== 'email';
    if (phone) phone.disabled = next !== 'whatsapp';
    changeBtn.textContent = next === 'whatsapp' ? a.changePhone : a.change;
    show('email', focus);
  }
  function show(next: typeof step, focus = true) {
    step = next;
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    const activeInput = channel === 'whatsapp' && phone ? phone : email;
    email.readOnly = next === 'otp';
    if (phone) phone.readOnly = next === 'otp';
    code.disabled = next !== 'otp';
    pw.disabled = next !== 'password';
    forgot.hidden = next !== 'password';
    fresh.disabled = !(resetting && next === 'otp');
    fresh.parentElement!.hidden = fresh.disabled;
    fresh.value = '';
    form.querySelector<HTMLElement>('[data-otp]')!.hidden = code.disabled;
    form.querySelector<HTMLElement>('[data-password]')!.hidden = pw.disabled;
    panel.querySelector<HTMLElement>('#auth-title span')!.textContent = resetting ? a.reset : a.title;
    panel.toggleAttribute('data-recovering', resetting);
    mode.textContent = next === 'password' ? a.useCode : a.usePassword;
    submit.textContent = resetting
      ? next === 'otp'
        ? a.reset
        : a.sendRecovery
      : next === 'password'
        ? member(lang).login
        : a.go + ' →';
    message.hidden = true;
    pw.value = code.value = preview.textContent = '';
    preview.hidden = true;
    if (focus) (next === 'otp' ? code : next === 'password' && activeInput.value ? pw : activeInput).focus();
  }
  function fail(text: string, field?: HTMLInputElement) {
    message.hidden = false;
    message.textContent = text;
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.addEventListener(
        'input',
        () => {
          field.removeAttribute('aria-invalid');
          message.hidden = true;
        },
        { once: true },
      );
    }

    field?.focus();
    field?.select();
  }
  function remember() {
    try {
      sessionStorage.removeItem(pendingKey);
      if (panel.dataset.compose === 'yes') sessionStorage.setItem('irzano:compose', location.pathname);
      if (panel.dataset.pending) sessionStorage.setItem(pendingKey, panel.dataset.pending);
    } catch {
      toast(words.storage, { type: 'warning' });
    }
  }
  async function send(again = false) {
    if (busy) return;
    if (channel === 'whatsapp' && phone) {
      const digits = phone.value.replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 15) return fail(a.invalidPhone, phone);
    } else if (!email.validity.valid) {
      return fail(a.invalidEmail, email);
    }
    if (step === 'otp' && !again && !code.validity.valid) return fail(a.invalidCode, code);
    if (step === 'password' && !pw.value) return fail(a.invalidPassword, pw);
    if (resetting && step === 'otp' && !again && fresh.value.length < 10) return fail(a.newPassword, fresh);
    busy = true;
    message.hidden = true;
    const action = resetting
      ? step === 'otp' && !again
        ? 'reset-confirm'
        : 'reset-send'
      : step === 'password'
        ? 'login'
        : step === 'otp' && !again
          ? 'otp-verify'
          : 'otp-send';
    const data = new FormData(form);
    data.set('action', action);
    if (action === 'reset-send' || action === 'otp-send') {
      data.delete('newPassword');
      data.delete('code');
    }
    form.setAttribute('aria-busy', 'true');
    panel.querySelectorAll('button:not([data-auth-close])').forEach((b) => b.setAttribute('disabled', ''));
    email.readOnly = code.readOnly = pw.readOnly = fresh.readOnly = true;
    if (phone) phone.readOnly = true;
    try {
      const response = await fetch('/api/customer', {
        method: 'POST',
        body: data,
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json();
      if (modal && !modal.open && (action === 'otp-send' || action === 'reset-send')) return;
      if (!response.ok || !result.success) {
        if (response.status === 429 || ['limit', 'rate_limit'].includes(result.error)) return fail(words.rate);
        if (result.error === 'unavailable') return fail(action === 'otp-send' ? a.unavailable : words.error);
        if (action === 'otp-verify' || action === 'reset-confirm') return fail(a.invalidCode, code);
        if (action === 'login') return fail(a.invalidPassword, pw);
        return channel === 'whatsapp' && phone ? fail(a.invalidPhone, phone) : fail(a.invalidEmail, email);
      }
      if (action === 'otp-send' || action === 'reset-send') {
        if (again) {
          code.value = '';
          code.focus();
        } else show('otp');
        cooldown = Date.now() + 60000;
        clearInterval(timer);
        timer = window.setInterval(retry, 1000);
        if (import.meta.env.DEV && result.devCode) {
          preview.hidden = false;
          preview.textContent = a.preview + ' · ' + result.devCode;
        }
        toast(again ? a.resent : channel === 'whatsapp' ? a.sentWhatsapp : a.sent, { type: 'success' });
        return;
      }
      if (action === 'reset-confirm') {
        resetting = false;
        if (modal && document.querySelector('.acct-dash')) {
          fresh.value = '';
          location.replace(account + '?recovered=' + channel);
          return;
        }
        show('password');
        toast(a.updated, { type: 'success' });
        return;
      }
      remember();
      flash(result.registered ? 'register' : 'login');
      if (result.claimed) {
        try {
          sessionStorage.setItem('irzano-claimed', '1');
        } catch {
          toast(a.claimed);
        }
      }
      const target = destination();
      if (target.endsWith('#reviews')) {
        history.replaceState(history.state, '', target);
        location.reload();
      } else location.assign(target);
    } catch {
      fail(words.error);
    } finally {
      busy = false;
      form.removeAttribute('aria-busy');
      panel.querySelectorAll('button[disabled]').forEach((b) => b.removeAttribute('disabled'));
      email.readOnly = step === 'otp';
      if (phone) phone.readOnly = step === 'otp';
      code.readOnly = pw.readOnly = fresh.readOnly = false;
      retry();
    }
  }
  tabs.forEach((tab) => {
    tab.onclick = () => {
      if (busy) return;
      setChannel(tab.dataset.channel === 'whatsapp' ? 'whatsapp' : 'email');
    };
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void send();
  });
  code.addEventListener('input', () => {
    code.value = code.value.replace(/\D/g, '').slice(0, 6);
  });
  resend.onclick = () => void send(true);
  mode.onclick = () => {
    resetting = false;
    show(step === 'password' ? 'email' : 'password');
  };
  forgot.onclick = () => {
    resetting = true;
    show('email');
  };
  changeBtn.onclick = () => show('email');
  panel.querySelectorAll<HTMLButtonElement>('[data-provider]').forEach((button) => {
    const network = button.form!;
    network.addEventListener('submit', (event) => {
      if (busy) {
        event.preventDefault();
      } else {
        remember();
        network.querySelector<HTMLInputElement>('[name=next]')!.value = destination();
      }
    });
  });
  const recovered = new URLSearchParams(location.search).get('recovered');
  if (!modal && (recovered === 'email' || recovered === 'whatsapp')) {
    setChannel(recovered, false);
    show('password');
    toast(a.updated, { type: 'success' });
    history.replaceState(history.state, '', account);
  }
  if (modal) {
    document.addEventListener('click', (event) => {
      const trigger = (event.target as Element).closest<HTMLElement>('[data-recovery]');
      if (!trigger || busy) return;
      const whatsapp = trigger.hasAttribute('data-phone-account');
      const field = whatsapp ? phone : email;
      if (!field) return;
      field.value = trigger.dataset.recovery ?? '';
      resetting = true;
      setChannel(whatsapp ? 'whatsapp' : 'email', false);
      openAuth();
      field.focus();
    });
    modal.querySelector<HTMLButtonElement>('[data-auth-close]')!.onclick = () => closeDialog(modal);
    modal.addEventListener('close', () => {
      resetting = false;
      form.reset();
      setChannel('email', false);
      delete panel.dataset.pending;
      delete panel.dataset.compose;
    });
    modal.addEventListener('click', (event) => {
      if (event.target === modal) closeDialog(modal);
    });
  }
}

if (panel) bind(panel);
if (new URLSearchParams(location.search).get('deleted') === '1') {
  toast({ az: 'Hesabınız silindi.', ru: 'Аккаунт удалён.', en: 'Account deleted.' }[lang], { type: 'success' });
}
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const trigger = (event.target as Element).closest<HTMLElement>('[data-auth-open]');
  if (!trigger) return;
  event.preventDefault();
  if (panel) panel.dataset.compose = trigger.hasAttribute('data-write-review') ? 'yes' : '';
  openAuth('', trigger.hasAttribute('data-auth-reviews'));
});
try {
  if (sessionStorage.getItem('irzano-claimed')) {
    sessionStorage.removeItem('irzano-claimed');
    toast(a.claimed);
  }
} catch {
  /* A blocked session store does not disable account access. */
}
