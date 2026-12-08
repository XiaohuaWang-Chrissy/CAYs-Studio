/**
 * Motion toolkit for the studio site.
 *
 * Everything that follows the scroll position runs off ONE
 * requestAnimationFrame loop (the "ticker"), so each frame reads the scroll
 * position once and every subscriber reacts to the same value.
 *
 * Scrolling itself stays native: the browser scrolls on its own compositor
 * thread, so the page keeps gliding even when the main thread is busy
 * (decoding video, loading images). JavaScript scroll smoothing would run on
 * the main thread and stutter exactly then.
 *
 * Per frame we only change `transform`, `opacity` and CSS custom properties
 * that feed them, because browsers can animate those without re-laying-out
 * the page.
 *
 * Svelte actions in this file (use:reveal, use:marquee, …) are safe to use in
 * prerendered pages: they only run in the browser.
 */

// ---------- Pure math (unit-tested in src/tests/Studio.test.js) ----------

export const clamp = (value, min = 0, max = 1) =>
  Math.min(max, Math.max(min, value));

/** Linear interpolation: `t = 0` gives `from`, `t = 1` gives `to`. */
export const mix = (from, to, t) => from + (to - from) * t;

/** Re-map `p` so it runs 0→1 between `start` and `end`, clamped. */
export const rangeProgress = (p, start, end) =>
  clamp((p - start) / (end - start));

export const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

export const easeInOutExpo = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5 ? 2 ** (20 * t - 10) / 2 : (2 - 2 ** (-20 * t + 10)) / 2;
};

/**
 * 0→1 while a section taller than its sticky child scrolls past it.
 * `top` and `height` describe the section, `stage` is the sticky child's height.
 */
export function pinProgress(top, height, stage) {
  const distance = height - stage;
  if (distance <= 0) return top < 0 ? 1 : 0;
  return clamp(-top / distance);
}

/**
 * 0 when the element's top edge sits at `start` (a fraction of the viewport
 * height, 1 = bottom of the screen), 1 when its bottom edge reaches `end`.
 */
export function travelProgress(top, height, viewport, start = 1, end = 0) {
  const from = viewport * start;
  const to = viewport * end - height;
  if (from === to) return top <= to ? 1 : 0;
  return clamp((from - top) / (from - to));
}

// ---------- Environment ----------

const isBrowser = typeof window !== 'undefined';

export const prefersReducedMotion = () =>
  isBrowser && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True for a mouse or trackpad, false for touch screens. */
export const hasFinePointer = () =>
  isBrowser && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

// ---------- The ticker ----------

const frameSubscribers = new Set();
const resizeSubscribers = new Set();

/** Shared, read-only view of the scroll state, handed to every subscriber. */
const view = { y: 0, velocity: 0, width: 0, height: 0, changed: true };

let rafId = 0;
let running = false;
let lastY = null;
let forceUpdate = true;
let measureQueued = false;

function loop(time) {
  rafId = requestAnimationFrame(loop);
  if (glide) stepGlide(time);

  const y = window.scrollY;
  view.velocity = lastY === null ? 0 : y - lastY;
  view.changed = forceUpdate || y !== lastY;
  view.y = y;
  lastY = y;
  forceUpdate = false;

  for (const fn of frameSubscribers) fn(view, time);
}

function measure() {
  measureQueued = false;
  view.width = window.innerWidth;
  view.height = window.innerHeight;
  for (const fn of resizeSubscribers) fn(view);
  forceUpdate = true;
}

/** Re-measure layout on the next frame (after a resize, a language switch…). */
export function refreshMotion() {
  if (!isBrowser || measureQueued) return;
  measureQueued = true;
  requestAnimationFrame(measure);
}

/** Run `fn(view, time)` on every frame. Returns an unsubscribe function. */
export function onFrame(fn) {
  frameSubscribers.add(fn);
  return () => frameSubscribers.delete(fn);
}

