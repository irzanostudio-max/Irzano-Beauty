import { actions } from '../i18n/actions';
import { openAuth } from './auth-modal';
import { toast } from './toast';
import { catalogFeed } from './catalog-feed';
const link = document.querySelector<HTMLAnchorElement>('.member-link');
const lang = document.documentElement.lang;
const prefix = lang === 'az' ? '' : '/' + lang;
const locale = lang === 'ru' || lang === 'en' ? lang : 'az';
const feedback = actions(locale);
let active = false;
let saved = new Set<string>();
const inFlight = new Set<string>();
function paint() {
  document.querySelectorAll<HTMLButtonElement>('[data-fav]').forEach(button => {
    button.setAttribute('aria-pressed', String(saved.has(button.dataset.fav!)));
  });
}

function requestLogin(id: string) {
  openAuth(id);
}

async function toggle(id: string, action: string) {
  if (!active) return requestLogin(id);
  const response = await fetch('/api/customer', {
    method: 'POST', body: new URLSearchParams({ action, product: id }),
  });
  if (response.status === 401) {
    active = false;
    return requestLogin(id);
  }
  if (response.status === 429) return toast(feedback.rate, { type: 'error' });
  if (!response.ok) throw Error();
  const result = await response.json();
  saved = new Set(result.saved);
  if (saved.has(id) !== (action === 'save')) throw Error();
  toast(action === 'save' ? feedback.saved : feedback.unsaved, {
    type: 'success',
    action: { label: feedback.favourites, run: () => location.assign(prefix + '/account/sevimlilerim#saved') },
  });
  paint();
  if (action === 'remove') {
    document.querySelectorAll<HTMLElement>('#saved [data-card]').forEach(card => {
      if (card.dataset.id === id) card.remove();
    });
    const empty = document.querySelector<HTMLElement>('[data-empty-saved]');
    const counter=document.querySelector('[data-saved-count]');
    if(counter) counter.textContent=String(document.querySelectorAll('#saved [data-card]').length);
    if (empty) empty.hidden = !!document.querySelector('#saved [data-card]');
  }
}

async function init() {
  const response = await fetch('/api/customer');
  if (!response.ok) throw Error();
  const data = await response.json();
  active = data.active;
  saved = new Set(data.saved);
  link?.classList.toggle('active', data.active);
  if (link && data.active) {
    const view=document.createElement('span');
    view.className='member-avatar';
    view.dataset.avatarView='';
    view.dataset.initials=data.initials;
    view.textContent=data.initials;
    if(data.avatar){const img=new Image(30,30);img.alt='';img.src=data.avatar;view.replaceChildren(img)}
    link.replaceChildren(view);
  }
  paint();
  let pending: string | null = null;
  try { pending = sessionStorage.getItem('irzano-pending-fav'); }
  catch { return; }
  if (pending && !data.active && location.search.includes('error=social')) sessionStorage.removeItem('irzano-pending-fav');
  if (pending && data.active) {
    await toggle(pending,'save');
    sessionStorage.removeItem('irzano-pending-fav');
    if (document.querySelector('#saved')) location.reload();
  }
}
function showError() { toast(feedback.error, { type: 'error' }); }
let ready = init().catch(showError);
link?.addEventListener('click', async event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  await ready;
  if (active) location.assign(link.href);
  else openAuth();
});
const claimed = document.querySelector('[data-claim-done]');
if (claimed) toast(claimed.textContent!);
const result = document.querySelector<HTMLElement>('[data-track-result]');
if (result?.dataset.trackResult) {
  toast(result.dataset.trackResult, { type: result.dataset.failed ? 'error' : 'success' });
}
window.addEventListener('pageshow', e => {
  if (e.persisted && /\/(account(?:\/.*)?|track|checkout)\/?$/.test(location.pathname)) return location.reload();
  if (e.persisted) ready = init().catch(showError);
});
const grid = document.querySelector('.grid-products');
if (grid) new MutationObserver(paint).observe(grid, {childList:true});
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fallback below for WebViews / restricted contexts */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;inset:0;width:1px;height:1px;opacity:0;pointer-events:none;';
    document.body.append(ta);
    ta.focus({ preventScroll: true });
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

document.addEventListener('click', async event => {
  const copy = (event.target as Element).closest<HTMLButtonElement>('[data-copy-code]');
  if (copy?.dataset.copyCode) {
    const ok = await copyText(copy.dataset.copyCode);
    if (ok) toast(copy.dataset.copiedMsg || (copy.hasAttribute('data-tracking') ? feedback.tracking : feedback.copied), { type: 'success' });
    else toast(feedback.copyFailed, { type: 'error' });
    return;
  }
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-fav]');
  if (!button) return;
  const favId = button.dataset.fav!;
  if (inFlight.has(favId)) return;
  inFlight.add(favId);
  button.disabled = true;
  try {
    await ready;
    await toggle(favId, saved.has(favId) ? 'remove' : 'save');
  } catch {
    showError();
  } finally {
    inFlight.delete(favId);
    button.disabled = false;
  }
});

async function recent() {
  const key = 'irzano-recent';
  const localKey = 'irzano-recent-v1';
  const id = document.getElementById('main')?.dataset.productId;
  let sessionIds: string[] = [];
  try {
    sessionIds = JSON.parse(sessionStorage.getItem(key) || '[]').filter((x: unknown) => typeof x === 'string' && x !== id);
    if (id) sessionStorage.setItem(key, JSON.stringify([id, ...sessionIds].slice(0, 7)));
  } catch { /* ignore storage errors */ }
  try {
    const localIds: string[] = JSON.parse(localStorage.getItem(localKey) || '[]').filter((x: unknown) => typeof x === 'string' && x !== id);
    if (id) localStorage.setItem(localKey, JSON.stringify([id, ...localIds].slice(0, 6)));
    if (!sessionIds.length && localIds.length) sessionIds = localIds;
  } catch { /* ignore storage errors */ }

  const panel = document.querySelector<HTMLElement>('[data-recent]');
  if (!panel || !sessionIds.length) return;
  const items = await catalogFeed();
  const nav = panel.querySelector('nav')!;
  nav.replaceChildren();
  for (const pid of sessionIds.slice(0, 6)) {
    const item = items.find(p => p.id === pid);
    if (!item) continue;
    const a = document.createElement('a');
    a.href = prefix + '/product/' + item.slug;
    if (item.thumb) {
      const img = new Image();
      img.src = item.thumb;
      img.alt = '';
      img.loading = 'lazy';
      a.append(img);
    }
    a.append(item.brand + ' · ' + item.name);
    nav.append(a);
  }
  panel.hidden = !nav.childElementCount;
  panel.querySelector('button')!.onclick = () => {
    try {
      sessionStorage.removeItem(key);
      localStorage.removeItem(localKey);
    } catch {
      toast(feedback.storage, { type: 'error' });
      return;
    }
    toast(feedback.recent, { type: 'success' });
    panel.hidden = true;
  };
}
void recent().catch(showError);
document.addEventListener('astro:page-load', () => {
  ready = init().catch(() => {});
  void recent().catch(() => {});
});
