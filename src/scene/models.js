import * as THREE from 'three';
import { bakeStatic } from './util.js';

// Modelos low-poly procedurales. Cada edificio crece en detalle con su nivel.
// Convención: los helpers reciben la posición de la BASE del objeto (y = suelo).

// Paleta del Mediterráneo clásico: caliza y mármol claros, tejas de terracota y azul egeo
export const C = {
  wall: '#f2e8d2',
  wallDark: '#e4d4b4',
  stone: '#d2c7ae',
  stoneDark: '#9f9480',
  marble: '#f4efe4',
  marbleDark: '#ddd3c0',
  wood: '#8b5a2b',
  woodDark: '#5e3b1c',
  woodLight: '#c08a4a',
  roofRed: '#c2603a',
  roofBlue: '#2f6db3',
  roofGrey: '#a5573a',
  gold: '#f2c94c',
  crystal: '#6fd6ff',
  dark: '#2b2620',
  barn: '#d9b98a',
  white: '#f6f1e7',
  dirt: '#b59a6e',
  cloth: ['#d94f4f', '#4f8fd9', '#e3b23c', '#6bbf59'],
};

const materials = new Map();

export function mat(color, extra = {}) {
  const key = color + JSON.stringify(extra);
  if (!materials.has(key)) {
    materials.set(
      key,
      new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...extra }),
    );
  }
  return materials.get(key);
}

/** Emblemas que no son un emoji sino una imagen (el yelmo con laureles de los Fundadores). */
const EMBLEM_IMAGES = { '🌅': '/ui/fundador.png' };
const bannerMaterials = new Map();

/**
 * El paño de una bandera del color del estandarte con su emblema en el centro y un ribete dorado.
 * `aspect`: ancho / alto del paño, para que el emblema no salga estirado. Se comparte entre todas
 * las banderas iguales (no se tira al rehacer un edificio).
 */
export function bannerMaterial(color, emblem, aspect = 1.6) {
  if (!emblem || typeof document === 'undefined') return mat(color);
  const key = `${color}|${emblem}|${aspect.toFixed(2)}`;
  let m = bannerMaterials.get(key);
  if (m) return m;
  const W = 256;
  const H = Math.max(64, Math.round(W / aspect));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  const edge = Math.max(5, Math.round(Math.min(W, H) * 0.06));
  ctx.strokeStyle = 'rgba(226, 186, 96, 0.95)';
  ctx.lineWidth = edge;
  ctx.strokeRect(edge / 2, edge / 2, W - edge, H - edge);
  const size = Math.min(W, H) * 0.64;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (EMBLEM_IMAGES[emblem]) {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, W / 2 - size / 2, H / 2 - size / 2, size, size);
      tex.needsUpdate = true;
    };
    img.src = EMBLEM_IMAGES[emblem];
  } else {
    ctx.font = `${Math.round(size)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emblem, W / 2, H / 2 + size * 0.06);
  }
  m = new THREE.MeshStandardMaterial({ map: tex, flatShading: true, roughness: 0.9, metalness: 0 });
  m.userData.shared = true;
  bannerMaterials.set(key, m);
  return m;
}

export function mesh(geo, color, extra) {
  const m = new THREE.Mesh(geo, mat(color, extra));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function box(w, h, d, color, x = 0, y = 0, z = 0, extra) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), color, extra);
  m.position.set(x, y + h / 2, z);
  return m;
}

export function cyl(rTop, rBottom, h, seg, color, x = 0, y = 0, z = 0, extra) {
  const m = mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, extra);
  m.position.set(x, y + h / 2, z);
  return m;
}

/** Tejado a dos aguas con la cumbrera a lo largo de Z. */
export function gableRoof(w, h, d, color, x = 0, y = 0, z = 0) {
  const geo = new THREE.CylinderGeometry(1, 1, d, 3);
  geo.rotateX(-Math.PI / 2);
  geo.scale(w / Math.sqrt(3), h / 1.5, 1);
  geo.translate(0, h / 3, 0);
  const m = mesh(geo, color);
  m.position.set(x, y, z);
  return m;
}

export function pyramidRoof(w, h, color, x = 0, y = 0, z = 0) {
  const geo = new THREE.ConeGeometry(w * 0.72, h, 4);
  geo.rotateY(Math.PI / 4);
  const m = mesh(geo, color);
  m.position.set(x, y + h / 2, z);
  return m;
}

function log(len, r, x, y, z, rotY = 0) {
  const m = mesh(new THREE.CylinderGeometry(r, r, len, 7), C.wood);
  m.rotation.set(0, rotY, Math.PI / 2, 'YXZ');
  m.position.set(x, y + r, z);
  return m;
}


// ── Arquitectura clásica ─────────────────────────────────────────────────────
// Piezas comunes para que la ciudad parezca griega o romana: escalinatas,
// columnas con basa y capitel, frontones, tejados bajos de terracota y cúpulas.

// ── Fuego ────────────────────────────────────────────────────────────────────
// Llamas de verdad, en solo cuatro piezas para que pesen poco: por fuera, tres lenguas
// translúcidas naranjas (una malla); dentro, el corazón amarillo (otra), con el degradado del fuego
// real (claro en la base, rojo en las puntas); un halo de luz alrededor y pavesas que suben. No las
// apaga la sombra, y la escena las anima (userData.fire).

/** Una lengua de fuego de 1 de alto: gota que se afila hacia arriba, con su degradado de color. */
function flameTongue(sx, sy, tint, dx = 0, rz = 0) {
  const pts = [[0, 0], [0.34, 0.08], [0.5, 0.24], [0.46, 0.42], [0.32, 0.62], [0.16, 0.82], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 12).toNonIndexed();
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const stops = [[0, [1, 0.95, 0.65]], [0.35, [1, 0.72, 0.22]], [0.7, [1, 0.42, 0.08]], [1, [0.85, 0.16, 0.04]]];
  const t = new THREE.Color(tint);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    let k = 1;
    while (k < stops.length - 1 && y > stops[k][0]) k++;
    const [y0, c0] = stops[k - 1];
    const [y1, c1] = stops[k];
    const f = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
    for (let j = 0; j < 3; j++) col[i * 3 + j] = (c0[j] + (c1[j] - c0[j]) * f) * [t.r, t.g, t.b][j];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.scale(sx, sy, sx);
  geo.rotateZ(rz);
  geo.translate(dx, 0, 0);
  return geo;
}

/** Junta varias geometrías no indexadas (con posición, normal y color) en una. */
function joinGeometries(parts) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arrays = parts.map((p) => p.attributes[name].array);
    const all = new Float32Array(arrays.reduce((n, a) => n + a.length, 0));
    let o = 0;
    for (const a of arrays) {
      all.set(a, o);
      o += a.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  for (const p of parts) p.dispose();
  return out;
}

// La llama de 1 de alto: lenguas de fuera (la grande y dos a los lados) y el corazón
const FLAME_OUTER = joinGeometries([flameTongue(0.5, 1, '#ff7a2a'), flameTongue(0.25, 0.62, '#ff8a34', -0.21, 0.38), flameTongue(0.225, 0.55, '#ff8a34', 0.21, -0.38)]);
const FLAME_INNER = flameTongue(0.33, 0.74, '#ffd060');
const FLAME_OUTER_MAT = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.82, depthWrite: false });
const FLAME_INNER_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });
const EMBER_MAT = new THREE.PointsMaterial({ color: '#ffd27a', size: 0.05, transparent: true, opacity: 0.9, depthWrite: false });
let fireSeed = 0;

let glowMaterial = null;
/** El halo de una llama: un círculo de luz que siempre mira a la cámara (no hay sin navegador). */
function fireGlow() {
  if (typeof document === 'undefined') return null;
  if (!glowMaterial) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 224, 150, 1)');
    grad.addColorStop(0.35, 'rgba(255, 150, 40, 0.5)');
    grad.addColorStop(1, 'rgba(255, 90, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    glowMaterial = new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 });
  }
  return new THREE.Sprite(glowMaterial);
}

/**
 * Una llama de `h` de alto con la base en (x, y, z): lenguas, corazón, halo y pavesas. Arde de
 * noche (la escena la enciende al anochecer y la apaga al amanecer), salvo con `night: false`.
 */
export function makeFire(x, y, z, h = 0.4, { night = true } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  for (const [geo, material, k] of [[FLAME_OUTER, FLAME_OUTER_MAT, 1], [FLAME_INNER, FLAME_INNER_MAT, 2]]) {
    const m = new THREE.Mesh(geo, material);
    m.scale.setScalar(h);
    m.castShadow = false;
    m.userData.layer = { s: h, k };
    g.add(m);
  }
  const glow = fireGlow();
  if (glow) {
    glow.scale.setScalar(h * 2.6);
    glow.position.y = h * 0.45;
    glow.userData.glow = h * 2.6;
    g.add(glow);
  }
  const embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), EMBER_MAT);
  embers.userData.embers = true;
  embers.frustumCulled = false;
  g.add(embers);
  g.userData.fire = { h, seed: (fireSeed += 1.93) % 6.28 };
  if (night) g.userData.night = true;
  return g;
}

/** Escalinata de `steps` peldaños; devuelve la altura de arriba. */
export function stylobate(g, w, d, steps = 3, x = 0, z = 0, stepH = 0.15) {
  for (let i = 0; i < steps; i++) g.add(box(w - i * 0.28, stepH, d - i * 0.28, i % 2 ? C.marbleDark : C.marble, x, i * stepH, z));
  return steps * stepH;
}

/** Columna con basa, fuste y capital. */
export function column(x, y, z, h, r = 0.12, color = C.marble) {
  const g = new THREE.Group();
  g.add(box(r * 2.5, 0.07, r * 2.5, color, 0, 0, 0));
  g.add(cyl(r * 0.85, r, h - 0.17, 10, color, 0, 0.07, 0));
  g.add(cyl(r * 1.35, r * 0.85, 0.06, 10, color, 0, h - 0.1, 0));
  g.add(box(r * 2.6, 0.06, r * 2.6, color, 0, h - 0.06, 0));
  g.position.set(x, y, z);
  return g;
}

/** Fila de `n` columnas de x0 a x1 (o, con `alongZ`, de z0 a z1 en la x dada). */
export function colonnade(g, { from, to, at, n, y, h, r = 0.12, alongZ = false, color }) {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    const v = from + (to - from) * t;
    g.add(alongZ ? column(at, y, v, h, r, color) : column(v, y, at, h, r, color));
  }
}

/** Tejado bajo a cuatro aguas de terracota. */
export function hipRoof(w, d, h, color = C.roofRed, x = 0, y = 0, z = 0) {
  const geo = new THREE.ConeGeometry(1, 1, 4);
  geo.rotateY(Math.PI / 4);
  geo.scale(w * 0.7071, h, d * 0.7071);
  geo.translate(0, h / 2, 0);
  const m = mesh(geo, color);
  m.position.set(x, y, z);
  return m;
}

/**
 * Tejado a dos aguas con frontón de mármol en los extremos (cumbrera a lo largo de Z):
 * el triángulo de la fachada queda mirando a +Z.
 */
export function pedimentRoof(w, h, d, x = 0, y = 0, z = 0, roof = C.roofRed, tympanum = '#4f6f9e') {
  const g = new THREE.Group();
  // (`roof` puede ser también los colores de las tejas: los templos consagrados)
  g.add(tiledGable(w, h, d, 0, 0, 0, typeof roof === 'object' ? roof : roof === C.gold ? TILE_GOLD : TILE));
  for (const s of [-1, 1]) {
    // Marco de mármol, tímpano pintado de azul y acroterias doradas en las esquinas
    g.add(gableRoof(w * 0.96, h * 0.92, 0.05, C.marble, 0, 0.02, s * (d / 2 + 0.02)));
    g.add(gableRoof(w * 0.74, h * 0.62, 0.02, tympanum, 0, 0.09, s * (d / 2 + 0.052)));
    const apex = mesh(new THREE.ConeGeometry(0.07, 0.16, 5), C.gold, { metalness: 0.5, roughness: 0.4 });
    apex.position.set(0, h + 0.06, s * (d / 2 + 0.02));
    g.add(apex);
    for (const k of [-1, 1]) g.add(box(0.07, 0.1, 0.07, C.gold, k * (w / 2 - 0.04), 0, s * (d / 2 + 0.02), { metalness: 0.5, roughness: 0.4 }));
  }
  // Antefijas a lo largo del alero
  for (let k = 0; k <= Math.floor(d / 0.32); k++) for (const s of [-1, 1]) g.add(box(0.05, 0.07, 0.04, C.marble, s * (w / 2 + 0.01), -0.02, -d / 2 + 0.16 + k * 0.32));
  g.position.set(x, y, z);
  return g;
}

// ── Tejados de teja ──────────────────────────────────────────────────────────
// Como los de verdad: el faldón oscuro (las canales), las cobijas redondas bajando por la pendiente
// en dos tonos, las hiladas marcadas y la cumbrera o los limatesas rematados.

const TILE = { base: '#9e3f22', rib: '#cf6038', rib2: '#c05532', line: '#a9452a', end: '#b5532f' };
const TILE_GOLD = { base: '#a8843a', rib: '#f2c94c', rib2: '#e3b23c', line: '#b8913e', end: '#c9a24a' };
const TILE_STEP = 0.15;
const UP = new THREE.Vector3(0, 1, 0);

/** Pieza redonda de `a` a `b` (una cobija o un caballete). */
function tileRod(g, a, b, r, color, rTop = r) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = mesh(new THREE.CylinderGeometry(rTop, r, d.length(), 7, 1, true), color);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  g.add(m);
}

/** Tejado de teja a dos aguas (cumbrera a lo largo de Z), del mismo tamaño que `gableRoof`. */
export function tiledGable(w, h, d, x = 0, y = 0, z = 0, p = TILE) {
  const g = new THREE.Group();
  g.add(gableRoof(w, h, d, p.base, 0, 0, 0));
  // Los hastiales, algo más claros que el faldón
  for (const s of [-1, 1]) g.add(gableRoof(w * 0.985, h * 0.985, 0.012, p.end, 0, 0, s * (d / 2 + 0.006)));
  const half = w / 2;
  const L = Math.hypot(half, h);
  const phi = Math.atan2(half, h);
  const slope = Math.PI / 2 - phi;
  const r = Math.min(0.062, w * 0.022);
  const n = Math.max(2, Math.floor((d - 0.1) / TILE_STEP));
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const zz = -d / 2 + 0.1 + (i + 0.5) * ((d - 0.2) / n);
      const rib = mesh(new THREE.CylinderGeometry(r, r * 1.13, L * 0.98, 7, 1, true), i % 4 ? p.rib : p.rib2);
      rib.position.set(s * (half / 2 + (h / L) * 0.015), h / 2 + (half / L) * 0.015, zz);
      rib.rotation.z = s * phi;
      g.add(rib);
    }
    // Hiladas: escalones a lo largo de la pendiente
    for (const k of [0.25, 0.5, 0.75]) {
      const course = box(0.06, 0.035, d - 0.12, p.line, 0, 0, 0);
      course.position.set(s * half * (1 - k), h * k + 0.02, 0);
      course.rotation.z = -s * slope;
      g.add(course);
    }
  }
  const ridge = cyl(r + 0.01, r + 0.01, d + 0.04, 7, p.line, 0, 0, 0);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.y = h;
  g.add(ridge);
  g.position.set(x, y, z);
  return g;
}

/** Tejado de teja a cuatro aguas (en punta), del mismo tamaño que `hipRoof`. */
export function tiledHip(w, d, h, x = 0, y = 0, z = 0, p = TILE) {
  const g = new THREE.Group();
  g.add(hipRoof(w, d, h, p.base, 0, 0, 0));
  const hw = w / 2;
  const hd = d / 2;
  const r = Math.min(0.055, Math.min(w, d) * 0.03);
  const v = (a, b, c) => new THREE.Vector3(a, b, c);
  // Faldones: delante y detrás (alero a lo largo de X) y a los lados (alero a lo largo de Z)
  const faces = [];
  for (const s of [-1, 1]) {
    faces.push({ span: hw, depth: hd, at: (u, k) => v(u, h * k, s * hd * (1 - k)), nrm: v(0, hd, s * h).normalize(), course: (len) => box(len, 0.03, 0.06, p.line, 0, 0, 0), tilt: (o) => (o.rotation.x = s * Math.atan2(h, hd)) });
    faces.push({ span: hd, depth: hw, at: (u, k) => v(s * hw * (1 - k), h * k, u), nrm: v(s * h, hw, 0).normalize(), course: (len) => box(0.06, 0.03, len, p.line, 0, 0, 0), tilt: (o) => (o.rotation.z = -s * Math.atan2(h, hw)) });
  }
  for (const f of faces) {
    const n = Math.max(2, Math.floor((f.span * 2) / TILE_STEP));
    for (let i = 0; i < n; i++) {
      const u = -f.span + (i + 0.5) * ((f.span * 2) / n);
      const kMax = 1 - Math.abs(u) / f.span;
      if (kMax < 0.1) continue;
      const lift = f.nrm.clone().multiplyScalar(r * 0.35);
      tileRod(g, f.at(u, 0).add(lift), f.at(u, kMax * 0.97).add(lift), r * 1.1, i % 4 ? p.rib : p.rib2, r);
    }
    for (const k of [0.3, 0.6]) {
      const c = f.course(f.span * 2 * (1 - k) - 0.06);
      c.position.copy(f.at(0, k)).addScaledVector(f.nrm, 0.02);
      f.tilt(c);
      g.add(c);
    }
  }
  // Limatesas: caballetes de las esquinas a la punta
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) tileRod(g, v(sx * hw, 0.01, sz * hd), v(0, h + 0.01, 0), r * 1.25, p.line);
  g.position.set(x, y, z);
  return g;
}

/** Tejado cónico de teja (base en y). */
export function tiledCone(rad, h, x = 0, y = 0, z = 0, p = TILE) {
  const g = new THREE.Group();
  const base = mesh(new THREE.ConeGeometry(rad, h, 14), p.base);
  base.position.y = h / 2;
  g.add(base);
  const n = Math.max(8, Math.round((Math.PI * 2 * rad) / 0.13));
  const L = Math.hypot(rad, h);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const out = new THREE.Vector3(Math.sin(a) * h, rad, Math.cos(a) * h).divideScalar(L).multiplyScalar(0.02);
    tileRod(g, new THREE.Vector3(Math.sin(a) * rad, 0, Math.cos(a) * rad).add(out), new THREE.Vector3(Math.sin(a) * rad * 0.1, h * 0.9, Math.cos(a) * rad * 0.1).add(out), 0.042, i % 4 ? p.rib : p.rib2, 0.012);
  }
  g.position.set(x, y, z);
  return g;
}

/**
 * Friso dórico alrededor de un arquitrabe de w × d (de y a y + h): triglifos azules
 * y metopas rojas, pintados como en los templos griegos.
 */
export function frieze(g, w, d, y, h = 0.2, x = 0, z = 0) {
  const step = 0.3;
  const faces = [
    [w, (u) => [x + u, z + d / 2 + 0.012], 0],
    [w, (u) => [x + u, z - d / 2 - 0.012], 0],
    [d, (u) => [x + w / 2 + 0.012, z + u], Math.PI / 2],
    [d, (u) => [x - w / 2 - 0.012, z + u], Math.PI / 2],
  ];
  for (const [len, at, rot] of faces) {
    const n = Math.max(2, Math.floor(len / step));
    for (let k = 0; k < n; k++) {
      const u = -len / 2 + (k + 0.5) * (len / n);
      const [px, pz] = at(u);
      const piece = box(k % 2 ? 0.11 : 0.07, h * 0.7, 0.02, k % 2 ? '#a8432f' : '#3f5f8f', px, y + h * 0.15, pz);
      piece.rotation.y = rot;
      g.add(piece);
    }
  }
}

/** Cúpula sobre un tambor; devuelve el grupo (su base va en y). */
export function dome(r, color = C.roofBlue, x = 0, y = 0, z = 0, drumH = 0.35, extra) {
  const g = new THREE.Group();
  g.add(cyl(r * 1.02, r * 1.05, drumH, 14, C.marble, 0, 0, 0));
  g.add(cyl(r * 1.1, r * 1.1, 0.06, 14, C.marbleDark, 0, drumH, 0));
  const cap = mesh(new THREE.SphereGeometry(r, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), color, extra);
  cap.position.y = drumH + 0.06;
  g.add(cap);
  g.add(cyl(0.05, 0.08, 0.25, 6, C.gold, 0, drumH + 0.06 + r * 0.95, 0, { metalness: 0.5, roughness: 0.4 }));
  g.position.set(x, y, z);
  return g;
}

const AMPHORA = (() => {
  const pts = [
    [0.0, 0.0],
    [0.05, 0.02],
    [0.1, 0.12],
    [0.13, 0.25],
    [0.12, 0.36],
    [0.07, 0.44],
    [0.045, 0.5],
    [0.06, 0.54],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 8);
})();

/** Ánfora de barro (unos 0,55 de alto). */
export function amphora(x, y, z, color = '#b9643a', s = 1) {
  const m = new THREE.Mesh(AMPHORA.clone(), mat(color));
  m.castShadow = true;
  m.position.set(x, y, z);
  m.scale.setScalar(s);
  return m;
}

/** Estatua de mármol o bronce sobre su pedestal. */
export function statue(x, z, color = C.marble, h = 0.9, extra) {
  const g = new THREE.Group();
  g.add(box(0.36, 0.32, 0.36, C.marbleDark, 0, 0, 0));
  g.add(cyl(0.09, 0.16, h * 0.62, 7, color, 0, 0.32, 0, extra));
  const head = mesh(new THREE.SphereGeometry(0.08, 8, 6), color, extra);
  head.position.y = 0.32 + h * 0.62 + 0.07;
  g.add(head);
  const arm = box(0.05, h * 0.42, 0.05, color, 0.14, 0.32 + h * 0.3, 0, extra);
  arm.rotation.z = -0.5;
  g.add(arm);
  g.position.set(x, 0, z);
  return g;
}

/** Pérgola con parra (sombra para las mesas). */
export function pergola(w, d, h, x = 0, z = 0) {
  const g = new THREE.Group();
  for (const [px, pz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) g.add(cyl(0.05, 0.06, h, 6, C.marble, px, 0, pz));
  for (const pz of [-d / 2, d / 2]) g.add(box(w + 0.2, 0.06, 0.07, C.woodDark, 0, h, pz));
  for (let i = 0; i < 5; i++) g.add(box(0.05, 0.05, d + 0.2, C.woodDark, -w / 2 + (w * i) / 4, h + 0.06, 0));
  const vines = ['#5f8f3a', '#6f9f45', '#4f7f32'];
  for (let i = 0; i < 7; i++) {
    const leaf = mesh(new THREE.DodecahedronGeometry(0.22), vines[i % 3]);
    leaf.position.set(-w / 2 + ((i * 0.61) % 1) * w, h + 0.12, -d / 2 + ((i * 0.37) % 1) * d);
    leaf.scale.y = 0.45;
    g.add(leaf);
  }
  g.position.set(x, 0, z);
  return g;
}

// ── Árboles del Mediterráneo ─────────────────────────────────────────────────

/** Ciprés: alto, estrecho y verde oscuro. */
export function cypress(color = '#2f5e34') {
  const t = new THREE.Group();
  t.add(cyl(0.06, 0.08, 0.3, 5, C.woodDark));
  const body = mesh(new THREE.ConeGeometry(0.34, 2.4, 7), color);
  body.position.y = 1.45;
  const belly = mesh(new THREE.SphereGeometry(0.34, 7, 5), color);
  belly.position.y = 0.55;
  belly.scale.y = 1.4;
  t.add(body, belly);
  return t;
}

/** Olivo: tronco retorcido y copa gris verdosa. */
export function olive(color = '#829a5c') {
  const t = new THREE.Group();
  const trunk = cyl(0.08, 0.13, 0.7, 5, '#6b5a45');
  trunk.rotation.z = 0.25;
  t.add(trunk);
  for (const [x, y, z, s] of [[0.15, 0.85, 0, 0.5], [-0.25, 0.75, 0.15, 0.4], [0.05, 1.0, -0.25, 0.38]]) {
    const crown = mesh(new THREE.DodecahedronGeometry(s), color);
    crown.position.set(x, y, z);
    crown.scale.y = 0.7;
    t.add(crown);
  }
  return t;
}

/** Un árbol del Mediterráneo al azar: olivo, ciprés o pino piñonero. */
export function mediterraneanTree(r) {
  if (r < 0.4) return olive(r < 0.2 ? '#829a5c' : '#76925a');
  if (r < 0.75) return cypress(r < 0.58 ? '#2f5e34' : '#36683a');
  return stonePine(r < 0.88 ? '#476f3a' : '#3f6633');
}

/** Hoja de palmera: una tira arqueada que se estrecha en la punta, con el nervio en lomo (por las dos caras). */
function frondGeometry(L, rise, droop, width) {
  const S = 5;
  const rows = [];
  for (let i = 0; i <= S; i++) {
    const u = i / S;
    const d = L * u;
    const x = d * Math.cos(rise);
    const y = d * Math.sin(rise) - droop * d * d;
    const w = width * Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.08)) * (i % 2 ? 1 : 0.8);
    rows.push([new THREE.Vector3(x, y - 0.03 * w / width, -w), new THREE.Vector3(x, y + 0.035, 0), new THREE.Vector3(x, y - 0.03 * w / width, w)]);
  }
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
  for (let i = 0; i < S; i++) {
    const [l0, m0, r0] = rows[i];
    const [l1, m1, r1] = rows[i + 1];
    tri(l0, m0, m1);
    tri(l0, m1, l1);
    tri(m0, r0, r1);
    tri(m0, r1, m1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Palmera: tronco curvado y anillado que se estrecha hacia arriba, corona de hojas arqueadas
 * (las de abajo, más caídas y amarillentas) y unos cocos. `rand` da la variedad de cada una.
 */
export function palmTree(rand = Math.random) {
  const t = new THREE.Group();
  const H = 1.65 + rand() * 0.45;
  const lean = 0.18 + rand() * 0.22;
  const S = 6;
  const pts = [];
  for (let i = 0; i <= S; i++) {
    const u = i / S;
    pts.push(new THREE.Vector3(lean * H * u * u, H * u, 0));
  }
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < S; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dir = b.clone().sub(a);
    const len = dir.length();
    const r0 = 0.12 * (1 - (i / S) * 0.45);
    const r1 = 0.12 * (1 - ((i + 1) / S) * 0.45);
    const seg = mesh(new THREE.CylinderGeometry(r1, r0 * 1.06, len * 1.04, 7), i % 2 ? '#a07c50' : '#8d6c43');
    seg.position.copy(a).add(b).multiplyScalar(0.5);
    seg.quaternion.setFromUnitVectors(up, dir.normalize());
    t.add(seg);
  }
  const top = pts[S];
  const greens = ['#3f8a3a', '#4f9a3a', '#5aa544', '#468f36'];
  const N = 8;
  for (let k = 0; k < N; k++) {
    const low = k % 3 === 0;
    const frond = mesh(
      frondGeometry(0.95 + rand() * 0.35, low ? -0.1 : 0.25 + rand() * 0.35, low ? 0.55 : 0.32 + rand() * 0.15, 0.17 + rand() * 0.04),
      low ? '#7f9a3a' : greens[k % greens.length],
    );
    frond.position.copy(top);
    frond.rotation.y = (k / N) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    t.add(frond);
  }
  // Brote del centro y cocos
  const bud = mesh(new THREE.ConeGeometry(0.07, 0.22, 6), '#5aa544');
  bud.position.copy(top).add(new THREE.Vector3(0, 0.08, 0));
  t.add(bud);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + rand();
    const nut = mesh(new THREE.SphereGeometry(0.065, 6, 5), '#6b4a2a');
    nut.position.copy(top).add(new THREE.Vector3(Math.cos(a) * 0.09, -0.1, Math.sin(a) * 0.09));
    t.add(nut);
  }
  return t;
}

/** Pino piñonero: tronco alto y copa ancha y plana, como una sombrilla. */
export function stonePine(color = '#476f3a') {
  const t = new THREE.Group();
  const trunk = cyl(0.07, 0.12, 1.7, 5, '#7a5a3c');
  trunk.rotation.z = -0.12;
  t.add(trunk);
  const crown = mesh(new THREE.DodecahedronGeometry(0.85), color);
  crown.position.set(0.2, 1.95, 0);
  crown.scale.set(1.25, 0.42, 1.1);
  t.add(crown);
  return t;
}

// ── Edificios ────────────────────────────────────────────────────────────────

function ayuntamiento(level) {
  // Palacio de gobierno: escalinata, sala rodeada de columnas, tejado de terracota y cúpula
  const g = new THREE.Group();
  const y0 = stylobate(g, 4.6, 4.6, 3);
  g.add(box(1.6, 0.3, 0.6, C.marble, 0, 0, 2.55));
  const h = 1.5;
  // Sala con puerta y ventanas entre las columnas
  g.add(box(2.9, h, 2.9, C.wall, 0, y0, 0));
  g.add(box(0.6, 0.85, 0.05, C.woodDark, 0, y0, 1.46));
  for (const x of [-0.9, 0.9]) g.add(box(0.3, 0.42, 0.05, C.dark, x, y0 + 0.65, 1.46, WINDOW_GLOW));
  for (const s of [-1, 1]) for (const z of [-0.8, 0.8]) g.add(box(0.05, 0.42, 0.3, C.dark, s * 1.46, y0 + 0.65, z, WINDOW_GLOW));
  // Peristilo: más columnas al frente con el nivel
  const front = Math.min(6, 4 + Math.floor(level / 4));
  colonnade(g, { from: -1.95, to: 1.95, at: 1.95, n: front, y: y0, h });
  colonnade(g, { from: -1.95, to: 1.95, at: -1.95, n: 4, y: y0, h });
  for (const x of [-1.95, 1.95]) colonnade(g, { from: -0.65, to: 0.65, at: x, n: 2, y: y0, h, alongZ: true });
  // Arquitrabe con friso y tejado
  g.add(box(4.25, 0.22, 4.25, C.marbleDark, 0, y0 + h, 0));
  frieze(g, 4.25, 4.25, y0 + h, 0.22);
  g.add(box(4.35, 0.06, 4.35, C.marble, 0, y0 + h + 0.22, 0));
  const top = y0 + h + 0.28;
  g.add(tiledHip(4.4, 4.4, 0.7, 0, top, 0));
  // Cúpula desde el nivel 3 (dorada desde el 8) con su linterna de columnas a partir del 6
  let peak = top + 0.7;
  if (level >= 3) {
    const r = 0.95 + Math.min(level, 12) * 0.02;
    const drum = level >= 6 ? 0.7 : 0.35;
    const golden = level >= 8;
    g.add(dome(r, golden ? C.gold : C.roofBlue, 0, top + 0.35, 0, drum, golden ? { metalness: 0.55, roughness: 0.35 } : undefined));
    peak = top + 0.35 + drum + 0.06 + r + 0.2;
  }
  // Estatuas a los lados de la escalinata, pegadas a ella
  if (level >= 5) for (const x of [-1.05, 1.05]) g.add(statue(x, 2.55, level >= 9 ? C.gold : C.marble, 0.8, level >= 9 ? { metalness: 0.5, roughness: 0.4 } : undefined));
  // Estandarte
  g.add(cyl(0.035, 0.035, 1.2, 6, C.dark, 0, peak, 0));
  const flag = box(0.7, 0.4, 0.03, '#a8231a', 0, 0, 0);
  flag.geometry.translate(0.35, 0, 0);
  flag.position.set(0, peak + 0.95, 0);
  flag.userData.wave = true;
  // (el estandarte del jugador: su color y su emblema, ver paintBanner en World.js; el valor, ancho / alto)
  flag.userData.banner = 0.7 / 0.4;
  g.add(flag);
  return g;
}

// ── Trabajadores ─────────────────────────────────────────────────────────────

const TOOL_HEADS = {
  martillo: (arm) => arm.add(box(0.07, 0.1, 0.1, '#4a4f57', 0.27, -0.05, 0, { metalness: 0.5, roughness: 0.4 })),
  hacha: (arm) => arm.add(box(0.05, 0.14, 0.03, '#c9ced6', 0.26, -0.1, 0, { metalness: 0.6, roughness: 0.35 })),
  pico: (arm) => arm.add(box(0.03, 0.24, 0.03, '#8a8f96', 0.27, -0.12, 0, { metalness: 0.4, roughness: 0.5 })),
  azada: (arm) => arm.add(box(0.03, 0.06, 0.12, '#8a8f96', 0.28, -0.09, 0)),
};

/**
 * Trabajador que golpea sin parar con su herramienta (martillo, hacha, pico o azada).
 * Mira hacia (tx, tz) desde (x, z); `base` y `amp` (radianes) fijan a qué altura golpea.
 */
function worker(tool, x, z, tx, tz, { phase = 0, color = '#8a5a3a', speed = 6, base = 0.15, amp = 0.6 } = {}) {
  const g = new THREE.Group();
  g.add(cyl(0.08, 0.11, 0.3, 6, color));
  g.add(box(0.17, 0.05, 0.17, '#5e3b1c', 0, 0, 0));
  const head = mesh(new THREE.SphereGeometry(0.065, 6, 5), '#e8c39e');
  head.position.y = 0.37;
  g.add(head);
  // El brazo con la herramienta sube y baja (gira sobre el hombro)
  const arm = new THREE.Group();
  arm.position.set(0.03, 0.27, 0.07);
  arm.add(box(0.3, 0.03, 0.03, C.woodDark, 0.15, -0.015, 0));
  TOOL_HEADS[tool](arm);
  arm.userData.wiggle = { base, amp, speed, phase };
  g.add(arm);
  g.scale.setScalar(1.5);
  g.position.set(x, 0, z);
  // El +X del trabajador apunta a lo que trabaja
  g.rotation.y = Math.atan2(-(tz - z), tx - x);
  return g;
}

/** Chispas que saltan del yunque cada vez que baja el martillo (que golpea a `speed`). */
function sparks(x, y, z, speed) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  for (let i = 0; i < 7; i++) {
    const s = mesh(new THREE.BoxGeometry(0.045, 0.045, 0.045), '#ffcf5a', { emissive: '#ff9a1a', emissiveIntensity: 2.2 });
    s.castShadow = false;
    const a = (i / 7) * Math.PI * 2;
    s.userData.dir = [Math.cos(a), Math.sin(a)];
    g.add(s);
  }
  g.userData.sparks = { speed };
  return g;
}

/** Tronco cortado con las caras claras de la sierra en los extremos (largo en el eje X). */
function cutLog(len, r, x, y, z, rotY = 0) {
  const g = new THREE.Group();
  const bark = mesh(new THREE.CylinderGeometry(r, r * 1.04, len, 8), r > 0.13 ? '#6e4a2a' : C.wood);
  bark.rotation.z = Math.PI / 2;
  g.add(bark);
  for (const sx of [-1, 1]) {
    const face = mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.92, 0.012, 8), '#e2c48c');
    face.rotation.z = Math.PI / 2;
    face.position.x = sx * (len / 2 + 0.004);
    g.add(face);
    const ring = mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.014, 8), '#c9a066');
    ring.rotation.z = Math.PI / 2;
    ring.position.x = sx * (len / 2 + 0.006);
    g.add(ring);
  }
  g.position.set(x, y + r, z);
  g.rotation.y = rotY;
  return g;
}

/** Pila de troncos en pirámide (rows filas de abajo arriba). */
function logPile(x, z, rotY, len = 1.3, rows = 3, r = 0.15) {
  const g = new THREE.Group();
  for (let row = 0; row < rows; row++) {
    const n = rows - row + 1;
    for (let k = 0; k < n; k++) g.add(cutLog(len + (k % 2) * 0.08, r, 0, row * r * 1.7, (k - (n - 1) / 2) * r * 2.02));
  }
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

/** Pila de tablones aserrados, cruzados en capas para que se aireen. */
function plankStack(x, z, rotY, layers = 4) {
  const g = new THREE.Group();
  for (let l = 0; l < layers; l++) {
    const across = l % 2 === 1;
    for (let k = 0; k < (across ? 3 : 5); k++) {
      const off = (k - (across ? 1 : 2)) * (across ? 0.42 : 0.17);
      g.add(across ? box(0.07, 0.06, 0.95, '#c79a5e', off, l * 0.065, 0) : box(1.1, 0.06, 0.15, '#d4a96b', 0, l * 0.065, off));
    }
  }
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

/**
 * Aserradero de madera: un gran cobertizo abierto de vigas y postes con tejado de teja, apoyado
 * en un muro y una torre de piedra; dentro, la rueda que mueve la sierra y la mesa de corte; fuera,
 * pilas de troncos y de tablones, una cerca de varas y la carreta de bueyes cargada.
 */
function aserradero(level) {
  const g = new THREE.Group();
  // Muro trasero y torre de piedra en un extremo
  g.add(box(2.9, 1.2, 0.3, C.stone, -0.2, 0, -1.25));
  g.add(box(0.75, 2.0, 0.75, C.stone, -1.5, 0, -1.05), box(0.85, 0.12, 0.85, C.stoneDark, -1.5, 2.0, -1.05));
  g.add(box(0.25, 0.32, 0.05, C.dark, -1.5, 1.35, -0.66, WINDOW_GLOW));
  g.add(tiledHip(0.95, 0.95, 0.42, -1.5, 2.1, -1.05));
  // Cobertizo: postes, vigas y tejado de teja a dos aguas (abierto por delante y los lados)
  const posts = [[-1.05, -0.95], [0.25, -0.95], [1.4, -0.95], [-1.05, 0.55], [0.25, 0.55], [1.4, 0.55]];
  for (const [px, pz] of posts) g.add(box(0.14, 1.35, 0.14, C.woodDark, px, 0, pz));
  for (const pz of [-0.95, 0.55]) g.add(box(2.7, 0.14, 0.16, C.wood, 0.17, 1.35, pz));
  for (const px of [-1.05, 0.25, 1.4]) g.add(box(0.14, 0.14, 1.66, C.wood, px, 1.35, -0.2));
  // Tornapuntas en los postes delanteros
  for (const px of [-1.05, 0.25, 1.4]) {
    for (const sx of [-1, 1]) {
      const brace = box(0.06, 0.45, 0.06, C.woodDark, px + sx * 0.16, 1.05, 0.55);
      brace.rotation.z = sx * 0.75;
      g.add(brace);
    }
  }
  const roof = tiledGable(3.2, 0.7, 2.15, 0.17, 1.49, -0.2);
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  // Rueda que mueve la sierra (gira), con sus radios, bajo el cobertizo
  const wheel = new THREE.Group();
  wheel.position.set(-0.45, 0.62, -0.55);
  const rim = mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 16), C.woodDark);
  wheel.add(rim);
  for (let k = 0; k < 8; k++) {
    const spoke = box(0.04, 0.96, 0.04, C.wood, 0, -0.48, 0);
    spoke.rotation.z = (k / 8) * Math.PI;
    spoke.position.set(0, 0, 0);
    wheel.add(spoke);
  }
  const hub = cyl(0.08, 0.08, 0.14, 8, C.woodDark, 0, 0, 0);
  hub.rotation.x = Math.PI / 2;
  hub.position.y = 0;
  wheel.add(hub);
  wheel.userData.spin = { axis: 'z', speed: 1.2 };
  g.add(wheel);
  g.add(box(0.1, 0.67, 0.1, C.woodDark, -0.45, 0, -0.8), box(0.1, 0.67, 0.1, C.woodDark, -0.45, 0, -0.3));
  // Eje de la rueda, de poste a poste
  const axle = cyl(0.035, 0.035, 0.56, 6, C.dark, 0, 0, 0);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(-0.45, 0.62, -0.55);
  g.add(axle);
  // Mesa de corte con el disco de la sierra y un tronco a medio cortar
  g.add(box(1.25, 0.5, 0.5, C.woodLight, 0.7, 0, -0.2));
  const pivot = new THREE.Group();
  pivot.position.set(0.7, 0.72, -0.2);
  const saw = mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 16), '#c9ced6', { metalness: 0.6, roughness: 0.35 });
  saw.rotation.x = Math.PI / 2;
  saw.userData.spin = { axis: 'y', speed: 6 };
  pivot.add(saw);
  g.add(pivot);
  g.add(cutLog(1.1, 0.13, 0.85, 0.5, -0.2));
  // Pilas de troncos y de tablones en el patio (más con el nivel)
  const piles = [
    () => logPile(-1.4, 1.3, 0.2, 1.4, 3),
    () => plankStack(1.25, 1.25, -0.3, 5),
    () => logPile(2.0, -0.4, Math.PI / 2 + 0.15, 1.2, 2),
    () => plankStack(-0.15, 1.55, 0.1, 4),
    () => logPile(-2.15, 0.05, Math.PI / 2, 1.2, 2, 0.13),
    () => plankStack(2.05, 0.9, 0.9, 6),
  ];
  const n = Math.min(piles.length, 2 + Math.floor(level / 2));
  for (let i = 0; i < n; i++) g.add(piles[i]());
  // Cerca de varas a un lado del patio
  for (let k = 0; k < 5; k++) g.add(box(0.06, 0.5, 0.06, C.woodDark, -2.3 + k * 0.45, 0, 1.95));
  for (const y of [0.18, 0.4]) g.add(box(1.9, 0.05, 0.04, C.wood, -1.4, y, 1.95));
  // Carreta de bueyes cargada de troncos
  const cart = new THREE.Group();
  cart.add(box(0.9, 0.08, 0.5, C.wood, 0, 0.25, 0), box(0.05, 0.05, 0.7, C.woodDark, 0, 0.22, 0.55));
  for (const sx of [-1, 1]) {
    const wh = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 10), C.woodDark);
    wh.rotation.z = Math.PI / 2;
    wh.position.set(sx * 0.48, 0.2, 0);
    cart.add(wh);
  }
  cart.add(cutLog(0.95, 0.08, 0, 0.33, -0.1), cutLog(0.95, 0.08, 0, 0.33, 0.1), cutLog(0.95, 0.08, 0, 0.47, 0));
  const ox = new THREE.Group();
  ox.add(box(0.3, 0.3, 0.6, '#8a6a4a', 0, 0.22, 0), box(0.2, 0.2, 0.22, '#7a5a3a', 0, 0.36, 0.38));
  for (const [lx, lz] of [[-0.1, -0.2], [0.1, -0.2], [-0.1, 0.2], [0.1, 0.2]]) ox.add(box(0.06, 0.22, 0.06, '#5e3b1c', lx, 0, lz));
  ox.position.set(0, 0, 1.15);
  cart.add(ox);
  cart.position.set(2.0, 0, -1.55);
  cart.rotation.y = -0.4;
  if (level >= 4) g.add(cart);
  // Leñador partiendo troncos y un aserrador en la mesa
  g.add(box(0.3, 0.25, 0.3, C.woodLight, 0.35, 0, 1.0));
  g.add(worker('hacha', -0.1, 1.0, 0.35, 1.0, { color: '#6b8f3a', speed: 3.5, base: 0.25 }));
  g.add(worker('pico', 0.75, 0.35, 0.75, -0.2, { color: '#8a5a3a', speed: 2.6, phase: 1.3, base: 0.5, amp: 0.35 }));
  return g;
}

/** Peñas de roca que funden el edificio con la falda del monte que tiene detrás. */
function rockFlank(g, spots, color = C.stoneDark) {
  for (const [x, y, z, s, sy] of spots) {
    const rock = mesh(new THREE.DodecahedronGeometry(s), color);
    rock.scale.set(1, sy ?? 0.9, 0.85);
    rock.position.set(x, y, z);
    rock.rotation.y = x * 1.7 + z;
    g.add(rock);
  }
}

/** Grúa de cantera: mástil de madera con tornapuntas, pluma horizontal que gira y un sillar colgando del cabo. */
function derrick(x, z, rotY, h = 2.4) {
  const g = new THREE.Group();
  g.add(box(0.14, h, 0.14, C.wood, 0, 0, 0));
  // Tornapuntas que sujetan el mástil
  for (const [dx, dz] of [[0.45, 0], [-0.45, 0], [0, 0.45]]) {
    const brace = box(0.06, h * 0.55, 0.06, C.woodDark, dx * 0.5, 0, dz * 0.5);
    brace.rotation.set(dz ? -0.42 : 0, 0, dx ? (dx > 0 ? 0.42 : -0.42) : 0);
    g.add(brace);
  }
  // La pluma gira despacio, como si llevara la piedra al carro
  const jib = new THREE.Group();
  jib.position.set(0, h - 0.1, 0);
  jib.add(box(1.7, 0.1, 0.1, C.woodLight, 0.6, 0, 0), box(0.5, 0.08, 0.08, C.woodDark, -0.35, 0, 0));
  jib.add(box(0.3, 0.25, 0.25, '#9a8f7c', -0.55, -0.18, 0));
  jib.add(box(0.02, 1.15, 0.02, '#8a7350', 1.35, -1.15, 0), box(0.38, 0.28, 0.32, '#ece6d8', 1.35, -1.43, 0));
  jib.userData.swing = { speed: 0.4, amp: 0.55 };
  g.add(jib);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

/** Andamio de madera con escalera, pegado a una cara de la cantera. */
function scaffold(x, z, w, h) {
  const g = new THREE.Group();
  for (const px of [-w / 2, w / 2]) g.add(box(0.05, h, 0.05, C.wood, px, 0, 0));
  for (let y = 0.5; y < h; y += 0.55) g.add(box(w, 0.04, 0.22, C.woodLight, 0, y, 0.08));
  const ladder = new THREE.Group();
  for (const px of [-0.08, 0.08]) ladder.add(box(0.025, h, 0.025, C.woodDark, px, 0, 0));
  for (let y = 0.15; y < h; y += 0.18) ladder.add(box(0.16, 0.02, 0.02, C.woodDark, 0, y, 0));
  ladder.position.set(w / 2 - 0.15, 0, 0.18);
  ladder.rotation.x = -0.12;
  g.add(ladder);
  g.position.set(x, 0, z);
  return g;
}

/**
 * Cantera de mármol excavada en la ladera: terrazas blancas escalonadas con las caras cortadas a
 * escuadra, andamios y grúas de madera, sillares en hileras, un cobertizo y el camino de tierra.
 */
function cantera(level) {
  const g = new THREE.Group();
  const marble = ['#f3efe6', '#ebe5d8', '#f7f4ec', '#e2dbcb'];
  const cut = '#c8c0ae';
  // Terrazas: cada una más alta y más atrás, hechas de bloques (como se cortan); con el nivel se
  // abren más terrazas
  const tiers = Math.min(5, 2 + Math.floor(level / 3));
  for (let t = 0; t < tiers; t++) {
    const top = 0.5 + t * 0.55;
    const z = -0.9 - t * 0.5;
    const span = 3.4 - t * 0.25;
    const blocks = 5;
    for (let b = 0; b < blocks; b++) {
      const bw = span / blocks;
      const bx = -span / 2 + bw * (b + 0.5);
      // Algún hueco donde ya se sacó el bloque
      const taken = (t + b * 3 + level) % 7 === 0 && t < tiers - 1;
      const bh = taken ? top - 0.35 : top;
      g.add(box(bw - 0.02, bh, 0.5, marble[(t + b) % marble.length], bx, 0, z));
      // Juntas y marcas de los cortes en la cara
      g.add(box(0.015, bh - 0.04, 0.012, cut, bx - bw / 2 + 0.01, 0.02, z + 0.252));
      if (bh > 0.6) g.add(box(bw - 0.06, 0.015, 0.012, cut, bx, bh * 0.5, z + 0.252));
    }
  }
  // Los costados de la ladera, también de mármol, para que la cantera se meta en el monte
  for (const s of [-1, 1]) {
    for (let t = 0; t < tiers; t += 2) {
      const rock = mesh(new THREE.DodecahedronGeometry(0.42 + t * 0.08), marble[(t + 1) % marble.length]);
      rock.scale.set(0.8, 1.2, 0.8);
      rock.position.set(s * (2.05 - t * 0.12), 0.3 + t * 0.42, -0.95 - t * 0.5);
      g.add(rock);
    }
  }
  // Andamios contra las caras y grúas en A
  g.add(scaffold(-0.9, -0.55, 0.8, 1.05));
  if (tiers > 2) g.add(scaffold(0.85, -1.05, 0.7, 1.55));
  g.add(derrick(1.35, 0.3, Math.PI + 0.4, 2.5));
  if (level >= 6) g.add(derrick(-1.5, -0.2, 0.3, 2.2));
  // Sillares cortados en hileras, listos para el carro (más con el nivel)
  const n = Math.min(12, 3 + level);
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 4);
    const k = i % 4;
    const stacked = row >= 2;
    g.add(box(0.42, 0.3, 0.32, marble[i % marble.length], -1.2 + k * 0.5, stacked ? 0.3 : 0, 0.55 + (row % 2) * 0.42));
  }
  // Cobertizo de los canteros: tejadillo de cañas sobre cuatro postes
  const shed = new THREE.Group();
  for (const [px, pz] of [[-0.35, -0.25], [0.35, -0.25], [-0.35, 0.25], [0.35, 0.25]]) shed.add(box(0.05, 0.6, 0.05, C.woodDark, px, 0, pz));
  const roof = box(0.9, 0.05, 0.7, '#b9955a', 0, 0.6, 0);
  roof.rotation.x = 0.12;
  shed.add(roof, box(0.5, 0.25, 0.3, '#ece6d8', 0, 0, 0));
  shed.position.set(1.55, 0, 1.25);
  g.add(shed);
  // Rodillos y trineo de madera para arrastrar los bloques
  for (let k = 0; k < 3; k++) {
    const roller = cyl(0.05, 0.05, 0.5, 6, C.woodLight, 0, 0, 0);
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0.3, 0.05, 1.45 + k * 0.18);
    g.add(roller);
  }
  // Cipreses junto al camino
  for (const [cx, cz] of [[-1.85, 1.2], [-2.1, 0.6]]) {
    const c = cypress('#2f5e34');
    c.scale.setScalar(0.45);
    c.position.set(cx, 0, cz);
    g.add(c);
  }
  // Canteros: uno labra un sillar y otro sube por el andamio
  g.add(box(0.45, 0.32, 0.36, '#ece6d8', -0.2, 0, 1.25));
  g.add(worker('pico', -0.7, 1.4, -0.2, 1.25, { color: '#7a6a55', speed: 4, phase: 1, base: 0.45 }));
  g.add(worker('pico', 0.15, -0.35, 0.15, -0.9, { color: '#8a5a3a', speed: 3.4, phase: 2.2, base: 0.4 }));
  return g;
}

/** Racimo de cristales azules clavados en la roca, inclinados hacia fuera (de tamaño `s`). */
function crystalCluster(g, x, y, z, s = 1, n = 5, seed = 0) {
  const look = { emissive: '#2aa8d8', emissiveIntensity: 0.6, roughness: 0.25 };
  for (let k = 0; k < n; k++) {
    const big = k === 0;
    const h = s * (big ? 1 : 0.5 + ((k * 37 + seed) % 5) * 0.09);
    const c = mesh(new THREE.OctahedronGeometry(0.32), k % 3 === 2 ? '#a8e4ff' : C.crystal, look);
    c.scale.set(h * 0.85, h * 2.4, h * 0.85);
    const a = (k / n) * Math.PI * 2 + seed;
    const d = big ? 0 : s * 0.24;
    c.position.set(x + Math.cos(a) * d, y + h * 0.3, z + Math.sin(a) * d * 0.6);
    c.rotation.set(0.25 + (big ? 0 : 0.3), seed + k, big ? 0 : Math.cos(a) * 0.55);
    g.add(c);
  }
}

/** Vagoneta de madera con ruedas de hierro, llena de cristales, a lo largo de Z. */
function mineCart(g, x, z, rot = 0) {
  const c = new THREE.Group();
  c.add(box(0.5, 0.3, 0.62, '#8b5a2b', 0, 0.1, 0));
  for (const s of [-1, 1]) c.add(box(0.52, 0.04, 0.04, '#3a3632', 0, 0.36, s * 0.3), box(0.04, 0.04, 0.64, '#3a3632', s * 0.25, 0.36, 0));
  for (const sx of [-0.2, 0.2]) {
    for (const sz of [-0.2, 0.2]) {
      const w = cyl(0.09, 0.09, 0.05, 10, '#3a3632', 0, 0, 0);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx * 1.4, 0.09, sz);
      c.add(w);
    }
  }
  crystalCluster(c, 0, 0.32, 0, 0.45, 5, x);
  c.position.set(x, 0, z);
  c.rotation.y = rot;
  g.add(c);
}

/** Bloque de caliza clara, algo ladeado (las peñas de la mina). */
function boulder(g, x, y, z, s, k = 0) {
  const b = box(s * 1.15, s * 0.85, s, ['#d8ccb0', '#cdbf9f', '#e2d7bd'][k % 3], 0, 0, 0);
  b.position.set(x, y, z);
  b.rotation.set(Math.sin(k * 3.1) * 0.12, k * 0.7, Math.cos(k * 2.3) * 0.1);
  g.add(b);
}

/**
 * La mina de cristal: un roquedal de caliza en la falda del monte con un gran racimo de cristales
 * azules que pica un minero, la boca de la galería con su entibado y la vía por donde salen las
 * vagonetas cargadas; a la izquierda, una terraza de sillares con la greca azul, escalera, un toldo
 * sobre las mesas donde se clasifica el cristal y una grúa de madera que sube las cajas. El monte
 * queda detrás (-Z).
 */
function mina(level) {
  const g = new THREE.Group();
  const BLUE = '#2a56a8';
  const tunic = '#e8e2d0';
  // El roquedal: peñas de caliza amontonadas, más altas hacia el monte
  const rocks = [
    [-0.15, 0.5, -1.2, 1.1], [1.45, 0.55, -1.5, 1.0], [2.0, 0.45, -0.2, 0.85], [-0.6, 0.45, -1.6, 0.95],
    [0.8, 1.35, -1.6, 1.05], [1.8, 1.2, -1.2, 0.9], [-0.1, 1.4, -1.9, 0.95], [1.3, 2.05, -1.9, 0.9],
    [0.3, 2.2, -2.2, 0.85], [2.1, 0.35, 0.6, 0.6], [-1.6, 0.55, -1.8, 0.9], [-1.0, 1.4, -2.2, 0.8],
  ];
  rocks.forEach(([x, y, z, s], k) => boulder(g, x, y, z, s, k));
  for (const [x, y, z] of [[1.6, 1.75, -1.0], [-0.5, 1.95, -1.9], [2.2, 0.95, 0.1]]) {
    const b = mesh(new THREE.SphereGeometry(0.22, 7, 5), '#6f8f3e');
    b.position.set(x, y, z);
    g.add(b);
  }
  // La boca de la galería, con el entibado de madera y herrajes
  const tx = 1.0;
  const tz = -0.45;
  // El hueco, negro y sin recibir la luz del sol (si no, de día se vería gris): va justo detrás del
  // entibado, delante de la ladera del monte, que si no asomaría por dentro. Va aparte, sin fundirse
  const hole = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.05, 0.12), new THREE.MeshBasicMaterial({ color: '#050403' }));
  hole.position.set(tx, 0.525, tz - 0.02);
  hole.userData.solo = true;
  g.add(hole);
  // El entibado de madera con sus herrajes
  for (const s of [-1, 1]) g.add(box(0.16, 1.15, 0.18, '#7a4e26', tx + s * 0.52, 0, tz + 0.12));
  g.add(box(1.36, 0.2, 0.24, '#6b4524', tx, 1.12, tz + 0.12));
  for (const s of [-1, 1]) g.add(box(0.06, 0.06, 0.03, '#3a3632', tx + s * 0.5, 1.2, tz + 0.25), box(0.05, 0.05, 0.03, '#3a3632', tx + s * 0.52, 0.85, tz + 0.22));
  // Un farol junto a la boca (se enciende de noche)
  g.add(box(0.03, 0.25, 0.03, C.dark, tx + 0.64, 0.95, tz + 0.24), box(0.1, 0.12, 0.1, C.dark, tx + 0.64, 0.8, tz + 0.24, WINDOW_GLOW));
  // Las peñas que abrazan la boca: a los lados, encima del dintel y su roca colgada
  const hug = [
    [tx - 0.98, 0.45, tz - 0.12, 0.62, 21], [tx + 0.98, 0.42, tz - 0.12, 0.6, 22],
    [tx - 0.8, 1.12, tz - 0.22, 0.55, 23], [tx + 0.82, 1.08, tz - 0.22, 0.52, 24],
    [tx - 0.05, 1.55, tz - 0.32, 0.72, 25], [tx + 0.35, 1.45, tz - 0.12, 0.42, 26],
  ];
  for (const [x, y, z, s, k] of hug) boulder(g, x, y, z, s, k);
  // Piedras sueltas a la entrada, a los lados de la vía
  for (const [dx, dz, s] of [[-0.55, 0.35, 0.16], [0.6, 0.3, 0.14], [-0.68, 0.6, 0.11], [0.7, 0.62, 0.1]]) {
    const st = mesh(new THREE.DodecahedronGeometry(s), '#c9bd9f');
    st.position.set(tx + dx, s * 0.5, tz + dz);
    st.scale.y = 0.7;
    g.add(st);
  }
  // Cristales que brillan en la entrada de la galería
  crystalCluster(g, tx - 0.28, 0.02, tz + 0.08, 0.32, 3, 1.3);
  // La vía que sale de la galería hacia delante, con sus traviesas
  for (const s of [-1, 1]) g.add(box(0.05, 0.06, 2.6, '#5e5850', tx + s * 0.22, 0, tz + 1.4));
  for (let k = 0; k < 8; k++) g.add(box(0.6, 0.03, 0.09, '#6b4524', tx, 0, tz + 0.25 + k * 0.33));
  mineCart(g, tx, tz + 1.1);
  if (level >= 4) mineCart(g, tx, tz + 2.3);
  // El gran racimo de cristal en la roca, sobre la galería, y el minero que lo pica
  crystalCluster(g, 0.15, 0.95, -0.75, 1.0 + Math.min(level, 10) * 0.04, 8, 0.4);
  g.add(worker('pico', -0.2, -0.25, 0.15, -0.75, { color: tunic, speed: 4.5, phase: 2, base: 0.1 }));
  // Más vetas de cristal por las peñas con el nivel
  const veins = [[1.8, 1.0, -0.55, 0.5], [2.15, 0.55, 0.85, 0.4], [0.8, 1.85, -1.15, 0.45], [-0.55, 1.0, -1.15, 0.45], [1.55, 2.3, -1.45, 0.4]];
  for (let i = 0; i < Math.min(veins.length, Math.floor(level / 2)); i++) crystalCluster(g, ...veins[i], 4, i * 1.7);
  // La terraza de sillares de la izquierda, con su greca azul y la escalera
  const P = { x: -1.3, z: 0.45, w: 1.7, d: 1.9, h: 0.6 };
  g.add(box(P.w, P.h, P.d, C.stone, P.x, 0, P.z));
  ashlarFace(g, { x: P.x, z: P.z + P.d / 2, len: P.w, y0: 0, y1: P.h - 0.02, out: 1, course: 0.2, block: 0.42 });
  ashlarFace(g, { x: P.x - P.w / 2, z: P.z, len: P.d, y0: 0, y1: P.h - 0.02, alongZ: true, out: -1, course: 0.2, block: 0.42 });
  greekKey(g, P.w + 0.04, P.d + 0.04, 0.3, 0.14, P.x, P.z, BLUE, '#e8c25a');
  g.add(box(P.w + 0.08, 0.06, P.d + 0.08, '#e6dcc4', P.x, P.h, P.z));
  for (let i = 0; i < 3; i++) g.add(box(0.36, P.h - i * 0.2, 0.7, i % 2 ? '#e3d8c0' : '#d8cdb3', P.x + P.w / 2 + 0.18 + i * 0.32, 0, P.z + 0.45));
  const top = P.h + 0.06;
  // Sobre la terraza: el toldo de lona sobre la mesa de clasificar, con cajas de cristal y los obreros
  if (level >= 2) {
    for (const [x, z, h] of [[-2.05, 0.05, 1.2], [-1.15, 0.05, 1.2], [-2.05, 1.25, 0.95], [-1.15, 1.25, 0.95]]) g.add(box(0.07, h, 0.07, '#7a4e26', x, top, z));
    const cloth = box(1.02, 0.03, 1.32, '#ede3cb', 0, 0, 0);
    cloth.position.set(-1.6, top + 1.1, 0.65);
    cloth.rotation.x = Math.atan2(0.25, 1.2);
    g.add(cloth);
    const bench = new THREE.Group();
    workbench(bench, -1.6, 0.6, 0.8, 0.4);
    bench.position.y = top;
    g.add(bench);
    const crates = new THREE.Group();
    for (const [x, z] of [[-1.8, 0.6], [-1.4, 0.6]]) {
      crate(crates, x, 0.48, z, 0.3, 0.1);
      crystalCluster(crates, x, 0.8, z, 0.3, 4, x);
    }
    crate(crates, -0.8, 0, 1.1, 0.34, -0.2);
    crystalCluster(crates, -0.8, 0.34, 1.1, 0.4, 4, 2.2);
    crates.position.y = top;
    g.add(crates);
    const w = worker('martillo', -1.6, 1.15, -1.6, 0.6, { color: tunic, speed: 3.5, base: 0.7, amp: 0.25, phase: 1 });
    w.position.y = top;
    g.add(w);
  }
  // La grúa de madera al fondo de la terraza, con una caja de cristal colgando
  if (level >= 3) {
    const cr = new THREE.Group();
    for (const s of [-1, 1]) {
      const leg = box(0.1, 1.9, 0.1, '#7a4e26', 0, 0, 0);
      leg.geometry.translate(0, 0.95, 0);
      leg.position.set(s * 0.32, 0, 0);
      leg.rotation.z = -s * 0.16;
      cr.add(leg);
    }
    cr.add(box(0.6, 0.1, 0.12, '#6b4524', 0, 1.78, 0));
    const boom = box(1.3, 0.1, 0.1, '#7a4e26', 0, 0, 0);
    boom.geometry.translate(0.45, 0, 0);
    boom.position.set(0, 1.88, 0);
    boom.rotation.z = 0.3;
    cr.add(boom);
    const tip = new THREE.Vector3(Math.cos(0.3) * 1.05, 1.88 + Math.sin(0.3) * 1.05, 0);
    cr.add(cyl(0.012, 0.012, 0.75, 4, '#8a7350', tip.x, tip.y - 0.75, 0));
    crate(cr, tip.x, tip.y - 1.08, 0, 0.3, 0);
    crystalCluster(cr, tip.x, tip.y - 0.78, 0, 0.3, 4, 3.1);
    cr.position.set(-0.85, top, -0.2);
    cr.rotation.y = -1.2;
    g.add(cr);
  }
  // Un ánfora y un barril al pie de la escalera, y el estandarte azul delante de las peñas
  g.add(amphora(-0.25, 0, 1.55, '#b9643a', 0.9));
  if (level >= 5) {
    g.add(cyl(0.035, 0.04, 2.2, 6, '#6b4524', 2.2, 0, 1.4));
    g.add(box(0.5, 0.05, 0.05, '#6b4524', 2.2, 1.95, 1.4));
    g.add(box(0.42, 0.8, 0.025, BLUE, 2.2, 1.15, 1.44));
    for (const y of [1.15, 1.9]) g.add(box(0.42, 0.04, 0.03, C.gold, 2.2, y, 1.45, { metalness: 0.45, roughness: 0.4 }));
  }
  return g;
}

function stall(color) {
  const g = new THREE.Group();
  g.add(box(1.1, 0.5, 0.6, C.woodLight));
  for (const [x, z] of [[-0.5, -0.27], [0.5, -0.27], [-0.5, 0.27], [0.5, 0.27]]) {
    g.add(box(0.07, 1.3, 0.07, C.wood, x, 0, z));
  }
  const awning = box(1.35, 0.08, 0.95, color, 0, 0, 0);
  awning.position.y = 1.3;
  awning.rotation.x = 0.25;
  g.add(awning);
  g.add(box(0.2, 0.2, 0.2, C.cloth[(C.cloth.indexOf(color) + 1) % 4], -0.25, 0.5, 0));
  g.add(cyl(0.12, 0.12, 0.18, 8, C.gold, 0.25, 0.5, 0, { metalness: 0.5, roughness: 0.4 }));
  return g;
}

function mercado(level) {
  // Ágora: puestos con toldos delante de una stoa porticada
  const g = new THREE.Group();
  // Stoa al fondo
  g.add(box(3.8, 0.15, 1.1, C.marbleDark, 0, 0, -1.55));
  g.add(box(3.6, 1.35, 0.25, C.wall, 0, 0.15, -1.95));
  for (const x of [-1.2, 0, 1.2]) g.add(box(0.5, 0.7, 0.05, C.dark, x, 0.15, -1.81));
  colonnade(g, { from: -1.75, to: 1.75, at: -1.15, n: Math.min(7, 4 + Math.floor(level / 3)), y: 0.15, h: 1.35, r: 0.1 });
  g.add(box(3.8, 0.16, 1.1, C.marbleDark, 0, 1.5, -1.55));
  frieze(g, 3.8, 1.1, 1.5, 0.16, 0, -1.55);
  const roof = tiledGable(1.25, 0.4, 3.9, 0, 1.66, -1.55);
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  // Puestos
  const spots = [
    [-1.1, 0.2, 0],
    [1.1, 0.2, 0],
    [-1.15, 1.4, Math.PI],
    [1.15, 1.4, Math.PI],
  ];
  const n = Math.min(spots.length, 1 + Math.floor(level / 2));
  for (let i = 0; i < n; i++) {
    const [x, z, rot] = spots[i];
    const s = stall(C.cloth[i]);
    s.position.set(x, 0, z);
    s.rotation.y = rot;
    g.add(s);
  }
  // Fuente con el oro del mercado (crece con el nivel)
  const hgt = 0.3 + Math.min(level, 12) * 0.05;
  g.add(cyl(0.6, 0.65, 0.18, 12, C.marble, 0, 0, 0.8));
  g.add(mesh(new THREE.ConeGeometry(0.42, hgt, 9), C.gold, { metalness: 0.6, roughness: 0.35 }));
  g.children.at(-1).position.set(0, 0.18 + hgt / 2, 0.8);
  // Ánforas en venta
  for (let i = 0; i < Math.min(5, 1 + level); i++) g.add(amphora(-1.85 + i * 0.22, 0, 0.75 + (i % 2) * 0.2, i % 2 ? '#b9643a' : '#a5542f', 0.9));
  return g;
}

/** Caja de madera con su marco y sus esquinas de hierro. */
function crate(g, x, y, z, s = 0.36, rot = 0) {
  const c = new THREE.Group();
  c.add(box(s, s, s, '#9a6a38', 0, 0, 0));
  for (const yy of [0, s - 0.05]) c.add(box(s + 0.02, 0.05, s + 0.02, '#6b4524', 0, yy, 0));
  for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) c.add(box(0.06, s, 0.06, '#4a4440', (a * s) / 2, 0, (b * s) / 2));
  // Aspa en la cara de delante
  for (const k of [-1, 1]) {
    const brace = box(0.04, s * 1.2, 0.02, '#6b4524', 0, 0, 0);
    brace.geometry.translate(0, -s * 0.6, 0);
    brace.rotation.z = k * 0.78;
    brace.position.set(0, s / 2, s / 2 + 0.01);
    c.add(brace);
  }
  c.position.set(x, y, z);
  c.rotation.y = rot;
  g.add(c);
}

/** Barril abombado con sus aros de hierro. */
function barrel(g, x, y, z, s = 1) {
  g.add(cyl(0.17 * s, 0.14 * s, 0.22 * s, 10, '#8a5a2b', x, y, z));
  g.add(cyl(0.14 * s, 0.17 * s, 0.22 * s, 10, '#8a5a2b', x, y + 0.22 * s, z));
  for (const h of [0.05, 0.2, 0.37]) g.add(cyl(0.175 * s, 0.175 * s, 0.03 * s, 10, '#4a4440', x, y + h * s, z));
}

/** Saco de grano atado. */
function sack(g, x, y, z, rot = 0) {
  const m = mesh(new THREE.SphereGeometry(0.17, 10, 7), '#dcc08a', { flatShading: false });
  m.scale.set(1.15, 0.74, 0.88);
  m.position.set(x, y + 0.1, z);
  m.rotation.y = rot;
  g.add(m);
}

/** Pila de sacos: `rows` hileras (de `n`, n-1, ...) a lo largo de Z. */
function sackPile(g, x, z, n, rows) {
  for (let r = 0; r < rows; r++) for (let i = 0; i < n - r; i++) sack(g, x + (r % 2) * 0.05, r * 0.19, z + (i - (n - r - 1) / 2) * 0.34, (i + r) * 0.4);
}

/** Jardinera de piedra con un arbusto. */
function planter(g, x, z) {
  g.add(box(0.42, 0.24, 0.42, '#e3d6b8', x, 0, z), box(0.46, 0.04, 0.46, '#cfbf9a', x, 0.24, z));
  for (const [dx, dz, r] of [[0, 0, 0.2], [0.09, 0.06, 0.14], [-0.08, -0.07, 0.15]]) {
    const b = mesh(new THREE.SphereGeometry(r, 7, 5), dx ? '#6f8f3e' : '#5a7a34');
    b.position.set(x + dx, 0.38 + r * 0.5, z + dz);
    g.add(b);
  }
}

/** Brasero de bronce sobre un pedestal de piedra, que arde de noche. */
function brazier(g, x, z, h = 0.5) {
  g.add(box(0.34, h, 0.34, '#e3d6b8', x, 0, z), box(0.38, 0.04, 0.38, '#cfbf9a', x, h, z));
  g.add(cyl(0.2, 0.1, 0.12, 10, '#7a5a32', x, h + 0.04, z, { metalness: 0.4, roughness: 0.5 }));
  // Las brasas y la llama, solo de noche
  g.add(cyl(0.16, 0.16, 0.02, 10, C.dark, x, h + 0.15, z, WINDOW_GLOW));
  g.add(makeFire(x, h + 0.15, z, 0.345));
}

/**
 * Greca: banda azul con la llave griega en oro, alrededor de un bloque de w × d centrado en
 * (x, z), de y a y + h.
 */
export function greekKey(g, w, d, y, h, x = 0, z = 0, band = '#2a56a8', key = '#e8c25a') {
  g.add(box(w, h, d, band, x, y, z));
  const faces = [
    [w, (u) => [x + u, z + d / 2], 0],
    [w, (u) => [x - u, z - d / 2], Math.PI],
    [d, (u) => [x + w / 2, z - u], Math.PI / 2],
    [d, (u) => [x - w / 2, z + u], -Math.PI / 2],
  ];
  const step = 0.19;
  const k = h * 0.11;
  for (const [len, at, rot] of faces) {
    // Filetes de oro arriba y abajo
    for (const yy of [y + h * 0.06, y + h * 0.84]) {
      const [px, pz] = at(0);
      const rule = box(len, h * 0.08, 0.012, key, 0, 0, 0);
      rule.position.set(px, yy, pz);
      rule.rotation.y = rot;
      rule.translateZ(0.006);
      g.add(rule);
    }
    const n = Math.max(2, Math.floor(len / step));
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + (i + 0.5) * (len / n);
      const [px, pz] = at(u);
      const m = new THREE.Group();
      const s = len / n;
      // El gancho: arriba, baja por la derecha, vuelve hacia dentro y sube un poco
      m.add(box(s * 0.78, k, 0.012, key, 0, h * 0.3 + h * 0.36, 0));
      m.add(box(k, h * 0.47, 0.012, key, s * 0.39 - k / 2, h * 0.27, 0));
      m.add(box(s * 0.5, k, 0.012, key, s * 0.13, h * 0.27, 0));
      m.add(box(k, h * 0.24, 0.012, key, -s * 0.12, h * 0.27, 0));
      m.add(box(s * 0.62, k, 0.012, key, -s * 0.08, h * 0.15, 0));
      m.position.set(px, y, pz);
      m.rotation.y = rot;
      m.translateZ(0.008);
      g.add(m);
    }
  }
}

/** Carro de dos ruedas cargado de sacos (las varas hacia -X, girado `rot`). */
function cart(g, x, z, rot = 0) {
  const c = new THREE.Group();
  c.add(box(0.85, 0.07, 0.5, '#8b5a2b', 0, 0.3, 0));
  for (const s of [-1, 1]) c.add(box(0.85, 0.16, 0.04, '#6b4524', 0, 0.37, s * 0.25));
  c.add(box(0.04, 0.16, 0.5, '#6b4524', 0.42, 0.37, 0), box(0.04, 0.16, 0.5, '#6b4524', -0.42, 0.37, 0));
  // Varas apoyadas en el suelo
  for (const s of [-1, 1]) {
    const pole = box(0.75, 0.04, 0.04, '#6b4524', 0, 0, 0);
    pole.geometry.translate(-0.375, 0, 0);
    pole.position.set(-0.42, 0.32, s * 0.18);
    pole.rotation.z = 0.38;
    c.add(pole);
  }
  // Ruedas de radios
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    w.add(mesh(new THREE.TorusGeometry(0.24, 0.035, 5, 16), '#5e3b1c'));
    for (let k = 0; k < 4; k++) {
      const spoke = box(0.03, 0.46, 0.025, '#7a4e26', 0, -0.23, 0);
      spoke.rotation.z = (k * Math.PI) / 4;
      w.add(spoke);
    }
    w.add(cyl(0.05, 0.05, 0.08, 8, '#4a4440', 0, -0.04, 0).rotateX(Math.PI / 2));
    w.position.set(0.05, 0.25, s * 0.3);
    c.add(w);
  }
  sack(c, -0.18, 0.37, -0.1, 0.3);
  sack(c, 0.2, 0.37, 0.08, -0.2);
  sack(c, 0.0, 0.54, 0.0, 1.2);
  c.position.set(x, 0, z);
  c.rotation.y = rot;
  c.scale.setScalar(0.85);
  g.add(c);
}

function almacen(level) {
  // Almacén clásico de sillares: frontón azul, greca en oro bajo el alero,
  // tejado de tejas de terracota y portón de madera entre columnas; al lado, un cobertizo con toldo
  // azul donde se apilan los sacos, y alrededor cajas, barriles, ánforas y el carro de carga.
  const g = new THREE.Group();
  const W = 2.4;
  const D = 2.5;
  const cx = -0.4;
  const cz = -0.35;
  const base = 0.28;
  const H = 1.3;
  const front = cz + D / 2;
  // Enlosado de piedra en tonos claros
  const FLAGS = ['#e6dabd', '#d9cba9', '#ece2ca', '#d2c39f'];
  for (let i = 0; i < 11; i++) {
    for (let j = 0; j < 9; j++) {
      const x = -2.1 + i * 0.42 + 0.21;
      const z = -1.9 + j * 0.42 + 0.21;
      g.add(box(0.4, 0.05, 0.4, FLAGS[(i * 7 + j * 3 + ((i * j) % 5)) % 4], x, 0, z));
    }
  }
  // Podio y escalinata
  g.add(box(W + 0.4, base, D + 0.6, '#e8dcc0', cx, 0, cz + 0.1));
  g.add(box(W + 0.5, 0.04, D + 0.7, '#d8c9a6', cx, base - 0.04, cz + 0.1));
  for (let k = 1; k <= 2; k++) g.add(box(1.5, (base * k) / 3, 0.18, k % 2 ? '#ebe0c6' : '#e0d3b4', cx, 0, front + 0.4 + (3 - k) * 0.18 - 0.09));
  // Muros de sillares
  g.add(box(W, H, D, C.wall, cx, base, cz));
  ashlarFace(g, { x: cx + W / 2, z: cz, len: D, y0: base, y1: base + H, alongZ: true, out: 1, course: 0.22, block: 0.42 });
  ashlarFace(g, { x: cx - W / 2, z: cz, len: D, y0: base, y1: base + H, alongZ: true, out: -1, course: 0.22, block: 0.42 });
  ashlarFace(g, { x: cx, z: cz - D / 2, len: W, y0: base, y1: base + H, out: -1, course: 0.22, block: 0.42 });
  // Pilastras en las esquinas y en medio del costado largo
  for (const z of [cz - D / 2 + 0.08, cz, cz + D / 2 - 0.08]) {
    for (const s of [-1, 1]) g.add(box(0.2, H, 0.2, C.marble, cx + s * (W / 2 + 0.01), base, z));
  }
  // Fachada: cuatro columnas, portón de dos hojas con aldabas y estandartes azules
  const colZ = front + 0.17;
  for (const dx of [-(W / 2 - 0.14), -0.52, 0.52, W / 2 - 0.14]) g.add(column(cx + dx, base, colZ, H, 0.12));
  g.add(box(1.0, 1.05, 0.08, C.marble, cx, base, front + 0.01));
  for (const s of [-1, 1]) {
    g.add(box(0.38, 0.96, 0.06, '#7a4e26', cx + s * 0.195, base, front + 0.04));
    for (const y of [0.18, 0.5, 0.8]) g.add(box(0.36, 0.05, 0.02, '#4a4440', cx + s * 0.195, base + y, front + 0.08));
    const ring = mesh(new THREE.TorusGeometry(0.055, 0.014, 4, 10), '#3a3632', { metalness: 0.5, roughness: 0.5 });
    ring.position.set(cx + s * 0.09, base + 0.45, front + 0.09);
    g.add(ring);
  }
  g.add(box(1.12, 0.1, 0.1, C.marble, cx, base + 1.05, front + 0.03));
  if (level >= 3) {
    for (const s of [-1, 1]) {
      const bx = cx + s * 0.8;
      g.add(cyl(0.015, 0.015, 0.42, 5, C.gold, bx, base + 1.13 - 0.21, front + 0.06).rotateZ(Math.PI / 2));
      g.add(box(0.34, 0.78, 0.02, '#2a56a8', bx, base + 0.34, front + 0.05));
      g.add(box(0.34, 0.04, 0.025, C.gold, bx, base + 0.34, front + 0.05), box(0.34, 0.03, 0.025, C.gold, bx, base + 1.08, front + 0.05));
    }
  }
  // Entablamento: arquitrabe de mármol, greca azul y oro, y cornisa
  const eD = D + 0.42;
  const eZ = cz + 0.13;
  g.add(box(W + 0.24, 0.12, eD, C.marble, cx, base + H, eZ));
  greekKey(g, W + 0.2, eD - 0.04, base + H + 0.12, 0.22, cx, eZ);
  g.add(box(W + 0.34, 0.08, eD + 0.1, C.marbleDark, cx, base + H + 0.34, eZ));
  // Tejado de tejas a dos aguas con frontón azul
  const top = base + H + 0.42;
  const rw = W + 0.4;
  const rh = 0.78;
  const rd = eD + 0.16;
  const roof = new THREE.Group();
  roof.add(tiledGable(rw, rh, rd));
  const half = rw / 2;
  for (const s of [-1, 1]) {
    roof.add(gableRoof(rw * 0.97, rh * 0.94, 0.08, C.marble, 0, 0.01, s * (rd / 2 + 0.02)));
    // Acroterias en el vértice y en las esquinas
    roof.add(box(0.16, 0.18, 0.12, C.marble, 0, rh - 0.02, s * (rd / 2 + 0.02)));
    for (const k of [-1, 1]) roof.add(box(0.16, 0.16, 0.14, C.marble, k * (half - 0.1), 0, s * (rd / 2 + 0.02)));
  }
  roof.add(gableRoof(rw * 0.76, rh * 0.68, 0.03, '#2a56a8', 0, 0.09, rd / 2 + 0.07));
  roof.position.set(cx, top, eZ);
  g.add(roof);
  // Cipreses detrás
  for (const [x, z, s] of [[-1.95, -1.55, 0.62], [1.95, -1.6, 0.7]]) {
    const t = cypress('#2f5e34');
    t.scale.setScalar(s);
    t.position.set(x, 0.05, z);
    g.add(t);
  }
  // Cobertizo con toldo azul y sacos de grano
  if (level >= 2) {
    const x0 = cx + W / 2 + 0.11;
    const x1 = 1.9;
    const z0 = -1.1;
    const z1 = 0.35;
    const zc = (z0 + z1) / 2;
    const len = z1 - z0 + 0.2;
    const yWall = 1.32;
    const yPost = 1.0;
    for (const z of [z0, z1]) {
      g.add(box(0.1, yPost, 0.1, '#7a4e26', x1, 0.05, z));
      const strut = box(0.05, 0.42, 0.05, '#7a4e26', 0, 0, 0);
      strut.geometry.translate(0, -0.21, 0);
      strut.position.set(x1, yPost + 0.02, z);
      strut.rotation.z = -0.75;
      g.add(strut);
    }
    g.add(box(0.12, 0.09, z1 - z0 + 0.12, '#6b4524', x1, yPost, zc));
    // Lona a franjas azules con ribetes de oro, que baja de la pared a los postes
    const run = x1 + 0.14 - x0;
    const drop = yWall - yPost - 0.08;
    const slope = Math.atan2(drop, run);
    const awnW = Math.hypot(run, drop);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const strip = box(awnW, 0.03, len / n + 0.005, i % 2 ? '#2a56a8' : '#22478c', 0, 0, 0);
      strip.position.set((x0 + x1 + 0.14) / 2, (yWall + yPost + 0.08) / 2, z0 - 0.1 + (i + 0.5) * (len / n));
      strip.rotation.z = -slope;
      g.add(strip);
    }
    for (const z of [z0 - 0.1, z1 + 0.1]) {
      const edge = box(awnW, 0.04, 0.05, C.gold, 0, 0, 0);
      edge.position.set((x0 + x1 + 0.14) / 2, (yWall + yPost + 0.08) / 2 + 0.005, z);
      edge.rotation.z = -slope;
      g.add(edge);
    }
    // Faldón festoneado al frente
    const xe = x1 + 0.15;
    const ye = yPost + 0.08;
    g.add(box(0.03, 0.06, len, C.gold, xe, ye - 0.04, zc));
    const nS = 7;
    for (let i = 0; i < nS; i++) {
      const sc = mesh(new THREE.CylinderGeometry(len / nS / 2, len / nS / 2, 0.02, 10, 1, false, 0, Math.PI), '#2a56a8');
      sc.rotation.set(0, 0, -Math.PI / 2);
      sc.position.set(xe, ye - 0.04, z0 - 0.1 + (i + 0.5) * (len / nS));
      g.add(sc);
    }
    const piles = Math.min(3, level - 1);
    const at = [[1.38, -0.4, 4, 3], [1.75, -0.85, 2, 2], [1.75, 0.05, 2, 1]];
    for (let i = 0; i < piles; i++) sackPile(g, at[i][0], at[i][1], at[i][2], at[i][3]);
  }
  // Braseros a los lados de la escalinata
  if (level >= 3) for (const s of [-1, 1]) brazier(g, cx + s * 0.98, front + 0.6);
  if (level >= 4) cart(g, 1.55, 0.95, Math.PI / 2);
  // Mercancías alrededor (más con el nivel)
  const goods = [
    () => crate(g, -1.95, 0, 0.35, 0.38, 0.1),
    () => g.add(amphora(-1.95, 0.05, -1.0, '#b9643a', 1.1), amphora(-1.92, 0.05, -0.72, '#a5542f')),
    () => planter(g, -1.9, 1.4),
    () => (crate(g, -1.95, 0.38, 0.35, 0.32, -0.2), crate(g, -1.9, 0, -0.25, 0.34, 0.3)),
    () => barrel(g, 1.0, 0.05, 1.6),
    () => crate(g, 1.02, 0.05, 1.15, 0.28, 0.4),
    () => {
      // Tinaja pintada con un olivo
      g.add(cyl(0.2, 0.15, 0.36, 10, '#b9643a', -1.95, 0.05, 0.85), cyl(0.205, 0.205, 0.09, 10, '#2b2620', -1.95, 0.2, 0.85));
      const tree = olive();
      tree.scale.setScalar(0.38);
      tree.position.set(-1.95, 0.4, 0.85);
      g.add(tree);
    },
    () => barrel(g, 1.0, 0.05, -1.8, 0.95),
  ];
  for (let i = 0; i < Math.min(goods.length, level + 1); i++) goods[i]();
  return g;
}

/**
 * Molino de las islas griegas: torre redonda encalada, tejado cónico de paja con su remate, una
 * greca azul bajo el alero, puerta y ventanuco azules con marco de piedra, escalones, ánforas y
 * buganvilla; delante, el eje de madera con ocho velas triangulares de lona atadas con cabos.
 */
function windmill() {
  const g = new THREE.Group();
  const R = 0.52;
  const H = 1.95;
  const blue = '#2c5ea8';
  // Zócalo de piedra, torre encalada (un poco más estrecha arriba) y cornisa
  g.add(cyl(R + 0.1, R + 0.14, 0.16, 16, C.stone, 0, 0, 0));
  g.add(cyl(R - 0.04, R, H, 16, C.white, 0, 0.16, 0));
  // Greca azul bajo el alero: banda azul con filetes blancos y la llave en blanco
  const top = 0.16 + H;
  g.add(cyl(R - 0.02, R - 0.02, 0.2, 16, blue, 0, top - 0.3, 0));
  for (const y of [top - 0.31, top - 0.11]) g.add(cyl(R - 0.01, R - 0.01, 0.025, 16, C.white, 0, y, 0));
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const key = new THREE.Group();
    key.add(box(0.07, 0.022, 0.012, C.white, 0, 0.05, 0), box(0.022, 0.07, 0.012, C.white, 0.024, 0, 0), box(0.04, 0.022, 0.012, C.white, 0.004, 0, 0));
    key.position.set(Math.sin(a) * (R - 0.012), top - 0.255, Math.cos(a) * (R - 0.012));
    key.rotation.y = a;
    g.add(key);
  }
  // Tejado cónico de paja: alero grueso, cono con relieve y remate de madera
  g.add(cyl(R + 0.08, R + 0.1, 0.1, 16, '#9c7a45', 0, top - 0.06, 0));
  const roofGeo = new THREE.ConeGeometry(R + 0.1, 0.78, 18, 4);
  const rp = roofGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const y = rp.getY(i);
    if (y > 0.38) continue;
    const k = 1 + Math.sin(i * 12.9898) * 0.035;
    rp.setX(i, rp.getX(i) * k);
    rp.setZ(i, rp.getZ(i) * k);
  }
  roofGeo.computeVertexNormals();
  const roof = mesh(roofGeo, '#c4a066');
  roof.position.set(0, top + 0.43, 0);
  g.add(roof);
  for (const [y, r] of [[top + 0.2, R - 0.02], [top + 0.45, R * 0.62]]) {
    const ring = mesh(new THREE.TorusGeometry(r, 0.018, 4, 18), '#a8844e');
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }
  g.add(cyl(0.03, 0.05, 0.16, 6, C.woodDark, 0, top + 0.8, 0));
  const knob = mesh(new THREE.SphereGeometry(0.05, 8, 6), C.woodDark);
  knob.position.y = top + 1.0;
  g.add(knob);

  // Puerta azul con dintel y jambas de piedra (de lado, para que las velas no la tapen)
  const door = new THREE.Group();
  door.add(box(0.36, 0.72, 0.06, C.stone, 0, 0.16, 0), box(0.28, 0.66, 0.07, blue, 0, 0.16, 0.01));
  door.add(box(0.42, 0.07, 0.08, C.stoneDark, 0, 0.86, 0.01));
  for (let k = 0; k < 4; k++) door.add(box(0.27, 0.012, 0.075, '#244d8a', 0, 0.24 + k * 0.16, 0.012));
  // Escalones
  door.add(box(0.5, 0.08, 0.22, C.stone, 0, 0.08, 0.14), box(0.56, 0.08, 0.3, C.stoneDark, 0, 0, 0.18));
  // Hacia fuera de la ciudad (el edificio mira a la plaza), que es por donde se ve
  const aDoor = Math.PI - 1.0;
  door.position.set(Math.sin(aDoor) * R, 0, Math.cos(aDoor) * R);
  door.rotation.y = aDoor;
  g.add(door);
  // Ventanuco con marco de piedra y contraventana azul
  const win = new THREE.Group();
  win.add(box(0.22, 0.22, 0.05, C.stone, 0, 0, 0), box(0.15, 0.15, 0.06, blue, 0, 0.035, 0.005));
  const aWin = Math.PI - 0.4;
  win.position.set(Math.sin(aWin) * (R - 0.03), 1.25, Math.cos(aWin) * (R - 0.03));
  win.rotation.y = aWin;
  g.add(win);
  // Ánforas junto a la puerta y buganvilla trepando por la pared
  const by = (a, d) => [Math.sin(a) * d, Math.cos(a) * d];
  for (const [a, d, c, k] of [[aDoor - 0.5, R + 0.22, '#b9643a', 0.9], [aDoor + 0.55, R + 0.2, '#a5542f', 0.75]]) {
    const [x, z] = by(a, d);
    g.add(amphora(x, 0.16, z, c, k));
  }
  const flowers = ['#d6336c', '#e64980', '#c2255c'];
  for (let k = 0; k < 18; k++) {
    const a = aDoor - 0.62 + (k % 6) * 0.08 + Math.sin(k * 3.1) * 0.05;
    const y = 0.3 + Math.floor(k / 3) * 0.22 + Math.sin(k * 1.7) * 0.06;
    const [x, z] = by(a, R + 0.02);
    const blossom = mesh(new THREE.DodecahedronGeometry(0.06 + (k % 3) * 0.015), k % 4 === 0 ? '#5f8f3a' : flowers[k % 3]);
    blossom.position.set(x, y, z);
    g.add(blossom);
  }

  // Velas: el eje de madera sale de la torre (quieto) y en su punta giran solo las aspas: ocho
  // varas con su vela triangular de lona, atadas por cabos
  const hub = new THREE.Group();
  const axle = cyl(0.07, 0.09, 0.42, 8, C.wood, 0, 0, 0);
  axle.rotation.x = Math.PI / 2;
  axle.position.z = -0.2;
  hub.add(axle);
  const cap = mesh(new THREE.SphereGeometry(0.1, 8, 6), C.woodDark);
  cap.position.z = 0.24;
  hub.add(cap);
  const rotor = new THREE.Group();
  hub.add(rotor);
  const N = 8;
  const L = 1.25;
  const canvas = new THREE.MeshStandardMaterial({ color: '#efe4c6', roughness: 0.95, side: THREE.DoubleSide, flatShading: true });
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2;
    // La vara va del eje a la punta de su vela
    const sparGeo = new THREE.BoxGeometry(0.035, L, 0.035);
    sparGeo.translate(0, L / 2, 0);
    const spar = mesh(sparGeo, C.woodLight);
    spar.position.set(0, 0, 0.18);
    spar.rotation.z = a;
    rotor.add(spar);
    // Vela: triángulo de la vara a un punto adelantado del giro, combado hacia atrás
    const dir = (t, off = 0) => new THREE.Vector3(-Math.sin(a + off) * t, Math.cos(a + off) * t, 0.18);
    const p0 = dir(0.22);
    const p1 = dir(L);
    const p2 = dir(L * 0.97, 0.36).setZ(0.12);
    const geo = new THREE.BufferGeometry().setFromPoints([p0, p1, p2]);
    geo.computeVertexNormals();
    const sail = new THREE.Mesh(geo, canvas);
    sail.castShadow = true;
    rotor.add(sail);
  }
  rotor.userData.spin = { axis: 'z', speed: 0.9 };
  // El eje sale de lo alto de la torre, hacia fuera y a un lado de la puerta
  const mount = new THREE.Group();
  mount.position.set(0, top - 0.12, 0);
  mount.rotation.y = Math.PI + 0.5;
  hub.position.set(0, 0, R + 0.12);
  mount.add(hub);
  g.add(mount);
  g.scale.setScalar(1.05);
  return g;
}

/**
 * Casa del labrador como las de las Cícladas, a juego con el molino: cubos encalados de esquinas
 * suaves, azotea con pretil, puerta y contraventanas azules con marcos de piedra, escalera
 * exterior a la azotea, pérgola con parra, ánforas y buganvilla.
 */
function farmhouse(x, z) {
  const g = new THREE.Group();
  const blue = '#2c5ea8';
  // Zócalo de piedra y dos cuerpos encalados, el de atrás más alto
  g.add(box(1.7, 0.12, 1.4, C.stone, 0, 0, 0));
  g.add(box(1.6, 1.0, 1.3, C.white, 0, 0.12, 0));
  g.add(box(0.85, 0.55, 0.8, C.white, 0.32, 1.12, -0.2));
  // Pretiles de las azoteas con su remate redondeado
  for (const [w, d, y, px, pz] of [[1.62, 1.32, 1.12, 0, 0], [0.87, 0.82, 1.67, 0.32, -0.2]]) {
    g.add(box(w, 0.1, d, C.wall, px, y, pz));
    g.add(box(w - 0.12, 0.02, d - 0.12, '#d9c7a4', px, y + 0.06, pz));
  }
  // Puerta azul en arco con jambas de piedra y escalones
  g.add(box(0.46, 0.72, 0.05, C.stone, -0.35, 0.12, 0.66));
  g.add(box(0.36, 0.64, 0.06, blue, -0.35, 0.12, 0.665));
  const arch = mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 12, 1, false, 0, Math.PI), blue);
  arch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  arch.position.set(-0.35, 0.76, 0.665);
  g.add(arch);
  g.add(box(0.6, 0.06, 0.24, C.stone, -0.35, 0.06, 0.78), box(0.66, 0.06, 0.34, C.stoneDark, -0.35, 0, 0.82));
  // Ventanas con contraventanas azules y marco de piedra
  for (const [wx, wy, wz, ry] of [[0.35, 0.55, 0.66, 0], [0.81, 0.55, 0.0, Math.PI / 2], [0.32, 1.32, 0.21, 0]]) {
    const w = new THREE.Group();
    w.add(box(0.3, 0.3, 0.04, C.stone, 0, 0, 0), box(0.2, 0.22, 0.05, C.dark, 0, 0.04, 0.005, WINDOW_GLOW));
    for (const s of [-1, 1]) w.add(box(0.1, 0.24, 0.03, blue, s * 0.17, 0.03, 0.03));
    w.position.set(wx, wy, wz);
    w.rotation.y = ry;
    g.add(w);
  }
  // Escalera de obra a la azotea, por el lado
  for (let k = 0; k < 5; k++) g.add(box(0.28, 0.2 * (k + 1), 0.2, C.white, -0.66, 0.12, -0.5 + k * 0.2));
  // Pérgola con parra delante de la puerta
  for (const px of [-0.75, 0.05]) g.add(box(0.06, 0.95, 0.06, C.woodDark, px, 0, 1.05));
  g.add(box(0.95, 0.05, 0.5, C.woodDark, -0.35, 0.95, 0.85));
  for (let k = 0; k < 7; k++) {
    const leaf = mesh(new THREE.DodecahedronGeometry(0.12), k % 3 ? '#5f8f3a' : '#4f7d30');
    leaf.position.set(-0.75 + k * 0.13, 1.02, 0.7 + (k % 2) * 0.28);
    leaf.scale.set(1.3, 0.55, 1.2);
    g.add(leaf);
  }
  // Ánforas, una tinaja grande y buganvilla por la fachada
  g.add(amphora(0.3, 0.12, 0.85, '#b9643a', 0.85), amphora(0.55, 0.12, 0.8, '#a5542f', 0.7));
  g.add(cyl(0.16, 0.12, 0.34, 10, '#b06a3a', -0.95, 0.12, 0.85));
  const flowers = ['#d6336c', '#e64980', '#c2255c', '#5f8f3a'];
  for (let k = 0; k < 14; k++) {
    const blossom = mesh(new THREE.DodecahedronGeometry(0.06 + (k % 3) * 0.012), flowers[k % 4]);
    blossom.position.set(0.05 + (k % 4) * 0.07, 0.2 + Math.floor(k / 4) * 0.22 + (k % 2) * 0.05, 0.67);
    g.add(blossom);
  }
  // Una chimenea encalada
  g.add(box(0.18, 0.4, 0.18, C.white, 0.6, 1.67, -0.45), box(0.24, 0.05, 0.24, C.wall, 0.6, 2.07, -0.45));
  g.position.set(x, 0, z);
  return g;
}

/** Cerca de madera de postes y dos travesaños, de (x0, z0) a (x1, z1). */
function fence(g, x0, z0, x1, z1, h = 0.42) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const rot = Math.atan2(z1 - z0, x1 - x0);
  const f = new THREE.Group();
  const n = Math.max(1, Math.round(len / 0.45));
  for (let i = 0; i <= n; i++) f.add(box(0.06, h, 0.06, '#7a5a38', -len / 2 + (i * len) / n, 0, 0));
  for (const y of [h * 0.4, h * 0.85]) f.add(box(len, 0.04, 0.035, '#8b6a42', 0, y, 0));
  f.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
  f.rotation.y = -rot;
  g.add(f);
}

/** Oveja de corral (sin moverse), mirando a `rot`. */
function penSheep(g, x, z, rot = 0) {
  const s = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.15, 8, 6), '#f2eee4');
  body.scale.set(0.85, 0.8, 1.2);
  body.position.y = 0.24;
  s.add(body);
  for (let k = 0; k < 5; k++) {
    const puff = mesh(new THREE.DodecahedronGeometry(0.06), k % 2 ? '#ece6d8' : '#f7f4ec');
    puff.position.set(Math.sin(k * 1.3) * 0.08, 0.32, -0.1 + k * 0.05);
    s.add(puff);
  }
  s.add(box(0.08, 0.09, 0.1, '#2f2a25', 0, 0.26, 0.2));
  for (const [lx, lz] of [[-0.06, 0.09], [0.06, 0.09], [-0.06, -0.09], [0.06, -0.09]]) s.add(box(0.03, 0.16, 0.03, '#2f2a25', lx, 0, lz));
  s.position.set(x, 0, z);
  s.rotation.y = rot;
  g.add(s);
}

/** Gallina picoteando, mirando a `rot`. */
function hen(g, x, z, rot = 0, color = '#f4efe4') {
  const h = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.07, 7, 5), color);
  body.scale.set(0.8, 0.85, 1.15);
  body.position.y = 0.09;
  h.add(body);
  const head = mesh(new THREE.SphereGeometry(0.035, 6, 4), color);
  head.position.set(0, 0.11, 0.08);
  h.add(head, box(0.015, 0.03, 0.03, '#c8361a', 0, 0.135, 0.08), box(0.015, 0.015, 0.03, '#e3b23c', 0, 0.105, 0.115));
  h.add(box(0.05, 0.06, 0.03, color, 0, 0.12, -0.08));
  h.position.set(x, 0, z);
  h.rotation.y = rot;
  g.add(h);
}

function granja(level) {
  const g = new THREE.Group();
  // La casa del labrador (los campos están en la pradera de detrás, los pone la escena)
  g.add(farmhouse(-0.9, -0.8));
  // El pozo de piedra con su travesaño, la polea y el cubo
  const wx = 0.35;
  const wz = -0.2;
  g.add(cyl(0.26, 0.28, 0.38, 12, C.stone, wx, 0, wz), cyl(0.28, 0.28, 0.05, 12, '#e6dcc4', wx, 0.38, wz), cyl(0.2, 0.2, 0.02, 10, '#2c4a6a', wx, 0.36, wz));
  for (const s of [-1, 1]) g.add(box(0.06, 0.6, 0.06, '#6b4524', wx + s * 0.24, 0.38, wz));
  g.add(box(0.56, 0.06, 0.06, '#6b4524', wx, 0.96, wz), cyl(0.05, 0.05, 0.1, 8, '#5e3b1c', wx, 0.88, wz));
  g.add(cyl(0.008, 0.008, 0.36, 4, '#8a7350', wx, 0.56, wz), cyl(0.06, 0.05, 0.1, 8, '#7a4e26', wx, 0.48, wz));
  // El huerto: surcos de tierra con sus matas (lechugas, coles…), y un espantapájaros con el nivel
  const hx = 1.25;
  const hz = 0.75;
  for (let r = 0; r < 4; r++) {
    const z = hz - 0.36 + r * 0.24;
    g.add(box(1.15, 0.05, 0.14, '#7a5a3a', hx, 0, z));
    for (let k = 0; k < 5; k++) {
      const p = mesh(new THREE.DodecahedronGeometry(0.06 + ((k + r) % 3) * 0.012), r % 2 ? '#6f9a3a' : '#4f8a3a');
      p.position.set(hx - 0.45 + k * 0.22, 0.08, z);
      p.scale.y = 0.7;
      g.add(p);
    }
  }
  fence(g, hx - 0.66, hz - 0.5, hx + 0.66, hz - 0.5, 0.32);
  fence(g, hx + 0.66, hz - 0.5, hx + 0.66, hz + 0.5, 0.32);
  if (level >= 3) {
    g.add(box(0.04, 0.85, 0.04, '#6b4524', hx + 0.1, 0, hz), box(0.5, 0.04, 0.04, '#6b4524', hx + 0.1, 0.62, hz));
    g.add(box(0.2, 0.26, 0.1, '#a8433a', hx + 0.1, 0.42, hz));
    const head = mesh(new THREE.SphereGeometry(0.08, 7, 5), '#d9c49a');
    head.position.set(hx + 0.1, 0.78, hz);
    g.add(head, cyl(0.14, 0.14, 0.02, 10, '#c9a24a', hx + 0.1, 0.84, hz), cyl(0.07, 0.08, 0.08, 10, '#c9a24a', hx + 0.1, 0.84, hz));
  }
  // Los almiares junto a la casa (más con el nivel) y la carreta cargada de grano
  const stacks = Math.min(3, 1 + Math.floor(level / 4));
  for (let i = 0; i < stacks; i++) {
    const [sx, sz] = [[-1.95, 0.65], [-1.95, 1.2], [-1.4, 1.55]][i];
    g.add(cyl(0.24, 0.27, 0.32, 9, '#d9b45a', sx, 0, sz));
    const top = mesh(new THREE.ConeGeometry(0.26, 0.34, 9), '#cfa84e');
    top.position.set(sx, 0.48, sz);
    g.add(top);
  }
  const cartG = new THREE.Group();
  cartG.add(box(0.7, 0.08, 0.45, C.wood, 0, 0.22, 0), box(0.04, 0.04, 0.6, C.woodDark, 0, 0.2, 0.45));
  for (const s of [-1, 1]) {
    const wheel = cyl(0.17, 0.17, 0.05, 10, C.woodDark, 0, 0, 0);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(s * 0.38, 0.17, 0);
    cartG.add(wheel);
  }
  cartG.add(box(0.5, 0.16, 0.3, '#e3c25a', 0, 0.3, 0));
  cartG.position.set(0.6, 0, 1.75);
  cartG.rotation.y = 0.35;
  g.add(cartG);
  // Gallinas picoteando junto al pozo
  if (level >= 2) {
    for (const [x, z, r, c] of [[0.85, 0.0, 0.4, '#f4efe4'], [0.95, -0.35, 2.2, '#b5652e'], [-0.1, 0.25, -0.8, '#f4efe4'], [0.6, 0.1, 3.4, '#8a4a22']]) hen(g, x, z, r, c);
  }
  // El cobertizo de teja con balas de paja y la horca
  if (level >= 2) {
    const bx = 1.45;
    const bz = -1.05;
    for (const [x, z] of [[-0.6, -0.45], [0.6, -0.45], [-0.6, 0.45], [0.6, 0.45]]) g.add(box(0.09, 1.0, 0.09, '#6b4524', bx + x, 0, bz + z));
    const roof = tiledGable(1.1, 0.38, 1.5, bx, 1.0, bz);
    roof.rotation.y = Math.PI / 2;
    g.add(roof);
    for (const [x, y, z] of [[-0.3, 0, -0.15], [0.12, 0, -0.15], [-0.1, 0.24, -0.15], [0.35, 0, 0.2]]) g.add(box(0.4, 0.24, 0.26, '#dcbf6a', bx + x, y, bz + z));
    g.add(cyl(0.012, 0.012, 0.9, 4, '#6b4524', bx + 0.55, 0.45, bz + 0.3));
  }
  // El corral con sus ovejas
  if (level >= 4) {
    const px = -0.15;
    const pz = 1.05;
    fence(g, px - 0.55, pz - 0.38, px + 0.55, pz - 0.38);
    fence(g, px + 0.55, pz - 0.38, px + 0.55, pz + 0.38);
    fence(g, px + 0.55, pz + 0.38, px - 0.55, pz + 0.38);
    fence(g, px - 0.55, pz + 0.38, px - 0.55, pz - 0.38);
    penSheep(g, px - 0.22, pz - 0.05, 0.6);
    penSheep(g, px + 0.2, pz + 0.12, -1.9);
    if (level >= 7) penSheep(g, px + 0.15, pz - 0.2, 2.6);
    g.add(box(0.3, 0.1, 0.14, '#8b5a2b', px - 0.3, 0, pz + 0.25));
  }
  // Colmenas de paja junto al huerto
  if (level >= 5) {
    for (let k = 0; k < 3; k++) {
      const x = 2.05;
      const z = 0.25 + k * 0.32;
      g.add(box(0.26, 0.12, 0.26, C.stone, x, 0, z));
      const skep = mesh(new THREE.SphereGeometry(0.13, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d6b25a');
      skep.scale.y = 1.4;
      skep.position.set(x, 0.12, z);
      g.add(skep);
      for (const y of [0.17, 0.25]) g.add(cyl(0.125 - (y - 0.12) * 0.6, 0.13 - (y - 0.12) * 0.6, 0.02, 9, '#b8913e', x, y, z));
    }
  }
  // Molino de las Cícladas a partir del nivel 3
  if (level >= 3) {
    const mill = windmill();
    mill.position.set(-2.5, 0, -1.6);
    g.add(mill);
  }
  // Campesino cavando en el primer campo de la pradera, detrás de la casa, y otro en el huerto
  g.add(worker('azada', 0.5, -3.35, 0.5, -3.9, { color: '#3f6fa8', speed: 2.2, base: 0.05, amp: 0.55 }));
  g.add(worker('azada', hx + 0.3, hz + 0.68, hx + 0.05, hz + 0.3, { color: '#b5652e', speed: 2.6, base: 0.05, amp: 0.5, phase: 1.4 }));
  return g;
}

/**
 * Fundición: el gran horno redondo de piedra que humea, un taller largo porticado con pilares de
 * piedra y tejado de teja donde arden las fraguas, una grúa de madera que mueve el crisol, montones
 * de mineral y carbón, lingotes apilados y bancales de piedra seca.
 */
function fundicion(level) {
  const g = new THREE.Group();
  const fire = { emissive: '#ff5a00', emissiveIntensity: 1.6 };
  // Horno de cuba: torre redonda de piedra que se estrecha, con su aro, la boca encendida y humo
  const fx = -1.25;
  const fz = -1.0;
  g.add(cyl(0.62, 0.78, 0.25, 12, C.stoneDark, fx, 0, fz));
  g.add(cyl(0.5, 0.66, 2.0, 12, C.stone, fx, 0.25, fz));
  g.add(cyl(0.56, 0.56, 0.14, 12, C.stoneDark, fx, 2.25, fz));
  for (const y of [0.85, 1.55]) g.add(cyl(0.63 - y * 0.06, 0.63 - y * 0.06, 0.06, 12, '#9a8f7c', fx, y, fz));
  g.add(box(0.36, 0.42, 0.1, '#ff8a2a', fx + 0.18, 0.3, fz + 0.62, fire));
  g.add(box(0.5, 0.08, 0.12, C.stoneDark, fx + 0.18, 0.72, fz + 0.62));
  g.add(smokeColumn(fx, 2.45, fz, 0.4));
  if (level >= 6) g.add(smokeColumn(fx + 0.15, 2.45, fz - 0.1, 1.9));
  // Taller porticado: muro de fondo, pilares de piedra al frente y tejado de teja a cuatro aguas
  g.add(box(2.6, 1.2, 0.3, C.stone, 0.55, 0, -1.25));
  for (const px of [-0.55, 0.2, 0.95, 1.7]) {
    g.add(box(0.22, 0.12, 0.22, C.stoneDark, px, 0, 0.15));
    g.add(box(0.17, 1.1, 0.17, C.stone, px, 0.12, 0.15));
    g.add(box(0.24, 0.08, 0.24, C.stoneDark, px, 1.22, 0.15));
  }
  g.add(box(2.6, 0.12, 0.2, C.wood, 0.55, 1.3, 0.15));
  g.add(tiledHip(3.0, 1.85, 0.62, 0.55, 1.42, -0.55));
  // Fraguas encendidas bajo el pórtico, con su fuelle, yunques y el herrero
  for (const [hx, hz] of [[-0.1, -0.85], [1.25, -0.85]]) {
    g.add(box(0.6, 0.45, 0.45, C.stoneDark, hx, 0, hz));
    g.add(box(0.42, 0.1, 0.3, '#ff7a1a', hx, 0.45, hz, fire));
    const bellows = box(0.3, 0.12, 0.22, '#6b4a2a', hx - 0.42, 0.3, hz);
    bellows.rotation.z = 0.2;
    g.add(bellows);
  }
  g.add(box(0.28, 0.3, 0.22, C.dark, 0.55, 0, -0.35), box(0.48, 0.1, 0.22, '#4a4f57', 0.55, 0.3, -0.35, { metalness: 0.5, roughness: 0.4 }));
  g.add(worker('martillo', 0.12, -0.35, 0.55, -0.35, { color: '#6b3a22', speed: 6.5, base: 0.95, amp: 0.45 }));
  g.add(sparks(0.55, 0.42, -0.35, 6.5));
  // Cobertizo a un lado con la grúa de madera que levanta el crisol
  g.add(box(0.1, 1.0, 0.1, C.woodDark, 2.15, 0, -0.9), box(0.1, 1.0, 0.1, C.woodDark, 2.15, 0, -0.1));
  const shedRoof = box(0.8, 0.06, 1.1, C.roofRed, 1.95, 1.0, -0.5);
  shedRoof.rotation.z = -0.2;
  g.add(shedRoof);
  g.add(box(0.12, 2.0, 0.12, C.wood, 1.95, 0, 0.85));
  const jib = new THREE.Group();
  jib.position.set(1.95, 1.95, 0.85);
  jib.add(box(1.2, 0.09, 0.09, C.woodLight, -0.45, 0, 0), box(0.015, 0.75, 0.015, '#3a2a1a', -0.9, -0.75, 0));
  jib.add(cyl(0.12, 0.09, 0.2, 8, '#3a3a3a', -0.9, -0.95, 0), box(0.18, 0.04, 0.18, '#ff8a2a', -0.9, -0.77, 0, fire));
  jib.userData.swing = { speed: 0.35, amp: 0.5 };
  g.add(jib);
  // Montones de mineral y de carbón
  const heap = (x, z, color, n, s) => {
    for (let k = 0; k < n; k++) {
      const r = mesh(new THREE.DodecahedronGeometry(s * (0.7 + (k % 3) * 0.15)), color);
      r.position.set(x + Math.sin(k * 2.4) * s * 0.8, s * 0.4 + (k > n / 2 ? s * 0.45 : 0), z + Math.cos(k * 2.4) * s * 0.8);
      r.scale.y = 0.7;
      g.add(r);
    }
  };
  heap(-1.55, 0.55, '#5b5650', 7, 0.22);
  heap(-0.75, 1.15, '#22201e', 6, 0.18);
  // Carreta con mineral
  const cart = new THREE.Group();
  cart.add(box(0.6, 0.22, 0.4, C.wood, 0, 0.18, 0));
  for (const sx of [-1, 1]) {
    const wh = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 10), C.woodDark);
    wh.rotation.z = Math.PI / 2;
    wh.position.set(sx * 0.33, 0.16, 0);
    cart.add(wh);
  }
  for (let k = 0; k < 4; k++) {
    const ore = mesh(new THREE.DodecahedronGeometry(0.1), '#6a645c');
    ore.position.set(-0.15 + (k % 2) * 0.3, 0.45, -0.08 + Math.floor(k / 2) * 0.16);
    cart.add(ore);
  }
  cart.position.set(-1.7, 0, 1.35);
  cart.rotation.y = 0.5;
  g.add(cart);
  // Lingotes de bronce apilados en el patio (más con el nivel), recién fundidos y ya oscurecidos
  const ingots = Math.min(12, 3 + level);
  for (let i = 0; i < ingots; i++) {
    const layer = Math.floor(i / 4);
    const k = i % 4;
    const across = layer % 2 === 1;
    const x = 0.65 + (across ? 0.3 : k * 0.2);
    const z = 1.2 + (across ? k * 0.12 - 0.18 : 0);
    const ing = box(across ? 0.76 : 0.14, 0.1, across ? 0.1 : 0.36, i % 3 ? '#b07a3a' : '#8a5a2a', x, layer * 0.1, z, { metalness: 0.6, roughness: 0.35 });
    g.add(ing);
  }
  // Bancales de piedra seca al borde del patio
  for (let k = 0; k < 7; k++) {
    const st = mesh(new THREE.DodecahedronGeometry(0.17), k % 2 ? C.stone : C.stoneDark);
    st.position.set(-2.0 + k * 0.32, 0.1, 1.9);
    st.scale.set(1.3, 0.7, 0.9);
    g.add(st);
  }
  return g;
}

function academia(level) {
  // Biblioteca y escuela: templete con pórtico, frontón y cúpula
  const g = new THREE.Group();
  const y0 = stylobate(g, 3.6, 2.9, 2);
  g.add(box(2.6, 1.6, 1.8, C.wall, 0, y0, -0.25));
  g.add(box(0.5, 0.8, 0.05, C.woodDark, 0, y0, 0.66));
  for (const x of [-0.85, 0.85]) g.add(box(0.28, 0.45, 0.05, C.dark, x, y0 + 0.6, 0.66, WINDOW_GLOW));
  const cols = Math.min(6, 4 + Math.floor(level / 3));
  colonnade(g, { from: -1.3, to: 1.3, at: 1.05, n: cols, y: y0, h: 1.6 });
  // Arquitrabe con friso y tejado con el frontón mirando al frente
  g.add(box(3.05, 0.2, 2.75, C.marbleDark, 0, y0 + 1.6, -0.05));
  frieze(g, 3.05, 2.75, y0 + 1.6, 0.2, 0, -0.05);
  g.add(pedimentRoof(3.1, 0.6, 2.8, 0, y0 + 1.8, -0.05));
  // Cúpula que asoma del tejado (dorada desde el nivel 4)
  const golden = level >= 4;
  g.add(dome(0.75, golden ? C.gold : C.roofBlue, 0, y0 + 2.05, -0.45, 0.45, golden ? { metalness: 0.5, roughness: 0.4 } : undefined));
  // Telescopio desde el nivel 3
  if (level >= 3) {
    const scope = new THREE.Group();
    scope.position.set(1.45, y0, -1.0);
    scope.add(box(0.06, 0.6, 0.06, C.wood, 0, 0, 0));
    const tube = cyl(0.08, 0.11, 0.9, 8, '#b08a3a', 0, 0, 0, { metalness: 0.6, roughness: 0.4 });
    tube.position.set(0, 0.75, 0.15);
    tube.rotation.x = 0.9;
    scope.add(tube);
    scope.userData.swing = { speed: 0.3, amp: 0.8 };
    g.add(scope);
  }
  if (level >= 6) g.add(statue(-1.55, 1.2));
  return g;
}

function cuartel(level) {
  // Castro: barracones de piedra con pórtico y patio de armas cerrado por un muro bajo
  const g = new THREE.Group();
  g.add(box(2.9, 0.15, 1.3, C.marbleDark, 0, 0, -1.45));
  g.add(box(2.7, 1.05, 0.85, C.wall, 0, 0.15, -1.6));
  colonnade(g, { from: -1.25, to: 1.25, at: -0.95, n: 5, y: 0.15, h: 1.05, r: 0.09 });
  g.add(box(2.95, 0.14, 1.3, C.marbleDark, 0, 1.2, -1.45));
  g.add(tiledHip(3.0, 1.4, 0.45, 0, 1.34, -1.45));
  g.add(box(0.4, 0.65, 0.05, C.woodDark, 0, 0.15, -1.17));
  // Patio cerrado por un muro bajo con puerta
  for (const [x, z, w, d] of [[-1.1, 1.72, 1.2, 0.18], [1.1, 1.72, 1.2, 0.18], [-1.72, 0.45, 0.18, 2.4], [1.72, 0.45, 0.18, 2.4]]) g.add(box(w, 0.5, d, C.stone, x, 0, z));
  for (const x of [-0.5, 0.5]) g.add(box(0.26, 0.85, 0.26, C.marble, x, 0, 1.72));
  // Estandartes rojos con el águila dorada
  const banners = Math.min(4, 1 + Math.floor(level / 2));
  for (let i = 0; i < banners; i++) {
    const x = -1.2 + i * 0.8;
    g.add(cyl(0.03, 0.03, 1.5, 5, C.dark, x, 1.4, -0.85));
    g.add(box(0.12, 0.1, 0.06, C.gold, x, 2.9, -0.85, { metalness: 0.5, roughness: 0.4 }));
    const flag = box(0.34, 0.45, 0.02, '#a8231a', 0, 0, 0);
    flag.geometry.translate(0.17, 0, 0);
    flag.position.set(x, 2.55, -0.85);
    flag.userData.wave = true;
    g.add(flag);
  }
  // Poste de entrenamiento
  g.add(cyl(0.05, 0.05, 0.8, 5, C.wood, 1.3, 0, -0.25));
  g.add(box(0.5, 0.06, 0.06, C.wood, 1.3, 0.55, -0.25));
  const dummy = mesh(new THREE.SphereGeometry(0.12, 8, 6), '#d8c08a');
  dummy.position.set(1.3, 0.9, -0.25);
  g.add(dummy);
  // Posiciones para las tropas que hay en casa
  g.userData.yard = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) g.userData.yard.push({ x: -1.1 + c * 0.5, z: 0.1 + r * 0.5 });
  return g;
}

// Caliza dorada de los muelles, en sillares de varios tonos
const ASHLAR = ['#e3d6b8', '#d8c9a6', '#ebe0c6', '#cfbf9a'];

/**
 * Paramento de sillares en hiladas a matajunta: una cara de `len` (a lo largo de X, o de Z con
 * `alongZ`) de y0 a y1, pegada a la cara del bloque en (x, z), que mira hacia `out` (±1).
 */
export function ashlarFace(g, { x, z, len, y0, y1, alongZ = false, out = 1, course = 0.2, block = 0.46 }) {
  let row = 0;
  for (let y = y0; y < y1 - 0.01; y += course, row++) {
    const h = Math.min(course, y1 - y) - 0.02;
    const off = row % 2 ? block / 2 : 0;
    for (let u = -len / 2 - off; u < len / 2; u += block) {
      const a = Math.max(u, -len / 2) + 0.01;
      const b = Math.min(u + block, len / 2) - 0.01;
      if (b - a < 0.05) continue;
      const color = ASHLAR[(row * 3 + Math.round((u + len) / block) * 5) % ASHLAR.length];
      const c = (a + b) / 2;
      g.add(alongZ ? box(0.03, h, b - a, color, x + out * 0.015, y, z + c) : box(b - a, h, 0.03, color, x + c, y, z + out * 0.015));
    }
  }
}

/** Cabo de amarre entre dos puntos, combado por el peso. */
function sagRope(g, a, b, sag = 0.1, color = '#8a7350') {
  const mid = a.clone().lerp(b, 0.5);
  mid.y -= sag;
  for (const [p, q] of [[a, mid], [mid, b]]) {
    const d = q.clone().sub(p);
    const m = mesh(new THREE.CylinderGeometry(0.012, 0.012, d.length(), 4), color);
    m.position.copy(p).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.castShadow = false;
    g.add(m);
  }
}

/** Noray de piedra con su remate. */
function bollard(g, x, y, z) {
  g.add(cyl(0.06, 0.075, 0.2, 7, '#bfb294', x, y, z), cyl(0.085, 0.06, 0.05, 7, '#bfb294', x, y + 0.2, z));
}

/** Caja de mercancías con sus listones. */
function cargoCrate(g, x, y, z, s = 0.32, rot = 0) {
  const c = box(s, s, s, '#a7783f', x, y, z);
  c.rotation.y = rot;
  g.add(c);
  const band = box(s + 0.02, 0.04, s + 0.02, C.woodDark, x, y + s * 0.45, z);
  band.rotation.y = rot;
  g.add(band);
}

/**
 * Embarcadero de pesca: un rellano de sillares en la orilla con escalones, ánforas y un pescante con
 * la red colgando, y un muelle de tablones en L sobre pilotes gruesos, con cabos combados entre los
 * postes, barriles, cajas, un rollo de cabo y la barca amarrada. +Z apunta mar adentro; el suelo de
 * la orilla queda en y ≈ -0.12 y el agua en y ≈ -0.32.
 */
export function fishingPier() {
  const g = new THREE.Group();
  const deckY = 0.15;
  // Rellano de piedra con escalones a un lado
  g.add(box(2.2, 0.62, 1.3, '#d8c9a6', -0.3, deckY - 0.62, 0));
  ashlarFace(g, { x: -0.3, z: 0.65, len: 2.2, y0: -0.4, y1: deckY, course: 0.15, block: 0.36 });
  ashlarFace(g, { x: -1.4, z: 0, len: 1.3, y0: -0.25, y1: deckY, alongZ: true, out: -1, course: 0.15, block: 0.36 });
  g.add(box(0.3, 0.16, 0.9, '#cfbf9a', -1.55, -0.13, 0), box(0.3, 0.08, 0.9, '#d8c9a6', -1.85, -0.13, 0));
  g.add(amphora(-1.15, deckY, -0.35, '#b9643a', 0.8), amphora(-0.9, deckY, -0.42, '#a5542f', 0.7), amphora(-1.0, deckY, -0.15, '#b9643a', 0.6));
  cargoCrate(g, -0.45, deckY, -0.35, 0.3, 0.2);
  cargoCrate(g, -0.45, deckY + 0.3, -0.35, 0.24, -0.3);
  // Pescante de madera con la red de pesca colgando
  g.add(box(0.26, 0.12, 0.26, C.woodDark, 0.55, deckY, 0.3), cyl(0.06, 0.07, 1.6, 7, C.wood, 0.55, deckY + 0.12, 0.3));
  // El brazo sale hacia el muelle y la red cuelga sobre la tablazón
  g.add(box(0.08, 0.08, 0.85, C.wood, 0.55, deckY + 1.62, 0.65));
  const brace = box(0.05, 0.5, 0.05, C.woodDark, 0.55, deckY + 1.25, 0.47);
  brace.rotation.x = 0.8;
  g.add(brace);
  g.add(box(0.015, 0.55, 0.015, '#8a7350', 0.55, deckY + 1.08, 0.98));
  // Red de cuerda recogida en un fardo, con la carga asomando por debajo
  const net = mesh(new THREE.DodecahedronGeometry(0.16), '#9a7c52');
  net.scale.set(1, 0.9, 1);
  net.position.set(0.55, deckY + 0.95, 0.98);
  g.add(net);
  for (const k of [-1, 1]) {
    const cord = box(0.012, 0.3, 0.012, '#6b5536', 0.55 + k * 0.1, deckY + 0.88, 0.98);
    cord.rotation.z = k * 0.35;
    g.add(cord);
  }
  cargoCrate(g, 0.55, deckY + 0.62, 0.98, 0.2);
  // Muelle de tablones: un tramo recto mar adentro y otro en L al final
  const plank = ['#a8784a', '#9a6a3c', '#b08050', '#8f6238'];
  for (const sx of [-0.4, 0.4]) g.add(box(0.1, 0.07, 3.9, C.woodDark, sx, deckY - 0.13, 2.55));
  for (let k = 0, z = 0.66; z < 4.5; k++, z += 0.2) g.add(box(1.12 + (k % 3) * 0.03, 0.06, 0.17, plank[k % 4], 0, deckY - 0.06, z + 0.085));
  for (const sz of [3.45, 4.25]) g.add(box(2.4, 0.07, 0.1, C.woodDark, 1.75, deckY - 0.13, sz));
  for (let k = 0, x = 0.58; x < 2.95; k++, x += 0.2) g.add(box(0.17, 0.06, 1.12 + (k % 3) * 0.03, plank[(k + 1) % 4], x + 0.085, deckY - 0.06, 3.85));
  // Pilotes gruesos que asoman por encima de la tablazón, con los cabos combados de uno a otro
  const posts = [[-0.6, 0.9], [-0.6, 2.05], [-0.6, 3.2], [-0.6, 4.45], [0.5, 4.45], [1.4, 4.45], [2.3, 4.45], [3.0, 4.45], [3.0, 3.25], [2.3, 3.25], [1.4, 3.25], [0.6, 3.25], [0.6, 2.05], [0.6, 0.9]];
  for (const [x, z] of posts) {
    g.add(cyl(0.085, 0.095, 2.05, 8, '#6e4a2a', x, -1.6, z));
    g.add(cyl(0.095, 0.095, 0.04, 8, '#8a6a46', x, 0.45, z));
  }
  for (let i = 1; i < posts.length; i++) {
    const [ax, az] = posts[i - 1];
    const [bx, bz] = posts[i];
    sagRope(g, new THREE.Vector3(ax, 0.38, az), new THREE.Vector3(bx, 0.38, bz), 0.1);
  }
  // Pilotes de apoyo bajo el tramo en L
  for (const x of [1.4, 2.3]) for (const z of [3.45, 4.25]) g.add(cyl(0.06, 0.06, 1.6, 6, C.woodDark, x, -1.6, z));
  // Barriles, cajas y un rollo de cabo sobre la tablazón
  for (const [x, z] of [[2.6, 3.95], [2.3, 4.1]]) {
    g.add(cyl(0.13, 0.12, 0.32, 9, '#8b5a2b', x, deckY, z));
    for (const y of [0.06, 0.24]) g.add(cyl(0.135, 0.135, 0.03, 9, '#3a2a1e', x, deckY + y, z));
  }
  cargoCrate(g, 0.05, deckY, 2.55, 0.3, 0.15);
  cargoCrate(g, 0.3, deckY, 2.75, 0.26, -0.2);
  const coil = mesh(new THREE.TorusGeometry(0.11, 0.035, 5, 12), '#a38457');
  coil.rotation.x = Math.PI / 2;
  coil.position.set(-0.25, deckY + 0.03, 3.95);
  g.add(coil);
  // La barca, amarrada al costado del muelle
  const boat = createShip('bote');
  boat.scale.setScalar(1.5);
  boat.position.set(-1.3, -0.32, 3.5);
  boat.rotation.y = 0.06;
  g.add(boat);
  sagRope(g, new THREE.Vector3(-0.6, 0.38, 3.2), new THREE.Vector3(-1.3, -0.12, 2.75), 0.08);
  return g;
}

/** Barca de remos amarrada al muelle: se mece con las olas. */
function rowboat(x, z, rotY, color = '#9a6a3c') {
  const g = new THREE.Group();
  const hull = new THREE.Group();
  hull.add(box(1.0, 0.16, 0.36, color, 0, 0, 0), box(0.94, 0.04, 0.3, '#6e4a26', 0, 0.12, 0));
  for (const sx of [-1, 1]) {
    // Proa y popa afiladas
    const tip = mesh(new THREE.ConeGeometry(0.18, 0.3, 4), color);
    tip.rotation.z = (sx * -Math.PI) / 2;
    tip.rotation.x = Math.PI / 4;
    tip.scale.set(1, 1, 0.55);
    tip.position.set(sx * 0.62, 0.08, 0);
    hull.add(tip);
  }
  hull.add(box(1.02, 0.03, 0.38, '#2f6db3', 0, 0.13, 0));
  for (const bx of [-0.22, 0.2]) hull.add(box(0.07, 0.03, 0.32, C.woodLight, bx, 0.14, 0));
  // Remos recogidos dentro
  for (const bz of [-0.06, 0.06]) hull.add(box(0.8, 0.02, 0.03, C.woodLight, 0.05, 0.17, bz));
  hull.userData.bob = { amp: 0.04, speed: 1.1 + x * 0.1, base: -0.26 };
  hull.position.y = -0.26;
  g.add(hull);
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

/** Grúa de muelle en A: dos patas de madera, la pluma inclinada y una caja colgando del cabo. */
function portCrane(x, y, z, rotY) {
  const g = new THREE.Group();
  const h = 2.0;
  for (const s of [-1, 1]) {
    const leg = box(0.1, h, 0.1, C.wood, s * 0.3, 0, 0);
    leg.rotation.z = -s * 0.15;
    g.add(leg);
  }
  g.add(box(0.75, 0.08, 0.08, C.woodDark, 0, h * 0.45, 0), box(0.24, 0.14, 0.24, C.woodDark, 0, h - 0.06, 0));
  // Torno con su rueda para subir el cabo
  const drum = cyl(0.12, 0.12, 0.5, 8, C.woodLight, 0, 0, 0);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, 0.55, 0);
  g.add(drum);
  // La pluma gira despacio llevando la carga del barco al muelle
  const boom = new THREE.Group();
  boom.position.set(0, h, 0);
  // La pluma arranca de lo alto de la A y se inclina hacia fuera
  const armGeo = new THREE.BoxGeometry(0.09, 1.7, 0.09);
  armGeo.translate(0, 0.85, 0);
  const arm = mesh(armGeo, C.woodLight);
  arm.rotation.x = 0.95;
  boom.add(arm);
  const tipZ = Math.sin(0.95) * 1.7;
  const tipY = Math.cos(0.95) * 1.7;
  boom.add(box(0.015, tipY + 0.55, 0.015, '#8a7350', 0, -0.55, tipZ));
  const load = new THREE.Group();
  cargoCrate(load, 0, 0, 0, 0.34);
  load.position.set(0, -0.9, tipZ);
  boom.add(load);
  boom.userData.swing = { speed: 0.3, amp: 0.7 };
  g.add(boom);
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  return g;
}

/** Faro de piedra en la punta del rompeolas: torre cuadrada en dos cuerpos con el fuego arriba. */
function moleTower(x, y, z) {
  const g = new THREE.Group();
  g.add(box(1.05, 0.35, 1.05, '#d8c9a6', 0, 0, 0));
  g.add(box(0.8, 1.5, 0.8, '#e3d6b8', 0, 0.35, 0));
  ashlarFace(g, { x: 0, z: 0.4, len: 0.8, y0: 0.35, y1: 1.85, course: 0.25, block: 0.4 });
  ashlarFace(g, { x: 0.4, z: 0, len: 0.8, y0: 0.35, y1: 1.85, alongZ: true, course: 0.25, block: 0.4 });
  g.add(box(0.95, 0.08, 0.95, C.marbleDark, 0, 1.85, 0));
  g.add(box(0.58, 0.7, 0.58, '#ebe0c6', 0, 1.93, 0));
  // Ventanuco de la escalera
  g.add(box(0.12, 0.22, 0.02, C.dark, 0, 1.1, 0.42), box(0.1, 0.18, 0.02, C.dark, 0, 2.2, 0.3));
  g.add(box(0.72, 0.07, 0.72, C.marbleDark, 0, 2.63, 0));
  for (const [px, pz] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]]) g.add(box(0.06, 0.4, 0.06, C.marble, px, 2.7, pz));
  g.add(cyl(0.2, 0.14, 0.12, 8, '#7a5a32', 0, 2.7, 0), cyl(0.17, 0.17, 0.02, 8, C.dark, 0, 2.81, 0, WINDOW_GLOW));
  g.add(makeFire(0, 2.8, 0, 0.5));
  g.add(box(0.62, 0.06, 0.62, C.marbleDark, 0, 3.1, 0));
  const cap = mesh(new THREE.SphereGeometry(0.22, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#a8743a', { metalness: 0.4, roughness: 0.5 });
  cap.position.y = 3.16;
  g.add(cap);
  g.position.set(x, y, z);
  return g;
}

/**
 * Puerto de piedra: un muelle de sillares a lo largo de la orilla con su almacén porticado y la
 * mercancía, un espigón con noráys y cabos donde atracan los barcos, una grúa de madera, barcas de
 * remos amarradas y, desde el nivel 4, un rompeolas con su faro cuadrado.
 */
function puerto(level) {
  // Raíz en la playa; -Z apunta mar adentro. El agua queda a y = -0.2 y la orilla en z ≈ -1.7.
  const g = new THREE.Group();
  const top = 0.4;
  const deep = -1.1;
  const water = -0.2;
  const len = 5.8 + Math.min(level, 8) * 0.3;
  const front = -1.9;
  // Muelle a lo largo de la orilla, con el enlosado encima y el paramento de sillares al agua
  const qw = 7.4;
  g.add(box(qw, top - deep, 3.0, '#d8c9a6', 0, deep, front + 1.5));
  g.add(box(qw - 0.04, 0.03, 2.96, '#e8dcc0', 0, top, front + 1.5));
  for (let i = 0; i < 9; i++) g.add(box(0.02, 0.031, 2.9, '#cfc0a0', -qw / 2 + 0.8 * (i + 0.5), top, front + 1.5));
  ashlarFace(g, { x: 0, z: front, len: qw, y0: water - 0.2, y1: top, out: -1 });
  for (const sx of [-1, 1]) ashlarFace(g, { x: sx * qw / 2, z: front + 1.5, len: 3.0, y0: water - 0.2, y1: top, alongZ: true, out: sx });
  // Bordillo del muelle
  g.add(box(qw, 0.05, 0.16, '#cbbb98', 0, top, front + 0.08));
  // Espigón de sillares mar adentro, con una cabeza más ancha al final
  const jw = 1.1;
  const jz = front - len / 2;
  g.add(box(jw, top - deep, len, '#d8c9a6', 0, deep, jz));
  g.add(box(jw - 0.04, 0.03, len, '#e8dcc0', 0, top, jz));
  for (const sx of [-1, 1]) ashlarFace(g, { x: sx * jw / 2, z: jz, len, y0: water - 0.2, y1: top, alongZ: true, out: sx });
  const head = front - len;
  g.add(box(jw + 0.5, top - deep + 0.02, 0.9, '#d8c9a6', 0, deep, head - 0.2));
  g.add(box(jw + 0.46, 0.03, 0.86, '#e8dcc0', 0, top + 0.02, head - 0.2));
  ashlarFace(g, { x: 0, z: head - 0.65, len: jw + 0.5, y0: water - 0.2, y1: top + 0.02, out: -1 });
  // Noráys a los dos lados del espigón y cabos combados entre ellos
  const posts = [];
  for (let z = front - 0.5; z > head + 0.2; z -= 1.15) posts.push(z);
  for (const sx of [-1, 1]) {
    const bx = sx * (jw / 2 - 0.12);
    posts.forEach((z, i) => {
      bollard(g, bx, top, z);
      if (i) sagRope(g, new THREE.Vector3(bx, top + 0.18, posts[i - 1]), new THREE.Vector3(bx, top + 0.18, z), 0.12);
    });
  }
  // Noráys en el borde del muelle
  for (const bx of [-3.3, -2.0, 1.9, 3.3]) bollard(g, bx, top, front + 0.15);

  // Almacén porticado (stoa) al fondo del muelle: muro de sillares, columnas y tejado de terracota
  const stoa = (x0, x1, z0, h, cols) => {
    const w = x1 - x0;
    const cx = (x0 + x1) / 2;
    g.add(box(w, 0.12, 1.5, '#cbbb98', cx, top, z0 + 0.7));
    g.add(box(w, h, 0.25, '#e3d6b8', cx, top + 0.12, z0 + 1.32));
    ashlarFace(g, { x: cx, z: z0 + 1.2, len: w, y0: top + 0.12, y1: top + 0.12 + h, out: -1, course: 0.24, block: 0.5 });
    for (const sx of [x0, x1]) g.add(box(0.22, h, 1.4, '#e3d6b8', sx + (sx === x0 ? 0.11 : -0.11), top + 0.12, z0 + 0.72));
    colonnade(g, { from: x0 + 0.15, to: x1 - 0.15, at: z0 + 0.12, n: cols, y: top + 0.12, h, r: 0.08, color: '#ece2cc' });
    g.add(box(w + 0.1, 0.14, 1.55, '#e8dcc0', cx, top + 0.12 + h, z0 + 0.72));
    g.add(tiledHip(w + 0.45, 1.95, 0.42, cx, top + 0.26 + h, z0 + 0.72));
  };
  stoa(-3.55, -1.05, front + 1.25, 1.05, 5);
  if (level >= 3) stoa(1.5, 3.55, front + 1.45, 0.9, 4);
  // Ánforas y cajas a la sombra del pórtico y en el muelle (más con el nivel)
  const goods = Math.min(14, 4 + level);
  for (let i = 0; i < goods; i++) {
    const row = Math.floor(i / 7);
    const k = i % 7;
    g.add(amphora(-3.25 + k * 0.33, top + 0.12, front + 2.2 - row * 0.32, k % 3 ? '#b9643a' : '#a5542f', 0.75));
  }
  cargoCrate(g, -2.9, top, front + 0.75, 0.34, 0.2);
  cargoCrate(g, -2.5, top, front + 0.55, 0.3, -0.1);
  cargoCrate(g, -2.75, top + 0.34, front + 0.7, 0.28, 0.4);
  if (level >= 2) {
    cargoCrate(g, -1.6, top, front + 0.6, 0.32, 0);
    g.add(amphora(-1.2, top, front + 0.5, '#b9643a', 0.7), amphora(-1.0, top, front + 0.62, '#a5542f', 0.7));
  }
  if (level >= 5) {
    cargoCrate(g, 2.3, top, front + 0.6, 0.32, 0.3);
    cargoCrate(g, 2.7, top, front + 0.45, 0.3, 0);
  }
  // Grúa en su plataforma de sillares, junto al arranque del espigón
  g.add(box(0.95, 0.35, 0.95, '#d8c9a6', 1.05, top, front + 0.6));
  ashlarFace(g, { x: 1.05, z: front + 0.125, len: 0.95, y0: top, y1: top + 0.35, out: -1, course: 0.175, block: 0.32 });
  g.add(portCrane(1.05, top + 0.35, front + 0.6, Math.PI + 0.35));
  // Barcas de remos amarradas al muelle
  const boats = level >= 2 ? [[-3.0, -3.3, '#9a6a3c'], [-1.85, -2.0, '#8a5a30']] : [[-3.0, -3.3, '#9a6a3c']];
  for (const [bx, px, color] of boats) {
    g.add(rowboat(bx, front - 0.3, 0.04, color));
    sagRope(g, new THREE.Vector3(px, top + 0.18, front + 0.15), new THREE.Vector3(bx - 0.45, -0.05, front - 0.3), 0.05);
  }

  // Rompeolas desde el nivel 4: un brazo de sillares con su pretil, mar adentro, y el faro al final
  if (level >= 4) {
    const mx = 3.35;
    const ml = len + 0.6;
    const mz = front - ml / 2;
    g.add(box(0.9, top - deep, ml, '#d8c9a6', mx, deep, mz));
    g.add(box(0.86, 0.03, ml, '#e8dcc0', mx, top, mz));
    for (const sx of [-1, 1]) ashlarFace(g, { x: mx + sx * 0.45, z: mz, len: ml, y0: water - 0.2, y1: top, alongZ: true, out: sx });
    // Pretil por el lado del mar abierto
    g.add(box(0.2, 0.35, ml, '#e3d6b8', mx + 0.35, top, mz));
    // Escollera de bloques sueltos contra el pretil
    for (let k = 0; k < Math.floor(ml / 0.42); k++) {
      const rock = mesh(new THREE.DodecahedronGeometry(0.3 + (k % 3) * 0.06), k % 2 ? '#bdb097' : '#cbbfa6');
      rock.position.set(mx + 0.55 + (k % 2) * 0.12, water - 0.08 + (k % 3) * 0.05, front - 0.3 - k * 0.42);
      rock.scale.set(0.9, 0.75, 1.1);
      rock.rotation.set(k * 0.7, k, 0);
      g.add(rock);
    }
    g.add(moleTower(mx, top, front - ml - 0.1));
    g.add(box(1.2, top - deep, 1.2, '#d8c9a6', mx, deep, front - ml - 0.1));
    ashlarFace(g, { x: mx, z: front - ml - 0.7, len: 1.2, y0: water - 0.2, y1: top, out: -1 });
  }

  // Amarres para los barcos que hay en casa, a los dos lados del espigón
  g.userData.docks = [];
  for (let z = -4.1; z > head + 1.4; z -= 3.4) for (const x of [-1.6, 1.6]) g.userData.docks.push({ x, z });
  return g;
}

/**
 * Cómo se ve el templo consagrado a cada dios: el color del tejado y de las estatuas, y su símbolo en
 * lo alto (y algo más alrededor): Deméter, haces de trigo; Apolo, el sol y laureles; Poseidón, el
 * tridente y un estanque; Atenea, la lechuza y olivos; Zeus, el águila y el rayo. Los tejados no se
 * repiten: verde la tierra de Deméter, oro el sol de Apolo, azul el mar, gris el hierro de Atenea y
 * púrpura el rey de los dioses (el dorado del templo sin consagrar es solo de Apolo).
 */
const GOD_LOOK = {
  demeter: { roof: { base: '#3f5a24', rib: '#7f9f45', rib2: '#71913c', line: '#56742f', end: '#8aa84e' }, statue: '#e2b843', tympanum: '#b8862c', cloth: '#c9962e', floor: '#dcc07a' },
  apolo: { roof: C.gold, statue: C.gold, tympanum: '#b8442f', cloth: '#e8a83a', floor: '#efd98c' },
  poseidon: { roof: { base: '#1f4f6e', rib: '#3f8fbf', rib2: '#347fb0', line: '#2a6690', end: '#3a86b5' }, statue: '#4f9a8a', tympanum: '#1f5f8a', cloth: '#2f7fa8', floor: '#a9d0e0' },
  atenea: { roof: { base: '#4f5a64', rib: '#a9b4bd', rib2: '#9aa5ae', line: '#7d8892', end: '#8f9aa3' }, statue: '#c9ced6', tympanum: '#3f4f6a', cloth: '#5a6f9a', floor: '#b9c4b4' },
  zeus: { roof: { base: '#36223f', rib: '#6a4a86', rib2: '#5f4279', line: '#4c3364', end: '#7a5a96' }, statue: C.gold, tympanum: '#1f2f6a', cloth: '#8a2a6a', floor: '#e4d2b0' },
};
const GOLD_METAL = { metalness: 0.6, roughness: 0.35 };

/**
 * La estatua de un dios sobre su pedestal: túnica larga, el manto cruzado, la cabeza y el brazo en alto
 * con lo que lo distingue (la antorcha de Deméter, la lira de Apolo, el tridente de Poseidón, la lanza
 * y el escudo de Atenea, el rayo de Zeus). Mira al frente (+Z).
 */
function godStatue(god, x, z, color) {
  const g = new THREE.Group();
  const m = GOLD_METAL;
  g.add(box(0.42, 0.34, 0.42, C.marbleDark, 0, 0, 0), box(0.48, 0.05, 0.48, C.marble, 0, 0.34, 0));
  g.add(cyl(0.11, 0.17, 0.62, 8, color, 0, 0.39, 0, m));
  const mantle = box(0.26, 0.42, 0.05, color, 0, 0.58, 0.07, m);
  mantle.rotation.z = 0.35;
  g.add(mantle, cyl(0.09, 0.11, 0.2, 8, color, 0, 0.98, 0, m));
  const head = mesh(new THREE.SphereGeometry(0.085, 9, 7), color, m);
  head.position.y = 1.27;
  g.add(head);
  // El brazo derecho en alto, con su atributo en la mano
  const arm = box(0.05, 0.36, 0.05, color, 0, 0, 0, m);
  arm.position.set(0.15, 1.02, 0.02);
  arm.rotation.z = -0.4;
  g.add(arm);
  const hand = new THREE.Vector3(0.24, 1.34, 0.03);
  const at = (o) => (o.position.add(hand), g.add(o));
  if (god === 'demeter') {
    // La antorcha y, en la otra mano, un haz de trigo
    at(cyl(0.02, 0.025, 0.24, 6, C.woodDark, 0, -0.12, 0));
    at(makeFire(0, 0.12, 0, 0.18));
    for (let k = 0; k < 5; k++) {
      const ear = mesh(new THREE.ConeGeometry(0.025, 0.14, 4), '#e8c35a');
      ear.position.set(-0.17 + k * 0.012, 0.92, 0.1);
      ear.rotation.z = (k - 2) * 0.15;
      g.add(ear);
    }
  } else if (god === 'apolo') {
    // La lira de oro
    const lyre = new THREE.Group();
    for (const sx of [-1, 1]) {
      const horn = box(0.025, 0.2, 0.025, C.gold, sx * 0.06, 0, 0, m);
      horn.rotation.z = sx * -0.25;
      lyre.add(horn);
    }
    lyre.add(box(0.16, 0.025, 0.025, C.gold, 0, 0.19, 0, m), box(0.1, 0.04, 0.04, C.gold, 0, -0.02, 0, m));
    for (const x of [-0.025, 0, 0.025]) lyre.add(box(0.004, 0.17, 0.004, '#f2ede2', x, 0.02, 0.015));
    lyre.position.set(-0.17, 0.78, 0.12);
    g.add(lyre);
    at(mesh(new THREE.TorusGeometry(0.07, 0.012, 5, 12), '#4f7f3a'));
  } else if (god === 'poseidon') {
    // El tridente, alto, y un delfín a sus pies
    const shaft = cyl(0.018, 0.018, 0.9, 6, color, 0, -0.55, 0, m);
    at(shaft);
    at(box(0.2, 0.025, 0.025, color, 0, 0.35, 0, m));
    for (const x of [-0.09, 0, 0.09]) {
      const tip = mesh(new THREE.ConeGeometry(0.025, 0.12, 4), color, m);
      tip.position.set(x, 0.44, 0);
      at(tip);
    }
    const dolphin = mesh(new THREE.TorusGeometry(0.11, 0.035, 5, 10, Math.PI), '#6fa8c0');
    dolphin.position.set(-0.2, 0.42, 0.12);
    dolphin.rotation.y = Math.PI / 2;
    g.add(dolphin);
  } else if (god === 'atenea') {
    // Casco con cimera, la lanza en alto y el gran escudo redondo con la Gorgona
    g.add(box(0.03, 0.08, 0.16, '#a8231a', 0, 1.36, 0));
    at(cyl(0.015, 0.015, 0.8, 6, C.woodDark, 0, -0.5, 0));
    const tip = mesh(new THREE.ConeGeometry(0.025, 0.1, 4), color, m);
    tip.position.y = 0.35;
    at(tip);
    const shield = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 16), color, m);
    shield.rotation.x = Math.PI / 2;
    shield.position.set(-0.2, 0.7, 0.12);
    const gorgon = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 10), C.gold, m);
    gorgon.rotation.x = Math.PI / 2;
    gorgon.position.set(-0.2, 0.7, 0.14);
    g.add(shield, gorgon);
  } else if (god === 'zeus') {
    // El rayo en alto y el cetro con el águila
    [[0, 0.08, 0.5], [0.04, 0, -0.5], [0, -0.08, 0.5]].forEach(([x, y, r]) => {
      const seg = box(0.035, 0.12, 0.025, C.gold, x, y, 0, m);
      seg.rotation.z = r;
      at(seg);
    });
    g.add(cyl(0.015, 0.015, 0.9, 6, C.gold, -0.18, 0.4, 0.06, m));
    const bird = box(0.1, 0.05, 0.06, C.gold, -0.18, 1.3, 0.06, m);
    g.add(bird);
  }
  g.position.set(x, 0, z);
  return g;
}

/** Tela colgada entre columnas, del color del dios, con su franja dorada. */
function godCloth(g, x, top, z, color) {
  g.add(box(0.36, 0.62, 0.02, color, x, top - 0.62, z));
  g.add(box(0.36, 0.05, 0.025, C.gold, x, top - 0.62, z, GOLD_METAL), box(0.36, 0.04, 0.025, C.gold, x, top - 0.08, z, GOLD_METAL));
}

/**
 * El recinto sagrado del templo consagrado: el suelo de losas, las telas del dios entre las columnas
 * de la fachada, sus dos estatuas, el símbolo en lo alto y lo que crece o se alza a su alrededor.
 */
function templeOfGod(g, god, base, d, w) {
  const look = GOD_LOOK[god];
  const top = base + 2.28;
  // El suelo sagrado, de su color, con su borde
  g.add(box(4.3, 0.035, 4.2, look.floor, 0, 0, 0.55), box(4.4, 0.02, 4.3, C.marbleDark, 0, -0.01, 0.55));
  // Telas entre las columnas de la fachada y las dos estatuas del dios a los lados de la escalinata
  for (const x of [-w / 2 + 0.43, w / 2 - 0.43]) godCloth(g, x, base + 1.38, d / 2 + 0.05, look.cloth);
  // (junto a la escalinata, por delante de los braseros de las esquinas)
  for (const x of [-0.95, 0.95]) g.add(godStatue(god, x, 1.75, look.statue));

  if (god === 'demeter') {
    // Haces de trigo junto al altar, uno grande en lo alto y dos huertos de trigo a los lados
    // Un haz: los tallos abiertos abajo y arriba, atados por la cintura, y las espigas en abanico
    const sheaf = (x, y, z, k = 1, metal) => {
      const h = new THREE.Group();
      h.add(cyl(0.05 * k, 0.11 * k, 0.2 * k, 8, '#d9b45a', 0, 0, 0, metal), cyl(0.11 * k, 0.05 * k, 0.2 * k, 8, '#d9b45a', 0, 0.2 * k, 0, metal));
      h.add(cyl(0.058 * k, 0.058 * k, 0.05 * k, 8, '#8a5a2b', 0, 0.175 * k, 0));
      for (let n = 0; n < 9; n++) {
        const a = (n / 9) * Math.PI * 2;
        const lean = n % 2 ? 0.5 : 0.25;
        const ear = mesh(new THREE.ConeGeometry(0.032 * k, 0.17 * k, 5), '#ecc85e', metal);
        ear.position.set(Math.cos(a) * 0.07 * k, 0.46 * k, Math.sin(a) * 0.07 * k);
        ear.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
        h.add(ear);
      }
      const mid = mesh(new THREE.ConeGeometry(0.035 * k, 0.2 * k, 5), '#ecc85e', metal);
      mid.position.y = 0.5 * k;
      h.add(mid);
      h.position.set(x, y, z);
      g.add(h);
    };
    for (const x of [-0.45, 0.45]) sheaf(x, 0, 2.3);
    // El grande, de oro, sobre un pedestal en la cumbrera
    g.add(box(0.3, 0.12, 0.3, C.marble, 0, top - 0.12, 0));
    sheaf(0, top, 0, 1.7, GOLD_METAL);
    // Los dos campos de trigo sagrado, detrás: la tierra arada y las espigas en hileras
    for (const sx of [-1, 1]) {
      g.add(box(0.75, 0.05, 1.3, '#7a5a32', sx * 1.75, 0, -0.55));
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 6; c++) {
          const stalk = mesh(new THREE.ConeGeometry(0.045, 0.3, 4), (r + c) % 3 ? '#e2c25a' : '#d0a840');
          stalk.position.set(sx * 1.75 - 0.27 + r * 0.18, 0.2, -1.1 + c * 0.22);
          stalk.rotation.z = ((c % 3) - 1) * 0.12;
          g.add(stalk);
        }
    }
    // Cestas de fruta, la ofrenda de la cosecha
    for (const x of [-1.45, 1.45]) {
      g.add(cyl(0.1, 0.07, 0.1, 8, '#8a5a2b', x, 0, 2.15));
      for (const [dx, dz, c] of [[-0.03, 0, '#c9402f'], [0.03, 0.02, '#e8a83a'], [0, -0.03, '#7a9a3a']]) {
        const f = mesh(new THREE.SphereGeometry(0.04, 6, 5), c);
        f.position.set(x + dx, 0.13, 2.15 + dz);
        g.add(f);
      }
    }
  } else if (god === 'apolo') {
    // El sol de oro en lo alto, el trípode de Delfos delante y una arboleda de laureles
    const sun = new THREE.Group();
    const disc = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16), C.gold, GOLD_METAL);
    disc.rotation.x = Math.PI / 2;
    sun.add(disc);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const ray = mesh(new THREE.ConeGeometry(0.04, 0.16, 4), C.gold, GOLD_METAL);
      ray.position.set(Math.cos(a) * 0.28, Math.sin(a) * 0.28, 0);
      ray.rotation.z = a - Math.PI / 2;
      sun.add(ray);
    }
    sun.position.set(0, top + 0.3, 0.2);
    sun.scale.setScalar(1.5);
    g.add(sun);
    const tripod = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const leg = box(0.03, 0.5, 0.03, C.gold, Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12, GOLD_METAL);
      leg.rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2);
      tripod.add(leg);
    }
    tripod.add(cyl(0.17, 0.1, 0.12, 10, C.gold, 0, 0.48, 0, GOLD_METAL));
    for (const sx of [-1, 1]) tripod.add(mesh(new THREE.TorusGeometry(0.05, 0.012, 4, 8), C.gold, GOLD_METAL).translateX(sx * 0.17).translateY(0.62));
    tripod.add(makeFire(0, 0.6, 0, 0.16));
    tripod.scale.setScalar(1.3);
    tripod.position.set(0, 0, 2.55);
    g.add(tripod);
    for (const [x, z] of [[-1.85, -0.9], [1.85, -0.9], [-1.85, 0.3], [1.85, 0.3]]) {
      g.add(cyl(0.04, 0.05, 0.4, 5, C.woodDark, x, 0, z));
      const leaves = mesh(new THREE.SphereGeometry(0.3, 8, 6), '#4f7f3a');
      leaves.position.set(x, 0.58, z);
      leaves.scale.y = 1.3;
      g.add(leaves);
    }
    // El sol en mosaico de oro, en el suelo delante del altar
    const ring = mesh(new THREE.TorusGeometry(0.38, 0.03, 4, 18), C.gold, GOLD_METAL);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.04, 2.55);
    g.add(ring);
  } else if (god === 'poseidon') {
    // El tridente en lo alto y un gran estanque alrededor del altar, con dos delfines que echan agua
    const tri = new THREE.Group();
    const bronze = look.statue;
    tri.add(cyl(0.025, 0.025, 0.7, 6, bronze, 0, 0, 0), box(0.36, 0.04, 0.04, bronze, 0, 0.7, 0));
    for (const x of [-0.16, 0, 0.16]) {
      tri.add(cyl(0.02, 0.02, 0.16, 5, bronze, x, 0.7, 0));
      const tip = mesh(new THREE.ConeGeometry(0.035, 0.1, 4), bronze);
      tip.position.set(x, 0.92, 0);
      tri.add(tip);
    }
    tri.position.set(0, top - 0.15, 0);
    tri.scale.setScalar(1.5);
    g.add(tri);
    const pool = mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.1, 22), C.marbleDark);
    pool.position.set(0, 0.05, 2.15);
    const water = mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.02, 22), '#3fa9d9', { roughness: 0.15, metalness: 0.1 });
    water.position.set(0, 0.1, 2.15);
    g.add(pool, water);
    for (const sx of [-1, 1]) {
      const dolphin = mesh(new THREE.TorusGeometry(0.14, 0.045, 6, 12, Math.PI), '#6fa8c0');
      dolphin.position.set(sx * 0.65, 0.18, 2.15);
      dolphin.rotation.set(0, Math.PI / 2, 0);
      g.add(dolphin);
      const jet = cyl(0.015, 0.03, 0.3, 6, '#cfe8f2', sx * 0.5, 0.1, 2.15, { transparent: true, opacity: 0.7 });
      jet.rotation.z = sx * 0.6;
      g.add(jet);
    }
    // Caracolas junto al estanque
    for (const [x, z] of [[-1.1, 2.9], [1.15, 2.85], [0.3, 3.1]]) {
      const shell = mesh(new THREE.ConeGeometry(0.07, 0.14, 7), '#f0d8c8');
      shell.position.set(x, 0.05, z);
      shell.rotation.z = Math.PI / 2;
      g.add(shell);
    }
  } else if (god === 'atenea') {
    // La lechuza en lo alto, un trofeo de lanza y escudo, y el olivar sagrado
    const owl = new THREE.Group();
    const brown = '#8a6a4a';
    const pale = '#e4d6b8';
    const body = mesh(new THREE.SphereGeometry(0.17, 10, 8), brown);
    body.scale.set(0.95, 1.3, 0.85);
    const chest = mesh(new THREE.SphereGeometry(0.13, 9, 7), pale);
    chest.scale.set(0.9, 1.15, 0.6);
    chest.position.set(0, -0.02, 0.07);
    const head = mesh(new THREE.SphereGeometry(0.14, 10, 8), brown);
    head.scale.set(1.1, 0.9, 0.95);
    head.position.y = 0.26;
    owl.add(body, chest, head);
    for (const sx of [-1, 1]) {
      // El disco claro de la cara, los ojos grandes de oro y las alas plegadas
      const disc = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 10), pale);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(sx * 0.058, 0.27, 0.115);
      const eye = mesh(new THREE.SphereGeometry(0.03, 7, 5), C.gold, GOLD_METAL);
      eye.position.set(sx * 0.058, 0.275, 0.128);
      const pupil = mesh(new THREE.SphereGeometry(0.013, 5, 4), '#1a1410');
      pupil.position.set(sx * 0.058, 0.275, 0.155);
      const wing = mesh(new THREE.SphereGeometry(0.1, 8, 6), '#6e5238');
      wing.scale.set(0.45, 1.3, 0.9);
      wing.position.set(sx * 0.15, -0.02, -0.01);
      const tuft = mesh(new THREE.ConeGeometry(0.025, 0.06, 4), brown);
      tuft.position.set(sx * 0.1, 0.38, 0);
      tuft.rotation.z = -sx * 0.5;
      owl.add(disc, eye, pupil, wing, tuft);
    }
    const beak = mesh(new THREE.ConeGeometry(0.022, 0.06, 4), '#d9a83a');
    beak.rotation.x = Math.PI / 2 + 0.6;
    beak.position.set(0, 0.22, 0.14);
    owl.add(beak);
    // Posada en una rama de olivo sobre un pedestal
    owl.add(box(0.36, 0.035, 0.05, C.woodDark, 0, -0.22, 0.02));
    owl.position.set(0, top + 0.33, 0);
    owl.scale.setScalar(1.5);
    g.add(box(0.36, 0.14, 0.3, C.marble, 0, top - 0.12, 0), owl);
    for (const [x, z] of [[-1.85, -0.9], [1.85, -0.9], [-1.9, 0.35], [1.9, 0.35]]) {
      const t = olive('#8a9a6a');
      t.position.set(x, 0, z);
      t.scale.setScalar(0.85);
      g.add(t);
    }
    // El trofeo de la victoria: un poste con travesaño, el casco con cimera en lo alto, el escudo
    // colgado y las dos lanzas cruzadas detrás
    const trophy = new THREE.Group();
    trophy.add(box(0.26, 0.06, 0.26, C.marble, 0, 0, 0), cyl(0.03, 0.03, 0.85, 6, C.woodDark, 0, 0.06, 0), box(0.5, 0.04, 0.04, C.woodDark, 0, 0.72, 0));
    const helmet = mesh(new THREE.SphereGeometry(0.1, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), look.statue, GOLD_METAL);
    helmet.position.y = 0.88;
    trophy.add(helmet, box(0.03, 0.09, 0.2, '#a8231a', 0, 0.99, 0));
    const shield = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 16), '#3f4f6a');
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, 0.5, 0.05);
    const rim = mesh(new THREE.TorusGeometry(0.17, 0.018, 4, 16), C.gold, GOLD_METAL);
    rim.position.set(0, 0.5, 0.065);
    const gorgon = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 10), C.gold, GOLD_METAL);
    gorgon.rotation.x = Math.PI / 2;
    gorgon.position.set(0, 0.5, 0.072);
    trophy.add(shield, rim, gorgon);
    for (const sx of [-1, 1]) {
      const spear = cyl(0.012, 0.012, 1.0, 5, C.woodDark, 0, 0, -0.04);
      spear.rotation.z = sx * 0.45;
      spear.position.set(sx * 0.1, 0.45, -0.05);
      trophy.add(spear);
    }
    trophy.position.set(0, 0, 2.6);
    g.add(trophy);
  } else if (god === 'zeus') {
    // El águila en lo alto, el rayo sobre la puerta y dos columnas con águilas de oro delante
    const eagle = (k = 1) => {
      const e = new THREE.Group();
      const body = mesh(new THREE.SphereGeometry(0.09, 8, 6), C.gold, GOLD_METAL);
      body.scale.set(0.9, 1.5, 0.9);
      const head = mesh(new THREE.SphereGeometry(0.06, 8, 6), C.gold, GOLD_METAL);
      head.position.set(0, 0.17, 0.03);
      const beak = mesh(new THREE.ConeGeometry(0.022, 0.06, 4), '#e8c35a', GOLD_METAL);
      beak.rotation.x = Math.PI / 2 + 0.5;
      beak.position.set(0, 0.155, 0.09);
      const tail = box(0.1, 0.12, 0.03, C.gold, 0, -0.16, -0.05, GOLD_METAL);
      tail.rotation.x = -0.4;
      e.add(body, head, beak, tail);
      for (const sx of [-1, 1]) {
        // Cada ala, de frente como en los estandartes: el brazo alzado y la punta, aún más arriba,
        // con las plumas largas abiertas en abanico
        const wing = new THREE.Group();
        wing.position.set(sx * 0.06, 0.06, 0);
        wing.rotation.z = sx * 0.5;
        wing.add(box(0.3, 0.15, 0.03, C.gold, sx * 0.15, -0.075, 0, GOLD_METAL));
        const tip = new THREE.Group();
        tip.position.set(sx * 0.29, 0, 0);
        tip.rotation.z = sx * 0.35;
        tip.add(box(0.2, 0.12, 0.025, C.gold, sx * 0.1, -0.08, 0, GOLD_METAL));
        for (let f = 0; f < 4; f++) {
          const feather = box(0.13, 0.03, 0.02, C.gold, sx * 0.24, -0.04 - f * 0.035, 0, GOLD_METAL);
          feather.rotation.z = -sx * (f * 0.18);
          tip.add(feather);
        }
        wing.add(tip);
        e.add(wing);
      }
      e.scale.setScalar(k);
      return e;
    };
    // En la cumbrera: pedestal, el orbe y el águila encima, mirando al frente
    g.add(box(0.32, 0.14, 0.32, C.marble, 0, top - 0.12, 0));
    const orb = mesh(new THREE.SphereGeometry(0.13, 12, 9), '#3f2a6a', GOLD_METAL);
    orb.position.set(0, top + 0.13, 0);
    g.add(orb);
    const big = eagle(1.6);
    big.position.set(0, top + 0.5, 0);
    g.add(big);
    const bolt = new THREE.Group();
    [[0, 0.12, 0.5], [0.06, 0, -0.5], [0, -0.12, 0.5]].forEach(([x, y, r]) => {
      const seg = box(0.05, 0.16, 0.03, C.gold, x, y, 0, GOLD_METAL);
      seg.rotation.z = r;
      bolt.add(seg);
    });
    // (encima de la puerta, en el muro de la naos: los frontones de este templo miran a los lados)
    bolt.position.set(0, base + 1.08, d / 2 - 0.43);
    g.add(bolt);
    for (const x of [-1.5, 1.5]) {
      g.add(column(x, 0, 2.3, 1.0, 0.09), box(0.26, 0.06, 0.26, C.marble, x, 1.0, 2.3));
      const e = eagle(0.75);
      e.position.set(x, 1.22, 2.3);
      e.rotation.y = x > 0 ? -0.4 : 0.4;
      g.add(e);
    }
    // Los robles sagrados de Dodona, detrás
    for (const x of [-1.9, 1.9]) {
      g.add(cyl(0.07, 0.1, 0.5, 6, '#5a4632', x, 0, -0.9));
      const crown = mesh(new THREE.DodecahedronGeometry(0.42), '#4a6a32');
      crown.position.set(x, 0.85, -0.9);
      crown.scale.y = 0.8;
      g.add(crown);
    }
  }
}

function templo(level, { god = null } = {}) {
  const look = GOD_LOOK[god];
  const g = new THREE.Group();
  const base = stylobate(g, 3.6, 2.8, 3, 0, 0, 0.16);
  const w = 2.6;
  const d = 1.9;
  // Naos y columnata (más columnas con el nivel)
  g.add(box(w - 0.9, 1.4, d - 0.8, C.wall, 0, base, -0.05));
  g.add(box(0.4, 0.75, 0.05, C.woodDark, 0, base, d / 2 - 0.44));
  const perSide = Math.min(6, 3 + Math.floor(level / 2));
  for (const z of [-d / 2, d / 2]) colonnade(g, { from: -w / 2, to: w / 2, at: z, n: perSide, y: base, h: 1.4, r: 0.11 });
  for (const x of [-w / 2, w / 2]) g.add(column(x, base, 0, 1.4, 0.11));
  g.add(box(w + 0.3, 0.22, d + 0.3, C.marbleDark, 0, base + 1.4, 0));
  frieze(g, w + 0.3, d + 0.3, base + 1.4, 0.22);
  const gold = level >= 5;
  // Frontones a los lados largos: la cumbrera va a lo ancho, como en los templos griegos
  // (consagrado a un dios, con su color)
  const roof = pedimentRoof(d + 0.3, 0.6, w + 0.4, 0, base + 1.62, 0, look?.roof ?? (gold ? C.gold : C.roofRed), look?.tympanum);
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  // Altar con fuego sagrado delante del templo
  g.add(box(0.5, 0.45, 0.5, C.marble, 0, 0, 1.75));
  const fire = makeFire(0, 0.455, 1.75, 0.517);
  g.add(fire);
  // Estatua del dios desde el nivel 3 (consagrado, del color de su dios)
  const color = look?.statue ?? (gold ? C.gold : C.marble);
  const shine = gold || look ? GOLD_METAL : undefined;
  // (consagrado: en su lugar, dos estatuas del dios con lo que lo distingue)
  if (look) {
    templeOfGod(g, god, base, d, w);
    return g;
  }
  if (level >= 3) g.add(statue(1.55, 1.4, color, 1.0, shine));
  if (level >= 7) g.add(statue(-1.55, 1.4, color, 1.0, shine));
  return g;
}

/**
 * El Coloso de Rodas, a horcajadas sobre dos torres: un pie en cada torre almenada, el brazo derecho
 * en alto con la antorcha y el izquierdo abajo sujetando el manto; corona de rayos, banda cruzada
 * al pecho y paño en la cintura. Se levanta por fases: torres, piernas, cintura, torso y cabeza,
 * brazos. Al nivel 10 luce el bronce verdoso de la pátina, se adorna de oro y enciende la antorcha.
 */
function coloso(level) {
  const g = new THREE.Group();
  const done = level >= 10;
  const skin = done ? '#6fa58a' : '#a8743a';
  const cloth = done ? '#c39a4e' : '#8f6232';
  const trim = done ? C.gold : '#b07c3c';
  const metal = { metalness: 0.5, roughness: 0.42 };
  const stone = '#bfae8c';
  const stoneDark = '#9a8a6c';

  // ── Las dos torres sobre las rocas ──
  const X = 1.22; // mitad de la separación entre las torres
  const TOP = 1.95; // donde apoya los pies
  for (const sx of [-1, 1]) {
    const x = sx * X;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + sx;
      const rock = mesh(new THREE.DodecahedronGeometry(0.28 + (k % 3) * 0.06), k % 2 ? stoneDark : '#8d8070');
      rock.position.set(x + Math.cos(a) * 0.82, 0.12, Math.sin(a) * 0.82);
      rock.scale.y = 0.6;
      g.add(rock);
    }
    if (level >= 1) {
      // Baluarte y muro hacia fuera
      g.add(box(1.45, 0.62, 1.45, stone, x, 0, 0), box(0.75, 0.45, 1.1, stoneDark, x + sx * 0.95, 0, 0));
      for (let k = -1; k <= 1; k++) g.add(box(0.16, 0.14, 0.16, stone, x + sx * 1.2, 0.45, k * 0.38));
    }
    if (level >= 2) {
      // Torre octogonal con cornisa, almenas y ventanas
      g.add(cyl(0.58, 0.62, 1.2, 8, stone, x, 0.62, 0), cyl(0.68, 0.62, 0.13, 8, stoneDark, x, 1.82, 0));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        const merlon = box(0.17, 0.16, 0.12, stone, x + Math.sin(a) * 0.6, 1.95, Math.cos(a) * 0.6);
        merlon.rotation.y = a;
        g.add(merlon);
      }
      for (const [a, y] of [[0, 1.35], [Math.PI / 2, 1.35], [-Math.PI / 2, 1.35], [Math.PI, 1.35], [0.4, 0.95], [-0.4, 0.95]]) {
        const win = box(0.09, 0.2, 0.05, C.dark, x + Math.sin(a) * 0.6, y, Math.cos(a) * 0.6);
        win.rotation.y = a;
        g.add(win);
      }
    }
  }
  // ── La figura (mira hacia el mar, -Z). Se modela con la antorcha en +X y al final se refleja,
  // para que, vista de frente, la lleve en la mano derecha como en Rodas ──
  const fig = new THREE.Group();
  fig.position.y = TOP;
  fig.rotation.y = Math.PI;
  g.add(fig);
  const put = (geo, color, x, y, z, extra = metal) => {
    const m = mesh(geo, color, extra);
    m.position.set(x, y, z);
    fig.add(m);
    return m;
  };
  const up = new THREE.Vector3(0, 1, 0);
  /** Miembro (o palo) de `a` a `b`, más grueso por un extremo, con su articulación redonda al final. */
  const limb = (a, b, r1, r2, color = skin) => {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const dir = to.clone().sub(from);
    const m = put(new THREE.CylinderGeometry(r2, r1, dir.length(), 8), color, 0, 0, 0);
    m.position.copy(from).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(up, dir.normalize());
    put(new THREE.SphereGeometry(Math.max(r1, r2) * 1.02, 8, 6), color, ...b);
    return m;
  };
  /** Paño colgante: una tela fina con pliegues que se abre hacia abajo desde (x, y, z). */
  const drape = (x, y, z, w, h, rz = 0, ry = 0) => {
    const geo = new THREE.BoxGeometry(w, h, 0.07, 3, 6, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getY(i);
      pos.setZ(i, pos.getZ(i) + Math.sin(pos.getX(i) * 9 + v * 3) * 0.05);
      pos.setX(i, pos.getX(i) * (1 + (0.5 - v / h) * 0.35));
    }
    geo.computeVertexNormals();
    const m = put(geo, cloth, x, y - h / 2, z);
    m.rotation.set(0.05, ry, rz);
    return m;
  };

  const footL = [-X, 0.06, 0.05];
  const footR = [X, 0.06, 0.05];
  if (level >= 2) {
    // Pies sobre las torres y las espinillas
    put(new THREE.BoxGeometry(0.26, 0.12, 0.5), skin, footL[0], 0.06, 0.12);
    put(new THREE.BoxGeometry(0.26, 0.12, 0.5), skin, footR[0], 0.06, 0.12);
    limb(footL, [-0.84, 1.2, 0.1], 0.14, 0.2);
    limb(footR, [0.84, 1.2, 0.1], 0.14, 0.2);
  }
  if (level >= 4) {
    // Muslos, cadera y el paño de la cintura (con su vuelo hacia el lado izquierdo)
    limb([-0.84, 1.2, 0.1], [-0.3, 2.35, 0], 0.2, 0.3);
    limb([0.84, 1.2, 0.1], [0.3, 2.35, 0], 0.2, 0.3);
    put(new THREE.SphereGeometry(0.42, 10, 8), skin, 0, 2.42, 0).scale.set(1.15, 0.8, 0.85);
    put(new THREE.CylinderGeometry(0.44, 0.52, 0.42, 10), cloth, 0, 2.38, 0);
    put(new THREE.TorusGeometry(0.43, 0.07, 6, 14), cloth, 0, 2.6, 0).rotation.x = Math.PI / 2;
    drape(-0.38, 2.5, 0.05, 0.5, 1.15, 0.22);
    drape(0.12, 2.45, 0.34, 0.42, 0.5, -0.1);
  }
  if (level >= 6) {
    // Torso: vientre, pecho, hombros, la banda cruzada, cuello y cabeza con su corona de rayos
    put(new THREE.CylinderGeometry(0.4, 0.38, 0.6, 10), skin, 0, 2.95, 0);
    put(new THREE.SphereGeometry(0.5, 12, 9), skin, 0, 3.5, 0).scale.set(1.25, 0.95, 0.75);
    for (const sx of [-1, 1]) {
      put(new THREE.SphereGeometry(0.2, 8, 6), skin, sx * 0.24, 3.55, 0.28).scale.set(1.1, 0.8, 0.5);
      put(new THREE.SphereGeometry(0.22, 8, 6), skin, sx * 0.62, 3.78, 0);
    }
    for (let k = 0; k < 3; k++) for (const sx of [-1, 1]) put(new THREE.SphereGeometry(0.085, 6, 5), skin, sx * 0.1, 2.82 + k * 0.17, 0.33).scale.set(1, 0.8, 0.5);
    const sash = put(new THREE.BoxGeometry(0.15, 1.45, 0.06), trim, 0.02, 3.3, 0.36);
    sash.rotation.z = -0.62;
    put(new THREE.CylinderGeometry(0.14, 0.16, 0.28, 8), skin, 0, 4.02, 0);
    const head = put(new THREE.SphereGeometry(0.27, 10, 8), skin, 0, 4.36, 0.02);
    head.scale.set(0.9, 1.08, 1);
    put(new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 4.4, -0.03).scale.set(0.95, 0.85, 1);
    put(new THREE.BoxGeometry(0.07, 0.12, 0.06), skin, 0, 4.33, 0.28);
    put(new THREE.TorusGeometry(0.26, 0.035, 5, 14), trim, 0, 4.5, 0).rotation.x = Math.PI / 2 - 0.15;
    for (let k = 0; k < 9; k++) {
      // Rayos en abanico por arriba y los lados
      const a = -Math.PI * 0.62 + (k / 8) * Math.PI * 1.24;
      const dir = new THREE.Vector3(Math.sin(a), Math.cos(a) * 0.9 + 0.25, -0.15).normalize();
      const ray = put(new THREE.ConeGeometry(0.05, 0.5, 4), trim, 0, 0, 0);
      ray.position.set(0, 4.52, -0.02).addScaledVector(dir, 0.48);
      ray.quaternion.setFromUnitVectors(up, dir);
    }
  }
  if (level >= 8) {
    // Brazo derecho en alto con la antorcha; el izquierdo abajo, sujetando el manto
    limb([0.62, 3.8, 0], [0.98, 4.62, 0.08], 0.17, 0.13);
    limb([0.98, 4.62, 0.08], [1.06, 5.45, 0.08], 0.13, 0.11);
    put(new THREE.SphereGeometry(0.13, 8, 6), skin, 1.06, 5.52, 0.08);
    put(new THREE.CylinderGeometry(0.06, 0.05, 0.75, 8), trim, 1.06, 5.85, 0.08);
    put(new THREE.CylinderGeometry(0.22, 0.09, 0.26, 10), trim, 1.06, 6.3, 0.08);
    limb([-0.62, 3.75, 0], [-0.86, 3.05, 0.12], 0.17, 0.13);
    limb([-0.86, 3.05, 0.12], [-0.92, 2.35, 0.2], 0.13, 0.11);
    put(new THREE.SphereGeometry(0.12, 8, 6), skin, -0.93, 2.28, 0.21);
    // El manto: por el hombro izquierdo y colgando de la mano hasta casi la torre
    drape(-0.66, 3.9, -0.18, 0.38, 1.0, 0.12, 0.3);
    drape(-0.98, 2.3, 0.12, 0.5, 1.55, 0.1, -0.2);
  }
  if (done) {
    // La antorcha del Coloso arde siempre
    const flame = makeFire(1.06, 6.39, 0.08, 0.713, { night: false });
    fig.add(flame);
  }
  for (const m of fig.children) {
    m.position.x *= -1;
    m.quaternion.set(m.quaternion.x, -m.quaternion.y, -m.quaternion.z, m.quaternion.w);
  }
  if (!done) {
    // Andamio alrededor de la figura mientras la maravilla no esté terminada
    const h = 1.2 + Math.min(level, 9) * 0.6;
    const sx = 0.62;
    const sz = 0.72;
    for (const [x, z] of [[-sx, -sz], [sx, -sz], [-sx, sz], [sx, sz]]) g.add(box(0.09, TOP + h, 0.09, C.woodLight, x, 0.1, z));
    for (let y = TOP + 0.6; y < TOP + h; y += 1.0) {
      g.add(box(2 * sx, 0.07, 0.07, C.woodLight, 0, y, sz), box(2 * sx, 0.07, 0.07, C.woodLight, 0, y, -sz));
      g.add(box(0.07, 0.07, 2 * sz, C.woodLight, sx, y, 0), box(0.07, 0.07, 2 * sz, C.woodLight, -sx, y, 0));
    }
  }
  return g;
}

// ── Vida en la isla ──────────────────────────────────────────────────────────

// ── Gente de la época ────────────────────────────────────────────────────────
// Figuras de unos 0,6 de alto que miran a +Z, con la mano derecha en +X: túnicas,
// togas, vestidos largos, velos, armaduras y lo que llevan en las manos.

const SKIN = ['#e8c39e', '#d9a87e', '#c48a5e', '#f0cfaa'];
/** El bárbaro: piel curtida, melena castaña, pieles claras y oscuras, cuero, paño rojo, hierro y hueso. */
const BARB = { skin: '#c98552', hair: '#4a2c18', fur: '#ddd0b2', furDark: '#4e3220', leather: '#5a3820', red: '#a8321f', iron: '#55575c', wood: '#5a3a22', bone: '#e8dcc0' };
const HAIR = ['#3a2a1e', '#5a3a22', '#2a2420', '#7a5a32', '#a8743a'];
const BRONZE_C = '#c9a24a';
const IRON = '#8a8f96';
const LEATHER = '#7a5230';

/** Brazo colgando del hombro (s = 1 derecho, -1 izquierdo); `pose`: abajo, adelante, arriba o en jarra. */
function arm(g, s, pose, sleeve, skin) {
  const a = new THREE.Group();
  a.position.set(s * 0.1, 0.43, 0);
  a.add(cyl(0.024, 0.026, 0.08, 5, sleeve, 0, -0.08, 0));
  a.add(cyl(0.019, 0.022, 0.13, 5, skin, 0, -0.2, 0));
  const hand = mesh(new THREE.SphereGeometry(0.022, 5, 4), skin);
  hand.position.y = -0.21;
  a.add(hand);
  if (pose === 'abajo') a.rotation.z = s * 0.12;
  if (pose === 'adelante') a.rotation.set(-1.15, 0, s * 0.15);
  if (pose === 'arriba') a.rotation.set(0, 0, s * 2.6);
  if (pose === 'saludo') a.rotation.set(-0.3, 0, s * 2.3);
  if (pose === 'cadera') a.rotation.set(0, 0, s * 0.6);
  g.add(a);
  return a;
}

/**
 * Una persona. Opciones: skin, hair, female, beard, long (vestido largo), color (ropa),
 * top (túnica del torso, si es de otro color), bareArms (sin mangas), skirt (falda de otro color), drape (toga o manto cruzado), veil, shawl, belt, cloak,
 * cuirass, pteruges, greaves, helmet ('corintio' | 'atico' | 'legionario' | 'gorro' | 'panuelo'),
 * crest, arms: [derecho, izquierdo] (poses), tail (cola de pez en vez de piernas: la pone quien la pide).
 */
export function figure(o) {
  const g = new THREE.Group();
  const skin = o.skin ?? SKIN[0];
  const hair = o.hair ?? HAIR[0];
  const top = o.cuirass ? (o.cuirassColor ?? BRONZE_C) : (o.top ?? o.color);
  // Piernas y sandalias (o grebas)
  if (!o.tail) for (const s of [-1, 1]) {
    g.add(cyl(0.022, 0.026, 0.22, 5, o.greaves ? (o.cuirassColor ?? BRONZE_C) : skin, s * 0.04, 0.02, 0));
    g.add(box(0.05, 0.022, 0.085, '#5e3b1c', s * 0.04, 0, 0.012));
  }
  // Ropa: vestido hasta los pies o túnica hasta la rodilla
  if (o.long) g.add(cyl(0.08, 0.118, 0.32, 9, o.skirt ?? o.color, 0, 0.02, 0));
  else if (!o.tail) g.add(cyl(0.074, 0.098, 0.16, 9, o.color, 0, 0.2, 0));
  if (o.pteruges) for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const strip = box(0.035, 0.09, 0.015, o.pteruges, Math.sin(a) * 0.088, 0.17, Math.cos(a) * 0.088);
    strip.rotation.y = a;
    g.add(strip);
  }
  // Torso y hombros
  g.add(cyl(0.068, 0.076, 0.16, 9, top, 0, 0.3, 0));
  g.add(box(0.19, 0.05, 0.09, top, 0, 0.415, 0));
  if (o.belt) g.add(cyl(0.079, 0.079, 0.022, 9, o.belt, 0, 0.32, 0));
  // Toga o manto cruzado del hombro izquierdo a la cadera derecha, y su caída por la izquierda
  if (o.drape) {
    const band = box(0.07, 0.3, 0.16, o.drape, 0, 0, 0);
    band.position.set(0.0, 0.31, 0.0);
    band.rotation.z = -0.6;
    band.scale.set(1, 1, 1);
    g.add(band);
    g.add(box(0.06, 0.34, 0.13, o.drape, -0.09, 0.1, 0));
  }
  if (o.shawl) g.add(box(0.22, 0.07, 0.17, o.shawl, 0, 0.39, 0), box(0.05, 0.2, 0.12, o.shawl, 0.1, 0.2, 0.02));
  // Capa a la espalda
  if (o.cloak) {
    const c = box(0.2, 0.36, 0.025, o.cloak, 0, 0.08, -0.075);
    c.rotation.x = 0.12;
    g.add(c);
  }
  // Brazos
  const [right = 'abajo', left = 'abajo'] = o.arms ?? [];
  const sleeve = o.bareArms ? skin : o.cuirass ? (o.sleeve ?? o.color) : o.color;
  const ra = arm(g, 1, right, sleeve, skin);
  const la = arm(g, -1, left, sleeve, skin);
  // Cuello, cabeza, cara y pelo
  g.add(cyl(0.024, 0.028, 0.05, 5, skin, 0, 0.44, 0));
  const head = mesh(new THREE.SphereGeometry(0.058, 9, 7), skin);
  head.position.y = 0.535;
  g.add(head);
  for (const s of [-1, 1]) g.add(box(0.012, 0.012, 0.01, '#2a2018', s * 0.022, 0.538, 0.054));
  g.add(box(0.012, 0.022, 0.016, skin, 0, 0.52, 0.058));
  if (o.beard) g.add(box(0.075, 0.045, 0.04, hair, 0, 0.485, 0.035));
  if (!o.helmet && !o.veil) {
    const cap = mesh(new THREE.SphereGeometry(0.062, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), hair);
    cap.position.set(0, 0.54, -0.006);
    cap.scale.set(1, 0.9, 1.02);
    g.add(cap);
    if (o.female) {
      const bun = mesh(new THREE.SphereGeometry(0.034, 7, 5), hair);
      bun.position.set(0, 0.565, -0.062);
      g.add(bun);
      if (o.band) g.add(cyl(0.063, 0.063, 0.014, 9, o.band, 0, 0.565, -0.004));
    }
  }
  if (o.veil) {
    const v = mesh(new THREE.SphereGeometry(0.068, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), o.veil);
    v.position.y = 0.535;
    g.add(v, box(0.13, 0.2, 0.03, o.veil, 0, 0.37, -0.058));
  }
  if (o.helmet) {
    const metal = o.helmet === 'corintio' || o.helmet === 'atico' ? BRONZE_C : o.helmet === 'legionario' ? IRON : o.helmet === 'gorro' ? LEATHER : '#b8442f';
    const h = mesh(new THREE.SphereGeometry(0.066, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), metal);
    h.position.y = 0.535;
    g.add(h);
    if (o.helmet === 'corintio') g.add(box(0.03, 0.06, 0.02, metal, -0.045, 0.49, 0.05), box(0.03, 0.06, 0.02, metal, 0.045, 0.49, 0.05));
    if (o.helmet === 'legionario') g.add(box(0.12, 0.04, 0.04, metal, 0, 0.5, -0.05));
    // Ático: visera sobre la frente y carrilleras cortas a los lados, con la cara al aire
    if (o.helmet === 'atico') g.add(box(0.13, 0.014, 0.035, metal, 0, 0.548, 0.045), box(0.018, 0.05, 0.05, metal, -0.06, 0.49, 0.015), box(0.018, 0.05, 0.05, metal, 0.06, 0.49, 0.015));
    if (o.helmet === 'panuelo') g.add(box(0.03, 0.05, 0.04, metal, 0.05, 0.53, -0.05));
    if (o.crest) {
      // Penacho de crin: de delante atrás (griego) o de lado a lado (centurión)
      if (o.helmet === 'corintio' || o.helmet === 'atico') {
        g.add(box(0.022, 0.06, 0.15, o.crest, 0, 0.59, 0));
        g.add(box(0.022, 0.04, 0.06, o.crest, 0, 0.56, -0.09));
      } else g.add(box(0.11, 0.035, 0.018, o.crest, 0, 0.59, 0));
    }
  }
  g.userData.hands = { right: ra, left: la };
  return g;
}

/** Algo en una mano: se pega al final del brazo, siguiendo su postura. */
function inHand(armGroup, obj, y = -0.22) {
  obj.position.y += y;
  armGroup.add(obj);
}

/** Lanza (en la mano derecha, vertical). */
function spear(g, h = 0.95) {
  g.add(cyl(0.011, 0.011, h, 4, C.woodDark, 0.135, 0.0, 0.03));
  g.add(mesh(new THREE.ConeGeometry(0.022, 0.08, 4), '#c9ced6'));
  g.children.at(-1).position.set(0.135, h + 0.04, 0.03);
}

/** Escudo redondo de bronce (aspis) en el brazo izquierdo, con su emblema. */
function aspis(g, color = BRONZE_C, emblem = '#a8231a') {
  const s = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.025, 14), color);
  s.rotation.x = Math.PI / 2;
  s.position.set(-0.12, 0.3, 0.07);
  g.add(s);
  const e = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 8), emblem);
  e.rotation.x = Math.PI / 2;
  e.position.set(-0.12, 0.3, 0.085);
  g.add(e);
}

/** Lanza larga apoyada en el suelo: asta de madera, punta de hoja de bronce y regatón abajo. */
function longSpear(g, h = 0.66) {
  const x = 0.135, z = 0.03;
  g.add(cyl(0.01, 0.012, h, 5, '#7a3f22', x, 0.02, z));
  g.add(cyl(0.014, 0.005, 0.05, 5, BRONZE_C, x, 0, z));
  g.add(cyl(0.015, 0.012, 0.03, 6, BRONZE_C, x, h + 0.005, z), cyl(0.013, 0.013, 0.012, 6, '#a8822e', x, h - 0.02, z));
  const tip = mesh(new THREE.ConeGeometry(0.024, 0.13, 4), BRONZE_C);
  tip.position.set(x, h + 0.1, z);
  tip.scale.set(1, 1, 0.45);
  g.add(tip);
}

/** Escudo redondo de madera con el borde y el umbo de bronce, al costado izquierdo y algo girado. */
function woodShield(g, r = 0.15, x = -0.16, y = 0.29, z = 0.08, turn = -0.45) {
  const sh = new THREE.Group();
  const face = (o, dz) => (o.rotation.x = Math.PI / 2, o.position.z = dz, sh.add(o), o);
  face(mesh(new THREE.CylinderGeometry(r, r, 0.024, 18), '#a5603a'), 0);
  // Tablas de la madera
  for (const dx of [-r * 0.4, 0, r * 0.4]) sh.add(box(0.006, Math.sqrt(r * r - dx * dx) * 1.9, 0.004, '#8a4a28', dx, -Math.sqrt(r * r - dx * dx) * 0.95, 0.013));
  const rim = mesh(new THREE.TorusGeometry(r, 0.016, 5, 22), BRONZE_C);
  rim.position.z = 0.012;
  sh.add(rim);
  face(mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.012, 12), '#a8822e'), 0.016);
  face(mesh(new THREE.SphereGeometry(r * 0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), BRONZE_C), 0.02);
  sh.position.set(x, y, z);
  sh.rotation.y = turn;
  g.add(sh);
}

const VILLAGERS = [
  // Ciudadano con toga blanca sobre túnica anaranjada, saludando
  { color: '#d9822b', drape: '#f6f1e7', arms: ['saludo', 'abajo'], hair: HAIR[1] },
  // Mujer de amarillo y verde con velo claro
  { female: true, long: true, color: '#e8c547', skirt: '#4f8f4a', belt: '#3f6fa8', veil: '#f6f1e7', arms: ['cadera', 'abajo'] },
  // Guerrero con coraza, faldellín de cuero, capa roja y lanza
  { color: '#8a4a2a', cuirass: true, pteruges: LEATHER, cloak: '#b8442f', beard: true, hair: HAIR[3], arms: ['abajo', 'abajo'], extra: (g) => spear(g) },
  // Mujer de rojo con velo blanco y una jarra
  { female: true, long: true, color: '#c4552d', skirt: '#e3b23c', veil: '#f6f1e7', arms: ['adelante', 'abajo'], extra: (g) => inHand(g.userData.hands.right, amphora(0, -0.12, 0, '#c2703f', 0.3)) },
  // Guardia con casco de penacho y escudo redondo
  { color: '#a8231a', cuirass: true, pteruges: LEATHER, greaves: true, helmet: 'corintio', crest: '#a8231a', arms: ['abajo', 'adelante'], extra: (g) => (spear(g), aspis(g)) },
  // Aguadora de blanco con el ánfora al hombro
  { female: true, long: true, color: '#f6f1e7', belt: '#c9a24a', band: '#3f6fa8', hair: HAIR[4], arms: ['abajo', 'arriba'], extra: (g) => {
    const a = amphora(-0.12, 0.44, -0.02, '#b9643a', 0.45);
    a.rotation.z = 0.5;
    g.add(a);
  } },
  // Mujer de azul con chal anaranjado y pañuelo verde
  { female: true, long: true, color: '#3f7fc0', shawl: '#e08a3a', veil: '#4f8f4a', arms: ['adelante', 'adelante'] },
  // Erudito con toga blanca y un pergamino
  { color: '#ece4d4', long: true, drape: '#f6f1e7', beard: true, hair: HAIR[2], arms: ['adelante', 'abajo'], extra: (g) => {
    const scroll = cyl(0.016, 0.016, 0.11, 6, '#efe2c4', 0, 0, 0);
    scroll.rotation.z = Math.PI / 2;
    inHand(g.userData.hands.right, scroll, -0.23);
  } },
  // Sirvienta de gris con ribete verde y una bandeja con copas
  { female: true, long: true, color: '#9c9a94', belt: '#4f8f4a', band: '#4f8f4a', hair: HAIR[1], arms: ['adelante', 'adelante'], extra: (g) => {
    g.add(cyl(0.09, 0.09, 0.012, 10, BRONZE_C, 0, 0.36, 0.16));
    g.add(cyl(0.015, 0.012, 0.04, 6, C.gold, 0.03, 0.372, 0.16), cyl(0.015, 0.012, 0.04, 6, C.gold, -0.03, 0.372, 0.17));
  } },
];

/** Vecino de la ciudad (cada `i` es una persona distinta, con su ropa y lo que lleva). */
export function createVillager(i) {
  const kind = VILLAGERS[i % VILLAGERS.length];
  const g = figure({ ...kind, skin: SKIN[i % SKIN.length], hair: kind.hair ?? HAIR[(i * 3) % HAIR.length] });
  kind.extra?.(g);
  // Una sola pieza por persona (son muchas) y del tamaño de las puertas de la ciudad
  bakeStatic(g);
  g.traverse((m) => (m.castShadow = false));
  g.scale.setScalar(0.75);
  return g;
}

/**
 * Gaviota patiamarilla: cuerpo blanco ahusado, lomo y alas gris perla con las puntas negras y su
 * lunar blanco, pico amarillo y cola en abanico. Mira hacia +Z. Cada ala (userData.side) gira en el
 * hombro y su mitad de fuera (userData.outer) en el codo, para que el aleteo se doble.
 */
export function createGull() {
  const g = new THREE.Group();
  const white = mat('#f6f6f3');
  const grey = mat('#b9c0c7');
  const black = mat('#2a2a2a');
  const part = (geo, material, x, y, z) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  part(new THREE.SphereGeometry(0.1, 9, 7), white, 0, 0, 0).scale.set(0.95, 0.85, 2.5);
  // Lomo gris entre las alas
  part(new THREE.SphereGeometry(0.08, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), grey, 0, 0.03, -0.02).scale.set(1, 0.6, 2.2);
  part(new THREE.SphereGeometry(0.075, 8, 6), white, 0, 0.06, 0.27);
  const beak = part(new THREE.ConeGeometry(0.022, 0.11, 6), mat('#f2c230'), 0, 0.045, 0.37);
  beak.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) part(new THREE.SphereGeometry(0.012, 5, 4), black, s * 0.05, 0.08, 0.31);
  // Cola en abanico, blanca
  const tail = part(new THREE.ConeGeometry(0.1, 0.2, 4), white, 0, 0.01, -0.3);
  tail.rotation.x = -Math.PI / 2;
  tail.scale.set(1, 1, 0.25);
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(s * 0.07, 0.03, 0.02);
    // Mitad de dentro: ancha, gris con el borde de ataque blanco
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.025, 0.24), grey);
    inner.position.x = s * 0.22;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.027, 0.04), white);
    edge.position.set(s * 0.22, 0, 0.11);
    wing.add(inner, edge);
    // Mitad de fuera: más estrecha y echada hacia atrás, con la punta negra
    const outer = new THREE.Group();
    outer.position.x = s * 0.44;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.022, 0.18), grey);
    hand.position.set(s * 0.17, 0, -0.03);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.024, 0.13), black);
    tip.position.set(s * 0.4, 0, -0.07);
    const spot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.026, 0.05), white);
    spot.position.set(s * 0.44, 0, -0.07);
    outer.add(hand, tip, spot);
    outer.rotation.y = s * 0.28;
    // Cada pieza que se mueve, fundida en una sola malla (de 17 a 5 por gaviota)
    bakeStatic(outer);
    outer.userData.rig = true;
    wing.add(outer);
    bakeStatic(wing);
    wing.userData.rig = true;
    wing.userData.side = s;
    wing.userData.outer = outer;
    g.add(wing);
  }
  bakeStatic(g);
  // Vuelan alto: su sombra apenas se ve
  g.traverse((m) => (m.castShadow = false));
  return g;
}

/** Material de las ventanas: la escena las enciende al anochecer. */
export const WINDOW_GLOW = { emissive: '#ffb347', emissiveIntensity: 0 };

export function windowMaterial() {
  return mat(C.dark, WINDOW_GLOW);
}

export function wallHeight(level) {
  return 1.0 + Math.min(level, 10) * 0.12;
}

// ── Muralla ──────────────────────────────────────────────────────────────────

const WALL_BASE = '#b9ad93';
const WALL_CAP = '#e6dcc4';
const WALL_MERLON = '#d8cdb3';
const WALL_BLUE = '#2a56a8';

/**
 * Un tramo recto de la muralla (a lo largo de X, con la cara de fuera hacia +Z): zócalo, grandes
 * sillares por las dos caras, albardilla y, desde el nivel 2, almenas seguidas con su adarve.
 */
export function wallSegment(len, h, level) {
  const g = new THREE.Group();
  g.add(box(len, 0.32, 0.85, WALL_BASE, 0, 0, 0.05));
  g.add(box(len, h, 0.6, C.stone, 0, 0, 0));
  for (const out of [1, -1]) ashlarFace(g, { x: 0, z: out * 0.3, len, y0: 0.32, y1: h - 0.02, out, course: 0.3, block: 0.62 });
  g.add(box(len + 0.02, 0.08, 0.72, WALL_CAP, 0, h, 0));
  if (level >= 2) {
    // Almenas por fuera y un pretil bajo por dentro: el adarve por donde corren los defensores
    for (const k of [-1, 0, 1]) g.add(box(0.24, 0.36, 0.18, WALL_MERLON, (k * len) / 3, h + 0.08, 0.27));
    g.add(box(len, 0.18, 0.1, WALL_MERLON, 0, h + 0.08, -0.29));
  }
  return g;
}

/** La lechuza de oro de los estandartes, de cara a +Z (unos 0,3 de alto). */
function owl(g, x, y, z, s = 1) {
  const gold = { metalness: 0.45, roughness: 0.4 };
  const body = mesh(new THREE.SphereGeometry(0.1 * s, 8, 6), C.gold, gold);
  body.scale.set(0.85, 1.25, 0.25);
  body.position.set(x, y, z);
  g.add(body);
  const head = mesh(new THREE.SphereGeometry(0.075 * s, 8, 6), C.gold, gold);
  head.scale.set(1.1, 0.9, 0.25);
  head.position.set(x, y + 0.15 * s, z);
  g.add(head);
  for (const k of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.03 * s, 0.07 * s, 4), C.gold, gold);
    ear.position.set(x + k * 0.05 * s, y + 0.23 * s, z);
    g.add(ear);
    g.add(box(0.03 * s, 0.03 * s, 0.01, '#3a2a10', x + k * 0.035 * s, y + 0.14 * s, z + 0.02));
  }
}

/** Estandarte azul colgado de una pared que mira a `dir` (±Z), con ribetes de oro. */
function hangingBanner(g, x, top, z, w, hgt, dir = 1) {
  g.add(cyl(0.02, 0.02, w + 0.14, 5, C.gold, x, top - (w + 0.14) / 2, z + dir * 0.06).rotateZ(Math.PI / 2));
  g.add(box(w, hgt, 0.03, WALL_BLUE, x, top - hgt, z + dir * 0.04));
  for (const y of [top - hgt + 0.02, top - 0.08]) g.add(box(w, 0.04, 0.035, C.gold, x, y, z + dir * 0.045, { metalness: 0.45, roughness: 0.4 }));
  for (const k of [-1, 1]) g.add(box(0.03, hgt - 0.1, 0.035, C.gold, x + (k * (w - 0.03)) / 2, top - hgt + 0.05, z + dir * 0.045, { metalness: 0.45, roughness: 0.4 }));
}

/**
 * Torre cuadrada de la muralla, alta y adelantada hacia fuera (+Z): zócalo, grandes sillares,
 * una imposta, saeteras y la corona de almenas; desde el nivel 4, un estandarte azul colgado.
 */
export function wallTower(h, level) {
  const g = new THREE.Group();
  const W = 1.7;
  const H = h + 1.7;
  const oz = 0.35;
  g.add(box(W + 0.3, 0.45, W + 0.3, WALL_BASE, 0, 0, oz));
  g.add(box(W, H, W, C.stone, 0, 0, oz));
  for (const out of [1, -1]) {
    ashlarFace(g, { x: 0, z: oz + (out * W) / 2, len: W, y0: 0.45, y1: H - 0.02, out, course: 0.3, block: 0.56 });
    ashlarFace(g, { x: (out * W) / 2, z: oz, len: W, y0: 0.45, y1: H - 0.02, alongZ: true, out, course: 0.3, block: 0.56 });
  }
  g.add(box(W + 0.08, 0.08, W + 0.08, WALL_CAP, 0, H * 0.62, oz));
  // Saeteras por fuera y a los lados (una fila más desde el nivel 6)
  for (const y of level >= 6 ? [H * 0.78, H * 0.38] : [H * 0.78]) {
    g.add(box(0.09, 0.42, 0.05, C.dark, 0, y, oz + W / 2 + 0.03));
    for (const s of [-1, 1]) g.add(box(0.05, 0.42, 0.09, C.dark, s * (W / 2 + 0.03), y, oz));
  }
  // Cornisa y almenas en las esquinas y en medio de cada lado
  g.add(box(W + 0.22, 0.18, W + 0.22, WALL_CAP, 0, H, oz));
  for (const [dx, dz] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
    g.add(box(0.34, 0.42, 0.34, WALL_MERLON, dx * (W / 2 - 0.08), H + 0.18, oz + dz * (W / 2 - 0.08)));
  }
  if (level >= 4) hangingBanner(g, 0, H * 0.6 - 0.12, oz + W / 2, 0.7, 1.35);
  return g;
}

/** Antorcha en una ménsula de hierro, pegada a una pared que mira hacia `dir` (±Z). */
function wallTorch(g, x, y, z, dir = 1) {
  g.add(box(0.06, 0.06, 0.22, '#3a3632', x, y, z + dir * 0.11));
  g.add(cyl(0.05, 0.035, 0.12, 6, '#5e3b1c', x, y + 0.04, z + dir * 0.22));
  const fire = makeFire(x, y + 0.16, z + dir * 0.22, 0.23);
  g.add(fire);
}

function muralla(level) {
  // La puerta principal (tan ancha como la avenida: pasan los carros y la gente por las aceras):
  // dos torres cuadradas de sillares con almenas, saeteras y estandartes azules, y
  // entre ellas el pórtico de mármol con su frontón azul y los portones abiertos hacia la ciudad.
  // Fuera queda hacia -Z. El resto del muro lo dibuja la escena (wallSegment, wallTower).
  const g = new THREE.Group();
  const h = wallHeight(level);
  const H = h + 2.0;
  const tw = 1.7;
  const X = 2.5;
  const inner = X - tw / 2;
  for (const s of [-1, 1]) {
    const x = s * X;
    g.add(box(tw + 0.3, 0.45, tw + 0.3, WALL_BASE, x, 0, 0));
    g.add(box(tw, H, tw, C.stone, x, 0, 0));
    for (const out of [1, -1]) {
      ashlarFace(g, { x, z: (out * tw) / 2, len: tw, y0: 0.45, y1: H - 0.02, out, course: 0.3, block: 0.56 });
      ashlarFace(g, { x: x + (out * tw) / 2, z: 0, len: tw, y0: 0.45, y1: H - 0.02, alongZ: true, out, course: 0.3, block: 0.56 });
      g.add(box(0.09, 0.44, 0.05, C.dark, x, H * 0.8, out * (tw / 2 + 0.035)));
    }
    g.add(box(tw + 0.08, 0.08, tw + 0.08, WALL_CAP, x, H * 0.62, 0));
    g.add(box(tw + 0.22, 0.18, tw + 0.22, WALL_CAP, x, H, 0));
    for (const [dx, dz] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
      g.add(box(0.34, 0.42, 0.34, WALL_MERLON, x + dx * (tw / 2 - 0.08), H + 0.18, dz * (tw / 2 - 0.08)));
    }
    // Estandartes azules por fuera
    if (level >= 2) hangingBanner(g, x, H * 0.6 - 0.12, -tw / 2, 0.75, 1.5, -1);
  }
  // El muro de la puerta, con el hueco del pórtico (un solo bloque extruido)
  const r = inner - 0.25;
  const doorH = Math.max(1.7, h + 0.35);
  const top = H - 0.35;
  const shape = new THREE.Shape();
  shape.moveTo(-inner, 0);
  shape.lineTo(-inner, top);
  shape.lineTo(inner, top);
  shape.lineTo(inner, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, doorH);
  shape.lineTo(-r, doorH);
  shape.lineTo(-r, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.9, bevelEnabled: false });
  geo.translate(0, 0, -0.45);
  g.add(mesh(geo, C.stone));
  for (const out of [1, -1]) ashlarFace(g, { x: 0, z: out * 0.45, len: 2 * inner, y0: doorH + 0.75, y1: top - 0.02, out, course: 0.3, block: 0.56 });
  g.add(box(2 * inner, 0.16, 1.05, WALL_CAP, 0, top, 0));
  for (let k = 0; k < 5; k++) for (const out of [1, -1]) g.add(box(0.26, 0.38, 0.18, WALL_MERLON, -inner + 0.3 + k * ((2 * inner - 0.6) / 4), top + 0.16, out * 0.45));
  // El pórtico por fuera: jambas de mármol, dintel y frontón con el tímpano azul
  const fz = -0.45;
  for (const s of [-1, 1]) g.add(box(0.26, doorH, 0.16, C.marble, s * (r + 0.13), 0, fz - 0.06));
  g.add(box(2 * r + 0.6, 0.22, 0.2, C.marble, 0, doorH, fz - 0.08));
  g.add(box(2 * r + 0.7, 0.08, 0.24, C.marbleDark, 0, doorH + 0.22, fz - 0.09));
  g.add(gableRoof(2 * r + 0.7, 0.5, 0.16, C.marble, 0, doorH + 0.3, fz - 0.09));
  g.add(gableRoof(2 * r + 0.1, 0.3, 0.03, WALL_BLUE, 0, doorH + 0.36, fz - 0.18));
  owl(g, 0, doorH + 0.43, fz - 0.2, 0.7);
  // Portones de madera abiertos hacia dentro (+Z, la ciudad), con sus bandas de hierro
  for (const s of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(s * r, 0, 0.42);
    hinge.add(box(r, doorH - 0.05, 0.08, '#7a4e26', (-s * r) / 2, 0, 0));
    for (const y of [0.2, doorH * 0.5, doorH - 0.25]) hinge.add(box(r, 0.06, 0.1, '#3a3632', (-s * r) / 2, y, 0));
    hinge.rotation.y = s * 1.25;
    g.add(hinge);
  }
  // Antorchas a los lados del pórtico, por fuera
  if (level >= 3) for (const s of [-1, 1]) wallTorch(g, s * (inner + 0.4), doorH * 0.7, -tw / 2, -1);
  return g;
}

function emptyPlot(id) {
  const g = new THREE.Group();
  if (id === 'puerto') {
    // Unas estacas en la orilla
    for (let i = 0; i < 3; i++) g.add(cyl(0.08, 0.08, 1.0, 6, C.woodDark, -0.5 + i * 0.5, -0.6, -1.2 - i * 0.4));
    g.add(box(0.08, 0.9, 0.08, C.wood, 1.2, 0, 0.4));
    g.add(box(0.7, 0.4, 0.06, C.woodLight, 1.2, 0.65, 0.42));
    return g;
  }
  const s = id === 'muralla' ? 0.9 : 1.5;
  for (const [x, z] of [[-s, -s], [s, -s], [-s, s], [s, s]]) g.add(box(0.1, 0.6, 0.1, C.wood, x, 0, z));
  for (const [x, z, w, d] of [[0, -s, 2 * s, 0.03], [0, s, 2 * s, 0.03], [-s, 0, 0.03, 2 * s], [s, 0, 0.03, 2 * s]]) {
    g.add(box(w, 0.03, d, '#e9dcc0', x, 0.45, z));
  }
  g.add(box(0.08, 0.9, 0.08, C.wood, s * 0.6, 0, s + 0.4));
  g.add(box(0.7, 0.4, 0.06, C.woodLight, s * 0.6, 0.65, s + 0.42));
  return g;
}


// ── Edificios de la segunda ampliación ───────────────────────────────────────

export function smokeColumn(x, y, z, phase = 0) {
  const smoke = new THREE.Group();
  smoke.position.set(x, y, z);
  for (let k = 0; k < 3; k++) {
    const puff = mesh(new THREE.IcosahedronGeometry(0.16 + k * 0.05, 0), '#a8a8a8', { transparent: true, opacity: 0.65 });
    puff.castShadow = false;
    puff.position.set(k * 0.1, k * 0.3, 0);
    smoke.add(puff);
  }
  smoke.userData.smoke = { phase };
  return smoke;
}

function lantern(x, y, z) {
  const g = new THREE.Group();
  g.add(box(0.14, 0.18, 0.14, C.dark, x, y, z));
  g.add(box(0.1, 0.12, 0.1, '#ffd27a', x, y + 0.03, z, WINDOW_GLOW));
  return g;
}

function taberna(level) {
  // Casa de comidas mediterránea: dos plantas encaladas, contraventanas azules y una pérgola con parra
  const g = new THREE.Group();
  g.add(box(3.2, 0.15, 2.6, C.marbleDark, 0, 0, -0.3));
  g.add(box(2.4, 1.1, 1.6, C.wall, 0, 0.15, -0.7));
  g.add(box(1.7, 0.85, 1.4, '#f3dcb0', -0.3, 1.25, -0.8));
  g.add(tiledHip(1.95, 1.65, 0.45, -0.3, 2.1, -0.8));
  // Azotea con barandilla a la derecha
  g.add(box(0.7, 0.2, 1.5, C.wall, 0.85, 1.25, -0.7));
  // Puerta, ventanas con contraventanas azules
  g.add(box(0.55, 0.8, 0.05, C.woodDark, 0.3, 0.15, 0.11));
  for (const x of [-0.7]) {
    g.add(box(0.34, 0.36, 0.05, C.dark, x, 0.5, 0.11, WINDOW_GLOW));
    for (const s of [-1, 1]) g.add(box(0.13, 0.38, 0.04, C.roofBlue, x + s * 0.25, 0.49, 0.13));
  }
  for (const x of [-0.65, 0.05]) {
    g.add(box(0.3, 0.32, 0.05, C.dark, x, 1.5, -0.08, WINDOW_GLOW));
    for (const s of [-1, 1]) g.add(box(0.11, 0.34, 0.04, C.roofBlue, x + s * 0.21, 1.49, -0.06));
  }
  // Chimenea humeante
  g.add(box(0.3, 0.6, 0.3, C.wall, -0.9, 2.1, -1.2));
  g.add(smokeColumn(-0.9, 2.85, -1.2, 0.8));
  // Letrero colgante con una jarra
  g.add(box(0.06, 0.06, 0.6, C.woodDark, -1.2, 1.15, 0.35));
  const sign = box(0.5, 0.36, 0.04, C.woodLight, 0, 0, 0);
  sign.position.set(-1.2, 0.72, 0.6);
  sign.userData.wave = true;
  g.add(sign);
  g.add(box(0.16, 0.2, 0.05, C.gold, -1.2, 0.8, 0.63));
  // Terraza bajo la parra: mesas y bancos (más con el nivel)
  g.add(pergola(2.6, 1.1, 1.35, 0, 1.25));
  const tables = Math.min(3, 1 + Math.floor(level / 3));
  for (let i = 0; i < tables; i++) {
    const x = -0.9 + i * 0.9;
    g.add(cyl(0.26, 0.26, 0.05, 8, C.marble, x, 0.42, 1.25), cyl(0.05, 0.05, 0.42, 5, C.marbleDark, x, 0, 1.25));
    for (const bz of [1.65, 0.85]) {
      g.add(box(0.55, 0.06, 0.16, C.wood, x, 0.25, bz));
      for (const lx of [-0.22, 0.22]) g.add(box(0.05, 0.25, 0.12, C.woodDark, x + lx, 0, bz));
    }
    g.add(cyl(0.05, 0.04, 0.14, 6, '#b9643a', x + 0.08, 0.47, 1.25));
  }
  // Ánforas de vino
  const jars = Math.min(6, 2 + level);
  for (let i = 0; i < jars; i++) g.add(amphora(1.4 + (i % 2) * 0.22, 0, -1.3 + Math.floor(i / 2) * 0.32, i % 3 ? '#b9643a' : '#a5542f'));
  g.add(lantern(-0.25, 0.75, 0.17), lantern(0.75, 0.75, 0.17));
  return g;
}

/** Mesa de trabajo de madera (a lo largo de X) con sus patas. */
function workbench(g, x, z, w = 0.9, d = 0.4, rot = 0) {
  const t = new THREE.Group();
  t.add(box(w, 0.06, d, '#8b5a2b', 0, 0.42, 0));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) t.add(box(0.06, 0.42, 0.06, '#5e3b1c', sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06)));
  t.add(box(w - 0.14, 0.04, 0.04, '#5e3b1c', 0, 0.14, 0));
  t.position.set(x, 0, z);
  t.rotation.y = rot;
  g.add(t);
  return t;
}

/** Escudo redondo de bronce apoyado (de cara a `rot`), con su borde y el umbo. */
function leaningShield(g, x, z, rot = 0, r = 0.26, color = '#b08d57') {
  const s = new THREE.Group();
  const disc = cyl(r, r, 0.04, 16, color, 0, 0, 0, { metalness: 0.5, roughness: 0.45 });
  disc.rotation.x = Math.PI / 2;
  s.add(disc);
  const rim = mesh(new THREE.TorusGeometry(r, 0.02, 4, 18), '#d9b45a', { metalness: 0.5, roughness: 0.4 });
  rim.position.z = 0.02;
  s.add(rim);
  const boss = mesh(new THREE.SphereGeometry(r * 0.25, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#d9b45a', { metalness: 0.5, roughness: 0.4 });
  boss.rotation.x = Math.PI / 2;
  boss.position.z = 0.02;
  s.add(boss);
  s.position.set(x, r + 0.02, z);
  s.rotation.set(-0.22, rot, 0, 'YXZ');
  g.add(s);
}

/** Lanzas de pie en su armero, a lo largo de X. */
function spearRack(g, x, z, n = 6, rot = 0) {
  const r = new THREE.Group();
  const w = n * 0.13;
  r.add(box(w + 0.1, 0.05, 0.08, '#6b4524', 0, 0.55, 0), box(w + 0.1, 0.05, 0.12, '#6b4524', 0, 0.02, 0));
  for (const sx of [-1, 1]) r.add(box(0.05, 0.6, 0.05, '#5e3b1c', (sx * (w + 0.05)) / 2, 0, 0));
  for (let i = 0; i < n; i++) {
    const u = -w / 2 + (i + 0.5) * (w / n);
    r.add(cyl(0.012, 0.012, 1.25, 4, '#6b4524', u, 0.04, 0));
    const tip = mesh(new THREE.ConeGeometry(0.03, 0.12, 4), '#c9a24a', { metalness: 0.5, roughness: 0.4 });
    tip.position.set(u, 1.35, 0);
    r.add(tip);
  }
  r.position.set(x, 0, z);
  r.rotation.y = rot;
  g.add(r);
}

/**
 * La forja: un taller de bronce al aire libre, entre muros bajos de sillares y un muro alto con la
 * greca azul y sus estantes de vasijas. En medio, la fragua redonda de piedra (arde de noche) y el
 * yunque donde el herrero golpea y saltan chispas; a la derecha, un pórtico de columnas con bandas
 * azules y tejado de teja sobre la mesa del armero; a la izquierda, un toldo de lona sobre otra mesa.
 * Lanzas, escudos de bronce, cajas de lingotes y el estandarte azul crecen con el nivel. +Z, la entrada.
 */
function forja(level) {
  const g = new THREE.Group();
  const BLUE = '#2a56a8';
  const bronze = { metalness: 0.5, roughness: 0.45 };
  const tunic = '#e8e2d0';
  // Suelo de losas dentro del taller
  const FLAGS = ['#e6dabd', '#d9cba9', '#ece2ca', '#d2c39f'];
  for (let i = 0; i < 10; i++) for (let j = 0; j < 9; j++) g.add(box(0.4, 0.04, 0.4, FLAGS[(i * 7 + j * 3 + ((i * j) % 5)) % 4], -1.89 + i * 0.42, 0, -1.68 + j * 0.42));
  // Muros bajos de sillares: a la izquierda, detrás y un tramo delante (la entrada queda abierta)
  const wall = (x, z, len, alongZ) => {
    const w = alongZ ? box(0.26, 0.55, len, C.stone, x, 0, z) : box(len, 0.55, 0.26, C.stone, x, 0, z);
    g.add(w, alongZ ? box(0.32, 0.06, len + 0.06, '#e6dcc4', x, 0.55, z) : box(len + 0.06, 0.06, 0.32, '#e6dcc4', x, 0.55, z));
    for (const out of [1, -1]) ashlarFace(g, alongZ ? { x: x + out * 0.13, z, len, y0: 0, y1: 0.53, alongZ: true, out, course: 0.18, block: 0.4 } : { x, z: z + out * 0.13, len, y0: 0, y1: 0.53, out, course: 0.18, block: 0.4 });
  };
  wall(-2.05, -0.25, 3.4, true);
  wall(-0.85, -1.95, 2.4, false);
  wall(-1.5, 1.6, 1.1, false);
  // El muro alto del fondo, con la greca azul, su cornisa y los estantes de vasijas de bronce
  g.add(box(1.8, 1.9, 0.6, C.stone, -0.7, 0, -1.72));
  ashlarFace(g, { x: -0.7, z: -1.42, len: 1.8, y0: 0, y1: 1.55, out: 1, course: 0.24, block: 0.46 });
  greekKey(g, 1.84, 0.64, 1.55, 0.22, -0.7, -1.72, BLUE, '#e8c25a');
  g.add(box(1.96, 0.1, 0.76, '#e6dcc4', -0.7, 1.77, -1.72));
  if (level >= 3) {
    for (const y of [0.55, 0.95]) {
      g.add(box(1.0, 0.04, 0.22, '#8b5a2b', -1.05, y, -1.3));
      for (let k = 0; k < 4; k++) g.add(amphora(-1.4 + k * 0.23, y + 0.04, -1.3, ['#b08d57', '#c9a24a', '#a8743a'][k % 3], 0.5));
    }
    for (const x of [-1.55, -0.55]) g.add(box(0.05, 1.0, 0.22, '#5e3b1c', x, 0, -1.3));
  }
  // La fragua: un horno redondo de piedra, hueco, con un montón de brasas al rojo y el fuego en
  // medio (este arde siempre: es un taller), su boca encendida delante y el humo
  const fx = -0.35;
  const fz = -0.55;
  const fh = 0.55;
  g.add(cyl(0.58, 0.64, fh, 18, C.stone, fx, 0, fz));
  for (const y of [0.18, 0.36]) g.add(cyl(0.645 - y * 0.08, 0.645 - y * 0.08, 0.03, 18, '#bdb197', fx, y, fz));
  const rim = mesh(new THREE.TorusGeometry(0.52, 0.08, 6, 20), '#e6dcc4');
  rim.rotation.x = Math.PI / 2;
  rim.position.set(fx, fh, fz);
  g.add(rim);
  // Un lecho de carbón negro alrededor del fuego y, en el centro, las brasas al rojo
  g.add(cyl(0.47, 0.47, 0.03, 18, '#141210', fx, fh, fz));
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + (k % 2) * 0.2;
    const d = 0.26 + (k % 3) * 0.06;
    const c = mesh(new THREE.DodecahedronGeometry(0.06 + (k % 2) * 0.02), k % 3 ? '#1b1816' : '#2a2522');
    c.position.set(fx + Math.cos(a) * d, fh + 0.04, fz + Math.sin(a) * d);
    c.rotation.set(k, k * 2, 0);
    g.add(c);
  }
  const ember = { emissive: '#ff4a00', emissiveIntensity: 1.5 };
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const d = k % 3 === 0 ? 0 : 0.12;
    const c = mesh(new THREE.DodecahedronGeometry(0.07 + (k % 3) * 0.015), k % 2 ? '#ff7a1a' : '#ffae3a', ember);
    c.position.set(fx + Math.cos(a) * d, fh + 0.05 + (d ? 0 : 0.03), fz + Math.sin(a) * d);
    c.castShadow = false;
    g.add(c);
  }
  g.add(makeFire(fx, fh + 0.03, fz, 0.62, { night: false }));
  // La boca del horno, al rojo, hacia la entrada
  g.add(box(0.34, 0.24, 0.06, '#3a2a1e', fx, 0.08, fz + 0.6), box(0.24, 0.16, 0.03, '#ff7a1a', fx, 0.1, fz + 0.62, ember));
  g.add(smokeColumn(fx, 1.3, fz, 1.9));
  g.add(worker('pico', fx + 0.45, fz + 0.55, fx, fz, { color: tunic, speed: 3, base: 0.6, amp: 0.25 }));
  // El yunque sobre su piedra, el herrero y las chispas
  const ax = 0.15;
  const az = 0.55;
  g.add(box(0.36, 0.32, 0.32, C.stoneDark, ax, 0, az));
  g.add(box(0.5, 0.12, 0.22, '#4a4f57', ax, 0.32, az, { metalness: 0.5, roughness: 0.4 }));
  g.add(box(0.2, 0.08, 0.16, '#4a4f57', ax + 0.3, 0.36, az, { metalness: 0.5, roughness: 0.4 }));
  g.add(worker('martillo', ax - 0.45, az + 0.2, ax, az, { color: tunic, speed: 7, base: 0.95, amp: 0.45 }));
  g.add(sparks(ax, 0.48, az, 7));
  // El pórtico de la derecha: cuatro columnas con bandas azules, la greca y el tejado de teja
  const px0 = 0.85;
  const px1 = 2.0;
  const pz0 = -1.6;
  const pz1 = 0.75;
  const ch = 1.5;
  for (const x of [px0, px1]) {
    for (const z of [pz0, pz1]) {
      g.add(column(x, 0.04, z, ch, 0.1, '#efe6d2'));
      for (const y of [0.35, ch - 0.25]) g.add(cyl(0.105, 0.105, 0.08, 12, BLUE, x, y, z));
    }
  }
  const pcx = (px0 + px1) / 2;
  const pcz = (pz0 + pz1) / 2;
  g.add(box(px1 - px0 + 0.3, 0.14, pz1 - pz0 + 0.3, '#e6dcc4', pcx, ch + 0.04, pcz));
  greekKey(g, px1 - px0 + 0.26, pz1 - pz0 + 0.26, ch + 0.18, 0.18, pcx, pcz, BLUE, '#e8c25a');
  g.add(tiledGable(px1 - px0 + 0.6, 0.55, pz1 - pz0 + 0.6, pcx, ch + 0.36, pcz));
  // Bajo el pórtico, la mesa del armero con piezas de bronce, y lanzas en la pared del fondo
  workbench(g, pcx, pz0 + 1.0, 0.95, 0.42, Math.PI / 2);
  for (let k = 0; k < 4; k++) g.add(box(0.14, 0.05, 0.08, '#c9a24a', pcx - 0.05, 0.48, pz0 + 0.7 + k * 0.17, bronze));
  g.add(worker('martillo', pcx + 0.42, pz0 + 1.0, pcx, pz0 + 1.0, { color: tunic, speed: 5, base: 0.75, amp: 0.3, phase: 1.3 }));
  spearRack(g, pcx, pz0 + 0.12, Math.min(8, 4 + level));
  // A la izquierda, el toldo de lona sobre otra mesa con un herrero
  if (level >= 2) {
    const tx = -1.4;
    const tz = 0.4;
    for (const [x, z, h] of [[-1.9, -0.25, 1.5], [-0.9, -0.25, 1.5], [-1.9, 1.05, 1.2], [-0.9, 1.05, 1.2]]) g.add(box(0.07, h, 0.07, '#7a4e26', x, 0, z));
    const run = 1.3;
    const drop = 0.3;
    const cloth = box(1.18, 0.03, Math.hypot(run, drop) + 0.1, '#ede3cb', 0, 0, 0);
    cloth.position.set(-1.4, 1.35 + 0.02, 0.4);
    cloth.rotation.x = Math.atan2(drop, run);
    g.add(cloth);
    workbench(g, tx, tz, 0.9, 0.42);
    g.add(cyl(0.12, 0.12, 0.14, 10, '#c9a24a', tx - 0.2, 0.48, tz, bronze), box(0.16, 0.05, 0.1, '#4a4f57', tx + 0.2, 0.48, tz));
    g.add(worker('martillo', tx, tz - 0.5, tx, tz, { color: tunic, speed: 4.5, base: 0.75, amp: 0.3, phase: 2.6 }));
    // Escudos de bronce apoyados en el muro de la entrada, a la vista
    leaningShield(g, -1.25, 1.84, 0, 0.26);
    leaningShield(g, -1.75, 1.83, 0, 0.23, '#c9a24a');
  }
  // Delante: la mesa de las puntas de lanza recién hechas y cajas de lingotes
  if (level >= 4) {
    workbench(g, 0.75, 1.45, 1.0, 0.4);
    for (let k = 0; k < 6; k++) {
      const tip = mesh(new THREE.ConeGeometry(0.035, 0.2, 4), '#c9a24a', bronze);
      tip.rotation.x = Math.PI / 2;
      tip.position.set(0.37 + k * 0.15, 0.51, 1.45);
      g.add(tip);
    }
    for (const [x, z, rot] of [[1.55, 1.35, 0.2], [1.95, 1.15, -0.3]]) {
      crate(g, x, 0.04, z, 0.34, rot);
      for (let k = 0; k < 3; k++) g.add(box(0.1, 0.05, 0.06, '#c9a24a', x - 0.1 + k * 0.1, 0.4, z, bronze));
    }
  }
  // Escudos apoyados fuera, contra el muro, y el estandarte azul a la entrada
  if (level >= 3) {
    leaningShield(g, -2.32, 1.0, -Math.PI / 2, 0.3);
    leaningShield(g, -2.32, 0.4, -Math.PI / 2, 0.27, '#c9a24a');
  }
  if (level >= 5) {
    g.add(cyl(0.035, 0.04, 2.3, 6, '#6b4524', 2.55, 0, 1.45));
    g.add(box(0.5, 0.05, 0.05, '#6b4524', 2.55, 2.05, 1.45));
    g.add(box(0.42, 0.85, 0.025, BLUE, 2.55, 1.2, 1.49));
    for (const y of [1.2, 2.0]) g.add(box(0.42, 0.04, 0.03, C.gold, 2.55, y, 1.5, bronze));
  }
  return g;
}

/** Barandilla de madera con aspas entre dos puntos del suelo (a lo largo de X), de `h` de alto. */
function railing(g, x0, x1, y, z, h = 0.34, rotY = 0) {
  const r = new THREE.Group();
  const len = x1 - x0;
  r.add(box(len, 0.05, 0.05, '#7a4e26', 0, h - 0.05, 0), box(len, 0.04, 0.04, '#7a4e26', 0, 0.02, 0));
  const n = Math.max(1, Math.round(len / 0.38));
  const w = len / n;
  const diag = Math.hypot(w, h - 0.08);
  const ang = Math.atan2(h - 0.08, w);
  for (let i = 0; i < n; i++) {
    const cx = -len / 2 + (i + 0.5) * w;
    for (const s of [-1, 1]) {
      const b = box(diag, 0.03, 0.03, '#6b4524', 0, 0, 0);
      b.position.set(cx, (h - 0.03) / 2, 0);
      b.rotation.z = s * ang;
      r.add(b);
    }
    if (i) r.add(box(0.04, h, 0.04, '#6b4524', -len / 2 + i * w, 0, 0));
  }
  r.position.set((x0 + x1) / 2, y, z);
  r.rotation.y = rotY;
  g.add(r);
}

/**
 * Torre de vigía de sillares, cuadrada: zócalo con escalones, puerta de madera bajo un pequeño
 * frontón, saeteras, un anillo de ménsulas bajo la terraza, barandillas de madera entre pilares, y
 * arriba el templete de cuatro columnas con tejado de teja, el brasero y la guardia. A un lado, el
 * estandarte azul en su mástil; al pie, lanzas, escudos y cajas. La puerta mira a +Z.
 */
function torre(level) {
  const g = new THREE.Group();
  const W = 1.6;
  const h = 3.0 + Math.min(level, 10) * 0.2;
  const b0 = 0.36;
  // Zócalo y escalones hasta la puerta
  g.add(box(W + 0.5, b0, W + 0.5, '#bdb197', 0, 0, 0));
  for (let i = 0; i < 2; i++) g.add(box(0.9, b0 - i * 0.18, 0.24, i ? '#e3d8c0' : '#d8cdb3', 0, 0, W / 2 + 0.37 + i * 0.24));
  // El fuste de sillares
  g.add(box(W, h, W, C.stone, 0, b0, 0));
  for (const out of [1, -1]) {
    ashlarFace(g, { x: 0, z: (out * W) / 2, len: W, y0: b0, y1: b0 + h - 0.02, out, course: 0.26, block: 0.5 });
    ashlarFace(g, { x: (out * W) / 2, z: 0, len: W, y0: b0, y1: b0 + h - 0.02, alongZ: true, out, course: 0.26, block: 0.5 });
  }
  // Puerta con su marco y frontón
  const dz = W / 2;
  g.add(box(0.46, 0.82, 0.05, '#7a4e26', 0, b0, dz + 0.01), box(0.02, 0.82, 0.06, '#5e3b1c', 0, b0, dz + 0.015));
  for (const s of [-1, 1]) g.add(box(0.1, 0.9, 0.08, '#e6dcc4', s * 0.28, b0, dz + 0.03));
  g.add(box(0.7, 0.1, 0.1, '#e6dcc4', 0, b0 + 0.9, dz + 0.04));
  g.add(gableRoof(0.76, 0.2, 0.1, '#e6dcc4', 0, b0 + 1.0, dz + 0.04));
  // Saeteras en cada cara
  for (let f = 0; f < 4; f++) {
    const a = (f / 4) * Math.PI * 2;
    for (const y of f === 0 ? [h * 0.62] : [h * 0.35, h * 0.68]) {
      const slit = box(0.09, 0.36, 0.05, C.dark, 0, 0, 0, WINDOW_GLOW);
      slit.position.set(Math.sin(a) * (W / 2 + 0.01), b0 + y, Math.cos(a) * (W / 2 + 0.01));
      slit.rotation.y = a;
      g.add(slit);
    }
  }
  // Anillo de ménsulas y la terraza que vuela sobre ellas
  const top = b0 + h;
  for (let f = 0; f < 4; f++) {
    const a = (f / 4) * Math.PI * 2;
    for (let i = 0; i < 5; i++) {
      const u = -W / 2 + 0.16 + i * ((W - 0.32) / 4);
      const c = box(0.12, 0.18, 0.16, '#d8cdb3', 0, 0, 0);
      c.position.set(Math.sin(a) * (W / 2 + 0.06) + Math.cos(a) * u, top - 0.2, Math.cos(a) * (W / 2 + 0.06) - Math.sin(a) * u);
      c.rotation.y = a;
      g.add(c);
    }
  }
  const P = W + 0.36;
  g.add(box(P, 0.16, P, '#e6dcc4', 0, top - 0.02, 0));
  const deck = top + 0.14;
  // Pilares en las esquinas y barandillas de madera entre ellos
  const pc = P / 2 - 0.12;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.24, 0.42, 0.24, '#d8cdb3', sx * pc, deck, sz * pc));
  for (const s of [-1, 1]) {
    railing(g, -pc + 0.12, pc - 0.12, deck, s * pc);
    const side = new THREE.Group();
    railing(side, -pc + 0.12, pc - 0.12, 0, 0);
    side.position.set(s * pc, deck, 0);
    side.rotation.y = Math.PI / 2;
    g.add(side);
  }
  // Templete: cuatro columnas con un collarino rojo, vigas de madera y tejado de teja
  const ch = 1.05;
  const cr = 0.5;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.add(column(sx * cr, deck, sz * cr, ch, 0.07, '#efe6d2'));
    g.add(cyl(0.085, 0.085, 0.07, 10, '#b5482f', sx * cr, deck + ch - 0.2, sz * cr));
  }
  for (const s of [-1, 1]) g.add(box(2 * cr + 0.24, 0.1, 0.1, '#7a4e26', 0, deck + ch, s * cr), box(0.1, 0.1, 2 * cr + 0.24, '#7a4e26', s * cr, deck + ch, 0));
  g.add(tiledHip(2 * cr + 0.7, 2 * cr + 0.7, 0.42, 0, deck + ch + 0.1, 0));
  // El brasero de vigía (arde de noche)
  g.add(cyl(0.05, 0.06, 0.4, 6, '#5e3b1c', -0.22, deck, 0.18));
  g.add(cyl(0.17, 0.09, 0.1, 10, '#b08d57', -0.22, deck + 0.4, 0.18, { metalness: 0.5, roughness: 0.45 }));
  g.add(cyl(0.14, 0.14, 0.02, 10, C.dark, -0.22, deck + 0.5, 0.18, WINDOW_GLOW));
  g.add(makeFire(-0.22, deck + 0.5, 0.18, 0.34));
  // La guardia: un hoplita (y un arquero desde el nivel 5) mirando a lo lejos
  const guards = level >= 5 ? ['hoplita', 'arquero'] : ['hoplita'];
  guards.forEach((id, i) => {
    const s = createSoldier(id);
    s.scale.setScalar(1.15);
    s.position.set(i ? -0.25 : 0.25, deck, i ? -0.25 : 0.2);
    s.rotation.y = i ? Math.PI * 0.8 : 0.3;
    g.add(s);
  });
  // El estandarte azul, colgado de un mástil con su travesaño, a un lado de la torre
  const mx = -(P / 2 + 0.08);
  g.add(cyl(0.04, 0.045, h + 1.6, 6, '#6b4524', mx, b0, -0.3));
  g.add(cyl(0.06, 0.02, 0.18, 6, C.gold, mx, b0 + h + 1.6, -0.3, { metalness: 0.5, roughness: 0.4 }));
  const arm = box(0.75, 0.05, 0.05, '#6b4524', mx - 0.35, b0 + h + 1.3, -0.3);
  g.add(arm);
  const bw = 0.5;
  const bh = Math.min(1.5, h * 0.4);
  g.add(box(bw, bh, 0.025, '#2a56a8', mx - 0.42, b0 + h + 1.27 - bh, -0.3));
  for (const k of [-1, 1]) g.add(box(0.035, bh, 0.03, C.gold, mx - 0.42 + (k * (bw - 0.035)) / 2, b0 + h + 1.27 - bh, -0.3, { metalness: 0.45, roughness: 0.4 }));
  g.add(box(bw, 0.04, 0.03, C.gold, mx - 0.42, b0 + h + 1.27 - bh, -0.3, { metalness: 0.45, roughness: 0.4 }));
  // Al pie: lanzas apoyadas, escudos y cajas (más con el nivel)
  if (level >= 2) {
    for (let i = 0; i < 4; i++) {
      const sp = cyl(0.015, 0.015, 1.3, 4, '#6b4524', 0, 0, 0);
      sp.position.set(W / 2 + 0.32, 0.62, -0.3 + i * 0.13);
      sp.rotation.z = 0.22;
      g.add(sp);
      const tip = mesh(new THREE.ConeGeometry(0.03, 0.1, 4), '#c9ced6');
      tip.position.set(W / 2 + 0.32 - 0.29, 1.3, -0.3 + i * 0.13);
      tip.rotation.z = 0.22;
      g.add(tip);
    }
    g.add(box(0.05, 0.06, 0.65, '#6b4524', W / 2 + 0.47, 0.3, -0.1));
  }
  if (level >= 3) {
    for (const [z, c] of [[0.55, '#b5482f'], [0.82, '#c9a24a']]) {
      const sh = cyl(0.22, 0.22, 0.04, 14, c, 0, 0, 0, { metalness: 0.3, roughness: 0.6 });
      sh.rotation.set(Math.PI / 2 - 0.25, 0, Math.PI / 2);
      sh.position.set(W / 2 + 0.36, 0.24, z);
      g.add(sh);
    }
  }
  if (level >= 4) {
    crate(g, -(W / 2 + 0.45), 0, 0.55, 0.34, 0.2);
    crate(g, -(W / 2 + 0.4), 0, 0.98, 0.28, -0.3);
  }
  return g;
}

/** Esfinge de piedra tumbada sobre un pilar, mirando a +Z. */
function sphinx(g, x, y, z, rot = 0, color = '#d9c9a0') {
  const s = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.14, 8, 6), color);
  body.scale.set(0.8, 0.7, 1.5);
  body.position.set(0, 0.1, -0.04);
  s.add(body);
  for (const k of [-1, 1]) s.add(box(0.06, 0.05, 0.16, color, k * 0.07, 0, 0.12));
  s.add(box(0.14, 0.2, 0.12, color, 0, 0.08, 0.1));
  const head = mesh(new THREE.SphereGeometry(0.07, 8, 6), color);
  head.position.set(0, 0.33, 0.13);
  s.add(head);
  // Tocado: el nemes cae a los lados
  s.add(box(0.17, 0.12, 0.08, color, 0, 0.24, 0.1));
  s.position.set(x, y, z);
  s.rotation.y = rot;
  g.add(s);
}

function faro(level) {
  // El Faro, como el de Alejandría: sobre un islote de rocas, un recinto de sillares con pilares en
  // las esquinas (esfinges y estandartes azules con el nivel) y la torre de tres cuerpos: uno
  // cuadrado que se estrecha, con pilastras y friso; otro octogonal, y otro redondo. Arriba, la
  // linterna de columnas con el fuego, la cúpula y la estatua de Poseidón. La carretera llega por +Z
  // (el mar queda hacia -Z).
  const g = new THREE.Group();
  const k = 1 + Math.min(level, 10) * 0.04;
  const gold = { metalness: 0.55, roughness: 0.35 };
  // Islote: rocas claras alrededor del recinto
  // Siempre las mismas rocas (un generador sencillo con semilla fija)
  let seed = 77;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rand() * 0.3;
    const d = 2.05 + rand() * 0.45;
    const s = 0.35 + rand() * 0.35;
    const r = mesh(new THREE.DodecahedronGeometry(s), i % 3 ? '#bfb29a' : '#a89c84');
    r.position.set(Math.sin(a) * d, s * 0.25 - 0.15, Math.cos(a) * d);
    r.scale.y = 0.65;
    r.rotation.set(rand(), rand() * 3, 0);
    g.add(r);
  }
  // Del lado del mar (-Z) el suelo baja a la playa: un cimiento de roca y un roquedal que llega
  // hasta el agua, para que el recinto asiente sobre su islote
  g.add(box(3.9, 1.4, 3.9, '#9a8f78', 0, -1.4, 0));
  for (let i = 0; i < 22; i++) {
    const a = Math.PI * (0.55 + rand() * 0.9);
    const d = 1.4 + rand() * 1.9;
    const s = 0.55 + rand() * 0.6;
    const r = mesh(new THREE.DodecahedronGeometry(s), ['#a89c84', '#bfb29a', '#8f8470'][i % 3]);
    r.position.set(Math.sin(a) * d * 1.1, -0.35 - rand() * 0.7 + (d < 2.2 ? 0.25 : 0), Math.cos(a) * d);
    r.scale.set(1.2, 0.75, 1);
    r.rotation.set(rand(), rand() * 3, rand());
    g.add(r);
  }
  // Recinto: plataforma de sillares, cornisa y pretil
  const P = 3.5;
  const ph = 0.7;
  g.add(box(P + 0.3, 0.25, P + 0.3, '#b9ad93', 0, 0, 0));
  g.add(box(P, ph, P, C.stone, 0, 0.25, 0));
  for (const out of [1, -1]) {
    ashlarFace(g, { x: 0, z: (out * P) / 2, len: P, y0: 0.27, y1: 0.25 + ph - 0.02, out, course: 0.24, block: 0.5 });
    ashlarFace(g, { x: (out * P) / 2, z: 0, len: P, y0: 0.27, y1: 0.25 + ph - 0.02, alongZ: true, out, course: 0.24, block: 0.5 });
  }
  const top = 0.25 + ph;
  g.add(box(P + 0.12, 0.08, P + 0.12, '#e6dcc4', 0, top, 0));
  for (const s of [-1, 1]) {
    g.add(box(P, 0.32, 0.14, '#ddd2ba', 0, top + 0.08, s * (P / 2 - 0.07)));
    g.add(box(0.14, 0.32, P, '#ddd2ba', s * (P / 2 - 0.07), top + 0.08, 0));
  }
  // Escalinata hacia la carretera
  for (let i = 0; i < 3; i++) g.add(box(1.0, top - i * 0.3, 0.3, i % 2 ? '#d8cdb3' : '#e3d8c0', 0, 0, P / 2 + 0.15 + i * 0.3));
  // Pilares en las esquinas
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * (P / 2 - 0.12);
    const z = sz * (P / 2 - 0.12);
    g.add(box(0.5, 1.15, 0.5, C.stone, x, top, z));
    g.add(box(0.6, 0.1, 0.6, '#e6dcc4', x, top + 1.15, z));
    if (level >= 6) sphinx(g, x, top + 1.25, z, Math.atan2(sx, sz));
    else g.add(box(0.36, 0.14, 0.36, '#d8cdb3', x, top + 1.25, z));
    // Estandartes azules por fuera, en los que dan a la carretera
    if (level >= 4 && sz > 0) {
      g.add(box(0.36, 0.7, 0.03, '#2a56a8', x, top + 0.3, z + 0.27));
      for (const y of [top + 0.32, top + 0.96]) g.add(box(0.36, 0.04, 0.035, C.gold, x, y, z + 0.275, gold));
    }
  }
  // ── La torre ──
  let y = top;
  // Primer cuerpo: cuadrado, se estrecha hacia arriba, con zócalo, pilastras, ventanas y friso
  const h1 = 2.6 * k;
  const wb = 1.7;
  const wt = 1.3;
  g.add(box(wb + 0.3, 0.3, wb + 0.3, '#e3d8c0', 0, y, 0));
  // La entrada, del lado de la escalinata: un escalón, puerta de madera y un pequeño pórtico
  // griego de dos columnas con su frontón
  {
    const y0 = y + 0.3;
    const zf = wb / 2;
    g.add(box(0.9, 0.15, 0.24, '#e3d8c0', 0, y, wb / 2 + 0.27));
    g.add(box(0.42, 0.62, 0.05, '#7a4e26', 0, y0, zf + 0.01));
    g.add(box(0.02, 0.62, 0.06, '#5e3b1c', 0, y0, zf + 0.015));
    for (const yy of [0.15, 0.45]) g.add(box(0.42, 0.035, 0.06, '#3a3632', 0, y0 + yy, zf + 0.02));
    g.add(box(0.52, 0.06, 0.08, '#e6dcc4', 0, y0 + 0.62, zf + 0.03));
    for (const s of [-1, 1]) g.add(column(s * 0.33, y0, zf + 0.17, 0.74, 0.045, '#f4efe4'));
    g.add(box(0.86, 0.09, 0.3, '#e6dcc4', 0, y0 + 0.74, zf + 0.12));
    g.add(gableRoof(0.9, 0.22, 0.3, C.marble, 0, y0 + 0.83, zf + 0.12));
    g.add(gableRoof(0.66, 0.13, 0.02, '#2a56a8', 0, y0 + 0.86, zf + 0.275));
  }
  y += 0.3;
  const body = cyl(wt / Math.SQRT2, wb / Math.SQRT2, h1, 4, C.marble, 0, y, 0);
  body.rotation.y = Math.PI / 4;
  g.add(body);
  const lean = Math.atan2((wb - wt) / 2, h1);
  for (let f = 0; f < 4; f++) {
    const a = (f / 4) * Math.PI * 2;
    const face = new THREE.Group();
    for (const u of [-0.42, -0.14, 0.14, 0.42]) {
      const p = box(0.07, h1, 0.05, '#e6dcc4', 0, 0, 0);
      p.geometry.translate(0, h1 / 2, 0);
      p.position.set(u * ((wb + wt) / 2), 0, wb / 2 + 0.01);
      p.rotation.x = -lean;
      face.add(p);
    }
    // Ventanucos entre las pilastras, más estrechas arriba
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      const w = wb - (wb - wt) * t;
      face.add(box(0.08, 0.22, 0.04, C.dark, 0, h1 * t, w / 2 + 0.015, WINDOW_GLOW));
    }
    face.position.y = y;
    face.rotation.y = a;
    g.add(face);
  }
  y += h1;
  g.add(box(wt + 0.24, 0.12, wt + 0.24, '#e6dcc4', 0, y, 0));
  greekKey(g, wt + 0.16, wt + 0.16, y + 0.12, 0.2, 0, 0, '#d8ccb0', '#a8977a');
  y += 0.32;
  g.add(box(wt + 0.3, 0.1, wt + 0.3, '#e6dcc4', 0, y, 0));
  y += 0.1;
  // Segundo cuerpo: octogonal, con pilastras en las aristas
  const h2 = 1.7 * k;
  const r2b = 0.66;
  const r2t = 0.58;
  g.add(cyl(r2t, r2b, h2, 8, C.marble, 0, y, 0));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = box(0.07, h2, 0.07, '#e6dcc4', 0, 0, 0);
    p.geometry.translate(0, h2 / 2, 0);
    p.position.set(Math.sin(a) * r2b, y, Math.cos(a) * r2b);
    p.rotation.set(-Math.atan2(r2b - r2t, h2) * Math.cos(a), 0, Math.atan2(r2b - r2t, h2) * Math.sin(a), 'YXZ');
    g.add(p);
    if (i % 2 === 0) g.add(box(0.07, 0.2, 0.04, C.dark, Math.sin(a + Math.PI / 8) * (r2b - 0.04), y + h2 * 0.55, Math.cos(a + Math.PI / 8) * (r2b - 0.04)));
  }
  y += h2;
  g.add(cyl(r2t + 0.14, r2t + 0.08, 0.14, 8, '#e6dcc4', 0, y, 0));
  y += 0.14;
  // Tercer cuerpo: redondo, con anillos
  const h3 = 0.9 * k;
  g.add(cyl(0.42, 0.48, h3, 16, C.marble, 0, y, 0));
  for (const t of [0.33, 0.66]) g.add(cyl(0.47 - t * 0.05, 0.47 - t * 0.05, 0.04, 16, '#e6dcc4', 0, y + h3 * t, 0));
  y += h3;
  g.add(cyl(0.58, 0.5, 0.12, 16, '#e6dcc4', 0, y, 0));
  y += 0.12;
  // La linterna: columnas, el fuego (que late) y su brasero de bronce
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    g.add(cyl(0.035, 0.04, 0.7, 6, C.marble, Math.sin(ang) * 0.42, y, Math.cos(ang) * 0.42));
  }
  g.add(cyl(0.3, 0.22, 0.14, 10, '#b08d57', 0, y, 0, gold));
  g.add(cyl(0.22, 0.26, 0.32, 10, C.dark, 0, y + 0.14, 0, WINDOW_GLOW));
  const fire = makeFire(0, y + 0.21, 0, 0.483);
  g.add(fire);
  const lamp = y + 0.35;
  y += 0.7;
  g.add(cyl(0.55, 0.5, 0.12, 16, C.gold, 0, y, 0, gold));
  y += 0.12;
  // Cúpula (dorada desde el nivel 8) y Poseidón en lo alto con su tridente
  const domeColor = level >= 8 ? C.gold : '#b08d57';
  const dome = mesh(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), domeColor, gold);
  dome.position.y = y;
  dome.scale.y = 0.8;
  g.add(dome);
  y += 0.32;
  g.add(cyl(0.1, 0.14, 0.14, 8, domeColor, 0, y, 0, gold));
  y += 0.14;
  const god = new THREE.Group();
  god.add(cyl(0.07, 0.1, 0.42, 8, C.gold, 0, 0, 0, gold));
  const head = mesh(new THREE.SphereGeometry(0.06, 8, 6), C.gold, gold);
  head.position.y = 0.5;
  god.add(head);
  const arm = box(0.04, 0.3, 0.04, C.gold, 0, 0, 0, gold);
  arm.geometry.translate(0, 0.15, 0);
  arm.position.set(0.08, 0.36, 0);
  arm.rotation.z = -0.35;
  god.add(arm);
  god.add(cyl(0.012, 0.012, 0.8, 5, C.gold, 0.2, 0.2, 0, gold));
  for (const dx of [-0.05, 0, 0.05]) god.add(box(0.015, 0.1, 0.015, C.gold, 0.2 + dx, 1.0, 0, gold));
  god.position.y = y;
  g.add(god);
  // El haz de luz que gira
  const beam = new THREE.Group();
  beam.position.y = lamp;
  const ray = new THREE.Mesh(new THREE.ConeGeometry(0.9, 9, 12, 1, true), mat('#fff3b0', { transparent: true, opacity: 0.16, emissive: '#fff3b0', emissiveIntensity: 1, depthWrite: false, side: THREE.DoubleSide }));
  ray.rotation.z = Math.PI / 2;
  ray.position.x = 4.6;
  beam.add(ray);
  beam.userData.spin = { axis: 'y', speed: 0.7 };
  g.add(beam);
  // Algo más pequeño que lo que mide por dentro
  g.scale.setScalar(0.82);
  const outer = new THREE.Group();
  outer.add(g);
  return outer;
}

/** Cuadernas de un casco a medio hacer sobre su quilla (a lo largo de Z, proa hacia -Z). */
function hullFrame(len, beam, n, planks) {
  const g = new THREE.Group();
  // Picaderos y quilla
  for (let k = 0; k < 4; k++) g.add(box(0.3, 0.16, 0.18, C.woodDark, 0, 0, len / 2 - 0.25 - (k * (len - 0.5)) / 3));
  g.add(box(0.1, 0.12, len, C.wood, 0, 0.16, 0));
  // Roda y codaste: postes que salen de los extremos de la quilla y se abren hacia fuera
  for (const sz of [-1, 1]) {
    const post = new THREE.Group();
    post.add(box(0.08, 0.75, 0.08, C.wood, 0, 0, 0));
    const tip = box(0.07, 0.2, 0.07, C.wood, 0, 0, 0);
    tip.position.set(0, 0.7, 0);
    tip.rotation.x = -sz * 0.8;
    post.add(tip);
    post.position.set(0, 0.2, sz * (len / 2 - 0.04));
    post.rotation.x = sz * 0.35;
    g.add(post);
  }
  // Cuadernas: más grandes en el centro del casco
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const r = (beam / 2) * Math.pow(Math.sin(Math.PI * (0.12 + 0.76 * t)), 0.6);
    const rib = mesh(new THREE.TorusGeometry(r, 0.035, 4, 10, Math.PI), '#c08a4a');
    rib.rotation.z = Math.PI;
    rib.position.set(0, 0.22 + r, -len / 2 + 0.35 + t * (len - 0.7));
    g.add(rib);
  }
  // Tracas de forro ya clavadas en la parte de abajo (más con el nivel)
  for (let k = 0; k < planks; k++) {
    const a = 0.35 + k * 0.32;
    for (const sx of [-1, 1]) {
      const r = beam / 2;
      const strake = box(0.04, 0.09, len * (0.72 - k * 0.06), '#a87545', sx * Math.sin(a) * r * 0.95, 0.22 + r - Math.cos(a) * r * 0.95, 0);
      strake.rotation.z = sx * a;
      g.add(strake);
    }
  }
  return g;
}

/**
 * Astillero: una explanada de piedra junto a la orilla con la nave cubierta de madera y teja donde
 * se arma un casco, la grada que baja al agua con un barco casi listo, el pórtico de izar, pilas de
 * troncos y tablones, carpinteros trabajando y un embarcadero con su barca.
 */
function astillero(level) {
  // -Z mira al mar; la hierba acaba hacia z = -1..-3, la arena baja a y ≈ -0.5 y el agua está a
  // unos -0.67, a partir de z ≈ -4.5
  const g = new THREE.Group();
  const top = 0.12;
  // Explanada de tierra apisonada sobre un muro de sillares al lado del mar
  g.add(box(6.6, 0.85, 3.2, '#d8c9a6', 0, top - 0.85, 0));
  g.add(box(6.56, 0.02, 3.16, '#cdb58a', 0, top, 0));
  ashlarFace(g, { x: 0, z: -1.6, len: 6.6, y0: -0.7, y1: top, out: -1, course: 0.24 });
  for (const sx of [-1, 1]) ashlarFace(g, { x: sx * 3.3, z: 0, len: 3.2, y0: -0.7, y1: top, alongZ: true, out: sx, course: 0.24 });
  // Virutas y serrín por el suelo
  for (let i = 0; i < 9; i++) g.add(box(0.3 + (i % 3) * 0.1, 0.012, 0.22, '#e2c48c', -2.8 + i * 0.68, top, -0.9 + ((i * 7) % 5) * 0.45));

  // Nave cubierta: postes sobre basas de piedra, tirantes y un tejado de teja a dos aguas
  const sx0 = -3.05;
  const sx1 = -0.55;
  const scx = (sx0 + sx1) / 2;
  const posts = [1.35, 0.15, -1.05];
  const ph = 1.6;
  for (const x of [sx0, sx1]) {
    for (const z of posts) {
      g.add(box(0.24, 0.16, 0.24, '#d8c9a6', x, top, z));
      g.add(box(0.13, ph, 0.13, C.wood, x, top + 0.16, z));
    }
    g.add(box(0.12, 0.14, 2.65, C.woodDark, x, top + 0.16 + ph, 0.15));
    // Tornapuntas bajo la viga
    for (const z of posts.slice(0, 2)) {
      const brace = box(0.06, 0.5, 0.06, C.woodDark, x, top + ph - 0.25, z - 0.2);
      brace.rotation.x = 0.7;
      g.add(brace);
    }
  }
  for (const z of posts) {
    g.add(box(2.65, 0.12, 0.12, C.woodDark, scx, top + 0.3 + ph, z));
    g.add(box(0.08, 0.55, 0.08, C.woodDark, scx, top + 0.42 + ph, z));
  }
  g.add(tiledGable(3.25, 0.75, 3.15, scx, top + 0.42 + ph, 0.15));
  const ridge = cyl(0.04, 0.04, 3.2, 6, '#a5502f', 0, 0, 0);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.set(scx, top + 1.18 + ph, 0.15);
  g.add(ridge);
  // Muro de sillares al fondo de la nave, con herramientas colgadas
  g.add(box(2.5, 0.9, 0.18, '#e3d6b8', scx, top, 1.45));
  ashlarFace(g, { x: scx, z: 1.36, len: 2.5, y0: top, y1: top + 0.9, out: -1, course: 0.22, block: 0.42 });
  for (let k = 0; k < 4; k++) g.add(box(0.04, 0.35, 0.02, k % 2 ? C.woodDark : '#6b6b6b', scx - 0.9 + k * 0.5, top + 0.4, 1.33));
  // El casco que se arma dentro: cuadernas y, con el nivel, el forro
  const frame = hullFrame(2.3, 1.0, Math.min(10, 4 + level), Math.min(3, Math.floor(level / 3)));
  frame.position.set(scx, top, 0.1);
  g.add(frame);
  // Andamio a un costado del casco con su escalera, y un carpintero clavando
  const deck = 0.85;
  for (const z of [1.05, -0.75]) g.add(box(0.06, deck, 0.06, C.woodLight, scx + 0.8, top, z));
  g.add(box(0.36, 0.05, 1.95, C.woodLight, scx + 0.8, top + deck, 0.15));
  const ladder = new THREE.Group();
  for (const lx of [-0.09, 0.09]) ladder.add(box(0.03, 1.0, 0.03, C.woodDark, lx, 0, 0));
  for (let y = 0.15; y < 1.0; y += 0.18) ladder.add(box(0.18, 0.025, 0.025, C.woodDark, 0, y, 0));
  ladder.position.set(scx + 0.8, top, -0.95);
  ladder.rotation.x = -0.3;
  g.add(ladder);
  const nailer = worker('martillo', scx + 0.8, 0.5, scx + 0.2, 0.5, { color: '#d8cfba', speed: 5, phase: 0.6 });
  nailer.position.y = top + deck + 0.03;
  g.add(nailer);
  g.add(worker('martillo', scx - 0.7, -0.75, scx - 0.2, -0.2, { color: '#c9b48a', speed: 4.2, phase: 2 }));

  // Grada: la plataforma sobre la explanada y la rampa de tablones que baja hasta el agua
  const wx = 1.05;
  g.add(box(1.5, 0.08, 3.2, C.woodDark, wx, top, 0));
  for (const rx of [-0.42, 0.42]) g.add(box(0.12, 0.08, 3.2, C.woodLight, wx + rx, top + 0.08, 0));
  const ramp = new THREE.Group();
  const drop = 1.1;
  const run = 4.6;
  const slope = Math.atan2(drop, run);
  const rl = Math.hypot(drop, run);
  ramp.add(box(1.2, 0.08, rl, C.woodDark, 0, -0.08, -rl / 2));
  for (const rx of [-0.42, 0.42]) ramp.add(box(0.12, 0.08, rl, C.woodLight, rx, 0, -rl / 2));
  for (let k = 0; k * 0.5 < rl; k++) ramp.add(box(1.3, 0.05, 0.1, '#7a5230', 0, -0.03, -0.2 - k * 0.5));
  ramp.position.set(wx, top + 0.08, -1.6);
  ramp.rotation.x = -slope;
  g.add(ramp);
  // Pilotes bajo el tramo de la rampa que va sobre el agua
  for (let k = 1; k <= 3; k++) {
    const z = -1.6 - k * 1.1;
    const y = top - (k * 1.1 * drop) / run;
    for (const rx of [-0.55, 0.55]) g.add(box(0.1, 1.0, 0.1, C.woodDark, wx + rx, y - 1.05, z));
  }
  // El barco casi listo sobre su cuna, con la proa hacia el mar
  if (level >= 3) {
    const ship = new THREE.Group();
    const hull = shipHull({ len: 3.0, beam: 0.92, depth: 0.5, rise: 0.28, full: 0.7, color: '#b08050', band: '#2b2620' });
    ship.add(hull.mesh);
    // Codaste y roda: postes que salen del casco y se curvan hacia dentro (bien metidos en la
    // madera, sin piezas sueltas en el aire)
    for (const [end, h, lean] of [[-1, 0.62, 0.35], [1, 0.42, 0.25]]) {
      const post = new THREE.Group();
      post.add(box(0.08, h, 0.08, C.woodDark, 0, 0, 0));
      const tip = box(0.07, 0.22, 0.07, C.woodDark, 0, 0, 0);
      tip.position.set(0, h - 0.03, 0);
      tip.rotation.x = -end * 0.9;
      post.add(tip);
      post.position.set(0, hull.top(end > 0 ? 1 : 0) - 0.22, end * 1.36);
      post.rotation.x = end * lean;
      ship.add(post);
    }
    // Mástil sin vela todavía
    ship.add(cyl(0.035, 0.045, 1.4, 6, C.wood, 0, hull.top(0.5) - 0.05, 0.1));
    ship.rotation.y = Math.PI;
    ship.position.set(wx, top + 0.3 + 0.5, 0);
    g.add(ship);
    // Cuna y puntales a los lados del casco
    for (const z of [-0.9, 0.2, 1.1]) {
      g.add(box(1.1, 0.14, 0.16, C.woodDark, wx, top + 0.16, z));
      for (const side of [-1, 1]) {
        // Apoyado en el costado del casco
        const shore = box(0.06, 0.7, 0.06, C.woodLight, wx + side * 0.55, top + 0.24, z);
        shore.rotation.z = side * 0.3;
        g.add(shore);
      }
    }
  } else {
    // Una quilla recién puesta en la grada
    const keel = hullFrame(2.4, 0.85, 3, 0);
    keel.position.set(wx, top + 0.08, 0);
    g.add(keel);
  }

  // Pórtico de izar sobre la grada, al borde del agua, con su aparejo
  if (level >= 2) {
    const gz = -3.5;
    const gh = 2.5;
    for (const px of [wx - 0.95, wx + 0.95]) {
      g.add(box(0.16, gh + 1.0, 0.16, C.wood, px, -1.0, gz));
      for (const sz of [-1, 1]) {
        const strut = box(0.08, 1.4, 0.08, C.woodDark, px, -0.6, gz + sz * 0.32);
        strut.rotation.x = -sz * 0.4;
        g.add(strut);
      }
    }
    g.add(box(2.3, 0.16, 0.18, C.woodDark, wx, gh, gz));
    for (const sx of [-1, 1]) {
      const knee = box(0.08, 0.6, 0.08, C.woodDark, wx + sx * 0.75, gh - 0.45, gz);
      knee.rotation.z = sx * 0.75;
      g.add(knee);
    }
    // Polea con el cabo y una viga colgando, que se mece
    const hoist = new THREE.Group();
    hoist.position.set(wx + 0.25, gh, gz);
    hoist.add(box(0.1, 0.18, 0.1, '#6b6b6b', 0, -0.18, 0), box(0.015, 1.45, 0.015, '#8a7350', 0, -1.65, 0));
    hoist.add(box(0.12, 0.12, 1.1, C.woodLight, 0, -1.75, 0));
    hoist.userData.swing = { speed: 0.5, amp: 0.25 };
    g.add(hoist);
  }

  // Troncos, tablones, el banco de trabajo bajo un toldo y un hachero desbastando una viga
  g.add(logPile(2.6, 0.95, 0, 1.2, 3, 0.14));
  if (level >= 4) g.add(logPile(-1.8, -1.4, 0, 1.0, 2, 0.12));
  g.add(plankStack(2.6, -0.1, 0, Math.min(6, 2 + Math.floor(level / 2))));
  g.add(box(1.0, 0.06, 0.4, C.woodLight, 2.45, top + 0.42, -1.25), box(0.06, 0.42, 0.06, C.woodDark, 2.05, top, -1.25), box(0.06, 0.42, 0.06, C.woodDark, 2.85, top, -1.25));
  for (const [px, pz] of [[1.95, -1.45], [3.0, -1.45]]) g.add(box(0.05, 1.2, 0.05, C.woodLight, px, top, pz));
  const awning = box(1.25, 0.02, 0.9, '#efe6d2', 2.47, top + 1.1, -1.1);
  awning.rotation.x = -0.25;
  g.add(awning);
  g.add(worker('hacha', 2.45, -0.85, 2.45, -1.25, { color: '#b9a27a', speed: 3.6, phase: 1.3 }));
  if (level >= 5) g.add(worker('martillo', wx - 0.9, 0.9, wx - 0.45, 0.9, { color: '#d8cfba', speed: 4.6, phase: 0.2 }));

  // Escalones al pie del muro y un embarcadero de tablones con su barca
  for (let k = 0; k < 3; k++) g.add(box(0.8, 0.2, 0.25, '#d8c9a6', -2.35, top - 0.2 * (k + 1), -1.72 - k * 0.25));
  if (level >= 4) {
    // Llega hasta donde ya hay fondo para la barca
    g.add(box(0.8, 0.07, 4.4, C.woodLight, -2.35, -0.38, -4.1));
    for (let z = -2.4; z > -6.4; z -= 0.8) for (const px of [-0.35, 0.35]) g.add(cyl(0.05, 0.05, 1.5, 5, C.woodDark, -2.35 + px, -1.8, z));
    const boat = rowboat(-1.65, -5.6, Math.PI / 2 + 0.06, '#9a6a3c');
    boat.position.y = -0.47;
    g.add(boat);
  }
  return g;
}

const FACTORIES = { ayuntamiento, aserradero, cantera, granja, mina, fundicion, mercado, almacen, academia, templo, cuartel, puerto, muralla, coloso, taberna, forja, torre, faro, astillero };

// Los que no tienen sitio alrededor (están en la costa, sobre rocas o rodean la isla)
// Sin enlosado delante: los del mar, la muralla, el coloso y los talleres de campo (granja, aserradero, fundición)
// Lo que se anima por su cuenta (no sirve de apoyo para otras piezas)
const ANIMATED_KEYS = ['spin', 'swing', 'wave', 'smoke', 'flicker', 'bob', 'wiggle', 'sparks', 'rig', 'fire'];

const NO_ADORN = new Set(['puerto', 'muralla', 'faro', 'astillero', 'coloso', 'granja', 'aserradero', 'fundicion']);

/**
 * Escalones de prosperidad comunes a todos los edificios: con el nivel ganan unos cipreses en
 * maceta (5), pebeteros y una estatua (10) y un remate dorado con estandartes (15).
 */
function adorn(g, id, level) {
  if (NO_ADORN.has(id) || level < 5) return;
  g.updateMatrixWorld(true);
  const box3 = new THREE.Box3().setFromObject(g);
  const hx = Math.max(1.2, Math.min(2.1, (box3.max.x - box3.min.x) / 2));
  const hz = Math.max(1.0, Math.min(2.0, (box3.max.z - box3.min.z) / 2));
  const front = hz + 0.35;
  // Cipreses en maceta a la entrada
  for (const s of [-1, 1]) {
    g.add(cyl(0.16, 0.12, 0.22, 8, '#b9643a', s * (hx + 0.1), 0, front));
    const tree = cypress('#2f5e34');
    tree.scale.setScalar(0.42);
    tree.position.set(s * (hx + 0.1), 0.2, front);
    g.add(tree);
  }
  if (level >= 10) {
    // Pebeteros de mármol que arden de noche y una estatua a un lado (el almacén ya tiene sus
    // braseros en la puerta)
    for (const s of id === 'almacen' ? [] : [-1, 1]) {
      g.add(cyl(0.07, 0.09, 0.75, 8, C.marble, s * (hx - 0.35), 0, front + 0.15));
      g.add(cyl(0.17, 0.08, 0.13, 8, '#8a6a3a', s * (hx - 0.35), 0.75, front + 0.15), cyl(0.12, 0.12, 0.03, 8, C.dark, s * (hx - 0.35), 0.88, front + 0.15, WINDOW_GLOW));
      g.add(makeFire(s * (hx - 0.35), 0.9, front + 0.15, 0.38));
    }
    g.add(statue(-(hx + 0.45), 0, C.marble, 0.8));
  }
  if (level >= 15) {
    // Remate dorado en lo más alto y estandartes rojos a los lados
    // Sobre la pieza fija más alta del edificio (lo que se mueve, el humo o las llamas no cuentan),
    // apoyado de verdad en ella
    const moving = (o) => {
      for (let p = o; p && p !== g; p = p.parent) if (ANIMATED_KEYS.some((k) => p.userData[k])) return true;
      return false;
    };
    // Con lo recién añadido (cipreses, pebeteros) ya en su sitio
    g.updateMatrixWorld(true);
    const solid = [];
    g.traverse((o) => o.isMesh && !moving(o) && solid.push(o));
    let peak = null;
    for (const o of solid) {
      const b = new THREE.Box3().setFromObject(o);
      if (!peak || b.max.y > peak.max.y) peak = b;
    }
    const at = peak.getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(new THREE.Vector3(at.x, peak.max.y + 5, at.z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObjects(solid, false)[0];
    const top = hit ? hit.point.y : peak.max.y;
    g.add(cyl(0.04, 0.06, 0.3, 6, C.gold, at.x, top - 0.05, at.z, { metalness: 0.55, roughness: 0.35 }));
    const finial = mesh(new THREE.SphereGeometry(0.14, 8, 6), C.gold, { metalness: 0.55, roughness: 0.35 });
    finial.position.set(at.x, top + 0.35, at.z);
    g.add(finial);
    for (const s of [-1, 1]) {
      g.add(cyl(0.025, 0.025, 1.6, 5, C.dark, s * (hx + 0.35), 0, -hz * 0.5));
      const flag = box(0.42, 0.55, 0.02, '#a8231a', 0, 0, 0);
      flag.geometry.translate(0.21, 0, 0);
      flag.position.set(s * (hx + 0.35), 1.25, -hz * 0.5);
      flag.userData.wave = true;
      g.add(flag);
    }
  }
}

/** Cuánto mayor se dibuja el Coloso que su modelo. */
export const COLOSSUS_SCALE = 1.7;

export function createBuilding(id, level, opts = {}) {
  if (level <= 0) return bakeStatic(emptyPlot(id));
  const model = FACTORIES[id](level, opts);
  adorn(model, id, level);
  // Lo que no se mueve se funde en una sola malla: muchas menos llamadas de dibujo
  const g = bakeStatic(model, windowMaterial());
  if (id !== 'puerto' && id !== 'muralla' && id !== 'coloso') g.scale.setScalar(1 + Math.min(level, 15) * 0.025);
  // El Coloso, más grande que todo lo demás: que se vea imponente desde cualquier punto de la isla
  if (id === 'coloso') g.scale.setScalar(COLOSSUS_SCALE);
  return g;
}

// ── Tropas y barcos ──────────────────────────────────────────────────────────

/** Pelo rizado con cinta en la frente y barba corta, con la cara al aire (hondero, arquero). */
function curlyHead(g, hair = HAIR[2], band = '#d8c49a') {
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2;
    const curl = mesh(new THREE.SphereGeometry(0.021, 6, 4), hair);
    curl.position.set(Math.sin(a) * 0.05, 0.58 + (k % 2) * 0.012, Math.cos(a) * 0.05 - 0.008);
    g.add(curl);
  }
  g.add(cyl(0.064, 0.064, 0.013, 10, band, 0, 0.555, -0.004));
  g.add(box(0.08, 0.026, 0.03, hair, 0, 0.476, 0.03), box(0.04, 0.008, 0.012, hair, 0, 0.505, 0.056));
}

/** Un brazo doblado a mano (hombro → codo → mano), para posturas que no caben en arm(). */
function bentArm(g, shoulder, elbow, hand, skin) {
  tileRod(g, shoulder, elbow, 0.024, skin, 0.022);
  tileRod(g, elbow, hand, 0.021, skin, 0.019);
  for (const p of [elbow, hand]) {
    const j = mesh(new THREE.SphereGeometry(p === hand ? 0.022 : 0.021, 6, 4), skin);
    j.position.copy(p);
    g.add(j);
  }
}

/** Escudo espartano: bronce batido con borde marcado y la gran lambda roja de Lacedemonia. */
function lambdaShield(g, r = 0.19, x = -0.15, y = 0.31, z = 0.13, turn = -0.35) {
  const sh = new THREE.Group();
  const face = (o, dz) => (o.rotation.x = Math.PI / 2, o.position.z = dz, sh.add(o), o);
  face(mesh(new THREE.CylinderGeometry(r, r, 0.028, 24), '#b48a3c'), 0);
  face(mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.86, 0.006, 24), '#c49a48'), 0.015);
  const rim = mesh(new THREE.TorusGeometry(r, 0.017, 5, 28), '#9a7430');
  rim.position.z = 0.012;
  sh.add(rim);
  for (const sx of [-1, 1]) {
    const leg = box(0.034, r * 1.3, 0.006, '#9e1f17', 0, 0, 0);
    leg.position.set(sx * r * 0.2, -r * 0.05, 0.02);
    leg.rotation.z = sx * 0.36;
    sh.add(leg);
  }
  sh.position.set(x, y, z);
  sh.rotation.y = turn;
  g.add(sh);
}

/** Escudo de hoplita: azul oscuro con el sol de Vergina dorado, borde y umbo de bronce. */
function sunShield(g, r = 0.18, x = -0.17, y = 0.3, z = 0.1, turn = -0.5) {
  const sh = new THREE.Group();
  const face = (o, dz) => (o.rotation.x = Math.PI / 2, o.position.z = dz, sh.add(o), o);
  face(mesh(new THREE.CylinderGeometry(r, r, 0.026, 22), '#2c3a66'), 0);
  const rim = mesh(new THREE.TorusGeometry(r, 0.016, 5, 26), BRONZE_C);
  rim.position.z = 0.012;
  sh.add(rim);
  // Los rayos del sol, alternando largos y cortos
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2, len = k % 2 ? r * 0.5 : r * 0.78;
    const ray = box(0.016, len, 0.006, '#d8b45a', 0, 0, 0);
    ray.position.set(Math.cos(a) * (len / 2 + r * 0.1), Math.sin(a) * (len / 2 + r * 0.1), 0.014);
    ray.rotation.z = a - Math.PI / 2;
    sh.add(ray);
  }
  face(mesh(new THREE.SphereGeometry(r * 0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), BRONZE_C), 0.016);
  sh.position.set(x, y, z);
  sh.rotation.y = turn;
  g.add(sh);
}

/** Escudo redondo grande: centro de piel clara, banda azul oscura y borde de bronce con remaches. */
function bandedShield(g, r = 0.17, x = -0.13, y = 0.31, z = 0.2, turn = -0.35) {
  const sh = new THREE.Group();
  const face = (o, dz) => (o.rotation.x = Math.PI / 2, o.position.z = dz, sh.add(o), o);
  face(mesh(new THREE.CylinderGeometry(r, r, 0.024, 20), '#2f3d5c'), 0);
  face(mesh(new THREE.CylinderGeometry(r * 0.68, r * 0.68, 0.01, 20), '#e6d9bc'), 0.012);
  const rim = mesh(new THREE.TorusGeometry(r, 0.014, 5, 24), BRONZE_C);
  rim.position.z = 0.01;
  sh.add(rim);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const rivet = mesh(new THREE.SphereGeometry(0.007, 5, 3), '#a8822e');
    rivet.position.set(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, 0.016);
    sh.add(rivet);
  }
  sh.position.set(x, y, z);
  sh.rotation.y = turn;
  g.add(sh);
}

/** Caballo (de pie, mirando a +Z). Devuelve la altura del lomo. */
function horse(g, color = '#7a5230', saddle = '#a8231a') {
  g.add(box(0.2, 0.2, 0.52, color, 0, 0.3, 0));
  for (const [x, z] of [[-0.07, -0.2], [0.07, -0.2], [-0.07, 0.2], [0.07, 0.2]]) {
    g.add(cyl(0.025, 0.03, 0.3, 5, color, x, 0, z));
    g.add(box(0.05, 0.03, 0.05, '#2a2420', x, 0, z));
  }
  const neck = box(0.1, 0.24, 0.12, color, 0, 0, 0);
  neck.position.set(0, 0.46, 0.25);
  neck.rotation.x = 0.5;
  g.add(neck);
  const head = box(0.09, 0.09, 0.2, color, 0, 0, 0);
  head.position.set(0, 0.56, 0.36);
  head.rotation.x = 0.35;
  g.add(head);
  g.add(box(0.03, 0.18, 0.1, '#2a2420', 0, 0.44, 0.22));
  const tail = box(0.05, 0.2, 0.05, '#2a2420', 0, 0.24, -0.28);
  tail.rotation.x = -0.4;
  g.add(tail);
  if (saddle) g.add(box(0.22, 0.03, 0.22, saddle, 0, 0.5, 0));
  return 0.42;
}

/** Los colores de los tritones de las fosas. */
const TRITON = { skin: '#7fb5a6', hair: '#24584c', scale: '#2f7f74', belly: '#b9d4b0', fin: '#3aa894' };
/** Y los de sus sirenas: piel nacarada, melena de coral y cola de escamas violetas. */
const SIREN = { skin: '#e9d6c8', hair: '#c4374f', scale: '#5b44a8', scale2: '#7a5fc4', belly: '#d9cdf0', fin: '#9d7ee0', coral: '#f07a6a' };

/**
 * Lo que tienen en común los bárbaros (el guerrero y el arquero): la pintura de guerra roja, el ceño
 * fruncido, la barba larga, la melena con moño alto, la capa de pieles con el collar de colmillos, la
 * correa cruzada con su anilla, el faldellín de pieles con el paño rojo y el cinturón, y las botas.
 */
function barbarianBody(g) {
  const { hair, fur, furDark, leather, red, bone } = BARB;
  // Pintura de guerra: una franja roja por el ojo y la mejilla, y un manchón en el hombro y el pecho
  g.add(box(0.016, 0.06, 0.012, red, 0.022, 0.538, 0.056), box(0.03, 0.012, 0.012, red, -0.02, 0.552, 0.056));
  g.add(box(0.05, 0.05, 0.012, red, 0.035, 0.34, 0.07), box(0.03, 0.04, 0.03, red, 0.1, 0.41, 0.03));
  // Ceño fruncido
  for (const sx of [-1, 1]) {
    const brow = box(0.024, 0.008, 0.01, hair, sx * 0.022, 0.552, 0.058);
    brow.rotation.z = sx * -0.35;
    g.add(brow);
  }
  // Barba larga y en punta, y el bigote
  g.add(box(0.085, 0.06, 0.045, hair, 0, 0.478, 0.036), box(0.06, 0.04, 0.035, hair, 0, 0.44, 0.04));
  const tipB = mesh(new THREE.ConeGeometry(0.025, 0.05, 5), hair);
  tipB.rotation.x = Math.PI;
  tipB.position.set(0, 0.405, 0.045);
  g.add(tipB, box(0.06, 0.012, 0.012, hair, 0, 0.508, 0.062));
  // Melena cayendo por la espalda y el moño alto, retorcido
  g.add(box(0.1, 0.14, 0.035, hair, 0, 0.47, -0.05));
  for (const sx of [-1, 1]) g.add(box(0.02, 0.1, 0.03, hair, sx * 0.055, 0.49, -0.01));
  const knot = mesh(new THREE.SphereGeometry(0.026, 7, 5), hair);
  knot.position.set(0, 0.6, -0.015);
  g.add(knot, cyl(0.02, 0.02, 0.012, 8, leather, 0, 0.585, -0.015));
  const tuft = mesh(new THREE.ConeGeometry(0.015, 0.07, 5), hair);
  tuft.position.set(-0.012, 0.645, -0.02);
  tuft.rotation.z = 0.5;
  g.add(tuft);
  // La capa de pieles: el cuello de pelo claro a jirones, por encima del oscuro, y la caída a la espalda
  g.add(box(0.23, 0.05, 0.12, furDark, 0, 0.41, -0.005));
  // (vellones mullidos sobre los hombros y alrededor del cuello, claros por fuera y oscuros debajo)
  for (const [x, y, z, r, col] of [
    [0.085, 0.44, 0, 0.055, fur], [-0.085, 0.44, 0, 0.055, fur], [0.11, 0.425, -0.02, 0.045, furDark], [-0.11, 0.425, -0.02, 0.045, furDark],
    [0.045, 0.45, 0.035, 0.04, fur], [-0.045, 0.45, 0.035, 0.04, fur], [0, 0.455, -0.04, 0.05, furDark], [0.06, 0.445, -0.045, 0.04, fur], [-0.06, 0.445, -0.045, 0.04, fur],
  ]) {
    const tuft = mesh(new THREE.DodecahedronGeometry(r, 0), col);
    tuft.position.set(x, y, z);
    tuft.scale.set(1.15, 0.6, 1);
    tuft.rotation.y = x * 20;
    g.add(tuft);
  }
  // Y los jirones que cuelgan por delante y por los costados
  for (let k = 0; k < 9; k++) {
    const a = -1.9 + (k / 8) * 3.8;
    const t = mesh(new THREE.ConeGeometry(0.022, 0.06, 4), k % 3 === 1 ? furDark : fur);
    t.rotation.x = Math.PI;
    t.position.set(Math.sin(a) * 0.1, 0.405, Math.cos(a) * 0.065);
    g.add(t);
  }
  const cape = box(0.2, 0.3, 0.025, furDark, 0, 0.12, -0.07);
  cape.rotation.x = 0.1;
  g.add(cape);
  for (const x of [-0.07, 0, 0.07]) {
    const j = mesh(new THREE.ConeGeometry(0.03, 0.06, 4), fur);
    j.rotation.x = Math.PI;
    j.position.set(x, 0.11, -0.08);
    g.add(j);
  }
  // Collar de colmillos sobre el pecho
  for (let k = 0; k < 5; k++) {
    const x = -0.04 + k * 0.02;
    const tooth = mesh(new THREE.ConeGeometry(0.006, 0.03, 4), bone);
    tooth.rotation.x = Math.PI;
    tooth.position.set(x, 0.385 - Math.abs(x) * 0.4, 0.075);
    g.add(tooth);
  }
  // Correa cruzada del hombro a la cadera, con su anilla de bronce
  const strap = box(0.022, 0.2, 0.012, leather, 0, 0, 0);
  strap.rotation.z = -0.7;
  strap.position.set(0, 0.35, 0.074);
  g.add(strap);
  const ring = mesh(new THREE.TorusGeometry(0.018, 0.005, 5, 12), '#b0823a');
  ring.position.set(0.005, 0.35, 0.08);
  g.add(ring);
  // Faldellín de pieles desde el cinturón (el torso queda al aire), con el paño rojo delante y los
  // jirones de piel clara y oscura del bajo
  g.add(cyl(0.084, 0.108, 0.13, 9, furDark, 0, 0.14, 0));
  g.add(box(0.065, 0.13, 0.012, red, 0, 0.13, 0.1));
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const t = mesh(new THREE.ConeGeometry(0.022, 0.065, 4), k % 2 ? fur : furDark);
    t.rotation.x = Math.PI;
    t.position.set(Math.sin(a) * 0.1, 0.12, Math.cos(a) * 0.1);
    g.add(t);
  }
  // El cinturón con su hebilla de anilla, y un ribete de piel clara encima
  g.add(cyl(0.086, 0.086, 0.03, 9, leather, 0, 0.255, 0), cyl(0.084, 0.088, 0.016, 9, fur, 0, 0.283, 0));
  const buckle = mesh(new THREE.TorusGeometry(0.02, 0.006, 5, 12), '#b0823a');
  buckle.position.set(0, 0.27, 0.088);
  g.add(buckle);
  // Botas de cuero con correas cruzadas y la vuelta de piel
  for (const sx of [-1, 1]) {
    g.add(cyl(0.03, 0.032, 0.12, 6, leather, sx * 0.04, 0.012, 0));
    g.add(cyl(0.034, 0.034, 0.012, 6, '#3a2414', sx * 0.04, 0.05, 0), cyl(0.034, 0.034, 0.012, 6, '#3a2414', sx * 0.04, 0.09, 0));
    g.add(cyl(0.04, 0.036, 0.03, 7, fur, sx * 0.04, 0.125, 0));
    g.add(box(0.056, 0.028, 0.095, leather, sx * 0.04, 0, 0.016));
  }
}

const TROOPS = {
  // Miliciano: calzón gris, túnica sin mangas y chal de lino crudo, tahalí de cuero, casco de bronce
  // con penacho negro, lanza larga y escudo de madera con borde de bronce
  lancero: { color: '#5f5c58', top: '#e6dcc4', bareArms: true, shawl: '#eee6d2', belt: '#6b4326', helmet: 'atico', crest: '#24201c', hair: HAIR[2], arms: ['abajo', 'abajo'], extra: (g) => {
    // Calzón gris hasta la rodilla y faldón de lino por delante y por detrás
    for (const sx of [-1, 1]) g.add(cyl(0.032, 0.034, 0.08, 6, '#5f5c58', sx * 0.042, 0.14, 0));
    g.add(box(0.085, 0.15, 0.012, '#e6dcc4', 0.02, 0.19, 0.09), box(0.15, 0.13, 0.012, '#e6dcc4', 0, 0.19, -0.088));
    // Tahalí cruzado del hombro derecho a la cadera izquierda, y la hebilla del cinturón
    const strap = box(0.024, 0.22, 0.012, '#6b4326', 0.01, 0.26, 0.08);
    strap.rotation.z = -0.62;
    g.add(strap, box(0.026, 0.02, 0.012, BRONZE_C, 0.02, 0.322, 0.082));
    // Barba corta por la mandíbula, dejando ver la cara
    g.add(box(0.08, 0.026, 0.03, HAIR[2], 0, 0.476, 0.03), box(0.04, 0.008, 0.012, HAIR[2], 0, 0.505, 0.056));
    longSpear(g);
    woodShield(g);
  } },
  // Pastor con honda: túnica de lino sin mangas, pelo rizado con cinta, barba, tahalí y cinturón
  // de cuero trenzado, zurrón con piedras, manto a rayas azules colgando del hombro y sandalias
  // atadas a la pierna; la honda girando en la mano alzada y el otro brazo apuntando
  hondero: { color: '#e3d8c0', bareArms: true, belt: '#6b4326', hair: HAIR[2], arms: ['arriba', 'adelante'], extra: (g) => {
    const linen = '#e3d8c0', leather = '#6b4326', blue = '#3f5f9a';
    curlyHead(g);
    // Tahalí cruzado y los cabos del cinturón trenzado
    const strap = box(0.02, 0.22, 0.012, leather, 0.01, 0.26, 0.08);
    strap.rotation.z = -0.62;
    g.add(strap);
    for (const dx of [0.025, 0.045]) g.add(box(0.012, 0.1, 0.01, leather, dx, 0.23, 0.083));
    // Zurrón de cuero a la cadera con sus piedras
    g.add(box(0.065, 0.07, 0.04, '#6e4a2c', -0.075, 0.24, 0.07));
    for (const [x, z] of [[-0.088, 0.072], [-0.064, 0.078]]) {
      const st = mesh(new THREE.SphereGeometry(0.014, 6, 4), C.stone);
      st.position.set(x, 0.315, z);
      g.add(st);
    }
    // Manto de lino con rayas azules colgando del hombro izquierdo
    g.add(box(0.035, 0.3, 0.09, linen, -0.115, 0.15, -0.02));
    for (const y of [0.17, 0.2]) g.add(box(0.037, 0.012, 0.092, blue, -0.115, y, -0.02));
    // Sandalias atadas por la espinilla
    for (const sx of [-1, 1]) for (const y of [0.03, 0.07, 0.11]) g.add(cyl(0.027, 0.027, 0.01, 6, leather, sx * 0.04, y, 0));
    // La honda en la mano alzada: dos cuerdas hasta la cazoleta con la piedra, volando hacia fuera
    // y atrás (coordenadas del brazo, que está girado hacia arriba)
    const sling = new THREE.Group();
    const cup = new THREE.Vector3(-0.175, -0.036, -0.09);
    for (const dz of [-0.01, 0.01]) tileRod(sling, new THREE.Vector3(0, 0, 0), cup.clone().add(new THREE.Vector3(0, 0, dz)), 0.004, '#8a6a44');
    const pouch = mesh(new THREE.SphereGeometry(0.026, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#5e3b1c');
    pouch.position.copy(cup);
    pouch.rotation.z = Math.PI;
    const stone = mesh(new THREE.SphereGeometry(0.018, 6, 4), C.stone);
    stone.position.copy(cup).add(new THREE.Vector3(0, 0.004, 0));
    sling.add(pouch, stone);
    inHand(g.userData.hands.right, sling);
  } },
  // Arquero griego tensando el arco: túnica de lino con broche al hombro y franja azul en el bajo,
  // pelo rizado con cinta, barba, tahalí y cinturón de cuero, carcaj a la espalda con flechas de
  // plumas blancas, brazal de cuero en el brazo del arco y sandalias atadas hasta la rodilla
  arquero: { color: '#e6dcc4', bareArms: true, belt: '#6b4326', hair: HAIR[2], arms: ['abajo', 'abajo'], extra: (g) => {
    const leather = '#6b4326', wood = '#6b3f22', V = (x, y, z) => new THREE.Vector3(x, y, z);
    curlyHead(g);
    // Manto de lino sobre el hombro izquierdo, con su broche de bronce y el borde azul; franja azul
    // en el bajo de la túnica, tahalí y el cabo del cinturón
    g.add(box(0.045, 0.15, 0.1, '#ece3cf', 0.105, 0.29, 0), box(0.047, 0.014, 0.102, '#4a5f94', 0.105, 0.29, 0));
    const brooch = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 8), BRONZE_C);
    brooch.rotation.x = Math.PI / 2;
    brooch.position.set(0.07, 0.425, 0.06);
    g.add(brooch);
    g.add(cyl(0.1, 0.1, 0.014, 9, '#4a5f94', 0, 0.2, 0));
    const strap = box(0.02, 0.22, 0.012, leather, 0.01, 0.26, 0.08);
    strap.rotation.z = 0.62;
    g.add(strap, box(0.016, 0.09, 0.01, leather, 0.035, 0.24, 0.083));
    // Sandalias atadas por la pierna hasta la rodilla
    for (const sx of [-1, 1]) for (const y of [0.03, 0.065, 0.1, 0.135, 0.17]) g.add(cyl(0.027, 0.027, 0.009, 6, leather, sx * 0.04, y, 0));
    // Carcaj de cuero a la espalda, con las flechas asomando por encima del hombro derecho
    const quiver = new THREE.Group();
    quiver.add(cyl(0.032, 0.028, 0.2, 7, '#5a3820', 0, 0, 0));
    for (const y of [0.04, 0.16]) quiver.add(cyl(0.034, 0.034, 0.012, 7, leather, 0, y, 0));
    for (const [dx, dz] of [[-0.012, 0], [0.012, 0.006], [0, -0.012], [0.004, 0.012]]) {
      quiver.add(cyl(0.003, 0.003, 0.08, 4, '#c9a26a', dx, 0.2, dz));
      quiver.add(box(0.004, 0.035, 0.018, '#f2ede2', dx, 0.25, dz));
    }
    quiver.position.set(-0.03, 0.23, -0.085);
    quiver.rotation.z = 0.4;
    g.add(quiver);
    // Listo para tirar: el brazo del arco bajo y adelantado, con su brazal de cuero
    const bowArm = g.userData.hands.right;
    bowArm.rotation.set(-0.5, 0, 0.5);
    bowArm.add(cyl(0.027, 0.027, 0.07, 6, '#5a3820', 0, -0.19, 0));
    // El otro brazo, doblado, con la mano en el pecho sujetando la flecha por el culatín
    g.userData.hands.left.visible = false;
    const nock = V(0.04, 0.35, 0.095);
    bentArm(g, V(-0.1, 0.43, 0), V(-0.15, 0.32, 0.05), nock, '#e8c39e');
    // El arco recurvo, inclinado (la punta de arriba hacia fuera), con ataduras doradas
    const grip = V(0.2, 0.27, 0.09);
    const up = V(0.5, 0.866, 0), out = V(0.866, -0.5, 0);
    const at = (t, b) => grip.clone().addScaledVector(up, t).addScaledVector(out, b);
    const limb = [[0, 0], [0.07, 0.022], [0.14, 0.03], [0.2, 0.018], [0.24, 0.028]];
    for (const sy of [1, -1]) {
      for (let k = 1; k < limb.length; k++) tileRod(g, at(sy * limb[k - 1][0], limb[k - 1][1]), at(sy * limb[k][0], limb[k][1]), 0.0085, wood, 0.0075);
      const wrap = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.01, 6), '#d8b45a');
      wrap.position.copy(at(sy * 0.09, 0.024));
      wrap.quaternion.setFromUnitVectors(UP, up);
      g.add(wrap);
    }
    // La cuerda, de cada punta a la mano, y la flecha cruzando el arco hacia abajo
    for (const sy of [1, -1]) tileRod(g, at(sy * 0.24, 0.028), nock, 0.0025, '#e8e2d0');
    const dir = grip.clone().sub(nock).normalize();
    const point = grip.clone().addScaledVector(dir, 0.13);
    tileRod(g, nock, point, 0.004, '#c9a26a');
    const head = mesh(new THREE.ConeGeometry(0.011, 0.035, 4), '#8a8f96');
    head.position.copy(point).addScaledVector(dir, 0.015);
    head.quaternion.setFromUnitVectors(UP, dir);
    g.add(head);
    tileRod(g, nock.clone().addScaledVector(dir, 0.012), nock.clone().addScaledVector(dir, 0.05), 0.009, '#f2ede2', 0.004);
  } },
  // Espadachín griego: túnica de lino sin mangas, correas cruzadas, cinturón ancho con la vaina
  // al costado, casco de bronce con cresta y carrilleras, sandalias atadas hasta la rodilla,
  // espada de hoja ancha al frente y escudo redondo con banda azul
  espadachin: { color: '#e6dcc4', bareArms: true, belt: '#6b4326', helmet: 'atico', crest: '#a8822e', hair: HAIR[1], arms: ['adelante', 'adelante'], extra: (g) => {
    const leather = '#6b4326';
    // Barba corta, con la cara al aire, y la punta de la cresta curvada hacia delante
    g.add(box(0.08, 0.026, 0.03, HAIR[1], 0, 0.476, 0.03), box(0.04, 0.008, 0.012, HAIR[1], 0, 0.505, 0.056));
    g.add(box(0.022, 0.03, 0.035, '#a8822e', 0, 0.61, 0.085));
    // Dos correas cruzadas en el pecho y la hebilla del cinturón
    for (const rz of [-0.62, 0.62]) {
      const strap = box(0.02, 0.22, 0.012, leather, 0, 0.26, 0.08);
      strap.rotation.z = rz;
      g.add(strap);
    }
    g.add(box(0.03, 0.022, 0.012, BRONZE_C, 0.015, 0.321, 0.082));
    // La vaina colgando a la cadera izquierda, con su contera de bronce
    const sheath = new THREE.Group();
    sheath.add(box(0.025, 0.17, 0.018, leather, 0, -0.17, 0), box(0.027, 0.035, 0.02, BRONZE_C, 0, -0.17, 0), box(0.05, 0.012, 0.02, BRONZE_C, 0, 0, 0));
    sheath.position.set(-0.075, 0.33, 0.06);
    sheath.rotation.z = 0.35;
    g.add(sheath);
    // Sandalias atadas por la pierna hasta la rodilla
    for (const sx of [-1, 1]) for (const y of [0.03, 0.065, 0.1, 0.135, 0.17]) g.add(cyl(0.027, 0.027, 0.009, 6, leather, sx * 0.04, y, 0));
    // La espada en la mano derecha, de hoja ancha en forma de hoja, apuntando al frente
    const sword = new THREE.Group();
    sword.add(cyl(0.011, 0.011, 0.05, 5, '#5e3b1c', 0, -0.03, 0));
    const pommel = mesh(new THREE.SphereGeometry(0.014, 6, 4), BRONZE_C);
    pommel.position.y = 0.025;
    sword.add(pommel, box(0.06, 0.012, 0.02, BRONZE_C, 0, -0.045, 0));
    const blade = mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.2, 4), '#c9b27a');
    blade.position.y = -0.15;
    blade.scale.z = 0.25;
    const tip = mesh(new THREE.ConeGeometry(0.022, 0.06, 4), '#c9b27a');
    tip.position.y = -0.28;
    tip.rotation.x = Math.PI;
    tip.scale.z = 0.25;
    sword.add(blade, tip);
    // El brazo, adelantado y abierto hacia fuera; la hoja, hacia fuera y algo arriba (se gira en
    // coordenadas del mundo y se pasa a las del brazo)
    const arm = g.userData.hands.right;
    arm.rotation.set(-0.95, 0, 0.8);
    const aim = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0.8, 0.3, 0.5).normalize());
    sword.quaternion.copy(arm.quaternion.clone().invert().multiply(aim));
    inHand(arm, sword, -0.21);
    bandedShield(g);
  } },
  // Hoplita: coraza musculada de bronce sobre quitón de lino con greca azul, faldellín de tiras de
  // cuero, manto azul oscuro, casco corintio con penacho azul, grebas, espada al costado, lanza
  // larga en la mano derecha y el gran escudo azul con el sol de Vergina
  hoplita: { color: '#ece4d0', sleeve: '#ece4d0', cuirass: true, pteruges: '#6b4326', belt: '#5a3820', greaves: true, helmet: 'corintio', crest: '#1f2a4d', cloak: '#2c3a66', arms: ['abajo', 'abajo'], extra: (g) => {
    const leather = '#6b4326', shade = '#a88a3e';
    // Músculos de la coraza: pectorales y abdominales en relieve
    for (const sx of [-1, 1]) g.add(box(0.05, 0.035, 0.012, shade, sx * 0.03, 0.37, 0.068));
    for (const y of [0.31, 0.335]) for (const sx of [-1, 1]) g.add(box(0.026, 0.018, 0.01, shade, sx * 0.016, y, 0.074));
    // Rosetas de bronce en las hombreras
    for (const sx of [-1, 1]) {
      const r = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 8), '#d8b45a');
      r.rotation.x = Math.PI / 2;
      r.position.set(sx * 0.06, 0.43, 0.05);
      g.add(r);
    }
    // Greca azul en el bajo del quitón
    g.add(cyl(0.1, 0.1, 0.018, 9, '#2c3a66', 0, 0.198, 0), cyl(0.101, 0.101, 0.005, 9, '#d8c49a', 0, 0.212, 0));
    // Tahalí cruzado y la espada envainada a la cadera izquierda
    const strap = box(0.02, 0.22, 0.012, leather, 0.01, 0.26, 0.08);
    strap.rotation.z = -0.62;
    g.add(strap, box(0.03, 0.022, 0.012, BRONZE_C, 0.015, 0.321, 0.082));
    const sheath = new THREE.Group();
    sheath.add(box(0.025, 0.16, 0.018, leather, 0, -0.16, 0), box(0.027, 0.03, 0.02, BRONZE_C, 0, -0.16, 0), box(0.05, 0.012, 0.02, BRONZE_C, 0, 0, 0));
    sheath.position.set(-0.075, 0.33, 0.06);
    sheath.rotation.z = 0.35;
    g.add(sheath);
    // Sandalias atadas al tobillo
    for (const sx of [-1, 1]) g.add(cyl(0.027, 0.027, 0.01, 6, leather, sx * 0.04, 0.025, 0));
    // Penacho grande de crin azul, cayendo por la nuca, y el manto azul sobre los hombros
    g.add(box(0.03, 0.08, 0.17, '#1f2a4d', 0, 0.6, -0.01), box(0.03, 0.1, 0.05, '#1f2a4d', 0, 0.53, -0.09));
    for (const sx of [-1, 1]) g.add(box(0.06, 0.03, 0.1, '#2c3a66', sx * 0.075, 0.425, -0.02));
    longSpear(g, 0.78);
    sunShield(g);
  } },
  // Bárbaro: a pecho descubierto y con pintura de guerra roja, melena con moño alto y barba larga,
  // capa de pieles sobre los hombros con un collar de colmillos, correa cruzada con su anilla de
  // bronce, faldellín de pieles con el paño rojo delante, botas con vuelta de piel y correas, la
  // maza de pinchos empuñada con el brazo bajo y la cabeza en alto, y el escudo redondo de tablas
  // con el emblema rojo y el umbo de hierro
  barbaro: { color: BARB.skin, skin: BARB.skin, bareArms: true, beard: true, hair: BARB.hair, arms: ['abajo', 'adelante'], extra: (g) => {
    barbarianBody(g);
    const { leather, red, iron, wood, bone } = BARB;
    // El brazal de cuero con púas de hueso en el brazo de la maza
    const hands = g.userData.hands;
    const bracer = new THREE.Group();
    bracer.add(cyl(0.026, 0.026, 0.06, 6, leather, 0, -0.03, 0));
    for (const a of [0, 2.1, 4.2]) {
      const sp = mesh(new THREE.ConeGeometry(0.008, 0.04, 4), bone);
      sp.position.set(Math.sin(a) * 0.03, -0.01, Math.cos(a) * 0.03);
      sp.rotation.set(Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2);
      bracer.add(sp);
    }
    inHand(hands.right, bracer, -0.13);
    // La maza de pinchos, en alto: mango con flejes de hierro y la cabeza de madera erizada de pinchos
    const club = new THREE.Group();
    club.add(cyl(0.016, 0.02, 0.2, 6, wood, 0, -0.2, 0));
    for (const y of [-0.05, -0.1, -0.15]) club.add(cyl(0.023, 0.023, 0.014, 6, iron, 0, y - 0.007, 0));
    const head = mesh(new THREE.DodecahedronGeometry(0.058, 0), wood);
    head.position.y = -0.25;
    head.scale.set(1, 1.35, 1);
    club.add(head);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const up = k % 2 ? 0.3 : -0.3;
      const spike = mesh(new THREE.ConeGeometry(0.014, 0.05, 4), bone);
      const dir = new THREE.Vector3(Math.sin(a), up, Math.cos(a)).normalize();
      spike.position.set(dir.x * 0.055, -0.25 + dir.y * 0.07, dir.z * 0.055);
      spike.quaternion.setFromUnitVectors(UP, dir);
      club.add(spike);
    }
    const crown = mesh(new THREE.ConeGeometry(0.014, 0.055, 4), bone);
    crown.rotation.x = Math.PI;
    crown.position.y = -0.34;
    club.add(crown);
    inHand(hands.right, club, -0.2);
    // El brazo de la maza, bajo y algo adelantado; la maza, empuñada con la cabeza en alto y hacia fuera
    hands.right.rotation.set(-0.35, 0, 0.3);
    const aim = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0.5, 0.85, 0.25).normalize());
    club.quaternion.copy(hands.right.quaternion.clone().invert().multiply(aim));
    // El escudo redondo de tablas oscuras, con el borde y el umbo de hierro y el emblema rojo
    const sh = new THREE.Group();
    const R = 0.15;
    const disc = mesh(new THREE.CylinderGeometry(R, R, 0.022, 16), wood);
    disc.rotation.x = Math.PI / 2;
    sh.add(disc);
    for (const dx of [-R * 0.5, 0, R * 0.5]) sh.add(box(0.005, Math.sqrt(R * R - dx * dx) * 1.9, 0.004, '#3e2614', dx, -Math.sqrt(R * R - dx * dx) * 0.95, 0.012));
    const rim = mesh(new THREE.TorusGeometry(R, 0.014, 5, 16), iron);
    rim.position.z = 0.008;
    sh.add(rim);
    const emblem = mesh(new THREE.TorusGeometry(R * 0.55, 0.018, 5, 16, Math.PI * 1.6), red);
    emblem.position.z = 0.014;
    emblem.rotation.z = 0.6;
    sh.add(emblem);
    for (const a of [0.6, 0.6 + Math.PI * 1.6]) {
      const hook = box(0.03, 0.05, 0.004, red, Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55 - 0.025, 0.014);
      hook.rotation.z = a;
      sh.add(hook);
    }
    const boss = mesh(new THREE.SphereGeometry(R * 0.26, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), iron);
    boss.rotation.x = Math.PI / 2;
    boss.position.z = 0.012;
    sh.add(boss);
    sh.position.set(-0.13, 0.3, 0.19);
    sh.rotation.y = -0.25;
    g.add(sh);
  } },
  // Arquero bárbaro: como el guerrero (pintura de guerra, melena con moño, pieles, faldellín y
  // botas), con el arco tensado y apuntando (madera con vendas rojas y púas de hueso), la flecha
  // montada y el carcaj de flechas de plumas rojas a la espalda
  arquero_barbaro: { color: BARB.skin, skin: BARB.skin, bareArms: true, beard: true, hair: BARB.hair, arms: ['abajo', 'abajo'], extra: (g) => {
    barbarianBody(g);
    const { leather, red, iron, bone } = BARB;
    const bowWood = '#6b3f22';
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const down = V(0, -1, 0);
    const hands = g.userData.hands;
    // El brazo del arco, estirado hacia delante; el de la cuerda, recogido junto a la cara
    const grip = V(-0.1, 0.44, 0.21);
    const draw = V(0.0, 0.46, 0.05);
    for (const [armG, to] of [[hands.left, grip], [hands.right, draw]]) {
      const dir = to.clone().sub(armG.position);
      armG.rotation.set(0, 0, 0);
      armG.quaternion.setFromUnitVectors(down, dir.clone().normalize());
      armG.scale.y = dir.length() / 0.21;
    }
    // Brazales de cuero en los dos antebrazos
    for (const armG of [hands.left, hands.right]) {
      const b = cyl(0.026, 0.026, 0.05, 6, leather, 0, 0, 0);
      inHand(armG, b, -0.15);
    }
    // El arco: un arco de madera con la empuñadura en la mano, mirando hacia donde apunta
    const aim = grip.clone().sub(draw).normalize();
    const bow = new THREE.Group();
    const R = 0.2;
    const span = 1.1;
    const limb = mesh(new THREE.TorusGeometry(R, 0.011, 5, 18, span * 2), bowWood);
    limb.rotation.set(0, -Math.PI / 2, -span, 'YXZ');
    limb.position.z = -R;
    bow.add(limb);
    const at = (a, r = R) => V(0, Math.sin(a) * r, -R + Math.cos(a) * r);
    for (const a of [-0.85, -0.35, 0, 0.35, 0.85]) {
      const wrap = box(0.03, 0.028, 0.03, red, 0, 0, 0);
      wrap.position.copy(at(a));
      wrap.position.y -= 0.014;
      wrap.rotation.x = -a;
      bow.add(wrap);
    }
    for (const a of [-0.6, 0.6, -1.0, 1.0]) {
      const spike = mesh(new THREE.ConeGeometry(0.008, 0.04, 4), bone);
      spike.position.copy(at(a, R + 0.015));
      spike.quaternion.setFromUnitVectors(UP, V(0, Math.sin(a), Math.cos(a)));
      bow.add(spike);
    }
    bow.position.copy(grip);
    bow.quaternion.setFromUnitVectors(V(0, 0, 1), aim);
    g.add(bow);
    bow.updateMatrix();
    // La cuerda, de las puntas del arco a la mano que la tensa
    for (const a of [-span, span]) tileRod(g, at(a).applyMatrix4(bow.matrix), draw, 0.003, '#e8dcc0');
    // La flecha montada: asta, punta de hierro y plumas rojas
    const tip = grip.clone().addScaledVector(aim, 0.1);
    tileRod(g, draw, tip, 0.005, '#8a5a30');
    const head = mesh(new THREE.ConeGeometry(0.012, 0.04, 4), iron);
    head.position.copy(tip).addScaledVector(aim, 0.02);
    head.quaternion.setFromUnitVectors(UP, aim);
    g.add(head);
    for (const sx of [-1, 1]) {
      const fl = box(0.004, 0.018, 0.04, red, 0, 0, 0);
      fl.position.copy(draw).addScaledVector(aim, 0.03).add(V(sx * 0.008, 0, 0));
      fl.quaternion.setFromUnitVectors(V(0, 0, 1), aim);
      g.add(fl);
    }
    // El carcaj a la espalda, inclinado, con las flechas asomando
    const quiver = new THREE.Group();
    quiver.add(cyl(0.032, 0.026, 0.2, 7, leather, 0, -0.1, 0), cyl(0.034, 0.034, 0.016, 7, '#3a2414', 0, 0.09, 0));
    for (const [x, z, col] of [[-0.012, -0.01, red], [0.012, 0.0, '#ddd0b2'], [0, 0.014, red], [0.016, -0.014, red]]) {
      quiver.add(cyl(0.004, 0.004, 0.1, 4, '#8a5a30', x, 0.08, z));
      quiver.add(box(0.004, 0.035, 0.02, col, x, 0.16, z));
    }
    quiver.position.set(0.06, 0.4, -0.085);
    quiver.rotation.set(0.25, 0, -0.45);
    g.add(quiver);
  } },
  // Berserker: la élite de los bárbaros, en plena furia. Como el guerrero (pintura de guerra, melena
  // con moño, pieles, faldellín y botas), con más pintura roja por el pecho, la boca abierta en un
  // grito, hombreras de piel con cuernos, la faja roja ondeando del cinturón y un hacha de bronce en
  // cada mano, con el mango vendado de rojo
  berserker: { color: BARB.skin, skin: BARB.skin, bareArms: true, beard: true, hair: BARB.hair, arms: ['abajo', 'abajo'], extra: (g) => {
    barbarianBody(g);
    const { fur, furDark, leather, red, wood, bone } = BARB;
    const bronze = '#b8893a';
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const down = V(0, -1, 0);
    // Más pintura: franjas rojas por el pecho y el vientre
    g.add(box(0.02, 0.12, 0.012, red, -0.03, 0.29, 0.074), box(0.02, 0.1, 0.012, red, 0.035, 0.27, 0.074));
    // La boca abierta, gritando, entre la barba
    g.add(box(0.03, 0.022, 0.012, '#3a1410', 0, 0.495, 0.064), box(0.024, 0.006, 0.006, '#efe6d2', 0, 0.505, 0.07));
    // Hombreras de piel con un cuerno en cada una
    for (const sx of [-1, 1]) {
      const pad = mesh(new THREE.DodecahedronGeometry(0.05, 0), sx < 0 ? furDark : fur);
      pad.position.set(sx * 0.11, 0.45, 0);
      pad.scale.set(1.1, 0.7, 1);
      g.add(pad);
      const horn = mesh(new THREE.ConeGeometry(0.014, 0.07, 5), bone);
      horn.position.set(sx * 0.12, 0.5, -0.005);
      horn.rotation.z = sx * -0.5;
      g.add(horn, cyl(0.017, 0.017, 0.01, 6, bronze, sx * 0.112, 0.468, -0.005));
    }
    // La faja roja anudada al cinturón, con los cabos ondeando al costado
    for (const [y, r, len] of [[0.25, -0.5, 0.11], [0.235, -0.9, 0.1]]) {
      const tail = box(0.03, len, 0.008, red, 0, 0, 0);
      tail.position.set(-0.1, y - len / 2 + 0.02, 0.04);
      tail.rotation.set(0.2, 0, r);
      g.add(tail);
    }
    // Los brazos en alto y abiertos, en plena furia (uno más arriba que el otro)
    const hands = g.userData.hands;
    for (const [armG, dir] of [[hands.right, V(0.75, 0.25, 0.3)], [hands.left, V(-0.6, 0.6, 0.25)]]) {
      armG.rotation.set(0, 0, 0);
      armG.quaternion.setFromUnitVectors(down, dir.normalize());
      // Brazales de cuero con un ribete de piel
      inHand(armG, cyl(0.026, 0.026, 0.05, 6, leather, 0, 0, 0), -0.15);
      inHand(armG, cyl(0.03, 0.03, 0.014, 6, fur, 0, 0, 0), -0.12);
    }
    // Un hacha en cada mano: mango vendado de rojo con pomo de bronce, y la gran hoja en media luna
    const axe = () => {
      const a = new THREE.Group();
      a.add(cyl(0.012, 0.014, 0.3, 6, wood, 0, -0.06, 0));
      for (const y of [0.06, 0.12, 0.18]) a.add(cyl(0.016, 0.016, 0.03, 6, red, 0, y - 0.015, 0));
      a.add(cyl(0.02, 0.02, 0.02, 6, bronze, 0, -0.07, 0), cyl(0.018, 0.018, 0.014, 6, bronze, 0, 0.2, 0));
      // (la hoja: se ensancha desde el mango y acaba en un filo curvo, con las puntas hacia atrás)
      const shape = new THREE.Shape();
      const pts = [[0, -0.035], [0.035, -0.045], [0.07, -0.075], [0.085, -0.045], [0.092, 0], [0.085, 0.045], [0.07, 0.075], [0.035, 0.045], [0, 0.035]];
      pts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false });
      geo.translate(0, 0, -0.006);
      const blade = mesh(geo, bronze);
      blade.position.set(0.008, 0.2, 0);
      a.add(blade);
      // El filo, algo más claro
      const edge = box(0.006, 0.14, 0.014, '#d8b25a', 0.092, 0.2 - 0.07, 0);
      a.add(edge);
      a.add(box(0.03, 0.05, 0.022, bronze, -0.012, 0.185, 0));
      const spike = mesh(new THREE.ConeGeometry(0.012, 0.04, 4), bronze);
      spike.position.set(0, 0.255, 0);
      a.add(spike);
      return a;
    };
    for (const [armG, up, out] of [[hands.right, V(0.35, 1, 0.15), 1], [hands.left, V(-0.3, 1, 0.15), -1]]) {
      const a = axe();
      a.scale.x = out;
      inHand(armG, a, -0.21);
      // (el mango hacia arriba y algo hacia fuera, la hoja mirando afuera)
      const aim = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up.normalize());
      a.quaternion.copy(armG.quaternion.clone().invert().multiply(aim));
    }
  } },
  // Élites
  // Espartano: casco corintio con un gran penacho negro y rojo, barba, capa roja sobre los hombros,
  // coraza musculada de bronce, faldellín de cuero sobre lino blanco, brazales, grebas y sandalias;
  // la lanza baja apuntando al frente y el gran escudo de bronce con la lambda roja
  espartano: { color: '#ece4d0', sleeve: '#ece4d0', cuirass: true, pteruges: '#6b4326', belt: '#5a3820', greaves: true, helmet: 'corintio', crest: '#1a1512', cloak: '#9e1f17', beard: true, hair: '#2a2018', arms: ['abajo', 'abajo'], extra: (g) => {
    const red = '#9e1f17', leather = '#6b4326', shade = '#a88a3e', V = (x, y, z) => new THREE.Vector3(x, y, z);
    // Penacho alto de crin negra con una franja roja, cayendo por la nuca
    g.add(box(0.034, 0.1, 0.18, '#1a1512', 0, 0.6, -0.01), box(0.036, 0.03, 0.182, red, 0, 0.64, -0.01), box(0.03, 0.12, 0.05, '#1a1512', 0, 0.5, -0.095));
    // Capa roja sobre los hombros y cayendo por el costado derecho
    for (const sx of [-1, 1]) g.add(box(0.065, 0.035, 0.11, red, sx * 0.075, 0.425, -0.015));
    g.add(box(0.04, 0.3, 0.09, red, 0.115, 0.13, -0.04));
    // Músculos de la coraza
    for (const sx of [-1, 1]) g.add(box(0.05, 0.035, 0.012, shade, sx * 0.03, 0.37, 0.068));
    for (const y of [0.31, 0.335]) for (const sx of [-1, 1]) g.add(box(0.026, 0.018, 0.01, shade, sx * 0.016, y, 0.074));
    // Brazales de cuero y sandalias
    for (const hand of [g.userData.hands.right, g.userData.hands.left]) hand.add(cyl(0.026, 0.026, 0.06, 6, leather, 0, -0.18, 0));
    for (const sx of [-1, 1]) g.add(cyl(0.027, 0.027, 0.01, 6, leather, sx * 0.04, 0.025, 0));
    // La lanza, baja y apuntando al frente, en la mano derecha
    g.userData.hands.right.rotation.set(-0.5, 0, 0.15);
    const hand = V(0.13, 0.246, 0.1), dir = V(-0.15, -0.18, 1).normalize();
    const butt = hand.clone().addScaledVector(dir, -0.42), tipBase = hand.clone().addScaledVector(dir, 0.42);
    tileRod(g, butt, tipBase, 0.01, '#6b3f22', 0.009);
    g.add(cyl(0.006, 0.014, 0.045, 5, BRONZE_C, butt.x, butt.y - 0.02, butt.z));
    const tip = mesh(new THREE.ConeGeometry(0.024, 0.13, 4), '#c9ced6');
    tip.position.copy(tipBase).addScaledVector(dir, 0.065);
    tip.quaternion.setFromUnitVectors(UP, dir);
    tip.scale.set(1, 1, 0.45);
    g.add(tip);
    lambdaShield(g);
  } },
  // Arquero cretense tensando el arco: casco de bronce con remate, coraza musculada, túnica y
  // manto azules con greca, faldellín de cuero, brazales y grebas de bronce, carcaj de plumas rojas
  // a la espalda y otro a la cadera, espada al costado y un gran arco recurvo
  sagitario: { color: '#3b6fb0', sleeve: '#3b6fb0', cuirass: true, pteruges: '#6b4326', belt: '#5a3820', greaves: true, helmet: 'corintio', cloak: '#3b6fb0', beard: true, hair: '#2a2018', arms: ['abajo', 'abajo'], extra: (g) => {
    const leather = '#6b4326', blue = '#3b6fb0', shade = '#a88a3e', wood = '#7a4a22', V = (x, y, z) => new THREE.Vector3(x, y, z);
    // Remate del casco y manto azul sobre los hombros, con el borde claro
    g.add(cyl(0.004, 0.012, 0.04, 5, BRONZE_C, 0, 0.6, 0));
    for (const sx of [-1, 1]) g.add(box(0.065, 0.035, 0.11, blue, sx * 0.075, 0.425, -0.015));
    g.add(box(0.2, 0.012, 0.03, '#9cc2e6', 0, 0.075, -0.09));
    // Músculos de la coraza y la greca en el bajo de la túnica
    for (const sx of [-1, 1]) g.add(box(0.05, 0.035, 0.012, shade, sx * 0.03, 0.37, 0.068));
    g.add(cyl(0.1, 0.1, 0.012, 9, '#9cc2e6', 0, 0.2, 0));
    // Tahalí y espada al costado, carcaj pequeño a la cadera, sandalias
    const strap = box(0.02, 0.22, 0.012, leather, 0.01, 0.26, 0.08);
    strap.rotation.z = -0.62;
    g.add(strap);
    const sheath = box(0.024, 0.17, 0.018, leather, 0, 0, 0);
    sheath.position.set(-0.075, 0.22, 0.06);
    sheath.rotation.z = 0.3;
    g.add(sheath);
    const hipQuiver = cyl(0.022, 0.02, 0.12, 6, '#5a3820', 0.09, 0.2, 0.03);
    hipQuiver.rotation.z = -0.3;
    g.add(hipQuiver);
    for (const dx of [0, 0.012]) g.add(box(0.004, 0.03, 0.016, '#a8231a', 0.115 + dx, 0.33, 0.03));
    for (const sx of [-1, 1]) g.add(cyl(0.027, 0.027, 0.01, 6, leather, sx * 0.04, 0.025, 0));
    // Carcaj grande a la espalda, con flechas de plumas rojas asomando por el hombro
    const quiver = new THREE.Group();
    quiver.add(cyl(0.034, 0.03, 0.22, 7, '#5a3820', 0, 0, 0), cyl(0.036, 0.036, 0.014, 7, BRONZE_C, 0, 0.19, 0));
    for (const [dx, dz] of [[-0.012, 0], [0.012, 0.006], [0, -0.012], [0.004, 0.012]]) {
      quiver.add(cyl(0.003, 0.003, 0.08, 4, '#c9a26a', dx, 0.21, dz));
      quiver.add(box(0.004, 0.035, 0.018, '#a8231a', dx, 0.26, dz));
    }
    quiver.position.set(-0.04, 0.22, -0.085);
    quiver.rotation.z = 0.4;
    g.add(quiver);
    // El brazo del arco, extendido hacia el blanco, con su brazal de bronce
    const bowArm = g.userData.hands.right;
    bowArm.rotation.set(-0.15, 0, 1.85);
    bowArm.add(cyl(0.028, 0.026, 0.08, 6, BRONZE_C, 0, -0.19, 0));
    // El otro brazo, doblado, tirando de la cuerda hasta la mejilla, con su brazal
    g.userData.hands.left.visible = false;
    const nock = V(0.03, 0.495, 0.045), elbow = V(-0.19, 0.49, -0.085);
    bentArm(g, V(-0.1, 0.43, 0), elbow, nock, SKIN[0]);
    tileRod(g, elbow.clone().lerp(nock, 0.35), elbow.clone().lerp(nock, 0.8), 0.028, BRONZE_C, 0.026);
    // El gran arco recurvo, con las puntas vueltas y ataduras de cuero
    const grip = V(0.3, 0.495, 0.03);
    const limb = [[0, 0], [0.08, 0.025], [0.16, 0.034], [0.23, 0.02], [0.28, 0.034]];
    for (const sy of [1, -1]) {
      for (let k = 1; k < limb.length; k++) {
        const [y0, x0] = limb[k - 1], [y1, x1] = limb[k];
        tileRod(g, V(grip.x + x0, grip.y + sy * y0, grip.z), V(grip.x + x1, grip.y + sy * y1, grip.z), 0.009, wood, 0.008);
      }
      g.add(cyl(0.012, 0.012, 0.012, 6, leather, grip.x + 0.026, grip.y + sy * 0.1, grip.z));
    }
    // La cuerda y la flecha apuntando al blanco
    for (const sy of [1, -1]) tileRod(g, V(grip.x + 0.034, grip.y + sy * 0.28, grip.z), nock, 0.0025, '#e8e2d0');
    tileRod(g, nock, V(0.48, 0.495, 0.025), 0.004, '#c9a26a');
    const head = mesh(new THREE.ConeGeometry(0.01, 0.035, 4), BRONZE_C);
    head.position.set(0.495, 0.495, 0.025);
    head.rotation.z = -Math.PI / 2;
    g.add(head);
    for (const dz of [-0.008, 0.008]) g.add(box(0.04, 0.014, 0.003, '#a8231a', 0.05, 0.488, 0.045 + dz));
  } },
  pirata: { color: '#e8e2d0', belt: '#b8442f', helmet: 'panuelo', beard: true, hair: HAIR[2], arms: ['abajo', 'abajo'], extra: (g) => {
    const blade = box(0.025, 0.24, 0.05, '#c9ced6', 0.13, 0.04, 0.04);
    blade.rotation.z = 0.15;
    g.add(blade);
    g.add(box(0.06, 0.02, 0.06, C.gold, 0.13, 0.28, 0.04));
  } },
  // Tritón, guardián de las fosas: torso desnudo de piel verde marino, melena y barba de algas,
  // corona de coral, cinturón de escamas doradas, cola de pez enroscada en vez de piernas, una
  // caracola colgada a la cadera y el tridente de bronce en la mano
  triton: { color: TRITON.skin, skin: TRITON.skin, bareArms: true, tail: true, beard: true, hair: TRITON.hair, belt: '#c9a24a', arms: ['abajo', 'abajo'], extra: (g) => {
    fishTail(g);
    // Melena de algas cayendo por la espalda y la corona de coral
    g.add(box(0.11, 0.16, 0.03, TRITON.hair, 0, 0.42, -0.055), box(0.08, 0.06, 0.02, TRITON.hair, 0, 0.36, -0.06));
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const spike = mesh(new THREE.ConeGeometry(0.009, 0.045 + (k % 2) * 0.02, 4), k % 2 ? '#e0607a' : '#f08a5d');
      spike.position.set(Math.sin(a) * 0.055, 0.6, Math.cos(a) * 0.055);
      g.add(spike);
    }
    // Escamas en los hombros, como hombreras, y la caracola a la cadera
    for (const sx of [-1, 1]) g.add(box(0.06, 0.025, 0.09, TRITON.scale, sx * 0.075, 0.425, 0));
    const conch = mesh(new THREE.ConeGeometry(0.022, 0.07, 6), '#efe0c8');
    conch.position.set(-0.085, 0.29, 0.05);
    conch.rotation.z = -1.2;
    g.add(conch);
    trident(g, 0.74);
  } },
  // Sirena, la arquera de las fosas: piel nacarada, larga melena roja como el coral cayendo por la
  // espalda, diadema de conchas, collar de perlas, el pecho cubierto con dos conchas, cola de pez
  // violeta y un arco de coral rosa con la flecha montada
  sirena: { color: SIREN.skin, skin: SIREN.skin, female: true, bareArms: true, tail: true, hair: SIREN.hair, belt: '#e8d9a8', arms: ['abajo', 'abajo'], extra: (g) => {
    fishTail(g, { scale: SIREN.scale, scale2: SIREN.scale2, belly: SIREN.belly, fin: SIREN.fin });
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const down = V(0, -1, 0);
    // La melena, larga hasta la cintura, y unos mechones sobre los hombros
    g.add(box(0.12, 0.24, 0.035, SIREN.hair, 0, 0.4, -0.058), box(0.1, 0.08, 0.03, SIREN.hair, 0, 0.27, -0.06));
    for (const sx of [-1, 1]) g.add(box(0.02, 0.13, 0.05, SIREN.hair, sx * 0.064, 0.45, -0.01));
    // Diadema de conchas y collar de perlas
    for (let k = 0; k < 5; k++) {
      const a = (k - 2) * 0.45;
      const shell = mesh(new THREE.ConeGeometry(0.012, 0.03, 5), k % 2 ? '#f6dfe6' : '#f2b8c6');
      shell.position.set(Math.sin(a) * 0.06, 0.585, Math.cos(a) * 0.045);
      g.add(shell);
    }
    for (let k = 0; k < 7; k++) {
      const a = (k - 3) * 0.32;
      const pearl = mesh(new THREE.SphereGeometry(0.008, 5, 4), '#f8f4ec');
      pearl.position.set(Math.sin(a) * 0.05, 0.455 - Math.abs(k - 3) * 0.004, 0.035 + Math.cos(a) * 0.012);
      g.add(pearl);
    }
    // Las dos conchas del pecho, violetas como la cola, con su cordón de perlas
    for (const sx of [-1, 1]) {
      const c = mesh(new THREE.SphereGeometry(0.036, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), SIREN.scale2);
      c.rotation.x = Math.PI / 2;
      c.scale.set(1, 1, 0.55);
      c.position.set(sx * 0.034, 0.39, 0.05);
      g.add(c);
    }
    g.add(box(0.11, 0.008, 0.012, '#f8f4ec', 0, 0.39, 0.048));
    // El arco de coral: el brazo estirado hacia delante y el otro tensando la cuerda junto a la cara
    const hands = g.userData.hands;
    const grip = V(-0.1, 0.44, 0.21);
    const draw = V(0.0, 0.46, 0.05);
    for (const [armG, to] of [[hands.left, grip], [hands.right, draw]]) {
      const dir = to.clone().sub(armG.position);
      armG.rotation.set(0, 0, 0);
      armG.quaternion.setFromUnitVectors(down, dir.clone().normalize());
      armG.scale.y = dir.length() / 0.21;
    }
    const aim = grip.clone().sub(draw).normalize();
    const bow = new THREE.Group();
    const R = 0.19;
    const span = 1.05;
    const limb = mesh(new THREE.TorusGeometry(R, 0.012, 5, 18, span * 2), SIREN.coral);
    limb.rotation.set(0, -Math.PI / 2, -span, 'YXZ');
    limb.position.z = -R;
    bow.add(limb);
    const at = (a, r = R) => V(0, Math.sin(a) * r, -R + Math.cos(a) * r);
    // Ramitas de coral en las puntas y una perla en la empuñadura
    for (const a of [-span, span]) {
      const twig = mesh(new THREE.ConeGeometry(0.01, 0.05, 4), SIREN.coral);
      twig.position.copy(at(a, R + 0.02));
      twig.quaternion.setFromUnitVectors(UP, V(0, Math.sin(a), Math.cos(a)));
      bow.add(twig);
    }
    const knob = mesh(new THREE.SphereGeometry(0.016, 6, 5), '#f8f4ec');
    knob.position.copy(at(0));
    bow.add(knob);
    bow.position.copy(grip);
    bow.quaternion.setFromUnitVectors(V(0, 0, 1), aim);
    g.add(bow);
    bow.updateMatrix();
    for (const a of [-span, span]) tileRod(g, at(a).applyMatrix4(bow.matrix), draw, 0.003, '#e8f0f0');
    // La flecha: asta de caña y punta de concha afilada
    const tip = grip.clone().addScaledVector(aim, 0.1);
    tileRod(g, draw, tip, 0.005, '#c9b98a');
    const head = mesh(new THREE.ConeGeometry(0.013, 0.045, 4), '#f6dfe6');
    head.position.copy(tip).addScaledVector(aim, 0.022);
    head.quaternion.setFromUnitVectors(UP, aim);
    g.add(head);
  } },
};

// ── Mercenarios extranjeros: los pueblos que convivían con los griegos ──────────
// Cada uno con lo que lo distinguía: la pelta de media luna de los tracios, el gran escudo de mimbre
// de los persas, la sarisa macedonia, el escudo largo y el torques de los gálatas…

/** Haz de jabalinas en la mano derecha, inclinadas hacia delante. */
function javelins(g, n = 3) {
  for (let k = 0; k < n; k++) {
    const x = 0.12 + k * 0.012, z = 0.03 + k * 0.012;
    const a = new THREE.Vector3(x, 0.08, z - 0.06), b = new THREE.Vector3(x + 0.02, 0.62, z + 0.08);
    tileRod(g, a, b, 0.006, '#7a5a32');
    const tip = mesh(new THREE.ConeGeometry(0.012, 0.05, 4), IRON);
    tip.position.copy(b).add(new THREE.Vector3(0.002, 0.025, 0.006));
    g.add(tip);
  }
}

/** La pelta tracia: escudo de mimbre en forma de media luna, con el borde de cuero. */
function pelta(g, color = '#b88a4a') {
  const sh = new THREE.Group();
  const body = mesh(new THREE.TorusGeometry(0.1, 0.055, 4, 14, Math.PI * 1.35), color);
  body.scale.z = 0.25;
  body.rotation.z = Math.PI * 1.32;
  const rim = mesh(new THREE.TorusGeometry(0.155, 0.01, 4, 14, Math.PI * 1.35), LEATHER);
  rim.rotation.z = Math.PI * 1.32;
  sh.add(body, rim);
  sh.position.set(-0.15, 0.3, 0.09);
  sh.rotation.y = -0.45;
  g.add(sh);
}

/** Escudo largo ovalado (el thureos celta o el escudo itálico), de madera pintada con umbo. */
function ovalShield(g, color = '#3f6a3a', boss = IRON, stripe = '#d8c49a') {
  const sh = new THREE.Group();
  const face = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.024, 16), color);
  face.rotation.x = Math.PI / 2;
  face.scale.set(1, 1, 1.75);
  // (la nervadura del centro, a lo largo)
  const rib = box(0.02, 0.016, 0.3, stripe, 0, 0.014, 0);
  rib.rotation.x = Math.PI / 2;
  sh.add(face, rib);
  const umbo = mesh(new THREE.SphereGeometry(0.035, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), boss);
  umbo.rotation.x = Math.PI / 2;
  umbo.position.z = 0.016;
  sh.add(umbo);
  sh.position.set(-0.15, 0.27, 0.09);
  sh.rotation.y = -0.4;
  g.add(sh);
}

/** El spara persa: un gran escudo rectangular de mimbre, apoyado delante. */
function spara(g) {
  const sh = new THREE.Group();
  sh.add(box(0.17, 0.36, 0.02, '#c9a86a', 0, 0, 0));
  for (const y of [-0.12, -0.04, 0.04, 0.12]) sh.add(box(0.175, 0.012, 0.022, '#9a7a44', 0, y, 0));
  sh.add(box(0.18, 0.026, 0.026, '#6b4fa0', 0, 0.18, 0));
  // (al costado izquierdo, girado hacia fuera: deja ver al guerrero)
  sh.position.set(-0.17, 0.22, 0.06);
  sh.rotation.y = -0.9;
  g.add(sh);
}

/** Espada recta en la mano derecha, de punta al frente. */
function shortSword(g, blade = '#c9ced6', length = 0.2) {
  const arm = g.userData.hands.right;
  arm.rotation.set(-0.9, 0, 0.6);
  const sword = new THREE.Group();
  sword.add(cyl(0.011, 0.011, 0.05, 5, '#5e3b1c', 0, -0.03, 0), box(0.05, 0.012, 0.02, BRONZE_C, 0, -0.055, 0));
  const b = mesh(new THREE.CylinderGeometry(0.01, 0.018, length, 4), blade);
  b.position.y = -0.06 - length / 2;
  b.scale.z = 0.25;
  sword.add(b);
  inHand(arm, sword, -0.21);
}

/** La sarisa: una pica larguísima, en alto y algo inclinada hacia delante (como en marcha). */
function sarissa(g) {
  const a = new THREE.Vector3(0.135, 0.02, -0.02), b = new THREE.Vector3(0.16, 0.98, 0.22);
  tileRod(g, a, b, 0.009, '#7a3f22');
  const dir = b.clone().sub(a).normalize();
  const tip = mesh(new THREE.ConeGeometry(0.02, 0.1, 4), IRON);
  tip.position.copy(b).addScaledVector(dir, 0.05);
  tip.quaternion.setFromUnitVectors(UP, dir);
  g.add(tip);
}

/** El torques de oro al cuello de los celtas. */
function torc(g) {
  const t = mesh(new THREE.TorusGeometry(0.05, 0.008, 5, 14), '#e2b843');
  t.rotation.x = Math.PI / 2;
  t.position.set(0, 0.445, 0.005);
  g.add(t);
}

Object.assign(TROOPS, {
  // Peltasta tracio: túnica roja, la zeira (manto a rayas) y el gorro de piel de zorro; jabalinas y pelta
  peltasta: { color: '#a8321f', top: '#a8321f', bareArms: true, belt: '#5a3820', helmet: 'gorro', cloak: '#d9a441', beard: true, hair: HAIR[3], arms: ['abajo', 'abajo'], extra: (g) => {
    for (const y of [0.0, 0.12, 0.24]) g.add(box(0.205, 0.02, 0.028, '#3f5f9a', 0, y, -0.078));
    for (const sx of [-1, 1]) g.add(cyl(0.03, 0.03, 0.12, 6, '#8a6a44', sx * 0.04, 0.07, 0));
    javelins(g);
    pelta(g);
  } },
  // Guerrero ilirio: casco de bronce, túnica clara con franjas, la sica curva y el escudo redondo
  ilirio: { color: '#e0d4b8', bareArms: true, belt: '#5a3820', helmet: 'atico', hair: HAIR[1], beard: true, arms: ['adelante', 'abajo'], extra: (g) => {
    for (const y of [0.2, 0.24]) g.add(cyl(0.1, 0.1, 0.012, 9, '#7a2a1e', 0, y, 0));
    shortSword(g, '#b8bcc4', 0.17);
    woodShield(g, 0.14);
  } },
  // Hoplita cario: coraza de lino, casco corintio con el penacho rojo (dicen que lo inventaron ellos),
  // lanza larga y escudo de bronce con el emblema rojo
  cario: { color: '#e6dcc4', sleeve: '#e6dcc4', cuirass: true, cuirassColor: '#e9e0c8', pteruges: '#e9e0c8', belt: '#5a3820', greaves: true, helmet: 'corintio', crest: '#a8231a', cloak: '#7a2a1e', arms: ['abajo', 'abajo'], extra: (g) => {
    longSpear(g, 0.74);
    aspis(g, BRONZE_C, '#a8231a');
  } },
  // Sparabara persa: túnica larga púrpura, gorro blando, barba; el spara de mimbre y una lanza corta
  sparabara: { color: '#6b4fa0', long: true, skirt: '#5a3f8a', belt: '#c9a24a', helmet: 'gorro', beard: true, hair: '#1f1a17', skin: SKIN[2], arms: ['abajo', 'abajo'], extra: (g) => {
    spear(g, 0.7);
    spara(g);
  } },
  // Hondero balear: casi sin ropa, con tres hondas (una al cuello, otra en la cintura y la de tirar)
  balear: { ...TROOPS.hondero, color: '#b89a6a', top: '#b89a6a', skin: SKIN[2] },
  // Mamertino: infantería itálica de Campania, con plumas en el casco, coraza de discos, espada y escudo largo
  mamertino: { color: '#c9b48a', cuirass: true, cuirassColor: '#8a7444', belt: '#5a3820', greaves: true, helmet: 'atico', crest: '#f2ede2', hair: HAIR[0], arms: ['adelante', 'abajo'], extra: (g) => {
    for (const sx of [-1, 1]) g.add(box(0.012, 0.09, 0.01, '#f2ede2', sx * 0.05, 0.62, -0.01));
    shortSword(g, '#c9ced6', 0.16);
    ovalShield(g, '#8a2a1e', BRONZE_C, '#e2b843');
  } },
  // Falangita macedonio: coraza de lino, casco frigio, la sarisa bajada y el escudo pequeño con el sol de Vergina
  falangita: { color: '#e6dcc4', sleeve: '#e6dcc4', cuirass: true, cuirassColor: '#e9e0c8', pteruges: '#6b4326', belt: '#5a3820', greaves: true, helmet: 'atico', crest: '#6e2a8a', cloak: '#6e2a8a', arms: ['adelante', 'abajo'], extra: (g) => {
    sarissa(g);
    sunShield(g, 0.13);
  } },
  // Guerrero gálata: a pecho descubierto, melena rubia y bigote, torques de oro, calzas a cuadros,
  // espada larga de hierro y el escudo largo pintado
  galata: { color: '#4f7a3a', skin: SKIN[3], bareArms: true, beard: true, hair: HAIR[4], belt: '#5a3820', arms: ['adelante', 'abajo'], extra: (g) => {
    torc(g);
    for (const sx of [-1, 1]) for (const y of [0.06, 0.12]) g.add(cyl(0.03, 0.03, 0.012, 6, '#c9a24a', sx * 0.042, y, 0));
    shortSword(g, '#9aa0a8', 0.24);
    ovalShield(g, '#3f6a3a', IRON, '#e2b843');
  } },
});

/** La cola de pez de un tritón: de la cintura al suelo, enroscada hacia atrás y con su aleta. */
function fishTail(g, pal = { scale: TRITON.scale, scale2: '#3a8f80', belly: TRITON.belly, fin: TRITON.fin }) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const spine = [[V(0, 0.29, 0), 0.074], [V(0, 0.18, 0.02), 0.07], [V(0, 0.08, -0.01), 0.058], [V(0, 0.03, -0.1), 0.045], [V(0, 0.04, -0.19), 0.033], [V(0, 0.09, -0.26), 0.02]];
  for (let k = 0; k < spine.length; k++) {
    const [p, r] = spine[k];
    const joint = mesh(new THREE.SphereGeometry(r, 9, 7), k % 2 ? pal.scale : pal.scale2);
    joint.position.copy(p);
    g.add(joint);
    if (k) tileRod(g, spine[k - 1][0], p, spine[k - 1][1], k % 2 ? pal.scale2 : pal.scale, r);
  }
  // El vientre más claro, por delante, y unas aletas a las caderas
  g.add(box(0.07, 0.16, 0.02, pal.belly, 0, 0.12, 0.06));
  for (const sx of [-1, 1]) {
    const fin = mesh(new THREE.ConeGeometry(0.03, 0.09, 3), pal.fin);
    fin.position.set(sx * 0.07, 0.17, -0.01);
    fin.rotation.z = sx * 2.3;
    fin.scale.z = 0.3;
    g.add(fin);
  }
  // La aleta de la cola, abierta en dos lóbulos
  for (const sx of [-1, 1]) {
    const lobe = mesh(new THREE.ConeGeometry(0.035, 0.11, 3), pal.fin);
    lobe.position.set(sx * 0.04, 0.13, -0.29);
    lobe.rotation.set(-0.5, 0, sx * -0.75);
    lobe.scale.z = 0.25;
    g.add(lobe);
  }
}

/** Tridente de bronce en la mano derecha, vertical: asta, travesaño y tres puntas con lengüeta. */
function trident(g, h = 0.7) {
  const x = 0.135, z = 0.03, metal = '#c9a24a';
  g.add(cyl(0.01, 0.012, h, 5, '#5e4a2a', x, 0.02, z));
  g.add(box(0.13, 0.016, 0.016, metal, x, h, z));
  for (const dx of [-0.055, 0, 0.055]) {
    g.add(cyl(0.007, 0.008, dx ? 0.1 : 0.12, 5, metal, x + dx, h + 0.012, z));
    const tip = mesh(new THREE.ConeGeometry(0.016, 0.05, 4), metal, { metalness: 0.5, roughness: 0.35 });
    tip.position.set(x + dx, h + (dx ? 0.13 : 0.15), z);
    tip.scale.z = 0.4;
    g.add(tip);
  }
}

/** Figurita de una unidad de tierra (unos 0,5 de alto). */
export function createSoldier(id) {
  const g = new THREE.Group();
  if (id === 'catapulta') {
    // Catapulta de torsión: bastidor de vigas con herrajes de bronce verdoso, cuatro ruedas macizas
    // con llanta, un caballete en A con el travesaño atado con sogas, la madeja de cuerda que tensa
    // el brazo y el brazo con la cazoleta cargada con una piedra; y unas piedras de repuesto
    const wood = '#6b4a2e', woodDark = '#4e3420', patina = '#6f8a6a', bronze = '#8a7444', rope = '#b49a6a', rock = '#8e8a84', V = (x, y, z) => new THREE.Vector3(x, y, z);
    const fitting = (x, y, z, w = 0.075, h = 0.075, d = 0.075) => g.add(box(w, h, d, patina, x, y - h / 2, z), box(w + 0.004, 0.012, d + 0.004, bronze, x, y + h / 2 - 0.012, z));
    // El bastidor y sus herrajes en las esquinas
    for (const sx of [-1, 1]) g.add(box(0.06, 0.06, 0.74, wood, sx * 0.19, 0.12, 0));
    for (const z of [-0.33, 0, 0.33]) g.add(box(0.44, 0.055, 0.06, woodDark, 0, 0.122, z));
    for (const sx of [-1, 1]) for (const z of [-0.36, 0.36]) fitting(sx * 0.19, 0.15, z);
    // Ruedas macizas de tablones, con llanta y cubo
    for (const [x, z] of [[-0.26, -0.24], [0.26, -0.24], [-0.26, 0.24], [0.26, 0.24]]) {
      const w = cyl(0.11, 0.11, 0.05, 12, woodDark, 0, 0, 0);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.11, z);
      const rim = mesh(new THREE.TorusGeometry(0.108, 0.012, 5, 16), '#5a5650');
      rim.rotation.y = Math.PI / 2;
      rim.position.set(x, 0.11, z);
      const hub = cyl(0.03, 0.03, 0.065, 8, patina, 0, 0, 0);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.11, z);
      g.add(w, rim, hub);
    }
    // El caballete en A a cada lado y el travesaño de arriba, atado con sogas
    for (const sx of [-1, 1]) {
      tileRod(g, V(sx * 0.19, 0.15, -0.16), V(sx * 0.17, 0.66, 0), 0.03, wood);
      tileRod(g, V(sx * 0.19, 0.15, 0.2), V(sx * 0.17, 0.66, 0), 0.03, wood);
      tileRod(g, V(sx * 0.19, 0.36, -0.1), V(sx * 0.19, 0.36, 0.13), 0.022, woodDark);
      fitting(sx * 0.17, 0.7, 0, 0.08, 0.08, 0.08);
      fitting(sx * 0.19, 0.4, -0.1, 0.06, 0.05, 0.06);
    }
    const top = box(0.44, 0.07, 0.08, wood, 0, 0, 0);
    top.position.set(0, 0.69, 0);
    g.add(top);
    for (const x of [-0.08, 0.08]) {
      const r = cyl(0.05, 0.05, 0.06, 10, rope, 0, 0, 0);
      r.rotation.z = Math.PI / 2;
      r.position.set(x, 0.69, 0);
      g.add(r);
    }
    // La madeja de cuerda retorcida, abajo atrás, que tensa el brazo
    const skein = cyl(0.06, 0.06, 0.36, 10, rope, 0, 0, 0);
    skein.rotation.z = Math.PI / 2;
    skein.position.set(0, 0.2, -0.22);
    g.add(skein);
    for (const x of [-0.12, 0, 0.12]) {
      const band = cyl(0.064, 0.064, 0.02, 10, '#8a7448', 0, 0, 0);
      band.rotation.z = Math.PI / 2;
      band.position.set(x, 0.2, -0.22);
      g.add(band);
    }
    // El brazo, de la madeja hacia delante y abajo, con la cazoleta y su piedra
    const pivot = V(0, 0.2, -0.22), cup = V(0, 0.27, 0.42);
    tileRod(g, pivot, V(0, 0.62, -0.02), 0.035, wood, 0.03);
    tileRod(g, V(0, 0.62, -0.02), cup, 0.03, wood, 0.026);
    for (const t of [0.35, 0.7]) {
      const p = V(0, 0.62, -0.02).lerp(cup, t);
      g.add(cyl(0.04, 0.04, 0.02, 8, patina, p.x, p.y - 0.01, p.z));
    }
    const bowl = mesh(new THREE.SphereGeometry(0.07, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#5a3820');
    bowl.position.copy(cup);
    g.add(bowl);
    const stone = mesh(new THREE.DodecahedronGeometry(0.075, 0), rock);
    stone.position.copy(cup).add(V(0, 0.04, 0));
    g.add(stone);
    // La soga que baja del travesaño al brazo
    tileRod(g, V(0.05, 0.66, 0.02), V(0.03, 0.42, 0.2), 0.006, rope);
    // Piedras de repuesto junto a una rueda
    for (const [x, z, r] of [[0.38, 0.3, 0.05], [0.42, 0.2, 0.04], [0.35, 0.4, 0.035]]) {
      const st = mesh(new THREE.DodecahedronGeometry(r, 0), rock);
      st.position.set(x, r * 0.8, z);
      g.add(st);
    }
    return g;
  }
  if (id === 'catafracto') {
    // Catafracto: caballo oscuro cubierto de escamas de bronce del testuz a la grupa, con frontalera
    // de bronce, grebas en las patas y gualdrapa azul con greca y borlas. El jinete, con coraza y
    // mangas de escamas, grebas, casco corintio, manto azul y la lanza larga (contus) terciada
    const dark = '#3a2a20', black = '#1a1512', leather = '#5a3820', scale = '#a8843a', blue = '#2c3a66', V = (x, y, z) => new THREE.Vector3(x, y, z);
    const back = horse(g, dark, null);
    // Escamas sobre el cuerpo y el pecho (bandas en relieve que imitan las hileras)
    g.add(box(0.235, 0.2, 0.5, BRONZE_C, 0, 0.29, -0.01), box(0.17, 0.2, 0.06, BRONZE_C, 0, 0.26, 0.25));
    // Las escamas, en hileras al tresbolillo por los costados y el pecho
    for (let k = 0; k < 7; k++) {
      const y = 0.3 + k * 0.028, shift = k % 2 ? 0.024 : 0;
      for (let c = 0; c < 10; c++) {
        const z = -0.24 + c * 0.048 + shift;
        if (z > 0.23) continue;
        const col = (c + k) % 3 ? scale : '#c49a45';
        for (const sx of [-1, 1]) g.add(box(0.006, 0.026, 0.04, col, sx * 0.119, y, z));
      }
      for (let c = 0; c < 3; c++) g.add(box(0.04, 0.026, 0.006, (c + k) % 2 ? scale : '#c49a45', -0.05 + c * 0.05 + (k % 2 ? 0.02 : 0), y - 0.03, 0.281));
    }
    // Cuello acorazado, con su crin asomando
    const neck = new THREE.Group();
    neck.position.set(0, 0.46, 0.25);
    neck.rotation.x = 0.5;
    neck.add(box(0.12, 0.26, 0.14, BRONZE_C, 0, -0.13, 0));
    for (let k = 0; k < 7; k++) neck.add(box(0.125, 0.007, 0.145, scale, 0, -0.11 + k * 0.032, 0));
    neck.add(box(0.03, 0.24, 0.04, black, 0, -0.1, -0.08));
    g.add(neck);
    // Frontalera de bronce sobre la cara, con las orejas y los ojos fuera; cabezada de cuero
    const hg = new THREE.Group();
    hg.position.set(0, 0.56, 0.36);
    hg.rotation.x = 0.35;
    hg.add(box(0.1, 0.075, 0.17, BRONZE_C, 0, -0.03, 0.005));
    for (const sx of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.016, 0.05, 4), dark);
      ear.position.set(sx * 0.028, 0.07, -0.07);
      hg.add(ear);
      hg.add(box(0.012, 0.016, 0.02, black, sx * 0.051, 0.02, -0.04));
      const disc = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 8), '#d8b45a');
      disc.rotation.z = Math.PI / 2;
      disc.position.set(sx * 0.052, 0.01, -0.07);
      hg.add(disc);
    }
    hg.add(box(0.104, 0.016, 0.02, leather, 0, 0.035, -0.05));
    g.add(hg);
    // Grebas de bronce en las cuatro patas
    for (const [x, z] of [[-0.07, -0.2], [0.07, -0.2], [-0.07, 0.2], [0.07, 0.2]]) g.add(cyl(0.034, 0.032, 0.11, 6, BRONZE_C, x, 0.04, z));
    // Cola larga y oscura
    const tail = box(0.07, 0.3, 0.06, black, 0, 0, 0);
    tail.position.set(0, 0.24, -0.31);
    tail.rotation.x = -0.22;
    g.add(tail);
    // Gualdrapa azul con greca dorada y borlas, por debajo de las escamas
    g.add(box(0.24, 0.014, 0.24, blue, 0, 0.5, -0.03));
    for (const sx of [-1, 1]) {
      g.add(box(0.012, 0.13, 0.26, blue, sx * 0.124, 0.26, -0.03));
      g.add(box(0.014, 0.016, 0.262, '#d8b45a', sx * 0.125, 0.3, -0.03), box(0.014, 0.008, 0.262, '#d8b45a', sx * 0.125, 0.275, -0.03));
      for (let k = 0; k < 7; k++) {
        const z = -0.15 + k * 0.04;
        g.add(cyl(0.008, 0.012, 0.03, 5, k % 2 ? '#d8b45a' : blue, sx * 0.126, 0.235, z));
      }
    }
    // Disco de bronce en el pretal
    const boss = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 10), '#d8b45a');
    boss.rotation.x = Math.PI / 2;
    boss.position.set(0, 0.38, 0.285);
    g.add(boss);
    // El jinete, con coraza y mangas de escamas de bronce
    const rider = figure({ color: blue, cuirass: true, sleeve: BRONZE_C, pteruges: blue, belt: leather, helmet: 'corintio', cloak: blue, arms: ['adelante', 'abajo'] });
    for (let k = 0; k < 5; k++) rider.add(cyl(0.079, 0.079, 0.006, 9, scale, 0, 0.3 + k * 0.03, 0));
    rider.add(box(0.21, 0.035, 0.1, blue, 0, 0.41, -0.025));
    for (const hand of [rider.userData.hands.right, rider.userData.hands.left]) for (const y of [-0.12, -0.16, -0.2]) hand.add(cyl(0.025, 0.025, 0.012, 6, scale, 0, y, 0));
    const sheath = box(0.024, 0.15, 0.018, leather, 0, 0, 0);
    sheath.position.set(-0.08, 0.25, 0.06);
    sheath.rotation.z = 0.4;
    rider.add(sheath, box(0.05, 0.012, 0.02, BRONZE_C, -0.06, 0.32, 0.06));
    rider.scale.setScalar(0.72);
    rider.position.set(0, back - 0.1, -0.02);
    g.add(rider);
    // Sus piernas a horcajadas, con quijotes de escamas y grebas de bronce
    for (const sx of [-1, 1]) {
      const hip = V(sx * 0.05, 0.5, 0), knee = V(sx * 0.14, 0.43, 0.09), ankle = V(sx * 0.14, 0.29, 0.05);
      tileRod(g, hip, knee, 0.03, BRONZE_C, 0.026);
      tileRod(g, knee, ankle, 0.027, '#d8b45a', 0.023);
      g.add(box(0.045, 0.03, 0.08, leather, sx * 0.14, 0.27, 0.07));
    }
    for (const sx of [-1, 1]) tileRod(g, V(sx * 0.05, 0.53, 0.43), V(sx * 0.03, 0.5, 0.06), 0.0035, leather);
    // La lanza larga terciada por encima de la cabeza del caballo
    const hand = V(0.08, 0.57, 0.12), dir = V(0, 0.75, 1).normalize();
    const butt = hand.clone().addScaledVector(dir, -0.45), tipBase = hand.clone().addScaledVector(dir, 0.6);
    tileRod(g, butt, tipBase, 0.01, '#7a3f22', 0.009);
    const tip = mesh(new THREE.ConeGeometry(0.022, 0.13, 4), '#c9ced6');
    tip.position.copy(tipBase).addScaledVector(dir, 0.065);
    tip.quaternion.setFromUnitVectors(UP, dir);
    tip.scale.set(1, 1, 0.45);
    g.add(tip);
    return g;
  }
  if (id === 'elefante') {
    // Elefante de guerra acorazado: testera de bronce, trompa alzada forrada de anillas de bronce,
    // colmillos al frente, láminas de bronce por los costados con el borde azul, y una torre de
    // madera chapada de bronce con escudos redondos, desde la que tiran dos arqueros
    const grey = '#7e7a74', bronze = '#a8843a', bronze2 = '#c49a45', dark = '#7a5e28', V = (x, y, z) => new THREE.Vector3(x, y, z);
    const body = mesh(new THREE.SphereGeometry(0.32, 12, 9), grey);
    body.scale.set(0.95, 0.85, 1.35);
    body.position.y = 0.62;
    g.add(body);
    for (const [x, z] of [[-0.17, -0.25], [0.17, -0.25], [-0.17, 0.25], [0.17, 0.25]]) {
      g.add(cyl(0.085, 0.09, 0.42, 8, grey, x, 0, z));
      g.add(cyl(0.093, 0.093, 0.025, 8, '#d8d2c4', x, 0, z));
    }
    // Costados de láminas de bronce, en cuadrícula, con el borde azul y una franja dorada
    for (const sx of [-1, 1]) {
      g.add(box(0.02, 0.32, 0.56, bronze, sx * 0.3, 0.47, -0.03));
      for (let k = 0; k <= 5; k++) g.add(box(0.026, 0.008, 0.562, dark, sx * 0.3, 0.47 + k * 0.064, -0.03));
      for (let k = 0; k <= 7; k++) g.add(box(0.026, 0.32, 0.008, dark, sx * 0.3, 0.47, -0.31 + k * 0.08));
      g.add(box(0.026, 0.04, 0.58, '#2c3a66', sx * 0.302, 0.44, -0.03), box(0.028, 0.01, 0.58, '#d8b45a', sx * 0.303, 0.475, -0.03));
    }
    // La cabeza con su testera de bronce, ojos y rosetas
    const head = mesh(new THREE.SphereGeometry(0.2, 10, 8), grey);
    head.position.set(0, 0.78, 0.48);
    g.add(head);
    const helm = mesh(new THREE.SphereGeometry(0.208, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), bronze);
    helm.position.set(0, 0.78, 0.48);
    helm.rotation.x = 0.55;
    g.add(helm);
    for (let k = 0; k < 3; k++) {
      const band = mesh(new THREE.TorusGeometry(0.205 - k * 0.03, 0.007, 4, 18, Math.PI), dark);
      band.position.set(0, 0.78 + k * 0.05, 0.5 + k * 0.03);
      band.rotation.set(-0.4, 0, 0);
      g.add(band);
    }
    for (const sx of [-1, 1]) {
      g.add(box(0.02, 0.022, 0.03, '#1a1512', sx * 0.172, 0.79, 0.58));
      const rose = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 10), '#d8b45a');
      rose.rotation.z = Math.PI / 2;
      rose.position.set(sx * 0.19, 0.86, 0.47);
      g.add(rose);
      const ear = box(0.03, 0.26, 0.22, '#6f6b65', sx * 0.21, 0.66, 0.4);
      ear.rotation.y = sx * 0.55;
      g.add(ear);
      // Colmillo al frente, algo alzado, con su anilla de bronce
      const base = V(sx * 0.085, 0.66, 0.63), dir = V(sx * 0.15, 0.28, 1).normalize();
      const tusk = mesh(new THREE.ConeGeometry(0.026, 0.28, 6), '#f0e8d6');
      tusk.position.copy(base).addScaledVector(dir, 0.14);
      tusk.quaternion.setFromUnitVectors(UP, dir);
      g.add(tusk);
      const ring = cyl(0.03, 0.03, 0.025, 8, bronze2, 0, 0, 0);
      ring.position.copy(base).addScaledVector(dir, 0.05);
      ring.quaternion.setFromUnitVectors(UP, dir);
      g.add(ring);
    }
    // La trompa alzada, forrada de anillas de bronce
    const path = [V(0, 0.7, 0.64), V(0, 0.6, 0.73), V(0, 0.58, 0.84), V(0, 0.66, 0.93), V(0, 0.8, 0.97), V(0, 0.94, 0.95), V(0, 1.04, 0.88)];
    for (let k = 1; k < path.length; k++) {
      const r0 = 0.075 - (k - 1) * 0.007, r1 = 0.075 - k * 0.007;
      tileRod(g, path[k - 1], path[k], r0, k % 2 ? bronze : bronze2, r1);
      const j = mesh(new THREE.SphereGeometry(r1, 8, 6), k % 2 ? bronze2 : bronze);
      j.position.copy(path[k]);
      g.add(j);
    }
    const tail = box(0.03, 0.24, 0.03, grey, 0, 0.48, -0.45);
    tail.rotation.x = -0.3;
    g.add(tail);
    // La torre: madera chapada de bronce, con escudos redondos y almenas
    g.add(box(0.46, 0.04, 0.46, dark, 0, 0.86, -0.08));
    g.add(box(0.42, 0.26, 0.42, C.wood, 0, 0.9, -0.08));
    for (const sx of [-1, 1]) {
      g.add(box(0.012, 0.22, 0.4, bronze, sx * 0.215, 0.92, -0.08));
      for (const z of [-0.2, 0.04]) {
        const sh = mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.018, 12), bronze2);
        sh.rotation.z = Math.PI / 2;
        sh.position.set(sx * 0.225, 1.03, z);
        g.add(sh);
      }
    }
    g.add(box(0.4, 0.22, 0.012, bronze, 0, 0.92, 0.135));
    const front = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.018, 12), bronze2);
    front.rotation.x = Math.PI / 2;
    front.position.set(0, 1.03, 0.145);
    g.add(front);
    g.add(box(0.44, 0.02, 0.44, '#d8b45a', 0, 1.16, -0.08));
    for (const [x, z] of [[-0.19, -0.27], [0.19, -0.27], [-0.19, 0.11], [0.19, 0.11], [0, 0.11], [0, -0.27], [-0.19, -0.08], [0.19, -0.08]]) g.add(box(0.05, 0.06, 0.05, C.wood, x, 1.18, z));
    // Dos arqueros con casco de bronce y manto azul, tensando sus arcos
    for (const [x, z, turn] of [[-0.09, -0.02, 0.3], [0.1, -0.15, -0.2]]) {
      const archer = figure({ color: '#3b6fb0', cuirass: true, sleeve: '#3b6fb0', helmet: 'corintio', cloak: '#3b6fb0', arms: ['adelante', 'adelante'] });
      const bow = mesh(new THREE.TorusGeometry(0.2, 0.012, 4, 14, Math.PI), '#4a2e18');
      bow.position.set(0, 0.36, 0.2);
      bow.rotation.set(0, 0, Math.PI / 2);
      archer.add(bow, box(0.012, 0.012, 0.3, '#e8e2d0', 0, 0.36, 0.2));
      archer.scale.setScalar(0.5);
      archer.position.set(x, 1.12, z);
      archer.rotation.y = turn;
      g.add(archer);
    }
    g.scale.setScalar(0.85);
    return g;
  }
  // Los jinetes extranjeros (escitas y hetairos macedonios), con el jinete griego
  if (id === 'escita' || id === 'hetairo') return createSoldier('caballero');
  if (id === 'caballero') {
    // Jinete griego: caballo castaño de crin y cola negras, calcetines blancos, bridas y pretal de
    // cuero con discos de bronce, y gualdrapa de lana con greca azul. Él, con quitón sin mangas,
    // manto azul, casco corintio, tahalí con la espada, brazal, botas altas atadas y la lanza larga
    // terciada hacia delante
    const bay = '#7a3e22', black = '#1f1a17', leather = '#5a3820', V = (x, y, z) => new THREE.Vector3(x, y, z);
    const back = horse(g, bay, null);
    // Crin larga por el cuello, tupé y una cola larga y poblada
    const mane = box(0.045, 0.24, 0.07, black, 0, 0, 0);
    mane.position.set(0, 0.5, 0.2);
    mane.rotation.x = 0.5;
    g.add(mane);
    const tail = box(0.07, 0.3, 0.06, black, 0, 0, 0);
    tail.position.set(0, 0.24, -0.31);
    tail.rotation.x = -0.22;
    g.add(tail);
    // Calcetines blancos y cascos
    for (const [x, z] of [[-0.07, -0.2], [0.07, -0.2], [-0.07, 0.2], [0.07, 0.2]]) g.add(cyl(0.031, 0.031, 0.06, 6, '#f2ede2', x, 0.03, z));
    // La cabeza: orejas, tupé, cabezada y muserola de cuero con discos de bronce
    const hg = new THREE.Group();
    hg.position.set(0, 0.56, 0.36);
    hg.rotation.x = 0.35;
    for (const sx of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.016, 0.05, 4), bay);
      ear.position.set(sx * 0.028, 0.065, -0.07);
      hg.add(ear);
      hg.add(box(0.008, 0.1, 0.018, leather, sx * 0.047, -0.05, -0.02));
      const disc = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 8), BRONZE_C);
      disc.rotation.z = Math.PI / 2;
      disc.position.set(sx * 0.05, 0.005, -0.05);
      hg.add(disc);
    }
    hg.add(box(0.06, 0.03, 0.03, black, 0, 0.04, -0.07));
    hg.add(box(0.1, 0.016, 0.02, leather, 0, 0.03, -0.035), box(0.1, 0.018, 0.02, leather, 0, -0.03, 0.06));
    g.add(hg);
    // Pretal de cuero por el pecho con su disco de bronce
    g.add(box(0.22, 0.03, 0.03, leather, 0, 0.36, 0.25), box(0.03, 0.12, 0.02, leather, 0, 0.27, 0.26));
    const boss = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 10), BRONZE_C);
    boss.rotation.x = Math.PI / 2;
    boss.position.set(0, 0.37, 0.27);
    g.add(boss);
    // Gualdrapa de lana cruda con la greca azul y flecos, cayendo por los costados
    g.add(box(0.23, 0.014, 0.26, '#e6dcc4', 0, 0.5, -0.03));
    for (const sx of [-1, 1]) {
      g.add(box(0.012, 0.11, 0.26, '#e6dcc4', sx * 0.108, 0.4, -0.03));
      g.add(box(0.014, 0.022, 0.262, '#2c3a66', sx * 0.109, 0.415, -0.03), box(0.014, 0.012, 0.262, '#d8c49a', sx * 0.109, 0.395, -0.03));
    }
    // El jinete
    const rider = figure({ color: '#ece4d0', bareArms: true, belt: leather, helmet: 'corintio', cloak: '#2c3a66', arms: ['adelante', 'abajo'] });
    rider.add(box(0.21, 0.035, 0.1, '#2c3a66', 0, 0.41, -0.025));
    const strap = box(0.02, 0.22, 0.012, leather, 0.01, 0.26, 0.08);
    strap.rotation.z = -0.62;
    rider.add(strap);
    const sheath = box(0.024, 0.15, 0.018, leather, 0, 0, 0);
    sheath.position.set(-0.08, 0.25, 0.06);
    sheath.rotation.z = 0.4;
    rider.add(sheath, box(0.05, 0.012, 0.02, BRONZE_C, -0.06, 0.32, 0.06));
    rider.userData.hands.right.add(cyl(0.027, 0.027, 0.07, 6, leather, 0, -0.19, 0));
    rider.scale.setScalar(0.72);
    rider.position.set(0, back - 0.1, -0.02);
    g.add(rider);
    // Sus piernas a horcajadas por los costados, con botas altas atadas
    for (const sx of [-1, 1]) {
      const hip = V(sx * 0.05, 0.5, 0), knee = V(sx * 0.13, 0.43, 0.09), ankle = V(sx * 0.13, 0.29, 0.05);
      tileRod(g, hip, knee, 0.028, SKIN[0], 0.024);
      tileRod(g, knee, ankle, 0.026, leather, 0.022);
      g.add(box(0.045, 0.03, 0.08, leather, sx * 0.13, 0.27, 0.07));
      for (const t of [0.3, 0.6]) g.add(cyl(0.027, 0.027, 0.008, 6, '#3a2616', sx * 0.13, knee.y - (knee.y - ankle.y) * t, knee.z - (knee.z - ankle.z) * t));
    }
    // Las riendas, de la boca del caballo a la mano izquierda
    for (const sx of [-1, 1]) tileRod(g, V(sx * 0.05, 0.53, 0.43), V(sx * 0.03, 0.5, 0.06), 0.0035, leather);
    // La lanza larga terciada: pasa por la mano derecha y apunta adelante y arriba
    const hand = V(0.08, 0.57, 0.12), dir = V(0, 0.75, 1).normalize();
    const butt = hand.clone().addScaledVector(dir, -0.42), tipBase = hand.clone().addScaledVector(dir, 0.55);
    tileRod(g, butt, tipBase, 0.01, '#7a3f22', 0.009);
    const tip = mesh(new THREE.ConeGeometry(0.022, 0.12, 4), BRONZE_C);
    tip.position.copy(tipBase).addScaledVector(dir, 0.06);
    tip.quaternion.setFromUnitVectors(UP, dir);
    tip.scale.set(1, 1, 0.45);
    g.add(tip);
    return g;
  }
  const t = TROOPS[id] ?? TROOPS.lancero;
  const fig = figure({ ...t, skin: t.skin ?? SKIN[0], hair: t.hair ?? HAIR[0] });
  t.extra?.(fig);
  fig.scale.setScalar(0.82);
  g.add(fig);
  return g;
}

// ── Barcos de la época ──────────────────────────────────────────────────────
// Cascos de madera con curva (más anchos en el centro y con la borda que sube hacia
// proa y popa), franja pintada, espolón de bronce, ojos en la proa, filas de remos,
// velas cuadradas a rayas y jarcias. Proa hacia +Z y línea de flotación en y = 0.

let hullMaterial = null;

/**
 * Casco por secciones a lo largo de la eslora. `full` controla lo panzudo que es
 * (más bajo, más redondo, como un mercante) y `rise` cuánto sube la borda en los extremos.
 */
function shipHull({ len, beam, depth, rise = 0.2, full = 0.6, color, band, deck = '#c9a26a', bandH = 0.08 }) {
  hullMaterial ??= new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });
  const N = 14;
  const cWood = new THREE.Color(color);
  const cBand = new THREE.Color(band);
  const cDeck = new THREE.Color(deck);
  const stations = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const z = -len / 2 + len * t;
    const hw = Math.max(0.004, (beam / 2) * Math.pow(Math.sin(Math.PI * t), full));
    const top = depth * 0.38 + rise * Math.pow(2 * t - 1, 4);
    // Media sección: borda, fin de la franja, costado, pantoque y quilla
    const half = [
      [hw, top],
      [hw * 0.99, top - bandH],
      [hw * 0.9, -depth * 0.3],
      [hw * 0.55, -depth * 0.78],
      [0, -depth],
    ];
    const ring = [...half, ...half.slice(0, 4).reverse().map(([x, y]) => [-x, y])];
    stations.push({ z, ring, top, hw });
  }
  const pos = [];
  const col = [];
  const quad = (a, b, c, d, color) => {
    for (const p of [a, b, c, a, c, d]) pos.push(...p);
    for (let k = 0; k < 6; k++) col.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < N; i++) {
    const A = stations[i];
    const B = stations[i + 1];
    for (let k = 0; k < A.ring.length - 1; k++) {
      const p = (s, j) => [s.ring[j][0], s.ring[j][1], s.z];
      // La franja pintada va arriba, a los dos lados
      const band0 = k === 0 || k === A.ring.length - 2;
      quad(p(A, k), p(B, k), p(B, k + 1), p(A, k + 1), band0 ? cBand : cWood);
    }
    // Cubierta, un poco por debajo de la borda
    const d = (s, x) => [x, s.top - 0.025, s.z];
    quad(d(A, -A.hw * 0.97), d(B, -B.hw * 0.97), d(B, B.hw * 0.97), d(A, A.hw * 0.97), cDeck);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, hullMaterial);
  m.castShadow = true;
  m.receiveShadow = true;
  const station = (t) => stations[Math.round(Math.min(1, Math.max(0, t)) * N)];
  return {
    mesh: m,
    /** Altura de la borda en un punto de la eslora (t de 0 en popa a 1 en proa). */
    top: (t) => station(t).top,
    /** Media manga a la altura z. */
    half: (z) => station((z + len / 2) / len).hw,
  };
}

/** Cuerda (o palo fino) entre dos puntos. */
function rope(a, b, r = 0.007, color = '#5e4a32') {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = mesh(new THREE.CylinderGeometry(r, r, d.length(), 4), color);
  m.castShadow = false;
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

/**
 * Mástil con su verga y una vela cuadrada a rayas (o lisa), con las jarcias a proa y popa.
 * La vela va orientada en ángulo (`brace`), como cuando se cazan las vergas al viento,
 * para que se vea desde cualquier lado.
 */
function squareRig(g, { z, h, w, sh, colors = ['#f4efe6'], stripes = 7, bow, stern, y0 = 0.1, brace = 0.5 }) {
  g.add(cyl(0.035, 0.045, h, 6, C.woodDark, 0, y0, z));
  const top = y0 + h;
  const rig = new THREE.Group();
  rig.position.set(0, 0, z);
  rig.rotation.y = brace;
  const yard = cyl(0.025, 0.025, w + 0.25, 5, C.woodDark, 0, 0, 0);
  yard.rotation.z = Math.PI / 2;
  yard.position.set(0, top - 0.12, 0.04);
  rig.add(yard);
  // La vela, hinchada por el viento: cada franja un poco más adelante en el centro
  for (let i = 0; i < stripes; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / stripes;
    const belly = Math.cos((x / w) * Math.PI) * 0.08;
    rig.add(box(w / stripes + 0.004, sh, 0.02, colors[i % colors.length], x, top - 0.14 - sh, 0.07 + belly));
  }
  const foot = cyl(0.02, 0.02, w + 0.1, 5, C.woodDark, 0, 0, 0);
  foot.rotation.z = Math.PI / 2;
  foot.position.set(0, top - 0.14 - sh, 0.08);
  rig.add(foot);
  // Escotas de las esquinas de la vela a la borda
  for (const s of [-1, 1]) rig.add(rope(new THREE.Vector3(s * (w / 2), top - 0.14 - sh, 0.08), new THREE.Vector3(s * 0.3, y0 + 0.05, -0.5)));
  g.add(rig);
  // Estay a proa y a popa
  const head = new THREE.Vector3(0, top, z);
  if (bow) g.add(rope(head, bow));
  if (stern) g.add(rope(head, stern));
}

/** Vela latina (triangular), como las de los dromones. */
function lateenSail(g, z, h, w, color, stripe) {
  g.add(cyl(0.04, 0.05, h, 6, C.woodDark, 0, 0.2, z));
  const spar = cyl(0.022, 0.022, w * 1.5, 5, C.woodDark, 0, 0, 0);
  spar.rotation.x = 1.05;
  spar.position.set(0, h * 0.75, z);
  g.add(spar);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-w * 0.6, h * 0.95);
  shape.lineTo(w * 0.55, h * 0.3);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
  const s = mesh(geo, color);
  s.rotation.y = Math.PI / 2;
  s.position.set(0.04, 0.35, z);
  g.add(s);
  if (stripe) {
    const band = box(0.025, 0.08, w * 0.5, stripe, 0.05, h * 0.55, z + 0.05);
    band.rotation.x = -0.5;
    g.add(band);
  }
}

/** Remos a los dos lados: `rows` filas de `n` remos entre z0 y z1, metidos en el agua. */
function oars(g, { n, rows = 1, z0, z1, x, y, len = 0.75 }) {
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < n; i++) {
      const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
      for (const s of [-1, 1]) {
        const a = new THREE.Vector3(s * (x - r * 0.04), y + r * 0.09, z);
        const b = new THREE.Vector3(s * (x + len * 0.85), -0.08, z - 0.06);
        g.add(rope(a, b, 0.012, C.woodLight));
        const blade = box(0.03, 0.12, 0.07, C.woodLight, b.x, b.y - 0.06, b.z);
        blade.rotation.z = s * 0.5;
        g.add(blade);
      }
    }
  }
}

/** Ojo pintado a cada lado de la proa (para ver el camino y espantar el mal). */
function bowEyes(g, z, x, y, r = 0.07) {
  for (const s of [-1, 1]) {
    for (const [rr, color, dx] of [[r, '#f4efe6', 0], [r * 0.6, '#2f6db3', 0.006], [r * 0.3, '#111111', 0.012]]) {
      const e = mesh(new THREE.CylinderGeometry(rr, rr, 0.01, 10), color);
      e.rotation.z = Math.PI / 2;
      e.position.set(s * (x + dx), y, z);
      e.castShadow = false;
      g.add(e);
    }
  }
}

/** Espolón de bronce a ras de agua. */
function ram(g, z, w = 0.12) {
  const r = mesh(new THREE.ConeGeometry(w, 0.45, 4), '#b08a3a', { metalness: 0.55, roughness: 0.4 });
  r.rotation.x = Math.PI / 2;
  r.position.set(0, -0.05, z + 0.18);
  g.add(r);
}

/** Popa curvada hacia dentro (aphlaston) o cuello de cisne (mercantes romanos). */
function sternPost(g, z, y, swan = false, color = C.woodDark) {
  const curl = mesh(new THREE.TorusGeometry(0.2, 0.035, 5, 9, Math.PI * 1.1), color);
  curl.rotation.y = Math.PI / 2;
  curl.position.set(0, y + 0.18, z + 0.12);
  g.add(curl);
  if (swan) {
    const head = mesh(new THREE.SphereGeometry(0.06, 6, 5), C.gold, { metalness: 0.5, roughness: 0.4 });
    head.position.set(0, y + 0.3, z + 0.3);
    g.add(head);
  }
}

/** Remos de gobierno a popa. */
function steering(g, z, x, y) {
  for (const s of [-1, 1]) {
    g.add(rope(new THREE.Vector3(s * x, y + 0.15, z + 0.2), new THREE.Vector3(s * (x + 0.12), -0.15, z - 0.35), 0.018, C.woodDark));
    g.add(box(0.03, 0.2, 0.12, C.woodDark, s * (x + 0.12), -0.25, z - 0.38));
  }
}

/** Escudos redondos colgados de la borda. */
function railShields(g, n, z0, z1, x, y, colors) {
  for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
    for (const s of [-1, 1]) {
      const sh = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 10), colors[i % colors.length]);
      sh.rotation.z = Math.PI / 2;
      sh.position.set(s * x, y, z);
      g.add(sh);
    }
  }
}

/** Cabezas de los remeros asomando por la cubierta. */
function rowers(g, n, z0, z1, x, y) {
  for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
    for (const s of [-1, 1]) {
      const h = mesh(new THREE.SphereGeometry(0.045, 6, 4), i % 3 ? '#5a3a22' : '#3a2a1e');
      h.position.set(s * x, y, z);
      h.castShadow = false;
      g.add(h);
    }
  }
}

function addFlag(g, x, y, z, color, w = 0.4, h = 0.25) {
  const flag = box(w, h, 0.02, color, 0, 0, 0);
  flag.geometry.translate(w / 2, 0, 0);
  flag.position.set(x, y, z);
  flag.userData.wave = true;
  g.add(flag);
}

const SHIPS = {
  bote(g) {
    // Barca de remos con su remero
    const hull = shipHull({ len: 1.15, beam: 0.48, depth: 0.24, rise: 0.08, full: 0.55, color: '#b98a52', band: '#2f6db3', bandH: 0.05 });
    g.add(hull.mesh);
    oars(g, { n: 1, z0: -0.1, z1: 0.1, x: 0.2, y: 0.08, len: 0.45 });
    const man = figure({ color: '#c9b48a', hair: '#3a2a1e', arms: ['adelante', 'adelante'] });
    man.scale.setScalar(0.5);
    man.position.set(0, -0.02, -0.05);
    g.add(man);
    g.add(box(0.14, 0.1, 0.12, '#c9b48a', 0, 0.02, 0.3), amphora(0.08, -0.02, -0.38, '#b9643a', 0.35));
  },
  mercante(g) {
    // Corbita: barriga ancha, popa en cuello de cisne, vela cuadrada y ánforas en cubierta
    const hull = shipHull({ len: 2.3, beam: 1.0, depth: 0.5, rise: 0.22, full: 0.4, color: '#9a6a3c', band: '#c4552d' });
    g.add(hull.mesh);
    sternPost(g, -1.15, hull.top(0), true, '#9a6a3c');
    squareRig(g, { z: 0.15, h: 1.75, w: 1.15, sh: 0.85, colors: ['#efe4cc', '#e2d4b4'], stripes: 6, bow: new THREE.Vector3(0, 0.35, 1.1), stern: new THREE.Vector3(0, 0.45, -1.0) });
    // Caseta de popa con tejado de terracota
    g.add(box(0.5, 0.28, 0.4, C.wall, 0, hull.top(0.25) - 0.05, -0.7), hipRoof(0.58, 0.48, 0.16, C.roofRed, 0, hull.top(0.25) + 0.23, -0.7));
    for (let i = 0; i < 6; i++) g.add(amphora(-0.25 + (i % 3) * 0.25, hull.top(0.5) - 0.05, 0.45 + Math.floor(i / 3) * 0.22, i % 2 ? '#b9643a' : '#a5542f', 0.45));
    steering(g, -0.85, hull.half(-0.85) + 0.03, hull.top(0.1));
  },
  kleptes(g) {
    // Kleptes: casco ancho y bajo de rescate, una grúa con su garfio colgando por la borda, redes y
    // un montón de tablas y ánforas recuperadas en cubierta
    const hull = shipHull({ len: 2.4, beam: 1.1, depth: 0.45, rise: 0.15, full: 0.35, color: '#5f6a63', band: '#d9a441' });
    g.add(hull.mesh);
    sternPost(g, -1.2, hull.top(0), false, '#4a524d');
    const deck = hull.top(0.5);
    // La grúa: un mástil corto a popa y un brazo largo que sale por la proa, algo levantado
    const top = deck + 1.15;
    const z0 = -0.35;
    g.add(cyl(0.06, 0.07, top - deck + 0.05, 6, C.woodDark, 0, deck - 0.05, z0));
    const tilt = 0.3;
    const reach = 1.85;
    const boom = mesh(new THREE.BoxGeometry(0.07, 0.07, reach), C.woodDark);
    boom.position.set(0, top + (Math.sin(tilt) * reach) / 2, z0 + (Math.cos(tilt) * reach) / 2);
    boom.rotation.x = -tilt;
    g.add(boom);
    // El cabo y el garfio, colgando por delante de la proa, sobre el agua
    const tipZ = z0 + Math.cos(tilt) * reach;
    const tipY = top + Math.sin(tilt) * reach;
    const hookY = deck - 0.3;
    g.add(cyl(0.012, 0.012, tipY - hookY, 4, '#d8c9a0', 0, hookY, tipZ));
    const hook = mesh(new THREE.TorusGeometry(0.09, 0.025, 4, 8, Math.PI * 1.3), '#7a7f84');
    hook.position.set(0, hookY - 0.04, tipZ);
    hook.rotation.y = Math.PI / 2;
    hook.rotation.z = Math.PI * 0.85;
    g.add(hook);
    // Redes sobre la borda y lo recuperado
    for (const s of [-1, 1]) g.add(box(0.04, 0.22, 0.7, '#c9b98a', s * 0.52, deck - 0.02, -0.45));
    g.add(box(0.5, 0.08, 0.3, '#8b5a2b', -0.15, deck + 0.02, 0.7), box(0.45, 0.08, 0.28, '#7a4f26', -0.12, deck + 0.1, 0.72));
    for (let i = 0; i < 3; i++) g.add(amphora(-0.3 + i * 0.22, deck - 0.05, -0.55, i % 2 ? '#b9643a' : '#a5542f', 0.4));
    steering(g, -0.9, hull.half(-0.9) + 0.03, hull.top(0.1));
  },
  trirreme(g) {
    // Trirreme: casco largo y fino, tres filas de remos, espolón, ojos en la proa y vela a rayas
    const hull = shipHull({ len: 3.0, beam: 0.72, depth: 0.42, rise: 0.3, full: 0.75, color: '#c8a070', band: '#2b2620' });
    g.add(hull.mesh);
    ram(g, 1.5);
    bowEyes(g, 1.18, hull.half(1.18) + 0.005, hull.top(0.9) - 0.12);
    sternPost(g, -1.5, hull.top(0));
    const bowCurl = mesh(new THREE.TorusGeometry(0.1, 0.03, 4, 7, Math.PI), C.woodDark);
    bowCurl.rotation.y = -Math.PI / 2;
    bowCurl.position.set(0, hull.top(1) + 0.06, 1.42);
    g.add(bowCurl);
    // Pasarela de los remeros (sobresale por los costados)
    for (const s of [-1, 1]) g.add(box(0.08, 0.06, 2.0, '#8b5a2b', s * 0.36, hull.top(0.5) - 0.12, 0));
    oars(g, { n: 9, rows: 3, z0: -0.95, z1: 1.0, x: 0.38, y: hull.top(0.5) - 0.2, len: 0.7 });
    rowers(g, 8, -0.85, 0.9, 0.22, hull.top(0.5) + 0.0);
    squareRig(g, { z: 0.1, h: 1.6, w: 1.15, sh: 0.8, colors: ['#f4efe6', '#2f5fa8'], stripes: 9, bow: new THREE.Vector3(0, hull.top(1), 1.4), stern: new THREE.Vector3(0, hull.top(0) + 0.1, -1.35) });
    steering(g, -1.15, hull.half(-1.15) + 0.03, hull.top(0.1));
  },
  galeon(g) {
    // Quinquerreme: gran barco de guerra con torres, catapulta, escudos en la borda y dos filas de remos
    const hull = shipHull({ len: 3.4, beam: 1.15, depth: 0.6, rise: 0.3, full: 0.6, color: '#7a5230', band: '#a8231a' });
    g.add(hull.mesh);
    ram(g, 1.7, 0.16);
    bowEyes(g, 1.3, hull.half(1.3) + 0.005, hull.top(0.9) - 0.15, 0.09);
    sternPost(g, -1.7, hull.top(0));
    oars(g, { n: 10, rows: 2, z0: -1.1, z1: 1.1, x: 0.56, y: hull.top(0.5) - 0.22, len: 0.75 });
    railShields(g, 6, -1.0, 1.0, 0.58, hull.top(0.5) - 0.02, ['#c9a24a', '#a8231a', '#f4efe6']);
    // Torres de madera a proa y popa
    for (const z of [0.95, -1.05]) {
      g.add(box(0.55, 0.45, 0.5, '#8b5a2b', 0, hull.top(0.5) - 0.06, z));
      for (const [x, zz] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) g.add(box(0.1, 0.1, 0.1, '#8b5a2b', x, hull.top(0.5) + 0.39, z + zz));
    }
    // Catapulta en cubierta
    g.add(box(0.3, 0.08, 0.4, C.wood, 0.25, hull.top(0.5) - 0.05, 0.4));
    const arm = box(0.04, 0.04, 0.45, C.woodLight, 0, 0, 0);
    arm.position.set(0.25, hull.top(0.5) + 0.15, 0.4);
    arm.rotation.x = 0.6;
    g.add(arm);
    squareRig(g, { z: -0.1, h: 2.2, w: 1.5, sh: 1.0, colors: ['#efe4cc', '#efe4cc', '#a8231a'], stripes: 9, bow: new THREE.Vector3(0, hull.top(1), 1.6), stern: new THREE.Vector3(0, hull.top(0) + 0.1, -1.6) });
    // Bandera en lo alto del mástil (que acaba en 2.3)
    addFlag(g, 0, 2.18, -0.1, '#a8231a');
    steering(g, -1.3, hull.half(-1.3) + 0.03, hull.top(0.1));
  },
  corsario(g) {
    // Hemiolia pirata: casco oscuro, una fila de remos y vela negra con una calavera
    const hull = shipHull({ len: 2.2, beam: 0.85, depth: 0.45, rise: 0.25, full: 0.65, color: '#3a2a20', band: '#7a1f1a' });
    g.add(hull.mesh);
    ram(g, 1.1, 0.1);
    bowEyes(g, 0.85, hull.half(0.85) + 0.005, hull.top(0.9) - 0.1, 0.06);
    sternPost(g, -1.1, hull.top(0), false, '#2b2017');
    oars(g, { n: 6, z0: -0.7, z1: 0.75, x: 0.42, y: hull.top(0.5) - 0.15, len: 0.6 });
    squareRig(g, { z: 0.15, h: 1.7, w: 1.05, sh: 0.8, colors: ['#26221f'], stripes: 5, bow: new THREE.Vector3(0, hull.top(1), 1.05), stern: new THREE.Vector3(0, hull.top(0), -1.0) });
    g.add(cyl(0.16, 0.16, 0.02, 10, '#e8e2d0', 0, 1.25, 0.3));
    g.children.at(-1).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) g.add(box(0.05, 0.05, 0.02, '#26221f', s * 0.05, 1.28, 0.32));
    addFlag(g, 0, 1.92, 0.15, '#111111');
  },
  hipocampo(g) {
    // Hipocampo de guerra: medio caballo, medio pez, nadando con la cabeza alta. Pecho y patas
    // delanteras de caballo con aletas en vez de cascos, crin de aleta, cuerpo que se estrecha en
    // una cola de pez enroscada, bocado de oro y un tritón a lomos con su tridente
    const body = '#3f8288', dark = '#2f6a70', belly = '#d6dcc0', fin = TRITON.fin, mane = '#1d5a63', V = (x, y, z) => new THREE.Vector3(x, y, z);
    const spine = [[V(0, 0.16, 0.5), 0.3], [V(0, 0.13, 0.1), 0.29], [V(0, 0.09, -0.32), 0.23], [V(0, 0.07, -0.7), 0.16], [V(0, 0.16, -1.0), 0.11], [V(0, 0.38, -1.18), 0.075], [V(0, 0.6, -1.12), 0.05]];
    for (let k = 0; k < spine.length; k++) {
      const [p, r] = spine[k];
      const ball = mesh(new THREE.SphereGeometry(r, 12, 9), k % 2 ? dark : body);
      ball.position.copy(p);
      ball.scale.x = 0.85;
      g.add(ball);
      if (k) tileRod(g, spine[k - 1][0], p, spine[k - 1][1] * 0.85, k % 2 ? body : dark, r * 0.85);
    }
    // El vientre claro asomando sobre el agua y la aleta de la cola, abierta en dos lóbulos
    const bellyM = mesh(new THREE.SphereGeometry(0.24, 10, 6), belly);
    bellyM.position.set(0, 0.02, 0.35);
    bellyM.scale.set(0.8, 0.5, 1.2);
    g.add(bellyM);
    for (const sx of [-1, 1]) {
      const lobe = mesh(new THREE.ConeGeometry(0.11, 0.32, 3), fin);
      lobe.position.set(sx * 0.1, 0.72, -1.08);
      lobe.rotation.set(0.4, 0, sx * -0.7);
      lobe.scale.z = 0.25;
      g.add(lobe);
    }
    // Aletas dorsales a lo largo del lomo
    for (let k = 0; k < 4; k++) {
      const f = mesh(new THREE.ConeGeometry(0.07, 0.2 - k * 0.025, 3), fin);
      f.position.set(0, 0.36 - k * 0.04, -0.3 - k * 0.2);
      f.rotation.x = -0.5;
      f.scale.x = 0.25;
      g.add(f);
    }
    // El cuello y la cabeza de caballo, alta y mirando al frente
    tileRod(g, V(0, 0.3, 0.6), V(0, 0.82, 0.92), 0.17, body, 0.11);
    const head = mesh(new THREE.SphereGeometry(0.12, 10, 8), body);
    head.position.set(0, 0.92, 1.0);
    head.scale.set(0.85, 0.9, 1.1);
    g.add(head);
    tileRod(g, V(0, 0.9, 1.04), V(0, 0.8, 1.3), 0.085, body, 0.06);
    const muzzle = mesh(new THREE.SphereGeometry(0.065, 8, 6), dark);
    muzzle.position.set(0, 0.79, 1.31);
    g.add(muzzle);
    for (const sx of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.025, 0.09, 4), dark);
      ear.position.set(sx * 0.05, 1.04, 0.96);
      ear.rotation.x = -0.3;
      g.add(ear);
      const eye = mesh(new THREE.SphereGeometry(0.018, 6, 4), '#101418');
      eye.position.set(sx * 0.085, 0.95, 1.07);
      g.add(eye);
      // El bocado y las riendas de oro, hasta las manos del tritón
      g.add(cyl(0.012, 0.012, 0.02, 6, C.gold, sx * 0.06, 0.8, 1.25));
      tileRod(g, V(sx * 0.06, 0.81, 1.25), V(sx * 0.1, 0.62, 0.32), 0.006, C.gold);
    }
    // La crin: una aleta que baja por la nuca
    for (let k = 0; k < 6; k++) {
      const t = k / 5;
      const f = mesh(new THREE.ConeGeometry(0.05, 0.16, 3), mane);
      f.position.set(0, 1.0 - t * 0.55, 0.93 - t * 0.38);
      f.rotation.x = -0.9;
      f.scale.x = 0.25;
      g.add(f);
    }
    // Las patas delanteras, braceando, con aletas en vez de cascos
    for (const sx of [-1, 1]) {
      const knee = V(sx * 0.17, 0.12, 0.85), foot = V(sx * 0.19, -0.04, 1.02);
      tileRod(g, V(sx * 0.14, 0.2, 0.6), knee, 0.07, body, 0.055);
      tileRod(g, knee, foot, 0.055, dark, 0.04);
      const flipper = mesh(new THREE.ConeGeometry(0.09, 0.22, 3), fin);
      flipper.position.copy(foot).add(V(0, -0.02, 0.08));
      flipper.rotation.x = Math.PI / 2;
      flipper.scale.y = 0.3;
      g.add(flipper);
    }
    // El tritón a lomos
    const rider = createSoldier('triton');
    rider.scale.setScalar(1.7);
    rider.position.set(0, 0.3, 0.15);
    g.add(rider);
  },
  brulote(g) {
    // Brulote: barca vieja cargada de brea en llamas
    const hull = shipHull({ len: 1.8, beam: 0.72, depth: 0.38, rise: 0.15, full: 0.55, color: '#3b2a1e', band: '#8a2f22' });
    g.add(hull.mesh);
    squareRig(g, { z: 0.1, h: 1.35, w: 0.8, sh: 0.6, colors: ['#8a2f22', '#6e241b'], stripes: 4, bow: new THREE.Vector3(0, hull.top(1), 0.85), stern: new THREE.Vector3(0, hull.top(0), -0.8) });
    for (const [x, z] of [[-0.15, -0.45], [0.15, -0.45], [0, 0.55]]) {
      g.add(cyl(0.12, 0.12, 0.25, 8, '#2b2017', x, hull.top(0.5) - 0.05, z));
      const flame = makeFire(x, hull.top(0.5) + 0.2, z, 0.368);
      g.add(flame);
    }
  },
  liburna(g) {
    // Liburna: birreme ligera y rápida, con espolón, ojos y vela roja y blanca
    const hull = shipHull({ len: 2.5, beam: 0.62, depth: 0.38, rise: 0.28, full: 0.8, color: '#a8784a', band: '#a8231a' });
    g.add(hull.mesh);
    ram(g, 1.25, 0.1);
    bowEyes(g, 0.98, hull.half(0.98) + 0.005, hull.top(0.9) - 0.1, 0.06);
    sternPost(g, -1.25, hull.top(0));
    oars(g, { n: 8, rows: 2, z0: -0.85, z1: 0.85, x: 0.32, y: hull.top(0.5) - 0.18, len: 0.65 });
    railShields(g, 4, -0.6, 0.7, 0.33, hull.top(0.5) - 0.02, ['#a8231a', '#f4efe6']);
    squareRig(g, { z: 0.1, h: 1.5, w: 1.0, sh: 0.72, colors: ['#f4efe6', '#a8231a'], stripes: 7, bow: new THREE.Vector3(0, hull.top(1), 1.2), stern: new THREE.Vector3(0, hull.top(0) + 0.1, -1.15) });
    addFlag(g, 0, 1.5, 0.1, '#a8231a', 0.35, 0.2);
    steering(g, -0.95, hull.half(-0.95) + 0.03, hull.top(0.1));
  },
  dromon(g) {
    // Dromón: el gran barco de guerra, con dos velas latinas, dos filas de remos, castillo y sifón de fuego
    const hull = shipHull({ len: 4.0, beam: 1.2, depth: 0.6, rise: 0.32, full: 0.6, color: '#5a3a22', band: '#2f6db3' });
    g.add(hull.mesh);
    ram(g, 2.0, 0.14);
    bowEyes(g, 1.55, hull.half(1.55) + 0.005, hull.top(0.9) - 0.15, 0.09);
    sternPost(g, -2.0, hull.top(0), false, '#3a2a20');
    g.add(cyl(0.06, 0.09, 0.6, 6, '#b08a3a', 0, hull.top(0.95), 1.75, { metalness: 0.5 }));
    g.children.at(-1).rotation.x = 1.2;
    // Castillo de popa dorado
    g.add(box(1.0, 0.35, 0.8, '#6b4423', 0, hull.top(0.15) - 0.06, -1.45), box(0.9, 0.06, 0.6, C.gold, 0, hull.top(0.15) + 0.29, -1.45));
    oars(g, { n: 11, rows: 2, z0: -1.25, z1: 1.35, x: 0.58, y: hull.top(0.5) - 0.24, len: 0.8 });
    railShields(g, 7, -1.1, 1.2, 0.6, hull.top(0.5) - 0.02, ['#2f6db3', '#c9a24a', '#a8231a', '#f4efe6']);
    lateenSail(g, 0.8, 2.6, 1.4, '#efe4cc', '#2f6db3');
    lateenSail(g, -0.55, 2.2, 1.1, '#efe4cc', '#a8231a');
    addFlag(g, 0, 2.85, 0.8, '#2f6db3', 0.5, 0.3);
  },
};

/** Barco (unos 2 de eslora) con la proa hacia +Z y la línea de flotación en y = 0. */
export function createShip(type) {
  const g = new THREE.Group();
  (SHIPS[type] ?? SHIPS.mercante)(g);
  // Lo que no se mueve, en una sola pieza: hay muchos barcos a la vez en el mar
  return bakeStatic(g);
}

/** Andamio que rodea un edificio en obras. */
export function createScaffold(height) {
  const g = new THREE.Group();
  const s = 1.9;
  const h = Math.max(2.2, height);
  for (const [x, z] of [[-s, -s], [s, -s], [-s, s], [s, s]]) g.add(box(0.08, h, 0.08, C.woodLight, x, 0, z));
  for (let y = 0.9; y < h; y += 0.9) {
    g.add(box(2 * s, 0.06, 0.06, C.woodLight, 0, y, s), box(2 * s, 0.06, 0.06, C.woodLight, 0, y, -s));
    g.add(box(0.06, 0.06, 2 * s, C.woodLight, s, y, 0), box(0.06, 0.06, 2 * s, C.woodLight, -s, y, 0));
  }
  const crane = new THREE.Group();
  crane.position.set(s, h, s);
  crane.add(box(2.4, 0.1, 0.1, '#e0a020', -0.9, 0, 0));
  crane.add(box(0.03, 0.8, 0.03, C.dark, -1.8, -0.8, 0));
  crane.userData.spin = { axis: 'y', speed: 0.5 };
  g.add(box(0.12, 0.5, 0.12, '#e0a020', s, h - 0.5, s));
  g.add(crane);
  return g;
}

export function disposeTree(obj) {
  // (las piezas compartidas, como las nubes de lo inexplorado, se quedan)
  obj.traverse((o) => !o.userData.shared && o.geometry?.dispose());
}