/** Run `fn(view)` whenever the layout needs measuring again. */
export function onResize(fn) {
  resizeSubscribers.add(fn);
  return () => resizeSubscribers.delete(fn);
}

/** Start the ticker. Returns a cleanup function. */
export function startMotion() {
  if (!isBrowser || running) return () => {};
  running = true;

  measure();
  window.addEventListener('resize', refreshMotion);
  // Web fonts change line lengths, so measure again once they have loaded.
  document.fonts?.ready.then(refreshMotion);
  rafId = requestAnimationFrame(loop);

  return () => {
    running = false;
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', refreshMotion);
    endGlide();
    lastY = null;
  };
}

// ---------- Programmatic scrolling ----------

// The browser's own `behavior: 'smooth'` is brisk and gets faster the
// further it goes. Nav links instead glide on the ticker with a slow start
// and a soft landing, and any wheel, touch or key input hands control
// straight back to the visitor.
let glide = null;
const interruptions = ['wheel', 'touchstart', 'keydown', 'pointerdown'];

function stepGlide(time) {
  glide.start ??= time;
  const t = clamp((time - glide.start) / glide.duration);
  const y = mix(glide.from, glide.to, easeInOutExpo(t));
  window.scrollTo({ top: y, behavior: 'instant' });
  if (t >= 1) endGlide();
}

function endGlide() {
  if (!glide) return;
  glide = null;
  for (const type of interruptions) {
    window.removeEventListener(type, endGlide);
  }
  // Give `scroll-behavior: smooth` (src/app.scss) back to anchor links
  document.documentElement.style.scrollBehavior = '';
}

/**
 * Glide to an element (or a y position). Longer trips take a little longer,
 * so a jump from the top to the contact form still feels calm.
 */
export function scrollToTarget(target, { offset = 0 } = {}) {
  if (!isBrowser) return;
  endGlide();
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const top =
    typeof target === 'number'
      ? target
      : target.getBoundingClientRect().top + window.scrollY + offset;
  const to = clamp(top, 0, Math.max(0, max));
  const from = window.scrollY;
  const distance = Math.abs(to - from);
  if (distance < 1) return;

  if (!running || prefersReducedMotion()) {
    window.scrollTo({ top: to, behavior: 'instant' });
    return;
  }
  glide = {
    from,
    to,
    start: null,
    duration: clamp(900 + distance / 5, 1000, 2200),
  };
  // Every step must land instantly, not start a smooth scroll of its own
  document.documentElement.style.scrollBehavior = 'auto';
  for (const type of interruptions) {
    window.addEventListener(type, endGlide, { passive: true });
  }
}

/** Freeze page scrolling (while a dialog or the mobile menu is open). */
export function setScrollLocked(locked) {
  if (!isBrowser) return;
  if (locked) endGlide();
  document.documentElement.classList.toggle('scroll-locked', locked);
}

// ---------- Svelte actions ----------

/**
 * Fade-and-rise entrance (styles: `.reveal` in src/app.scss). Adds `is-in`
 * the first time the element scrolls into view. Stagger siblings with an
 * inline `--reveal-delay`. Don't combine with a dynamic `class="…{x}"`
 * attribute on the same element: Svelte would overwrite these classes.
 */
export function reveal(node) {
  node.classList.add('reveal');
  if (!('IntersectionObserver' in window)) {
    node.classList.add('is-in');
    return {};
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        node.classList.add('is-in');
        io.disconnect();
      }
    },
    { rootMargin: '0px 0px -8% 0px' }
  );
  io.observe(node);
  return { destroy: () => io.disconnect() };
}

/** Writes how far the element has travelled through the viewport to `--p`. */
export function scrollProgress(
  node,
  { start = 1, end = 0, name = '--p' } = {}
) {
  let last = '';
  const off = onFrame((v) => {
    if (!v.changed) return;
    const rect = node.getBoundingClientRect();
    const value = travelProgress(
      rect.top,
      rect.height,
      v.height,
      start,
      end
    ).toFixed(4);
    if (value !== last) {
      node.style.setProperty(name, value);
      last = value;
    }
  });
  return { destroy: off };
}

