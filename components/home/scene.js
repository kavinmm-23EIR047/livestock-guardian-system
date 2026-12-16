// The scrolling 3D farm on the homepage. Plain three.js, no React, so it can be loaded only when needed.
import * as THREE from 'three';
import {
  boundaryGeometry, databaseGeometry, fenceGeometry, houseGeometry, islandGeometry, mastGeometry, paint, palmGeometry, PASTURE, random, shedGeometry,
} from './models';
import { COWS, cowParts, GRAZE, NECK } from './cow';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, n) => { const t = Math.min(1, Math.max(0, (n - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// One entry per scene: camera position and target, sky, sunlight and how dark it is.
const SCENES = [
  { pos: [-16, 34, 90], at: [0, 0.5, 0], top: '#6fb3dc', low: '#dceff5', sun: '#fff3d6', power: 2.9, from: [-16, 24, 16], fill: 1.5, night: 0 },
  { pos: [-0.6, 2.7, 13.2], at: [1.7, 1.45, 6], top: '#6ba0c9', low: '#fbe3b4', sun: '#ffd493', power: 3.1, from: [-20, 12, 18], fill: 1.35, night: 0 },
  { pos: [11, 7.5, 25], at: [-3.5, 4.4, -1], top: '#34507f', low: '#f3b183', sun: '#ffab6b', power: 2.2, from: [-26, 8, 10], fill: 1.1, night: 0.45 },
  { pos: [-5.5, 4.6, 17.5], at: [1.2, 1.2, 4], top: '#071429', low: '#1d3b66', sun: '#9fbcf0', power: 1.25, from: [12, 22, 12], fill: 0.75, night: 1 },
  { pos: [24, 24, 25], at: [12.5, 0, 2], top: '#8bbbd8', low: '#fde4c8', sun: '#ffe0b0', power: 2.7, from: [24, 14, 12], fill: 1.4, night: 0 },
  { pos: [0, 48, 112], at: [0, 2, -22], top: '#62abd9', low: '#e4f3f8', sun: '#fff5df', power: 2.8, from: [-18, 30, 18], fill: 1.5, night: 0 },
].map((s) => ({ ...s, pos: V(...s.pos), at: V(...s.at), from: V(...s.from), top: new THREE.Color(s.top), low: new THREE.Color(s.low), sun: new THREE.Color(s.sun) }));

/**
 * getProgress() returns 0 to 5, matching SCENES. labels maps a name to the DOM element that follows a point in the farm.
 * still shows one steady picture per scene, for people who ask for reduced motion.
 */
export function createFarmScene(canvas, { getProgress, labels = {}, still = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const small = window.innerWidth < 768;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 600);
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  const add = (geometry, x, y, z, turn = 0, parent = scene, material = solid) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const glow = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });

  // Sky and stars
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() } },
    vertexShader: 'varying vec4 v; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); v = gl_Position; }',
    // Graded by screen height, so the colours stay put however the camera tilts.
    fragmentShader: `uniform vec3 top; uniform vec3 low; varying vec4 v;
      void main(){
        gl_FragColor = vec4(mix(low, top, smoothstep(-.35, 1., v.y / v.w)), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -2;
  scene.add(sky);
  const rs = random(7);
  const starAt = [];
  for (let i = 0; i < 420; i++) {
    const a = rs() * Math.PI * 2, e = Math.asin(rs() * 0.95);
    starAt.push(Math.cos(a) * Math.cos(e) * 350, Math.sin(e) * 350, Math.sin(a) * Math.cos(e) * 350);
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starAt, 3)),
    new THREE.PointsMaterial({ color: '#dbe7ff', size: 1.7, sizeAttenuation: false, transparent: true, depthWrite: false }),
  );
  stars.renderOrder = -1;
  scene.add(stars);

  const hemi = new THREE.HemisphereLight('#eaf4ff', '#7c8a55', 1.4);
  const sun = new THREE.DirectionalLight('#fff', 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 90 });
  sun.shadow.normalBias = 0.06;
  scene.add(hemi, sun, sun.target);

  // Land and buildings
  const shed = shedGeometry();
  add(islandGeometry(56, 40, '#86b45a'), 0, 0, 0);
  add(paint(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(8.5, 1, 4.4), '#b99d6c'), 5, 0.02, -8.5).castShadow = false;
  add(paint(new THREE.PlaneGeometry(13, 2.6).rotateX(-Math.PI / 2), '#b99d6c'), 18.5, 0.025, 4).castShadow = false;
  add(shed, 5, 0, -11);
  const house = add(houseGeometry(), -20, 0, -13.5, 0.35);
  const windowMat = new THREE.MeshBasicMaterial({ color: '#33475c' });
  add(new THREE.BoxGeometry(1.1, 0.9, 0.08), 1, 1.6, 1.82, 0, house, windowMat);
  const lamp = new THREE.PointLight('#ffc271', 0, 17, 1.6);
  lamp.position.set(5, 2.7, -9.5);
  scene.add(lamp);

  const palms = [palmGeometry(11), palmGeometry(29), palmGeometry(53)];
  [[-25, -8], [-15.5, -16.5], [-9, -17], [-3.5, -16], [14, -15], [19, -13], [24, -7], [-25, 5], [24.5, 12], [21, 16]]
    .forEach(([x, z], i) => add(palms[i % 3], x, 0, z, i * 1.7).scale.setScalar(0.88 + (i % 4) * 0.08));

  const r = random(91);
  const dummy = new THREE.Object3D();
  const setDot = (mesh, i, x, y, z, scale) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(Math.max(0.0001, scale));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  const tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(0.075, 0.36, 4), new THREE.MeshStandardMaterial({ roughness: 1 }), small ? 700 : 1500);
  const bare = (x, z) => (x > -3 && x < 13 && z < -4.5 && z > -14.5) || (x > 12 && z > 2.5 && z < 5.5) || (x < -17 && z < -11);
  for (let i = 0; i < tufts.count; i++) {
    let x, z;
    do { x = (r() - 0.5) * 53; z = (r() - 0.5) * 37; } while (bare(x, z));
    dummy.position.set(x, 0.14, z);
    dummy.rotation.set((r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5);
    dummy.scale.setScalar(0.6 + r() * 0.8);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
    tufts.setColorAt(i, new THREE.Color(['#6f9f47', '#95c066', '#79aa4e'][i % 3]));
  }
  tufts.receiveShadow = true;
  scene.add(tufts);

  add(fenceGeometry(), 0, 0, 0);
  const zone = add(boundaryGeometry(), 0, 0, 0, 0, scene, glow('#f7c52b'));
  zone.castShadow = false;
  const MAST = V(-9.5, 0, -7.5);
  add(mastGeometry(), MAST.x, 0, MAST.z);
  const beacon = add(new THREE.SphereGeometry(0.16, 12, 10), MAST.x, 9.95, MAST.z, 0, scene, new THREE.MeshBasicMaterial({ color: '#f7c52b' }));

  // Herd. Each entry: x, z, direction, coat, head down
  const coats = [COWS.holstein, COWS.jersey, COWS.redHolstein, COWS.nativeWhite].map((style) => [false, true].map((graze) => cowParts(style, { graze })));
  const ringGeo = new THREE.RingGeometry(1.25, 1.42, 48).rotateX(-Math.PI / 2);
  const makeCow = (shapes, x, z, turn, down, parent = scene, size = 1) => {
    const parts = shapes[down ? 1 : 0];
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    g.scale.setScalar(size);
    add(parts.body, 0, 0, 0, 0, g);
    const head = add(parts.head, NECK.x, NECK.y, 0, 0, g);
    head.rotation.z = down ? GRAZE : 0;
    parent.add(g);
    return { g, head, down, seed: x * 1.7 + z };
  };
  const herd = [
    [1.9, 6, -2.55, 0, 0], [-4.5, 1.5, 0.5, 1, 1], [-8, 6.5, 2.7, 2, 1], [-12.5, 1, 0.2, 0, 1], [6.5, 1, -0.4, 1, 0], [8.6, 8.8, 2.2, 3, 1], [-15.5, 8.5, -0.8, 1, 0],
    [4.2, -1.6, 2.8, 2, 1], [-14, 11.6, 0.4, 3, 1], [-17, -1.5, 1.2, 2, 1], [-6.5, 11.2, 3, 0, 1], [9.8, -1.8, 1.9, 0, 1],
  ].map(([x, z, t, c, d], i) => makeCow(i ? coats[c] : [cowParts(COWS.holstein, { fine: true })], x, z, t, d)); // the first one is seen up close
  const hero = herd[0];
  for (const c of herd) {
    c.ring = new THREE.Mesh(ringGeo, glow(c === hero ? '#ff4a36' : '#57d08c'));
    c.ring.position.set(c.g.position.x, 0.07, c.g.position.z);
    scene.add(c.ring);
  }
  const stray = makeCow(coats[1], 9, 4, 0, 0);
  const strayRing = new THREE.Mesh(ringGeo, glow('#e0301e'));
  scene.add(strayRing);
  const trail = new THREE.InstancedMesh(new THREE.CircleGeometry(0.17, 14).rotateX(-Math.PI / 2), glow('#ffffff'), 12);
  trail.frustumCulled = false;
  scene.add(trail);

  // Radio packets from each collar to the mast
  const links = herd.slice(0, 9).map((c) => {
    const a = c.g.position.clone().setY(1.5), b = MAST.clone().setY(9.6);
    return new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).setY(9.5 + a.distanceTo(b) * 0.1), b);
  });
  const arcMat = new THREE.LineBasicMaterial({ color: '#ffe596', transparent: true, depthWrite: false });
  const arcs = new THREE.Group();
  for (const l of links) arcs.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(l.getPoints(40)), arcMat));
  scene.add(arcs);
  const packets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 10, 8), glow('#f7c52b'), links.length * 3);
  packets.frustumCulled = false;
  scene.add(packets);

  // This farm and four other customers, each with its own database
  const database = databaseGeometry();
  const grass = ['', '#93b956', '#78ac62', '#a3b85c', '#7fb35a'];
  const farms = [[0, 0, 0], [-66, -4, -26], [66, -2, -30], [-38, 4, -82], [40, 6, -86]].map(([x, y, z], i) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    if (i) {
      add(islandGeometry(40 + (i % 2) * 5, 30, grass[i]), 0, 0, 0, 0, g);
      add(shed, i % 2 ? -7 : 7, 0, -7, 0, g);
      for (let k = 0; k < 6; k++) add(palms[k % 3], -16 + k * 6.3, 0, -12 + (k % 2) * 1.5, k, g);
      for (let k = 0; k < 6 + i; k++) makeCow(coats[(k + i) % 4], -14 + ((k * 7.3) % 28), 1 + ((k * 4.7) % 11), k * 1.9, k % 3, g, 1.25);
    }
    const store = add(database, 0, 15, 0, 0, g);
    const beam = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 8, 6), glow('#1e7f4f'), 6);
    beam.frustumCulled = false;
    g.add(beam);
    scene.add(g);
    return { g, y, store, beam };
  });

  /* ---------- per frame ---------- */

  const at = V(0, 0, 0);
  const dayWindow = new THREE.Color('#33475c'), litWindow = new THREE.Color('#ffd27a');
  let width = 1, height = 1, narrow = false;
  const resize = () => {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    narrow = window.innerWidth < 900;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = narrow ? 50 : 34;
  };
  // Wide screens have text on the left. Phones have it at the top in the first scene and at the bottom after that.
  // The farm is shifted away from the text. opening is 1 in the first scene and 0 from the second.
  const frameFarm = (opening) => {
    if (narrow) camera.setViewOffset(width, height, 0, height * mix(0.17, -0.24, opening), width, height);
    else camera.setViewOffset(width, height, -width * mix(0.17, 0.215, opening), 0, width, height);
  };
  const placeLabel = (name, point, weight) => {
    const el = labels[name];
    if (!el) return;
    const q = point.project(camera);
    const half = el.offsetWidth / 2 + 8;
    const x = Math.min(width - half, Math.max(half, (q.x * 0.5 + 0.5) * width));
    el.style.transform = `translate(${x}px, ${(-q.y * 0.5 + 0.5) * height}px) translate(-50%, -100%)`;
    el.style.opacity = weight;
    el.style.visibility = weight < 0.02 ? 'hidden' : 'visible';
  };
  const show = (o, opacity) => { o.visible = opacity > 0.01; o.material.opacity = opacity; };

  let p = null;
  function draw(time) {
    const goal = getProgress();
    p = p === null || still || Math.abs(goal - p) > 2 ? goal : mix(p, goal, 0.09);
    if (still) p = Math.round(p);
    const i = Math.min(SCENES.length - 2, Math.floor(p));
    const t = smooth(0.12, 0.88, p - i);
    const a = SCENES[i], b = SCENES[i + 1];
    const on = (n) => smooth(0.45, 0.12, Math.abs(p - n));
    const s = still ? 2.2 : time / 1000;

    camera.position.lerpVectors(a.pos, b.pos, t);
    at.lerpVectors(a.at, b.at, t);
    const opening = i === 0 ? 1 - t : 0;
    if (narrow) camera.position.sub(at).multiplyScalar(i === 4 ? mix(1.1, 1.35, t) : mix(1.1, 1.5, opening)).add(at);
    else camera.position.sub(at).multiplyScalar(mix(1, 1.22 * Math.max(1, 1.78 / camera.aspect), opening)).add(at); // keeps the whole farm beside the headline
    frameFarm(opening);
    camera.lookAt(at);
    camera.updateMatrixWorld();
    sky.position.copy(camera.position);
    stars.position.copy(camera.position);
    sky.material.uniforms.top.value.lerpColors(a.top, b.top, t);
    sky.material.uniforms.low.value.lerpColors(a.low, b.low, t);
    const night = mix(a.night, b.night, t);
    show(stars, smooth(0.4, 1, night));
    sun.color.lerpColors(a.sun, b.sun, t);
    sun.intensity = mix(a.power, b.power, t);
    sun.position.lerpVectors(a.from, b.from, t);
    hemi.intensity = mix(a.fill, b.fill, t);
    lamp.intensity = night * 70;
    windowMat.color.lerpColors(dayWindow, litWindow, night);

    const reading = on(1), radio = on(2), fever = on(3), out = on(4);
    for (const c of [...herd, stray]) {
      const sway = Math.sin(s * 0.8 + c.seed);
      c.head.rotation.z = c.down ? GRAZE + sway * 0.07 : sway * 0.05;
      c.head.rotation.y = c.down ? 0 : Math.sin(s * 0.45 + c.seed) * 0.16;
    }
    hero.head.rotation.z -= fever * 0.5; // a feverish animal hangs its head
    for (const c of herd) {
      show(c.ring, fever * (c === hero ? 0.95 : 0.6));
      c.ring.scale.setScalar(c === hero ? 1.1 + Math.sin(s * 3) * 0.08 : 1);
    }

    show(packets, radio);
    arcs.visible = radio > 0.01;
    arcMat.opacity = radio * 0.45;
    if (radio > 0.01) {
      links.forEach((l, n) => {
        for (let k = 0; k < 3; k++) {
          const f = (s * 0.28 + n * 0.137 + k / 3) % 1;
          const q = l.getPoint(f);
          setDot(packets, n * 3 + k, q.x, q.y, q.z, 0.5 + Math.sin(f * Math.PI) * 0.7);
        }
      });
      packets.instanceMatrix.needsUpdate = true;
    }
    beacon.scale.setScalar(1 + radio * (0.6 + Math.sin(s * 5) * 0.4));

    // The stray walks out of the gate as its scene arrives.
    const walk = smooth(3.45, 4.05, p);
    const x = mix(7.5, 20, walk);
    stray.g.position.set(x, Math.abs(Math.sin(walk * 30)) * 0.05, 4);
    show(zone, out);
    show(strayRing, out * smooth(PASTURE.x1 - 0.5, PASTURE.x1 + 1.5, x) * 0.95);
    strayRing.position.set(x, 0.08, 4);
    strayRing.scale.setScalar(1.15 + Math.sin(s * 3) * 0.08);
    show(trail, out * 0.9);
    for (let k = 0; k < trail.count; k++) setDot(trail, k, 7.5 + k, 0.1, 4, 7.5 + k < x - 1.6 ? 1 : 0);
    trail.instanceMatrix.needsUpdate = true;

    const rise = smooth(4.3, 4.95, p), shown = smooth(4.55, 4.95, p);
    farms.forEach((f, n) => {
      if (n) { f.g.visible = rise > 0; f.g.position.y = f.y - (1 - rise) * 70; }
      f.store.visible = f.beam.visible = shown > 0.01;
      f.store.scale.setScalar(Math.max(0.001, shown));
      f.store.position.y = 15 + (still ? 0 : Math.sin(s + n) * 0.35);
      for (let k = 0; k < 6; k++) {
        const u = (s * 0.2 + k / 6) % 1;
        setDot(f.beam, k, 0, 4.5 + u * 8.5, 0, shown * Math.sin(u * Math.PI));
      }
      f.beam.instanceMatrix.needsUpdate = true;
    });

    placeLabel('reading', V(hero.g.position.x - 0.7, 2.95, hero.g.position.z), reading);
    placeLabel('mast', V(MAST.x, 10.6, MAST.z), radio);
    placeLabel('fever', V(hero.g.position.x - 0.6, 3, hero.g.position.z), fever);
    placeLabel('stray', V(x, 2.8, 4), out);
    renderer.render(scene, camera);
  }

  // Draws only while the farm is on screen.
  let frame = 0, seen = false;
  const loop = (time) => { draw(time); frame = requestAnimationFrame(loop); };
  const sync = () => {
    cancelAnimationFrame(frame);
    if (!seen || document.hidden) return;
    if (still) draw(0); else frame = requestAnimationFrame(loop);
  };
  const onResize = () => { resize(); if (still) draw(0); };
  const onScroll = () => { if (still && seen) draw(0); };
  const watcher = new IntersectionObserver((entries) => { seen = entries.at(-1).isIntersecting; sync(); });
  resize();
  draw(0);
  watcher.observe(canvas);
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', sync);

  return () => {
    cancelAnimationFrame(frame);
    watcher.disconnect();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', sync);
    scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    renderer.dispose();
  };
}
