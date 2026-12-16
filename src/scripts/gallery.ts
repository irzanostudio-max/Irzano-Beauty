// Product page gallery: thumbnails and mobile swipe choose which picture or clip the stage shows.

const gallery = document.querySelector<HTMLElement>('[data-gallery]');

if (gallery) {
  const stage = gallery.querySelector<HTMLElement>('.product__stage');
  const media = [...gallery.querySelectorAll<HTMLElement>('[data-media]')];
  const buttons = [...gallery.querySelectorAll<HTMLButtonElement>('[data-show]')];
  const counter = gallery.querySelector<HTMLElement>('[data-media-counter]');
  let active = Math.max(0, media.findIndex((m) => !m.hidden));

  let request = 0;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  async function show(index: number): Promise<void> {
    const safe = ((index % media.length) + media.length) % media.length;
    const turn = ++request;
    if (safe === active) return;
    const next = media[safe];
    if (next instanceof HTMLImageElement) {
      next.loading = 'eager';
      try { await next.decode(); } catch { return; }
    }
    if (turn !== request) return;
    active = safe;
    media.forEach((m, i) => {
      m.hidden = i !== safe;
      m.toggleAttribute('data-vt-own', i === safe);
      m.toggleAttribute('data-vt-marked', i === safe);
      m.style.viewTransitionName = i === safe ? 'product-hero' : '';
      if (m instanceof HTMLVideoElement && i !== safe) m.pause();
    });
    if (!reduceMotion.matches) {
      next.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 175, easing: 'ease-out' });
    }
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.show) === safe)));
    if (counter) counter.textContent = `${safe + 1} / ${media.length}`;
  }

  gallery.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-show]');
    if (!button) return;
    show(Number(button.dataset.show));
  });

  if (stage && media.length > 1) {
    let startX = 0;
    let startY = 0;
    let single = false;
    stage.addEventListener('touchstart', (e) => {
      single = e.touches.length === 1;
      startX = e.touches[0]?.clientX ?? 0;
      startY = e.touches[0]?.clientY ?? 0;
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      const endX = e.changedTouches[0]?.clientX ?? startX;
      const dx = endX - startX;
      const dy = (e.changedTouches[0]?.clientY ?? startY) - startY;
      if (single && Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.4)) void show(dx < 0 ? active + 1 : active - 1);
    }, { passive: true });
  }
}
