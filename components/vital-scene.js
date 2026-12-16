// One animal, its gateway and the farm cloud in 3D, moved by real readings. Plain three.js, loaded only when needed.
import * as THREE from 'three';
import { databaseGeometry, mastGeometry, paint, random } from './home/models';
import { cowParts, cowStyle, NECK } from './home/cow';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COLLAR = V(1.1, 1.3, 0.25), MAST = V(4.1, 0, -0.9), CLOUD = V(7, 1.35, -0.4);
const GREEN = '#1e7f4f', RED = '#b42318', GREY = '#9aa7b6';
const HOP = 1100; // milliseconds a packet needs for each of the two hops

/** Size of the heart at this point of one beat, 0 to 1: a strong push and a weaker one after it. */
const beatAt = (f) => Math.min(1, Math.exp(-(((f - 0.1) / 0.06) ** 2)) + 0.5 * Math.exp(-(((f - 0.32) / 0.07) ** 2)));

function heartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -1);
  s.bezierCurveTo(-0.5, -0.55, -1.05, -0.1, -1.05, 0.4);
  s.bezierCurveTo(-1.05, 0.95, -0.35, 1.1, 0, 0.55);
  s.bezierCurveTo(0.35, 1.1, 1.05, 0.95, 1.05, 0.4);
  s.bezierCurveTo(1.05, -0.1, 0.5, -0.55, 0, -1);
  return new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.15, bevelSegments: 3, curveSegments: 14 }).center();
}

/**
 * trace is a 2D canvas for the moving pulse line. labels holds DOM elements for collar, gateway and cloud.
 * update({ bpm, heartBad, hot, online }) changes what is shown, packet() sends one reading along the path.
 */
