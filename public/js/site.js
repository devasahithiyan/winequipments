(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  window.dataLayer = window.dataLayer || [];
  const track = (event, data = {}) => {
    window.dataLayer.push({ event, page: location.pathname, ...data });
    if (typeof window.gtag === 'function') window.gtag('event', event, { page_path: location.pathname, ...data });
  };

  /* analytics hooks */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-track]');
    if (t) track(t.dataset.track, { href: t.getAttribute('href'), ...(t.dataset.documentId ? { document_id: t.dataset.documentId } : {}) });
  });

  /* mobile menu sheet */
  const sheet = $('#menu-sheet');
  const toggle = $('.menu-toggle');
  let lastFocus = null;
  const openMenu = () => {
    lastFocus = document.activeElement;
    sheet.hidden = false;
    requestAnimationFrame(() => sheet.classList.add('is-open'));
    document.body.classList.add('menu-open');
    toggle.setAttribute('aria-expanded', 'true');
    $('[data-menu-close]', sheet).focus();
  };
  const closeMenu = (restore = true) => {
    sheet.classList.remove('is-open');
    document.body.classList.remove('menu-open');
    toggle.setAttribute('aria-expanded', 'false');
    setTimeout(() => { if (!sheet.classList.contains('is-open')) sheet.hidden = true; }, 260);
    if (restore && lastFocus) lastFocus.focus();
  };
  if (sheet && toggle) {
    toggle.addEventListener('click', openMenu);
    $('[data-menu-close]', sheet).addEventListener('click', () => closeMenu());
    sheet.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeMenu();
      if (e.key !== 'Tab') return;
      const f = $$('a[href], button, input, summary', sheet).filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    sheet.addEventListener('click', (e) => { if (e.target.closest('a[href]')) closeMenu(false); });

    const filter = $('#menu-filter');
    const tree = $('#menu-tree');
    const results = $('#menu-results');
    const empty = $('#menu-empty');
    const items = $$('a[data-name]', tree).map((a) => ({ a, text: (a.dataset.name || '').toLowerCase() }));
    filter.addEventListener('input', () => {
      const q = filter.value.trim().toLowerCase();
      if (!q) { tree.hidden = false; results.hidden = true; empty.hidden = true; return; }
      const words = q.split(/\s+/);
      const hits = items.filter((i) => words.every((w) => i.text.includes(w.replace(/s$/, ''))));
      results.innerHTML = '';
      hits.forEach(({ a }) => {
        const li = document.createElement('li');
        const c = a.cloneNode(true);
        c.removeAttribute('data-name');
        li.appendChild(c);
        results.appendChild(li);
      });
      tree.hidden = true;
      results.hidden = !hits.length;
      empty.hidden = !!hits.length;
    });
  }

  /* quote links: scroll to form, prefill model */
  const quote = $('#quote');
  const goQuote = (model) => {
    if (!quote) return;
    const form = $('form[data-rfq]', quote);
    if (model && form) {
      const sel = $('[name="selected_model"]', form);
      if (sel) { sel.value = model; $('.form-more', form).open = true; }
      const req = $('[name="operating_parameters"]', form);
      if (req && (!req.value || /^Quotation for [^\n]+$/.test(req.value))) req.value = `Quotation for ${model}`;
    }
    /* land on the form itself: on phones the section opens with the heading, text and call buttons above it */
    const panel = (form && form.closest('.form-panel')) || quote;
    panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    const first = form && $('#f-name', form);
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 450);
    track(form && form.hasAttribute('data-document-request') ? 'document_request_intent' : 'quote_intent', { model: model || '' });
  };
  document.addEventListener('click', (e) => {
    const d = e.target.closest('[data-document-product]');
    const m = e.target.closest('[data-quote-model]');
    const l = e.target.closest('[data-quote-link]');
    if (d && quote) {
      e.preventDefault();
      const product = $('[name="equipment_type"]', quote);
      if (product && !product.dataset.edited) product.value = d.dataset.documentProduct;
      goQuote();
    }
    else if (m) { e.preventDefault(); goQuote(m.dataset.quoteModel); }
    else if (l && quote) { e.preventDefault(); goQuote(); }
  });
  if (location.hash && quote) {
    const target = document.getElementById(location.hash.slice(1));
    if (target && target.classList.contains('model')) { const d = $('details', target); if (d) d.open = true; }
  }

  /* duty finder */
  $$('[data-explorer]').forEach((ex) => {
    const input = $('[data-duty]', ex);
    const out = $('[data-finder-result]', ex);
    if (!input || !out) return;
    const unit = ex.dataset.unit;
    const rows = $$('.model[data-cap]', ex).filter((r) => r.dataset.cap !== '');
    const trs = $$('tr[data-cap]', ex);
    const run = () => {
      const v = parseFloat(input.value);
      rows.forEach((r) => r.classList.remove('is-match'));
      trs.forEach((r) => r.classList.remove('is-match'));
      if (!Number.isFinite(v) || v <= 0) { out.textContent = input.value ? 'Enter a requirement greater than zero.' : out.dataset.default; return; }
      const hit = rows.find((r) => parseFloat(r.dataset.cap) + 1e-7 >= v);
      if (!hit) {
        out.innerHTML = `${v} ${unit} is above our standard range. <a href="#quote" data-quote-link>Ask our engineers</a> for a larger or multiple-unit solution.`;
        return;
      }
      const model = hit.dataset.model;
      hit.classList.add('is-match');
      const tr = trs[rows.indexOf(hit)];
      if (tr) tr.classList.add('is-match');
      out.innerHTML = `Catalogue candidate: <strong>${model}</strong>, rated ${hit.dataset.cap} ${unit}, for ${v} ${unit} nominal requirement. Confirm conditions with an engineer. <a href="#${hit.id}" data-jump>View model</a> · <a href="#quote" data-quote-model="${model}">Quote ${model}</a>`;
      track('duty_finder', { value: v, model });
    };
    out.dataset.default = out.textContent;
    input.addEventListener('input', (event) => { if (event.isTrusted) delete input.dataset.corrected; run(); });
    out.addEventListener('click', (e) => {
      const j = e.target.closest('[data-jump]');
      if (!j) return;
      e.preventDefault();
      const id = j.getAttribute('href').slice(1);
      const li = document.getElementById(id);
      const visible = li && li.offsetParent !== null;
      const target = visible ? li : $(`#t-${id}`, ex);
      if (visible) { const d = $('details', li); if (d) d.open = true; }
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  /* family capacity finder: highlight the product ranges whose largest standard model covers the duty */
  $$('[data-fam-finder]').forEach((ff) => {
    const input = $('[data-fam-cap]', ff);
    const out = $('[data-fam-result]', ff);
    const unit = ff.dataset.unit;
    const list = ff.parentElement.querySelector('.pcards');
    if (!input || !out || !list) return;
    const cards = $$('.pcard', list);
    const initial = out.textContent;
    const tag = (card, text) => {
      let t = $('.pcard__tag', card);
      if (!text) { if (t) t.remove(); return; }
      if (!t) { t = document.createElement('span'); t.className = 'pcard__tag'; $('.pcard__body', card).prepend(t); }
      t.textContent = text;
    };
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      const on = v > 0;
      list.classList.toggle('is-filtering', on);
      const hits = [];
      cards.forEach((c) => {
        const same = c.dataset.capUnit === unit;
        const max = parseFloat(c.dataset.capMax);
        const hit = on && same && v <= max;
        c.classList.toggle('is-match', hit);
        c.classList.toggle('is-out', on && same && !hit);
        tag(c, !on ? '' : hit ? `Covers ${v} ${unit}` : (same ? `Standard range up to ${max} ${unit}` : ('eto' in c.dataset ? 'Engineered to order' : '')));
        if (hit) hits.push($('.pcard__name', c).textContent);
      });
      if (!on) { out.textContent = initial; return; }
      out.innerHTML = hits.length
        ? `${hits.length} standard range${hits.length > 1 ? 's cover' : ' covers'} ${v} ${unit}:${hits.join(', ')}. Open one to find the exact model.`
        : `${v} ${unit} is above our standard ranges. <a href="#quote" data-quote-link>Ask our engineers</a> for a larger or multiple-unit solution.`;
      track('family_finder', { value: v, unit });
    });
  });

  /* WRD correction calculator */
  const corr = $('[data-correction]');
  if (corr) {
    const flow = $('[data-c-flow]', corr);
    const res = $('[data-c-result]', corr);
    const duty = $('[data-duty]');
    const calc = () => {
      const q = parseFloat(flow.value);
      const selects = $$('[data-c-factor]', corr);
      const f = selects.reduce((acc, s) => acc * Number(s.value), 1);
      if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(f) || f <= 0 || selects.some(s => !s.selectedOptions.length || !Number(s.value))) {
        res.textContent = flow.value ? 'Enter a positive compressor flow and choose the listed conditions.' : 'Enter the compressor capacity to calculate the dryer nominal capacity.';
        if (duty) { duty.value = ''; delete duty.dataset.corrected; duty.dispatchEvent(new Event('input')); }
        return;
      }
      const nominal = Number((q / f).toFixed(6));
      res.innerHTML = `Dryer nominal capacity needed: <strong>${nominal} CFM</strong> (${q} ÷ ${f.toFixed(3)}).`;
      if (duty) { duty.dataset.corrected = 'true'; duty.value = nominal; duty.dispatchEvent(new Event('input')); const m = $('.model.is-match'); if (m) res.innerHTML += ` Selected: <a href="#specs">${m.dataset.model}</a>.`; }
    };
    corr.addEventListener('input', calc);
    corr.addEventListener('change', calc);
  }

  /* forms */
  $$('form[data-rfq]').forEach((form) => {
    const isDocumentRequest = form.hasAttribute('data-document-request');
    const productField = $('[name="equipment_type"]', form);
    if (isDocumentRequest && productField) productField.addEventListener('change', () => { productField.dataset.edited = 'true'; });
    const status = $('[data-status]', form);
    const success = form.nextElementSibling;
    const validate = (el) => {
      const field = el.closest('.field');
      if (!field) return true;
      let ok = el.checkValidity();
      if (el.type === 'tel' && el.value) ok = el.value.replace(/\D/g, '').length >= 10;
      field.classList.toggle('has-error', !ok);
      field.classList.toggle('is-valid', ok && !!el.value);
      el.setAttribute('aria-invalid', String(!ok));
      return ok;
    };
    $$('input[required], input[type="email"], input[type="tel"]', form).forEach((el) => {
      el.addEventListener('blur', () => { if (el.value || el.closest('.field').classList.contains('has-error')) validate(el); });
      el.addEventListener('input', () => { if (el.closest('.field').classList.contains('has-error')) validate(el); });
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fields = $$('input[required], input[type="email"], input[type="tel"]', form);
      const bad = fields.filter((el) => !validate(el));
      if (bad.length) {
        const panel = form.closest('.form-panel, .h-quick__panel') || form;
        panel.classList.remove('shake'); void panel.offsetWidth; panel.classList.add('shake');
        panel.addEventListener('animationend', () => panel.classList.remove('shake'), { once: true });
        bad[0].focus(); return;
      }
      const btn = $('button[type="submit"]', form);
      const submitLabel = btn.textContent;
      btn.setAttribute('aria-busy', 'true'); btn.disabled = true; btn.textContent = 'Sending…';
      status.className = 'form-status';
      /* preliminary selection sheet for air-line enquiries (catalogue rules, assets/js/sheet.mjs) */
      const sheetSlot = success && $('[data-sheet]', success);
      let sheet = null;
      if (sheetSlot) {
        try {
          const mod = await import('/js/sheet.mjs' + (document.querySelector('script[src*="/js/site.js"]')?.src.match(/\?v=\w+/) || [''])[0]);
          const text = ['operating_parameters', 'operating_pressure', 'selection_details'].map((n) => (form.elements[n] && !form.elements[n].disabled ? form.elements[n].value : '')).join('. ');
          const v = mod.wantsSheet((form.elements.equipment_type || {}).value || '', text);
          if (v) {
            const D = await (await fetch('/js/sheet-data.json')).json();
            if (mod.size(v, D)) sheet = { mod, v, D, q: mod.query(v) };
          }
        } catch (err) { sheet = null; }
      }
      const body = new FormData(form);
      if (sheet) body.set('selection_sheet', sheet.q);
      try {
        const r = await fetch(form.action, { method: 'POST', body, headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' } });
        const data = await r.json().catch(() => ({}));
        if (!r.ok || data.success === false) throw new Error(data.message || 'send failed');
        const ref = data.ref_id || data.ref || data.reference || data.refId || '';
        const refEl = success && $('[data-ref]', success);
        if (refEl) refEl.textContent = ref || 'received';
        const follow = success && $('[data-wa-follow]', success);
        if (follow) {
          const product = (form.equipment_type || {}).value || '';
          /* plain strings, not nested template literals: the minifier drops their leading spaces */
          const msg = 'Hello Win Equipments, I just sent ' + (isDocumentRequest ? 'a document request' : 'an enquiry') + ' from the website' + (ref ? ' (reference ' + ref + ')' : '') + (product && !/^Not sure/.test(product) ? ' for ' + product : '') + '. Sharing photos and details here.';
          follow.href = `https://wa.me/919597228969?text=${encodeURIComponent(msg)}`;
        }
        if (sheet && sheetSlot) {
          sheetSlot.innerHTML = '<h4>Your preliminary selection</h4>' + sheet.mod.render(sheet.v, sheet.D, ref) +
            '<div class="btn-row"><a class="btn btn--secondary" target="_blank" rel="noopener" href="/your-selection.html?' + sheet.q + (ref ? '&ref=' + encodeURIComponent(ref) : '') + '" data-track="sheet_open">Open or save as PDF</a></div>' +
            (data.sheet_emailed ? '<p class="sheet-small">We have also emailed you a link to this sheet.</p>' : '');
          sheetSlot.hidden = false;
          track('sheet_shown', { model: (sheet.mod.size(sheet.v, sheet.D) || {}).dryer?.model || '' });
        }
        form.classList.add('is-sent');
        if (success) success.focus();
        track(isDocumentRequest ? 'document_request_submit' : 'quote_submit', { product: (form.equipment_type || {}).value || '', variant: (form.form_variant || {}).value || 'full' });
      } catch (err) {
        status.className = 'form-status is-error';
        status.textContent = 'We could not send your ' + (isDocumentRequest ? 'document request' : 'enquiry') + '. Please try again, WhatsApp or call +91 95972 28969, or email info@winequipments.com.';
        btn.removeAttribute('aria-busy'); btn.disabled = false; btn.textContent = submitLabel;
      }
    });
  });

  /* action bar: hide while the enquiry form is on screen or a field has focus */
  const bar = $('#action-bar');
  if (bar && !('IntersectionObserver' in window)) { bar.classList.toggle('is-ready', true); document.body.classList.toggle('bar-ready', true); }
  if (bar && 'IntersectionObserver' in window) {
    const vis = {};
    let typing = false;
    /* toggle(name, force) leaves the attribute alone when nothing changes; add()/remove() always rewrite it,
       and a rewritten <body> class restyles the whole page */
    const update = () => { const hide = typing || Object.values(vis).some(Boolean); bar.classList.toggle('is-hidden', hide); bar.classList.toggle('is-ready', true); document.body.classList.toggle('bar-hidden', hide); document.body.classList.toggle('bar-ready', true); };
    $$('#quote, .h-quick, .site-footer').forEach((el, i) => new IntersectionObserver((en) => { vis[i] = en[en.length - 1].isIntersecting; update(); }, { threshold: 0.02 }).observe(el));
    const heroCta = $('.cine__ctas, .h-hero__ctas, .hero .btn-row, .p-hero .btn-row, .hub-hero .btn-row');
    if (heroCta) new IntersectionObserver((en) => { const e = en[en.length - 1]; vis.hero = e.isIntersecting; update(); }).observe(heroCta);
    document.addEventListener('focusin', (e) => { if (e.target.matches('input, textarea, select') && !e.target.closest('.action-bar')) { typing = true; update(); } });
    document.addEventListener('focusout', () => { typing = false; update(); });
  }

  /* sub-navigation active state */
  const sublinks = $$('.subnav a');
  if (sublinks.length && 'IntersectionObserver' in window) {
    const map = new Map(sublinks.map((a) => [a.getAttribute('href').slice(1), a]));
    const io = new IntersectionObserver((en) => {
      en.forEach((x) => { if (x.isIntersecting) { sublinks.forEach((a) => a.classList.remove('is-active')); const a = map.get(x.target.id); if (a) { a.classList.add('is-active'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } } });
    }, { rootMargin: '-30% 0px -60% 0px' });
    map.forEach((_, id) => { const el = document.getElementById(id); if (el) io.observe(el); });
  }

  /* long product sections: folded on phones, open (summary hidden) from 900px */
  const folds = $$('[data-m-collapse]');
  if (folds.length) {
    const wide = matchMedia('(min-width: 900px)');
    const sync = () => folds.forEach((d) => { d.open = wide.matches || d.hasAttribute('data-m-keep'); });
    sync();
    /* from 900px the groups are always open: their headings are plain headings, not toggles */
    folds.forEach((d) => { const sm = d.querySelector(':scope > summary'); if (sm && d.classList.contains('feature')) sm.addEventListener('click', (e) => { if (wide.matches) e.preventDefault(); }); });
    wide.addEventListener('change', sync);
  }

  /* chart: give the process line its own length for the draw-on */
  $$('.chart .process').forEach((p) => { try { p.style.setProperty('--len', Math.ceil(p.getTotalLength())); } catch (_) {} });
})();

/* shared motion: reveal on scroll, headline split, count-up, process fill, parallax */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('static');
  const hasIO = 'IntersectionObserver' in window;
  if (!reduce && hasIO) document.documentElement.classList.add('motion');

  const title = $('[data-split]');
  if (title && !reduce) {
    const text = title.textContent.trim();
    title.setAttribute('aria-label', text);
    const breaks = (title.dataset.break || '').split(',').filter(Boolean).map(Number);
    title.innerHTML = text.split(/\s+/).map((w, i) => `<span class="w" aria-hidden="true" style="--i:${i}">${w}</span>${breaks.includes(i) ? '<br>' : ''}`).join(' ');
  }

  if (!reduce && hasIO) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    $$('[data-reveal]').forEach((el) => io.observe(el));
  }

  const counters = $$('[data-count]');
  if (counters.length && hasIO && !reduce) {
    const fmt = (n) => n.toLocaleString('en-IN');
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        const el = e.target;
        const to = parseInt(el.dataset.count, 10);
        const from = parseInt(el.dataset.from || '0', 10);
        const t0 = performance.now();
        const tick = (t) => {
          const k = Math.min(1, (t - t0) / 1400);
          el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 4))));
          if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.6 });
    counters.forEach((c) => io.observe(c));
  }

  const steps = $('[data-steps]');
  const par = $('[data-parallax] img');
  if (!reduce && (steps || par)) {
    let ticking = false;
    const update = () => {
      ticking = false;
      const vh = innerHeight;
      if (steps) {
        const r = steps.getBoundingClientRect();
        steps.style.setProperty('--p', Math.min(1, Math.max(0, (vh * 0.75 - r.top) / (r.height + vh * 0.25))).toFixed(3));
      }
      if (par) {
        const r = par.parentElement.getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh) par.style.setProperty('--py', `${(-6 + ((r.top + r.height / 2 - vh / 2) / vh) * 8).toFixed(2)}%`);
      }
    };
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('resize', update);
    update();
  } else if (steps) steps.style.setProperty('--p', '1');

  /* header: solid after scroll */
  const header = $('.site-header');
  if (header) {
    const narrow = matchMedia('(max-width: 899px)');
    let lastY = scrollY;
    /* once per frame, and classes only change when their state does: classList.remove() on <body> rewrites the
       attribute even when the class is absent, which restyled the whole page on every scroll event */
    let ticking = false;
    const onScroll = () => {
      ticking = false;
      const y = scrollY;
      header.classList.toggle('is-scrolled', y > 24);
      /* phones: tuck the header away while scrolling down, bring it back on any scroll up */
      const busy = document.body.matches('.menu-open, .chat-open') || header.contains(document.activeElement);
      if (!narrow.matches || busy || y < 200) document.body.classList.toggle('hdr-hide', false);
      else if (Math.abs(y - lastY) > 6) document.body.classList.toggle('hdr-hide', y > lastY);
      lastY = y;
    };
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    onScroll();
  }
})();

