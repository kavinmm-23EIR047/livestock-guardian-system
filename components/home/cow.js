// 3D cattle, built in code. The skin is one smooth surface blended over simple inner shapes, so no joins are visible.
// Dairy cows have no horns and no hump, a level back and a large udder. Native (zebu) cattle have horns, a hump and a dewlap.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, limb, paint } from './models';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Where the head joins the body. The head turns around this point. */
export const NECK = V(0.78, 1.34, 0);
/** The farm scene turns a grazing head down by this angle. The grazing shape is built for it. */
export const GRAZE = -1.32;

const HOOF = '#2d2825', PINK = '#dba596';
export const COWS = {
  holstein: { kind: 'dairy', coat: '#f3f0e6', patch: '#272321', face: '#272321', nose: '#463d3c', blaze: true },
  redHolstein: { kind: 'dairy', coat: '#f3eee0', patch: '#96492a', face: '#96492a', nose: '#dda799', blaze: true },
  jersey: { kind: 'dairy', coat: '#c08648', face: '#c08648', nose: '#4a3d38', ring: '#efdcc0', legs: '#a8713a' },
  nativeWhite: { kind: 'native', coat: '#ebe6d8', face: '#ddd7c9', nose: '#3a322f', hump: '#a8a194', horn: '#4a4038' },
  nativeRed: { kind: 'native', coat: '#a9592f', face: '#a9592f', nose: '#3a2d28', hump: '#8a4726', horn: '#4a3a32' },
  buffalo: { kind: 'buffalo', coat: '#403b38', face: '#403b38', nose: '#5d5350', horn: '#5b5149' },
};

const NATIVE = /\b(gir|sahiwal|kangay[ae]m|umblach\w*|hallikar|ongole|tharparkar|sindhi|kankrej|rathi|pul[iy]k+ulam|bargur|alambadi|vechur|deoni|hariana|amrit ?mahal|krishna valley|malnad\w*|punganur|nattu|native|desi|zebu)\b/i;
/** The model that matches an animal's record. A cow whose breed is not known to be native is drawn as a dairy cow. */
export function cowStyle({ type, breed = '' }) {
  if (type === 'Buffalo') return COWS.buffalo;
  if (NATIVE.test(breed)) return /kangay|umblach|hallikar|ongole|tharparkar|hariana|amrit|puli|alambadi/i.test(breed) ? COWS.nativeWhite : COWS.nativeRed;
  return /jersey/i.test(breed) ? COWS.jersey : COWS.holstein;
}

/* ---------- smooth skin: distance to simple shapes, blended, then turned into triangles ---------- */

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const size = (a, b, c) => Math.sqrt(a * a + b * b + c * c); // much faster than Math.hypot
const blend = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const egg = (x, y, z, rx, ry, rz) => (px, py, pz) => {
  const a = (px - x) / rx, b = (py - y) / ry, c = (pz - z) / rz;
  const n = size(a, b, c), m = size(a / rx, b / ry, c / rz);
  return m < 1e-9 ? -Math.min(rx, ry, rz) : (n * (n - 1)) / m;
};
/** A tapered rod from a to b, squeezed sideways by flat. */
const rod = ([ax, ay, az, ra], [bx, by, bz, rb], flat = 1) => {
  const dx = bx - ax, dy = by - ay, dz = (bz - az) / flat, len = dx * dx + dy * dy + dz * dz;
  return (px, py, pz) => {
    const x = px - ax, y = py - ay, z = (pz - az) / flat;
    const t = clamp((x * dx + y * dy + z * dz) / len);
    return (size(x - dx * t, y - dy * t, z - dz * t) - ra - (rb - ra) * t) * (flat < 1 ? flat + 0.1 : 1);
  };
};
/** Shapes are [distance function, blend size]. Both sides are equal, so only one is described. */
const union = (shapes) => (x, y, z) => {
  const side = Math.abs(z);
  let d = shapes[0][0](x, y, side);
  for (let i = 1; i < shapes.length; i++) d = blend(d, shapes[i][0](x, y, side), shapes[i][1]);
  return d;
};

