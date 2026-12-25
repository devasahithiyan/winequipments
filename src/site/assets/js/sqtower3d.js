/* WebGL model of a Win square FRP cooling tower for partials/sqtower360.html.
   The outside follows the photographs images/Products/Squarecoolingtower1.png and images/works/square-tower-*.jpg (square walls of ribbed
   blue FRP panels, louvered air inlets low on every side, a hip roof that rounds off into the fan stack, a plinth basin, a flanged hot water inlet
   high on a side wall). The inside (header, spray nozzles, fill, drift eliminators, fan, motor) and the water and air paths are illustrations: the
   inside is not photographed. Only labels visible on the real unit are drawn (the WIN EQUIPMENTS sticker on the stack and a plain nameplate).
   No model number, rating or reading is implied. Built on the same renderer, lighting, loading and capture code as tower3d.js;
   chiller360.js (configured from the page) owns drag / keys / modes / parts-list state and calls view.set(ry, rx, state).
   No template literals here: the build's minifier mangles them. */
import * as T from 'three';
import { mergeGeometries } from '/js/vendor/BufferGeometryUtils.js?v=170';

/* the lamp inside comes up as the casing opens */
const WIN = { light: [0.2, 0.7] };
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (t) => t * t * (3 - 2 * t);
const lin = (p, w) => clamp01((p - w[0]) / (w[1] - w[0]));
const phase = (p, w) => ease(lin(p, w));
const backOut = (t) => { const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };   /* small overshoot, settles at 1 */
export async function init(opts) {
  const stage = opts.stage, hotspots = opts.hotspots || [], reduce = !!opts.reduce;
  const check = () => { if (opts.signal?.aborted) throw new DOMException('Loading cancelled', 'AbortError'); };
  check();
  try { await document.fonts.load('700 64px Archivo'); } catch (e) { /* Arial fallback */ }
  check();

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  /* phones and small CPUs render at a lower pixel ratio; desktops up to 1.5 (Retina at 2x costs 4x the pixels for little gain) */
  const lowEnd = (navigator.hardwareConcurrency || 4) <= 4 || matchMedia('(max-width: 767px)').matches;
  /* lite (phones, tablets, low-end PCs): no shadow map, no clearcoat or surface maps, pixel ratio 1 */
  const lite = !!opts.lite || lowEnd;
  const maxPR = Math.min(window.devicePixelRatio || 1, opts.lite ? 1 : lowEnd ? 1.25 : 1.5);
  renderer.setPixelRatio(maxPR);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.NeutralToneMapping;   /* photographic roll-off that keeps the paint's saturation */
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;   /* shadows re-render only when the model moves, not for the spinning fan */
  renderer.setClearColor(0x000000, 0);
  const cvs = renderer.domElement;
  cvs.className = 'c3__canvas';
  cvs.setAttribute('aria-hidden', 'true');

  const scene = new T.Scene();
  let disposed = false;
  const extras = new Set();
  const release = () => {
    if (disposed) return;
    disposed = true;
    const resources = new Set(extras);
    scene.traverse((o) => {
      if (o.geometry) resources.add(o.geometry);
      if (o.shadow) o.shadow.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean).forEach((m) => {
        resources.add(m);
        Object.values(m).forEach((v) => { if (v?.isTexture) resources.add(v); });
      });
    });
    resources.forEach((r) => r.dispose());
    cvs.remove(); renderer.dispose();
  };
  let cleanup = release;
  try {
  const camera = new T.PerspectiveCamera(32, 1, 0.1, 60);
  const model = new T.Group(); scene.add(model);
  const geometryCache = new Map();
  /* building the model is split into chunks with a yield between them, so a slow phone keeps scrolling while it builds */
  const pause = async () => { await new Promise((r) => setTimeout(r, 0)); check(); };
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const mat = (color, metalness, roughness, extra) => new T.MeshPhysicalMaterial(Object.assign({ color, metalness, roughness }, extra || {}));

  /* fine stochastic surface height for the powder coat and foam texture seen in the photos */
  const noise = document.createElement('canvas'); noise.width = noise.height = 128;
  const nctx = noise.getContext('2d'), px = nctx.createImageData(128, 128);
  let seed = 41;
  for (let i = 0; i < px.data.length; i += 4) { seed = (seed * 1664525 + 1013904223) >>> 0; const v = 110 + (seed % 70); px.data[i] = px.data[i + 1] = px.data[i + 2] = v; px.data[i + 3] = 255; }
  nctx.putImageData(px, 0, 0);
  const grain = new T.CanvasTexture(noise); grain.wrapS = grain.wrapT = T.RepeatWrapping; grain.repeat.set(5, 5);

  /* bump textures: random blobs, blurred, turned into a tileable normal map (powder coat, cast iron, foam) */
  const bumps = (count, rMin, rMax, blur, strength, repeat, seed) => {
    const n = 256, a = document.createElement('canvas'), b = document.createElement('canvas');
    a.width = a.height = b.width = b.height = n;
    const ga = a.getContext('2d'), gb = b.getContext('2d');
    ga.fillStyle = '#808080'; ga.fillRect(0, 0, n, n);
    let sd = seed;
    const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < count; i++) {
      const v = Math.round(95 + rnd() * 70), x = rnd() * n, y = rnd() * n, r = rMin + rnd() * (rMax - rMin);
      ga.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { ga.beginPath(); ga.arc(x + ox, y + oy, r, 0, Math.PI * 2); ga.fill(); }
    }
    gb.filter = 'blur(' + blur + 'px)'; gb.drawImage(a, 0, 0);
    const src = gb.getImageData(0, 0, n, n).data, out = gb.createImageData(n, n);
    const h = (x, y) => src[((((y + n) % n) * n) + ((x + n) % n)) * 4] / 255;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
      out.data[i] = (-dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
    }
    gb.putImageData(out, 0, 0);
    const t = new T.CanvasTexture(b); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat);
    return t;
  };
  const peel = bumps(1400, 2, 7, 2, 2.4, 3, 7);       /* orange-peel powder coat */
  /* soft, low-frequency roughness variation so no painted surface looks perfectly uniform */
  const rough = (() => {
    const n = 128, c = document.createElement('canvas'), d = document.createElement('canvas'); c.width = c.height = d.width = d.height = n;
    const g = c.getContext('2d'); g.fillStyle = 'rgb(225,225,225)'; g.fillRect(0, 0, n, n);
    let sd = 5;
    const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 60; i++) { const v = Math.round(190 + rnd() * 65), x = rnd() * n, y = rnd() * n, r = 6 + rnd() * 18; g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; for (const ox of [-n, 0, n]) for (const oy of [-n, 0, n]) { g.beginPath(); g.arc(x + ox, y + oy, r, 0, Math.PI * 2); g.fill(); } }
    const gd = d.getContext('2d'); gd.filter = 'blur(6px)'; gd.drawImage(c, 0, 0);
    const t = new T.CanvasTexture(d); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1.5, 1.5);
    return t;
  })();
  /* sky-blue gel-coat FRP sampled from the photographed towers; PVC, steel and the green motor as photographed */
  const frp = mat('#2b9fd9', 0.05, 0.3, { clearcoat: 0.85, clearcoatRoughness: 0.18, normalMap: peel, normalScale: new T.Vector2(0.16, 0.16), roughnessMap: rough });
  const frpDS = frp.clone(); frpDS.side = T.DoubleSide;
  const shellFrp = frp.clone(); shellFrp.side = T.DoubleSide;          /* front sector of the casing: fades for the cutaway */
  const frpIn = mat('#5fb9e6', 0.02, 0.55); frpIn.side = T.BackSide;    /* the inside face of the casing */
  const shellLining = frpIn.clone();
  const cutFace = mat('#7fc6ea', 0.02, 0.5); cutFace.side = T.DoubleSide;
  const pvc = mat('#eceee8', 0.02, 0.45), steel = mat('#9aa5aa', 0.85, 0.35), zinc = mat('#aab4b5', 0.95, 0.24), dark = mat('#20282a', 0.3, 0.5);
  const motorGreen = mat('#2f6e4d', 0.35, 0.35, { clearcoat: 0.5, clearcoatRoughness: 0.3 }), blade = mat('#9aa4a8', 0.7, 0.35);
  const red = mat('#c8452f', 0.1, 0.35, { clearcoat: 0.6, clearcoatRoughness: 0.2 }), rubber = mat('#191d1e', 0, 0.9);
  const water = mat('#58b6e6', 0, 0.12, { transparent: true, opacity: 0.55, depthWrite: false });

  const group = (parent) => { const g = new T.Group(); (parent || model).add(g); return g; };
  const keep = (g) => { g.userData.keep = true; return g; };
  /* every part that moves or isolates stays its own group; the rest is merged by material */
  const casingRear = keep(group()), casingFrontL = keep(group()), casingFrontR = keep(group()), casingSide = keep(group()), roofG = keep(group()), basin = keep(group()), motorG = keep(group());
  const sprinkler = keep(group()), fills = keep(group()), elim = keep(group());
  const mesh = (geo, material, parent, x, y, z) => { const m = new T.Mesh(geo, material); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const box = (w, h, d, material, parent, x, y, z) => mesh(new T.BoxGeometry(w, h, d), material, parent, x, y, z);
  const cyl = (rt, rb, h, material, parent, x, y, z, seg) => mesh(new T.CylinderGeometry(rt, rb, h, seg || 32), material, parent, x, y, z);
  const torus = (r, tube, material, parent, x, y, z) => { const m = mesh(new T.TorusGeometry(r, tube, 8, 64), material, parent, x, y, z); m.rotation.x = Math.PI / 2; return m; };
  const pipe = (points, r, material, parent) => {
    const curve = new T.CatmullRomCurve3(points.map((p) => V(p[0], p[1], p[2])), false, 'centripetal');
    const m = mesh(new T.TubeGeometry(curve, Math.max(24, points.length * 8), r, r < 0.03 ? 6 : 10, false), material, parent);
    m.castShadow = r > 0.05;
    return m;
  };
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
  /* a label wrapped onto the casing (radius r) around angle a */
  const wrap = (tex, r, a, y, w, h, parent) => {
    const g = new T.CylinderGeometry(r, r, h, 24, 1, true, a - w / r / 2, w / r);
    const m = mesh(g, new T.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05 }), parent, 0, y, 0); m.castShadow = false; return m;
  };

  await pause();
  /* ---------- casing: square walls of ribbed FRP panels with louvered air inlets low down, a hip roof that rounds off into the fan stack ---------- */
  const H = 1.65, BASEY = 0.8, LOUV_TOP = 1.62, TOPY = 3.3;
  const sticker = canvasTex(1024, 264, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d3a8a'; g.font = '700 74px Archivo, Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('WIN EQUIPMENTS', 34, 96, w - 240);
    g.fillStyle = '#46b14c'; g.fillRect(w - 170, 22, 140, 140); g.fillStyle = '#fff'; g.font = '700 54px Archivo, Arial, sans-serif'; g.textAlign = 'center'; g.fillText('WIN', w - 100, 92);
    g.fillStyle = '#e36b2c'; g.fillRect(0, h - 70, w, 70); g.fillStyle = '#fff'; g.font = '600 34px Archivo, Arial, sans-serif'; g.textAlign = 'left'; g.fillText('AIR TREATMENT & WATER COOLING SYSTEM', 34, h - 35);
  });
  const plate = canvasTex(160, 210, (g, w, h) => { g.fillStyle = '#e3e7e8'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(30,40,50,0.38)'; for (let y = 22; y < h - 12; y += 16) g.fillRect(12, y, w - 24 - (y % 3) * 10, 5); });
  const louverMat = mat('#2a86bb', 0.05, 0.4, { clearcoat: 0.5, clearcoatRoughness: 0.25 }); louverMat.side = T.DoubleSide;
  const louverFade = louverMat.clone();
  /* one wall, in a frame where +z points out. u0..u1 is the stretch of the wall this piece owns (a front half, or the whole wall) */
  const wall = (parent, material, slats, u0, u1, withPlate) => {
    const w = u1 - u0, uc = (u0 + u1) / 2;
    box(w, TOPY - LOUV_TOP, 0.05, material, parent, uc, (LOUV_TOP + TOPY) / 2, H - 0.025);
    box(w, 0.09, 0.1, material, parent, uc, LOUV_TOP, H - 0.04);        /* the rail between the louvers and the panels */
    box(w, 0.1, 0.12, material, parent, uc, TOPY - 0.03, H - 0.05);      /* the top rail under the roof */
    for (let u = -H + 0.33; u < H - 0.2; u += 0.235) if (u > u0 + 0.03 && u < u1 - 0.03) box(0.075, TOPY - LOUV_TOP - 0.2, 0.03, material, parent, u, (LOUV_TOP + TOPY) / 2 - 0.02, H + 0.012);   /* the ribbed panels */
    for (const pu of [-H + 0.09, 0, H - 0.09]) {
      const own = (pu >= u0 - 1e-6 && pu < u1 - 1e-6) || (u1 >= H - 1e-6 && pu >= H - 0.2);
      if (own) box(0.18, LOUV_TOP - BASEY, 0.12, material, parent, pu, (BASEY + LOUV_TOP) / 2, H - 0.06);
    }
    for (const cu of [-0.87, 0.87]) {
      if (cu < u0 || cu > u1) continue;
      for (let k = 0; k < 5; k++) { const s = box(1.38, 0.035, 0.17, slats, parent, cu, 0.95 + k * 0.145, H - 0.03); s.rotation.x = -0.5; }
    }
    if (withPlate) wrapPlane(plate, 0.3, 0.4, 1.1, 2.95, H + 0.03, parent);
  };
  const wrapPlane = (tex, w, h, x, y, z, parent) => { const m = mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05 }), parent, x, y, z); m.castShadow = false; return m; };
  wall(casingFrontL, shellFrp, louverFade, -H, 0, false);
  wall(casingFrontR, shellFrp, louverFade, 0, H, true);
  const sideIn = group(casingSide); sideIn.rotation.y = -Math.PI / 2; wall(sideIn, shellFrp, louverFade, -H, H, false);
  const rightIn = group(casingRear); rightIn.rotation.y = Math.PI / 2; wall(rightIn, frpDS, louverMat, -H, H, false);
  const backIn = group(casingRear); backIn.rotation.y = Math.PI; wall(backIn, frpDS, louverMat, -H, H, false);
    /* the roof: a hip roof that lofts from the square of the walls to the round of the fan stack */
  const RING_N = 96, STACK_R = 1.12, ROOF_Y0 = 3.32, ROOF_Y1 = 3.95;
  const roofPt = (th, t, hh) => { const s = Math.sin(th), c = Math.cos(th), m = Math.max(Math.abs(s), Math.abs(c)); return [s * (hh / m * (1 - t) + STACK_R * t), c * (hh / m * (1 - t) + STACK_R * t)]; };
  const roofRings = [0, 0.1, 0.24, 0.42, 0.62, 0.82, 1].map((t) => ({ t, y: ROOF_Y0 + (ROOF_Y1 - ROOF_Y0) * (t < 0.1 ? t * 0.5 : t), hh: H + 0.04 }));
  const roofVtx = [], roofIdx = [];
  roofRings.forEach((r) => { for (let i = 0; i <= RING_N; i++) { const p = roofPt(i / RING_N * Math.PI * 2, r.t, r.hh); roofVtx.push(p[0], r.y, p[1]); } });
  for (let k = 0; k < roofRings.length - 1; k++) for (let i = 0; i < RING_N; i++) { const a = k * (RING_N + 1) + i, b = a + 1, c = a + RING_N + 1, d = c + 1; roofIdx.push(a, c, b, b, c, d); }
  const roofGeo = new T.BufferGeometry(); roofGeo.setAttribute('position', new T.Float32BufferAttribute(roofVtx, 3)); roofGeo.setIndex(roofIdx); roofGeo.computeVertexNormals();
  mesh(roofGeo, frpDS, roofG);
  box(2 * H + 0.1, 0.06, 2 * H + 0.1, frp, roofG, 0, ROOF_Y0 - 0.03, 0);   /* the eave */
  for (let k = 0; k < 4; k++) {   /* hip ribs down the four corners */
    const th = Math.PI / 4 + k * Math.PI / 2, pts = [];
    roofRings.forEach((r) => { const p = roofPt(th, r.t, r.hh); pts.push([p[0], r.y + 0.03, p[1]]); });
    pipe(pts, 0.04, frp, roofG);
  }
  mesh(new T.CylinderGeometry(STACK_R, STACK_R, 0.62, 72, 1, true), frpDS, roofG, 0, ROOF_Y1 + 0.31, 0);
  torus(STACK_R + 0.02, 0.05, frp, roofG, 0, ROOF_Y1 + 0.62, 0); torus(STACK_R + 0.03, 0.04, frp, roofG, 0, ROOF_Y1 + 0.02, 0);
  wrap(sticker, STACK_R + 0.006, 0.0, ROOF_Y1 + 0.34, 0.9, 0.23, roofG);   /* the Win Equipments sticker on the stack, as photographed */

  await pause();
  /* ---------- basin: a plinth of FRP walls under the louvers, with the outlet, drain and the float-valve make-up ---------- */
  const BW = 1.77;
  box(2 * BW, 0.1, 2 * BW, frpDS, basin, 0, 0.05, 0);
  for (const s of [-1, 1]) {
    box(2 * BW, BASEY - 0.1, 0.09, frpDS, basin, 0, (BASEY + 0.1) / 2, s * (BW - 0.045));
    box(0.09, BASEY - 0.1, 2 * BW - 0.18, frpDS, basin, s * (BW - 0.045), (BASEY + 0.1) / 2, 0);
    box(2 * BW + 0.08, 0.06, 0.16, frp, basin, 0, BASEY, s * (BW - 0.04));   /* the ledge the walls sit on */
    box(0.16, 0.06, 2 * BW + 0.08, frp, basin, s * (BW - 0.04), BASEY, 0);
  }
  mesh(new T.PlaneGeometry(2 * BW - 0.2, 2 * BW - 0.2), water, basin, 0, 0.6, 0).rotation.x = -Math.PI / 2;
  const stubZ = (x, y, r, len) => {   /* a flanged connection through the front wall of the basin */
    pipe([[x, y, BW - 0.2], [x, y, BW + len]], r, pvc, basin);
    const fl = cyl(r * 1.8, r * 1.8, 0.04, zinc, basin, x, y, BW + len, 24); fl.rotation.x = Math.PI / 2;
  };
  stubZ(-0.75, 0.4, 0.09, 0.42); stubZ(0.95, 0.24, 0.04, 0.3);
  pipe([[1.2, 0.62, 1.4], [0.95, 0.66, 1.1]], 0.012, steel, basin);
  mesh(new T.SphereGeometry(0.12, 24, 16), red, basin, 0.9, 0.7, 1.06);

  await pause();
  /* ---------- top: the motor on a bridge across the fan stack, and the axial fan inside it ---------- */
  const SY = ROOF_Y1 + 0.62;
  for (const z of [-0.14, 0.14]) box(2.5, 0.06, 0.1, steel, motorG, 0, SY + 0.03, z);
  cyl(0.21, 0.21, 0.44, motorGreen, motorG, 0, SY + 0.28, 0, 32);
  for (let i = 0; i < 4; i++) torus(0.215, 0.012, motorGreen, motorG, 0, SY + 0.12 + i * 0.1, 0);
  const cap = mesh(new T.SphereGeometry(0.21, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), motorGreen, motorG, 0, SY + 0.5, 0); cap.scale.y = 0.35;
  box(0.14, 0.12, 0.1, motorGreen, motorG, 0.22, SY + 0.28, 0);
  cyl(0.03, 0.03, 0.34, steel, motorG, 0, SY - 0.12, 0, 12);
  const rotor = keep(group()); rotor.position.set(0, SY - 0.26, 0);
  cyl(0.13, 0.13, 0.1, dark, rotor, 0, 0, 0, 24);
  for (let i = 0; i < 6; i++) {
    const b = box(0.82, 0.014, 0.22, blade, rotor, 0, 0, 0); const a = i * Math.PI / 3;
    b.position.set(Math.cos(a) * 0.52, 0, Math.sin(a) * 0.52); b.rotation.set(0, -a, 0.32); b.castShadow = false;
  }
  const ROTOR_Y = SY - 0.26;

  await pause();
  /* ---------- inside (illustrations; the inside is not photographed): hot water pipe and header, spray nozzles, honeycomb PVC fill, PVC drift eliminators ---------- */
  pipe([[-2.05, 2.78, 0], [1.5, 2.78, 0]], 0.075, pvc, sprinkler);
  { const fl = cyl(0.19, 0.19, 0.05, zinc, sprinkler, -2.05, 2.78, 0, 24); fl.rotation.z = Math.PI / 2; }
  const noz = new T.ConeGeometry(0.035, 0.075, 8).rotateX(Math.PI);
  for (const x of [-1.05, -0.35, 0.35, 1.05]) {
    pipe([[x, 2.78, -1.45], [x, 2.78, 1.45]], 0.03, pvc, sprinkler);
    for (let z = -1.35; z < 1.4; z += 0.3) mesh(noz, dark, sprinkler, x, 2.7, z).castShadow = false;   /* the nozzles the spray comes from */
  }
  const fillTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e9ebe4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,135,130,0.75)'; g.lineWidth = 3;
    const R = 16, dx = R * Math.sqrt(3), dy = R * 1.5;
    for (let row = -1; row * dy < h + R; row++) for (let col = -1; col * dx < w + dx; col++) {
      const cx = col * dx + (row % 2 ? dx / 2 : 0), cy = row * dy;
      g.beginPath(); for (let i = 0; i <= 6; i++) { const ang = Math.PI / 6 + i * Math.PI / 3; g.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R); } g.stroke();
    }
    g.fillStyle = 'rgba(90,105,100,0.55)'; g.fillRect(0, h / 2 - 2, w, 4);   /* the joint between stacked blocks */
  });
  fillTex.wrapS = fillTex.wrapT = T.RepeatWrapping;
  const fillSide = fillTex.clone(); fillSide.needsUpdate = true; fillSide.repeat.set(10, 1);
  const fillTop = fillTex.clone(); fillTop.needsUpdate = true; fillTop.repeat.set(6, 6);
  const fillMat = new T.MeshStandardMaterial({ map: fillSide, roughness: 0.75, metalness: 0 }), fillCap = new T.MeshStandardMaterial({ map: fillTop, roughness: 0.75, metalness: 0, side: T.DoubleSide });
  const FW = 1.58;
  box(2 * FW, 0.7, 2 * FW, fillMat, fills, 0, 2.1, 0);
  for (const y of [2.452, 1.748]) mesh(new T.PlaneGeometry(2 * FW, 2 * FW), fillCap, fills, 0, y, 0).rotation.x = -Math.PI / 2;
  for (const z of [-1, 0, 1]) box(2 * FW + 0.08, 0.08, 0.1, steel, fills, 0, 1.69, z);   /* the HDG steel beams under the fill */
  const elimTex = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#e4e8e0'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(95,110,105,0.8)'; g.lineWidth = 3;
    for (let x = -h; x < w + h; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 8, h / 2); g.lineTo(x, h); g.stroke(); }
  });
  elimTex.wrapS = elimTex.wrapT = T.RepeatWrapping; elimTex.repeat.set(6, 1);
  const elimMat = new T.MeshStandardMaterial({ map: elimTex, roughness: 0.7, metalness: 0 });
  box(2 * FW, 0.15, 2 * FW, elimMat, elim, 0, 3.06, 0);
  for (const y of [3.14, 2.98]) mesh(new T.PlaneGeometry(2 * FW, 2 * FW), pvc, elim, 0, y, 0).rotation.x = -Math.PI / 2;

  await pause();
  /* ---------- merge static meshes by material: hundreds of draw calls become a few dozen ---------- */
  const bake = (root) => {
    root.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(root.matrixWorld).invert(), rel = new T.Matrix4();
    const buckets = new Map(), drop = [];
    const visit = (o) => {
      for (const c of o.children) {
        if (c.userData.keep) continue;
        if (c.isMesh && !c.isInstancedMesh) {
          const k = c.material.uuid + (c.castShadow ? '|s' : '|n');
          let b = buckets.get(k);
          if (!b) { b = { mat: c.material, cast: c.castShadow, geos: [] }; buckets.set(k, b); }
          const g = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
          g.clearGroups();
          Object.keys(g.attributes).forEach((n) => { if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n); });
          if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
          g.applyMatrix4(rel.multiplyMatrices(inv, c.matrixWorld));
          b.geos.push(g); drop.push(c);
        }
        visit(c);
      }
    };
    visit(root);
    drop.forEach((c) => c.parent.remove(c));
    buckets.forEach((b) => {
      const m = new T.Mesh(mergeGeometries(b.geos), b.mat);
      m.castShadow = b.cast; m.receiveShadow = true;
      b.geos.forEach((g) => g.dispose());
      root.add(m);
    });
  };
  /* merge each part's static meshes by material, so a few dozen draw calls replace hundreds */
  /* merge each part's static meshes by material, so a few dozen draw calls replace hundreds */
  [casingRear, casingFrontL, casingFrontR, casingSide, roofG, basin, motorG, rotor, sprinkler, fills, elim].forEach(bake);
  geometryCache.forEach((g) => g.dispose());
  const fades = [shellFrp, louverFade];

  /* ---------- light: studio reflections, soft key shadow, interior lamp that comes up as it opens ---------- */
  const studio = new T.Scene(); studio.background = new T.Color('#697879');
  studio.add(new T.Mesh(new T.BoxGeometry(14, 12, 14), new T.MeshBasicMaterial({ color: '#5b6666', side: T.BackSide })));
  for (const l of [[-4, 4, 2, 4, 7, Math.PI / 2], [4, 3, 0, 3, 6, -Math.PI / 2], [0, 5, -3, 7, 3, 0]]) {
    const m = new T.Mesh(new T.PlaneGeometry(l[3], l[4]), new T.MeshBasicMaterial({ color: '#fff8e7' })); m.position.set(l[0], l[1], l[2]); m.rotation.y = l[5]; studio.add(m);
  }
  const pmrem = new T.PMREMGenerator(renderer), envTarget = pmrem.fromScene(studio, 0.08); extras.add(envTarget); scene.environment = envTarget.texture; scene.environmentIntensity = 0.66; pmrem.dispose();
  studio.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  scene.add(new T.HemisphereLight('#e4efee', '#4f5754', 1.45));
  const key = new T.DirectionalLight('#fff2da', 3.4); key.position.set(-3.4, 8.5, 4.6); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4.6, right: 4.6, top: 6.8, bottom: -3, near: 3, far: 22 });
  key.shadow.normalBias = 0.02; key.shadow.bias = -0.0004; key.shadow.radius = 9; key.shadow.blurSamples = 16; scene.add(key);
  const fill = new T.DirectionalLight('#c0e3ff', 1.5); fill.position.set(4, 4, -2); scene.add(fill);
  const frontLight = new T.DirectionalLight('#e1f0de', 1.1); frontLight.position.set(1, 2, 6); scene.add(frontLight);
  const lamp = new T.PointLight('#fff1dc', 0, 6, 2); lamp.position.set(0, 2.3, 1.4); model.add(lamp);
  const floor = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: 0.13 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  await pause();
  /* ---------- contact shadow: the unit rendered from below into a blurred texture, darker where it touches the floor ---------- */
  const CS = 8, CS_H = 2.4;
  const rtA = new T.WebGLRenderTarget(512, 512), rtB = new T.WebGLRenderTarget(512, 512);
  extras.add(rtA); extras.add(rtB);
  rtA.texture.generateMipmaps = rtB.texture.generateMipmaps = false;
  const csGeo = new T.PlaneGeometry(CS, CS).rotateX(Math.PI / 2);
  const csPlane = new T.Mesh(csGeo, new T.MeshBasicMaterial({ map: rtA.texture, opacity: 0.8, transparent: true, depthWrite: false }));
  /* the rig turns with the model, so the baked contact shadow stays valid while the unit is rotated */
  const csRig = new T.Group(); scene.add(csRig);
  csPlane.renderOrder = 1; csPlane.scale.y = -1; csPlane.position.y = 0.003; csRig.add(csPlane);
  const blurPlane = new T.Mesh(csGeo); blurPlane.visible = false; csRig.add(blurPlane);
  const csCam = new T.OrthographicCamera(-CS / 2, CS / 2, CS / 2, -CS / 2, 0, CS_H); csCam.rotation.x = Math.PI / 2; csRig.add(csCam);
  const depthMat = new T.MeshDepthMaterial(); depthMat.userData.darkness = { value: 1.25 };
  depthMat.onBeforeCompile = (sh) => {
    sh.uniforms.darkness = depthMat.userData.darkness;
    sh.fragmentShader = 'uniform float darkness;\n' + sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );', 'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );');
  };
  depthMat.depthTest = depthMat.depthWrite = false;
  const blurMat = (horizontal) => {
    let taps = '';
    [[-4, 0.051], [-3, 0.0918], [-2, 0.12245], [-1, 0.1531], [0, 0.1633], [1, 0.1531], [2, 0.12245], [3, 0.0918], [4, 0.051]].forEach((tp) => {
      const o = tp[0].toFixed(1) + ' * d';
      taps += 's += texture2D(tDiffuse, vUv + vec2(' + (horizontal ? o + ', 0.0' : '0.0, ' + o) + ')) * ' + tp[1] + ';\n';
    });
    return new T.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, d: { value: 1 / 256 } }, depthTest: false,
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse;\nuniform float d;\nvarying vec2 vUv;\nvoid main() { vec4 s = vec4(0.0);\n' + taps + 'gl_FragColor = s; }'
    });
  };
  const hBlur = blurMat(true), vBlur = blurMat(false);
  extras.add(depthMat); extras.add(hBlur); extras.add(vBlur);
  const blur = (amount) => {
    blurPlane.visible = true;
    blurPlane.material = hBlur; hBlur.uniforms.tDiffuse.value = rtA.texture; hBlur.uniforms.d.value = amount / 256;
    renderer.setRenderTarget(rtB); renderer.render(blurPlane, csCam);
    blurPlane.material = vBlur; vBlur.uniforms.tDiffuse.value = rtB.texture; vBlur.uniforms.d.value = amount / 256;
    renderer.setRenderTarget(rtA); renderer.render(blurPlane, csCam);
    blurPlane.visible = false;
  };
  const updateContact = () => {
    ghosted.forEach((o) => { o.visible = false; });   /* only solid parts darken the floor */
    floor.visible = csPlane.visible = false;
    scene.overrideMaterial = depthMat;
    renderer.setRenderTarget(rtA); renderer.clear(); renderer.render(scene, csCam);
    scene.overrideMaterial = null;
    blur(3.4); blur(1.3);
    renderer.setRenderTarget(null);
    floor.visible = csPlane.visible = true;
    ghosted.forEach((o) => { o.visible = true; });
  };

  /* ---------- hotspot anchors: closed = on the outside, open = on the part (anchored to the part's group, so they follow it) ---------- */
  const anchor = (obj, p, n) => ({ obj, p: V(p[0], p[1], p[2]), n: V(n[0], n[1], n[2]).normalize() });
  const CLOSED = {
    1: anchor(motorG, [0, SY + 0.32, 0.22], [0, 0.3, 1]),
    2: anchor(model, [-0.9, 2.45, H + 0.04], [-0.3, 0, 1]),
    3: anchor(model, [0.9, 2.98, H + 0.04], [0, 0, 1]),
    4: anchor(model, [0.9, 2.1, H + 0.04], [0, 0, 1]),
    5: anchor(model, [-0.9, 3.15, H + 0.06], [-0.2, 0.2, 1]),
    6: anchor(basin, [0.7, 0.45, BW + 0.02], [0, 0, 1])
  };
  const OPEN = Object.assign({}, CLOSED, { 2: anchor(casingRear, [0.5, 2.5, -H + 0.05], [0, 0, 1]), 3: anchor(sprinkler, [0.35, 2.78, 0.9], [0, 0, 1]), 4: anchor(fills, [0.5, 2.1, FW + 0.02], [0, 0, 1]), 5: anchor(elim, [-0.4, 3.06, FW + 0.02], [0, 0, 1]) });
  const EXPLODED = Object.assign({}, OPEN, { 2: anchor(casingFrontR, [0.9, 2.4, H + 0.03], [0, 0, 1]) });

  /* ---------- isolate: the chosen part stays solid, everything else turns to a pale ghost ---------- */
  const ghost = new T.MeshBasicMaterial({ color: '#a9bccb', transparent: true, opacity: 0.12, depthWrite: false });
  const PART_GROUPS = { 1: [motorG, rotor], 2: [casingRear, casingFrontL, casingFrontR, casingSide, roofG], 3: [sprinkler], 4: [fills], 5: [elim], 6: [basin] };
  let isolated = 0;
  const ghosted = [];
  const applyIsolate = (n) => {
    if (n === isolated) return;
    isolated = n;
    ghosted.length = 0;
    const keepSet = new Set(PART_GROUPS[n] || []);
    const inKept = (o) => { for (let q = o; q && q !== model; q = q.parent) if (keepSet.has(q)) return true; return false; };
    model.traverse((o) => {
      if (!o.isMesh || o.userData.flow) return;
      if (!o.userData.mat) { o.userData.mat = o.material; o.userData.cast = o.castShadow; }
      const solid = !n || inKept(o);
      o.material = solid ? o.userData.mat : ghost;
      o.castShadow = solid ? o.userData.cast : false;
      if (!solid) ghosted.push(o);
    });
  };

  /* ---------- exploded view: the front halves swing aside, the fill comes forward, sprinkler, fan and motor lift in turn;
     dashed guides join each piece to where it sat ---------- */
  const EXPLODE = { L: [-1.5, 0.1, 0.9, -0.3], R: [1.5, 0.1, 0.9, 0.3], S: [-1.6, 0.1, 0.3, 0.2], fills: 1.0, elim: 0.6, sprinkler: 0.35, roof: 1.1, rotor: 1.7, motor: 2.3 };
  const guideMat = new T.LineDashedMaterial({ color: '#6f8f9e', transparent: true, opacity: 0.5, dashSize: 0.065, gapSize: 0.045 });
  const guides = [];
  const guide = (from, to) => { const line = new T.Line(new T.BufferGeometry().setFromPoints([from.clone(), from.clone()]), guideMat); line.visible = false; line.frustumCulled = false; model.add(line); guides.push({ line, from, to }); };
  guide(V(-0.8, 2.3, H), V(-0.8 + EXPLODE.L[0], 2.3 + EXPLODE.L[1], H + EXPLODE.L[2]));
  guide(V(0.8, 2.3, H), V(0.8 + EXPLODE.R[0], 2.3 + EXPLODE.R[1], H + EXPLODE.R[2]));
  guide(V(-H, 2.3, 0.6), V(-H + EXPLODE.S[0], 2.3 + EXPLODE.S[1], 0.6 + EXPLODE.S[2]));
  guide(V(0.9, 1.75, FW), V(0.9, 1.75, FW + EXPLODE.fills));
  guide(V(FW, 3.06, FW), V(FW, 3.06 + EXPLODE.elim, FW));
  guide(V(1.2, 2.78, 0.4), V(1.2, 2.78 + EXPLODE.sprinkler, 0.4));
  guide(V(H, ROOF_Y0, H), V(H, ROOF_Y0 + EXPLODE.roof, H));
  guide(V(0.95, ROTOR_Y, 0), V(0.95, ROTOR_Y + EXPLODE.rotor, 0));
  guide(V(0.21, SY + 0.28, 0), V(0.21, SY + 0.28 + EXPLODE.motor, 0));

  await pause();
  /* ---------- how it works: water down, air up (an illustration of the catalogue's principle; the pipe runs inside are generic) ---------- */
  const flow = group(); flow.userData.keep = true;
  const flowItems = [];
  const flowMat = (hex, repeat) => new T.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new T.Color(hex) }, uOpacity: { value: 0 }, uRepeat: { value: repeat }, uSpeed: { value: reduce ? 0 : 0.9 } },
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uTime;\nuniform float uOpacity;\nuniform float uRepeat;\nuniform float uSpeed;\nuniform vec3 uColor;\nvarying vec2 vUv;\nvoid main() {\n  float s = fract(vUv.x * uRepeat - uTime * uSpeed);\n  float a = smoothstep(0.0, 0.1, s) * (1.0 - smoothstep(0.55, 0.62, s));\n  vec3 c = mix(uColor * 0.6, uColor * 1.2, s);\n  gl_FragColor = vec4(c, (0.22 + 0.78 * a) * uOpacity);\n  #include <colorspace_fragment>\n}'
  });

  const flowPath = (points, hex, steps) => {
    const curve = new T.CatmullRomCurve3(points.map((q) => V(q[0], q[1], q[2])), false, 'centripetal');
    const m = new T.Mesh(new T.TubeGeometry(curve, Math.max(40, points.length * 16), 0.04, 8, false), flowMat(hex, curve.getLength() / 0.22));
    m.renderOrder = 10; m.userData.flow = true; m.frustumCulled = false;
    flow.add(m); flowItems.push({ m, steps });
  };
  const C = { hot: '#f39a3d', cool: '#2f8bff', air: '#7d9db0' };
  /* 1 hot water in through the flanged inlet in the left wall and along the header */
  flowPath([[-2.5, 2.78, 0], [-1.9, 2.78, 0], [-1.0, 2.78, 0], [0, 2.78, 0], [1.4, 2.78, 0]], C.hot, [1]);
  /* 2 out along the branches to the nozzles */
  for (const x of [-1.05, -0.35, 0.35, 1.05]) for (const sgn of [-1, 1]) flowPath([[x, 2.78, 0], [x, 2.78, sgn * 0.7], [x, 2.78, sgn * 1.4]], C.hot, [1]);
  /* 3 down through the fill as a film: hot at the top, cooled by the bottom */
  for (let k = 0; k < 8; k++) {
    const x = -1.2 + (k % 4) * 0.8 + (k > 3 ? 0.35 : 0), z = k > 3 ? -0.9 : 0.8;
    flowPath([[x, 2.45, z], [x, 2.25, z], [x, 2.1, z]], C.hot, [2]);
    flowPath([[x, 2.1, z], [x, 1.9, z], [x, 1.75, z]], C.cool, [2]);
  }
  /* 4 air: drawn in through the louvers, up through the fill and the eliminators, out through the fan */
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, P = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    flowPath([P(2.5, 1.2), P(1.9, 1.2), P(1.25, 1.35), P(0.9, 1.9), P(0.55, 2.7), P(0.4, 3.5), P(0.3, 4.2), P(0.25, 4.9), P(0.2, 5.6)], C.air, [3, 4]);
  }
  /* 5 cooled water out of the basin through the outlet */
  flowPath([[-0.75, 0.55, 0.3], [-0.75, 0.45, 1.0], [-0.75, 0.4, 1.7], [-0.75, 0.4, 2.4]], C.cool, [5]);
  /* the film on the fill: a hot-to-cool tint over the block */
  const filmTex = canvasTex(8, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f39a3d'); gr.addColorStop(0.5, '#9fb7c9'); gr.addColorStop(1, '#2f8bff'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const film = new T.Mesh(new T.BoxGeometry(2 * FW + 0.01, 0.7, 2 * FW + 0.01), new T.MeshBasicMaterial({ map: filmTex, transparent: true, opacity: 0, depthWrite: false }));
  film.position.y = 2.1; film.renderOrder = 9; film.userData.flow = true; flow.add(film);
  /* droplets: a spray under the arms, and the rain of cooled water from the bottom of the fill into the basin */
  const dotTex = canvasTex(32, 32, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.6, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  const drops = (n, top, bottom, rMax, hex, size, seed) => {
    const pos = new Float32Array(n * 3), info = [];
    let sd = seed; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < n; i++) info.push({ x: (rnd() * 2 - 1) * rMax, z: (rnd() * 2 - 1) * rMax, ph: rnd(), sp: 0.8 + rnd() * 0.5 });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pts = new T.Points(g, new T.PointsMaterial({ map: dotTex, color: hex, size, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    pts.renderOrder = 11; pts.frustumCulled = false; pts.userData.flow = true; flow.add(pts);
    return { pts, info, top, bottom };
  };
  const spray = drops(90, 2.68, 2.45, 1.45, '#f39a3d', 0.07, 7), rain = drops(160, 1.72, 0.64, 1.5, '#2f8bff', 0.07, 11);
  const moveDrops = (d, on) => {
    const a = d.pts.geometry.attributes.position, span = d.top - d.bottom;
    d.info.forEach((q, i) => { const u = (flowTime * 0.9 * q.sp + q.ph) % 1; a.setXYZ(i, q.x, d.top - u * span, q.z); });
    a.needsUpdate = true; d.pts.material.opacity = on * 0.9; d.pts.visible = on > 0.01;
  };
  /* warm, moist air leaving above the fan */
  const softTex = canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,0.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
  const puffs = [];
  for (let k = 0; k < 7; k++) {
    const sp = new T.Sprite(new T.SpriteMaterial({ map: softTex, color: '#a9c2cf', transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    sp.visible = false; sp.renderOrder = 12; sp.userData.flow = true; sp.userData.a = k / 7 * Math.PI * 2; sp.userData.ph = k / 7; model.add(sp); puffs.push(sp);
  }
  let lastFlowT = 0;

  /* ---------- state, camera, layout ---------- */
  const target = V(0, 2.55, 0);
  const st = { open: 0, explode: 0, flow: 0, step: 1, zoom: 1, focus: 0, lift: true, inset: 0, isolate: 0, still: false };
  let viewW = 1, viewH = 1;
  let baseDist = 9, dist = 9, elev = 14 * Math.PI / 180, fanSpeed = 1, shapeDirty = true, shadowDirty = true, flowTime = 0;
  const placeCamera = () => {
    const e = ease(st.open), x = ease(st.explode), f = ease(st.flow);
    /* how it works: the caption card covers the bottom st.inset pixels of the stage, so the model is framed in the space above it */
    const inset = st.still ? 0 : Math.min(st.inset * f, viewH * 0.55);
    dist = baseDist * (1 - 0.04 * e + 0.34 * x + (st.inset ? 0.04 : st.lift ? 0.24 : 0.08) * f) * st.zoom * (viewH / (viewH - inset));
    const ty = target.y + 0.55 * x + st.focus - (st.still || !st.lift || st.inset ? 0 : 0.85) * f;   /* how it works: the unit sits above the caption card (not in stills) */
    camera.position.set(0, ty + dist * Math.sin(elev), dist * Math.cos(elev));
    camera.lookAt(0, ty, 0);
    if (inset > 0.5) camera.setViewOffset(viewW, viewH, 0, inset / 2, viewW, viewH); else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  };
  let composer = null, gtao = null, useAO = false, stillFrame = false;
  const frameFor = (w, h) => {
    viewW = w; viewH = h;
    camera.aspect = w / h;
    /* The poster is a 4:5 capture. Match object-fit: contain at every stage size. */
    const half = Math.tan(32 * Math.PI / 360), referenceAspect = 4 / 5;
    baseDist = Math.max(3.0 / half, 2.55 / (half * referenceAspect)) + 1.4;
    camera.fov = 2 * Math.atan(half * Math.max(1, referenceAspect / camera.aspect)) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    placeCamera();
  };
  const fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    frameFor(w, h);
  };
  const applyState = () => {
    const o = ease(st.open), x = ease(st.explode), f = ease(st.flow);
    /* cutaway: the front sector of the casing fades out; the how-it-works view needs the same view of the inside */
    const cut = Math.max(o, f), sOp = 1 - cut * (1 - x);
    fades.forEach((m) => { m.opacity = sOp; const tr = sOp < 0.999; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; } });
    const cast = sOp > 0.5;
    [casingFrontL, casingFrontR, casingSide].forEach((half) => {
      half.visible = sOp > 0.01;
      if (half.userData.castOn !== cast) { half.userData.castOn = cast; half.traverse((q) => { if (!q.isMesh) return; if (q.userData.c0 === undefined) q.userData.c0 = q.castShadow; q.castShadow = cast && q.userData.c0; }); }
    });
    /* exploded */
    for (const [half, e] of [[casingFrontL, EXPLODE.L], [casingFrontR, EXPLODE.R], [casingSide, EXPLODE.S]]) { half.position.set(e[0] * x, e[1] * x, e[2] * x); half.rotation.y = e[3] * x; }
    fills.position.z = EXPLODE.fills * x; elim.position.y = EXPLODE.elim * x; sprinkler.position.y = EXPLODE.sprinkler * x; roofG.position.y = EXPLODE.roof * x;
    rotor.position.y = ROTOR_Y + EXPLODE.rotor * x; motorG.position.y = EXPLODE.motor * x;
    guideMat.opacity = 0.5 * x;
    guides.forEach((g) => {
      g.line.visible = x > 0.02;
      if (!g.line.visible) return;
      const pos = g.line.geometry.attributes.position, t = V(0, 0, 0).lerpVectors(g.from, g.to, x);
      pos.setXYZ(0, g.from.x, g.from.y, g.from.z); pos.setXYZ(1, t.x, t.y, t.z); pos.needsUpdate = true; g.line.computeLineDistances();
    });
    lamp.intensity = 2.4 * phase(st.open, WIN.light) + 1.2 * f;
    fanSpeed = 1 - x;
    flowItems.forEach((it) => { const on = it.steps.indexOf(st.step) >= 0 || (!st.step && it.steps.indexOf(1) >= 0); it.m.material.uniforms.uOpacity.value = f * (on ? 1 : 0.08); });
    film.material.opacity = f * (st.step === 2 ? 0.5 : st.step === 3 ? 0.25 : 0);
    flow.visible = f > 0.002;
    if (f <= 0.002) puffs.forEach((sp) => { sp.visible = false; });
    applyIsolate(st.isolate);
    shapeDirty = true;
  };
  const animateFlow = () => {
    const f = ease(st.flow), dt = Math.min(0.1, Math.max(0, flowTime - lastFlowT)); lastFlowT = flowTime;
    flowItems.forEach((it) => { it.m.material.uniforms.uTime.value = flowTime; });
    moveDrops(spray, f * (st.step === 1 || st.step === 2 ? 1 : 0));
    moveDrops(rain, f * (st.step >= 2 ? 1 : 0));
    puffs.forEach((sp) => {
      const on = f * (st.step === 4 ? 1 : 0), u = (flowTime * 0.4 + sp.userData.ph) % 1, a = sp.userData.a, r = 0.35 + u * 0.35;
      sp.position.set(Math.sin(a) * r, SY + 0.6 + u * 1.1, Math.cos(a) * r);
      sp.scale.setScalar(0.3 + u * 0.5); sp.material.opacity = on * Math.sin(Math.PI * u) * 0.7; sp.visible = on > 0.01;
    });
  };

  const layer = document.createElement('div');
  layer.className = 'c3__hsl';
  layer.setAttribute('aria-hidden', 'true');
  const homes = hotspots.map((el) => ({ el, parent: el.parentNode, next: el.nextSibling }));
  const v = V(0, 0, 0), nW = V(0, 0, 0), toCam = V(0, 0, 0);
  const project = (a, w, h) => {
    v.copy(a.p).applyMatrix4(a.obj.matrixWorld);
    nW.copy(a.n).transformDirection(a.obj.matrixWorld);
    toCam.copy(camera.position).sub(v).normalize();
    const facing = nW.dot(toCam);
    v.project(camera);
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, facing };
  };
  const placeHotspots = () => {
    const w = stage.clientWidth, h = stage.clientHeight, sp = ease(st.open), set = st.explode > 0.3 ? EXPLODED : sp >= 0.5 ? OPEN : CLOSED;
    const hideAll = st.flow > 0.2;
    hotspots.forEach((el, k) => {
      const a = set[el.dataset.hs];
      if (!a) return;
      const fade = sp >= 0.5 ? clamp01((sp - 0.55 - k * 0.04) / 0.1) : clamp01((0.38 - sp) / 0.1);
      const q = project(a, w, h);
      /* in the exploded view parts face every way; show every marker */
      const away = hideAll || (isolated && el.dataset.hs !== String(isolated)) || (st.explode < 0.98 && q.facing < 0.05) || fade < 0.2 || q.x < 14 || q.x > w - 14 || q.y < 14 || q.y > h - 14;   /* zoomed in on another part: markers outside the stage go away */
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
    csRig.rotation.y = model.rotation.y;
    scene.updateMatrixWorld();
    if (shapeDirty) { updateContact(); shapeDirty = false; shadowDirty = true; }
    if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    placeHotspots();
    if (st.flow > 0.002) animateFlow();
    /* ambient occlusion only for stills, and only when nothing see-through is on screen (ghosts and flow lines would confuse it) */
    if (useAO && stillFrame && !st.isolate && st.flow < 0.002) composer.render(); else renderer.render(scene, camera);
  };
  /* quality steps down (never back up) whenever frames run slow: first pixel ratio, then shadow map size, then the shadow blur */
  let level = 0, slow = 0, frames = 0;
  const degrade = () => {
    level++;
    if (level === 1) renderer.setPixelRatio(Math.min(maxPR, 1));
    else if (level === 2) { key.shadow.mapSize.set(512, 512); key.shadow.blurSamples = 8; if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } }
    else if (level === 3) { renderer.setPixelRatio(0.75); key.shadow.blurSamples = 4; }
    fit(); shadowDirty = true; need = true;
  };
  /* the fan alone is ambient motion: it runs at 30 fps and winds down after 12 s without input, so an idle page does not keep the GPU busy */
  let active = performance.now(), sinceDraw = 0;
  const IDLE = 12000;
  const tick = (t) => {
    raf = 0;
    if (!alive) return;
    const raw = last ? t - last : 0;
    const dt = Math.min(50, raw); last = t;
    const wind = clamp01(1 - (t - active - IDLE) / 1500);   /* 1 while in use, easing to 0 once idle */
    const spinning = activated && spin && inView && fanSpeed * wind > 0.002;
    const flowing = activated && inView && st.flow > 0.002 && !reduce;
    sinceDraw += raw;
    if (spinning) rotor.rotation.y -= dt * 0.006 * fanSpeed * wind;
    if (flowing) flowTime += dt / 1000;
    const ambientOnly = !need && !flowing;
    if ((spinning || flowing) && !(ambientOnly && sinceDraw < 30)) need = true;
    if (need) {
      const t0 = performance.now();
      draw(); need = false; sinceDraw = 0;
      /* slow frames: rAF interval over ~28 ms, or the draw call itself blocking for over 20 ms */
      if (level < 3 && raw > 0) {
        frames++;
        if (raw > 28 || performance.now() - t0 > 20) slow++;
        if (frames >= 30) { if (slow > 12) degrade(); frames = slow = 0; }
      }
    }
    if ((spinning || flowing) && !document.hidden) raf = requestAnimationFrame(tick);
    else last = 0;
  };
  const request = () => { if (!raf && alive) raf = requestAnimationFrame(tick); };

  stage.insertBefore(cvs, stage.firstChild);
  stage.appendChild(layer);
  hotspots.forEach((el) => layer.appendChild(el));
  fit();

  /* ambient occlusion (GTAO) is for the rendered stills and video only (opts.ao); in the live viewer it cost too much GPU */
  if (opts.ao) {
    Promise.all([
      import('/js/vendor/postprocessing/EffectComposer.js'), import('/js/vendor/postprocessing/RenderPass.js'),
      import('/js/vendor/postprocessing/GTAOPass.js'), import('/js/vendor/postprocessing/OutputPass.js')
    ]).then((mods) => {
      if (!alive) return;
      const w = stage.clientWidth || 800, h = stage.clientHeight || 600;
      composer = new mods[0].EffectComposer(renderer, new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: 4 }));
      composer.addPass(new mods[1].RenderPass(scene, camera));
      gtao = new mods[2].GTAOPass(scene, camera, w, h);
      gtao.output = mods[2].GTAOPass.OUTPUT.Default;
      gtao.blendIntensity = 0.85;
      gtao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.6, thickness: 1.2, scale: 1, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 12 });
      composer.addPass(gtao);
      composer.addPass(new mods[3].OutputPass());
      useAO = true; fit();
    }).catch(() => { useAO = false; });
  }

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
    opts.signal?.removeEventListener('abort', destroy);
    homes.forEach((hm) => { hm.el.removeAttribute('style'); hm.el.classList.remove('is-away'); hm.parent.insertBefore(hm.el, hm.next); });
    layer.remove();
    if (composer) composer.dispose();
    release();
  };
  cleanup = destroy;
  opts.signal?.addEventListener('abort', destroy, { once: true });
  cvs.addEventListener('webglcontextlost', (e) => { e.preventDefault(); destroy(); if (opts.onLost) opts.onLost(); });
  layer.addEventListener('click', (e) => { const hs = e.target.closest('.c3__hs'); if (hs && opts.onSelect) opts.onSelect(hs.dataset.hs); });

  if (lite) {
    renderer.shadowMap.enabled = false; key.castShadow = false;
    scene.traverse((o) => {
      if (!o.isMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
        if (!m.isMeshStandardMaterial) return;
        m.normalMap = null; m.roughnessMap = null;
        if (m.isMeshPhysicalMaterial) m.clearcoat = 0;
        m.needsUpdate = true;
      });
    });
  }
  const initial = opts.initialView || { ry: 20, rx: -10, zoom: 1 };
  model.rotation.y = initial.ry * Math.PI / 180;
  elev = -initial.rx * Math.PI / 180;
  st.zoom = initial.zoom || 1;
  rotor.rotation.y = 0;
  applyState(); placeCamera();
  await pause();
  /* compile every shader before the first frame (in parallel where the browser supports it), so the page does not stall on it */
  opts.onPhase?.('preparing');
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* compiled on first draw instead */ }
  check();
  if (!alive) return null;
  draw();
  request();

  return {
    activate() { activated = true; active = performance.now(); request(); },
    /* state: { open, explode, flow (0..1), step (1-4), zoom (0.65-1.25), isolate (0 or part number) } */
    set(ry, rx, s) {
      const rot = ry * Math.PI / 180;
      if (rot !== model.rotation.y) { model.rotation.y = rot; shadowDirty = true; }
      active = performance.now();
      elev = -rx * Math.PI / 180;
      s = s || {};
      const next = { open: clamp01(s.open || 0), explode: clamp01(s.explode || 0), flow: clamp01(s.flow || 0), step: s.step === undefined ? 1 : s.step, zoom: Math.max(0.5, Math.min(1.25, s.zoom || 1)), focus: Math.max(-1.6, Math.min(1.6, Number(s.focus) || 0)), lift: s.lift !== false, inset: Math.max(0, Number(s.inset) || 0), isolate: s.isolate || 0, still: !!s.still };
      const changed = next.open !== st.open || next.explode !== st.explode || next.flow !== st.flow || next.step !== st.step || next.isolate !== st.isolate;
      Object.assign(st, next);
      if (changed) applyState();
      placeCamera();
      need = true; request();
    },
    /* a still at a given size (diagram images, video frames), plus where each part's marker falls */
    capture(w, h, background, fanAngle, time) {
      if (fanAngle !== undefined) rotor.rotation.y = fanAngle;
      if (time !== undefined) flowTime = time;
      const pr = renderer.getPixelRatio();
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); frameFor(w, h);
      shapeDirty = true; stillFrame = true; draw(); stillFrame = false;
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const g = out.getContext('2d');
      if (background) { g.fillStyle = background; g.fillRect(0, 0, w, h); }
      g.drawImage(cvs, 0, 0, w, h);
      const set = st.explode > 0.3 ? EXPLODED : ease(st.open) >= 0.5 ? OPEN : CLOSED;
      const spots = hotspots.map((el) => { const q = project(set[el.dataset.hs], w, h); return { n: el.dataset.hs, x: q.x, y: q.y, visible: st.explode > 0.98 || q.facing > 0.05 }; });
      renderer.setPixelRatio(pr); fit(); shapeDirty = true; need = true; request();
      return { canvas: out, spots };
    },
    destroy
  };
  } catch (e) { cleanup(); throw e; }
}