/* product gallery */
(() => {
  document.querySelectorAll('[data-gallery]').forEach((g) => {
    const shots = Array.from(g.querySelectorAll('[data-shot]'));
    const thumbs = Array.from(g.querySelectorAll('[data-thumb]'));
    shots.forEach((s) => (s.hidden = false));
    thumbs.forEach((t) => t.addEventListener('click', () => {
      const n = t.dataset.thumb;
      shots.forEach((s) => s.classList.toggle('is-active', s.dataset.shot === n));
      thumbs.forEach((b) => { const on = b === t; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
    }));
  });
})();

/* chat launchers (floating button, footer button): load the assistant on the first tap of either */
(() => {
  const btns = Array.from(document.querySelectorAll('[data-chat-src]'));
  if (!btns.length) return;
  let loading = false;
  const load = (e) => {
    const btn = e.currentTarget;
    if (window.WinChat && window.WinChat.ready) return;
    if (loading) return;
    loading = true;
    btns.forEach((b) => b.setAttribute('aria-busy', 'true'));
    const sc = document.createElement('script');
    sc.src = btn.dataset.chatSrc;
    sc.onload = () => { btns.forEach((b) => { b.removeAttribute('aria-busy'); b.removeEventListener('click', load); }); window.WinChat.init(btn, btns); };
    sc.onerror = () => { location.href = 'https://wa.me/919597228969'; };
    document.head.appendChild(sc);
    (window.dataLayer = window.dataLayer || []).push({ event: 'chat_open', page: location.pathname });
  };
  btns.forEach((b) => b.addEventListener('click', load));
})();

/* photo rails + lightbox */
(() => {
  const rails = document.querySelectorAll('[data-rail]');
  if (!rails.length) return;
  rails.forEach((rail) => {
    const list = rail.querySelector('[data-rail-list]');
    const prev = rail.querySelector('[data-rail-prev]');
    const next = rail.querySelector('[data-rail-next]');
    const step = () => (list.firstElementChild ? list.firstElementChild.getBoundingClientRect().width + 12 : 300) * (innerWidth >= 1024 ? 2 : 1);
    const sync = () => {
      prev.disabled = list.scrollLeft < 8;
      next.disabled = list.scrollLeft + list.clientWidth > list.scrollWidth - 8;
    };
    prev.addEventListener('click', () => list.scrollBy({ left: -step(), behavior: 'smooth' }));
    next.addEventListener('click', () => list.scrollBy({ left: step(), behavior: 'smooth' }));
    list.addEventListener('scroll', sync, { passive: true });
    addEventListener('resize', sync);
    sync();
  });

  let lb, img, cap, count, items = [], idx = 0, opener = null;
  const build = () => {
    lb = document.createElement('dialog');
    lb.className = 'lb';
    lb.setAttribute('aria-label', 'Photo viewer');
    lb.innerHTML = `<div class="lb__top"><span class="lb__count" aria-live="polite"></span><button type="button" class="lb__close" aria-label="Close photo"><svg aria-hidden="true"><use href="#i-close"/></svg></button></div>
      <div class="lb__stage"><img class="lb__img" alt=""><button type="button" class="lb__nav lb__nav--prev" aria-label="Previous photo"><svg aria-hidden="true"><use href="#i-chev"/></svg></button><button type="button" class="lb__nav lb__nav--next" aria-label="Next photo"><svg aria-hidden="true"><use href="#i-chev"/></svg></button></div>
      <p class="lb__cap"></p>`;
    document.body.appendChild(lb);
    img = lb.querySelector('.lb__img'); cap = lb.querySelector('.lb__cap'); count = lb.querySelector('.lb__count');
    lb.querySelector('.lb__close').addEventListener('click', () => lb.close());
    lb.querySelector('.lb__nav--prev').addEventListener('click', () => show(idx - 1));
    lb.querySelector('.lb__nav--next').addEventListener('click', () => show(idx + 1));
    lb.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') show(idx - 1);
      if (e.key === 'ArrowRight') show(idx + 1);
    });
    lb.addEventListener('close', () => { document.body.classList.remove('lb-open'); opener?.focus(); });
    lb.addEventListener('click', (e) => { if (e.target === lb || e.target.classList.contains('lb__stage')) lb.close(); });
    let sx = null;
    const stage = lb.querySelector('.lb__stage');
    stage.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    stage.addEventListener('pointerup', (e) => {
      if (sx === null) return;
      const dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
    });
  };
  const show = (n) => {
    idx = (n + items.length) % items.length;
    const a = items[idx];
    const thumb = a.querySelector('img');
    img.classList.add('is-loading');
    img.onload = () => img.classList.remove('is-loading');
    img.src = a.href;
    img.alt = thumb ? thumb.alt : '';
    cap.textContent = a.dataset.lbCaption || '';
    count.textContent = `${idx + 1} / ${items.length}`;
    const pre = new Image(); pre.src = items[(idx + 1) % items.length].href;
  };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-lightbox] a.rail__link');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (!lb) build();
    if (typeof lb.showModal !== 'function') { location.href = a.href; return; }
    items = Array.from(a.closest('[data-lightbox]').querySelectorAll('a.rail__link'));
    opener = a;
    show(items.indexOf(a));
    lb.showModal();
    document.body.classList.add('lb-open');
    (window.dataLayer = window.dataLayer || []).push({ event: 'photo_open', page: location.pathname });
  });
})();