/** Triangles for the surface where f is 0 (surface nets), with normals taken from f itself. */
function skin(f, [x0, y0, z0], [x1, y1, z1], h) {
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1;
  const at = (i, j, k) => i + nx * (j + ny * k);
  const d = new Float32Array(nx * ny * nz);
  // Blocks that are clearly far from the surface are filled without measuring every point.
  const B = 6, far = h * B * 0.87 * 1.7;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const middle = f(x0 + (i + B / 2) * h, y0 + (j + B / 2) * h, z0 + (k + B / 2) * h), skip = Math.abs(middle) > far;
    for (let c = k; c < Math.min(k + B, nz); c++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++) d[at(a, b, c)] = skip ? middle : f(x0 + a * h, y0 + b * h, z0 + c * h);
  }
  const cell = new Int32Array(d.length).fill(-1), position = [], normal = [], index = [];
  const e = h * 0.25;
  const slope = (x, y, z) => { // four samples on a small tetrahedron
    const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), q = f(x + e, y + e, z + e);
    const gx = a - b - c + q, gy = c - a - b + q, gz = b - a - c + q, l = size(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l, l / (4 * e), (a + b + c + q) / 4];
  };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let a = 0; a < 8; a++) {
      const ai = a & 1, aj = (a >> 1) & 1, ak = a >> 2, da = d[at(i + ai, j + aj, k + ak)];
      for (const bit of [1, 2, 4]) {
        if (a & bit) continue;
        const b = a | bit, db = d[at(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))];
        if (da < 0 === db < 0) continue;
        const t = da / (da - db);
        sx += ai + (bit === 1 ? t : 0); sy += aj + (bit === 2 ? t : 0); sz += ak + (bit === 4 ? t : 0); n++;
      }
    }
    if (!n) continue;
    let x = x0 + (i + sx / n) * h, y = y0 + (j + sy / n) * h, z = z0 + (k + sz / n) * h;
    const g = slope(x, y, z);
    const move = clamp(g[4] / Math.max(g[3], 0.3), -h / 2, h / 2); // settle on the surface
    x -= g[0] * move; y -= g[1] * move; z -= g[2] * move;
    cell[at(i, j, k)] = position.length / 3;
    position.push(x, y, z);
    normal.push(g[0], g[1], g[2]);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = d[at(i, j, k)] < 0;
    const quad = (other, a, b, c, e2) => {
      if (inside === other < 0) return;
      if (inside) index.push(a, b, c, a, c, e2); else index.push(a, c, b, a, e2, c);
    };
    quad(d[at(i + 1, j, k)], cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)]);
    quad(d[at(i, j + 1, k)], cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)]);
    quad(d[at(i, j, k + 1)], cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return paint(g, '#fff');
}

/** Colours each point by its position. colorAt returns a colour, or [from, to, amount] for a clean edge. */
function dye(geometry, colorAt) {
  const p = geometry.attributes.position, color = geometry.attributes.color, c = new THREE.Color(), to = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const v = colorAt(p.getX(i), p.getY(i), p.getZ(i));
    if (Array.isArray(v)) c.set(v[0]).lerp(to.set(v[1]), clamp(v[2])); else c.set(v);
    c.toArray(color.array, i * 3);
  }
  return geometry;
}

/* ---------- anatomy ---------- */

// Skull: [x, y] of its centre measured from NECK, and how far the nose points down.
const HEAD = 1.15; // size of the head
const POSES = {
  up: { skull: [0.29, 0.36], tilt: -0.5, collar: [0.12, 0.1], axis: [0.87, 0.5] },
  graze: { skull: [0.52, -0.74], tilt: -1.12, collar: [0.22, -0.28], axis: [0.5, -0.87] },
};
/** Turns a point measured from NECK into a point of the skull. */
const toSkull = ({ skull: [sx, sy], tilt }) => (x, y) => [((x - sx) * Math.cos(tilt) + (y - sy) * Math.sin(tilt)) / HEAD, ((y - sy) * Math.cos(tilt) - (x - sx) * Math.sin(tilt)) / HEAD];

const neckRod = (pose, end, less) => {
  const [sx, sy] = pose.skull, from = [-0.1, -0.14], to = [sx - 0.06, sy - 0.03];
  const r = (t) => 0.36 + (0.185 - 0.36) * t - less;
  return (ox, oy) => rod([from[0] + ox, from[1] + oy, 0, r(0)], [from[0] + (to[0] - from[0]) * end + ox, from[1] + (to[1] - from[1]) * end + oy, 0, r(end)], 0.74);
};

