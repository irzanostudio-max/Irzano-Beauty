// The motion layer: entrances, line-by-line headings, the header's behaviour and the hero reel.
// Transform and opacity only. With reduced motion, content shows at rest and nothing travels.

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ headings */

/**
 * Splits a heading into its rendered lines so each can rise from behind the one above.
 * The split is measured, not guessed: words are laid out first, then grouped by the top
 * they settled on, which is why it has to be redone whenever the line breaks change.
 */
function splitIntoLines(el: HTMLElement): void {
  const text = (el.dataset.text ??= (el.textContent ?? '').replace(/\s+/g, ' ').trim());
  if (!text) return;

  const words = text.split(' ');
  const probes: HTMLSpanElement[] = [];
  el.replaceChildren();
  words.forEach((word, i) => {
    const span = document.createElement('span');
    span.textContent = word;
    el.append(span);
    if (i < words.length - 1) el.append(document.createTextNode(' '));
    probes.push(span);
  });

  const lines: string[][] = [];
  let top: number | null = null;
  for (const probe of probes) {
    if (top === null || Math.abs(probe.offsetTop - top) > 2) {
      lines.push([]);
      top = probe.offsetTop;
    }
    lines[lines.length - 1].push(probe.textContent ?? '');
  }

  el.replaceChildren();
  lines.forEach((line, i) => {
    const outer = document.createElement('span');
    outer.className = 'ln';
    outer.style.setProperty('--l', String(i));
    const inner = document.createElement('span');
    inner.className = 'ln__i';
    // The trailing space keeps the words apart for a screen reader and for copied text:
    // the line boxes are blocks, so nothing separates them in the text content otherwise.
    inner.textContent = line.join(' ') + (i < lines.length - 1 ? ' ' : '');
    outer.append(inner);
    el.append(outer);
  });
  el.dataset.split = '1';
}

function headings(): void {
  const targets = [...document.querySelectorAll<HTMLElement>('[data-lines]')];
  if (!targets.length || reduced) return;
  const run = () => targets.forEach(splitIntoLines);
  run();

  // Re-measure when the line breaks can have changed: a new width, or a web font that
  // arrived after the first paint and re-flowed the heading.
  let timer = 0;
  const again = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 150);
  };
  window.addEventListener('resize', again);
  if (document.fonts) document.fonts.ready.then(run).catch(() => {});
}

/* ------------------------------------------------------------------ entrances */

/**
 * Sections whose parts rise in, staggered, once.
 *
 * Returns a sweep to run on scroll. The observer alone is not enough: when the page jumps
 * (a link to an anchor, a scroll position restored on back, find-in-page), an element can go
 * from below the screen to above it within one frame. Its intersection ratio never leaves
 * zero, so no entry is ever delivered for it and it would stay at opacity 0 for good.
 */
function revealOnEnter(): (() => void) | null {
  const targets = [
    ...document.querySelectorAll<HTMLElement>(
      '[data-reveal-group], [data-reveal]:not([data-reveal-group] [data-reveal]), [data-lines], [data-rise]',
    ),
  ];
  if (!targets.length) return null;
  if (!('IntersectionObserver' in window)) {
    targets.forEach((t) => t.classList.add('is-in'));
    return null;
  }

  const pending = new Set(targets);
  const show = (el: HTMLElement) => {
    el.classList.add('is-in');
    pending.delete(el);
    io.unobserve(el);
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) show(entry.target as HTMLElement);
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.06 },
  );
  targets.forEach((t) => io.observe(t));

  return () => {
    if (!pending.size) return;
    const line = window.innerHeight * 0.9; // the same line the observer's rootMargin draws
    const ready: HTMLElement[] = [];
    for (const el of pending) {
      if (el.getBoundingClientRect().top < line) ready.push(el);
    }
    for (const el of ready) show(el);
  };
}

/* ------------------------------------------------------------------ header */

/**
 * The header takes a rule once the page has moved, and steps out of the way while the
 * reader is going down the page. It comes straight back on the first upward move.
 */
function header(): (() => void) | null {
  const el = document.querySelector<HTMLElement>('.site-header');
  if (!el) return null;
  let last = window.scrollY;
  let away = false;
  return () => {
    const y = window.scrollY;
    el.classList.toggle('is-stuck', y > 8);
    if (!reduced) {
      const down = y > last;
      // Never hide over the first screen, and ignore the rubber band at either end.
      const next = down && y > 220;
      if (next !== away && Math.abs(y - last) > 4) {
        away = next;
        el.classList.toggle('is-away', away);
      }
    }
    last = y;
  };
}

/* ------------------------------------------------------------------ hero */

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
  let step = 1;
  const syncMode = () => {
    hero.classList.toggle('is-live', wide.matches);
    if (wide.matches) {
      step = frames[1].offsetTop - frames[0].offsetTop || 1;
    } else {
      reel.style.transform = '';
    }
  };
  syncMode();
  wide.addEventListener('change', syncMode);
  window.addEventListener('resize', () => {
    if (wide.matches) step = frames[1].offsetTop - frames[0].offsetTop || 1;
  }, { passive: true });
  return () => {
    if (!wide.matches) return;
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

/* ------------------------------------------------------------------ disclosures */

/** Smooth content fade/slide fallback on <details> toggle when CSS interpolate-size is absent. */
function disclosures(): void {
  if (reduced) return;
  const nativeSupported = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('interpolate-size', 'allow-keywords');
  if (nativeSupported) return;
  document.addEventListener(
    'toggle',
    (e) => {
      const det = e.target;
      if (!(det instanceof HTMLDetailsElement) || !det.open) return;
      const children = [...det.children].filter((c): c is HTMLElement => c.tagName !== 'SUMMARY');
      for (const node of children) {
        node.animate(
          [
            { opacity: 0, transform: 'translateY(-4px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        );
      }
    },
    true,
  );
}

/** Subtle luxury top progress hairline when navigating between SSR routes. */
function navProgress(): void {
  if (reduced) return;
  let bar: HTMLElement | null = null;
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement)?.closest<HTMLAnchorElement>('a[href]');
    if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = a.getAttribute('href') ?? '';
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('https://wa.me')) return;
    try {
      const u = new URL(href, window.location.origin);
      if (u.origin !== window.location.origin || u.pathname === window.location.pathname) return;
    } catch {
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.setAttribute('aria-hidden', 'true');
      Object.assign(bar.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        height: '2px',
        width: '72%',
        zIndex: '999',
        pointerEvents: 'none',
        background: 'linear-gradient(90deg, var(--accent, #2b3821), var(--champagne, #c9a96e))',
        transformOrigin: 'left center',
        transform: 'scaleX(0.08)',
        opacity: '1',
        transition: 'transform 680ms cubic-bezier(0.16, 1, 0.3, 1)',
      });
      document.body.append(bar);
    }
    requestAnimationFrame(() => {
      if (bar) bar.style.transform = 'scaleX(1)';
    });
  });
}

/* ------------------------------------------------------------------ start */

function start(): void {
  headings();
  disclosures();
  navProgress();
  const sweep = revealOnEnter();
  // Tells the inline guard in Base.astro that reveals will run, so it keeps hidden content hidden.
  (window as Window & { __irzanoMotion?: boolean }).__irzanoMotion = true;

  const updates = [sweep, header(), heroReel()].filter((u): u is () => void => u !== null);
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