export function createVitalScene(canvas, { animal = {}, trace, labels = {}, still = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 80);
  const solid = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  const glow = (color, extra) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, ...extra });
  const add = (geometry, material, at, parent = scene) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.copy(at);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  scene.add(new THREE.HemisphereLight('#f2f8ff', '#8a9a62', 1.7));
  const sun = new THREE.DirectionalLight('#fff3d6', 2.6);
  sun.position.set(-3, 8, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 9, top: 6, bottom: -5, near: 1, far: 24 });
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  const ground = solid();
  add(paint(new THREE.CylinderGeometry(1, 1, 0.22, 64).scale(5.3, 1, 2.3), '#86b45a'), ground, V(2.5, -0.11, 0));
  add(paint(new THREE.CylinderGeometry(0.985, 0.9, 0.4, 64).scale(5.3, 1, 2.3), '#8d6444'), ground, V(2.5, -0.42, 0));
  const r = random(17), dummy = new THREE.Object3D();
  const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.03, 0.16, 4), new THREE.MeshStandardMaterial({ color: '#6f9f47', roughness: 1 }), 220);
  for (let i = 0; i < tufts.count; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.95;
    dummy.position.set(2.5 + Math.cos(a) * d * 5.3, 0.06, Math.sin(a) * d * 2.3);
    dummy.rotation.set((r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
  }
  scene.add(tufts);

  const parts = cowParts(cowStyle(animal), { fine: true });
  const hide = solid();
  const cow = new THREE.Group();
  cow.rotation.y = -0.12;
  scene.add(cow);
  const body = add(parts.body, hide, V(0, 0, 0), cow);
  const head = add(parts.head, hide, NECK, cow);

  // Drawn over the body, as if seen through the skin.
  const heart = add(heartGeometry(), glow(RED, { depthTest: false }), V(0.48, 1.12, 0.35), cow);
  heart.castShadow = heart.receiveShadow = false;
  heart.renderOrder = 10;
  const waves = [0, 1].map(() => {
    const m = add(new THREE.RingGeometry(0.94, 1, 48), glow(RED, { depthTest: false }), heart.position, cow);
    m.castShadow = m.receiveShadow = false;
    m.renderOrder = 9;
    return m;
  });

  add(mastGeometry(), solid(), MAST).scale.setScalar(0.34);
  const top = MAST.clone().setY(3.35);
  const beacon = add(new THREE.SphereGeometry(0.07, 14, 12), glow(GREEN), top);
  const cloud = add(databaseGeometry(), solid(), CLOUD);
  cloud.scale.setScalar(0.19);
  beacon.castShadow = false;

  const arc = (a, b, lift) => new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(V(0, lift, 0)), b);
  const hops = [arc(COLLAR, top, 1.1), arc(top, CLOUD.clone().add(V(0, 1.05, 0)), 0.7)];
  const lineMat = new THREE.LineDashedMaterial({ color: GREEN, dashSize: 0.12, gapSize: 0.09, transparent: true });
  for (const h of hops) scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(h.getPoints(48)), lineMat).computeLineDistances());
  const dots = [0, 1, 2, 3].map((i) => {
    const m = add(new THREE.SphereGeometry(0.085 - i * 0.014, 14, 12), glow('#f7c52b'), COLLAR);
    m.castShadow = m.receiveShadow = false;
    m.visible = false;
    return m;
  });

  let state = { bpm: 0, heartBad: false, hot: false, online: false };
  let phase = 0, last = 0, sent = [];
  let width = 1, height = 1;
  const red = new THREE.Color(RED), black = new THREE.Color('#000');

  const resize = () => {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const t = Math.tan((camera.fov * Math.PI) / 360);
    const away = Math.max(2.75 / t, 5.5 / (t * camera.aspect));
    camera.position.set(2.5, 1.7 + away * 0.2, away);
    camera.lookAt(2.75, 1.65, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    for (const [name, point] of [['collar', V(0.1, 2.35, 0)], ['gateway', V(MAST.x, 3.5, MAST.z)], ['cloud', V(CLOUD.x, CLOUD.y - 0.35, CLOUD.z + 0.6)]]) {
      const el = labels[name];
      if (!el) continue;
      const q = point.project(camera), half = el.offsetWidth / 2 + 6;
      const x = Math.min(width - half, Math.max(half, (q.x / 2 + 0.5) * width));
      el.style.transform = `translate(${x}px, ${(0.5 - q.y / 2) * height}px) translate(-50%, ${name === 'cloud' ? '0' : '-100%'})`;
    }
    if (trace) { trace.width = trace.clientWidth * 2; trace.height = trace.clientHeight * 2; }
  };

  /** The line shows about four seconds. The newest moment is at the right edge. */
  function drawTrace() {
    const c = trace?.getContext('2d');
    if (!c) return;
    const { width: w, height: h } = trace;
    c.clearRect(0, 0, w, h);
    if (!state.bpm || !state.online) return;
    const beats = (state.bpm / 60) * 4;
    const y = (x) => {
      const f = (((phase - (1 - x / w) * beats) % 1) + 1) % 1;
      const bump = (at, size, spread) => size * Math.exp(-(((f - at) / spread) ** 2));
      return h * (0.66 - bump(0.12, 0.5, 0.05) - bump(0.32, 0.16, 0.07));
    };
    c.beginPath();
    for (let x = 0; x <= w; x += 2) c.lineTo(x, y(x));
    c.strokeStyle = state.heartBad ? RED : GREEN;
    c.lineWidth = 4;
    c.lineJoin = 'round';
    c.stroke();
    c.beginPath();
    c.arc(w - 8, y(w - 8), 7, 0, 7);
    c.fillStyle = c.strokeStyle;
    c.fill();
  }

  function draw(time) {
    const dt = Math.min(100, time - last) / 1000;
    last = time;
    const { bpm, online, hot, heartBad } = state;
    const s = still || !online ? 0 : time / 1000;
    const alive = Boolean(bpm) && online;
    if (alive && !still) phase += (dt * bpm) / 60;
    const f = phase % 1, push = alive ? (still ? 0.4 : beatAt(f)) : 0;

    const tone = heartBad ? RED : GREEN;
    heart.visible = alive;
    heart.material.color.set(tone);
    heart.scale.setScalar(0.17 * (1 + push * 0.4));
    waves.forEach((w, i) => {
      const u = (f + i * 0.5) % 1;
      w.visible = alive && !still;
      w.material.color.set(tone);
      w.scale.setScalar(0.22 + u * 0.75);
      w.material.opacity = (1 - u) * 0.5;
    });
    body.scale.set(1, 1 + Math.sin(s * 1.6) * 0.008, 1 + Math.sin(s * 1.6) * 0.014);
    head.rotation.set(0, Math.sin(s * 0.45) * 0.14, (hot ? -0.42 : 0) + Math.sin(s * 0.8) * 0.04);
    hide.emissive.copy(hot ? red : black);
    hide.emissiveIntensity = hot ? 0.16 + Math.sin(s * 2) * 0.05 : 0;

    lineMat.color.set(online ? GREEN : GREY);
    lineMat.opacity = online ? 0.75 : 0.45;
    beacon.material.color.set(online ? GREEN : GREY);
    sent = sent.filter((t) => time - t < HOP * 2 + 900);
    const t0 = sent[0];
    dots.forEach((d, i) => {
      const u = t0 === undefined ? -1 : (time - t0 - i * 70) / HOP;
      d.visible = u >= 0 && u < 2;
      if (d.visible) hops[Math.floor(u)].getPoint(u % 1, d.position);
    });
    const hit = (at) => (t0 === undefined ? 0 : Math.max(0, 1 - Math.abs(time - t0 - at) / 350));
    beacon.scale.setScalar(1 + hit(HOP) * 1.8);
    cloud.scale.setScalar(0.19 * (1 + hit(HOP * 2) * 0.16));
    cloud.position.y = CLOUD.y + Math.sin(s) * 0.04;

    drawTrace();
    renderer.render(scene, camera);
  }

  // Draws only while it is on screen.
  let frame = 0, seen = false;
  const loop = (time) => { draw(time); frame = requestAnimationFrame(loop); };
  const sync = () => {
    cancelAnimationFrame(frame);
    if (!seen || document.hidden) return;
    if (still) draw(performance.now()); else frame = requestAnimationFrame(loop);
  };
  const size = new ResizeObserver(() => { resize(); if (still) draw(performance.now()); });
  const watcher = new IntersectionObserver((entries) => { seen = entries.at(-1).isIntersecting; sync(); });
  resize();
  draw(performance.now());
  size.observe(canvas);
  watcher.observe(canvas);
  document.addEventListener('visibilitychange', sync);

  return {
    update(next) { state = next; if (still) draw(performance.now()); },
    packet() { if (!still && !document.hidden) sent = [performance.now()]; },
    destroy() {
      cancelAnimationFrame(frame);
      size.disconnect();
      watcher.disconnect();
      document.removeEventListener('visibilitychange', sync);
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      renderer.dispose();
    },
  };
}
