// Unified <dialog> state controller: opening -> open -> closing -> closed lifecycle,
// inert background, scroll lock with position restore, single-active guard, Esc & focus return.

export interface DialogOptions {
  trigger?: HTMLElement | null;
  initialFocus?: HTMLElement | null;
  allowNested?: boolean;
  exitMs?: number;
  hasUnsavedChanges?: () => boolean;
  onConfirmDiscard?: (dialog: HTMLDialogElement) => boolean;
  onBeforeClose?: () => void;
  onAfterClose?: () => void;
}

interface DialogRecord {
  generation: number;
  timer: number;
  trigger: HTMLElement | null;
  exitMs: number;
  inerts: Array<{ el: HTMLElement; prev: boolean }>;
  options: DialogOptions;
  bound: boolean;
}

const records = new WeakMap<HTMLDialogElement, DialogRecord>();
const openStack: HTMLDialogElement[] = [];
let savedScrollY = 0;
let scrollLocked = false;

const reduceMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function lockScroll(): void {
  if (scrollLocked) return;
  savedScrollY = window.scrollY;
  scrollLocked = true;
  document.documentElement.dataset.modalOpen = '1';
}

function unlockScroll(): void {
  if (!scrollLocked || openStack.length > 0) return;
  scrollLocked = false;
  delete document.documentElement.dataset.modalOpen;
  if (Math.abs(window.scrollY - savedScrollY) > 2) {
    window.scrollTo({ top: savedScrollY, behavior: 'instant' as ScrollBehavior });
  }
}

function setBackgroundInert(dialog: HTMLDialogElement, rec: DialogRecord): void {
  clearBackgroundInert(rec);
  let cur: HTMLElement | null = dialog;
  while (cur && cur !== document.body) {
    const parent: HTMLElement | null = cur.parentElement;
    if (!parent) break;
    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement) || child === cur) continue;
      if (child.hasAttribute('data-toast-host') || child.classList.contains('toast-region')) continue;
      rec.inerts.push({ el: child, prev: child.inert });
      child.inert = true;
    }
    cur = parent;
  }
}

function clearBackgroundInert(rec: DialogRecord): void {
  while (rec.inerts.length) {
    const entry = rec.inerts.pop()!;
    entry.el.inert = entry.prev;
  }
}

function getRecord(dialog: HTMLDialogElement): DialogRecord {
  let rec = records.get(dialog);
  if (!rec) {
    rec = {
      generation: 0,
      timer: 0,
      trigger: null,
      exitMs: 160,
      inerts: [],
      options: {},
      bound: false,
    };
    records.set(dialog, rec);
  }
  return rec;
}

function finalizeNativeClose(dialog: HTMLDialogElement): void {
  const rec = getRecord(dialog);
  window.clearTimeout(rec.timer);
  rec.timer = 0;
  delete dialog.dataset.dialogState;
  delete dialog.dataset.closing;
  clearBackgroundInert(rec);
  const idx = openStack.indexOf(dialog);
  if (idx >= 0) openStack.splice(idx, 1);
  const top = openStack.at(-1);
  if (top?.open) setBackgroundInert(top, getRecord(top));
  unlockScroll();
  const trig = rec.trigger;
  rec.trigger = null;
  if (trig && trig.isConnected && !trig.hasAttribute('disabled')) {
    try { trig.focus({ preventScroll: true }); } catch { trig.focus(); }
  }
  rec.options.onAfterClose?.();
  window.dispatchEvent(new CustomEvent('irzano:dialog-change', { detail: { dialog, open: false } }));
}

function ensureBound(dialog: HTMLDialogElement): DialogRecord {
  const rec = getRecord(dialog);
  if (rec.bound) return rec;
  rec.bound = true;

  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    const guard = rec.options.hasUnsavedChanges;
    if (guard?.() && rec.options.onConfirmDiscard) {
      if (!rec.options.onConfirmDiscard(dialog)) return;
    }
    closeDialog(dialog);
  });

  dialog.addEventListener('close', () => {
    if (!dialog.open) finalizeNativeClose(dialog);
  });

  return rec;
}

