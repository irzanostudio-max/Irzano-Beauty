import { feedback, type Feedback } from '../i18n/feedback';

export type Kind = 'info' | 'success' | 'warning' | 'error';
export interface ToastAction {
  label: string;
  run: () => unknown;
}
export interface ToastOptions {
  id?: string;
  key?: string;
  type?: Kind;
  duration?: number | null;
  persistent?: boolean;
  action?: ToastAction;
}
export interface ToastPayload extends ToastOptions {
  message: string;
}

interface NoticeItem {
  id: string;
  message: string;
  options: ToastOptions;
  dedupeKey: string;
}

interface ActiveToast {
  id: string;
  dedupeKey: string;
  card: HTMLElement;
  iconPath: SVGPathElement;
  statusEl: HTMLElement;
  bodyEl: HTMLElement;
  bar: HTMLSpanElement;
  actionBtn: HTMLButtonElement | null;
  type: Kind;
  left: number;
  persistent: boolean;
  animation: Animation | undefined;
  timer: number;
  start: number;
  closing: boolean;
  pause: () => void;
  resume: () => void;
  dismiss: () => void;
  update: (next: NoticeItem) => void;
}

const ICONS: Record<Kind, string> = {
  success: 'M3 8.2 6.2 11.4 13.4 4.2',
  error: 'M8 2.2 14.5 13.5H1.5Z M8 6.2v3.6 M8 11.4v.9',
  warning: 'M8 2.2v6.6 M8 11.4v1.1',
  info: 'M8 3.6v1 M8 6.6v5.8',
};

const pending: NoticeItem[] = [];
const visible = new Map<string, ActiveToast>();
const modalOrder: HTMLDialogElement[] = [];
let mounted = false;
let sticky: HTMLElement | null = null;
let resizeObs: ResizeObserver | undefined;
let autoSeq = 0;

const host = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null;
  const existing = document.querySelector<HTMLElement>('[data-toast-host]');
  if (existing && existing.isConnected) return existing;
  if (!document.body) return null;
  const created = document.createElement('div');
  created.className = 'toast-region';
  created.dataset.toastHost = '';
  document.body.append(created);
  return created;
};
const maxVisible = () => (window.matchMedia('(max-width: 768px)').matches ? 1 : 2);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function resolveLifetime(type: Kind, options: ToastOptions): { ms: number; persistent: boolean } {
  if (options.persistent === true || options.duration === Infinity || options.duration === null) {
    return { ms: 0, persistent: true };
  }
  if (typeof options.duration === 'number' && options.duration > 0) {
    return { ms: options.duration, persistent: false };
  }
  if (type === 'error' && options.persistent !== false) {
    return { ms: 0, persistent: true };
  }
  if (options.action || type === 'warning') {
    return { ms: 8500, persistent: false };
  }
  return { ms: 3500, persistent: false };
}

function position(raiseTopLayer = false): void {
  const region = host();
  if (!region) return;
  // Keep toast host permanently on document.body so replacing modal DOM (e.g. after saving
  // an address or profile) can never detach or destroy the toast region.
  if (region.parentElement !== document.body && document.body) {
    document.body.append(region);
  }

  const stickyRect = sticky?.classList.contains('is-visible') ? sticky.getBoundingClientRect() : null;
  const stickyH = stickyRect && stickyRect.height > 0 ? Math.ceil(stickyRect.height) : 0;
  region.style.setProperty('--buy-height', `${stickyH}px`);

  // Respect mobile virtual keyboard (visualViewport shrink)
  const vv = window.visualViewport;
  const kbInset = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
  region.style.setProperty('--toast-kb-offset', `${kbInset}px`);

  if (typeof region.showPopover === 'function') {
    if (!region.childElementCount) {
      if (region.popover && region.matches(':popover-open')) {
        try { region.hidePopover(); } catch { /* ignore */ }
      }
      return;
    }
    region.popover = 'manual';
    if (raiseTopLayer && region.matches(':popover-open')) {
      try { region.hidePopover(); } catch { /* ignore */ }
    }
    if (!region.matches(':popover-open')) {
      try { region.showPopover(); } catch { region.removeAttribute('popover'); }
    }
  }
}

