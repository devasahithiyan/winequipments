/* WebGL model of a Win refrigerated compressed air dryer (WRD) for partials/wrd360.html.
   The outside follows the photograph images/Products/refrigiratedairdryer2.png: a light grey sheet-steel cabinet, a control panel across the top of
   the front (flow diagram, four lamps, red isolator, display), the WIN lettering and the square-mesh condenser guard below it, a perforated
   air intake low on the left side, and four feet. The inside is NOT photographed: the layout, the pipe runs and the proportions are an
   illustration of the parts the catalogue lists (co-axial heat exchanger, compressor, expansion valve, controller, hot gas bypass valve,
   air-cooled condenser). The readout is left blank on purpose, so no dew point or reading is implied; no model number is drawn.
   Built on the same API as dryer3d.js / tower3d.js, so chiller360.js drives it: init(opts) returns { activate, set(ry, rx, state), capture, destroy }.
   No template literals here: the build's minifier mangles them. */
import * as T from 'three';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (t) => t * t * (3 - 2 * t);
const lin = (p, w) => clamp01((p - w[0]) / (w[1] - w[0]));

export async function init(opts) {
  const stage = opts.stage, hotspots = opts.hotspots || [], reduce = !!opts.reduce;
  const check = () => { if (opts.signal && opts.signal.aborted) throw new DOMException('Loading cancelled', 'AbortError'); };
  check();
  try { await document.fonts.load('700 64px Archivo'); } catch (e) { /* Arial fallback */ }
  check();

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || matchMedia('(max-width: 767px)').matches;
  const lite = !!opts.lite || lowEnd;
  const maxPR = Math.min(window.devicePixelRatio || 1, opts.lite ? 1 : lowEnd ? 1.25 : 1.5);
  renderer.setPixelRatio(maxPR);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = T.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setClearColor(0x000000, 0);
  const cvs = renderer.domElement;
  cvs.className = 'c3__canvas';
  cvs.setAttribute('aria-hidden', 'true');

  const scene = new T.Scene();
  const extras = new Set();
  let disposed = false;
  const release = () => {
    if (disposed) return;
    disposed = true;
    const res = new Set(extras);
    scene.traverse((o) => {
      if (o.geometry) res.add(o.geometry);
      (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean).forEach((m) => {
        res.add(m);
        Object.values(m).forEach((v) => { if (v && v.isTexture) res.add(v); });
      });
    });
    res.forEach((r) => r.dispose());
    cvs.remove(); renderer.dispose();
  };
  let cleanup = release;
  try {
  const camera = new T.PerspectiveCamera(32, 1, 0.1, 60);
  const model = new T.Group(); scene.add(model);
  const pause = async () => { await new Promise((r) => setTimeout(r, 0)); check(); };
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const mat = (color, metalness, roughness, extra) => new T.MeshPhysicalMaterial(Object.assign({ color: color, metalness: metalness, roughness: roughness }, extra || {}));
  const canvasTex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; extras.add(t); return t;
  };

  /* ---------- materials: light grey powder coat sampled from the photograph, plain metals inside ---------- */
  const grain = (() => {
    const n = 128, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), px = g.createImageData(n, n); let s = 41;
    for (let i = 0; i < px.data.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; const v = 112 + (s % 60); px.data[i] = px.data[i + 1] = px.data[i + 2] = v; px.data[i + 3] = 255; }
    g.putImageData(px, 0, 0);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(6, 6); extras.add(t); return t;
  })();
  const paintCfg = { clearcoat: 0.25, clearcoatRoughness: 0.5, bumpMap: grain, bumpScale: 0.0025 };
  const paint = mat('#cfd4d6', 0.18, 0.5, paintCfg);
  const panelMats = {};   /* each outer panel gets its own copy, so the cutaway can fade one without the others */
  const panelMat = (id) => { const m = paint.clone(); m.side = T.DoubleSide; panelMats[id] = m; return m; };
  const paintDark = mat('#a9aeb0', 0.4, 0.5);
  const steel = mat('#8e999c', 0.85, 0.36), zinc = mat('#b2bbbc', 0.95, 0.25), cast = mat('#5d6567', 0.7, 0.5);
  const black = mat('#12181b', 0.35, 0.3, { clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const foam = mat('#2d3234', 0, 0.95, { bumpMap: grain, bumpScale: 0.012 });
  const rubber = mat('#1a1e1f', 0, 0.9);
  const copper = mat('#bd683f', 0.88, 0.3), brass = mat('#b0903f', 0.82, 0.32);
  const alu = mat('#aab4b7', 0.9, 0.38);
  const redM = mat('#cf3a22', 0.2, 0.28, { clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const yellowM = mat('#e2b21c', 0.2, 0.4);
  const lampMats = ['#2a9d54', '#2a9d54', '#2a9d54', '#2a9d54'].map((c) => new T.MeshStandardMaterial({ color: c, emissive: new T.Color(c), emissiveIntensity: 0.0, roughness: 0.3 }));

  const group = (parent) => { const g = new T.Group(); (parent || model).add(g); return g; };
  const mesh = (geo, material, parent, x, y, z) => { const m = new T.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0); m.castShadow = !lite; m.receiveShadow = !lite; parent.add(m); return m; };
  const boxCache = new Map();
  const box = (w, h, d, material, parent, x, y, z, bevel) => {
    bevel = bevel === undefined ? 0.012 : bevel;
    const key = [w, h, d, bevel].join(','); let geo = boxCache.get(key);
    if (!geo) {
      const r = Math.min(bevel, w / 5, h / 5, d / 5), a = w / 2 - r, b = h / 2 - r, s = new T.Shape();
      s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
      geo = new T.ExtrudeGeometry(s, { depth: d - 2 * r, steps: 1, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 2 });
      geo.translate(0, 0, -d / 2 + r); boxCache.set(key, geo); extras.add(geo);
    }
    return mesh(geo, material, parent, x, y, z);
  };
  const cyl = (r, h, material, parent, x, y, z, seg) => mesh(new T.CylinderGeometry(r, r, h, seg || 32), material, parent, x, y, z);
  const pipe = (pts, r, material, parent) => {
    const curve = new T.CatmullRomCurve3(pts.map((p) => V(p[0], p[1], p[2])), false, 'centripetal');
    const m = mesh(new T.TubeGeometry(curve, Math.max(20, pts.length * 8), r, 8, false), material, parent);
    m.castShadow = false; return m;
  };

  /* ---------- the unit: 2.0 wide, 2.2 tall, 1.7 deep (WRD 250 S is 900 x 750 x 1000 mm, so the proportions are of that order) ---------- */
  const W = 2.0, H = 2.2, D = 1.7, B = 0.14, TH = 0.035;   /* B = height of the base frame */
  const parts = {
    base: group(), front: group(), left: group(), right: group(), back: group(), top: group(),
    cond: group(), fan: group(), hx: group(), sep: group(), comp: group(), txv: group(), hgb: group(), pipes: group(), ctrl: group()
  };
  const rotor = new T.Object3D();

  await pause();
  /* base: four feet and rails */
  for (const x of [-0.88, 0.88]) for (const z of [-0.72, 0.72]) { box(0.2, B, 0.22, paintDark, parts.base, x, B / 2, z, 0.01); }
  for (const z of [-0.72, 0.72]) box(W - 0.1, 0.06, 0.08, paintDark, parts.base, 0, B + 0.03, z, 0.008);
  for (const x of [-0.88, 0.88]) box(0.08, 0.06, D - 0.2, paintDark, parts.base, x, B + 0.03, 0, 0.008);
  box(W - 0.2, 0.025, D - 0.2, steel, parts.base, 0, B + 0.07, 0, 0.004);

  /* top, back, and the two sides are separate groups so the cutaway and the exploded view can move them */
  const y0 = B + 0.06, hh = H - y0;
  box(W, TH, D, panelMat('top'), parts.top, 0, H - TH / 2, 0, 0.012);
  box(W, hh, TH, panelMat('back'), parts.back, 0, y0 + hh / 2, -D / 2 + TH / 2, 0.01);
  box(TH, hh, D, panelMat('right'), parts.right, W / 2 - TH / 2, y0 + hh / 2, 0, 0.01);
  /* left panel carries the perforated air intake seen low on the photographed unit */
  box(TH, hh, D, panelMat('left'), parts.left, -W / 2 + TH / 2, y0 + hh / 2, 0, 0.01);
  const perfTex = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#fff';
    for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) { g.beginPath(); g.arc(x, y, 4.2, 0, Math.PI * 2); g.fill(); }
  });
  perfTex.wrapS = perfTex.wrapT = T.RepeatWrapping; perfTex.repeat.set(5, 4.2);
  const perfMat = new T.MeshStandardMaterial({ color: '#0c1011', alphaMap: perfTex, transparent: true, depthWrite: false, side: T.DoubleSide, roughness: 0.8 });
  const perf = mesh(new T.PlaneGeometry(1.2, 0.9), perfMat, parts.left, -W / 2 - 0.004, 0.72, 0.0); perf.rotation.y = -Math.PI / 2; perf.castShadow = false; perf.userData.perf = true;
  /* a flat grey back plate behind the perforations (the dark holes show it) */
  const perfBack = mesh(new T.PlaneGeometry(1.2, 0.9), mat('#1a1f21', 0.2, 0.8), parts.left, -W / 2 + 0.03, 0.72, 0); perfBack.rotation.y = Math.PI / 2; perfBack.castShadow = false;

  /* front panel: upper plate with the control panel, WIN lettering, and a framed opening for the square-mesh condenser guard */
  const fz = D / 2 - TH / 2;
  const holeW = 1.46, holeH = 0.96, holeY = 0.12 + 0.44 + B + 0.02;   /* opening centre */
  const fMat = panelMat('front');
  box(W, H - (holeY + holeH / 2) - 0.0, TH, fMat, parts.front, 0, (H + holeY + holeH / 2) / 2, fz, 0.01);   /* above the opening */
  box(W, holeY - holeH / 2 - y0, TH, fMat, parts.front, 0, (holeY - holeH / 2 + y0) / 2, fz, 0.01);          /* below it */
  box((W - holeW) / 2, holeH, TH, fMat, parts.front, -(holeW / 2 + (W - holeW) / 4), holeY, fz, 0.01);
  box((W - holeW) / 2, holeH, TH, fMat, parts.front, (holeW / 2 + (W - holeW) / 4), holeY, fz, 0.01);
  const meshTex = canvasTex(512, 352, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#fff';
    const step = 32, bar = 9;
    for (let y = 0; y < h; y += step) g.fillRect(0, y, w, bar);
    for (let x = 0; x < w; x += step) g.fillRect(x, 0, bar, h);
    g.fillRect(0, 0, w, 9); g.fillRect(0, h - 9, w, 9); g.fillRect(0, 0, 9, h); g.fillRect(w - 9, 0, 9, h);
  });
  const guardMat = new T.MeshStandardMaterial({ color: '#c9ccc7', alphaMap: meshTex, transparent: true, side: T.DoubleSide, roughness: 0.55, metalness: 0.3, depthWrite: false });
  const guard = mesh(new T.PlaneGeometry(holeW, holeH), guardMat, parts.front, 0, holeY, D / 2 - 0.012); guard.castShadow = false;
  box(holeW + 0.06, 0.03, 0.04, paintDark, parts.front, 0, holeY + holeH / 2 + 0.015, D / 2 - 0.02, 0.006);
  box(holeW + 0.06, 0.03, 0.04, paintDark, parts.front, 0, holeY - holeH / 2 - 0.015, D / 2 - 0.02, 0.006);

  /* WIN lettering, as printed on the photographed unit */
  const winTex = canvasTex(512, 160, (g, w, h) => {
    g.fillStyle = '#2d4a9b'; g.font = '700 150px Archivo, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('WIN', w / 2, h / 2 + 8);
  });
  const win = mesh(new T.PlaneGeometry(0.62, 0.194), new T.MeshBasicMaterial({ map: winTex, transparent: true, depthWrite: false }), parts.front, 0, 1.52, D / 2 + 0.002); win.castShadow = false;

  /* control panel across the top of the front, as photographed: green rules, flow diagram, four lamps, red isolator, display */
  await pause();
  const panelW = 1.7, panelH = 0.4, panelY = 1.93, panelZ = D / 2 + 0.006;
  const panelTex = canvasTex(1360, 320, (g, w, h) => {
    g.fillStyle = '#f2f4ee'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2f9a45'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
    g.lineWidth = 3; g.beginPath(); g.moveTo(0, h - 34); g.lineTo(w, h - 34); g.stroke();
    /* flow diagram, redrawn in simplified form */
    g.strokeStyle = '#46506a'; g.lineWidth = 3; g.fillStyle = '#46506a';
    g.strokeRect(50, 52, 78, 64); g.strokeRect(170, 66, 50, 100); g.beginPath(); g.arc(255, 190, 26, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(128, 84); g.lineTo(170, 84); g.moveTo(220, 130); g.lineTo(255, 130); g.lineTo(255, 164); g.moveTo(50, 84); g.lineTo(26, 84); g.lineTo(26, 220); g.lineTo(255, 220); g.stroke();
    g.fillStyle = '#2f6fcf'; g.fillRect(40, 232, 150, 5); g.fillStyle = '#d6532b'; g.fillRect(40, 246, 150, 5);
    g.fillStyle = '#273049'; g.font = '600 24px Archivo, Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    ['POWER', 'COMPRESSOR', 'FAN MOTOR', 'DRAIN VALVE'].forEach((t, i) => g.fillText(t, 420, 62 + i * 48));
    g.textAlign = 'right'; g.font = '700 22px Archivo, Arial, sans-serif'; g.fillStyle = '#4b5365'; g.fillText('REFRIGERATED AIR DRYER', w - 36, 40);
  });
  const panel = mesh(new T.PlaneGeometry(panelW, panelH), new T.MeshStandardMaterial({ map: panelTex, roughness: 0.55, metalness: 0.05 }), parts.ctrl, 0, panelY, panelZ); panel.castShadow = false;
  const lampX = -panelW / 2 + (395 / 1360) * panelW;
  lampMats.forEach((m, i) => { const l = mesh(new T.SphereGeometry(0.014, 16, 12), m, parts.ctrl, lampX, panelY + panelH / 2 - (62 + i * 48) / 320 * panelH, panelZ + 0.008); l.castShadow = false; });
  /* isolator: yellow plate and red handle */
  const isoX = 0.28, isoY = panelY - 0.02;
  cyl(0.075, 0.014, yellowM, parts.ctrl, isoX, isoY, panelZ + 0.01, 32).rotation.x = Math.PI / 2;
  const knob = box(0.07, 0.03, 0.045, redM, parts.ctrl, isoX, isoY, panelZ + 0.034, 0.006);
  /* display window, left blank: no reading is implied */
  const dispX = 0.62;
  box(0.2, 0.1, 0.016, black, parts.ctrl, dispX, isoY + 0.02, panelZ + 0.008, 0.004);
  const glass = mesh(new T.PlaneGeometry(0.15, 0.06), new T.MeshStandardMaterial({ color: '#04090b', roughness: 0.15, metalness: 0.6 }), parts.ctrl, dispX, isoY + 0.02, panelZ + 0.0175); glass.castShadow = false;
  for (let i = 0; i < 3; i++) cyl(0.011, 0.01, black, parts.ctrl, dispX - 0.06 + i * 0.06, isoY - 0.06, panelZ + 0.008, 12).rotation.x = Math.PI / 2;
  parts.ctrl.userData.home = parts.ctrl.position.clone();

  await pause();
  /* ---------- inside (illustration) ---------- */
  /* air-cooled condenser: aluminium plate-fin block behind the guard, with a shroud and a fan */
  const finTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#323a3d'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = '#7d898d'; g.fillRect(0, y, w, 3); g.fillStyle = '#1a2023'; g.fillRect(0, y + 5, w, 2); }
    for (let x = 12; x < w; x += 48) { g.fillStyle = '#7d5338'; g.fillRect(x, 0, 2, h); }
  });
  const finMat = new T.MeshStandardMaterial({ map: finTex, roughness: 0.5, metalness: 0.6 });
  const condZ = 0.58;
  mesh(new T.BoxGeometry(1.5, 1.04, 0.14), finMat, parts.cond, 0, holeY, condZ);
  box(1.56, 0.04, 0.2, steel, parts.cond, 0, holeY + 0.54, condZ, 0.006); box(1.56, 0.04, 0.2, steel, parts.cond, 0, holeY - 0.54, condZ, 0.006);
  box(0.04, 1.08, 0.2, steel, parts.cond, -0.78, holeY, condZ, 0.006); box(0.04, 1.08, 0.2, steel, parts.cond, 0.78, holeY, condZ, 0.006);
  /* fan behind the condenser: shroud ring, motor, five blades */
  const fanZ = 0.4;
  const ring = mesh(new T.TorusGeometry(0.46, 0.035, 10, 40), cast, parts.fan, 0, holeY, fanZ); ring.castShadow = false;
  box(1.0, 0.04, 0.12, cast, parts.fan, 0, holeY + 0.5, fanZ, 0.006); box(1.0, 0.04, 0.12, cast, parts.fan, 0, holeY - 0.5, fanZ, 0.006);
  parts.fan.add(rotor); rotor.position.set(0, holeY, fanZ);
  const hub = mesh(new T.CylinderGeometry(0.1, 0.1, 0.12, 24), black, rotor, 0, 0, 0); hub.rotation.x = Math.PI / 2;
  for (let i = 0; i < 5; i++) {
    const bl = mesh(new T.BoxGeometry(0.34, 0.14, 0.012), mat('#2a3033', 0.2, 0.6), rotor, 0, 0, 0);
    bl.rotation.z = i * Math.PI * 2 / 5; bl.rotation.x = 0.35; bl.position.set(Math.cos(i * Math.PI * 2 / 5) * 0.26, Math.sin(i * Math.PI * 2 / 5) * 0.26, 0); bl.castShadow = false;
  }
  mesh(new T.CylinderGeometry(0.1, 0.1, 0.16, 24), black, parts.fan, 0, holeY, fanZ - 0.1).rotation.x = Math.PI / 2;
  for (const dx of [-0.3, 0.3]) box(0.04, 0.4, 0.04, cast, parts.fan, dx, holeY - 0.28, fanZ - 0.12, 0.004);

  /* compressor: hermetic can on the left, where the cutaway looks in */
  const cx = -0.52, cz = -0.12;
  cyl(0.21, 0.52, black, parts.comp, cx, B + 0.07 + 0.3, cz, 36);
  const dome = mesh(new T.SphereGeometry(0.21, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), black, parts.comp, cx, B + 0.07 + 0.56, cz);
  box(0.12, 0.1, 0.1, steel, parts.comp, cx + 0.2, B + 0.07 + 0.5, cz, 0.008);
  for (const a of [0, 2.1, 4.2]) box(0.05, 0.03, 0.12, cast, parts.comp, cx + Math.cos(a) * 0.2, B + 0.08, cz + Math.sin(a) * 0.2, 0.004);
  pipe([[cx, B + 0.07 + 0.72, cz], [cx, B + 0.07 + 0.95, cz + 0.05]], 0.022, copper, parts.comp);
  pipe([[cx - 0.2, B + 0.07 + 0.35, cz], [cx - 0.3, B + 0.07 + 0.35, cz - 0.05]], 0.03, copper, parts.comp);

  /* co-axial heat exchanger: foam-encapsulated drum with air connections (pre-cooler / evaporator / re-heater in one) */
  const hx0 = 0.3, hz0 = -0.25;
  cyl(0.32, 1.1, foam, parts.hx, hx0, B + 0.07 + 0.6, hz0, 40);
  cyl(0.33, 0.04, steel, parts.hx, hx0, B + 0.07 + 0.07, hz0, 40); cyl(0.33, 0.04, steel, parts.hx, hx0, B + 0.07 + 1.13, hz0, 40);
  for (let k = 0; k < 3; k++) { const band = cyl(0.325, 0.012, zinc, parts.hx, hx0, B + 0.07 + 0.3 + k * 0.38, hz0, 40); band.castShadow = false; }
  /* moisture separator and automatic drain, next to it */
  const sx = -0.2, sz = -0.5;
  cyl(0.14, 0.62, steel, parts.sep, sx, B + 0.07 + 0.42, sz, 28);
  mesh(new T.SphereGeometry(0.14, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), steel, parts.sep, sx, B + 0.07 + 0.73, sz);
  const dv = group(parts.sep); dv.position.set(sx, B + 0.1, sz);
  cyl(0.045, 0.1, brass, dv, 0, 0, 0, 16); cyl(0.06, 0.09, black, dv, 0, 0.1, 0, 16);

  /* expansion valve (brass body on the evaporator inlet) and hot gas bypass valve (brass with a red-capped adjuster) */
  box(0.1, 0.09, 0.09, brass, parts.txv, 0.02, 1.56, 0.12, 0.008); cyl(0.03, 0.12, brass, parts.txv, 0.02, 1.66, 0.12, 14);
  mesh(new T.TorusGeometry(0.05, 0.008, 6, 16), copper, parts.txv, -0.04, 1.5, 0.12);
  box(0.12, 0.1, 0.1, brass, parts.hgb, -0.42, 1.2, 0.22, 0.008); cyl(0.04, 0.12, redM, parts.hgb, -0.42, 1.31, 0.22, 16);
  cyl(0.03, 0.1, brass, parts.hgb, -0.42, 1.11, 0.22, 12);

  /* copper refrigerant lines, and the compressed-air pipes out through the back (illustration) */
  pipe([[cx, 1.2, cz + 0.05], [cx + 0.1, 1.28, 0.3], [0.7, 1.15, 0.56]], 0.022, copper, parts.pipes);
  pipe([[-0.72, 0.4, 0.58], [-0.55, 0.3, 0.3], [-0.1, 0.9, 0.18], [0.0, 1.5, 0.12]], 0.02, copper, parts.pipes);
  pipe([[0.14, 1.56, 0.06], [0.3, 1.45, -0.25]], 0.02, copper, parts.pipes);
  pipe([[0.2, 0.32, -0.12], [-0.3, 0.3, -0.1], [cx - 0.2, 0.42, cz - 0.04]], 0.026, copper, parts.pipes);
  pipe([[0.7, 0.45, -D / 2 - 0.1], [0.7, 0.45, -0.5], [0.42, 0.45, -0.3], [0.3, 0.5, -0.25]], 0.07, steel, parts.pipes);
  pipe([[0.5, 1.85, -D / 2 - 0.1], [0.5, 1.85, -0.7], [0.5, 1.5, -0.5], [0.4, 1.0, -0.4]], 0.07, steel, parts.pipes);
  for (const x of [0.7, 0.5]) { const y = x === 0.7 ? 0.45 : 1.85; const fl = cyl(0.11, 0.025, zinc, parts.pipes, x, y, -D / 2 - 0.09, 24); fl.rotation.x = Math.PI / 2; }
  /* the dryer's shell-less lamp: warm light that comes up as it opens */
  const lamp = new T.PointLight('#fff1dc', 0, 5, 2); lamp.position.set(0, 1.4, 0.2); model.add(lamp);

  /* ---------- light ---------- */
  const studio = new T.Scene(); studio.background = new T.Color('#6a7778');
  studio.add(new T.Mesh(new T.BoxGeometry(14, 12, 14), new T.MeshBasicMaterial({ color: '#5b6666', side: T.BackSide })));
  for (const l of [[-4, 4, 2, 4, 7, Math.PI / 2], [4, 3, 0, 3, 6, -Math.PI / 2], [0, 5, -3, 7, 3, 0]]) {
    const m = new T.Mesh(new T.PlaneGeometry(l[3], l[4]), new T.MeshBasicMaterial({ color: '#fff8e7' })); m.position.set(l[0], l[1], l[2]); m.rotation.y = l[5]; studio.add(m);
  }
  const pmrem = new T.PMREMGenerator(renderer), envTarget = pmrem.fromScene(studio, 0.08); extras.add(envTarget);
  scene.environment = envTarget.texture; scene.environmentIntensity = 0.7; pmrem.dispose();
  studio.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  scene.add(new T.HemisphereLight('#e4efee', '#4f5754', 1.4));
  const key = new T.DirectionalLight('#fff2da', 3.2); key.position.set(-3.4, 7, 4.6); key.castShadow = !lite;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 4, bottom: -2.4, near: 2, far: 18 });
  key.shadow.normalBias = 0.02; key.shadow.bias = -0.0004; key.shadow.radius = 8; key.shadow.blurSamples = 14; scene.add(key);
  const fillL = new T.DirectionalLight('#c0e3ff', 1.3); fillL.position.set(4, 3, -2); scene.add(fillL);
  const frontLight = new T.DirectionalLight('#e1f0de', 1.0); frontLight.position.set(1, 2, 6); scene.add(frontLight);
  const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({ opacity: 0.16 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  /* soft contact shadow under the base: one radial-gradient plane, cheap on phones */
  const softTex = canvasTex(128, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,0.55)'); r.addColorStop(0.55, 'rgba(0,0,0,0.25)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  const contact = new T.Mesh(new T.PlaneGeometry(3.6, 3.3), new T.MeshBasicMaterial({ map: softTex, transparent: true, depthWrite: false })); contact.rotation.x = -Math.PI / 2; contact.position.y = 0.004; contact.renderOrder = 1; model.add(contact);

  await pause();
  /* ---------- how it works: dashes flowing along the paths (illustrative; the real internal piping is not photographed) ---------- */
  const flow = group();
  const flowItems = [];
  const flowMat = (hex, repeat) => new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color(hex) }, uOpacity: { value: 0 }, uRepeat: { value: repeat }, uSpeed: { value: reduce ? 0 : 0.9 } },
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uTime;\nuniform float uOpacity;\nuniform float uRepeat;\nuniform float uSpeed;\nuniform vec3 uColor;\nvarying vec2 vUv;\nvoid main() {\n  float s = fract(vUv.x * uRepeat - uTime * uSpeed);\n  float a = smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.55, 0.7, s));\n  gl_FragColor = vec4(uColor, a * uOpacity);\n}'
  });
  const flowPath = (pts, hex, steps, dim) => {
    const curve = new T.CatmullRomCurve3(pts.map((q) => V(q[0], q[1], q[2])), false, 'centripetal');
    const m = new T.Mesh(new T.TubeGeometry(curve, Math.max(40, pts.length * 16), 0.035, 8, false), flowMat(hex, curve.getLength() / 0.2));
    m.renderOrder = 10; m.userData.flow = true; m.frustumCulled = false; flow.add(m); flowItems.push({ m: m, steps: steps, dim: dim || [] });
  };
  const C = { wet: '#f39a3d', cold: '#36d1ff', dry: '#2f8bff', ref: '#c79bff' };
  flowPath([[0.7, 0.45, -0.95], [0.7, 0.45, -0.5], [0.42, 0.45, -0.3], [0.3, 0.5, -0.25], [0.3, 1.0, -0.25], [0.3, 1.45, -0.25]], C.wet, [1], [2, 3, 4]);
  flowPath([[0.3, 1.45, -0.25], [0.3, 1.68, -0.3], [0.0, 1.74, -0.45], [-0.2, 1.52, -0.5], [-0.2, 1.2, -0.5]], C.cold, [2], [3, 4]);
  flowPath([[-0.2, 1.2, -0.5], [-0.2, 0.95, -0.5], [-0.2, 0.6, -0.5], [-0.2, 0.42, -0.5]], C.cold, [3], [4]);
  flowPath([[-0.2, 0.95, -0.5], [0.05, 0.95, -0.65], [0.5, 0.95, -0.6], [0.5, 1.5, -0.5], [0.5, 1.85, -0.7], [0.5, 1.85, -0.95]], C.dry, [4], [1]);
  flowPath([[-0.52, 1.25, -0.12], [-0.4, 1.3, 0.3], [0.7, 1.15, 0.56]], C.ref, [5], [1, 2, 3, 4]);
  flowPath([[-0.72, 0.4, 0.58], [-0.55, 0.3, 0.3], [-0.1, 0.9, 0.18], [0.0, 1.5, 0.12], [0.3, 1.45, -0.2]], C.ref, [5], [1, 2, 3, 4]);
  flowPath([[0.2, 0.32, -0.12], [-0.3, 0.3, -0.1], [-0.72, 0.42, -0.16]], C.ref, [5], [1, 2, 3, 4]);
  const glowTex = softTex;
  const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: '#36d1ff', transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
  glow.position.set(-0.2, 0.32, -0.5); glow.scale.set(0.55, 0.55, 1); glow.visible = false; glow.renderOrder = 12; model.add(glow);

  /* ---------- hotspot anchors ---------- */
  const anchor = (obj, p, n) => ({ obj: obj, p: V(p[0], p[1], p[2]), n: V(n[0], n[1], n[2]).normalize() });
  const CLOSED = {
    1: anchor(model, [-W / 2, 1.3, -0.1], [-1, 0, 0]),
    2: anchor(model, [-W / 2, 0.55, 0.45], [-1, 0, 0.1]),
    3: anchor(model, [-W / 2, 1.7, 0.2], [-1, 0, 0.2]),
    4: anchor(parts.ctrl, [0.6, panelY + 0.02, panelZ + 0.03], [0, 0, 1]),
    5: anchor(model, [-W / 2, 1.1, 0.55], [-1, 0, 0.3]),
    6: anchor(model, [0.55, 0.8, D / 2], [0, 0, 1])
  };
  const OPENA = Object.assign({}, CLOSED, {
    1: anchor(parts.hx, [0.3, 1.3, -0.25 + 0.34], [-0.4, 0, 1]),
    2: anchor(parts.comp, [-0.52, 0.95, -0.12], [-0.6, 0.4, 0.9]),
    3: anchor(parts.txv, [0.02, 1.7, 0.12], [-0.4, 0.5, 1]),
    5: anchor(parts.hgb, [-0.42, 1.38, 0.22], [-0.4, 0.5, 1]),
    6: anchor(parts.cond, [0.0, holeY + 0.1, condZ + 0.08], [0, 0, 1])
  });
  const EXPL = Object.assign({}, OPENA);

  /* ---------- isolate: the chosen part stays solid, the rest turns to a pale ghost ---------- */
  const ghost = new T.MeshBasicMaterial({ color: '#a9bccb', transparent: true, opacity: 0.12, depthWrite: false });
  const PART_GROUPS = { 1: [parts.hx, parts.sep], 2: [parts.comp], 3: [parts.txv], 4: [parts.ctrl], 5: [parts.hgb], 6: [parts.cond, parts.fan] };
  let isolated = 0;
  const applyIsolate = (n) => {
    if (n === isolated) return;
    isolated = n;
    const keepSet = new Set(PART_GROUPS[n] || []);
    const inKept = (o) => { for (let q = o; q && q !== model; q = q.parent) if (keepSet.has(q)) return true; return false; };
    model.traverse((o) => {
      if (!o.isMesh || o.userData.flow || o === contact) return;
      if (!o.userData.mat) { o.userData.mat = o.material; o.userData.cast = o.castShadow; }
      const solid = !n || inKept(o);
      o.material = solid ? o.userData.mat : ghost;
      o.castShadow = solid ? o.userData.cast : false;
    });
  };

  /* ---------- exploded view: each group slides out, dashed guides join it to where it sat ---------- */
  const OFFS = {
    top: [0, 1.15, 0], back: [0, 0, -1.3], left: [-1.4, 0, 0], right: [1.4, 0, 0], front: [0, 0, 1.55], ctrl: [0, 0, 1.55],
    cond: [0, 0, 0.9], fan: [0, 0, 0.45], hx: [0.55, 0.15, -0.3], sep: [-0.1, -0.1, -0.7], comp: [-0.7, 0, 0.15], txv: [0.2, 0.75, 0.2], hgb: [-0.5, 0.65, 0.4], pipes: [0, -0.01, 0]
  };
  const guideMat = new T.LineDashedMaterial({ color: '#7c9a8b', transparent: true, opacity: 0.5, dashSize: 0.065, gapSize: 0.045 });
  const guides = [];
  Object.keys(OFFS).forEach((k) => {
    if (k === 'pipes' || k === 'ctrl') return;
    const line = new T.Line(new T.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, 0)]), guideMat);
    line.visible = false; line.frustumCulled = false; model.add(line); guides.push({ line: line, k: k });
  });
  const CENTRE = { top: [0, H, 0], back: [0, 1.2, -D / 2], left: [-W / 2, 1.2, 0], right: [W / 2, 1.2, 0], front: [0, 1.2, D / 2], cond: [0, holeY, condZ], fan: [0, holeY, fanZ], hx: [hx0, 0.9, hz0], sep: [sx, 0.6, sz], comp: [cx, 0.5, cz], txv: [0.02, 1.6, 0.12], hgb: [-0.42, 1.2, 0.22] };

  /* ---------- state, camera, layout ---------- */
  const target = V(0, 1.2, 0);
  const st = { open: 0, explode: 0, flow: 0, step: 1, zoom: 1, focus: 0, lift: true, inset: 0, isolate: 0 };
  let viewW = 1, viewH = 1, baseDist = 8, dist = 8, elev = 12 * Math.PI / 180, shapeDirty = true, shadowDirty = true, flowTime = 0, fanSpeed = 0.5;
  const placeCamera = () => {
    const x = ease(st.explode), f = ease(st.flow);
    const inset = Math.min(st.inset * f, viewH * 0.55);
    dist = baseDist * (1 + 0.32 * x + (st.inset ? 0.02 : st.lift ? 0.12 : 0.04) * f) * st.zoom * (viewH / (viewH - inset));
    const ty = target.y + 0.1 * x + st.focus - (!st.lift || st.inset ? 0 : 0.3) * f;
    camera.position.set(0, ty + dist * Math.sin(elev), dist * Math.cos(elev));
    camera.lookAt(0, ty, 0);
    if (inset > 0.5) camera.setViewOffset(viewW, viewH, 0, inset / 2, viewW, viewH); else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  };
  const frameFor = (w, h) => {
    viewW = w; viewH = h;
    camera.aspect = w / h;
    /* The poster is a 4:5 capture. Match object-fit: contain at every stage size. */
    const half = Math.tan(32 * Math.PI / 360), ref = 4 / 5;
    baseDist = Math.max(1.3 / half, 1.5 / (half * ref)) + 0.6;
    camera.fov = 2 * Math.atan(half * Math.max(1, ref / camera.aspect)) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    placeCamera();
  };
  const fit = () => { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); frameFor(w, h); };
  const setFade = (m, o) => { m.opacity = o; const tr = o < 0.999; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } };
  const applyState = () => {
    const o = ease(st.open), x = ease(st.explode), f = ease(st.flow);
    const cut = Math.max(o, f);
    /* cutaway: the side that faces the viewer, and the top, fade away; they come back as separate pieces in the exploded view */
    const sOp = 1 - cut * (1 - x);
    setFade(panelMats.left, sOp); setFade(panelMats.top, sOp);
    parts.left.visible = parts.top.visible = sOp > 0.01;
    parts.left.traverse((q) => { if (q.isMesh) q.castShadow = !lite && sOp > 0.5; });
    parts.top.traverse((q) => { if (q.isMesh) q.castShadow = !lite && sOp > 0.5; });
    guardMat.opacity = 1;
    lamp.intensity = 2.6 * ease(lin(st.open, [0.25, 0.75])) + 1.2 * f;
    Object.keys(OFFS).forEach((k) => {
      const g = parts[k], v = OFFS[k];
      if (k === 'ctrl') { g.position.set(v[0] * x, v[1] * x, v[2] * x); return; }
      g.position.set(v[0] * x, v[1] * x, v[2] * x);
    });
    /* the control panel is part of the front panel: it travels with it */
    guideMat.opacity = 0.5 * x;
    guides.forEach((gd) => {
      gd.line.visible = x > 0.02;
      if (!gd.line.visible) return;
      const c = CENTRE[gd.k], v = OFFS[gd.k], pos = gd.line.geometry.attributes.position;
      pos.setXYZ(0, c[0], c[1], c[2]); pos.setXYZ(1, c[0] + v[0] * x, c[1] + v[1] * x, c[2] + v[2] * x); pos.needsUpdate = true; gd.line.computeLineDistances();
    });
    flowItems.forEach((it) => { const on = it.steps.indexOf(st.step) >= 0; it.m.material.uniforms.uOpacity.value = f * (on ? 1 : it.dim.indexOf(st.step) >= 0 ? 0.28 : 0.07); });
    flow.visible = f > 0.002;
    applyIsolate(st.isolate);
    shapeDirty = true;
  };
  const animateFlow = () => {
    const f = ease(st.flow);
    flowItems.forEach((it) => { it.m.material.uniforms.uTime.value = flowTime; });
    const pulse = f * (st.step === 3 ? 0.45 + 0.25 * Math.sin(flowTime * 5) : 0);
    glow.material.opacity = pulse; glow.visible = pulse > 0.01;
  };

  const layer = document.createElement('div');
  layer.className = 'c3__hsl';
  layer.setAttribute('aria-hidden', 'true');
  const homes = hotspots.map((el) => ({ el: el, parent: el.parentNode, next: el.nextSibling }));
  const v = V(0, 0, 0), nW = V(0, 0, 0), toCam = V(0, 0, 0);
  const project = (a, w, h) => {
    v.copy(a.p).applyMatrix4(a.obj.matrixWorld);
    nW.copy(a.n).transformDirection(a.obj.matrixWorld);
    toCam.copy(camera.position).sub(v).normalize();
    const facing = nW.dot(toCam);
    v.project(camera);
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, facing: facing };
  };
  const placeHotspots = () => {
    const w = stage.clientWidth, h = stage.clientHeight, sp = ease(st.open), set = st.explode > 0.3 ? EXPL : sp >= 0.5 ? OPENA : CLOSED;
    const hideAll = st.flow > 0.2;
    hotspots.forEach((el, k) => {
      const a = set[el.dataset.hs];
      if (!a) return;
      const fade = sp >= 0.5 ? clamp01((sp - 0.55 - k * 0.04) / 0.1) : clamp01((0.38 - sp) / 0.1);
      const q = project(a, w, h);
      const away = hideAll || (isolated && el.dataset.hs !== String(isolated)) || (st.explode < 0.98 && q.facing < 0.05) || fade < 0.2 || q.x < 14 || q.x > w - 14 || q.y < 14 || q.y > h - 14;
      el.classList.toggle('is-away', away);
      el.style.opacity = away ? '' : fade.toFixed(2);
      el.style.left = q.x.toFixed(1) + 'px';
      el.style.top = q.y.toFixed(1) + 'px';
    });
  };

  /* ---------- render loop: on demand; the fan and the flow keep it running while they move ---------- */
  let raf = 0, need = true, inView = true, last = 0, alive = true;
  let activated = !opts.deferAnimation;
  const spin = !reduce;
  const draw = () => {
    scene.updateMatrixWorld();
    if (shadowDirty && !lite) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    placeHotspots();
    if (st.flow > 0.002) animateFlow();
    renderer.render(scene, camera);
  };
  let level = 0, slow = 0, frames = 0;
  const degrade = () => { level++; renderer.setPixelRatio(level === 1 ? Math.min(maxPR, 1) : 0.75); fit(); shadowDirty = true; need = true; };
  let active = performance.now(), sinceDraw = 0;
  const IDLE = 12000;
  const tick = (t) => {
    raf = 0;
    if (!alive) return;
    const raw = last ? t - last : 0;
    const dt = Math.min(50, raw); last = t;
    const wind = clamp01(1 - (t - active - IDLE) / 1500);
    const spinning = activated && spin && inView && fanSpeed * wind > 0.002;
    const flowing = activated && inView && st.flow > 0.002 && !reduce;
    sinceDraw += raw;
    if (spinning) rotor.rotation.z -= dt * 0.008 * fanSpeed * wind;
    if (flowing) flowTime += dt / 1000;
    const ambientOnly = !need && !flowing;
    if ((spinning || flowing) && !(ambientOnly && sinceDraw < 30)) need = true;
    if (need) {
      const t0 = performance.now();
      draw(); need = false; sinceDraw = 0;
      if (level < 2 && raw > 0) {
        frames++;
        if (raw > 28 || performance.now() - t0 > 20) slow++;
        if (frames >= 30) { if (slow > 12) degrade(); frames = slow = 0; }
      }
    }
    if ((spinning || flowing) && !document.hidden) raf = requestAnimationFrame(tick); else last = 0;
  };
  const request = () => { if (!raf && alive) raf = requestAnimationFrame(tick); };

  stage.insertBefore(cvs, stage.firstChild);
  stage.appendChild(layer);
  hotspots.forEach((el) => layer.appendChild(el));
  fit();
  const ro = new ResizeObserver(() => { fit(); need = true; request(); });
  ro.observe(stage);
  const io = new IntersectionObserver((en) => { inView = en[en.length - 1].isIntersecting; if (inView) { active = performance.now(); need = true; request(); } }, { threshold: 0.05 });
  io.observe(stage);
  const onVis = () => { if (!document.hidden) request(); };
  document.addEventListener('visibilitychange', onVis);
  const destroy = () => {
    if (!alive) return;
    alive = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    if (opts.signal) opts.signal.removeEventListener('abort', destroy);
    homes.forEach((hm) => { hm.el.removeAttribute('style'); hm.el.classList.remove('is-away'); hm.parent.insertBefore(hm.el, hm.next && hm.next.parentNode === hm.parent ? hm.next : null); });
    layer.remove();
    release();
  };
  cleanup = destroy;
  if (opts.signal) opts.signal.addEventListener('abort', destroy, { once: true });
  cvs.addEventListener('webglcontextlost', (e) => { e.preventDefault(); destroy(); if (opts.onLost) opts.onLost(); });
  layer.addEventListener('click', (e) => { const hs = e.target.closest('.c3__hs'); if (hs && opts.onSelect) opts.onSelect(hs.dataset.hs); });
  if (lite) {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.isMeshPhysicalMaterial) { m.clearcoat = 0; m.needsUpdate = true; } });
    });
  }
  const initial = opts.initialView || { ry: 28, rx: -12, zoom: 1 };
  model.rotation.y = initial.ry * Math.PI / 180;
  elev = -initial.rx * Math.PI / 180;
  st.zoom = initial.zoom || 1;
  lampMats.forEach((m, i) => { m.emissiveIntensity = 0; });
  applyState(); placeCamera();
  await pause();
  opts.onPhase && opts.onPhase('preparing');
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* compiled on first draw instead */ }
  check();
  if (!alive) return null;
  draw();
  request();

  return {
    activate() { activated = true; active = performance.now(); request(); },
    /* state: { open, explode, flow (0..1), step (1-5), zoom (0.5-1.25), focus, lift, inset, isolate (0 or part number) } */
    set(ry, rx, s) {
      const rot = ry * Math.PI / 180;
      if (rot !== model.rotation.y) { model.rotation.y = rot; shadowDirty = true; }
      active = performance.now();
      elev = -rx * Math.PI / 180;
      s = s || {};
      const next = { open: clamp01(s.open || 0), explode: clamp01(s.explode || 0), flow: clamp01(s.flow || 0), step: s.step === undefined ? 1 : s.step, zoom: Math.max(0.5, Math.min(1.25, s.zoom || 1)), focus: Math.max(-1.6, Math.min(1.6, Number(s.focus) || 0)), lift: s.lift !== false, inset: Math.max(0, Number(s.inset) || 0), isolate: s.isolate || 0 };
      const changed = next.open !== st.open || next.explode !== st.explode || next.flow !== st.flow || next.step !== st.step || next.isolate !== st.isolate;
      Object.assign(st, next);
      if (changed) applyState();
      placeCamera();
      need = true; request();
    },
    capture(w, h, background, fanAngle, time) {
      if (fanAngle !== undefined) rotor.rotation.z = fanAngle;
      if (time !== undefined) flowTime = time;
      const pr = renderer.getPixelRatio();
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); frameFor(w, h);
      shapeDirty = true; shadowDirty = true; draw();
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const g = out.getContext('2d');
      if (background) { g.fillStyle = background; g.fillRect(0, 0, w, h); }
      g.drawImage(cvs, 0, 0, w, h);
      const set = st.explode > 0.3 ? EXPL : ease(st.open) >= 0.5 ? OPENA : CLOSED;
      const spots = hotspots.map((el) => { const q = project(set[el.dataset.hs], w, h); return { n: el.dataset.hs, x: q.x, y: q.y, visible: st.explode > 0.98 || q.facing > 0.05 }; });
      renderer.setPixelRatio(pr); fit(); shapeDirty = true; need = true; request();
      return { canvas: out, spots: spots };
    },
    destroy: destroy
  };
  } catch (e) { cleanup(); throw e; }
}
