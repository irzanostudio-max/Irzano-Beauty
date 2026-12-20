import { openDialog, closeDialog } from './dialog';
import { account } from '../i18n/account';
import { toast } from './toast';

/**
 * Progressive enhancement for the account area: the profile edit dialog (layout 06), avatar
 * upload/remove, autosubmitting preference controls, and the no-JS fallback cleanup. Read views and
 * plain-form posts work without this script; it only upgrades the experience.
 */

const langAttr = document.documentElement.lang;
const lang = langAttr === 'ru' || langAttr === 'en' ? langAttr : 'az';
const a = account(lang);

const AVATAR_MAX = 5 * 1024 * 1024;
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/* ---- No-JS fallbacks: hide controls only needed without scripting ---- */
document.querySelectorAll<HTMLElement>('[data-no-js-only]').forEach((el) => {
  el.hidden = true;
});

/* ---- Autosubmit selects/toggles ---- */
document.querySelectorAll<HTMLElement>('[data-autosubmit]').forEach((control) => {
  control.addEventListener('change', () => {
    (control.closest('form') as HTMLFormElement | null)?.requestSubmit();
  });
});

/* ---- Avatar upload / remove ---- */
function avatarViews(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-avatar-view]'));
}
function statusEls(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-avatar-status]'));
}
function setStatus(text: string, state: '' | 'busy' | 'error') {
  statusEls().forEach((el) => {
    el.textContent = text;
    if (state) el.dataset.state = state;
    else delete el.dataset.state;
  });
}
function paintAvatar(url: string) {
  avatarViews().forEach((view) => {
    const size = view.classList.contains('acct-nav__avatar')
      ? 52
      : view.classList.contains('acct-avatar-edit__view')
        ? 76
        : 84;
    view.textContent = view.dataset.initials ?? '·';
    if (url) {
      const image = new Image(size, size);
      image.alt = '';
      image.src = url;
      view.replaceChildren(image);
    }
    view.toggleAttribute('data-busy', false);
  });
}

const fileInput = document.querySelector<HTMLInputElement>('[data-avatar-input]');
const removeButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-avatar-remove]'));