function createActiveToast(item: NoticeItem): ActiveToast {
  const region = host()!;
  const card = document.createElement('div');
  card.className = 'notice store-notice';
  card.dataset.state = 'entering';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('store-notice__icon');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  const iconPath = document.createElementNS(svg.namespaceURI, 'path') as SVGPathElement;
  iconPath.setAttribute('stroke', 'currentColor');
  iconPath.setAttribute('fill', 'none');
  iconPath.setAttribute('stroke-width', '1.6');
  iconPath.setAttribute('stroke-linecap', 'square');
  svg.append(iconPath);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'store-notice__body';
  const statusEl = document.createElement('div');
  statusEl.className = 'store-notice__text';
  bodyEl.append(statusEl);

  const bar = document.createElement('span');
  bar.className = 'lifetime';
  bar.setAttribute('aria-hidden', 'true');

  const closeBtn = document.createElement('button');
  closeBtn.className = 'store-notice__close';
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', feedback('close'));
  closeBtn.textContent = '×';

  card.append(svg, bodyEl, bar, closeBtn);
  region.append(card);

  const entry: ActiveToast = {
    id: item.id,
    dedupeKey: item.dedupeKey,
    card,
    iconPath,
    statusEl,
    bodyEl,
    bar,
    actionBtn: null,
    type: item.options.type ?? 'success',
    left: 3500,
    persistent: false,
    animation: undefined,
    timer: 0,
    start: 0,
    closing: false,
    pause() {
      this.animation?.pause();
      if (this.timer) {
        window.clearTimeout(this.timer);
        this.left = Math.max(0, this.left - (performance.now() - this.start));
        this.timer = 0;
      }
    },
    resume() {
      if (
        this.closing ||
        this.persistent ||
        this.timer ||
        !this.card.isConnected ||
        document.visibilityState === 'hidden' ||
        this.card.matches(':hover,:focus-within')
      ) {
        return;
      }
      if (!reduceMotion() && this.left > 0) {
        if (!this.animation) {
          this.animation = this.bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
            duration: this.left,
            fill: 'forwards',
          });
        }
        this.animation.play();
      }
      this.start = performance.now();
      this.timer = window.setTimeout(() => this.dismiss(), this.left);
    },
    dismiss() {
      if (this.closing) return;
      this.closing = true;
      window.clearTimeout(this.timer);
      this.timer = 0;
      this.animation?.cancel();
      visible.delete(this.id);
      this.card.style.pointerEvents = 'none';
      this.card.dataset.state = 'leaving';
      drain();
      const removeNow = () => {
        if (!this.card.isConnected) return;
        this.card.remove();
        position();
      };
      if (reduceMotion()) {
        removeNow();
        return;
      }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.card.removeEventListener('animationend', finish);
        removeNow();
      };
      this.card.addEventListener('animationend', finish, { once: true });
      window.setTimeout(finish, 200);
    },
    update(next: NoticeItem) {
      this.closing = false;
      window.clearTimeout(this.timer);
      this.timer = 0;
      this.animation?.cancel();
      this.animation = undefined;
      this.id = next.id;
      this.dedupeKey = next.dedupeKey;
      const type: Kind = next.options.type ?? 'success';
      this.type = type;
      this.card.dataset.type = type;
      this.iconPath.setAttribute('d', ICONS[type]);
      this.statusEl.setAttribute('role', type === 'error' ? 'alert' : 'status');
      const inModal = !!this.card.closest('dialog[open]');
      this.statusEl.setAttribute('aria-live', type === 'error' || inModal ? 'assertive' : 'polite');
      // Populate immediately so visual/screenshot checks and quick interactions always see text;
      // deferring an extra empty frame hid text during fast modal transitions.
      this.statusEl.textContent = next.message;

      if (this.actionBtn) {
        this.actionBtn.remove();
        this.actionBtn = null;
      }
      if (next.options.action) {
        const act = next.options.action;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'store-notice__action';
        btn.textContent = act.label;
        btn.onclick = async () => {
          this.dismiss();
          try {
            await act.run();
          } catch {
            toast(feedback('failed'), { type: 'error' });
          }
        };
        this.bodyEl.append(btn);
        this.actionBtn = btn;
      }

      const life = resolveLifetime(type, next.options);
      this.left = life.ms;
      this.persistent = life.persistent;
      this.bar.hidden = life.persistent;
      this.bar.style.transform = 'scaleX(1)';
      this.card.dataset.state = 'entering';
      position(true);
      this.resume();
    },
  };

  closeBtn.onclick = () => entry.dismiss();
  card.addEventListener('mouseenter', () => entry.pause());
  card.addEventListener('mouseleave', () => entry.resume());
  card.addEventListener('focusin', () => entry.pause());
  card.addEventListener('focusout', () => queueMicrotask(() => entry.resume()));
  entry.update(item);
  return entry;
}

