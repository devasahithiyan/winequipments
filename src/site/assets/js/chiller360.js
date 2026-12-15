/* Chiller viewer (partials/chiller360.html): a matching still is the poster; when the viewer comes near, the WebGL model
   (chiller3d.js) loads and this script drives it.
   Views: Closed, Open, Exploded and How it works (four steps along the water and refrigerant circuits).
   Drag / keys / buttons rotate, zoom by buttons, pinch or ctrl+wheel, the parts list turns the model to each part and
   can isolate it; on large screens scrolling through the section opens the unit. */
(() => {
  const ver = (document.currentScript && new URL(document.currentScript.src).search) || '';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('static');
  const hasIO = 'IntersectionObserver' in window;
  const c3 = $('[data-c3]');
  if (!c3) return;

  const section = c3.closest('.c3'), scroller = $('[data-c3-scroll]', section), grid = $('.c3__grid', section);
  const stage = $('[data-c3-stage]', c3), deg = $('[data-c3-deg]', c3);
  const playBtn = $('[data-c3-play]', c3), isoBtn = $('[data-c3-isolate]', c3);
  const modeBtns = $$('[data-c3-mode]', c3);
  const flowBox = $('[data-c3-flow]', c3), steps = $$('[data-c3-step]', c3), stepNow = $('[data-c3-stepnow]', c3);
  const parts = $$('[data-part]', section), hotspots = $$('.c3__hs', stage);
  /* the section configures the viewer: data-c3-module (renderer), data-c3-home / -open-view / -exploded-view ("ry,rx"),
     data-c3-click (never load until asked). Without them this is the process chiller. */
  const cfg = section.dataset || {};
  const viewAt = (v, d) => { const a = String(v || '').split(',').map(Number); return a.length === 2 && a.every(Number.isFinite) ? { ry: a[0], rx: a[1] } : d; };
  const MODULE = cfg.c3Module || '/js/chiller3d.js';
  const HOME = viewAt(cfg.c3Home, { ry: 35, rx: -14 }), OPEN_VIEW = viewAt(cfg.c3OpenView, { ry: 24, rx: -16 }), EXPLODED_VIEW = viewAt(cfg.c3ExplodedView, { ry: 32, rx: -18 });
  let ry = HOME.ry, rx = HOME.rx, vel = 0, anim = null, playing = false, inView = false, last = 0, view3d = null;
  let mode = 'closed', scrollP = 0, zoom = 1, isolate = false, selected = 1, step = 1, stepTimer = 0;
  const val = { open: 0, explode: 0, flow: 0, focus: 0 };       /* tweened */
  const tweens = {};
  let state = 'poster', attempt = 0, controller = null, scrollBaseline = 0;

  const openNow = () => Math.max(val.open, mode === 'closed' || mode === 'open' ? scrollP : 0);
  const render = () => {
    deg.textContent = String(Math.round(((ry % 360) + 360) % 360)).padStart(3, '0') + '°';
    if (sepInput && mode === 'exploded') {
      const pct = Math.round(val.explode * 100);
      sepInput.value = String(pct);
      const word = pct === 0 ? 'Fully assembled' : pct === 100 ? 'Fully separated' : pct + '% separated';
      sepInput.setAttribute('aria-valuetext', word); if (sepOut) sepOut.textContent = word;
    }
    if (view3d && state === 'ready') view3d.set(ry, rx, { open: openNow(), explode: val.explode, flow: val.flow, step, zoom, focus: val.focus, lift: !cardBelow(), inset: mode === 'flow' && !cardBelow() ? flowInset : 0, isolate: isolate ? selected : 0 });
  };
  const setPlaying = (on) => {
    playing = on && !reduce && !!view3d && state === 'ready';
    playBtn.setAttribute('aria-pressed', String(playing));
    playBtn.title = playing ? 'Stop turning the model' : 'Keep the model turning slowly';   /* the label stays; the dark fill and pause icon show it is on */
  };
  const tweenTo = (tRy, tRx = rx) => {
    cancelAnimationFrame(anim);
    vel = 0;
    const d = ((tRy - ry) % 360 + 540) % 360 - 180; // shortest way round
    const from = { ry, rx }, to = { ry: ry + d, rx: tRx };
    if (reduce) { ry = to.ry; rx = to.rx; return render(); }
    const t0 = performance.now(), dur = 800;
    const stepFn = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      ry = from.ry + (to.ry - from.ry) * e;
      rx = from.rx + (to.rx - from.rx) * e;
      render();
      if (k < 1) anim = requestAnimationFrame(stepFn);
    };
    anim = requestAnimationFrame(stepFn);
  };
  const touched = () => { stage.classList.add('is-touched'); setPlaying(false); };

  /* tween one of open / explode / flow; resolves when done so modes can chain (open first, then explode) */
  const tweenVal = (key, to, dur) => new Promise((resolve) => {
    cancelAnimationFrame(tweens[key]);
    const from = val[key];
    if (reduce || from === to) { val[key] = to; render(); return resolve(); }
    const t0 = performance.now(), d = dur * Math.abs(to - from);
    const stepFn = (t) => {
      const k = Math.min(1, (t - t0) / d);
      val[key] = from + (to - from) * (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
      render();
      if (k < 1) tweens[key] = requestAnimationFrame(stepFn); else resolve();
    };
    tweens[key] = requestAnimationFrame(stepFn);
  });

  /* a close-up: eases the zoom and the height the camera looks at (a part's centre) together */
  let zoomAnim = 0;
  const tweenView = (toZoom, toFocus, dur = 700) => {
    cancelAnimationFrame(zoomAnim);
    const z0 = zoom, f0 = val.focus;
    if (reduce || (z0 === toZoom && f0 === toFocus)) { zoom = toZoom; val.focus = toFocus; return render(); }
    const t0 = performance.now();
    const stepFn = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      zoom = z0 + (toZoom - z0) * e; val.focus = f0 + (toFocus - f0) * e;
      render();
      if (k < 1) zoomAnim = requestAnimationFrame(stepFn);
    };
    zoomAnim = requestAnimationFrame(stepFn);
  };

  /* ---------- view modes ---------- */
  const sepBox = $('[data-c3-sep]', c3), sepInput = $('[data-c3-sep-input]', c3), sepOut = $('[data-c3-sep-out]', c3);
  const explodeNeedsOpen = (section.dataset || {}).c3ExplodedOpen !== '0';   /* the chiller must open its panels first; the dryer separates from closed */
  const flowFoot = $('[data-c3-flow-foot]', c3);
  const cardBelow = () => (section.dataset || {}).c3CardBelow !== undefined && matchMedia('(max-width: 639px)').matches;   /* phones: the caption card sits under the model, not over it */
  let flowInset = 0;   /* height of the how-it-works card over the stage, so the model can be framed above it */
  let modeRun = 0;
  const syncModeUI = () => {
    const shown = (mode === 'closed' || mode === 'open') ? (openNow() > 0.5 ? 'open' : 'closed') : mode;
    modeBtns.forEach((b) => { const on = b.dataset.c3Mode === shown; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
    stage.classList.toggle('is-open', openNow() > 0.5);
    flowBox.hidden = mode !== 'flow';
    if (flowFoot) flowFoot.hidden = mode !== 'flow';
    stage.classList.toggle('is-flow', mode === 'flow');
    if (sepBox) sepBox.hidden = mode !== 'exploded';
  };
  const setMode = async (next) => {
    if (!view3d || state !== 'ready') return;
    const run = ++modeRun;
    mode = next; touched(); syncModeUI();
    setAuto(false);
    if (next !== 'flow') tweenView(1, 0);
    if (next === 'closed') {
      await Promise.all([tweenVal('explode', 0, 900), tweenVal('flow', 0, 500)]);
      if (run !== modeRun) return;
      scrollP = 0; tweenTo(HOME.ry, HOME.rx); await tweenVal('open', 0, 1500);
    } else if (next === 'open') {
      await Promise.all([tweenVal('explode', 0, 900), tweenVal('flow', 0, 500)]);
      if (run !== modeRun) return;
      tweenTo(OPEN_VIEW.ry, OPEN_VIEW.rx); await tweenVal('open', 1, 1500);
    } else if (next === 'exploded') {
      await tweenVal('flow', 0, 500);
      if (run !== modeRun) return;
      tweenTo(EXPLODED_VIEW.ry, EXPLODED_VIEW.rx);
      await tweenVal('open', explodeNeedsOpen ? 1 : 0, explodeNeedsOpen ? 1300 : 600);
      if (run !== modeRun) return;
      await tweenVal('explode', 1, 1300);
    } else if (next === 'flow') {
      await tweenVal('explode', 0, 900);
      if (run !== modeRun) return;
      await tweenVal('open', 1, 1300);
      if (run !== modeRun) return;
      showStep(1);
      await tweenVal('flow', 1, 700);
      if (run !== modeRun) return;
      setAuto(true);
    }
    syncModeUI();
  };
  modeBtns.forEach((b, i) => {
    b.addEventListener('click', () => setMode(b.dataset.c3Mode));
    b.addEventListener('keydown', (e) => {   /* radio group: arrows move the selection */
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const n = modeBtns[(i + (e.key === 'ArrowRight' ? 1 : modeBtns.length - 1)) % modeBtns.length];
      n.focus(); setMode(n.dataset.c3Mode);
    });
  });

  /* ---------- how it works: four steps; the camera turns to each ---------- */
  const dots = $$('[data-c3-dot]', c3), autoBtn = $('[data-c3-auto]', c3), chipA = $('[data-c3-chip-a]', c3), chipB = $('[data-c3-chip-b]', c3);
  let auto = false;
  const setAuto = (on) => {   /* auto-advance through the steps; the button pauses and resumes it */
    clearInterval(stepTimer);
    auto = !!on && !reduce;
    if (auto) stepTimer = setInterval(() => showStep(step % steps.length + 1), 5600);
    if (autoBtn) { autoBtn.setAttribute('aria-pressed', String(auto)); autoBtn.setAttribute('aria-label', auto ? 'Pause the steps' : 'Play the steps'); }
  };
  const showStep = (n) => {
    step = n;
    steps.forEach((li) => { li.hidden = li.dataset.c3Step !== String(n); });
    stepNow.textContent = String(n);
    dots.forEach((d, i) => { d.setAttribute('aria-current', String(i + 1 === n)); d.classList.toggle('is-on', i + 1 === n); d.classList.toggle('is-done', i + 1 < n); });
    requestAnimationFrame(() => { const h = flowBox.offsetHeight; stage.style.setProperty?.('--flow-h', (h + 16) + 'px'); const was = flowInset; flowInset = h + 14; if (was !== flowInset) render(); });   /* room for the card: under the stage on phones, framed above it elsewhere */
    const li = steps[n - 1];
    if (li) {
      tweenTo(Number(li.dataset.ry), Number(li.dataset.rx));
      if (li.dataset.zoom !== undefined || li.dataset.focus !== undefined) tweenView(Number(li.dataset.zoom) || 1, Number(li.dataset.focus) || 0);
      if (chipA) { chipA.textContent = li.dataset.a || ''; chipA.dataset.state = li.dataset.as || String(li.dataset.a || '').toLowerCase().replace(/[^a-z]/g, ''); }
      if (chipB) { chipB.textContent = li.dataset.b || ''; chipB.dataset.state = li.dataset.bs || String(li.dataset.b || '').toLowerCase().replace(/[^a-z]/g, ''); }
    }
    render();
  };
  dots.forEach((d, i) => d.addEventListener('click', () => { setAuto(false); showStep(i + 1); }));
  if (autoBtn) autoBtn.addEventListener('click', () => setAuto(!auto));
  $$('[data-c3-stepgo]', c3).forEach((b) => b.addEventListener('click', () => {
    setAuto(false);   /* manual stepping pauses the auto-advance; the play button resumes it */
    const d = Number(b.dataset.c3Stepgo);
    showStep(((step - 1 + d + steps.length) % steps.length) + 1);
  }));

  /* ---------- large screens: the viewer pins while you scroll through the section, and the scroll opens the unit ---------- */
  const scrubMQ = matchMedia('(min-width: 1024px) and (min-height: 720px) and (hover: hover) and (prefers-reduced-motion: no-preference)');
  /* the pinned scroll-scrub made the page feel stuck, so it is off unless a page asks for it with data-c3-scrub */
  const scrubbing = () => can3d && scrubMQ.matches && section.hasAttribute('data-c3-scrub') && !location.search.includes('static');
  let oriented = false;
  const scrollPosition = () => {
    const r = scroller.getBoundingClientRect(), top = parseFloat(getComputedStyle(grid).top) || 0;
    const run = scroller.offsetHeight - grid.offsetHeight;
    return run > 0 ? Math.min(1, Math.max(0, (top - r.top) / (run * 0.75))) : 0;
  };
  const onScroll = () => {
    if (state !== 'ready' || !section.classList.contains('is-scrub') || (mode !== 'closed' && mode !== 'open')) return;
    const raw = scrollPosition();
    if (raw === 0) scrollBaseline = 0;
    const p = scrollBaseline >= 1 ? 0 : Math.max(0, (raw - scrollBaseline) / (1 - scrollBaseline));
    if (p === scrollP) return;
    const was = openNow();
    scrollP = p;
    const now = openNow();
    if (was < 0.02 && now >= 0.02 && !oriented) { oriented = true; setPlaying(false); tweenTo(OPEN_VIEW.ry, OPEN_VIEW.rx); }
    else if (now < 0.02) oriented = false;
    syncModeUI(); render();
  };
  const layout = () => {
    const on = scrubbing();
    section.classList.toggle('is-scrub', on);
    scroller.style.height = on ? (grid.offsetHeight + Math.round(innerHeight * 0.9)) + 'px' : '';
    if (on) onScroll(); else if (scrollP) { scrollP = 0; syncModeUI(); render(); }
  };
  let scrollTick = false;
  addEventListener('scroll', () => { if (!scrollTick) { scrollTick = true; requestAnimationFrame(() => { scrollTick = false; onScroll(); }); } }, { passive: true });
  addEventListener('resize', layout);
  scrubMQ.addEventListener('change', layout);

  /* ---------- auto-rotate + inertia ---------- */
  const loop = (t) => {
    const dt = Math.min(50, t - (last || t));
    last = t;
    if (view3d && !dragging && Math.abs(vel) > 0.01) { ry += vel * dt; vel *= 0.92; render(); }
    else if (view3d && !dragging && playing && inView && !document.hidden) { ry += 0.012 * dt; render(); }
    requestAnimationFrame(loop);
  };

  /* ---------- drag (one finger / mouse) and pinch (two fingers) ---------- */
  let dragging = false, sx = 0, sy = 0, px = 0, pt = 0, axis = null;
  const pointers = new Map();
  let pinch0 = 0, zoom0 = 1;
  const setZoom = (z) => { zoom = Math.max(0.65, Math.min(1.25, z)); render(); };
  stage.addEventListener('pointerdown', (e) => {
    if (!view3d || state !== 'ready' || e.target.closest('.c3__hs, .c3__flow, .c3__load')) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {   /* second finger: switch from turning to pinch-zoom */
      dragging = false;
      const [a, b] = Array.from(pointers.values());
      pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoom;
      return;
    }
    if (e.button !== 0) return;
    dragging = true; axis = e.pointerType === 'mouse' ? 'x' : null;
    sx = px = e.clientX; sy = e.clientY; pt = performance.now(); vel = 0;
    cancelAnimationFrame(anim);
  });
  window.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && pinch0) {
      const [a, b] = Array.from(pointers.values());
      setZoom(zoom0 * pinch0 / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)));
      return;
    }
    if (!dragging) return;
    if (!axis) {
      if (Math.abs(e.clientX - sx) > 6 && Math.abs(e.clientX - sx) > Math.abs(e.clientY - sy)) { axis = 'x'; stage.setPointerCapture?.(e.pointerId); }
      else if (Math.abs(e.clientY - sy) > 6) { dragging = false; return; }
      else return;
    }
    const now = performance.now(), dx = e.clientX - px;
    ry += dx * 0.45;
    if (e.pointerType === 'mouse') rx = Math.max(-40, Math.min(-4, rx - e.movementY * 0.25));
    vel = (dx * 0.27) / Math.max(1, now - pt);
    px = e.clientX; pt = now;
    touched();
    render();
  });
  const end = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch0 = 0;
    if (dragging && performance.now() - pt > 80) vel = 0;
    dragging = false;
  };
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  /* wheel zooms only with ctrl/cmd held (pinch on a trackpad), so page scrolling is never taken over */
  stage.addEventListener('wheel', (e) => {
    if (!view3d || state !== 'ready' || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    setZoom(zoom * (1 + Math.max(-0.2, Math.min(0.2, e.deltaY * 0.0015))));
  }, { passive: false });

  stage.addEventListener('keydown', (e) => {
    if (!view3d || state !== 'ready') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); touched(); tweenTo(ry + (e.key === 'ArrowRight' ? 30 : -30)); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(zoom - 0.1); }
    else if (e.key === '-') { e.preventDefault(); setZoom(zoom + 0.1); }
  });
  $$('[data-c3-rot]', c3).forEach((b) => b.addEventListener('click', () => { touched(); tweenTo(ry + Number(b.dataset.c3Rot)); }));
  $$('[data-c3-zoom]', c3).forEach((b) => b.addEventListener('click', () => setZoom(zoom + Number(b.dataset.c3Zoom))));
  if (sepInput) sepInput.addEventListener('input', () => {   /* drag the parts apart or back together by hand */
    cancelAnimationFrame(tweens.explode); modeRun++;
    val.explode = Math.max(0, Math.min(1, Number(sepInput.value) / 100));
    touched(); render();
  });
  $('[data-c3-reset]', c3).addEventListener('click', () => {
    touched(); tweenView(1, 0);
    const v = mode === 'exploded' ? EXPLODED_VIEW : (openNow() > 0.5 ? OPEN_VIEW : HOME);
    tweenTo(v.ry, v.rx);
  });
  playBtn.addEventListener('click', () => { setPlaying(!playing); if (playing) stage.classList.remove('is-touched'); });
  isoBtn.addEventListener('click', () => {
    isolate = !isolate;
    isoBtn.setAttribute('aria-pressed', String(isolate));
    render();
  });

  /* ---------- parts list <-> hotspots: picking a part turns the model to it (and isolates it when that is on) ---------- */
  const select = (n, turn) => {
    selected = Number(n);
    parts.forEach((b) => {
      const on = b.dataset.part === String(n);
      b.setAttribute('aria-expanded', String(on));
      b.parentElement.classList.toggle('is-active', on);
      if (on) isoBtn.title = 'Show only ' + (b.dataset.name || 'this part') + ' and fade the rest';
      if (on && turn && state === 'ready' && view3d && mode !== 'flow') {
        touched(); tweenTo(Number(b.dataset.ry), Number(b.dataset.rx));
        if (b.dataset.zoom !== undefined || b.dataset.focus !== undefined) tweenView(Number(b.dataset.zoom) || 1, Number(b.dataset.focus) || 0);
      }
    });
    hotspots.forEach((h) => h.classList.toggle('is-active', h.dataset.hs === String(n)));
    render();
  };
  parts.forEach((b) => b.addEventListener('click', () => select(b.dataset.part, true)));
  select(1, false);

  if (hasIO) new IntersectionObserver((en) => { inView = en[0].isIntersecting; }, { threshold: 0.2 }).observe(stage);
  else inView = true;

  /* ---------- poster -> loading -> revealing -> ready, with recoverable failures ---------- */
  const webgl = () => {
    try {
      const c = document.createElement('canvas'), gl = c.getContext('webgl2');
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return !!gl;
    } catch (_) { return false; }
  };
  const conn = navigator.connection || {};
  const slowNet = !!conn.saveData || /(^|-)2g|3g/.test(conn.effectiveType || '');
  const weakDevice = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const handheld = matchMedia('(max-width: 1023px), (hover: none)').matches;
  const lite = weakDevice || slowNet || matchMedia('(max-width: 767px)').matches;
  const autoLoad = cfg.c3Click === undefined && !slowNet && !weakDevice && !handheld;
  const can3d = webgl() && !!HTMLScriptElement.supports?.('importmap') && hasIO && 'ResizeObserver' in window;
  const loadBtn = $('[data-c3-load]', stage), loadLabel = $('[data-c3-load-label]', stage);
  const status = $('[data-c3-status]', c3), statusText = $('[data-c3-status-text]', c3);
  const toolbar = $('[data-c3-toolbar]', c3);
  const poster = $(lite ? '[data-c3-poster="lite"]' : '[data-c3-poster="standard"]', stage);
  const posterImg = $('img', poster);
  stage.classList.toggle('is-lite', lite);
  const setState = (next) => {
    state = next;
    section.dataset.c3State = next;
    const busy = next === 'loading' || next === 'revealing';
    stage.setAttribute('aria-busy', String(busy));
    toolbar.inert = next !== 'ready';
    stage.classList.toggle('is-revealing', next === 'revealing');
    stage.classList.toggle('is-3d', next === 'ready');
    section.classList.toggle('has-3d', next === 'ready');
    /* the button stays through the reveal and fades with the poster (CSS), then goes */
    loadBtn.hidden = next === 'ready' || next === 'unavailable' || (next === 'poster' && autoLoad);
    loadBtn.disabled = busy;
    loadLabel.textContent = next === 'error' ? 'Retry' : next === 'loading' ? 'Loading 3D…' : 'View in 3D';
  };
  const reset = () => {
    setPlaying(false); setAuto(false); cancelAnimationFrame(anim);
    Object.values(tweens).forEach(cancelAnimationFrame);
    modeRun++; pointers.clear(); dragging = false; vel = 0;
    ry = HOME.ry; rx = HOME.rx; zoom = 1; mode = 'closed'; scrollP = 0; isolate = false;
    val.open = val.explode = val.flow = val.focus = 0; cancelAnimationFrame(zoomAnim);
    isoBtn.setAttribute('aria-pressed', 'false');
    stage.classList.remove('is-touched');
    oriented = false; syncModeUI();
  };
  const fail = (id) => {
    if (id !== attempt) return;
    attempt++; controller?.abort(); controller = null;
    view3d?.destroy(); view3d = null;
    reset(); setState('error');
    status.hidden = false; statusText.textContent = 'Couldn’t load the 3D view';
  };
  const paint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const decodePoster = async () => {
    posterImg.loading = 'eager';
    try { await posterImg.decode(); } catch (_) { /* a failed poster must not prevent a usable live view */ }
  };
  const upgrade = async () => {
    if (!can3d || state === 'loading' || state === 'revealing' || state === 'ready') return;
    const id = ++attempt;
    controller = new AbortController();
    reset(); setState('loading'); status.hidden = true;
    let phase = 'Loading 3D…';
    const delay = setTimeout(() => {
      if (id === attempt && state === 'loading') { status.hidden = false; statusText.textContent = phase; }
    }, 200);
    const deadline = setTimeout(() => fail(id), 30000);
    try {
      /* Browsers cache failed module loads. A retry needs a fresh module URL. */
      const retry = id > 1 ? (ver ? '&' : '?') + 'retry=' + id : '';
      const module = await import(MODULE + ver + retry);
      if (id !== attempt) return;
      const v = await module.init({
        stage, reduce, hotspots, lite, signal: controller.signal,
        initialView: HOME, deferAnimation: true,
        onPhase: () => { phase = 'Preparing view…'; if (!status.hidden) statusText.textContent = phase; },
        onSelect: (n) => { if (state === 'ready') select(n, true); },
        onLost: () => fail(id)
      });
      if (id !== attempt) { v?.destroy(); return; }
      if (!v) throw new Error('No rendered view');
      view3d = v;
      await decodePoster();
      await paint();
      if (id !== attempt) return;
      clearTimeout(deadline); clearTimeout(delay);
      const hadFocus = document.activeElement === loadBtn;
      setState('revealing');
      status.hidden = true;
      if (!reduce) await new Promise((resolve) => {
        const done = () => { poster.removeEventListener('transitionend', end); clearTimeout(fallback); resolve(); };
        const end = (e) => { if (e.target === poster && e.propertyName === 'opacity') done(); };
        const fallback = setTimeout(done, 350);
        poster.addEventListener('transitionend', end);
      });
      if (id !== attempt) return;
      scrollBaseline = scrollPosition();
      setState('ready'); syncModeUI(); render(); view3d.activate();
      status.hidden = false; statusText.textContent = '3D view ready';
      if (hadFocus) stage.focus({ preventScroll: true });
    } catch (_) { fail(id); }
    finally { clearTimeout(delay); clearTimeout(deadline); }
  };
  /* Fetch the renderer ahead of the click, so tapping View in 3D only has to build the model. The files are the module, three.js
     (from the page's import map) and BufferGeometryUtils; they are not run until the visitor asks. Skipped on data-saver and 2g/3g. */
  let preloaded = false;
  const preload = () => {
    if (preloaded || slowNet || !can3d) return;
    preloaded = true;
    try {
      const head = document.head, map = document.querySelector('script[type="importmap"]');
      if (!head) return;
      const three = (JSON.parse(map?.textContent || '{}').imports || {}).three || '/js/vendor/three.module.min.js?v=170';
      for (const href of [MODULE + ver, three, '/js/vendor/BufferGeometryUtils.js?v=170']) {
        const link = document.createElement('link'); link.rel = 'modulepreload'; link.href = href; head.appendChild(link);
      }
    } catch (_) { /* a missing preload only costs time at the click */ }
  };
  ['pointerenter', 'focus', 'touchstart'].forEach((ev) => loadBtn.addEventListener(ev, preload, { passive: true }));
  loadBtn.addEventListener('click', (e) => { e.stopPropagation(); upgrade(); });
  setState(can3d ? 'poster' : 'unavailable');
  layout();
  if (can3d && !autoLoad && !slowNet) {   /* click-to-load: warm the network when the viewer is within a screen or so */
    const warm = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { warm.disconnect(); preload(); } }, { rootMargin: '900px 0px' });
    warm.observe(stage);
  }
  if (can3d && autoLoad) {
    /* Building the model takes the main thread for a few hundred ms. Doing it mid-scroll made product pages stutter,
       so fetch the files early, then build only when the viewer is on screen and the visitor has paused scrolling. */
    const warm = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { warm.disconnect(); preload(); } }, { rootMargin: '900px 0px' });
    warm.observe(stage);
    let visible = false, started = false, idleT = 0;
    const go = () => { if (started || !visible) return; started = true; near.disconnect(); removeEventListener('scroll', arm); upgrade(); };
    const arm = () => {
      clearTimeout(idleT);
      if (!visible || started) return;
      idleT = setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 1500 }) : go()), 450);
    };
    const near = new IntersectionObserver((en) => { visible = en.some((e) => e.isIntersecting); if (visible) arm(); else clearTimeout(idleT); }, { threshold: 0.25 });
    near.observe(stage);
    addEventListener('scroll', arm, { passive: true });
  }
  render();
  requestAnimationFrame(loop);
})();
