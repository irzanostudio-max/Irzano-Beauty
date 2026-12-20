import { openDialog, closeDialog } from './dialog';
import { account } from '../i18n/account';
import { initAddressMapConcierge, teardownAddressMap } from './address-map';
import { dismissToast, toast } from './toast';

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

/* ---- Avatar upload / remove / live camera ---- */
function avatarViews(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-avatar-view]'));
}
function setStatus(text: string, state: '' | 'busy' | 'error', scope: 'page' | 'crop' | 'modal' | 'all' = 'all') {
  const selector = scope === 'all' ? '[data-avatar-status]' : `[data-avatar-status="${scope}"]`;
  document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    el.textContent = text;
    if (state) el.dataset.state = state;
    else delete el.dataset.state;
  });
}
function avatarErrorMessage(err: unknown): string {
  const e = err as { status?: number; code?: string } | null;
  const code = e?.code ?? '';
  const status = e?.status ?? 0;
  if (status === 401 || code === 'unauthorized') return a.avatarAuthRequired;
  if (status === 413 || code === 'size') return a.avatarTooLarge;
  if (status === 415 || code === 'type') return a.avatarBadType;
  if (status === 503 || code === 'unavailable') return a.avatarStorageUnavailable;
  return a.avatarFailed;
}
function paintAvatar(url: string) {
  avatarViews().forEach((view) => {
    const size = view.classList.contains('acct-nav__avatar')
      ? 52
      : view.classList.contains('acct-avatar-edit__view')
        ? 76
        : view.classList.contains('member-avatar')
          ? 30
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
  const cancelBtns = Array.from(preview.querySelectorAll<HTMLButtonElement>('[data-cancel-photo]'));
  const progress = preview.querySelector('progress')!;
  const range = preview.querySelector('input')!;
  const cropStage = preview.querySelector<HTMLElement>('[data-crop-stage]');
  const cameraFallbackInput = document.querySelector<HTMLInputElement>('[data-camera]');
  const camDialog = document.querySelector<HTMLDialogElement>('[data-camera-modal]');
  let busy = false;
  let removalRequested = false;
  let candidate: Awaited<ReturnType<typeof import('./avatar-crop').crop>> | null = null;

  async function choose(file: File | null) {
    if (busy || preview!.open) return;
    if (file && file.type === 'image/jpg') {
      file = new File([file], file.name, { type: 'image/jpeg' });
    }
    if (file && !AVATAR_TYPES.includes(file.type)) {
      const scope = document.querySelector<HTMLDialogElement>('[data-edit-profile]')?.open ? 'modal' : 'page';
      return setStatus(a.avatarBadType, 'error', scope);
    }
    if (file && file.size > AVATAR_MAX) {
      const scope = document.querySelector<HTMLDialogElement>('[data-edit-profile]')?.open ? 'modal' : 'page';
      return setStatus(a.avatarTooLarge, 'error', scope);
    }
    busy = true;
    try {
      removalRequested = file === null;
      candidate = file ? await (await import('./avatar-crop')).crop(file, preview!) : null;
      if (cropStage) cropStage.hidden = !file;
      preview!.querySelector('canvas')!.hidden = !file;
      range.parentElement!.hidden = !file;
      save.textContent = file ? a.save : a.removePhoto;
      setStatus(file ? a.cropHint : a.removePhoto, '', 'crop');
      openDialog(preview, {
        allowNested: true,
        initialFocus: cancelBtns[0] ?? null,
        hasUnsavedChanges: () => busy,
        onBeforeClose: () => {
          removalRequested = false;
          candidate?.dispose();
          candidate = null;
          setStatus(a.cropHint, '', 'crop');
        },
      });
    } catch {
      const scope = document.querySelector<HTMLDialogElement>('[data-edit-profile]')?.open ? 'modal' : 'page';
      setStatus(a.avatarFailed, 'error', scope);
    } finally {
      busy = false;
    }
  }

  cancelBtns.forEach((btn) => {
    btn.onclick = () => {
      if (!busy) closeDialog(preview);
    };
  });
  document
    .querySelectorAll<HTMLElement>('[data-avatar-pick]')
    .forEach((btn) => (btn.onclick = () => fileInput.click()));

  // Live WebRTC camera viewfinder modal with strict stream cleanup & graceful fallback
  if (camDialog) {
    const video = camDialog.querySelector<HTMLVideoElement>('[data-camera-video]')!;
    const shotCanvas = camDialog.querySelector<HTMLCanvasElement>('[data-camera-shot]')!;
    const flashEl = camDialog.querySelector<HTMLElement>('[data-camera-flash]')!;
    const msgEl = camDialog.querySelector<HTMLElement>('[data-camera-msg]')!;
    const fallbackWrap = camDialog.querySelector<HTMLElement>('[data-camera-fallback]')!;
    const pickFileBtn = camDialog.querySelector<HTMLButtonElement>('[data-camera-pick-file]')!;
    const liveBar = camDialog.querySelector<HTMLElement>('[data-camera-live-bar]')!;
    const reviewBar = camDialog.querySelector<HTMLElement>('[data-camera-review-bar]')!;
    const switchBtn = camDialog.querySelector<HTMLButtonElement>('[data-camera-switch]')!;
    const captureBtn = camDialog.querySelector<HTMLButtonElement>('[data-camera-capture]')!;
    const retakeBtn = camDialog.querySelector<HTMLButtonElement>('[data-camera-retake]')!;
    const useBtn = camDialog.querySelector<HTMLButtonElement>('[data-camera-use]')!;
    const closeBtns = Array.from(camDialog.querySelectorAll<HTMLButtonElement>('[data-camera-close]'));

    let stream: MediaStream | null = null;
    let facing: 'user' | 'environment' = 'user';
    let capturedBlob: Blob | null = null;
    let camSession = 0;

    function stopStream() {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
      }
      video.srcObject = null;
    }

    function showLiveState(ready: boolean, message = '', showFallback = false) {
      video.hidden = !ready;
      shotCanvas.hidden = true;
      liveBar.hidden = false;
      reviewBar.hidden = true;
      captureBtn.disabled = !ready;
      msgEl.textContent = message;
      msgEl.hidden = !message;
      fallbackWrap.hidden = !showFallback;
    }

    async function startCamera() {
      const mySession = ++camSession;
      stopStream();
      capturedBlob = null;
      showLiveState(false, a.cameraOpening, false);

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        showLiveState(false, a.cameraUnavailable, true);
        return;
      }
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1080 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (mySession !== camSession || !camDialog!.open) {
          nextStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = nextStream;
        video.dataset.mirror = facing === 'user' ? '1' : '0';
        video.srcObject = nextStream;
        await video.play();
        showLiveState(true);
        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          switchBtn.hidden = videoInputs.length < 2;
        } catch {
          switchBtn.hidden = true;
        }
      } catch (err) {
        if (mySession !== camSession) return;
        const name = err instanceof DOMException ? err.name : '';
        const denied = name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError';
        showLiveState(false, denied ? a.cameraDenied : a.cameraUnavailable, true);
      }
    }

    function openCameraModal(trigger: HTMLElement) {
      openDialog(camDialog, {
        allowNested: true,
        trigger,
        initialFocus: captureBtn,
        onBeforeClose: () => {
          camSession++;
          stopStream();
          capturedBlob = null;
        },
      });
      void startCamera();
    }

    document.querySelectorAll<HTMLElement>('[data-open-camera]').forEach((btn) => {
      btn.onclick = () => openCameraModal(btn);
    });
    closeBtns.forEach((btn) => {
      btn.onclick = () => closeDialog(camDialog);
    });
    switchBtn.onclick = () => {
      facing = facing === 'user' ? 'environment' : 'user';
      void startCamera();
    };
    pickFileBtn.onclick = () => {
      closeDialog(camDialog, { immediate: true });
      fileInput.click();
    };
    captureBtn.onclick = async () => {
      if (!stream || video.videoWidth <= 0 || video.videoHeight <= 0) return;
      const side = Math.min(video.videoWidth, video.videoHeight);
      const sx = (video.videoWidth - side) / 2;
      const sy = (video.videoHeight - side) / 2;
      const ctx = shotCanvas.getContext('2d')!;
      ctx.save();
      ctx.clearRect(0, 0, shotCanvas.width, shotCanvas.height);
      if (facing === 'user') {
        ctx.translate(shotCanvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, sx, sy, side, side, 0, 0, shotCanvas.width, shotCanvas.height);
      ctx.restore();
      flashEl.classList.remove('is-flashing');
      void flashEl.offsetWidth;
      flashEl.classList.add('is-flashing');
      capturedBlob = await new Promise<Blob | null>((resolve) =>
        shotCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92),
      );
      if (!capturedBlob) return;
      stopStream();
      video.hidden = true;
      shotCanvas.hidden = false;
      msgEl.hidden = true;
      liveBar.hidden = true;
      reviewBar.hidden = false;
      useBtn.focus();
    };
    retakeBtn.onclick = () => {
      void startCamera();
    };
    useBtn.onclick = () => {
      if (!capturedBlob) return;
      const file = new File([capturedBlob], 'camera-portrait.jpg', { type: 'image/jpeg' });
      closeDialog(camDialog, { immediate: true });
      void choose(file);
    };
    window.addEventListener('pagehide', stopStream);
  } else {
    document.querySelectorAll<HTMLElement>('[data-open-camera]').forEach((btn) => {
      btn.onclick = () => cameraFallbackInput?.click();
    });
  }

  removeButtons().forEach((btn) => (btn.onclick = () => void choose(null)));
  for (const input of [fileInput, cameraFallbackInput].filter((x): x is HTMLInputElement => !!x))
    input.onchange = () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) void choose(file);
    };
  const zone = document.querySelector<HTMLElement>('[data-dropzone]')!;
  fileInput.dataset.ready = 'true';
  let dragDepth = 0;
  zone.ondragenter = (e) => {
    e.preventDefault();
    dragDepth++;
    zone.classList.add('is-dragover');
  };
  zone.ondragover = (e) => {
    e.preventDefault();
    zone.classList.add('is-dragover');
  };
  zone.ondragleave = () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) zone.classList.remove('is-dragover');
  };
  zone.ondrop = (e) => {
    e.preventDefault();
    dragDepth = 0;
    zone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files[0];
    if (file) void choose(file);
  };
  save.onclick = async () => {
    if (busy || !preview.open || (!candidate && !removalRequested)) return;
    busy = save.disabled = range.disabled = true;
    cancelBtns.forEach((b) => (b.disabled = true));
    preview.setAttribute('aria-busy', 'true');
    progress.hidden = !candidate;
    progress.value = 0;
    setStatus(a.uploading, 'busy', 'crop');
    try {
      if (candidate) paintAvatar(await candidate.upload(progress));
      else {
        const res = await fetch('/api/account/avatar', { method: 'DELETE', signal: AbortSignal.timeout(30000) });
        if (!res.ok) throw Object.assign(Error('unavailable'), { status: res.status });
        paintAvatar('');
      }
      removeButtons().forEach((b) => (b.hidden = !candidate));
      setStatus(a.photoHint, '', 'page');
      setStatus(a.photoHint, '', 'modal');
      closeDialog(preview);
      toast(candidate ? a.avatarUpdated : a.avatarRemoved, { type: 'success' });
    } catch (err) {
      setStatus(avatarErrorMessage(err), 'error', 'crop');
    } finally {
      busy = save.disabled = range.disabled = false;
      cancelBtns.forEach((b) => (b.disabled = false));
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
initAddressMapConcierge();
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
      const errMessage =
        action.startsWith('address') && result.error === 'invalid' ? a.required : errors[result.error] || a.saveFailed;
      const msg = document.createElement('p');
      msg.className = 'acc-error';
      msg.dataset.saveError = '';
      msg.role = 'alert';
      msg.textContent = errMessage;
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
      } else (form.querySelector('.addr-studio__body') ?? form).append(msg);
      toast(errMessage, { type: 'error', id: 'acct-action-error' });
      if (action === 'notify-save' || action === 'locale-save') form.reset();
      return;
    }
    if (result.code === 'deleted') {
      location.replace((lang === 'az' ? '' : '/' + lang) + '/account?deleted=1');
      return;
    }
    if (action === 'locale-save' && typeof result.redirect === 'string' && result.redirect.startsWith('/')) {
      location.assign(result.redirect);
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
      if (editor) {
        teardownAddressMap();
        closeDialog(editor, { immediate: true });
      }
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
    const hadAddressId = Boolean(String(data.get('id') ?? '').trim());
    const successMsg =
      action === 'address-save'
        ? hadAddressId
          ? a.addressUpdated
          : a.addressAdded
        : action === 'address-delete'
          ? a.addressDeleted
          : action === 'address-default'
            ? a.addressDefaultSet
            : action === 'notify-save'
              ? a.prefsSaved
              : action === 'locale-save'
                ? a.localeSaved
                : action === 'password-save' || result.code === 'password'
                  ? a.passwordSaved
                  : action === 'email-start' || action === 'email-resend'
                    ? a.emailSent
                    : action === 'email-cancel'
                      ? a.emailCancelled
                      : result.code === 'email'
                        ? a.emailChanged
                        : action.startsWith('sessions-revoke')
                          ? a.sessionsCleared
                          : action === 'google-unlink'
                            ? a.googleUnlinked
                            : a.saved;
    dismissToast('acct-action-error');
    dismissToast('addr-map-search-msg');
    toast(successMsg, { type: 'success', id: 'acct-action-ok' });
  } catch {
    if (action === 'notify-save' || action === 'locale-save') form.reset();
    toast(a.unavailable, { type: 'error' });
  } finally {
    controls.forEach((i) => (i.disabled = false));
    form.removeAttribute('aria-busy');
  }
});
