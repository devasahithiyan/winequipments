/* Preliminary selection sheet for an air-line enquiry.
   Catalogue data only (WRD, WMF, WDV). Inputs are rounded to the nearest catalogue
   correction point in the conservative direction; anything outside the tables gets no sheet. */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const num = s => Number(String(s).replace(',', '.'));
const fmt = n => Number(n.toFixed(1)).toLocaleString('en-IN');

/* Read CFM, pressure and temperatures out of free text and the structured enquiry fields. */
export function parseEnquiry(text) {
  const t = ' ' + String(text || '').replace(/\s+/g, ' ') + ' ';
  const out = {};
  const cfm = t.match(/(\d+(?:[.,]\d+)?)\s*(?:n?cfm)\b/i);
  if (cfm) out.cfm = num(cfm[1]);
  const bar = t.match(/(\d+(?:[.,]\d+)?)\s*(?:bar\s*g?|bar\(g\)|kg\s*\/?\s*cm\s*(?:2|²)|kgf?)\b/i);
  if (bar) out.bar = num(bar[1]);
  const inlet = t.match(/inlet[^.;\n]{0,30}?(\d+(?:[.,]\d+)?)\s*°?\s*(?:deg(?:ree)?s?\s*)?c\b/i);
  if (inlet) out.inlet = num(inlet[1]);
  const amb = t.match(/(?:ambient|plant|room|site|summer|outside)[^.;\n]{0,30}?(\d+(?:[.,]\d+)?)\s*°?\s*(?:deg(?:ree)?s?\s*)?c\b/i)
    || t.match(/(\d+(?:[.,]\d+)?)\s*°?\s*(?:deg(?:ree)?s?\s*)?c\b(?![^.;\n]{0,12}(?:pdp|dew))/i);
  if (amb && !(inlet && amb.index === inlet.index)) out.amb = num(amb[1]);
  if (/desiccant|[−-]\s*(?:20|40|70)\s*°?\s*c|dew\s*point\s*[−-]/i.test(t)) out.desiccant = true;
  return out;
}

/* Is this enquiry one the sheet can answer? */
export function wantsSheet(equipment, text) {
  const v = parseEnquiry(text);
  if (!v.cfm || v.desiccant) return null;
  if (!/refrigerated air dryer|not sure|compressed air filter|automatic drain|air receiver|moisture separator|aftercooler/i.test(equipment || '')) return null;
  return v;
}

/* Round to a catalogue point: up for temperatures, down for pressure (both give the larger dryer). */
const pick = (points, v, up) => {
  const xs = points.map(p => p[0]).sort((a, b) => a - b);
  const x = up ? xs.find(p => p >= v - 1e-9) : [...xs].reverse().find(p => p <= v + 1e-9);
  return x === undefined ? null : points.find(p => p[0] === x);
};

export function query(v) {
  const q = new URLSearchParams({cfm: String(v.cfm)});
  for (const k of ['bar', 'amb', 'inlet']) if (Number.isFinite(v[k])) q.set(k, String(v[k]));
  return q.toString();
}

export function fromQuery(search) {
  const q = new URLSearchParams(search), v = {};
  for (const k of ['cfm', 'bar', 'amb', 'inlet']) { const n = Number(q.get(k)); if (q.has(k) && Number.isFinite(n) && n > 0 && n < 100000) v[k] = n; }
  return v.cfm ? v : null;
}

/* Size the line. Returns null when the duty falls outside the catalogue. */
export function size(v, D) {
  const [tIn, tAmb, tBar, tDew] = D.factors;
  const assumed = [];
  const given = {inlet: v.inlet, amb: v.amb, bar: v.bar};
  if (!Number.isFinite(given.bar)) { given.bar = 7; assumed.push('pressure'); }
  if (!Number.isFinite(given.amb)) { given.amb = 35; assumed.push('ambient'); }
  if (!Number.isFinite(given.inlet)) { given.inlet = 45; assumed.push('inlet'); }
  const fi = pick(tIn, given.inlet, true), fa = pick(tAmb, given.amb, true), fp = pick(tBar, given.bar, false), fd = tDew.find(p => p[0] === 3);
  if (!fi || !fa || !fp || !fd) return null;
  const k = fi[1] * fa[1] * fp[1] * fd[1];
  const need = v.cfm / k;
  const idx = D.wrd.findIndex(r => r.cfm + 1e-7 >= need);
  if (idx < 0) return null;
  const dryer = D.wrd[idx], under = idx > 0 && D.wrd[idx - 1].cfm >= v.cfm ? D.wrd[idx - 1] : null;
  const filter = D.wmf.find(r => r.cfm >= v.cfm) || null;
  const drain = D.wdv.find(r => r.cfm_max >= v.cfm) || null;
  return {cfm: v.cfm, given, used: {inlet: fi[0], amb: fa[0], bar: fp[0]}, f: [fi[1], fa[1], fp[1], fd[1]], k, need, dryer, under, filter, drain, assumed};
}

