// The motion layer: entrances, the hero reel, showcase chapters and the drifting photographs.
// Transform and opacity only. With reduced motion, content shows at rest and nothing travels.

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Sections whose parts rise in, staggered, once. */
function revealOnEnter(): void {
  const targets = document.querySelectorAll<HTMLElement>('[data-reveal-group], [data-reveal]:not([data-reveal-group] [data-reveal]), [data-chapter]');
  if (!('IntersectionObserver' in window)) {
    targets.forEach((t) => t.classList.add('is-in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.08 },
  );
  targets.forEach((t) => io.observe(t));
}

/** Scroll progress of an element through its own sticky run, 0 to 1. */
function runProgress(el: HTMLElement): number {
  const rect = el.getBoundingClientRect();
  const run = rect.height - window.innerHeight;
  if (run <= 0) return 0;
  return Math.min(1, Math.max(0, -rect.top / run));
}

/** The hero: frames pass through the centre column while the two halves of the sentence hold. */
function heroReel(): (() => void) | null {
  const hero = document.querySelector<HTMLElement>('[data-hero]');
  const reel = hero?.querySelector<HTMLElement>('[data-reel]');
  const frames = reel ? [...reel.querySelectorAll<HTMLElement>('[data-frame]')] : [];
  const caption = hero?.querySelector<HTMLElement>('[data-hero-caption]');
  if (!hero || !reel || frames.length < 2 || reduced) return null;

  // On phones the reel is a row the thumb swipes; the pinned run is for wide screens only.
  const wide = window.matchMedia('(min-width: 900px)');
  let current = -1;
  return () => {
    hero.classList.toggle('is-live', wide.matches);
    if (!wide.matches) {
      reel.style.transform = '';
      return;
    }
    const step = (frames[1].offsetTop - frames[0].offsetTop) || 1;
    const position = runProgress(hero) * (frames.length - 1);
    reel.style.transform = `translate3d(0, ${-position * step}px, 0)`;
    const index = Math.round(position);
    if (index !== current && caption) {
      current = index;
      const frame = frames[index];
      caption.textContent = frame.dataset.caption ?? '';
      caption.setAttribute('href', frame.dataset.href ?? '#');
      frames.forEach((f, i) => f.classList.toggle('is-current', i === index));
    }
  };
}

/** Small photographs that loosen and tighten around a heading as the band passes. */
function drift(): (() => void) | null {
  const pieces = [...document.querySelectorAll<HTMLElement>('[data-drift]')];
  if (!pieces.length || reduced) return null;
  return () => {
    const vh = window.innerHeight;
    for (const piece of pieces) {
      const rect = piece.getBoundingClientRect();
      if (rect.bottom < -200 || rect.top > vh + 200) continue;
      const centre = (rect.top + rect.height / 2 - vh / 2) / vh;
      const rate = Number(piece.dataset.drift) || 0.08;
      piece.style.transform = `translate3d(0, ${(centre * rate * rect.height).toFixed(1)}px, 0)`;
    }
  };
}

function start(): void {
  revealOnEnter();
  // Tells the inline guard in Base.astro that reveals will run, so it keeps hidden content hidden.
  (window as Window & { __irzanoMotion?: boolean }).__irzanoMotion = true;
  const updates = [heroReel(), drift()].filter((u): u is () => void => u !== null);
  if (!updates.length) return;
  let queued = false;
  const tick = () => {
    queued = false;
    updates.forEach((u) => u());
  };
  const request = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(tick);
  };
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request);
  tick();
}

start();