/* the old site registered a service worker; make sure none is left controlling the page */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
}

/* photo rails reveal their cards as they scroll into view */
(() => {
  const rails = document.querySelectorAll('[data-rail-reveal]');
  if (!rails.length) return;
  if (!document.documentElement.classList.contains('motion') || !('IntersectionObserver' in window)) { rails.forEach((r) => r.classList.add('is-in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.15 });
  rails.forEach((r) => io.observe(r));
})();

/* page transitions: start the green top line when a same-site page link is followed */
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || /\.(pdf|mp4|webm|zip|jpe?g|png|avif|webp)$/i.test(url.pathname)) return;
    if (url.pathname === location.pathname && url.search === location.search) return; // in-page anchor
    root.classList.add('is-navigating');
  });
  // back/forward cache restores the old page: clear the line
  addEventListener('pageshow', () => root.classList.remove('is-navigating'));
})();

/* back to top: only on long pages, once you are well down */
(() => {
  const btn = document.querySelector('[data-to-top]');
  if (!btn) return;
  let ticking = false, lastY = scrollY, up = false;
  const update = () => {
    ticking = false;
    const long = document.documentElement.scrollHeight > innerHeight * 3;
    if (scrollY < lastY - 6) up = true; else if (scrollY > lastY + 6) up = false;
    lastY = scrollY;
    if (btn.hidden === long) btn.hidden = !long;
    /* phones: only while scrolling back up, so it never covers the page you are reading */
    btn.classList.toggle('is-shown', long && scrollY > innerHeight * 1.5 && (innerWidth >= 1024 || up));
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();
  btn.addEventListener('click', () => {
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const skip = document.querySelector('.skip-link');
    if (skip) skip.focus({ preventScroll: true });
  });
})();

/* desktop: a copy button beside phone numbers and the email address */
(() => {
  if (!matchMedia('(hover: hover) and (min-width: 1024px)').matches || !navigator.clipboard) return;
  let toast, timer;
  const say = (msg) => {
    if (!toast) { toast = document.createElement('div'); toast.className = 'toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast); }
    toast.textContent = msg;
    toast.classList.add('is-shown');
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove('is-shown'), 1600);
  };
  document.querySelectorAll('.enquiry__direct a[href^="tel:"], .enquiry__direct a[href^="mailto:"], .footer-contact a[href^="tel:"], .footer-contact a[href^="mailto:"]').forEach((a) => {
    const value = decodeURIComponent(a.getAttribute('href').replace(/^(tel|mailto):/, ''));
    const label = a.href.startsWith('tel:') ? value.replace(/^\+91/, '+91 ').replace(/(\d{5})(\d{5})$/, '$1 $2') : value;
    const wrap = document.createElement('span');
    wrap.className = 'copy-wrap';
    a.replaceWith(wrap);
    wrap.appendChild(a);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'copy-btn';
    b.setAttribute('aria-label', `Copy ${label}`);
    b.innerHTML = '<svg aria-hidden="true"><use href="#i-copy"/></svg>';
    b.addEventListener('click', () => navigator.clipboard.writeText(label).then(() => {
      say(`Copied ${label}`);
      b.classList.add('is-done');
      setTimeout(() => b.classList.remove('is-done'), 1600);
      (window.dataLayer = window.dataLayer || []).push({ event: 'contact_copy', page: location.pathname });
    }).catch(() => {}));
    wrap.appendChild(b);
  });
})();

/* lazy images fade in as they arrive */
(() => {
  if (!document.documentElement.classList.contains('motion')) return;
  document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
    if (img.complete && img.naturalWidth) return;
    const box = img.closest('picture') || img;
    box.classList.add('lz');
    const done = () => box.classList.add('is-loaded');
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
  });
})();

