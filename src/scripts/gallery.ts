// Product page gallery: thumbnails and mobile swipe choose which picture or clip the stage shows.

const gallery = document.querySelector<HTMLElement>('[data-gallery]');

if (gallery) {
  const stage = gallery.querySelector<HTMLElement>('.product__stage');
  const media = [...gallery.querySelectorAll<HTMLElement>('[data-media]')];
  const buttons = [...gallery.querySelectorAll<HTMLButtonElement>('[data-show]')];
  const counter = gallery.querySelector<HTMLElement>('[data-media-counter]');
  let active = 0;

  function show(index: number): void {
    const safe = ((index % media.length) + media.length) % media.length;
    active = safe;
    media.forEach((m, i) => {
      m.hidden = i !== safe;
      if (m instanceof HTMLVideoElement && i !== safe) m.pause();
    });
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
    stage.addEventListener('touchstart', (e) => {
      startX = e.touches[0]?.clientX ?? 0;
    }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      const endX = e.changedTouches[0]?.clientX ?? startX;
      const dx = endX - startX;
      if (Math.abs(dx) > 42) show(dx < 0 ? active + 1 : active - 1);
    }, { passive: true });
  }
}