const preview = document.querySelector<HTMLDialogElement>('[data-photo-confirm]');
if (fileInput && preview) {
  const save = preview.querySelector<HTMLButtonElement>('[data-save-photo]')!;
  const cancel = preview.querySelector<HTMLButtonElement>('[data-cancel-photo]')!;
  const progress = preview.querySelector('progress')!;
  const range = preview.querySelector('input')!;
  const camera = document.querySelector<HTMLInputElement>('[data-camera]')!;
  let busy = false;
  let removalRequested = false;
  let candidate: Awaited<ReturnType<typeof import('./avatar-crop').crop>> | null = null;
  async function choose(file: File | null) {
    if (busy || preview!.open) return;
    if (file && !AVATAR_TYPES.includes(file.type)) return setStatus(a.avatarBadType, 'error');
    if (file && file.size > AVATAR_MAX) return setStatus(a.avatarTooLarge, 'error');
    busy = true;
    try {
      removalRequested = file === null;
      candidate = file ? await (await import('./avatar-crop')).crop(file, preview!) : null;
      preview!.querySelector('canvas')!.hidden = !file;
      range.parentElement!.hidden = !file;
      save.textContent = file ? a.save : a.removePhoto;
      setStatus(file ? a.photoHint : a.removePhoto, '');
      openDialog(preview, {
        allowNested: true,
        initialFocus: cancel,
        hasUnsavedChanges: () => busy,
        onBeforeClose: () => {
          removalRequested = false;
          candidate?.dispose();
          candidate = null;
          setStatus(a.photoHint, '');
        },
      });
    } catch {
      setStatus(a.avatarFailed, 'error');
    } finally {
      busy = false;
    }
  }
  cancel.onclick = () => {
    if (!busy) closeDialog(preview);
  };
  document
    .querySelectorAll<HTMLElement>('[data-avatar-pick]')
    .forEach((btn) => (btn.onclick = () => fileInput.click()));
  document.querySelectorAll<HTMLElement>('[data-open-camera]').forEach((btn) => (btn.onclick = () => camera.click()));
  removeButtons().forEach((btn) => (btn.onclick = () => void choose(null)));
  for (const input of [fileInput, camera])
    input.onchange = () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) void choose(file);
    };
  const zone = document.querySelector<HTMLElement>('[data-dropzone]')!;
  fileInput.dataset.ready = 'true';
  zone.ondragover = (e) => e.preventDefault();
  zone.ondrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files[0];
    if (file) void choose(file);
  };
  save.onclick = async () => {
    if (busy || !preview.open || (!candidate && !removalRequested)) return;
    busy = save.disabled = cancel.disabled = range.disabled = true;
    preview.setAttribute('aria-busy', 'true');
    progress.hidden = !candidate;
    progress.value = 0;
    try {
      if (candidate) paintAvatar(await candidate.upload(progress));
      else {
        const res = await fetch('/api/account/avatar', { method: 'DELETE', signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw Error();
        paintAvatar('');
      }
      removeButtons().forEach((b) => (b.hidden = !candidate));
      closeDialog(preview);
      toast(a.saved, { type: 'success' });
    } catch {
      setStatus(a.avatarFailed, 'error');
    } finally {
      busy = save.disabled = cancel.disabled = range.disabled = false;
      progress.hidden = true;
      preview.removeAttribute('aria-busy');
    }
  };
}

/* ---- Profile edit dialog ---- */
const dialog = document.querySelector<HTMLDialogElement>('[data-edit-profile]');
const form = dialog?.querySelector<HTMLFormElement>('[data-profile-form]');

if (dialog && form) {
  const fields = ['firstName', 'lastName', 'phone'] as const;
  const inputs = fields.map((n) => form.querySelector<HTMLInputElement>(`[name=${n}]`)!).filter(Boolean);
  const saveBtn = form.querySelector<HTMLButtonElement>('[data-profile-save]')!;
  const errorEl = form.querySelector<HTMLElement>('[data-profile-error]')!;
  let snapshot = '';
  let submitting = false;
  const guard = document.querySelector<HTMLDialogElement>('[data-discard]')!;
  const resume = guard.querySelector<HTMLButtonElement>('[data-resume]')!;
  let destination = '';
  function clear(input: HTMLInputElement) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    document.getElementById('invalid-' + input.name)!.hidden = true;
  }
  function invalid(input: HTMLInputElement, message: string) {
    const error = document.getElementById('invalid-' + input.name)!;
    error.textContent = message;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', error.id);
    input.focus();
  }

  const current = () => JSON.stringify(inputs.map((i) => i.value));
  const dirty = () => current() !== snapshot;
  const refresh = () => {
    saveBtn.disabled = submitting || !dirty();
    if (!dirty()) saveBtn.textContent = a.noChanges;
    else saveBtn.textContent = a.save;
  };

  function open(trigger: HTMLElement) {
    inputs.forEach(clear);
    snapshot = current();
    errorEl.hidden = true;
    refresh();
    openDialog(dialog, {
      trigger,
      initialFocus: inputs[0],
      hasUnsavedChanges: () => submitting || dirty(),
      onConfirmDiscard: () => {
        tryClose();
        return false;
      },
    });
    inputs[0]?.focus();
  }
  function tryClose(next = '') {
    if (submitting) return;
    destination = next;
    if (!dirty()) {
      closeDialog(dialog);
      if (next) location.assign(next);
      return;
    }
    openDialog(guard, { allowNested: true, initialFocus: resume });
  }
  resume.onclick = () => closeDialog(guard);
  guard.querySelector<HTMLButtonElement>('[data-drop-changes]')!.onclick = () => {
    form.reset();
    inputs.forEach(clear);
    closeDialog(guard, { immediate: true });
    closeDialog(dialog);
    if (destination) location.assign(destination);
  };
  dialog.querySelector<HTMLAnchorElement>('a[href$="#email"]')?.addEventListener('click', (e) => {
    e.preventDefault();
    tryClose((e.currentTarget as HTMLAnchorElement).href);
  });
  window.addEventListener('beforeunload', (event) => {
    if (dialog.open && dirty()) event.preventDefault();
  });
  document
    .querySelectorAll<HTMLElement>('[data-open-edit]')
    .forEach((btn) => btn.addEventListener('click', () => open(btn)));
  dialog
    .querySelectorAll<HTMLElement>('[data-modal-close]')
    .forEach((btn) => btn.addEventListener('click', () => tryClose()));
  inputs.forEach((i) =>
    i.addEventListener('input', () => {
      clear(i);
      refresh();
    }),
  );
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) tryClose();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!dirty() || submitting) return;
    for (const input of inputs) {
      const v = input.value.trim();
      if (input.name === 'phone' && v && !/^(?:\+|00)?[1-9]\d{7,14}$|^0\d{9}$/.test(v.replace(/[\s()-]/g, '')))
        return invalid(input, a.invalidPhone);
      if (input.name !== 'phone' && (v.length > 60 || /[<>]/.test(v) || (input.value && !v)))
        return invalid(input, a.badName);
    }
    submitting = true;
    saveBtn.disabled = true;
    errorEl.hidden = true;
    form.setAttribute('aria-busy', 'true');
    const body = new FormData(form);
    inputs.forEach((i) => {
      i.readOnly = true;
      i.removeAttribute('aria-invalid');
    });
    body.set('action', 'profile-save');
    body.set('lang', lang);
    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        body,
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        errorEl.hidden = result.error === 'phone';
        errorEl.textContent = result.error === 'phone' ? a.invalidPhone : a.saveFailed;
        const phone = form.querySelector<HTMLInputElement>('[name=phone]');
        if (result.error === 'phone' && phone) {
          phone.setAttribute('aria-invalid', 'true');
          phone.focus();
        }
        if (phone && result.error === 'phone') invalid(phone, a.invalidPhone);
        return;
      }
      const profile = result.profile;
      for (const input of inputs) {
        const value = profile[input.name];
        input.defaultValue = input.value = value;
        const row = document.querySelector<HTMLElement>('[data-profile-value="' + input.name + '"]');
        if (row) row.textContent = (input.name === 'phone' ? profile.masked : value) || a.notSet;
      }
      for (const view of avatarViews()) {
        view.dataset.initials = profile.initials;
        if (!view.querySelector('img')) view.textContent = profile.initials;
      }
      const name = document.querySelector('.acct-nav__name strong');
      if (name) name.textContent = profile.name;
      snapshot = current();
      closeDialog(dialog);
      toast(a.saved, { type: 'success' });
    } catch {
      errorEl.hidden = false;
      errorEl.textContent = a.saveFailed;
      saveBtn.disabled = false;
    } finally {
      inputs.forEach((i) => {
        i.readOnly = false;
      });
      submitting = false;
      refresh();
      form.removeAttribute('aria-busy');
    }
  });
}