function diagram(s) {
  const d = s.dryer, f = s.filter ? s.filter.model : 'WMF';
  return `<svg class="sheet-dia" viewBox="0 0 1000 310" role="img" aria-label="Layout: air compressor, aftercooler, air receiver, GP pre-filter, ${esc(d.model)} refrigerated dryer, ZP and ZO fine filters, then dry air to your plant. Automatic drain valves on the receiver, filters and dryer.">
<defs><marker id="sh-ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" class="sd-fill"/></marker></defs>
<text x="160" y="30" class="sd-m">Wet air</text><text x="600" y="30" class="sd-m sd-b-ink">Dry, clean air</text>
<path class="sd-wet" d="M108 140H150M210 140H250M300 140H360M396 140H420"/>
<path class="sd-pipe" d="M560 140H600M636 140H660M696 140H780"/>
<path class="sd-pipe" d="M780 140H930" marker-end="url(#sh-ar)"/>
<rect class="sd-eq" x="18" y="95" width="90" height="90" rx="6"/><circle class="sd-line" cx="63" cy="140" r="22"/><path class="sd-line" d="M63 122v36M45 140h36"/>
<text x="63" y="212" text-anchor="middle" class="sd-b">Air compressor</text><text x="63" y="228" text-anchor="middle" class="sd-m">yours, ${esc(fmt(s.cfm))} CFM</text>
<rect class="sd-eq" x="150" y="112" width="60" height="56" rx="4"/><path class="sd-line" d="M160 126h40M160 136h40M160 146h40M160 156h40"/>
<text x="180" y="212" text-anchor="middle" class="sd-b">Aftercooler</text><text x="180" y="228" text-anchor="middle" class="sd-m">if not built in</text>
<rect class="sd-eq" x="250" y="50" width="50" height="160" rx="25"/><path class="sd-drain" d="M290 205v25"/>
<text x="275" y="250" text-anchor="middle" class="sd-b">Air receiver</text><text x="275" y="266" text-anchor="middle" class="sd-m">WRV, size on survey</text>
<rect class="sd-eq" x="360" y="110" width="36" height="80" rx="8"/><path class="sd-drain" d="M378 190v20"/>
<text x="378" y="92" text-anchor="middle" class="sd-b">GP</text><text x="378" y="250" text-anchor="middle" class="sd-m">pre-filter</text><text x="378" y="266" text-anchor="middle" class="sd-m">${esc(f)}</text>
<rect class="sd-eq" x="420" y="68" width="140" height="150" rx="6"/><rect class="sd-brand" x="420" y="68" width="140" height="26" rx="6"/>
<text x="490" y="86" text-anchor="middle" class="sd-w">WIN · ${esc(d.model)}</text>
<rect class="sd-line" x="436" y="108" width="50" height="34" rx="3"/><text x="461" y="129" text-anchor="middle" class="sd-m">+3 °C</text>
<path class="sd-fins" d="M500 110h44M500 120h44M500 130h44M500 140h44M500 150h44"/><path class="sd-drain" d="M545 218v14"/>
<text x="490" y="250" text-anchor="middle" class="sd-b">Refrigerated dryer</text><text x="490" y="266" text-anchor="middle" class="sd-m">${esc(d.cfm)} CFM · ${esc(d.kw)} kW</text>
<rect class="sd-eq" x="600" y="110" width="36" height="80" rx="8"/><rect class="sd-eq" x="660" y="110" width="36" height="80" rx="8"/><path class="sd-drain" d="M618 190v20M678 190v20"/>
<text x="618" y="92" text-anchor="middle" class="sd-b">ZP</text><text x="678" y="92" text-anchor="middle" class="sd-b">ZO</text>
<text x="648" y="250" text-anchor="middle" class="sd-m">fine filters</text><text x="648" y="266" text-anchor="middle" class="sd-m">${esc(f)} × 2</text>
<text x="860" y="118" text-anchor="middle" class="sd-b">Dry air to your plant</text><text x="860" y="166" text-anchor="middle" class="sd-m">+3 °C pressure dew point</text>
<path class="sd-drain" d="M275 295H720"/><text x="900" y="299" text-anchor="end" class="sd-m">Condensate drains${s.drain ? ' · ' + esc(s.drain.model) : ''}</text>
</svg>`;
}