export function dismissToast(id?: string): void {
  if (!id) {
    pending.length = 0;
    [...visible.values()].forEach((t) => t.dismiss());
    return;
  }
  const idx = pending.findIndex((row) => row.id === id);
  if (idx >= 0) pending.splice(idx, 1);
  visible.get(id)?.dismiss();
}

export function toast(messageOrPayload: string | ToastPayload, options: ToastOptions = {}): string {
  const payload = typeof messageOrPayload === 'string'
    ? { message: messageOrPayload, ...options }
    : { ...options, ...messageOrPayload };
  const message = payload.message?.trim() ?? '';
  if (!message) return '';

  const opts: ToastOptions = {
    id: payload.id,
    key: payload.key,
    type: payload.type ?? 'success',
    duration: payload.duration,
    persistent: payload.persistent,
    action: payload.action,
  };
  const dedupeKey = JSON.stringify([opts.key, opts.type, message, opts.action?.label]);

  // 1. Update matching ID in place if visible or queued
  if (opts.id) {
    const activeById = visible.get(opts.id);
    if (activeById) {
      activeById.update({ id: opts.id, message, options: opts, dedupeKey });
      return opts.id;
    }
    const qIdx = pending.findIndex((row) => row.id === opts.id);
    if (qIdx >= 0) {
      pending[qIdx] = { id: opts.id, message, options: opts, dedupeKey };
      drain();
      return opts.id;
    }
  }

  // 2. Deduplicate identical notice without spamming duplicates
  for (const active of visible.values()) {
    if (active.dedupeKey === dedupeKey) {
      active.update({ id: active.id, message, options: opts, dedupeKey });
      return active.id;
    }
  }
  if (pending.some((row) => row.dedupeKey === dedupeKey)) return '';

  const id = opts.id ?? opts.key ?? `t-${++autoSeq}`;
  pending.push({ id, message, options: opts, dedupeKey });
  drain();
  return id;
}

function drain(): void {
  const region = host();
  if (!region) return;
  const cap = maxVisible();
  while (pending.length) {
    // Evict the oldest visible toast when at capacity so fresh operation feedback is never
    // stuck behind a lingering warning or persistent error (especially on mobile where cap = 1).
    while (visible.size >= cap) {
      const oldest = visible.values().next().value;
      if (!oldest) break;
      visible.delete(oldest.id);
      window.clearTimeout(oldest.timer);
      oldest.animation?.cancel();
      oldest.card.remove();
    }
    const item = pending.shift()!;
    const active = createActiveToast(item);
    visible.set(item.id, active);
  }
}

const flashKey = 'irzano.flash';
export function flash(key: Feedback): void {
  try {
    sessionStorage.setItem(flashKey, JSON.stringify({ key, time: Date.now() }));
  } catch {
    toast(feedback(key));
  }
}

