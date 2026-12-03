// Accordion slider: buttons, keys, swipe and click-to-open. Widths come from CSS ([data-d] is a size rank,
// --acc-visible the row length); this only moves the active index, so the animation is the browser's own transition.

import { sizeRanks, stepIndex, swipeStep } from '../lib/slider';
import { markForMorph } from './transitions';

const CAPTION_SWAP_MS = 170;
/** After a swipe, clicks are ignored this long: some browsers deliver the click in a later task. */
const SWIPE_CLICK_GUARD_MS = 500;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function setup(root: HTMLElement): void {
  const track = root.querySelector<HTMLElement>('[data-track]');
  const slides = track ? [...track.querySelectorAll<HTMLAnchorElement>('[data-slide]')] : [];
  if (!track || slides.length === 0) return;

  const prev = root.querySelector<HTMLButtonElement>('[data-prev]');
  const next = root.querySelector<HTMLButtonElement>('[data-next]');
  const caption = root.querySelector<HTMLElement>('[data-caption]');
  const title = root.querySelector<HTMLElement>('[data-caption-title]');
  const text = root.querySelector<HTMLElement>('[data-caption-text]');
  const price = root.querySelector<HTMLElement>('[data-caption-price]');
  const link = root.querySelector<HTMLAnchorElement>('[data-caption-link]');

  let active = 0;
  let swapTimer = 0;
  /** How many slides the row holds at this width, as set in accordion.css. */
  const visible = () => Number(getComputedStyle(root).getPropertyValue('--acc-visible')) || 6;

  function fillCaption(slide: HTMLAnchorElement): void {
    if (title) title.textContent = `${slide.dataset.title ?? ''}.`;
    if (text) text.textContent = slide.dataset.text ?? '';
    if (price) price.textContent = slide.dataset.price ?? '';
    if (link) link.href = slide.href;
  }

  function render(announce: boolean): void {
    const ranks = sizeRanks(active, slides.length, visible());
    let lastVisible = -1;
    slides.forEach((slide, i) => {
      const rank = ranks[i];
      slide.dataset.d = rank === null ? 'x' : String(rank);
      if (rank !== null) lastVisible = i;
      const isActive = rank === 0;
      slide.tabIndex = isActive ? 0 : -1;
      // Only the active slide is offered to assistive tech; the caption (aria-live) announces it.
      if (isActive) slide.removeAttribute('aria-hidden');
      else slide.setAttribute('aria-hidden', 'true');
    });
    slides.forEach((slide, i) => slide.toggleAttribute('data-last', i === lastVisible));
    if (prev) prev.disabled = active === 0;
    if (next) next.disabled = active === slides.length - 1;
    if (!announce) return fillCaption(slides[active]);
    window.clearTimeout(swapTimer);
    if (reduced || !caption) return fillCaption(slides[active]);
    caption.classList.add('is-swapping');
    swapTimer = window.setTimeout(() => {
      fillCaption(slides[active]);
      caption.classList.remove('is-swapping');
    }, CAPTION_SWAP_MS);
  }

  function go(to: number): void {
    const target = stepIndex(to, 0, slides.length);
    if (target === active) return;
    active = target;
    render(true);
  }

  prev?.addEventListener('click', () => go(active - 1));
  next?.addEventListener('click', () => go(active + 1));

  root.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight') go(active + 1);
    else if (event.key === 'ArrowLeft') go(active - 1);
    else return;
    event.preventDefault();
    slides[active].focus({ preventScroll: true });
  });

  // A swipe moves the slider; the click that follows a swipe must not open a product.
  let start: { x: number; y: number; id: number } | null = null;
  let swipedAt = -Infinity;
  track.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
  });
  track.addEventListener('pointerup', (event) => {
    if (!start || event.pointerId !== start.id) return;
    const step = swipeStep(event.clientX - start.x, event.clientY - start.y);
    start = null;
    if (step === 0) return;
    swipedAt = performance.now();
    go(active + step);
  });
  track.addEventListener('pointercancel', () => (start = null));

  track.addEventListener('click', (event) => {
    const slide = (event.target as HTMLElement).closest<HTMLAnchorElement>('[data-slide]');
    if (!slide) return;
    const index = slides.indexOf(slide);
    const afterSwipe = performance.now() - swipedAt < SWIPE_CLICK_GUARD_MS;
    if (afterSwipe || index !== active) {
      event.preventDefault();
      if (!afterSwipe) go(index);
      return;
    }
    markForMorph(slide.querySelector('img'));
  });

  link?.addEventListener('click', () => markForMorph(slides[active].querySelector('img')));

  root.classList.add('is-live');
  render(false);
  // Phone and desktop rows hold different numbers of slides.
  window.matchMedia('(max-width: 760px)').addEventListener('change', () => render(false));
}

document.querySelectorAll<HTMLElement>('[data-accordion]').forEach(setup);
