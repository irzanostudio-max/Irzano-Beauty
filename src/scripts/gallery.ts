// Product page gallery: hover-switch thumbnails, stage arrows, cursor zoom lens + side magnifier, mobile swipe, and lightbox.

function initGallery(): void {
  const gallery = document.querySelector<HTMLElement>('[data-gallery]');
  if (!gallery || gallery.dataset.bound === '1') return;
  gallery.dataset.bound = '1';

  const stage = gallery.querySelector<HTMLElement>('.product__stage');
  const media = [...gallery.querySelectorAll<HTMLElement>('[data-media]')];
  const buttons = [...gallery.querySelectorAll<HTMLButtonElement>('[data-show]')];
  const counter = gallery.querySelector<HTMLElement>('[data-media-counter]');
  const prevBtn = gallery.querySelector<HTMLButtonElement>('[data-stage-prev]');
  const nextBtn = gallery.querySelector<HTMLButtonElement>('[data-stage-next]');
  const lens = gallery.querySelector<HTMLElement>('[data-zoom-lens]');
  const zoomPanel = gallery.querySelector<HTMLElement>('[data-zoom-panel]');
  const zoomImg = gallery.querySelector<HTMLImageElement>('[data-zoom-img]');
  const lightbox = document.querySelector<HTMLDialogElement>('[data-pdp-lightbox]');
  const lightboxImg = lightbox?.querySelector<HTMLImageElement>('[data-pdp-lightbox-img]');
  const lightboxCap = lightbox?.querySelector<HTMLElement>('[data-pdp-lightbox-cap]');
  const zoomTrigger = gallery.querySelector<HTMLButtonElement>('[data-stage-zoom-btn]');

  if (!media.length) return;
  let active = Math.max(0, media.findIndex((m) => !m.hidden));
  let request = 0;
  let hoverTimer = 0;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fineDesktop = window.matchMedia('(hover: hover) and (pointer: fine) and (min-width: 960px)');

  function syncZoomSource(): void {
    const activeEl = media[active];
    if (!(activeEl instanceof HTMLImageElement) || !zoomImg) {
      hideZoom();
      return;
    }
    const hiSrc = activeEl.dataset.zoomSrc || activeEl.currentSrc || activeEl.src;
    if (hiSrc && zoomImg.getAttribute('src') !== hiSrc) {
      zoomImg.src = hiSrc;
    }
  }

  function hideZoom(): void {
    if (lens) lens.hidden = true;
    if (zoomPanel) {
      zoomPanel.classList.remove('is-open');
      zoomPanel.hidden = true;
    }
  }

  async function show(index: number): Promise<void> {
    const safe = ((index % media.length) + media.length) % media.length;
    const turn = ++request;
    if (safe === active) return;
    const next = media[safe];
    if (next instanceof HTMLImageElement) {
      next.loading = 'eager';
      try {
        await next.decode();
      } catch {
        return;
      }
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
      next.animate(
        [
          { opacity: 0.35, transform: 'scale(0.992)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
    buttons.forEach((b) => {
      const pressed = Number(b.dataset.show) === safe;
      b.setAttribute('aria-pressed', String(pressed));
      if (pressed) {
        b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      }
    });
    if (counter) counter.textContent = `${safe + 1} / ${media.length}`;
    if (zoomTrigger) zoomTrigger.hidden = !(next instanceof HTMLImageElement);
    syncZoomSource();
  }

  // Click and hover-to-switch on thumbnail strip
  gallery.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-show]');
    if (button) {
      window.clearTimeout(hoverTimer);
      void show(Number(button.dataset.show));
    }
  });

  gallery.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType !== 'mouse') return;
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-show]');
      if (!button) return;
      const idx = Number(button.dataset.show);
      if (idx === active) return;
      window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => void show(idx), 45);
    },
    { passive: true },
  );

  prevBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    void show(active - 1);
  });
  nextBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    void show(active + 1);
  });

  gallery.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') void show(active - 1);
    else if (event.key === 'ArrowRight') void show(active + 1);
  });

  // High-precision square zoom lens + adjacent 2.6x detail magnifier panel
  if (stage && lens && zoomPanel && zoomImg) {
    let raf = 0;
    let lastX = 0;
    let lastY = 0;
    const ZOOM = 2.6;

    function getRenderedImageBox(img: HTMLImageElement) {
      const rect = img.getBoundingClientRect();
      const natW = img.naturalWidth || rect.width || 1;
      const natH = img.naturalHeight || rect.height || 1;
      const boxRatio = rect.width / Math.max(1, rect.height);
      const natRatio = natW / Math.max(1, natH);
      let renderW = rect.width;
      let renderH = rect.height;
      let offsetX = 0;
      let offsetY = 0;
      if (natRatio > boxRatio) {
        renderW = rect.width;
        renderH = rect.width / natRatio;
        offsetY = (rect.height - renderH) / 2;
      } else {
        renderH = rect.height;
        renderW = rect.height * natRatio;
        offsetX = (rect.width - renderW) / 2;
      }
      return {
        left: rect.left + offsetX,
        top: rect.top + offsetY,
        width: renderW,
        height: renderH,
      };
    }

    function paintZoom(): void {
      raf = 0;
      if (!fineDesktop.matches || !stage || !lens || !zoomPanel || !zoomImg) {
        hideZoom();
        return;
      }
      const activeEl = media[active];
      if (!(activeEl instanceof HTMLImageElement) || !activeEl.complete || activeEl.naturalWidth === 0) {
        hideZoom();
        return;
      }
      syncZoomSource();
      const stageRect = stage.getBoundingClientRect();
      const imgBox = getRenderedImageBox(activeEl);
      if (
        lastX < imgBox.left ||
        lastX > imgBox.left + imgBox.width ||
        lastY < imgBox.top ||
        lastY > imgBox.top + imgBox.height
      ) {
        hideZoom();
        return;
      }

      const lensSize = Math.round(Math.min(imgBox.width, imgBox.height) / ZOOM);
      const half = lensSize / 2;
      const clampedX = Math.max(imgBox.left + half, Math.min(imgBox.left + imgBox.width - half, lastX));
      const clampedY = Math.max(imgBox.top + half, Math.min(imgBox.top + imgBox.height - half, lastY));

      lens.hidden = false;
      lens.style.width = `${lensSize}px`;
      lens.style.height = `${lensSize}px`;
      lens.style.transform = `translate3d(${clampedX - stageRect.left - half}px, ${clampedY - stageRect.top - half}px, 0)`;

      zoomPanel.hidden = false;
      zoomPanel.classList.add('is-open');

      const panelW = zoomPanel.clientWidth || 500;
      const panelH = zoomPanel.clientHeight || 560;
      const zoomedW = imgBox.width * ZOOM;
      const zoomedH = imgBox.height * ZOOM;
      const relX = (clampedX - imgBox.left) / Math.max(1, imgBox.width);
      const relY = (clampedY - imgBox.top) / Math.max(1, imgBox.height);

      const tx = Math.min(0, Math.max(panelW - zoomedW, panelW / 2 - relX * zoomedW));
      const ty = Math.min(0, Math.max(panelH - zoomedH, panelH / 2 - relY * zoomedH));

      zoomImg.style.width = `${zoomedW}px`;
      zoomImg.style.height = `${zoomedH}px`;
      zoomImg.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    }

    stage.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse' || !fineDesktop.matches) return;
      if ((event.target as HTMLElement).closest('button')) {
        hideZoom();
        return;
      }
      lastX = event.clientX;
      lastY = event.clientY;
      if (!raf) raf = requestAnimationFrame(paintZoom);
    });

    stage.addEventListener('pointerleave', () => {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      hideZoom();
    });
  }

  // Lightbox for click/tap inspection (especially helpful on mobile & touch screens)
  function openLightbox(): void {
    const activeEl = media[active];
    if (!(activeEl instanceof HTMLImageElement) || !lightbox || !lightboxImg) return;
    lightboxImg.src = activeEl.dataset.zoomSrc || activeEl.currentSrc || activeEl.src;
    lightboxImg.alt = activeEl.alt;
    if (lightboxCap) lightboxCap.textContent = `${active + 1} / ${media.length} · ${activeEl.alt}`;
    if (!lightbox.open) lightbox.showModal();
  }

  zoomTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    openLightbox();
  });

  stage?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button, video')) return;
    if (!fineDesktop.matches) openLightbox();
  });

  lightbox?.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target === lightbox || target.closest('[data-pdp-lightbox-close]')) {
      lightbox.close();
    }
  });

  // Mobile touch swipe
  if (stage && media.length > 1) {
    let startX = 0;
    let startY = 0;
    let single = false;
    stage.addEventListener(
      'touchstart',
      (e) => {
        single = e.touches.length === 1;
        startX = e.touches[0]?.clientX ?? 0;
        startY = e.touches[0]?.clientY ?? 0;
      },
      { passive: true },
    );
    stage.addEventListener(
      'touchend',
      (e) => {
        const endX = e.changedTouches[0]?.clientX ?? startX;
        const dx = endX - startX;
        const dy = (e.changedTouches[0]?.clientY ?? startY) - startY;
        if (single && Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.4)) void show(dx < 0 ? active + 1 : active - 1);
      },
      { passive: true },
    );
  }
}

initGallery();
document.addEventListener('astro:page-load', initGallery);
