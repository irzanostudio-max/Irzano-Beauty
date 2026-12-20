import { actions } from '../i18n/actions';
import { reviewLabels } from '../i18n/reviews';
import { feedback } from '../i18n/feedback';
import { openAuth } from './auth-modal';
import { toast } from './toast';
import { openDialog, closeDialog } from './dialog';
import type { Lang } from '../lib/types';

const rawLang = document.documentElement.lang;
const locale: Lang = rawLang === 'ru' || rawLang === 'en' ? rawLang : 'az';
const l = reviewLabels(locale);
const actionWords = actions(locale);
const fail = (message: string) => toast(message, { type: 'error' });
const root = document.querySelector<HTMLElement>('#reviews');
const composer = document.querySelector<HTMLDialogElement>('#review-modal');
const lightbox = document.querySelector<HTMLDialogElement>('#review-lightbox');

document.querySelector('[data-reload-reviews]')?.addEventListener('click', () => location.reload());
document.querySelectorAll('[data-rv-close]').forEach(button =>
  button.addEventListener('click', () => closeDialog(button.closest('dialog'))));
const sort = document.querySelector<HTMLSelectElement>('[data-review-sort]');
sort?.addEventListener('change', () => location.assign(sort.value));

if (lightbox) {
  const photos = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-photo]'));
  const items = Array.from(new Map(photos.map(el => [el.querySelector('img')!.src,el])).values());
  let index = 0;
  const show = (n: number) => {
    index = (n + items.length) % items.length;
    const el = items[index];
    lightbox.querySelector<HTMLImageElement>('[data-light-image]')!.src = el.querySelector('img')!.src;
    lightbox.querySelector('strong')!.textContent = [el.dataset.rating + '/5', el.dataset.profile, (index + 1) + ' / ' + items.length].filter(Boolean).join(' · ');
    lightbox.querySelector('p')!.textContent = el.dataset.excerpt ?? '';
    openDialog(lightbox);
  };
  photos.forEach(el => el.onclick = () => show(items.findIndex(item => item.querySelector('img')!.src === el.querySelector('img')!.src)));
  lightbox.querySelector<HTMLElement>('.rv-pages')!.hidden = items.length <= 1;
  lightbox.querySelector('[data-prev]')!.addEventListener('click', () => show(index-1));
  lightbox.querySelector('[data-next]')!.addEventListener('click', () => show(index+1));
  lightbox.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(index-1);
    if (event.key === 'ArrowRight') show(index+1);
  });
  lightbox.addEventListener('click', event => {
    if (event.target === lightbox) closeDialog(lightbox);
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-vote]').forEach(button => {
  button.onclick = async () => {
    const label = button.querySelector<HTMLElement>('[data-vote-count]')!;
    const old = Number(label.textContent);
    const voted = button.getAttribute('aria-pressed') === 'true';
    const update = (active: boolean,count: number) => {
      button.setAttribute('aria-pressed',String(active));
      label.textContent = String(count);
    };
    button.disabled = true;
    update(!voted,old+(voted?-1:1));
    try {
      const res = await fetch('/api/reviews/vote', {
        method:'POST', body:new URLSearchParams({ product:root!.dataset.product!, id:button.dataset.vote! }),
      });
      if (res.status === 401) {
        update(voted, old);
        toast(actionWords.signIn, { type: 'info' });
        openAuth('', true);
        return;
      }
      if (!res.ok) throw Error(res.status === 429 ? 'limit' : 'failed');
      const result = await res.json();
      update(result.voted,result.count);
      toast(result.voted ? l.voted : l.undone);
    } catch (error) {
      update(voted,old);
      fail(feedback(error instanceof Error && error.message==='limit' ? 'limit' : 'failed'));
    } finally { button.disabled=false; }
  };
});

// Downsample large uploads before multipart transfer to fit serverless request limits.
// The API independently validates and re-encodes every received image.
async function uploadImage(file: File) {
  if (file.size <= 950000) return file;
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 860 / Math.max(image.width,image.height));
    canvas.width = Math.max(1,Math.round(image.width*ratio));
    canvas.height = Math.max(1,Math.round(image.height*ratio));
    canvas.getContext('2d')!.drawImage(image,0,0,canvas.width,canvas.height);
    const bytes = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,'image/webp',.84));
    if (!bytes || bytes.size > 950000) throw Error('photo');
    return new File([bytes],'photo.webp',{type:bytes.type});
  } finally { image.close(); }
}