const shapes = new Map();
/** The uncoloured skin, kept because several coats share one shape. */
function shape(kind, poseName, fine) {
  const key = `${kind}${poseName}${fine}`;
  if (shapes.has(key)) return shapes.get(key);
  const pose = POSES[poseName], native = kind === 'native';
  const body = union([
    [egg(-0.18, 1.05, 0, 0.92, 0.475, 0.42), 0],
    [egg(-0.8, 1.19, 0, 0.4, 0.34, 0.33), 0.2],
    [egg(0.52, 1.13, 0, 0.44, 0.43, 0.32), 0.2],
    [neckRod(pose, 0.42, 0)(NECK.x, NECK.y), 0.16],
    [egg(0.84, 1, 0, 0.17, 0.2, 0.15), 0.16], // brisket
    // hind leg: thigh, hock, shank, fetlock
    [egg(-0.83, 0.97, 0.19, 0.25, 0.36, 0.14), 0.12],
    [rod([-0.8, 0.84, 0.2, 0.135], [-0.91, 0.5, 0.2, 0.07]), 0.1],
    [rod([-0.91, 0.5, 0.2, 0.072], [-0.87, 0.1, 0.2, 0.054]), 0.05],
    [egg(-0.87, 0.16, 0.2, 0.06, 0.06, 0.058), 0.04],
    // front leg: shoulder, forearm, knee, shank, fetlock
    [egg(0.56, 0.98, 0.19, 0.19, 0.36, 0.13), 0.12],
    [rod([0.59, 0.84, 0.2, 0.12], [0.61, 0.48, 0.2, 0.072]), 0.1],
    [egg(0.62, 0.46, 0.2, 0.072, 0.085, 0.07), 0.05],
    [rod([0.61, 0.44, 0.2, 0.068], [0.62, 0.1, 0.2, 0.054]), 0.05],
    [egg(0.62, 0.16, 0.2, 0.06, 0.06, 0.058), 0.04],
    ...(native ? [[egg(0.4, 1.6, 0, 0.235, 0.21, 0.15), 0.07], [egg(0.86, 0.98, 0, 0.19, 0.3, 0.05), 0.08]] : [[egg(-0.76, 1.38, 0.19, 0.15, 0.11, 0.1), 0.1]]),
  ]);
  const skull = union([
    [egg(0, 0, 0, 0.175, 0.175, 0.15), 0],
    [rod([0.06, 0, 0, 0.15], [0.33, -0.035, 0, 0.1], 0.92), 0.07],
    [rod([-0.02, -0.1, 0, 0.1], [0.3, -0.095, 0, 0.065], 0.95), 0.06], // jaw
    [egg(0.4, -0.04, 0, 0.09, 0.09, 0.108), 0.07], // muzzle
    [egg(0.1, 0.075, 0.1, 0.06, 0.045, 0.045), 0.05], // brow
  ]);
  const local = toSkull(pose), neck = union([[neckRod(pose, 1, 0.012)(0, 0), 0], ...(native && poseName === 'up' ? [[egg(0.16, -0.06, 0, 0.14, 0.3, 0.04), 0.07]] : [])]);
  const head = (x, y, z) => { const [u, v] = local(x, y); return blend(neck(x, y, z), skull(u, v, z / HEAD) * HEAD, 0.11); };
  const h = fine ? 0.03 : 0.066;

  // The collar follows the real outline of the neck.
  const [cx, cy] = pose.collar, [ax, ay] = pose.axis, spine = [];
  const neckAt = (x, y, z) => Math.min(head(x, y, z), body(x + NECK.x, y + NECK.y, z));
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, dir = [-ay * Math.sin(a), ax * Math.sin(a), Math.cos(a)];
    let r = 0.1;
    for (let n = 0; n < 40; n++) r += Math.max(0.0005, -neckAt(cx + dir[0] * r, cy + dir[1] * r, dir[2] * r) * 0.8);
    spine.push({ dir, r: Math.min(r, 0.42) + 0.012 });
  }
  const position = [], index = [];
  spine.forEach(({ dir, r }, i) => {
    for (let j = 0; j < 8; j++) {
      const b = (j / 8) * Math.PI * 2, out = r + Math.cos(b) * 0.026, along = Math.sin(b) * 0.052;
      position.push(cx + dir[0] * out + ax * along, cy + dir[1] * out + ay * along, dir[2] * out);
      const i2 = ((i + 1) % 48) * 8, j2 = (j + 1) % 8;
      index.push(i * 8 + j, i2 + j, i * 8 + j2, i2 + j, i2 + j2, i * 8 + j2);
    }
  });
  const strap = new THREE.BufferGeometry();
  strap.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  strap.setIndex(index);
  strap.computeVertexNormals();
  const low = spine.reduce((a, b) => (b.dir[1] * b.r < a.dir[1] * a.r ? b : a));

  const made = {
    body: skin(body, [-1.32, 0.02, -0.56], [1.4, 1.96, 0.56], h),
    head: skin(head, [-0.56, poseName === 'up' ? -0.62 : -1.36, -0.36], [1.05, 0.7, 0.36], fine ? 0.024 : 0.05),
    strap, box: [cx + low.dir[0] * (low.r + 0.08), cy + low.dir[1] * (low.r + 0.08)],
  };
  shapes.set(key, made);
  return made;
}