/* Model explorer on product pages: one row per catalogue model; choosing a row shows that model's full figures.
   Typing a requirement in the finder selects the smallest model that covers it. */
(() => {
  document.querySelectorAll('[data-mx]').forEach((mx) => {
    const rows = Array.from(mx.querySelectorAll('[data-mx-i]'));
    const cards = Array.from(mx.querySelectorAll('[data-mx-card]'));
    const pick = (i) => {
      rows.forEach((r, k) => { const on = k === i; r.classList.toggle('is-on', on); r.setAttribute('aria-pressed', String(on)); });
      cards.forEach((c, k) => { c.hidden = k !== i; });
    };
    rows.forEach((r, i) => {
      r.addEventListener('click', () => pick(i));
      r.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const n = Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
        rows[n].focus(); pick(n);
      });
    });
    const section = mx.closest('section');
    const duty = section && section.querySelector('[data-duty]');
    if (duty) duty.addEventListener('input', () => {
      const v = parseFloat(duty.value);
      rows.forEach((r) => r.classList.remove('is-fit'));
      if (!(v > 0)) return;
      const i = rows.findIndex((r) => parseFloat(r.dataset.cap) >= v);
      if (i < 0) return;
      rows[i].classList.add('is-fit');
      pick(i);
    });
  });
})();

