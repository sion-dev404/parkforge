// 절차적 3D 모델: 모두 코드로 만든 오리지널 디자인
import * as THREE from 'three';
import { buildRide } from './rides.js';
const matCache = new Map();
export function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75, metalness: 0.05, ...o }));
  return matCache.get(key);
}
const geoCache = new Map();
function g(key, make) { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); }
function add(parent, geo, color, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, o.mat || mat(color, o.m));
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  if (o.s) m.scale.set(...o.s);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d) => g(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, s = 12) => g(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const sph = (r, s = 10) => g(`s${r},${s}`, () => new THREE.SphereGeometry(r, s, Math.max(6, s - 2)));
const cone = (r, h, s = 10) => g(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const ico = (r) => g(`i${r}`, () => new THREE.IcosahedronGeometry(r, 0));
const PAL = [0xe4572e, 0x2e86ab, 0xf2a900, 0x3fa34d, 0x8e5cc0, 0xd6457a, 0x17bebb];

// 반환: { group, update(time, running) }
export function buildModel(type, opts = {}) {
  const ride = buildRide(type, opts); if (ride) return ride;
  const G = new THREE.Group();
  let update = () => {};
  switch (type) {
    case 'carousel': {
      add(G, cyl(2.7, 2.9, 0.4, 20), 0xd9c9a8, 0, 0.2, 0);
      add(G, cyl(0.45, 0.45, 3.2, 10), 0xf4efe2, 0, 1.9, 0);
      const spin = new THREE.Group(); G.add(spin);
      add(spin, cyl(2.4, 2.4, 0.15, 20), 0xc0392b, 0, 0.5, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, px = Math.cos(a) * 1.7, pz = Math.sin(a) * 1.7;
        add(spin, cyl(0.04, 0.04, 2.2, 5), 0xf2d27a, px, 1.6, pz);
        const h = new THREE.Group(); h.position.set(px, 1.3, pz); h.rotation.y = -a; spin.add(h);
        add(h, box(0.8, 0.45, 0.3), PAL[i % PAL.length], 0, 0, 0);
        add(h, box(0.25, 0.5, 0.28), PAL[i % PAL.length], 0.4, 0.28, 0);
        h.userData.phase = i;
      }
      add(G, cone(3.0, 1.4, 20), 0xe4572e, 0, 3.9, 0);
      add(G, cyl(2.95, 2.95, 0.15, 20), 0xfaf3df, 0, 3.2, 0);
      add(G, sph(0.2), 0xf2a900, 0, 4.7, 0);
      update = (t, run) => { if (run) spin.rotation.y = t * 0.9; spin.children.forEach((c) => { if (c.userData.phase !== undefined) c.position.y = 1.3 + (run ? Math.sin(t * 2 + c.userData.phase) * 0.18 : 0); }); };
      break;
    }
    case 'ferris': {
      add(G, box(8, 0.3, 4), 0xcfc7b4, 0, 0.15, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        add(G, cyl(0.12, 0.12, 5.4, 6), 0x7d8a96, sx * 1.2 * (sz > 0 ? 1.4 : 1.4), 2.7, sz * 0.9, { rz: -sx * 0.22 });
      }
      add(G, cyl(0.16, 0.16, 2.2, 8), 0x4a5560, 0, 5.2, 0, { rx: Math.PI / 2 });
      const wheel = new THREE.Group(); wheel.position.set(0, 5.2, 0); G.add(wheel);
      const R = 3.6;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        add(wheel, box(R, 0.08, 0.08), 0xe8e2d0, Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0.5, { rz: a });
        add(wheel, box(R, 0.08, 0.08), 0xe8e2d0, Math.cos(a) * R / 2, Math.sin(a) * R / 2, -0.5, { rz: a });
        const gd = new THREE.Group(); gd.position.set(Math.cos(a) * R, Math.sin(a) * R, 0); wheel.add(gd);
        gd.userData.gon = 1;
        add(gd, box(0.8, 0.6, 0.9), PAL[i % PAL.length], 0, -0.4, 0);
        add(gd, cone(0.55, 0.3, 4), 0xfaf3df, 0, 0.05, 0, { ry: Math.PI / 4 });
      }
      for (const z of [-0.5, 0.5]) {
        add(wheel, g(`ring${R}`, () => new THREE.TorusGeometry(R, 0.07, 5, 40)), 0xd8d2c0, 0, 0, z);
        add(wheel, g(`ring${R * 0.55}`, () => new THREE.TorusGeometry(R * 0.55, 0.05, 5, 30)), 0xd8d2c0, 0, 0, z);
      }
      update = (t, run) => { if (run) wheel.rotation.z = -t * 0.35; wheel.children.forEach((c) => { if (c.userData.gon) c.rotation.z = -wheel.rotation.z; }); };
      break;
    }
    case 'swing': {
      add(G, cyl(2.4, 2.6, 0.3, 16), 0xd9c9a8, 0, 0.15, 0);
      add(G, cyl(0.35, 0.5, 6.4, 10), 0xe8e2d0, 0, 3.4, 0);
      const top = new THREE.Group(); top.position.y = 6.2; G.add(top);
      add(top, cone(2.3, 0.9, 16), 0x2e86ab, 0, 0.45, 0);
      add(top, cyl(2.2, 2.2, 0.2, 16), 0xf2a900, 0, -0.1, 0);
      const chairs = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const piv = new THREE.Group(); piv.position.set(Math.cos(a) * 1.9, -0.1, Math.sin(a) * 1.9); piv.rotation.order = 'YXZ'; piv.rotation.y = -a; top.add(piv);
        const arm = new THREE.Group(); piv.add(arm);
        add(arm, cyl(0.025, 0.025, 2.4, 4), 0xcccccc, 0, -1.2, 0);
        add(arm, box(0.45, 0.12, 0.45), PAL[i % PAL.length], 0, -2.4, 0);
        add(arm, box(0.45, 0.4, 0.08), PAL[i % PAL.length], 0, -2.2, -0.2);
        chairs.push(arm);
      }
      let lift = 0;
      update = (t, run) => { lift += ((run ? 1 : 0) - lift) * 0.02; top.rotation.y = run ? t * 1.2 : top.rotation.y; top.position.y = 6.2 - (1 - lift) * 2.4 + 0.0; chairs.forEach((c) => { c.rotation.z = lift * 0.75; }); };
      break;
    }
    case 'bumper': {
      add(G, box(7.6, 0.2, 7.6), 0x4a5560, 0, 0.1, 0);
      for (const [x, z, w, d] of [[0, 3.8, 7.8, 0.3], [0, -3.8, 7.8, 0.3], [3.8, 0, 0.3, 7.8], [-3.8, 0, 0.3, 7.8]]) add(G, box(w, 0.7, d), 0xe4572e, x, 0.45, z);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(G, cyl(0.12, 0.12, 3.6, 6), 0xd8d2c0, sx * 3.7, 1.8, sz * 3.7);
      add(G, box(8, 0.2, 8), 0x2e86ab, 0, 3.7, 0);
      add(G, box(6, 0.1, 6), 0xf2a900, 0, 3.85, 0);
      const cars = [];
      for (let i = 0; i < 6; i++) {
        const c = new THREE.Group(); G.add(c);
        add(c, box(0.9, 0.35, 0.7), PAL[i % PAL.length], 0, 0.4, 0);
        add(c, box(0.5, 0.3, 0.5), 0xf4efe2, -0.05, 0.7, 0);
        add(c, box(0.08, 0.15, 0.75), 0x333333, 0.46, 0.4, 0);
        cars.push(c);
      }
      update = (t, run) => cars.forEach((c, i) => { const a = t * (run ? 0.8 : 0) + i * 1.05; const rx = 2.3 + Math.sin(i * 1.7) * 0.8; c.position.set(Math.cos(a * (1 + i * 0.07)) * rx, 0.2, Math.sin(a * (1 - i * 0.05)) * rx); c.rotation.y = -a * 1.1; });
      break;
    }
    case 'pirate': {
      add(G, box(8, 0.3, 6), 0xcfc7b4, 0, 0.15, 0);
      for (const sx of [-1, 1]) { add(G, cyl(0.14, 0.14, 6.4, 6), 0x7d8a96, sx * 0.9, 3.2, 1.1, { rx: -0.17 }); add(G, cyl(0.14, 0.14, 6.4, 6), 0x7d8a96, sx * 0.9, 3.2, -1.1, { rx: 0.17 }); }
      add(G, cyl(0.12, 0.12, 2.4, 8), 0x4a5560, 0, 6.2, 0, { rz: Math.PI / 2 });
      const piv = new THREE.Group(); piv.position.y = 6.2; G.add(piv);
      add(piv, cyl(0.07, 0.07, 4.6, 5), 0xd8d2c0, 0, -2.3, 0.6);
      add(piv, cyl(0.07, 0.07, 4.6, 5), 0xd8d2c0, 0, -2.3, -0.6);
      const boat = new THREE.Group(); boat.position.y = -4.6; piv.add(boat);
      add(boat, box(1.6, 0.5, 4.6), 0x6b3f1d, 0, 0, 0);
      add(boat, cone(0.8, 1.2, 4), 0x6b3f1d, 0, 0.1, 2.9, { rx: Math.PI / 2, ry: Math.PI / 4 });
      add(boat, cone(0.8, 1.2, 4), 0x6b3f1d, 0, 0.1, -2.9, { rx: -Math.PI / 2, ry: Math.PI / 4 });
      add(boat, box(1.5, 0.35, 3.8), 0x2e86ab, 0, 0.4, 0);
      add(boat, cyl(0.05, 0.05, 1.5, 5), 0xd8d2c0, 0, 1.0, 0);
      add(boat, box(0.04, 0.7, 0.9), 0xfaf3df, 0, 1.2, 0.5);
      let ang = 0, vel = 0;
      update = (t, run) => { const target = run ? Math.sin(t * 1.3) * 1.0 * Math.min(1, ((t * 0.3) % 20)) : 0; ang += (target - ang) * 0.08; piv.rotation.x = ang; };
      break;
    }
    case 'drop': {
      add(G, box(3.6, 0.3, 3.6), 0xcfc7b4, 0, 0.15, 0);
      add(G, box(0.9, 12, 0.9), 0xe8e2d0, 0, 6.2, 0);
      for (let i = 0; i < 6; i++) add(G, box(1.0, 0.25, 1.0), i % 2 ? 0xe4572e : 0xfaf3df, 0, 1 + i * 2, 0);
      add(G, cone(0.9, 1.0, 4), 0xe4572e, 0, 12.7, 0, { ry: Math.PI / 4 });
      const car = new THREE.Group(); G.add(car);
      add(car, box(2.4, 0.25, 2.4), 0x2e86ab, 0, 0, 0);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; add(car, box(0.5, 0.45, 0.5), 0xf2a900, Math.cos(a) * 1.0, -0.35, Math.sin(a) * 1.0); }
      add(car, box(1.2, 0.5, 1.2), 0x4a5560, 0, 0.1, 0);
      let ph = 0;
      update = (t, run) => { if (run) { ph = (t * 0.55) % 3; } else ph = 0; let y; if (ph < 1.2) y = 1 + (ph / 1.2) * 9.8; else if (ph < 1.7) y = 10.8; else if (ph < 1.95) y = 10.8 - ((ph - 1.7) / 0.25) * 9.8; else y = 1 + Math.max(0, Math.sin((ph - 1.95) * 5)) * 0.3; car.position.y = y; };
      break;
    }
    case 'burger': case 'drink': case 'icecream': case 'souvenir': {
      const col = { burger: 0xe4572e, drink: 0x2e86ab, icecream: 0xe888aa, souvenir: 0xf2a900 }[type];
      add(G, box(3.6, 0.2, 3.6), 0xd9c9a8, 0, 0.1, 0);
      add(G, box(3.2, 2.2, 2.6), 0xf4efe2, 0, 1.3, -0.4);
      add(G, box(3.4, 0.7, 0.9), col, 0, 2.5, 0.9, { rx: 0.35 });
      for (let i = -3; i <= 3; i++) if (i % 2) add(G, box(0.5, 0.7, 0.92), 0xfaf3df, i * 0.47, 2.5, 0.9, { rx: 0.35 });
      add(G, box(3.0, 0.15, 0.6), 0x7d5a3a, 0, 1.2, 0.95);
      add(G, box(3.4, 0.25, 2.8), col, 0, 2.55, -0.4);
      if (type === 'burger') { add(G, cyl(0.45, 0.5, 0.25, 10), 0xd9a066, 0, 3.0, -0.4); add(G, cyl(0.47, 0.47, 0.1, 10), 0x6b3f1d, 0, 3.2, -0.4); add(G, cyl(0.45, 0.45, 0.2, 10), 0xd9a066, 0, 3.35, -0.4); }
      if (type === 'drink') { add(G, cyl(0.38, 0.28, 0.9, 10), 0xfaf3df, 0, 3.1, -0.4); add(G, cyl(0.04, 0.04, 0.6, 4), 0xe4572e, 0.1, 3.8, -0.4, { rz: 0.3 }); }
      if (type === 'icecream') { add(G, cone(0.35, 0.9, 8), 0xd9a066, 0, 3.1, -0.4, { rx: Math.PI }); add(G, sph(0.42), 0xfaf3df, 0, 3.75, -0.4); add(G, sph(0.3), 0xe888aa, 0, 4.15, -0.4); }
      if (type === 'souvenir') { for (let i = 0; i < 3; i++) { add(G, sph(0.35), PAL[i], -0.8 + i * 0.8, 3.7 + (i % 2) * 0.2, -0.4); add(G, cyl(0.01, 0.01, 0.9, 3), 0xdddddd, -0.8 + i * 0.8, 3.1, -0.4); } }
      break;
    }
    case 'toilet': {
      add(G, box(3.6, 0.2, 3.6), 0xd9c9a8, 0, 0.1, 0);
      add(G, box(3.0, 2.6, 2.6), 0x8fb3c9, 0, 1.5, -0.2);
      add(G, box(3.2, 0.3, 2.8), 0x5d7f95, 0, 2.95, -0.2);
      add(G, box(0.9, 1.8, 0.1), 0xf4efe2, -0.7, 1.1, 1.14);
      add(G, box(0.9, 1.8, 0.1), 0xf4efe2, 0.7, 1.1, 1.14);
      add(G, cyl(0.13, 0.13, 0.05, 8), 0xe4572e, -0.7, 1.9, 1.2, { rx: Math.PI / 2 });
      add(G, cyl(0.13, 0.13, 0.05, 8), 0x2e86ab, 0.7, 1.9, 1.2, { rx: Math.PI / 2 });
      break;
    }
    case 'tree': {
      add(G, cyl(0.15, 0.22, 1.2, 6), 0x7d5a3a, 0, 0.6, 0);
      add(G, ico(0.95), 0x3f8f4a, 0, 1.9, 0, { s: [1, 1.1, 1] });
      add(G, ico(0.6), 0x4ca05a, 0.4, 2.5, 0.2);
      break;
    }
    case 'pine': {
      add(G, cyl(0.12, 0.18, 0.8, 6), 0x7d5a3a, 0, 0.4, 0);
      add(G, cone(0.9, 1.4, 7), 0x2d6e45, 0, 1.4, 0);
      add(G, cone(0.7, 1.2, 7), 0x347a4e, 0, 2.2, 0);
      add(G, cone(0.45, 1.0, 7), 0x3c8857, 0, 2.9, 0);
      break;
    }
    case 'flower': {
      add(G, box(1.5, 0.25, 1.5), 0x8a6a4a, 0, 0.12, 0);
      add(G, box(1.3, 0.1, 1.3), 0x5a3b22, 0, 0.27, 0);
      for (let i = 0; i < 9; i++) add(G, sph(0.14, 6), PAL[i % PAL.length], -0.45 + (i % 3) * 0.45, 0.45, -0.45 + Math.floor(i / 3) * 0.45);
      break;
    }
    case 'bench': {
      add(G, box(1.3, 0.1, 0.45), 0x9a6a3a, 0, 0.5, 0);
      add(G, box(1.3, 0.35, 0.08), 0x9a6a3a, 0, 0.85, -0.2);
      add(G, box(0.08, 0.5, 0.4), 0x4a5560, -0.55, 0.25, 0);
      add(G, box(0.08, 0.5, 0.4), 0x4a5560, 0.55, 0.25, 0);
      break;
    }
    case 'lamp': {
      add(G, cyl(0.06, 0.08, 2.6, 6), 0x3d4650, 0, 1.3, 0);
      add(G, sph(0.22, 8), 0xfff2b8, 0, 2.7, 0, { m: { emissive: 0xffd36a, emissiveIntensity: 0.1 } });
      G.userData.lamp = G.children[1];
      break;
    }
    case 'bin': {
      add(G, cyl(0.28, 0.22, 0.7, 8), 0x3fa34d, 0, 0.35, 0);
      add(G, cyl(0.3, 0.3, 0.08, 8), 0x2d7a38, 0, 0.74, 0);
      break;
    }
    case 'fountain': {
      add(G, cyl(1.8, 1.9, 0.5, 18), 0xbfb8a6, 0, 0.25, 0);
      add(G, cyl(1.55, 1.55, 0.1, 18), 0x6fb5d9, 0, 0.5, 0, { m: { transparent: true, opacity: 0.85 } });
      add(G, cyl(0.2, 0.3, 1.2, 8), 0xbfb8a6, 0, 1.0, 0);
      add(G, cyl(0.8, 0.5, 0.2, 12), 0xbfb8a6, 0, 1.55, 0);
      const jets = [];
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const j = add(G, sph(0.07, 5), 0xbfe6f7, Math.cos(a) * 0.6, 1.9, Math.sin(a) * 0.6); jets.push(j); }
      update = (t, run) => jets.forEach((j, i) => { j.position.y = 1.8 + Math.abs(Math.sin(t * 3 + i)) * 0.9; });
      break;
    }
    case 'gate': {
      add(G, box(0.7, 4.2, 0.7), 0xe4572e, -2.3, 2.1, 0);
      add(G, box(0.7, 4.2, 0.7), 0xe4572e, 2.3, 2.1, 0);
      add(G, box(5.8, 1.1, 0.6), 0x2e86ab, 0, 4.2, 0);
      add(G, box(5.0, 0.7, 0.62), 0xfaf3df, 0, 4.2, 0);
      for (let i = 0; i < 5; i++) add(G, box(0.6, 0.45, 0.64), PAL[i], -2 + i * 1, 4.2, 0);
      add(G, cone(0.55, 0.9, 4), 0xf2a900, -2.3, 4.8, 0, { ry: Math.PI / 4 });
      add(G, cone(0.55, 0.9, 4), 0xf2a900, 2.3, 4.8, 0, { ry: Math.PI / 4 });
      add(G, box(1.4, 1.6, 1.3), 0xf4efe2, -3.6, 0.8, 0);
      add(G, box(1.6, 0.25, 1.5), 0xe4572e, -3.6, 1.7, 0);
      break;
    }
    default: add(G, box(1, 1, 1), 0xff00ff, 0, 0.5, 0);
  }
  return { group: G, update };
}