function init(): void {
  sticky = document.querySelector('.pdp-sticky');
  resizeObs?.disconnect();
  if (sticky) resizeObs?.observe(sticky);
  position();
  drain();

  const url = new URL(location.href);
  const admin = url.pathname.startsWith('/admin');
  const failure = document.querySelector<HTMLElement>(admin ? '.auth__error,.field__err,[role=alert]:not([hidden])' : 'main [data-flash-error]');
  const saved = admin && document.querySelector<HTMLElement>('.saved[role=status]');
  let key: Feedback | undefined;
  try {
    const value = JSON.parse(sessionStorage.getItem(flashKey) || 'null');
    sessionStorage.removeItem(flashKey);
    if (value && Date.now() - value.time < 30000 && ['uploaded', 'removed', 'created', 'login', 'logout', 'register'].includes(value.key)) {
      key = value.key;
    }
  } catch { /* disabled browser storage */ }
  if (failure || url.searchParams.has('error') || (admin && url.searchParams.has('e'))) {
    toast(failure?.innerText || feedback('invalid'), { type: 'error' });
  } else if (key) toast(feedback(key));
  else if (saved) toast(saved.innerText);
  else if (url.searchParams.has('signedIn')) toast(feedback('login'));
  else if (url.searchParams.has('registered')) toast(feedback('register'));
  else if (url.searchParams.has('signedOut')) toast(feedback('logout'));
  else if (url.searchParams.get('result') === 'saved') toast(feedback('review'));
  else if (url.searchParams.get('result') === 'denied') toast(feedback('denied'), { type: 'error' });
}

export function mountFeedback(): void {
  if (mounted) return;
  mounted = true;
  resizeObs = new ResizeObserver(() => position());

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      const el = record.target;
      if (!(el instanceof HTMLDialogElement) || record.attributeName !== 'open') continue;
      const i = modalOrder.indexOf(el);
      if (i >= 0) modalOrder.splice(i, 1);
      if (el.open && el.matches(':modal')) modalOrder.push(el);
    }
    if (records.some((r) => r.target === sticky || r.target instanceof HTMLDialogElement)) position();
  });

  const watchTargets = () => {
    observer.disconnect();
    document.querySelectorAll('dialog').forEach((d) => observer.observe(d, { attributes: true, attributeFilter: ['open'] }));
    if (sticky) observer.observe(sticky, { attributes: true, attributeFilter: ['class'] });
  };
  const initWithWatch = () => {
    init();
    watchTargets();
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      visible.forEach((t) => t.pause());
    } else {
      visible.forEach((t) => t.resume());
    }
  });

  window.visualViewport?.addEventListener('resize', () => position());
  window.visualViewport?.addEventListener('scroll', () => position());
  window.addEventListener('resize', () => {
    position();
    drain();
  });
  window.addEventListener('irzano:sticky-change', () => position());
  window.addEventListener('irzano:dialog-change', (event) => {
    const detail = (event as CustomEvent<{ open?: boolean }>).detail;
    watchTargets();
    position(Boolean(detail?.open));
  });

  document.addEventListener('astro:before-swap', () => {
    modalOrder.length = 0;
    pending.length = 0;
    visible.forEach((t) => {
      window.clearTimeout(t.timer);
      t.animation?.cancel();
      t.card.remove();
    });
    visible.clear();
    const region = host();
    if (region) document.body.append(region);
  });
  document.addEventListener('astro:page-load', initWithWatch);

  window.addEventListener('offline', () => toast(feedback('offline'), { id: 'net-status', type: 'warning' }));
  window.addEventListener('online', () => dismissToast('net-status'));
  document.addEventListener('invalid', () => toast(feedback('invalid'), { id: 'form-invalid', type: 'error' }), true);

  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || event.defaultPrevented) return;
    const rawAction = form.getAttribute('action') || location.href;
    const path = new URL(rawAction, location.href).pathname;
    if (path === '/api/customer' || path === '/api/admin/auth') {
      const action = new FormData(form, event.submitter).get('action') ?? 'login';
      if (action === 'login' || action === 'register' || action === 'logout') flash(action);
    }
    if (path === '/admin/products/new') flash('created');
  });

  document.addEventListener('click', async (e) => {
    const link = e.target instanceof Element && e.target.closest<HTMLAnchorElement>('a[download][href="/api/admin/manifest"]');
    if (!link) return;
    e.preventDefault();
    try {
      const res = await fetch(link.href);
      if (!res.ok || !res.headers.get('Content-Type')?.includes('text/csv')) throw Error();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = 'irzano-cargo-manifest.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      toast(feedback('manifest'), { id: 'manifest-export' });
    } catch {
      toast(feedback('failed'), { id: 'manifest-export', type: 'error' });
    }
  });

  initWithWatch();
}