/* home product shelf: runs right to left on its own, loops seamlessly, stops on hover, focus, touch or when off screen */
(() => {
  const shelf = document.querySelector('.x-shelf');
  if (!shelf || matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.includes('static')) return;
  const track = shelf.querySelector('.x-shelf__track');
  const items = Array.from(track.children);
  if (items.length < 4) return;
  items.forEach((li) => {
    const c = li.cloneNode(true);
    c.setAttribute('aria-hidden', 'true');
    c.querySelectorAll('a').forEach((a) => a.setAttribute('tabindex', '-1'));
    c.querySelectorAll('img').forEach((im) => { im.loading = 'lazy'; });
    track.appendChild(c);
  });
  shelf.classList.add('is-auto');
  const SPEED = 40; /* px per second */
  let held = false, seen = false, last = 0, pos = shelf.scrollLeft, raf = 0, resume = 0;
  const loopW = () => track.children[items.length].offsetLeft - items[0].offsetLeft;
  const tick = (t) => {
    raf = 0;
    const dt = last ? Math.min(100, t - last) : 0;
    last = t;
    if (!held && t > resume) {
      const w = loopW();
      if (Math.abs(shelf.scrollLeft - pos) > 2) pos = shelf.scrollLeft; /* the visitor scrolled it: carry on from there */
      pos += SPEED * dt / 1000;
      if (pos >= w) pos -= w;
      shelf.scrollLeft = pos;
    }
    if (seen) raf = requestAnimationFrame(tick);
  };
  const run = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
  const hold = (v) => () => { held = v; if (!v) resume = performance.now() + 600; };
  shelf.addEventListener('mouseenter', hold(true));
  shelf.addEventListener('mouseleave', hold(false));
  shelf.addEventListener('focusin', hold(true));
  shelf.addEventListener('focusout', hold(false));
  shelf.addEventListener('touchstart', () => { held = true; }, { passive: true });
  shelf.addEventListener('touchend', () => { held = false; resume = performance.now() + 2500; }, { passive: true });
  shelf.addEventListener('wheel', () => { resume = performance.now() + 2000; }, { passive: true });
  new IntersectionObserver((es) => { seen = es[0].isIntersecting; if (seen) run(); }).observe(shelf);
})();

/* Products dropdown: opens on hover and keyboard focus (CSS); Escape closes it, and so does a click outside */
(() => {
  const host = document.querySelector('[data-nm]');
  if (!host) return;
  const link = host.querySelector('.nav-link');
  const sync = () => link.setAttribute('aria-expanded', String(host.matches(':hover, :focus-within') && !host.classList.contains('is-shut')));
  host.addEventListener('mouseenter', () => { host.classList.remove('is-shut'); sync(); });
  host.addEventListener('mouseleave', () => { host.classList.remove('is-shut'); setTimeout(sync, 250); });
  host.addEventListener('focusin', (e) => { if (e.target !== link || !host.classList.contains('is-shut')) host.classList.remove('is-shut'); sync(); });
  host.addEventListener('focusout', () => setTimeout(sync, 0));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && host.matches(':hover, :focus-within')) { host.classList.add('is-shut'); if (host.contains(document.activeElement)) link.focus(); sync(); } });
  host.querySelector('.nm').addEventListener('click', (e) => { if (e.target.closest('a')) host.classList.add('is-shut'); });
})();