const menu = document.querySelector<HTMLButtonElement>('.account-menu');
if (menu) {
  menu.hidden = false;
  menu.onclick = () => {
    menu.focus({ preventScroll: true });
    menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true'));
  };
  menu.closest('nav')?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      menu.setAttribute('aria-expanded', 'false');
      menu.focus();
    }
  });
}
document.querySelectorAll<HTMLElement>('.acct-flash').forEach((banner) => {
  banner.removeAttribute('role');
  toast(banner.textContent?.trim() || a.saved, {
    type: banner.classList.contains('acct-flash--err') ? 'error' : 'success',
  });
  banner.hidden = true;
});
function trackEmailChallenge() {
  const panel = document.querySelector<HTMLElement>('[data-pending-ms]');
  const button = panel?.querySelector<HTMLButtonElement>('[value=email-resend]');
  const timer = panel?.querySelector<HTMLElement>('[data-resend-time]');
  if (!panel || !button || !timer) return;
  const expires = Date.now() + Number(panel.dataset.pendingMs);
  function tick() {
    if (!panel!.isConnected) return;
    const remaining = expires - Date.now();
    const seconds = Math.max(0, Math.ceil((remaining - 540000) / 1000));
    timer!.textContent = seconds ? ' (' + seconds + ')' : '';
    if (!button!.form?.hasAttribute('aria-busy')) button!.disabled = seconds > 0;
    if (remaining <= 0) {
      if (button!.form?.hasAttribute('aria-busy')) return void window.setTimeout(tick, 1000);
      panel!
        .querySelectorAll('input[name=code],button:not([value=email-cancel])')
        .forEach((el) => el.setAttribute('disabled', ''));
      const message = document.createElement('p');
      message.role = 'status';
      message.textContent = a.expired;
      panel!.prepend(message);
      return;
    }
    window.setTimeout(tick, seconds ? 1000 : Math.min(remaining, 10000));
  }
  tick();
}
trackEmailChallenge();

