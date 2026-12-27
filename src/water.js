// 워터파크 모델: 초고층 슬라이드 탑, 메가 오브, 파도 풀, 스플래시 존, 야자수, 파라솔 (오리지널)
import * as THREE from 'three';
import { mat } from './models.js';
import { BallTrack, Arena } from './physics.js';

const gc = new Map();
const G = (k, f) => { if (!gc.has(k)) gc.set(k, f()); return gc.get(k); };
const box = (w, h, d) => G(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (a, b, h, s = 8) => G(`c${a},${b},${h},${s}`, () => new THREE.CylinderGeometry(a, b, h, s));
const cone = (r, h, s = 8) => G(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const sph = (r) => G(`s${r}`, () => new THREE.IcosahedronGeometry(r, 0));
function A(p, geo, color, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, o.material || mat(color, o.m));
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  if (o.s) m.scale.set(...o.s);
  m.castShadow = o.noShadow ? false : true; m.receiveShadow = true; p.add(m); return m;
}
const PAL = [0xe4572e, 0x2e86ab, 0xf2a900, 0x3fa34d, 0x8e5cc0, 0xd6457a, 0x17bebb, 0xf06a3c];
const CREAM = 0xf4efe2, STEEL = 0x7d8a96, DARK = 0x3d4650, GOLD = 0xf2c14e, WATER = 0x38bdf8;
const GLOW = { emissive: 0xffd36a, emissiveIntensity: 0.9 };
const WATERM = { transparent: true, opacity: 0.78 };

// 나선 곡선: 맨 아래 끝 각도가 항상 앞쪽(+z)을 향함
function helix(H, R, turns, phase, yTop, yBot) {
  const n = Math.max(30, Math.round(turns * 14)); const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n; const a = Math.PI / 2 + phase + (u - 1) * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * R, yTop + (yBot - yTop) * u, Math.sin(a) * R));
  }
  return { curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), pts, n };
}
function supportsFor(group, pts, step, color, radius = 0.12) {
  const sel = []; for (let i = step; i < pts.length - 1; i += step) if (pts[i].y > 2) sel.push(pts[i]);
  if (!sel.length) return;
  const im = new THREE.InstancedMesh(box(radius * 2, 1, radius * 2), mat(color), sel.length); const m = new THREE.Matrix4();
  sel.forEach((p, i) => { m.makeScale(1, p.y - 0.4, 1).setPosition(p.x, (p.y - 0.4) / 2, p.z); im.setMatrixAt(i, m); });
  im.castShadow = true; group.add(im);
}
function ringsFor(group, H, w, step, c1, c2) {
  const k = Math.max(1, Math.min(140, Math.floor(H / step)));
  const im = new THREE.InstancedMesh(box(w, 0.35, w), mat(c1), k), im2 = new THREE.InstancedMesh(box(w, 0.35, w), mat(c2), k);
  const m = new THREE.Matrix4(); let a = 0, b = 0;
  for (let i = 1; i <= k; i++) { m.makeTranslation(0, (i / k) * (H - 1), 0); if (i % 2) im.setMatrixAt(a++, m); else im2.setMatrixAt(b++, m); }
  im.count = a; im2.count = b; im.castShadow = im2.castShadow = true; group.add(im, im2);
}
function wedgeRoof(p, r, h, y, c1, c2, n = 8) {
  for (let i = 0; i < n; i++) {
    const g2 = G(`wd${r},${h},${n},${i}`, () => new THREE.CylinderGeometry(0.001, r, h, 1, 1, false, (i / n) * Math.PI * 2, (1 / n) * Math.PI * 2));
    const m = new THREE.Mesh(g2, mat(i % 2 ? c1 : c2, { side: THREE.DoubleSide })); m.position.y = y; m.castShadow = true; p.add(m);
  }
}

