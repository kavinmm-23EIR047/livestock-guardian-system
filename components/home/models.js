// Shapes for the homepage farm: cattle, palms, buildings and land, all built in code so there are no model files to load.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** Stores the colour in the geometry, so differently coloured parts can be merged into one mesh. */
export function paint(geometry, color) {
  const c = new THREE.Color(color);
  const n = geometry.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  geometry.deleteAttribute('uv');
  if (!geometry.index) geometry.setIndex([...Array(n).keys()]);
  return geometry;
}

/** A closed tube along a path with an oval cross-section: [x, y, z, half width, half height]. */
export function limb(path, color, up = V(0, 1, 0), sides = 12) {
  const points = path.map(([x, y, z]) => V(x, y, z));
  const position = [];
  const index = [];
  points.forEach((p, i) => {
    const t = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
    const side = t.clone().cross(up).normalize();
    const rise = side.clone().cross(t);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const q = p.clone().addScaledVector(side, Math.cos(a) * path[i][3]).addScaledVector(rise, Math.sin(a) * path[i][4]);
      position.push(q.x, q.y, q.z);
      if (i < points.length - 1) {
        const k = (j + 1) % sides, a0 = i * sides + j, b0 = (i + 1) * sides + j, a1 = i * sides + k, b1 = (i + 1) * sides + k;
        index.push(a0, b0, a1, b0, b1, a1);
      }
    }
  });
  const last = (points.length - 1) * sides, c0 = points.length * sides, c1 = c0 + 1;
  position.push(...points[0].toArray(), ...points.at(-1).toArray());
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides;
    index.push(c0, j, k, c1, last + k, last + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return paint(g, color);
}
const ball = (x, y, z, sx, sy, sz, color) => paint(new THREE.SphereGeometry(1, 14, 10).scale(sx, sy, sz).translate(x, y, z), color);
export const box = (x, y, z, sx, sy, sz, color) => paint(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), color);

/** Where the head joins the body. The head turns around this point. */
export const NECK = V(0.78, 1.34, 0);

/** A zebu facing +x, with hump, horns, ear tag and sensor collar. */
export function cowParts({ coat, shade, horn = '#4a4038' }) {
  const legs = [[-0.8, 0.22], [-0.8, -0.22], [0.62, 0.2], [0.62, -0.2]].flatMap(([x, z]) => [
    limb([[x, 1.1, z, 0.17, 0.2], [x, 0.78, z, 0.13, 0.16], [x + 0.02, 0.5, z, 0.075, 0.085], [x, 0.22, z, 0.06, 0.065], [x, 0.1, z, 0.075, 0.08]], coat, V(1, 0, 0), 8),
    paint(new THREE.CylinderGeometry(0.075, 0.095, 0.12, 8).translate(x, 0.06, z), '#2d2825'),
  ]);
  const body = mergeGeometries([
    limb([[-1.2, 1.24, 0, 0.1, 0.14], [-1.12, 1.22, 0, 0.27, 0.3], [-0.9, 1.18, 0, 0.36, 0.4], [-0.45, 1.1, 0, 0.42, 0.43], [0, 1.07, 0, 0.44, 0.45], [0.45, 1.12, 0, 0.39, 0.46], [0.8, 1.2, 0, 0.3, 0.42], [1, 1.25, 0, 0.18, 0.28]], coat, undefined, 16),
    ball(0.45, 1.6, 0, 0.3, 0.27, 0.17, shade),
    ball(-0.6, 0.74, 0, 0.2, 0.14, 0.16, '#d9a594'),
    limb([[-1.16, 1.42, 0, 0.05, 0.05], [-1.32, 1.22, 0, 0.04, 0.04], [-1.38, 0.8, 0, 0.03, 0.03], [-1.36, 0.6, 0, 0.03, 0.03]], coat, V(0, 0, 1), 6),
    ball(-1.36, 0.5, 0, 0.06, 0.16, 0.06, '#2d2825'),
    ...legs,
  ]);
  const strap = new THREE.TorusGeometry(1, 0.11, 8, 24).scale(0.235, 0.31, 0.5)
    .applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(-0.6, 0.8, 0), V(0.8, 0.6, 0))).translate(0.24, 0.2, 0);
  const head = mergeGeometries([
    limb([[-0.15, -0.1, 0, 0.26, 0.38], [0.1, 0.08, 0, 0.22, 0.32], [0.38, 0.32, 0, 0.16, 0.23], [0.56, 0.46, 0, 0.13, 0.17]], shade, undefined, 14),
    ball(0.2, -0.16, 0, 0.26, 0.28, 0.05, coat),
    limb([[0.44, 0.56, 0, 0.1, 0.1], [0.55, 0.52, 0, 0.17, 0.18], [0.74, 0.4, 0, 0.15, 0.17], [0.95, 0.24, 0, 0.105, 0.12], [1.08, 0.14, 0, 0.11, 0.11]], coat),
    ball(1.1, 0.12, 0, 0.09, 0.095, 0.11, '#3a322e'),
    ...[1, -1].flatMap((s) => [
      ball(0.73, 0.5, s * 0.135, 0.035, 0.04, 0.025, '#171312'),
      ball(0.5, 0.46, s * 0.3, 0.07, 0.085, 0.17, shade),
      limb([[0.5, 0.65, s * 0.09, 0.055, 0.055], [0.44, 0.84, s * 0.2, 0.045, 0.045], [0.45, 1.02, s * 0.25, 0.03, 0.03], [0.52, 1.16, s * 0.22, 0.008, 0.008]], horn, V(0, 0, 1), 7),
    ]),
    box(0.535, 0.35, 0.4, 0.04, 0.17, 0.14, '#f7c52b'),
    paint(strap, '#0b1f3a'),
    box(0.43, -0.1, 0, 0.24, 0.18, 0.2, '#f7c52b'),
  ]);
  return { body, head };
}