/* The sheet itself. ref is optional and shown only if it looks like a Win reference. */
export function render(v, D, ref = '') {
  const s = size(v, D);
  if (!s) return '';
  const d = s.dryer, max = Math.max(d.cfm, s.need, s.cfm);
  const bar = (label, val, cls = '') => `<div class="sheet-bar"><span>${label}</span><i class="${cls}" style="width:${(val / max * 100).toFixed(1)}%"></i><b>${fmt(val)}</b></div>`;
  const cond = (key, label, unit) => {
    const g = s.given[key], u = s.used[key];
    const note = s.assumed.includes(key === 'bar' ? 'pressure' : key === 'amb' ? 'ambient' : 'inlet') ? ' <em>assumed, tell us yours</em>' : (g !== u ? ` <em>you said ${esc(g)}, rounded to the catalogue point</em>` : '');
    return `<div><dt>${label}</dt><dd>${esc(u)} ${unit}${note}</dd></div>`;
  };
  const okRef = /^WE-[A-Z0-9]{6}$/.test(ref) ? ref : '';
  const rows = [
    ['Refrigerated air dryer', d.model, `${d.cfm} CFM, +3 °C PDP, ${d.kw} kW, ${d.supply} V/Ph/Hz, ${d.dims} mm, ${d.conn}`, 'Removes the water from your air line'],
    s.filter ? ['Pre-filter', `${s.filter.model}, GP grade`, `${s.filter.cfm} CFM, 3 micron, ${s.filter.conn}`, 'Protects the dryer from dirt'] : null,
    s.filter ? ['Fine filters', `${s.filter.model}, ZP + ZO`, '0.1 then 0.01 micron, oil to 0.01 mg/m³', 'Clean air for your machines'] : null,
    s.drain ? ['Drain valves', s.drain.model, `${s.drain.type}, ${s.drain.capacity} CFM`, 'Clears water from receiver, filters and dryer'] : null,
    ['Air receiver', 'WRV range', '250 to 10,000 L', 'Sized by our engineer after a site check'],
  ].filter(Boolean);
  return `<article class="sheet" aria-labelledby="sheet-h">
<header class="sheet-head"><div><strong>Win Equipments</strong><span>Preliminary air system selection</span></div><div>${okRef ? `Ref ${esc(okRef)}<br>` : ''}+91 95972 28969 · info@winequipments.com</div></header>
<div class="sheet-rec"><div>
<p class="sheet-k">Recommended dryer</p><h3 id="sheet-h" class="sheet-model">${esc(d.model)}</h3>
<p>Refrigerated air dryer, ${esc(d.cfm)} CFM at a +3 °C pressure dew point.</p>
<p class="sheet-why">Your ${esc(fmt(s.cfm))} CFM compressor needs a dryer rated for at least <strong>${esc(fmt(s.need))} CFM</strong> at these conditions.${s.under ? ` The ${esc(s.under.model)} would run short, so this is the next size up.` : ''}</p>
</div><div>
<p class="sheet-k">Sizing check, CFM</p>
${bar('Compressor', s.cfm)}${bar('Needed', s.need)}${s.under ? bar(esc(s.under.model), s.under.cfm, 'is-no') : ''}${bar(esc(d.model), d.cfm, 'is-ok')}
<p class="sheet-small">${esc(fmt(s.cfm))} ÷ (${s.f.join(' × ')}) = ${esc(fmt(s.need))} CFM, using the WRD catalogue correction factors.</p>
</div></div>
<dl class="sheet-cond">${cond('inlet', 'Air into dryer', '°C')}${cond('amb', 'Plant room', '°C')}${cond('bar', 'Pressure', 'bar g')}<div><dt>Dew point</dt><dd>+3 °C</dd></div></dl>
<h4>Your air line</h4>
<div class="sheet-dia-wrap">${diagram(s)}</div>
<h4>What we would supply</h4>
<div class="scroll-x"><table class="sheet-table"><thead><tr><th>Item</th><th>Model</th><th>Catalogue data</th><th>Why</th></tr></thead><tbody>
${rows.map(r => `<tr>${r.map((c, i) => `<td data-l="${['Item', 'Model', 'Catalogue data', 'Why'][i]}">${esc(c)}</td>`).join('')}</tr>`).join('')}
</tbody></table></div>
<p class="sheet-small">Preliminary selection from your enquiry and our WRD, WMF and WDV catalogue data. Filter and drain sizes follow the catalogue flow ratings. An engineer confirms the final selection, price and delivery before any order.</p>
</article>`;
}