export function buildWater(type, opts = {}) {
  const Gp = new THREE.Group(); let update = () => {}; let focus = null; let setAim = null, muzzle = null; const _fv = new THREE.Vector3();
  const H = Math.max(10, opts.height || 100);
  switch (type) {
    case 'slidetower': {
      // 바닥 수영장
      A(Gp, box(9.8, 0.5, 9.8), 0xe8e2d0, 0, 0.25, 0);
      A(Gp, box(9.2, 0.15, 9.2), WATER, 0, 0.5, 0, { m: WATERM });
      for (const [x, z, w, d] of [[0, 4.8, 9.8, 0.3], [0, -4.8, 9.8, 0.3], [4.8, 0, 0.3, 9.8], [-4.8, 0, 0.3, 9.8]]) A(Gp, box(w, 0.8, d), CREAM, x, 0.7, z);
      // 탑 코어
      const core = new THREE.Group(); Gp.add(core);
      for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) A(core, box(0.5, H, 0.5), STEEL, x, H / 2, z);
      ringsFor(core, H, 2.9, 7, 0xe4572e, 0x2e86ab);
      // 슬라이드 3개
      const turns = Math.min(45, Math.max(2, H / 13));
      const slides = [];
      for (let k = 0; k < 3; k++) {
        const hx = helix(H, 3.4, turns, (k / 3) * Math.PI * 2, H - 1.5 - k * 0.4, 1.3);
        const tube = new THREE.TubeGeometry(hx.curve, hx.n * 2, 0.85, 5, false); tube.userData.own = true;
        A(Gp, new THREE.BufferGeometry(), 0, 0, 0, 0, { material: mat(PAL[(k * 2) % 8], { transparent: true, opacity: 0.88, side: THREE.DoubleSide }) }).geometry = tube;
        supportsFor(Gp, hx.pts, Math.max(3, Math.round(hx.n / 70)), 0xd8d2c0, 0.12);
        slides.push(hx.curve);
      }
      // 꼭대기
      A(Gp, cyl(4.6, 4.6, 0.5, 8), DARK, 0, H + 0.1, 0);
      wedgeRoof(Gp, 4.8, 3.2, H + 2.1, 0xe4572e, 0xfaf3df);
      A(Gp, sph(0.7), 0xfff2b8, 0, H + 4.2, 0, { m: GLOW }); A(Gp, box(0.1, 3, 0.1), DARK, 0, H + 5.5, 0); A(Gp, box(1.6, 0.8, 0.06), 0xf2a900, 0.8, H + 6.5, 0);
      // 입구 부스
      A(Gp, box(3.4, 1.8, 1.4), CREAM, 0, 1.4, 4.1); A(Gp, box(3.8, 0.3, 1.8), 0x2e86ab, 0, 2.4, 4.1);
      // 튜브 탑승자 (물리: 중력·원심력·충돌)
      const tracks = slides.map((c) => new BallTrack(c, { R: 3.4, halfW: 0.95, r: 0.6, count: 2, drag: 0.006, k: 0.62, stagger: 3.2, vary: 0.2 }));
      const riders = [];
      for (let i = 0; i < 6; i++) {
        const r = new THREE.Group(); A(r, G('tor', () => new THREE.TorusGeometry(0.6, 0.2, 4, 8)), PAL[i], 0, 0, 0, { rx: Math.PI / 2 });
        A(r, box(0.4, 0.5, 0.3), PAL[(i + 3) % 8], 0, 0.3, 0); A(r, sph(0.18), 0xf1c9a5, 0, 0.7, 0); Gp.add(r); r.visible = false; riders.push(r);
      }
      focus = () => { const r = riders.find((x) => x.visible); const n = r || Gp; n.updateWorldMatrix(true, false); n.getWorldPosition(_fv); if (!r) _fv.y += H; return { x: _fv.x, y: _fv.y + 1.2, z: _fv.z }; };
      const tmp = new THREE.Vector3(), tg = new THREE.Vector3(); let lastT = null;
      update = (t, run) => {
        const dt = lastT === null ? 0 : Math.min(0.3, Math.max(0, t - lastT)); lastT = t;
        tracks.forEach((tr, k) => {
          tr.step(dt, run);
          tr.balls.forEach((b, j) => {
            const r = riders[k * 2 + j]; r.visible = run && b.state !== 'wait'; if (!r.visible) return;
            const u = Math.min(1, b.s / tr.len); tr.curve.getPointAt(u, tmp); tr.curve.getTangentAt(u, tg);
            const rl = Math.hypot(tmp.x, tmp.z) || 1; r.position.set(tmp.x + tmp.x / rl * b.l, tmp.y + 0.2, tmp.z + tmp.z / rl * b.l);
            r.rotation.y = Math.atan2(tg.x, tg.z); r.scale.setScalar(b.bump > 0 ? 1.12 : 1); if (b.bump > 0) b.bump -= dt * 4;
          });
        });
      };
      break;
    }
    case 'orb': {
      const turns = Math.min(60, Math.max(2, H / 17));
      A(Gp, box(11.4, 0.5, 11.4), 0xe8e2d0, 0, 0.25, 0);
      A(Gp, cyl(1.5, 1.8, H, 8), CREAM, 0, H / 2, 0);
      ringsFor(Gp, H, 3.3, 9, 0x2e86ab, 0xf2a900);
      const hx = helix(H, 4.6, turns, 0, H - 1.2, 1.1);
      // 레일(리본)
      const pos = [], idx = []; const W = 1.5; const T = new THREE.Vector3();
      for (let i = 0; i <= hx.n * 2; i++) {
        const u = i / (hx.n * 2); const p = hx.curve.getPointAt(u); const a = Math.atan2(p.z, p.x);
        const rx = Math.cos(a), rz = Math.sin(a);
        pos.push(p.x - rx * W, p.y - 0.15, p.z - rz * W, p.x + rx * W, p.y - 0.15, p.z + rz * W);
        if (i) { const b = i * 2; idx.push(b - 2, b, b - 1, b - 1, b, b + 1); }
      }
      const rib = new THREE.BufferGeometry(); rib.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rib.setIndex(idx); rib.computeVertexNormals(); rib.userData.own = true;
      A(Gp, rib, 0, 0, 0, 0, { material: mat(0x3d4650, { side: THREE.DoubleSide }) });
      for (const s of [-1, 1]) {
        const pts2 = hx.pts.map((p) => { const a = Math.atan2(p.z, p.x); return new THREE.Vector3(p.x + Math.cos(a) * W * s, p.y + 0.3, p.z + Math.sin(a) * W * s); });
        const tg2 = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2, false, 'centripetal'), hx.n, 0.14, 4, false); tg2.userData.own = true;
        A(Gp, new THREE.BufferGeometry(), 0, 0, 0, 0, { material: mat(s > 0 ? 0xe4572e : 0xf2a900) }).geometry = tg2;
      }
      supportsFor(Gp, hx.pts, Math.max(3, Math.round(hx.n / 60)), 0xd8d2c0, 0.13);
      // 꼭대기 거대 구슬 장식
      A(Gp, cyl(2.4, 2.0, 1.0, 8), DARK, 0, H + 0.3, 0);
      A(Gp, sph(2.8), 0xbfe9ff, 0, H + 3.4, 0, { m: { transparent: true, opacity: 0.55, emissive: 0x6bd0ff, emissiveIntensity: 0.6 } });
      A(Gp, sph(1.2), 0xfff2b8, 0, H + 3.4, 0, { m: GLOW });
      A(Gp, box(3.8, 1.8, 1.4), CREAM, 0, 1.4, 5.0); A(Gp, box(4.2, 0.3, 1.8), 0xe4572e, 0, 2.4, 5.0);
      // 구슬 3개: 실제 물리(중력·구름·원심력·충돌)
      const tr = new BallTrack(hx.curve, { R: 4.6, halfW: W, r: 1.5, count: 3, drag: 0.0042, k: 0.7, stagger: 5, vary: 0.18 });
      const tints = [0xcfeeff, 0xffe0c8, 0xe0ffd0];
      const orbs = [];
      for (let b = 0; b < 3; b++) {
        const orb = new THREE.Group(); Gp.add(orb); const shell = new THREE.Group(); orb.add(shell);
        A(shell, G('orbI', () => new THREE.IcosahedronGeometry(1.5, 1)), tints[b], 0, 0, 0, { m: { transparent: true, opacity: 0.32, roughness: 0.1, metalness: 0.3 }, noShadow: true });
        A(shell, G('orbW', () => new THREE.IcosahedronGeometry(1.52, 1)), 0xffffff, 0, 0, 0, { material: new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.55 }), noShadow: true });
        for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; A(orb, box(0.45, 0.55, 0.35), PAL[(i + b) % 8], Math.cos(a) * 0.55, -0.55, Math.sin(a) * 0.55, { ry: -a }); A(orb, sph(0.2), 0xf1c9a5, Math.cos(a) * 0.55, -0.1, Math.sin(a) * 0.55); }
        A(orb, cyl(0.9, 0.9, 0.1, 8), DARK, 0, -0.9, 0);
        orbs.push({ orb, shell });
      }
      focus = () => { const n = orbs[0].orb; n.updateWorldMatrix(true, false); n.getWorldPosition(_fv); return { x: _fv.x, y: _fv.y + 0.5, z: _fv.z }; };
      const pt = new THREE.Vector3(), tn = new THREE.Vector3(), q = new THREE.Quaternion(), ax = new THREE.Vector3(); let lastT = null;
      update = (t, run) => {
        const dt = lastT === null ? 0 : Math.min(0.3, Math.max(0, t - lastT)); lastT = t;
        tr.step(dt, run);
        tr.balls.forEach((b, i) => {
          const { orb, shell } = orbs[i]; const u = Math.min(1, b.s / tr.len);
          hx.curve.getPointAt(u, pt); hx.curve.getTangentAt(u, tn);
          const rl = Math.hypot(pt.x, pt.z) || 1;
          orb.position.set(pt.x + pt.x / rl * b.l, pt.y + 1.35, pt.z + pt.z / rl * b.l);
          ax.set(-tn.z, 0, tn.x).normalize(); q.setFromAxisAngle(ax, -b.roll); shell.quaternion.copy(q);
          const sq = b.bump > 0 ? 1 + b.bump * 0.06 : 1; orb.scale.set(sq, 1 / sq, sq); if (b.bump > 0) b.bump -= dt * 4;
        });
      };
      break;
    }
    case 'wavepool': {
      A(Gp, box(11.8, 0.6, 11.8), 0xe8e2d0, 0, 0.3, 0);
      for (const [x, z, w, d] of [[0, 5.9, 12, 0.4], [0, -5.9, 12, 0.4], [5.9, 0, 0.4, 12], [-5.9, 0, 0.4, 12]]) A(Gp, box(w, 0.9, d), CREAM, x, 0.8, z);
      const geo = new THREE.PlaneGeometry(11, 11, 22, 22); geo.rotateX(-Math.PI / 2); geo.userData.own = true;
      const water = new THREE.Mesh(geo, mat(WATER, { transparent: true, opacity: 0.82, roughness: 0.25 })); water.position.y = 0.72; water.receiveShadow = true; Gp.add(water);
      const pos = geo.attributes.position; const base = Float32Array.from(pos.array);
      A(Gp, box(11, 2.2, 1.2), 0x2e86ab, 0, 1.4, -5.4); for (let i = 0; i < 5; i++) A(Gp, box(11.04, 0.2, 1.24), i % 2 ? CREAM : GOLD, 0, 0.8 + i * 0.5, -5.4);
      A(Gp, box(11, 0.5, 2.6), 0xe8d4a0, 0, 0.55, 4.3, { rx: -0.12 });
      // 부유물·수영객: 실제 충돌 (원형 충돌, 벽 반사, 파도에 밀림)
      const bodies = [], rings = [], swim = [];
      for (let i = 0; i < 7; i++) { const m = A(Gp, G('tor2', () => new THREE.TorusGeometry(0.5, 0.2, 4, 8)), PAL[i], 0, 0.9, 0, { rx: Math.PI / 2 }); rings.push(m); bodies.push({ x: -3.5 + (i % 4) * 2.3, z: -2 + Math.floor(i / 4) * 3, r: 0.72, m: 1.6, drive: false, mesh: m, ring: true }); }
      for (let i = 0; i < 9; i++) { const s = new THREE.Group(); A(s, sph(0.18), 0xf1c9a5, 0, 0, 0); A(s, box(0.4, 0.14, 0.3), PAL[i % 8], 0, -0.14, 0); Gp.add(s); swim.push(s); bodies.push({ x: Math.cos(i * 0.7) * 3, z: Math.sin(i * 0.7) * 3, r: 0.32, m: 0.8, mesh: s }); }
      const arena = new Arena(5.3, bodies, { thrust: 1.4, damp: 0.9, wallE: 0.55, e: 0.8, maxV: 2.6 });
      for (const [x, z] of [[-6.8, 4], [6.8, -2]]) { A(Gp, box(0.1, 2.8, 0.1), 0xd8d2c0, x, 1.4, z); wedgeRoof(Gp, 1.7, 0.7, 3.0, 0xe4572e, 0xfaf3df, 6); for (let i = 0; i < 6; i++) Gp.children[Gp.children.length - 1 - i].position.set(x, 3.0, z); }
      for (const [x, z] of [[-6.6, -1], [6.6, 3]]) A(Gp, box(0.7, 0.25, 1.8), 0xfaf3df, x, 0.4, z);
      let lastT = null;
      const wh = (x, z, t, amp) => Math.sin(z * 0.85 - t * 2.4) * amp * (0.35 + (z + 5.5) / 14) + Math.sin(x * 0.7 + t * 1.3) * amp * 0.2;
      update = (t, run) => {
        const dt = lastT === null ? 0 : Math.min(0.3, Math.max(0, t - lastT)); lastT = t;
        const amp = run ? 0.5 : 0.1; const arr = pos.array;
        for (let i = 0; i < arr.length; i += 3) arr[i + 1] = wh(base[i], base[i + 2], t, amp);
        pos.needsUpdate = true; geo.computeVertexNormals();
        arena.step(dt, (b) => { const push = Math.cos(b.z * 0.85 - t * 2.4) * amp * (b.ring ? 3.2 : 1.2) + (run ? 0.5 : 0.1) * (b.ring ? 1 : 0.4); return [Math.sin(b.x * 0.7 + t * 1.3) * amp * 0.6, push]; }, run);
        for (const b of bodies) {
          const y = 0.72 + wh(b.x, b.z, t, amp);
          if (b.ring) { b.mesh.position.set(b.x, y + 0.2, b.z); b.mesh.rotation.x = Math.PI / 2 + Math.cos(b.z * 0.85 - t * 2.4) * amp * 0.5; b.mesh.rotation.z += b.vx * dt * 0.8; }
          else { b.mesh.position.set(b.x, y + 0.12, b.z); b.mesh.rotation.y = -Math.atan2(b.vz, b.vx) + Math.PI / 2; }
        }
      };
      break;
    }
    case 'splash': {
      A(Gp, box(7.8, 0.4, 7.8), 0xe8e2d0, 0, 0.2, 0);
      A(Gp, box(7.2, 0.12, 7.2), WATER, 0, 0.42, 0, { m: WATERM });
      for (const [x, z, w, d] of [[0, 3.8, 7.8, 0.25], [0, -3.8, 7.8, 0.25], [3.8, 0, 0.25, 7.8], [-3.8, 0, 0.25, 7.8]]) A(Gp, box(w, 0.6, d), 0x2e86ab, x, 0.6, z);
      A(Gp, box(0.5, 4.4, 0.5), STEEL, 0, 2.4, 0); A(Gp, cyl(0.7, 0.7, 0.3, 6), GOLD, 0, 4.7, 0);
      const bucket = new THREE.Group(); bucket.position.set(0, 4.3, 0); Gp.add(bucket);
      A(bucket, box(1.6, 1.0, 1.6), 0xe4572e, 0.9, -0.2, 0); A(bucket, box(1.8, 0.14, 1.8), 0xfaf3df, 0.9, 0.35, 0);
      for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.7; const x = Math.cos(a) * 2.7, z = Math.sin(a) * 2.7; A(Gp, box(0.2, 2.6, 0.2), PAL[i], x, 1.5, z); A(Gp, cyl(0.8, 0.8, 0.14, 6), PAL[i], x, 2.9, z); A(Gp, cyl(0.1, 0.5, 0.5, 6), CREAM, x, 0.6, z); }
      const drops = [];
      for (let i = 0; i < 32; i++) { const d = A(Gp, sph(0.09), 0xbfe6f7, 0, 1, 0, { m: { transparent: true, opacity: 0.85 }, noShadow: true }); drops.push(d); }
      update = (t, run) => {
        bucket.rotation.z = run ? Math.sin(t * 1.1) * 0.9 : 0; bucket.rotation.y = run ? t * 0.6 : 0;
        drops.forEach((d, i) => { const k = i % 4, a = k / 4 * Math.PI * 2 + 0.7, ph = ((t * 0.9 + i * 0.173) % 1); const r = 2.7 + (run ? ph * 1.6 : 0); d.visible = run || i < 8; d.position.set(Math.cos(a) * r * (k < 4 ? 1 : 1), 2.9 + Math.sin(ph * Math.PI) * 1.6 - ph * ph * 2.8, Math.sin(a) * r); if (i >= 16) d.position.set(Math.cos(a + 0.4) * (0.9 + ph * 2.4), 4.7 + Math.sin(ph * Math.PI) * 1.2 - ph * ph * 4.4, Math.sin(a + 0.4) * (0.9 + ph * 2.4)); });
      };
      break;
    }
    case 'palm': {
      let x = 0, y = 0, lean = 0.12;
      for (let i = 0; i < 5; i++) { A(Gp, box(0.28 - i * 0.03, 0.9, 0.28 - i * 0.03), i % 2 ? 0x8a6a4a : 0x7d5a3a, x, y + 0.45, 0, { rz: -lean }); x += Math.sin(lean) * 0.9; y += Math.cos(lean) * 0.9; }
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const lf = new THREE.Group(); lf.position.set(x, y + 0.1, 0); lf.rotation.y = a; Gp.add(lf); A(lf, box(1.6, 0.06, 0.38), i % 2 ? 0x2f8f46 : 0x3fa34d, 0.8, -0.1, 0, { rz: -0.35 }); A(lf, box(0.8, 0.06, 0.3), 0x2f8f46, 1.7, -0.5, 0, { rz: -0.8 }); }
      A(Gp, sph(0.16), 0x6b4a2c, x + 0.1, y - 0.1, 0.1); A(Gp, sph(0.16), 0x6b4a2c, x - 0.1, y - 0.15, -0.1);
      break;
    }
    case 'parasol': {
      A(Gp, box(0.07, 2.4, 0.07), 0xd8d2c0, 0, 1.2, 0);
      wedgeRoof(Gp, 1.0, 0.5, 2.55, 0xe4572e, 0xfaf3df, 6);
      A(Gp, box(0.5, 0.12, 1.2), 0xfaf3df, 0.2, 0.3, 0.3, { ry: 0.5 });
      break;
    }
    case 'cannon': {
      A(Gp, box(6, 0.3, 6), 0xcfc7b4, 0, 0.15, 0);
      A(Gp, cyl(2.5, 2.7, 0.5, 8), DARK, 0, 0.55, 0);
      A(Gp, cyl(1.7, 1.9, 0.9, 8), STEEL, 0, 1.0, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; A(Gp, box(0.35, 0.2, 0.9), i % 2 ? 0xe4572e : GOLD, Math.cos(a) * 2.2, 0.82, Math.sin(a) * 2.2, { ry: -a }); }
      const yawG = new THREE.Group(); yawG.position.y = 1.5; Gp.add(yawG);
      A(yawG, box(0.45, 1.6, 1.4), STEEL, -1.15, 0.5, 0); A(yawG, box(0.45, 1.6, 1.4), STEEL, 1.15, 0.5, 0);
      const pitchG = new THREE.Group(); pitchG.position.y = 0.9; yawG.add(pitchG);
      A(pitchG, cyl(0.28, 0.28, 2.6, 6), STEEL, 0, 0, 0, { rz: Math.PI / 2 });
      const barrelG = new THREE.Group(); pitchG.add(barrelG);
      A(barrelG, cyl(0.95, 1.1, 5.0, 10), 0xe4572e, 0, 0, 1.8, { rx: Math.PI / 2 });
      for (const z of [0.7, 2.3]) A(barrelG, cyl(1.0, 1.0, 0.3, 10), CREAM, 0, 0, z, { rx: Math.PI / 2 });
      A(barrelG, cyl(1.12, 1.12, 0.4, 10), GOLD, 0, 0, 4.3, { rx: Math.PI / 2 });
      A(barrelG, sph(1.15), DARK, 0, 0, -0.8);
      const tip = new THREE.Object3D(); tip.position.set(0, 0, 4.3); barrelG.add(tip);
      A(Gp, box(1.8, 0.25, 1.4), 0x2e86ab, 0, 0.45, 2.7); A(Gp, box(0.1, 2.4, 0.1), DARK, 2.5, 1.5, 2.5); A(Gp, box(1.3, 0.8, 0.05), PAL[2], 3.2, 2.4, 2.5);
      setAim = (yaw, pitch, rec) => { yawG.rotation.y = yaw - Gp.rotation.y; pitchG.rotation.x = -pitch; barrelG.position.z = -(rec || 0) * 0.8; };
      muzzle = () => { tip.updateWorldMatrix(true, false); tip.getWorldPosition(_fv); return { x: _fv.x, y: _fv.y, z: _fv.z }; };
      break;
    }
    case 'trampoline': {
      A(Gp, box(8, 0.3, 8), 0xe8e2d0, 0, 0.15, 0);
      for (const [x, z, w, d] of [[0, 3.6, 7.6, 0.5], [0, -3.6, 7.6, 0.5], [3.6, 0, 0.5, 7.6], [-3.6, 0, 0.5, 7.6]]) A(Gp, box(w, 0.9, d), 0x2e86ab, x, 0.7, z);
      const pad = A(Gp, box(6.6, 0.14, 6.6), 0x2b2f36, 0, 0.95, 0);
      for (let i = -2; i <= 2; i++) { A(Gp, box(6.62, 0.15, 0.25), i % 2 ? GOLD : 0xe4572e, 0, 0.96, i * 1.3); A(Gp, box(0.25, 0.15, 6.62), i % 2 ? GOLD : 0xe4572e, i * 1.3, 0.97, 0); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) A(Gp, box(0.18, 4.6, 0.18), STEEL, sx * 3.6, 2.6, sz * 3.6);
      for (const [x, z, w, d] of [[0, 3.6, 7.2, 0.06], [0, -3.6, 7.2, 0.06], [3.6, 0, 0.06, 7.2], [-3.6, 0, 0.06, 7.2]]) A(Gp, box(w, 2.6, d), 0xbfe6f7, x, 3.0, z, { m: { transparent: true, opacity: 0.22 }, noShadow: true });
      const jumpers = [];
      for (let i = 0; i < 4; i++) { const j = new THREE.Group(); A(j, box(0.4, 0.55, 0.3), PAL[i], 0, 0.3, 0); A(j, sph(0.2), 0xf1c9a5, 0, 0.78, 0); A(j, box(0.12, 0.4, 0.12), PAL[i], -0.28, 0.4, 0); A(j, box(0.12, 0.4, 0.12), PAL[i], 0.28, 0.4, 0); Gp.add(j); jumpers.push(j); }
      update = (t, run) => { pad.position.y = 0.95 + (run ? Math.sin(t * 8) * 0.12 : 0); jumpers.forEach((j, i) => { j.visible = run; const ph = t * 4.2 + i * 1.7; j.position.set(Math.cos(i * 1.6) * 1.8, 1.0 + Math.abs(Math.sin(ph)) * 3.2, Math.sin(i * 1.6) * 1.8); j.rotation.z = Math.sin(ph) * 0.4; }); };
      break;
    }
    case 'lake': {
      A(Gp, box(12, 0.6, 12), 0xbfb8a6, 0, 0.3, 0);
      const geo = new THREE.PlaneGeometry(11.2, 11.2, 14, 14); geo.rotateX(-Math.PI / 2); geo.userData.own = true;
      const water = new THREE.Mesh(geo, mat(0x1ea7e8, { transparent: true, opacity: 0.9, roughness: 0.2 })); water.position.y = 0.62; water.receiveShadow = true; Gp.add(water);
      const pos = geo.attributes.position; const base = Float32Array.from(pos.array);
      for (const [r, c] of [[4.9, 0xfaf3df], [3.7, 0xe4572e], [2.5, 0xfaf3df], [1.3, 0xe4572e]]) A(Gp, cyl(r, r, 0.05, 28), c, 0, 0.72, 0, { noShadow: true });
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; A(Gp, sph(0.22), i % 2 ? 0xe4572e : 0xfaf3df, Math.cos(a) * 5.4, 0.75, Math.sin(a) * 5.4); }
      A(Gp, box(0.12, 3.2, 0.12), DARK, -5.7, 2.0, -5.7); A(Gp, box(1.6, 0.9, 0.06), 0xe4572e, -4.9, 3.2, -5.7);
      update = (t) => { const arr = pos.array; for (let i = 0; i < arr.length; i += 3) arr[i + 1] = Math.sin(base[i] * 0.9 + t * 1.6) * 0.05 + Math.sin(base[i + 2] * 0.8 - t * 1.3) * 0.05; pos.needsUpdate = true; };
      break;
    }
    default: return null;
  }
  return { group: Gp, update, focus, setAim, muzzle };
}
