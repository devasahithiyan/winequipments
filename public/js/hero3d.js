/* Home banner: the WebGL model of a Win process chiller (chiller3d.js, built from photographs of a real unit).
   One authored motion sequence, driven by scroll on large screens:
   it turns in once when ready, then opens and runs the water and refrigerant flow as the visitor scrolls the banner.
   The poster image is the same pose, so nothing is hidden while it loads. Phones, slow networks, no WebGL
   keep the poster; reduced motion keeps the model but moves it only on scroll or drag. No template literals: the minifier mangles them. */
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
  const big = matchMedia('(min-width: 1024px) and (min-height: 560px)');
  const webgl = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } };
  /* reduced motion still gets the model, but only the visitor moves it (scroll or drag): no turn-in, no sway, no autoplay */
  const can3d = !slowNet && webgl() && !!(HTMLScriptElement.supports && HTMLScriptElement.supports('importmap')) && 'ResizeObserver' in window && 'IntersectionObserver' in window;
  if (!can3d || !big.matches) { hero.classList.add('hx--static'); return; }

  hero.classList.add('hx--scrub');
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const ease = (t) => t * t * (3 - 2 * t);
  const span = (p, a, b) => ease(clamp01((p - a) / (b - a)));
  const HOME = { ry: 35, rx: -14 };
  /* autoplay: while the visitor sits at the top, the chiller opens and runs its cycle by itself, then closes and repeats */
  const PLAY = 15000, HOLD = 2500, BACK = 1800, LOOP = PLAY + HOLD + BACK;
  let view = null, p = 0, intro = reduce ? 1 : 0, introStart = 0, raf = 0, shown = -1, visible = true;
  let autoStart = 0, lastScroll = 0, drag = 0, dragFrom = null;

  const progress = () => {
    const r = scroller.getBoundingClientRect();
    const run = scroller.offsetHeight - innerHeight;
    return run > 0 ? clamp01(-r.top / run) : 0;
  };
  const autoAt = (t) => {
    const k = (t - autoStart) % LOOP;
    if (k < PLAY) return 0.95 * (k / PLAY);
    if (k < PLAY + HOLD) return 0.95;
    return 0.95 * (1 - ease((k - PLAY - HOLD) / BACK));
  };
  const autoOn = (t) => !reduce && view && intro >= 1 && p < 0.02 && t - lastScroll > 2500;
  /* 0-0.18 closed and turning, 0.18-0.36 doors and panels open, 0.40-0.95 the five flow steps */
  const stepAt = (q) => q < 0.18 ? 0 : q < 0.38 ? 1 : Math.min(steps.length - 1, 2 + Math.floor((q - 0.38) / 0.12));
  const showStep = (n) => {
    if (n === shown) return;
    shown = n;
    steps.forEach((li, i) => li.classList.toggle('is-on', i === n));
  };
  const frame = (t) => {
    raf = 0;
    if (view && intro < 1) intro = clamp01((t - introStart) / 2200);
    const auto = autoOn(t);
    if (auto && !autoStart) autoStart = t;
    if (!auto) autoStart = 0;
    const q = auto ? autoAt(t) : p;
    const n = stepAt(q);
    showStep(n);
    hero.classList.toggle('hx--auto', auto);
    if (meter) meter.style.transform = 'scaleX(' + q.toFixed(3) + ')';
    if (view) {
      const target = Number(steps[n].dataset.ry) || HOME.ry;
      const spin = (1 - ease(intro)) * -360;
      const sway = reduce ? 0 : 7 * Math.sin(t / 2600);
      const base = HOME.ry + (target - HOME.ry) * span(q, 0, 0.9);
      const open = span(q, 0.16, 0.36);
      const flow = span(q, 0.38, 0.46);
      const step = n >= 2 ? n - 1 : 1;
      view.set(base + spin + sway + drag, HOME.rx - 6 * span(q, 0.1, 0.4), { open: open, flow: flow, step: Math.min(5, step), zoom: 1, lift: false });
    }
    /* keep drawing while anything moves on its own; with reduced motion, only on scroll and drag */
    if (visible && view && (!reduce || intro < 1)) raf = requestAnimationFrame(frame);
  };
  const request = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', () => { p = progress(); lastScroll = performance.now(); request(); }, { passive: true });
  addEventListener('resize', () => { p = progress(); request(); }, { passive: true });
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) request(); }).observe(stage);
  /* drag to turn it round */
  stage.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; dragFrom = { x: e.clientX, d: drag }; stage.setPointerCapture(e.pointerId); stage.classList.add('is-drag'); });
  stage.addEventListener('pointermove', (e) => { if (!dragFrom) return; drag = dragFrom.d + (e.clientX - dragFrom.x) * 0.45; lastScroll = performance.now(); request(); });
  const end = () => { dragFrom = null; stage.classList.remove('is-drag'); };
  stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  p = progress(); request();

  const start = async () => {
    try {
      const module = await import('/js/chiller3d.js' + ver);
      const lite = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4;
      view = await module.init({ stage: stage, reduce: reduce, hotspots: [], lite: lite, initialView: { ry: HOME.ry, rx: HOME.rx, zoom: 1 }, deferAnimation: false });
      if (!view) return;
      stage.classList.add('is-live');
      if (view.activate) view.activate();
      introStart = performance.now(); if (reduce || p > 0.02) intro = 1;
      request();
    } catch (e) { hero.classList.add('hx--static'); }
  };
  const go = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 300));
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
})();
