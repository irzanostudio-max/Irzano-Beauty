// Flagship Haute Beauté motion engine:
// - Measured line-by-line heading reveals ([data-lines])
// - Editorial scroll reveals with depth & silk wipe ([data-reveal], [data-rise])
// - Smooth scroll-linked parallax depth ([data-parallax])
// - Subtle champagne cursor spotlight ([data-spotlight]) on hover-capable devices
// - Gentle magnetic pull ([data-magnetic]) on primary CTAs
// - Smooth numeric count-up ([data-count-up]) for leaf ledger metrics (never touches elements with child DOM)
// - Smart auto-hiding sticky header + luxury SSR route progress hairline
// Strictly GPU-composited (transform, opacity, clip-path). Fully respects prefers-reduced-motion.

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ------------------------------------------------------------------ headings */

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

  let timer = 0;
  const again = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 150);
  };
  window.addEventListener('resize', again, { passive: true });
  if (document.fonts) document.fonts.ready.then(run).catch(() => {});
}

/* ------------------------------------------------------------------ entrances */

function revealOnEnter(): (() => void) | null {
  const targets = [
    ...document.querySelectorAll<HTMLElement>(
      '[data-reveal-group], [data-reveal]:not([data-reveal-group] [data-reveal]), [data-lines], [data-rise]',
    ),
  ];
  if (!targets.length) return null;
  if (reduced || !('IntersectionObserver' in window)) {
    targets.forEach((t) => t.classList.add('is-in'));
    return null;
  }

  const pending = new Set(targets);
  const show = (el: HTMLElement) => {
    if (!pending.has(el)) return;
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
    { rootMargin: '0px 0px -4% 0px', threshold: 0.04 },
  );
  targets.forEach((t) => io.observe(t));

  return () => {
    if (!pending.size) return;
    const line = window.innerHeight * 0.96;
    const ready: HTMLElement[] = [];
    for (const el of pending) {
      if (el.getBoundingClientRect().top < line) ready.push(el);
    }
    for (const el of ready) show(el);
  };
}

/* ------------------------------------------------------------------ parallax */

function parallax(): (() => void) | null {
  if (reduced) return null;
  const nodes = [...document.querySelectorAll<HTMLElement>('[data-parallax]')];
  if (!nodes.length) return null;
  const items = nodes.map((el) => ({
    el,
    speed: Math.max(-0.4, Math.min(0.4, parseFloat(el.dataset.parallax || '0.12') || 0.12)),
  }));
  return () => {
    const vh = window.innerHeight || 1;
    for (const { el, speed } of items) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom < -200 || rect.top > vh + 200) continue;
      const center = rect.top + rect.height / 2 - vh / 2;
      const shift = Math.round(center * speed * 10) / 10;
      el.style.setProperty('--py', `${shift}px`);
    }
  };
}

/* ------------------------------------------------------------------ spotlight */

function spotlight(): void {
  if (reduced || !canHover) return;
  let active: HTMLElement | null = null;
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      const target = (e.target as Element | null)?.closest<HTMLElement>('[data-spotlight]') ?? null;
      if (active && active !== target) {
        active.style.removeProperty('--spot-o');
      }
      active = target;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      target.style.setProperty('--mx', `${x.toFixed(1)}%`);
      target.style.setProperty('--my', `${y.toFixed(1)}%`);
      target.style.setProperty('--spot-o', '1');
    },
    { passive: true },
  );
  document.addEventListener('pointerleave', () => {
    if (active) active.style.removeProperty('--spot-o');
    active = null;
  });
}

/* ------------------------------------------------------------------ magnetic */

function magnetic(): void {
  if (reduced || !canHover) return;
  const maxShift = 4.5;
  for (const el of document.querySelectorAll<HTMLElement>('[data-magnetic]')) {
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const rect = el.getBoundingClientRect();
      const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2 || 1)) * maxShift;
      const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2 || 1)) * maxShift;
      el.style.setProperty('--mag-x', `${dx.toFixed(2)}px`);
      el.style.setProperty('--mag-y', `${dy.toFixed(2)}px`);
    });
    el.addEventListener('pointerleave', () => {
      el.style.removeProperty('--mag-x');
      el.style.removeProperty('--mag-y');
    });
  }
}

/* ------------------------------------------------------------------ counters */

function counters(): void {
  const els = [...document.querySelectorAll<HTMLElement>('[data-count-up]')].filter(
    (el) => el.children.length === 0,
  );
  if (!els.length || reduced || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        io.unobserve(el);
        const raw = el.textContent?.trim() ?? '';
        const match = raw.match(/(\d+(?:[.,]\d+)?)/);
        if (!match) continue;
        const target = parseFloat(match[1].replace(',', '.'));
        if (!Number.isFinite(target) || target <= 0) continue;
        const prefix = raw.slice(0, match.index ?? 0);
        const suffix = raw.slice((match.index ?? 0) + match[1].length);
        const decimals = (match[1].split(/[.,]/)[1] ?? '').length;
        const startTime = performance.now();
        const duration = 900;
        const step = (now: number) => {
          const p = Math.min(1, (now - startTime) / duration);
          const eased = 1 - Math.pow(1 - p, 4);
          el.textContent = `${prefix}${(target * eased).toFixed(decimals)}${suffix}`;
          if (p < 1) requestAnimationFrame(step);
          else el.textContent = raw;
        };
        requestAnimationFrame(step);
      }
    },
    { threshold: 0.3 },
  );
  els.forEach((el) => io.observe(el));
}

/* ------------------------------------------------------------------ header */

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
      const next = down && y > 240;
      if (next !== away && Math.abs(y - last) > 4) {
        away = next;
        el.classList.toggle('is-away', away);
      }
    }
    last = y;
  };
}

/* ------------------------------------------------------------------ disclosures */

function disclosures(): void {
  if (reduced) return;
  const nativeSupported =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('interpolate-size', 'allow-keywords');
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
            { opacity: 0, transform: 'translateY(-6px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        );
      }
    },
    true,
  );
}

/* ------------------------------------------------------------------ navProgress */

function navProgress(): void {
  if (reduced) return;
  let bar: HTMLElement | null = null;
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement)?.closest<HTMLAnchorElement>('a[href]');
    if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = a.getAttribute('href') ?? '';
    if (
      !href ||
      href.startsWith('#') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('https://wa.me')
    )
      return;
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
        width: '100%',
        zIndex: '999',
        pointerEvents: 'none',
        background: 'linear-gradient(90deg, var(--gold, #9a804f), var(--champagne, #d9c398), var(--emerald, #165335))',
        transformOrigin: 'left center',
        transform: 'scaleX(0.06)',
        opacity: '1',
        transition: 'transform 760ms cubic-bezier(0.16, 1, 0.3, 1)',
      });
      document.body.append(bar);
    }
    requestAnimationFrame(() => {
      if (bar) bar.style.transform = 'scaleX(0.84)';
    });
  });
}

/* ------------------------------------------------------------------ start */

function start(): void {
  headings();
  disclosures();
  navProgress();
  spotlight();
  magnetic();
  counters();
  const sweep = revealOnEnter();
  (window as Window & { __irzanoMotion?: boolean }).__irzanoMotion = true;

  const updates = [sweep, header(), parallax()].filter((u): u is () => void => u !== null);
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
  window.addEventListener('resize', request, { passive: true });
  tick();
}

start();