export function openDialog(dialog: HTMLDialogElement | null, options: DialogOptions = {}): void {
  if (!dialog) return;
  const rec = ensureBound(dialog);

  // Close other non-nested open dialogs cleanly so only one active modal displays at once.
  if (!options.allowNested) {
    for (const active of [...openStack]) {
      if (active !== dialog && active.open) {
        closeDialog(active, { immediate: true });
      }
    }
  }

  const gen = ++rec.generation;
  window.clearTimeout(rec.timer);
  delete dialog.dataset.closing;
  rec.options = options;
  rec.exitMs = options.exitMs ?? 160;
  if (dialog.dataset.dialogState !== 'opening' && dialog.dataset.dialogState !== 'open') {
    rec.trigger = options.trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }

  const previous = openStack.at(-1);
  if (previous && previous !== dialog) clearBackgroundInert(getRecord(previous));
  lockScroll();
  if (!openStack.includes(dialog)) openStack.push(dialog);
  if (!dialog.open) {
    dialog.showModal();
  }
  setBackgroundInert(dialog, rec);
  dialog.dataset.dialogState = reduceMotion() ? 'open' : 'opening';
  window.dispatchEvent(new CustomEvent('irzano:dialog-change', { detail: { dialog, open: true } }));

  if (options.initialFocus && options.initialFocus.isConnected) {
    try { options.initialFocus.focus({ preventScroll: true }); } catch { options.initialFocus.focus(); }
  }

  if (dialog.dataset.dialogState === 'opening') {
    const settle = () => {
      if (rec.generation !== gen || !dialog.open || dialog.dataset.dialogState === 'closing') return;
      dialog.dataset.dialogState = 'open';
    };
    const onEnd = (e: Event) => {
      if (e.target !== dialog) return;
      dialog.removeEventListener('animationend', onEnd);
      dialog.removeEventListener('transitionend', onEnd);
      window.clearTimeout(rec.timer);
      settle();
    };
    dialog.addEventListener('animationend', onEnd);
    dialog.addEventListener('transitionend', onEnd);
    rec.timer = window.setTimeout(() => {
      dialog.removeEventListener('animationend', onEnd);
      dialog.removeEventListener('transitionend', onEnd);
      settle();
    }, 280);
  }
}

export function closeDialog(dialog: HTMLDialogElement | null, opts: { immediate?: boolean } = {}): void {
  if (!dialog || !dialog.open) return;
  const rec = ensureBound(dialog);
  if (dialog.dataset.dialogState === 'closing' && !opts.immediate) return;

  rec.options.onBeforeClose?.();
  const gen = ++rec.generation;
  window.clearTimeout(rec.timer);

  if (opts.immediate || reduceMotion()) {
    delete dialog.dataset.closing;
    delete dialog.dataset.dialogState;
    dialog.close();
    return;
  }

  dialog.dataset.dialogState = 'closing';
  dialog.setAttribute('data-closing', '');

  const finish = () => {
    if (rec.generation !== gen) return;
    if (dialog.open) dialog.close();
  };
  const onEnd = (e: Event) => {
    if (e.target !== dialog) return;
    dialog.removeEventListener('animationend', onEnd);
    dialog.removeEventListener('transitionend', onEnd);
    window.clearTimeout(rec.timer);
    finish();
  };
  dialog.addEventListener('animationend', onEnd);
  dialog.addEventListener('transitionend', onEnd);
  rec.timer = window.setTimeout(() => {
    dialog.removeEventListener('animationend', onEnd);
    dialog.removeEventListener('transitionend', onEnd);
    finish();
  }, rec.exitMs + 50);
}

export function isAnyModalOpen(): boolean {
  return openStack.some((d) => d.open);
}

// Clear tracking safely across Astro page swaps
if (typeof document !== 'undefined') {
  document.addEventListener('astro:before-swap', () => {
    for (const d of [...openStack]) {
      const r = records.get(d);
      if (r) {
        window.clearTimeout(r.timer);
        clearBackgroundInert(r);
      }
      if (d.open) d.close();
    }
    openStack.length = 0;
    scrollLocked = false;
    delete document.documentElement.dataset.modalOpen;
  });
}
