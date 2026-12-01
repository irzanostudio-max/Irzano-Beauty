// Product page gallery: thumbnails choose which picture or clip the stage shows.

const gallery = document.querySelector<HTMLElement>('[data-gallery]');

if (gallery) {
  const media = [...gallery.querySelectorAll<HTMLElement>('[data-media]')];
  const buttons = [...gallery.querySelectorAll<HTMLButtonElement>('[data-show]')];

  gallery.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-show]');
    if (!button) return;
    const index = Number(button.dataset.show);
    media.forEach((m, i) => {
      m.hidden = i !== index;
      if (m instanceof HTMLVideoElement && i !== index) m.pause();
    });
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  });
}