function frond(angle, droop, length) {
  const g = new THREE.PlaneGeometry(length, 0.62, 7, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) / length + 0.5;
    const w = p.getY(i);
    p.setXYZ(i, t * length * (1 - 0.22 * t * droop), Math.sin(t * 1.5) * 0.65 - t * t * droop * 1.9 - Math.abs(w) * 0.45, w * Math.sin(Math.min(1, t * 0.85 + 0.15) * Math.PI) * 1.15);
  }
  g.rotateY(angle);
  g.computeVertexNormals();
  return g;
}

export function palmGeometry(seed) {
  const r = random(seed);
  const h = 6.2 + r() * 1.8, lean = 0.5 + r() * 0.9;
  const parts = [limb([[0, 0, 0, 0.24, 0.24], [lean * 0.12, h * 0.3, 0, 0.16, 0.16], [lean * 0.45, h * 0.65, 0, 0.13, 0.13], [lean, h, 0, 0.12, 0.12]], '#94816a', V(0, 0, 1), 8)];
  for (let i = 0; i < 11; i++) parts.push(paint(frond(i * 2.4, 0.55 + r() * 0.75, 2.7 + r() * 0.5).translate(lean, h, 0), i % 3 ? '#3f8a48' : '#5da653'));
  for (let i = 0; i < 4; i++) parts.push(ball(lean + Math.cos(i * 1.6) * 0.2, h - 0.2, Math.sin(i * 1.6) * 0.2, 0.15, 0.17, 0.15, '#86a13d'));
  return mergeGeometries(parts);
}

export function shedGeometry() {
  const parts = [box(0, 0.08, 0, 11, 0.16, 5.6, '#c9c2b4'), box(0, 0.75, -2.4, 10.4, 1.3, 0.16, '#efe6d2'), box(0, 0.5, 1.5, 9.4, 0.5, 0.7, '#a89c88')];
  for (let x = -5; x <= 5; x += 2.5) for (const z of [-2.4, 2.4]) parts.push(box(x, 1.45, z, 0.18, 2.7, 0.18, '#73563d'));
  for (const s of [1, -1]) {
    parts.push(paint(new THREE.BoxGeometry(11.8, 0.14, 3.6).rotateX(s * 0.42).translate(0, 3.42, s * 1.55), '#bd5b3c'));
    for (let i = 0; i < 15; i++) parts.push(paint(new THREE.BoxGeometry(0.16, 0.1, 3.6).rotateX(s * 0.42).translate(-5.6 + i * 0.8, 3.54, s * 1.55), '#a64b30'));
  }
  parts.push(box(0, 4.18, 0, 11.9, 0.2, 0.4, '#96432b'));
  return mergeGeometries(parts);
}

export function houseGeometry() {
  const roof = new THREE.ConeGeometry(3.5, 1.9, 4).rotateY(Math.PI / 4).scale(1.15, 1, 0.95).translate(0, 3.5, 0);
  return mergeGeometries([box(0, 1.3, 0, 4.4, 2.6, 3.6, '#f1e7d0'), paint(roof, '#bd5b3c'), box(-1, 0.95, 1.82, 0.9, 1.9, 0.08, '#2c5a78')]);
}