const errors: Record<string, string> = {
  get wrong() {
    return document.querySelector('input[name=currentPassword]') ? a.wrongCurrent : a.fresh;
  },
  weak: a.passwordWeak,
  mismatch: a.passwordMismatch,
  format: a.invalidEmail,
  invalid: a.codeError,
  expired: a.expired,
  phone: a.invalidPhone,
  same: a.same,
  google: a.googleEmailNote,
  guard: a.guard,
  limit: a.later,
  rate_limit: a.later,
  confirm: a.deleteConfirmLabel,
};
document.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLElement>('[data-edit-address]');
  const editor = document.querySelector<HTMLDialogElement>('[data-address-editor]');
  if (!editor) return;
  if ((event.target as HTMLElement).closest('[data-cancel-address]')) closeDialog(editor);
  if (!button) return;
  const addr = JSON.parse(button.dataset.editAddress!);
  const form = editor.querySelector('form')!;
  form.querySelector('[data-save-error]')?.remove();
  for (const [key, value] of Object.entries(addr)) {
    const field = form.elements.namedItem(key);
    if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = !!value;
    else if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.value = String(value);
  }
  openDialog(editor, { trigger: button, initialFocus: editor.querySelector('[name=recipient]') });
});
document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (!(form instanceof HTMLFormElement) || !form.matches('.acct form[action="/api/account"]')) return;
  e.preventDefault();
  if (form.hasAttribute('aria-busy')) return;
  const data = new FormData(form, e.submitter);
  const action = String(data.get('action'));
  form.setAttribute('aria-busy', 'true');
  const controls = Array.from(form.querySelectorAll<HTMLInputElement>('button,input,select,textarea')).filter(
    (i) => !i.disabled,
  );
  controls.forEach((i) => (i.disabled = true));
  form.querySelector('[data-save-error]')?.remove();
  try {
    const res = await fetch('/api/account', {
      method: 'POST',
      body: data,
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
    const result = await res.json();
    if (!res.ok || !result.success) {
      const msg = document.createElement('p');
      msg.className = 'acc-error';
      msg.dataset.saveError = '';
      msg.role = 'alert';
      msg.textContent =
        action.startsWith('address') && result.error === 'invalid' ? a.required : errors[result.error] || a.saveFailed;
      const inputName = (
        {
          wrong: 'currentPassword',
          phone: 'phone',
          format: 'email',
          same: 'email',
          mismatch: 'confirmPassword',
          weak: 'newPassword',
          invalid: 'code',
        } as Record<string, string>
      )[result.error];
      const invalid = inputName && form.querySelector<HTMLInputElement>('[name="' + inputName + '"]');
      if (invalid) {
        invalid.setAttribute('aria-invalid', 'true');
        invalid.addEventListener(
          'input',
          () => {
            invalid.removeAttribute('aria-invalid');
            msg.remove();
          },
          { once: true },
        );
        invalid.closest('label')?.after(msg);
        queueMicrotask(() => invalid.focus());
      } else form.append(msg);
      if (action === 'notify-save' || action === 'locale-save') form.reset();
      return;
    }
    if (result.code === 'deleted') {
      location.replace((lang === 'az' ? '' : '/' + lang) + '/account?deleted=1');
      return;
    }
    if (action === 'notify-save' || action === 'locale-save') {
      for (const i of controls) {
        if (i instanceof HTMLInputElement) i.defaultChecked = i.checked;
        if (i instanceof HTMLSelectElement) for (const o of i.options) o.defaultSelected = o.selected;
      }
    } else {
      const response = await fetch(location.pathname, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const next = new DOMParser()
        .parseFromString(await response.text(), 'text/html')
        .querySelector('.acct-dash__content');
      const current = document.querySelector<HTMLElement>('.acct-dash__content');
      if (!response.ok || !next || !current) {
        location.assign(location.pathname);
        return;
      }
      const editor = form.closest('dialog');
      if (editor) closeDialog(editor, { immediate: true });
      current.replaceChildren(...next.childNodes);
      trackEmailChallenge();
      if (!current.querySelector('[name=code]')) {
        const target = current.querySelector<HTMLElement>('h2:not(.sr-only h2),h3:not(.sr-only h3)') ?? current;
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      current.querySelector<HTMLInputElement>('[name=code]')?.focus();
      if (import.meta.env.DEV && result.devCode)
        current.querySelector('.acct-pending')?.append(document.createTextNode(result.devCode));
    }
    toast(result.code === 'password' ? a.passwordSaved : result.code === 'email' ? a.emailChanged : a.saved, {
      type: 'success',
    });
  } catch {
    if (action === 'notify-save' || action === 'locale-save') form.reset();
    toast(a.unavailable, { type: 'error' });
  } finally {
    controls.forEach((i) => (i.disabled = false));
    form.removeAttribute('aria-busy');
  }
});