/** Counts a number up from zero the first time it becomes visible. */
export function countUp(node, { value, duration = 1800 }) {
  const text = node.firstChild;
  if (!text || text.nodeType !== Node.TEXT_NODE || prefersReducedMotion()) {
    return {};
  }
  let raf = 0;
  text.nodeValue = '0';
  const io = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const startTime = performance.now();
      const step = (now) => {
        const t = clamp((now - startTime) / duration);
        text.nodeValue = String(Math.round(value * easeOutExpo(t)));
        if (t < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },
    { threshold: 0.6 }
  );
  io.observe(node);
  return {
    destroy() {
      io.disconnect();
      cancelAnimationFrame(raf);
    },
  };
}

/**
 * Endless horizontal strip. The element's first child is the track; it must
 * hold `copies` identical sets of items. Scrolling the page pushes the strip
 * along, so it reacts to the visitor instead of drifting on its own.
 */
export function marquee(node, { speed = 36, direction = -1, copies = 3 } = {}) {
  if (prefersReducedMotion()) return {};
  const track = node.firstElementChild;
  let width = 0;
  let x = 0;
  let visible = false;
  let last = 0;

  // Mobile browsers fire `resize` when the address bar slides away, so only
  // restart the strip when its width really changed.
  const measureTrack = () => {
    const next = track.scrollWidth / copies;
    if (next === width) return;
    width = next;
    x = -width / 2;
  };
  measureTrack();
  const offResize = onResize(measureTrack);

  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
  });
  io.observe(node);

  const offFrame = onFrame((v, time) => {
    if (!visible || !width) return;
    const dt = last ? Math.min((time - last) / 1000, 0.05) : 0;
    last = time;
    x += direction * (speed * dt + v.velocity * 0.3);
    if (x <= -width) x += width;
    if (x > 0) x -= width;
    track.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
  });

  return {
    destroy() {
      offResize();
      offFrame();
      io.disconnect();
    },
  };
}

/**
 * Turns the element into a cursor companion: it trails the pointer and,
 * over anything with a `data-cursor="Label"` attribute, grows into a badge
 * showing that label. Mouse and trackpad only.
 */
export function cursorFollower(node) {
  if (!hasFinePointer()) return {};
  const label = node.querySelector('[data-cursor-label]');
  let targetX = -200;
  let targetY = -200;
  let x = targetX;
  let y = targetY;
  let active = null;

  const setActive = (element) => {
    if (element === active) return;
    active = element;
    node.classList.toggle('is-active', !!element);
    if (element && label) label.textContent = element.dataset.cursor;
  };
  const move = (event) => {
    targetX = event.clientX;
    targetY = event.clientY;
    node.classList.add('is-visible');
    setActive(event.target.closest?.('[data-cursor]') ?? null);
  };
  const hide = () => {
    node.classList.remove('is-visible');
    setActive(null);
  };

  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', hide);

  let lastProbe = 0;
  let probePending = false;
  const offFrame = onFrame((v, time) => {
    // The page can scroll under a still pointer, so check what is beneath
    // it, a few times a second (and once more after the scroll stops):
    // hit-testing every frame would make the browser lay out the page
    // early, in the middle of the frame.
    if (v.changed) probePending = true;
    if (
      probePending &&
      time - lastProbe > 120 &&
      node.classList.contains('is-visible')
    ) {
      probePending = false;
      lastProbe = time;
      const under = document.elementFromPoint(targetX, targetY);
      setActive(under?.closest('[data-cursor]') ?? null);
    }
    const dx = targetX - x;
    const dy = targetY - y;
    if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) return; // at rest
    x += dx * 0.22;
    y += dy * 0.22;
    node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  });

  return {
    destroy() {
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', hide);
      offFrame();
    },
  };
}