/** A block of land cut out of the ground, with grass on top and soil layers below. */
export function islandGeometry(w, d, grass) {
  const outline = (x, z, r) => {
    const s = new THREE.Shape();
    s.moveTo(-x + r, -z); s.lineTo(x - r, -z); s.quadraticCurveTo(x, -z, x, -z + r); s.lineTo(x, z - r); s.quadraticCurveTo(x, z, x - r, z);
    s.lineTo(-x + r, z); s.quadraticCurveTo(-x, z, -x, z - r); s.lineTo(-x, -z + r); s.quadraticCurveTo(-x, -z, -x + r, -z);
    return s;
  };
  const layer = (inset, depth, top, color) => paint(new THREE.ExtrudeGeometry(outline(w / 2 - inset, d / 2 - inset, 5), { depth, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.3, bevelSegments: 2, curveSegments: 10 })
    .rotateX(Math.PI / 2).translate(0, top - 0.3, 0), color);
  return mergeGeometries([layer(0, 0.7, 0, grass), layer(0.25, 1.5, -1.1, '#8d6444'), layer(1.1, 1.5, -2.9, '#6f4c35'), layer(2.6, 1.2, -4.7, '#573b2b')]);
}

/** Fence around the pasture, with an open gate on the right between z = 2 and z = 6. */
export const PASTURE = { x0: -21, x1: 13, z0: -5, z1: 14 };
export function fenceGeometry() {
  const { x0, x1, z0, z1 } = PASTURE;
  const parts = [];
  const run = (ax, az, bx, bz) => {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 2);
    for (let i = 0; i <= n; i++) parts.push(box(ax + ((bx - ax) * i) / n, 0.55, az + ((bz - az) * i) / n, 0.14, 1.1, 0.14, '#7a5c42'));
    for (const y of [0.5, 0.9]) parts.push(box((ax + bx) / 2, y, (az + bz) / 2, Math.abs(bx - ax) || 0.07, 0.08, Math.abs(bz - az) || 0.07, '#957453'));
  };
  run(x0, z1, x1, z1);
  run(x0, z0, x0, z1);
  run(x1, z0, x1, 2);
  run(x1, 6, x1, z1);
  run(x0, z0, -3, z0);
  return mergeGeometries(parts);
}

/** The boundary drawn on the map, shown as dashes on the ground. */
export function boundaryGeometry() {
  const { x0, x1, z0, z1 } = PASTURE;
  const parts = [];
  for (let x = x0 - 1; x < x1 + 1; x += 1.3) for (const z of [z0 - 1.2, z1 + 1]) parts.push(box(x + 0.4, 0.09, z, 0.8, 0.05, 0.22, '#fff'));
  for (let z = z0 - 1.2; z < z1 + 1; z += 1.3) for (const x of [x0 - 1, x1 + 1]) parts.push(box(x, 0.09, z + 0.4, 0.22, 0.05, 0.8, '#fff'));
  return mergeGeometries(parts);
}

export function mastGeometry() {
  const parts = [box(0, 0.12, 0, 1.4, 0.24, 1.4, '#b9b4aa'), box(0.32, 2.1, 0.2, 0.75, 0.95, 0.42, '#f4f6f8'), box(0.32, 2.42, 0.42, 0.75, 0.16, 0.02, '#1e7f4f'),
    paint(new THREE.CylinderGeometry(0.045, 0.045, 1.7, 8).translate(0, 9, 0), '#f4f6f8')];
  for (const [x, z] of [[0.22, 0.22], [-0.22, 0.22], [0, -0.26]]) parts.push(limb([[x, 0.2, z, 0.045, 0.045], [x * 0.5, 8.2, z * 0.5, 0.035, 0.035]], '#c8d0d8', V(1, 0, 0), 6));
  for (let y = 0.8; y < 8.2; y += 0.7) parts.push(paint(new THREE.TorusGeometry(0.26 * (1 - y / 17), 0.02, 4, 3).rotateX(Math.PI / 2).rotateY(0.5).translate(0, y, 0), '#c8d0d8'));
  return mergeGeometries(parts);
}

export function databaseGeometry() {
  return mergeGeometries([0, 1, 2].flatMap((i) => [
    paint(new THREE.CylinderGeometry(3.1, 3.1, 1.7, 36).translate(0, i * 2.1, 0), '#ffffff'),
    paint(new THREE.CylinderGeometry(3.16, 3.16, 0.35, 36).translate(0, i * 2.1 - 0.3, 0), '#f7c52b'),
  ]));
}
