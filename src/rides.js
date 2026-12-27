// 정밀한 각진(로우폴리) 놀이기구 모델 — 모두 오리지널 디자인
import * as THREE from 'three';
import { mat } from './models.js';
import { buildWater } from './water.js';
import { Arena } from './physics.js';

const gc = new Map();
const G = (k, f) => { if (!gc.has(k)) gc.set(k, f()); return gc.get(k); };
const box = (w, h, d) => G(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (a, b, h, s = 8) => G(`c${a},${b},${h},${s}`, () => new THREE.CylinderGeometry(a, b, h, s));
const cone = (r, h, s = 8) => G(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const sph = (r) => G(`s${r}`, () => new THREE.IcosahedronGeometry(r, 0));
function A(p, geo, color, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat(color, o.m));
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  if (o.s) m.scale.set(...o.s);
  m.castShadow = true; m.receiveShadow = true; p.add(m); return m;
}
const PAL = [0xe4572e, 0x2e86ab, 0xf2a900, 0x3fa34d, 0x8e5cc0, 0xd6457a, 0x17bebb, 0xf06a3c];
const CREAM = 0xf4efe2, STEEL = 0x7d8a96, DARK = 0x3d4650, GOLD = 0xf2c14e;
const GLOW = { emissive: 0xffd36a, emissiveIntensity: 0.9 };
// 벽(웨지) 지붕: 8각 피라미드를 색 번갈아
function wedgeRoof(p, r, h, y, c1, c2, n = 8) {
  for (let i = 0; i < n; i++) {
    const geo = G(`w${r},${h},${n},${i}`, () => new THREE.ConeGeometry(r, h, 1 * 4, 1, false, (i / n) * Math.PI * 2, (1 / n) * Math.PI * 2));
    const g2 = G(`wd${r},${h},${n},${i}`, () => new THREE.CylinderGeometry(0.001, r, h, 1, 1, false, (i / n) * Math.PI * 2, (1 / n) * Math.PI * 2));
    const m = new THREE.Mesh(g2, mat(i % 2 ? c1 : c2, { side: THREE.DoubleSide })); m.position.y = y; m.castShadow = true; p.add(m);
  }
}
function horse(color) {
  const H = new THREE.Group();
  A(H, box(0.34, 0.34, 0.9), color, 0, 0.55, 0);                // 몸통
  A(H, box(0.3, 0.12, 0.4), 0xb04a2e, 0, 0.76, -0.05);           // 안장
  A(H, box(0.2, 0.5, 0.22), color, 0, 0.9, 0.42, { rx: -0.45 }); // 목
  A(H, box(0.22, 0.24, 0.34), color, 0, 1.16, 0.62);             // 머리
  A(H, box(0.16, 0.14, 0.16), CREAM, 0, 1.1, 0.82);              // 코
  A(H, box(0.05, 0.14, 0.04), DARK, -0.07, 1.33, 0.55); A(H, box(0.05, 0.14, 0.04), DARK, 0.07, 1.33, 0.55);
  A(H, box(0.08, 0.42, 0.24), DARK, 0, 0.95, 0.3, { rx: -0.4 }); // 갈기
  A(H, box(0.1, 0.46, 0.1), DARK, 0, 0.4, -0.52, { rx: 0.35 });  // 꼬리
  for (const [x, z] of [[-0.11, 0.3], [0.11, 0.3], [-0.11, -0.3], [0.11, -0.3]]) A(H, box(0.1, 0.4, 0.1), color, x, 0.2, z);
  return H;
}

export function buildRide(type, opts = {}) {
  const Gp = new THREE.Group(); let update = () => {};
  switch (type) {
    case 'carousel': {
      A(Gp, cyl(3.0, 3.2, 0.25, 8), 0xcdbf9c, 0, 0.12, 0);
      A(Gp, cyl(2.8, 2.9, 0.25, 8), 0xdfd3b4, 0, 0.37, 0);
      A(Gp, cyl(0.55, 0.7, 3.4, 8), CREAM, 0, 2.1, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; A(Gp, box(0.5, 2.6, 0.06), PAL[i % 8], Math.cos(a) * 0.62, 1.9, Math.sin(a) * 0.62, { ry: -a + Math.PI / 2 }); }
      const spin = new THREE.Group(); spin.position.y = 0.5; Gp.add(spin);
      A(spin, cyl(2.5, 2.5, 0.16, 8), 0xb03a2a, 0, 0.1, 0);
      A(spin, cyl(2.35, 2.35, 0.06, 8), GOLD, 0, 0.2, 0);
      const horses = [];
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2, px = Math.cos(a) * 1.75, pz = Math.sin(a) * 1.75;
        const h = new THREE.Group(); h.position.set(px, 0.55, pz); h.rotation.y = -a + Math.PI; spin.add(h);
        const hs = horse(PAL[i % 8]); h.add(hs); hs.position.y = 0.3; horses.push(h);
        A(spin, cyl(0.035, 0.035, 2.5, 5), GOLD, px, 1.55, pz);
      }
      A(Gp, cyl(2.95, 2.95, 0.12, 8), GOLD, 0, 3.55, 0);
      wedgeRoof(Gp, 3.15, 1.7, 4.4, 0xe4572e, 0xfaf3df);
      A(Gp, cyl(3.2, 3.2, 0.2, 8), 0xb03a2a, 0, 3.6, 0);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; A(Gp, sph(0.1), 0xfff2b8, Math.cos(a) * 3.05, 3.4, Math.sin(a) * 3.05, { m: GLOW }); }
      A(Gp, cone(0.2, 0.7, 6), GOLD, 0, 5.5, 0); A(Gp, sph(0.16), 0xe4572e, 0, 5.9, 0);
      update = (t, run) => { if (run) spin.rotation.y = t * 0.8; horses.forEach((h, i) => { h.position.y = 0.55 + (run ? Math.sin(t * 2.4 + i * 1.4) * 0.3 + 0.3 : 0); }); };
      break;
    }
    case 'ferris': {
      A(Gp, box(8, 0.3, 4), 0xcfc7b4, 0, 0.15, 0);
      A(Gp, box(2.2, 1.4, 1.6), CREAM, -3, 0.85, 1.0); A(Gp, box(2.4, 0.2, 1.8), 0xe4572e, -3, 1.65, 1.0);
      for (const sz of [-1, 1]) for (const sx of [-1, 1]) A(Gp, box(0.22, 6.2, 0.22), STEEL, sx * 1.5, 3.1, sz * 1.0, { rz: -sx * 0.22 });
      for (const sz of [-1, 1]) { A(Gp, box(3.6, 0.14, 0.14), STEEL, 0, 1.5, sz * 1.0); A(Gp, box(2.6, 0.14, 0.14), STEEL, 0, 3.3, sz * 1.0); }
      A(Gp, cyl(0.28, 0.28, 2.4, 8), DARK, 0, 6.0, 0, { rx: Math.PI / 2 });
      const wheel = new THREE.Group(); wheel.position.set(0, 6.0, 0); Gp.add(wheel);
      const R = 4.2, N = 16;
      for (const z of [-0.6, 0.6]) {
        A(wheel, G(`tr${R}`, () => new THREE.TorusGeometry(R, 0.09, 4, 16)), 0xe8e2d0, 0, 0, z);
        A(wheel, G(`tr${R * 0.5}`, () => new THREE.TorusGeometry(R * 0.5, 0.07, 4, 16)), 0xe8e2d0, 0, 0, z);
        for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; A(wheel, box(R, 0.07, 0.07), 0xe8e2d0, Math.cos(a) * R / 2, Math.sin(a) * R / 2, z, { rz: a }); }
      }
      for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; A(wheel, box(0.07, 0.07, 1.2), 0xe8e2d0, Math.cos(a) * R, Math.sin(a) * R, 0); }
      const gons = [];
      for (let i = 0; i < N; i++) {
        const a = i / N * Math.PI * 2; const gd = new THREE.Group(); gd.position.set(Math.cos(a) * R, Math.sin(a) * R, 0); wheel.add(gd); gons.push(gd);
        A(gd, box(0.1, 0.5, 0.1), DARK, 0, -0.25, 0);
        A(gd, box(0.95, 0.12, 1.0), DARK, 0, -0.95, 0);
        A(gd, box(0.95, 0.7, 0.08), PAL[i % 8], 0, -0.6, 0.5); A(gd, box(0.95, 0.7, 0.08), PAL[i % 8], 0, -0.6, -0.5);
        A(gd, box(0.08, 0.7, 1.0), PAL[i % 8], 0.47, -0.6, 0); A(gd, box(0.08, 0.7, 1.0), PAL[i % 8], -0.47, -0.6, 0);
        A(gd, box(0.8, 0.28, 0.1), 0x9ad0e8, 0, -0.55, 0.52, { m: { transparent: true, opacity: 0.75 } });
        A(gd, cone(0.75, 0.4, 4), CREAM, 0, -0.1, 0, { ry: Math.PI / 4 });
      }
      for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; A(wheel, sph(0.07), 0xfff2b8, Math.cos(a) * (R + 0.2), Math.sin(a) * (R + 0.2), 0.7, { m: GLOW }); }
      update = (t, run) => { if (run) wheel.rotation.z = -t * 0.32; gons.forEach((g2) => { g2.rotation.z = -wheel.rotation.z; }); };
      break;
    }
    case 'swing': {
      A(Gp, cyl(2.7, 2.9, 0.3, 8), 0xcdbf9c, 0, 0.15, 0);
      A(Gp, cyl(0.42, 0.6, 7.2, 8), CREAM, 0, 3.8, 0);
      for (let i = 0; i < 6; i++) A(Gp, cyl(0.62, 0.62, 0.35, 8), i % 2 ? 0xe4572e : 0x2e86ab, 0, 0.8 + i * 1.2, 0);
      const top = new THREE.Group(); top.position.y = 7.0; Gp.add(top);
      A(top, cyl(2.5, 2.5, 0.25, 8), GOLD, 0, 0, 0);
      wedgeRoof(top, 2.6, 1.1, 0.7, 0x2e86ab, 0xfaf3df);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; A(top, sph(0.08), 0xfff2b8, Math.cos(a) * 2.5, -0.1, Math.sin(a) * 2.5, { m: GLOW }); }
      const arms = [];
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2; const piv = new THREE.Group(); piv.position.set(Math.cos(a) * 2.0, -0.1, Math.sin(a) * 2.0); piv.rotation.y = -a; top.add(piv);
        const arm = new THREE.Group(); piv.add(arm); arms.push(arm);
        A(arm, box(0.03, 2.8, 0.03), 0xcccccc, 0.12, -1.4, 0); A(arm, box(0.03, 2.8, 0.03), 0xcccccc, -0.12, -1.4, 0);
        A(arm, box(0.4, 0.1, 0.4), PAL[i % 8], 0, -2.8, 0); A(arm, box(0.4, 0.42, 0.07), PAL[i % 8], 0, -2.58, -0.17);
        A(arm, box(0.07, 0.2, 0.34), DARK, 0.2, -2.68, 0); A(arm, box(0.07, 0.2, 0.34), DARK, -0.2, -2.68, 0);
      }
      let lift = 0;
      update = (t, run) => { lift += ((run ? 1 : 0) - lift) * 0.02; if (run) top.rotation.y = t * 1.15; top.position.y = 7.0 - (1 - lift) * 3.2; arms.forEach((c) => { c.rotation.z = lift * 0.8; }); };
      break;
    }
    case 'bumper': {
      A(Gp, box(8, 0.2, 8), DARK, 0, 0.1, 0);
      for (let x = 0; x < 8; x++) for (let z = 0; z < 8; z++) if ((x + z) % 2) A(Gp, box(0.98, 0.04, 0.98), 0x5d6b78, -3.5 + x, 0.22, -3.5 + z);
      for (const [x, z, w, d] of [[0, 3.9, 8.2, 0.3], [0, -3.9, 8.2, 0.3], [3.9, 0, 0.3, 8.2], [-3.9, 0, 0.3, 8.2]]) { A(Gp, box(w, 0.8, d), 0xe4572e, x, 0.6, z); A(Gp, box(w, 0.1, d + 0.08), CREAM, x, 1.05, z); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) A(Gp, box(0.22, 4.2, 0.22), 0xd8d2c0, sx * 3.85, 2.1, sz * 3.85);
      A(Gp, box(8.4, 0.25, 8.4), 0x2e86ab, 0, 4.3, 0);
      for (let i = 0; i < 8; i++) A(Gp, box(8.4, 0.08, 0.2), i % 2 ? CREAM : GOLD, 0, 4.48, -3.6 + i * 1.03);
      for (let i = 0; i < 12; i++) A(Gp, sph(0.1), 0xfff2b8, -3.7 + i * 0.67, 4.1, 3.95, { m: GLOW });
      const cars = [];
      for (let i = 0; i < 8; i++) {
        const c = new THREE.Group(); Gp.add(c); cars.push(c);
        A(c, box(0.95, 0.3, 0.75), PAL[i % 8], 0, 0.42, 0); A(c, box(0.8, 0.22, 0.6), PAL[i % 8], 0.02, 0.66, 0);
        A(c, box(0.3, 0.3, 0.5), CREAM, -0.18, 0.8, 0); A(c, box(0.1, 0.3, 0.5), DARK, -0.34, 0.9, 0);
        A(c, box(0.04, 0.16, 0.3), DARK, 0.15, 0.82, 0, { rz: 0.5 }); A(c, box(1.02, 0.12, 0.84), DARK, 0, 0.3, 0);
        A(c, box(0.03, 1.8, 0.03), 0xcccccc, -0.35, 1.5, 0); A(c, box(0.16, 0.05, 0.08), 0xffd36a, 0.52, 0.5, 0.2, { m: GLOW });
      }
      // 실제 충돌 물리: 벽·차끼리 탄성 충돌, 부딪히면 방향 전환
      const bodies = cars.map((c, i) => ({ x: Math.cos(i * 0.785) * 2.3, z: Math.sin(i * 0.785) * 2.3, r: 0.62, m: 1 + (i % 3) * 0.25, mesh: c, h: i * 0.785 + 1.5 }));
      const arena = new Arena(3.75, bodies, { thrust: 4.2, damp: 0.55, wallE: 0.75, e: 0.9, maxV: 3.6 });
      let lastT = null;
      update = (t, run) => {
        const dt = lastT === null ? 0 : Math.min(0.3, Math.max(0, t - lastT)); lastT = t;
        arena.step(dt, null, run);
        for (const b of bodies) { b.mesh.position.set(b.x, 0.2, b.z); const sp = Math.hypot(b.vx, b.vz); if (sp > 0.25) { const th = -Math.atan2(b.vz, b.vx); let d = th - b.mesh.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); b.mesh.rotation.y += d * Math.min(1, dt * 8); } }
      };
      break;
    }
    case 'pirate': {
      A(Gp, box(8, 0.3, 6), 0xcfc7b4, 0, 0.15, 0);
      for (const sx of [-1, 1]) {
        A(Gp, box(0.26, 7.0, 0.26), STEEL, sx * 1.0, 3.6, 1.3, { rx: -0.2 }); A(Gp, box(0.26, 7.0, 0.26), STEEL, sx * 1.0, 3.6, -1.3, { rx: 0.2 });
        A(Gp, box(0.14, 0.14, 2.2), STEEL, sx * 1.0, 1.6, 0); A(Gp, box(0.14, 0.14, 1.6), STEEL, sx * 1.0, 3.6, 0); A(Gp, box(0.14, 0.14, 1.0), STEEL, sx * 1.0, 5.4, 0);
      }
      A(Gp, box(2.6, 0.3, 0.3), DARK, 0, 7.0, 0); A(Gp, box(2.8, 0.22, 0.5), 0xe4572e, 0, 7.3, 0);
      const piv = new THREE.Group(); piv.position.y = 7.0; Gp.add(piv);
      A(piv, box(0.1, 5.2, 0.1), 0xd8d2c0, 0.5, -2.6, 0); A(piv, box(0.1, 5.2, 0.1), 0xd8d2c0, -0.5, -2.6, 0);
      const boat = new THREE.Group(); boat.position.y = -5.3; piv.add(boat);
      A(boat, box(1.9, 0.55, 5.0), 0x6b3f1d, 0, 0, 0);
      A(boat, box(1.6, 0.5, 1.2), 0x6b3f1d, 0, 0.35, 3.0, { rx: -0.5 }); A(boat, box(1.6, 0.5, 1.2), 0x6b3f1d, 0, 0.35, -3.0, { rx: 0.5 });
      A(boat, box(1.4, 0.4, 0.5), GOLD, 0, 0.8, 3.45, { rx: -0.6 });
      A(boat, box(2.0, 0.12, 5.2), 0x2e86ab, 0, 0.32, 0); A(boat, box(2.04, 0.1, 5.24), GOLD, 0, 0.2, 0);
      for (let r = 0; r < 4; r++) { A(boat, box(1.4, 0.3, 0.3), 0x4a3320, 0, 0.55, -1.4 + r * 0.95); A(boat, box(1.4, 0.3, 0.08), 0xc0392b, 0, 0.78, -1.5 + r * 0.95); }
      for (const sx of [-1, 1]) A(boat, box(0.06, 0.4, 4.6), CREAM, sx * 0.95, 0.75, 0);
      A(boat, box(0.12, 3.4, 0.12), 0x4a3320, 0, 2.0, 0.0); A(boat, box(0.04, 2.2, 1.6), 0xfaf3df, 0.0, 2.4, 0.9); A(boat, box(0.05, 0.5, 0.7), DARK, 0.02, 3.9, -0.1);
      const sail = boat.children[boat.children.length - 2];
      update = (t, run) => { const k = run ? Math.sin(t * 1.25) * 1.0 : 0; piv.rotation.x += (k - piv.rotation.x) * 0.06; };
      break;
    }
    case 'drop': {
      A(Gp, box(4.0, 0.35, 4.0), 0xcfc7b4, 0, 0.17, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) A(Gp, box(0.28, 13.2, 0.28), sx * sz > 0 ? 0xe4572e : CREAM, sx * 0.7, 6.8, sz * 0.7);
      for (let i = 0; i < 13; i++) { const y = 0.7 + i * 1.0; for (const s of [-1, 1]) { A(Gp, box(1.5, 0.1, 0.1), STEEL, 0, y, s * 0.7); A(Gp, box(0.1, 0.1, 1.5), STEEL, s * 0.7, y, 0); } if (i % 2 === 0) A(Gp, box(0.1, 1.6, 0.1), STEEL, 0.0, y + 0.5, 0.7, { rz: 0.8 }); }
      A(Gp, box(1.9, 0.5, 1.9), DARK, 0, 13.6, 0); A(Gp, cone(1.1, 1.2, 4), 0xe4572e, 0, 14.4, 0, { ry: Math.PI / 4 });
      A(Gp, box(0.05, 1.0, 0.05), DARK, 0, 15.5, 0); A(Gp, box(0.7, 0.4, 0.04), 0xf2a900, 0.35, 15.8, 0);
      A(Gp, box(2.2, 1.2, 2.2), DARK, 0, 0.9, 0);
      const car = new THREE.Group(); Gp.add(car);
      A(car, box(2.1, 0.22, 2.1), 0x2e86ab, 0, 0, 0); A(car, box(1.2, 0.5, 1.2), DARK, 0, 0.3, 0);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sx = Math.cos(a) * 1.0, sz = Math.sin(a) * 1.0; A(car, box(0.42, 0.1, 0.42), PAL[i], sx, -0.35, sz, { ry: -a }); A(car, box(0.42, 0.4, 0.07), PAL[i], sx * 1.1, -0.15, sz * 1.1, { ry: -a + Math.PI / 2 }); A(car, box(0.05, 0.4, 0.05), DARK, sx * 0.95, -0.15, sz * 0.95); }
      update = (t, run) => { const ph = run ? (t * 0.55) % 3 : 0; let y; if (!run) y = 1.2; else if (ph < 1.2) y = 1.4 + (ph / 1.2) * 11.2; else if (ph < 1.7) y = 12.6; else if (ph < 1.95) y = 12.6 - ((ph - 1.7) / 0.25) * 11.2; else y = 1.4 + Math.max(0, Math.sin((ph - 1.95) * 5)) * 0.3; car.position.y = y; };
      break;
    }
    default: return buildWater(type, opts);
  }
  return { group: Gp, update };
}