/** Adds in-between rings to a limb path, so that a few control points give a rounded shape. */
function smooth(path, steps = 5) {
  const out = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b, c, d] = [path[Math.max(i - 1, 0)], path[i], path[i + 1], path[Math.min(i + 2, path.length - 1)]];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
    }
  }
  return [...out, path.at(-1)];
}

// Dark areas of a Holstein: centre and size. The two sides differ, as on a real cow.
const PATCHES = [[0.78, 1.3, 0.3, 0.42, 0.52, 0.5], [-0.2, 1.42, 0.25, 0.4, 0.34, 0.42], [-1.04, 1.34, 0.12, 0.24, 0.36, 0.4], [0.08, 0.84, 0.4, 0.14, 0.14, 0.2], [0.8, 1.35, -0.3, 0.38, 0.45, 0.4], [-0.45, 1.2, -0.35, 0.42, 0.34, 0.3], [0.2, 1, -0.42, 0.14, 0.17, 0.2]];
const patchAt = (x, y, z, soft) => {
  const edge = 1 + 0.2 * Math.sin(x * 9 + y * 6) + 0.13 * Math.sin(y * 11 - z * 8);
  let most = 0;
  for (const [px, py, pz, sx, sy, sz] of PATCHES) most = Math.max(most, clamp((edge - ((x - px) / sx) ** 2 - ((y - py) / sy) ** 2 - ((z - pz) / sz) ** 2) / soft + 0.5));
  return most;
};