if (composer) {
  const form = composer.querySelector('form')!;
  const rating = form.querySelector<HTMLInputElement>('[name=rating]')!;
  const output = form.querySelector('output')!;
  const stars = [...form.querySelectorAll<HTMLButtonElement>('[data-star]')];
  let escDiscardOnce = false;
  let composerDirty = false;
  form.addEventListener('input', () => { composerDirty = true; escDiscardOnce = false; });
  const openComposer = (trigger?: HTMLElement | null) => {
    escDiscardOnce = false;
    openDialog(composer, {
      trigger,
      hasUnsavedChanges: () => composerDirty && !escDiscardOnce,
      onConfirmDiscard: () => {
        escDiscardOnce = true;
        toast(locale === 'ru' ? 'Черновик не сохранён — нажмите Esc ещё раз для закрытия'
          : locale === 'en' ? 'Draft not saved — press Esc again to discard'
          : 'Məlumat saxlanılmayıb — bağlamaq üçün Esc düyməsini yenidən sıxın', { id: 'unsaved-review', type: 'warning', duration: 4000 });
        return false;
      },
      onAfterClose: () => { escDiscardOnce = false; },
    });
  };
  try {
    if (sessionStorage.getItem('irzano:compose') === location.pathname) {
      sessionStorage.removeItem('irzano:compose');
      if (location.hash === '#reviews') openComposer();
    }
  } catch { /* Explicit review button still works without browser storage. */ }
  document.querySelector<HTMLElement>('[data-write-review]')?.addEventListener('click', (e) => {
    openComposer(e.currentTarget as HTMLElement);
  });
  composer.addEventListener('click', event => {
    if (event.target === composer) closeDialog(composer);
  });
  const draw = (n: number) => {
    stars.forEach((button,i) => button.classList.toggle('lit', i<n));
    output.value = l.levels[n];
  };
  const select = (n: number) => {
    rating.value = String(n);
    stars.forEach((button,i) => {
      button.tabIndex = i+1===n ? 0 : -1;
      button.setAttribute('aria-checked',String(i+1===n));
    });
    stars[n-1].focus({preventScroll:true});
    draw(n);
    toast(n+'/5 · '+l.levels[n], {type:'info'});
  };
  draw(Number(rating.value));
  stars.forEach((button, i) => {
    button.onclick = () => select(i+1);
    button.onmouseenter = () => draw(i+1);
    button.onmouseleave = () => draw(Number(rating.value));
    button.onkeydown = e => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      select((i + (['ArrowLeft','ArrowDown'].includes(e.key) ? 4 : 1)) % 5 + 1);
    };
  });
  const previews = form.querySelector<HTMLElement>('[data-previews]')!;
  const drop = form.querySelector<HTMLElement>('[data-drop]')!;
  const input = form.querySelector<HTMLInputElement>('[name=photos]')!;
  const files = new Map<HTMLElement, File>();
  const add = (list: File[]) => {
    if (!list.length) return;
    if (previews.childElementCount+list.length>4 || list.some(file =>
      !['image/jpeg','image/webp','image/png'].includes(file.type) || !file.size || file.size>5*1024*1024)) {
      fail(l.photoError);
      return;
    }
    for (const file of list) {
      const div = document.createElement('div');
      const img = new Image(96,96);
      img.alt = l.photos;
      img.onerror = () => { files.delete(div); div.remove(); URL.revokeObjectURL(img.src); fail(l.photoError); };
      img.src = URL.createObjectURL(file);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.setAttribute('aria-label', l.remove);
      remove.textContent = '×';
      div.append(img,remove);
      previews.append(div);
      files.set(div,file);
    }
    toast(l.added + ' · ' + previews.childElementCount + '/4');
  };
  input.onchange = () => { add(Array.from(input.files ?? [])); input.value = ''; };
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
  drop.ondragleave = () => drop.classList.remove('drag');
  drop.ondrop = e => {
    e.preventDefault();
    drop.classList.remove('drag');
    add(Array.from(e.dataTransfer?.files ?? []));
  };
  previews.onclick = e => {
    if (!(e.target instanceof HTMLButtonElement)) return;
    const item = e.target.parentElement!;
    if (files.delete(item)) URL.revokeObjectURL(item.querySelector('img')!.src);
    item.remove();
    toast(feedback('removed'));
  };
  const submit = form.querySelector<HTMLButtonElement>('[data-publish]')!;
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (!Number(rating.value)) { stars[0].focus(); fail(l.levels[0]); return; }
    const label = submit.textContent;
    submit.disabled = true;
    submit.textContent = l.pending;
    const data = new FormData(form);
    data.delete('photos');
    try {
      for (const file of [...files.values()]) data.append('photos',await uploadImage(file));
      const res = await fetch(form.getAttribute('action') || location.href,{method:'POST',body:data});
      if (res.status===429) return fail(feedback('limit'));
      if (res.status===413) return fail(l.photoError);
      const result = await res.json();
      if (!res.ok || !result.success) {
        fail(result.error === 'photo' ? l.photoError : result.error === 'claim' ? l.claimError :
          result.error === 'eligibility' ? l.rule : result.error === 'denied' ? l.hidden : feedback('failed'));
        return;
      }
      composerDirty = false;
      closeDialog(composer, { immediate: true });
      const next = location.pathname + '?sort=new&result=saved#reviews';
      if (location.pathname + location.search + location.hash === next) location.reload();
      else location.replace(next);
    } catch (error) {
      fail(error instanceof Error && error.message==='photo' ? l.photoError : feedback('failed'));
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  };
}
