/* Home banner: the WebGL model of a Win process chiller (chiller3d.js, built from photographs of a real unit).
   One authored motion sequence, driven by scroll on large screens:
   it turns in once when ready, then opens and runs the water and refrigerant flow as the visitor scrolls the banner.
   The poster image is the same pose, so nothing is hidden while it loads. Phones, slow networks, no WebGL
   and reduced motion keep the poster and the captions as a plain list. No template literals: the minifier mangles them. */
(() => {
  const hero = document.querySelector('[data-hero3d]');
  if (!hero) return;
  const stage = hero.querySelector('[data-hero3d-stage]');
  const scroller = hero.querySelector('[data-hero3d-scroll]');
  const steps = Array.from(hero.querySelectorAll('[data-hx-step]'));
  const meter = hero.querySelector('[data-hx-meter]');
  const ver = (document.currentScript && new URL(document.currentScript.src).search) || '';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('static');
  const conn = navigator.connection || {};
  const slowNet = !!conn.saveData || /(^|-)2g|3g/.test(conn.effectiveType || '');
  const big = matchMedia('(min-width: 1024px) and (min-height: 620px)');
  const webgl = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } };
  const can3d = !reduce && !slowNet && webgl() && !!(HTMLScriptElement.supports && HTMLScriptElement.supports('importmap')) && 'ResizeObserver' in window && 'IntersectionObserver' in window;
  if (!can3d || !big.matches) { hero.classList.add('hx--static'); return; }

  hero.classList.add('hx--scrub');
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const ease = (t) => t * t * (3 - 2 * t);
  const span = (p, a, b) => ease(clamp01((p - a) / (b - a)));
  const HOME = { ry: 35, rx: -14 };
  let view = null, p = 0, intro = 1, spinFrom = 0, introStart = 0, raf = 0, shown = -1;

  /* scroll progress through the pinned banner, 0 at the top, 1 when it is about to leave */
  const progress = () => {
    const r = scroller.getBoundingClientRect();
    const run = scroller.offsetHeight - innerHeight;
    return run > 0 ? clamp01(-r.top / run) : 0;
  };
  /* 0-0.18 closed and turning, 0.18-0.36 doors and panels open, 0.40-0.95 the five flow steps */
  const stepAt = (q) => q < 0.18 ? 0 : q < 0.38 ? 1 : Math.min(steps.length - 1, 2 + Math.floor((q - 0.38) / 0.12));
  const showStep = (n) => {
    if (n === shown) return;
    shown = n;
    steps.forEach((li, i) => li.classList.toggle('is-on', i === n));
  };
  const frame = (t) => {
    raf = 0;
    if (intro < 1) { intro = clamp01((t - introStart) / 2200); if (intro < 1) raf = requestAnimationFrame(frame); }
    const q = p;
    const n = stepAt(q);
    showStep(n);
    if (meter) meter.style.transform = 'scaleX(' + q.toFixed(3) + ')';
    if (!view) return;
    const target = Number(steps[n].dataset.ry) || HOME.ry;
    /* the turn-in: one full revolution that settles on the poster pose */
    const spin = (1 - ease(intro)) * -360;
    const base = HOME.ry + (target - HOME.ry) * span(q, 0, 0.9);
    const open = span(q, 0.16, 0.36);
    const flow = span(q, 0.38, 0.46);
    const step = n >= 2 ? n - 1 : 1;
    view.set(base + spin, HOME.rx - 6 * span(q, 0.1, 0.4), { open: open, flow: flow, step: Math.min(5, step), zoom: 1, lift: false });
  };
  const request = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', () => { p = progress(); request(); }, { passive: true });
  addEventListener('resize', () => { p = progress(); request(); }, { passive: true });
  p = progress(); request();

  const start = async () => {
    try {
      const module = await import('/js/chiller3d.js' + ver);
      const lite = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4;
      view = await module.init({ stage: stage, reduce: false, hotspots: [], lite: lite, initialView: { ry: HOME.ry, rx: HOME.rx, zoom: 1 }, deferAnimation: false });
      if (!view) return;
      stage.classList.add('is-live');
      if (view.activate) view.activate();
      introStart = performance.now(); intro = p > 0.02 ? 1 : 0;
      request();
    } catch (e) { hero.classList.add('hx--static'); }
  };
  const go = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 300));
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
})();
