import { feedback, type Feedback } from '../i18n/feedback';

type Kind = 'info' | 'success' | 'warning' | 'error';
type Options = { key?: string; type?: Kind; action?: { label: string; run: () => unknown } };
type Notice = { message: string; options: Options; key: string };
const icons = { success:'M3 8l3 3 7-7', error:'M8 1.5 15 14H1Z M8 5.5V10 M8 11.5V13', warning:'M8 2v7m0 3v1', info:'M8 3v1m0 3v6' };
const pending: Notice[] = [];
const visible = new Map<string, () => void>();
const host = () => document.querySelector<HTMLElement>('[data-toast-host]');
let mounted = false;
let sticky: HTMLElement | null;
let size: ResizeObserver;
const modalOrder: HTMLDialogElement[] = [];
function position() {
  const region = host();
  if (!region) return;
  // Descendants of the active modal remain interactive. A body-level popover alone can be inert.
  const parent = [...modalOrder].reverse().find(dialog => dialog.open && dialog.isConnected)
    ?? document.querySelector<HTMLDialogElement>('dialog:modal') ?? document.body;
  if (region.parentElement !== parent) parent.append(region);
  region.style.setProperty('--buy-height', (sticky?.matches('.is-visible') ? sticky.offsetHeight : 0) + 'px');
  if (typeof region.showPopover === 'function') {
    if (!region.childElementCount) {
      if (region.popover && region.matches(':popover-open')) {
        try { region.hidePopover(); } catch { /* ignore */ }
      }
      return;
    }
    region.popover = 'manual';
    if (!region.matches(':popover-open')) {
      try { region.showPopover(); } catch { region.removeAttribute('popover'); }
    }
  }
}
export function toast(message: string, options: Options = {}) {
  const key = JSON.stringify([options.key, options.type ?? 'success', message, options.action?.label]);
  if (!message || visible.has(key) || pending.some(row => row.key === key)) return;
  pending.push({message, options, key});
  drain();
}
function drain() {
  const region = host();
  if (!region) return;
  while (visible.size < 3 && pending.length) {
    const { message, options: { type = 'success', action }, key } = pending.shift()!;
    const card = document.createElement('div');
    card.className = 'notice';
    card.dataset.type = type;
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path = document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('width','16'); svg.setAttribute('height','16'); svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',icons[type]); path.setAttribute('stroke','currentColor'); path.setAttribute('fill','none');
    path.setAttribute('stroke-width','1.6'); svg.append(path);
    const content = document.createElement('div');
    const status = document.createElement('div');
    status.setAttribute('role', type === 'error' ? 'alert' : 'status');
    status.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    content.append(status);
    let left = action || type === 'error' ? 6000 : 3500;
    const bar = document.createElement('span');
    bar.className = 'lifetime';
    bar.setAttribute('aria-hidden','true');
    let animation: Animation | undefined;
    let timer = 0, start = 0;
    const dismiss = () => {
      clearTimeout(timer); animation?.cancel(); card.remove(); visible.delete(key); position(); drain();
    };
    const pause = () => {
      animation?.pause();
      if (timer) { clearTimeout(timer); left -= performance.now() - start; timer = 0; }
    };
    const resume = () => {
      if (timer || !card.isConnected || card.matches(':hover,:focus-within')) return;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        animation ??= bar.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration:left,fill:'forwards'});
        animation.play();
      }
      start = performance.now(); timer = window.setTimeout(dismiss, left);
    };
    card.onmouseenter = pause; card.onmouseleave = resume;
    card.addEventListener('focusin',pause);
    card.addEventListener('focusout',()=>queueMicrotask(resume));
    if (action) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = action.label;
      button.onclick = async () => {
        dismiss();
        try { await action.run(); } catch { toast(feedback('failed'), {type:'error'}); }
      };
      content.append(button);
    }
    const close = document.createElement('button');
    close.setAttribute('aria-label',feedback('close')); close.type = 'button'; close.textContent = '×';
    close.onclick = dismiss;
    card.append(svg,content,bar,close); region.append(card);
    visible.set(key,dismiss); position(); status.textContent = message; resume();
  }
}
const flashKey = 'irzano.flash';
export function flash(key: Feedback) {
  try { sessionStorage.setItem(flashKey, JSON.stringify({key, time:Date.now()})); } catch { toast(feedback(key)); }
}
function init() {
  sticky = document.querySelector('.pdp-sticky');
  size.disconnect(); if(sticky) size.observe(sticky);
  position(); drain();
  const url = new URL(location.href);
  const admin = url.pathname.startsWith('/admin');
  const failure = document.querySelector<HTMLElement>(admin ? '.auth__error,.field__err,[role=alert]:not([hidden])' : 'main [data-flash-error]');
  const saved = admin && document.querySelector<HTMLElement>('.saved[role=status]');
  let key: Feedback | undefined;
  try {
    const value = JSON.parse(sessionStorage.getItem(flashKey) || 'null');
    sessionStorage.removeItem(flashKey);
    if (value && Date.now()-value.time < 30000 && ['uploaded','removed','created','login','logout','register'].includes(value.key)) key = value.key;
  } catch { /* disabled browser storage */ }
  if (failure || url.searchParams.has('error') || (admin && url.searchParams.has('e'))) {
    toast(failure?.innerText || feedback('invalid'),{type:'error'});
  } else if (key) toast(feedback(key));
  else if (saved) toast(saved.innerText);
  else if (url.searchParams.has('signedIn')) toast(feedback('login'));
  else if (url.searchParams.has('registered')) toast(feedback('register'));
  else if (url.searchParams.has('signedOut')) toast(feedback('logout'));
  else if (url.searchParams.get('result') === 'saved') toast(feedback('review'));
  else if (url.searchParams.get('result') === 'denied') toast(feedback('denied'),{type:'error'});
}
export function mountFeedback() {
  if (mounted) return;
  mounted = true;
  size = new ResizeObserver(position);
  const observer = new MutationObserver(records=>{
    for (const record of records) {
      const el = record.target;
      if (!(el instanceof HTMLDialogElement) || record.attributeName !== 'open') continue;
      const i = modalOrder.indexOf(el);
      if (i >= 0) modalOrder.splice(i,1);
      if (el.open && el.matches(':modal')) modalOrder.push(el);
    }
    if(records.some(r=>r.target===sticky || r.target instanceof HTMLDialogElement)) position();
  });
  const watchTargets = () => {
    observer.disconnect();
    document.querySelectorAll('dialog').forEach((d) => observer.observe(d, { attributes: true, attributeFilter: ['open'] }));
    if (sticky) observer.observe(sticky, { attributes: true, attributeFilter: ['class'] });
  };
  const initWithWatch = () => { init(); watchTargets(); };
  document.addEventListener('astro:before-swap',()=>{
    modalOrder.length=0; pending.length=0; [...visible.values()].forEach(close=>close());
    const region=host(); if(region) document.body.append(region);
  });
  document.addEventListener('astro:page-load',initWithWatch);
  window.addEventListener('offline',()=>toast(feedback('offline'),{type:'warning'}));
  document.addEventListener('invalid',()=>toast(feedback('invalid'),{type:'error'}),true);
  document.addEventListener('submit',event=>{
    const form=event.target;
    if (!(form instanceof HTMLFormElement) || event.defaultPrevented) return;
    const rawAction = form.getAttribute('action') || location.href;
    const path = new URL(rawAction, location.href).pathname;
    if (path==='/api/customer' || path==='/api/admin/auth') {
      const action=new FormData(form,event.submitter).get('action') ?? 'login';
      if(action==='login'||action==='register'||action==='logout') flash(action);
    }
    if(path==='/admin/products/new') flash('created');
  });
  document.addEventListener('click',async e=>{
    const link = e.target instanceof Element && e.target.closest<HTMLAnchorElement>('a[download][href="/api/admin/manifest"]');
    if (!link) return;
    e.preventDefault();
    try {
      const res = await fetch(link.href);
      if (!res.ok || !res.headers.get('Content-Type')?.includes('text/csv')) throw Error();
      const a=document.createElement('a'); a.href=URL.createObjectURL(await res.blob());
      a.download='irzano-cargo-manifest.csv'; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000); toast(feedback('manifest'));
    } catch { toast(feedback('failed'),{type:'error'}); }
  });
  initWithWatch();
}