/** Body and head of one animal facing +x, with ear tag and sensor collar. fine is for close views, graze puts the head down. */
export function cowParts(style, { fine = false, graze = false } = {}) {
  const { kind, coat, patch, face, nose, ring, horn, hump, blaze, legs = coat } = style;
  const native = kind === 'native', buffalo = kind === 'buffalo';
  const round = () => new THREE.SphereGeometry(1, fine ? 20 : 9, fine ? 14 : 7);
  const ball = (x, y, z, sx, sy, sz, color) => paint(round().scale(sx, sy, sz).translate(x, y, z), color);
  const poseName = graze ? 'graze' : 'up', pose = POSES[poseName], made = shape(kind, poseName, fine);
  const local = toSkull(pose);

  const body = mergeGeometries([
    dye(made.body.clone(), (x, y, z) => {
      if (patch) return [coat, patch, graze && x > 0.8 && y > 0.8 ? 1 : patchAt(x, y, z, fine ? 0.2 : 0.4) * clamp((y - 0.56) / 0.08)];
      if (hump && x > 0 && y > 1.5) return [coat, hump, (y - 1.54) / 0.12];
      return [coat, legs, (0.75 - y) / 0.4];
    }),
    ...(native ? [ball(-0.56, 0.66, 0, 0.17, 0.12, 0.14, PINK)] : [
      ball(-0.54, 0.66, 0, 0.27, 0.2, 0.2, buffalo ? '#6d5751' : PINK),
      ...[[-0.66, 0.1], [-0.66, -0.1], [-0.42, 0.1], [-0.42, -0.1]].map(([x, z]) => limb([[x, 0.53, z, 0.034, 0.034], [x, 0.42, z, 0.026, 0.026], [x, 0.395, z, 0.012, 0.012]], buffalo ? '#5a4641' : '#d1988a', V(1, 0, 0), 10)),
    ]),
    limb(smooth([[-1.06, 1.42, 0, 0.06, 0.06], [-1.2, 1.4, 0, 0.048, 0.048], [-1.3, 1.22, 0, 0.038, 0.038], [-1.33, 0.86, 0, 0.028, 0.028], [-1.32, 0.64, 0, 0.026, 0.026]]), coat, V(0, 0, 1), 10),
    ball(-1.32, 0.53, 0, 0.055, 0.15, 0.055, patch ? '#f3eee0' : HOOF),
    ...[-0.86, 0.63].flatMap((x) => [0.2, -0.2].map((z) => paint(new THREE.CylinderGeometry(0.058, 0.088, 0.11, fine ? 16 : 8).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, -0.35, 0, 0, 0)).translate(x + 0.02, 0.055, z), HOOF))),
  ]);

  const part = (geometry) => geometry.scale(HEAD, HEAD, HEAD).applyMatrix4(new THREE.Matrix4().makeRotationZ(pose.tilt)).translate(pose.skull[0], pose.skull[1], 0);
  const hornPath = (path) => limb(smooth(path.map(([x, y, z, w]) => [x, y, z, w, w])), horn, V(0, 0, 1), 14);
  const c = Math.cos(POSES.up.tilt), sn = -Math.sin(POSES.up.tilt);
  const raise = ([x, y, z, w]) => [-0.03 + x * c - y * sn, 0.1 + x * sn + y * c, z, w]; // horns are described for a raised head
  const horns = (s) => {
    if (native) return [hornPath([[0, 0, s * 0.06, 0.05], [-0.06, 0.16, s * 0.15, 0.047], [-0.07, 0.34, s * 0.18, 0.034], [0.02, 0.52, s * 0.13, 0.006]].map(raise))];
    if (buffalo) return [hornPath([[0, 0, s * 0.07, 0.058], [-0.16, 0.06, s * 0.2, 0.054], [-0.36, 0.12, s * 0.26, 0.043], [-0.5, 0.27, s * 0.22, 0.028], [-0.47, 0.42, s * 0.15, 0.006]].map(raise))];
    return []; // dairy cows are hornless
  };
  const ear = (s, grow, color, forward) => paint(round().scale(0.03 * grow, 0.088 * grow, 0.155 * grow).rotateY(s * -0.55).rotateX(s * (native ? 0.35 : -0.12)).translate(-0.05 + forward, 0.07, s * (0.23 + forward * 0.5)), color);
  const [bx, by] = made.box;
  const head = mergeGeometries([
    dye(made.head.clone(), (x, y, z) => {
      const [u, v] = local(x, y);
      if (u > 0.36) return [ring || face, nose, (u - 0.39) / 0.025];
      if (ring && u > 0.27) return [face, ring, (u - 0.3) / 0.04];
      if (u > -0.16 && Math.hypot(u, v) < 0.42) {
        if (blaze && v > -0.02) return [face, coat, (0.045 + Math.max(0, -u) * 0.35 - Math.abs(z)) / 0.02];
        if (ring) return [face, ring, (0.075 - Math.hypot(u - 0.12, v - 0.06, Math.abs(z) - 0.13)) / 0.03]; // pale eye ring
        return face;
      }
      return patch || coat;
    }),
    ...(native || buffalo ? [] : [part(ball(-0.05, 0.16, 0, 0.085, 0.05, 0.075, blaze ? coat : face))]), // poll
    ...[1, -1].flatMap((s) => [
      part(ball(0.135, 0.062, s * 0.132, 0.034, 0.036, 0.022, '#120e0d')),
      part(ball(0.147, 0.075, s * 0.152, 0.008, 0.009, 0.005, '#ffffff')),
      part(ball(0.474, 0, s * 0.048, 0.008, 0.02, 0.015, '#171110')),
      part(ear(s, 1, face, 0)), part(ear(s, 0.76, PINK, 0.017)),
      ...horns(s).map(part),
    ]),
    part(box(0, 0, 0, 0.02, 0.14, 0.1, '#f7c52b').rotateY(-0.55).translate(0.005, -0.03, 0.265)),
    paint(made.strap.clone(), '#0f2444'),
    box(bx, by, 0, 0.24, 0.16, 0.2, '#f7c52b'),
  ]);
  if (graze) head.applyMatrix4(new THREE.Matrix4().makeRotationZ(-GRAZE));
  return { body, head };
}
