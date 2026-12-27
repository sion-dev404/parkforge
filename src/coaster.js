// 롤러코스터: 스플라인 트랙 생성, 에너지 시뮬레이션, 평점 계산, 열차 애니메이션
import * as THREE from 'three';
import { TS, HU } from './data.js';
import { mat } from './models.js';

const GRAV = 9.8;
export function nodeVec(n) { return new THREE.Vector3((n[0] + 0.5) * TS, n[2] * HU, (n[1] + 0.5) * TS); }

export function analyze(nodes, groundAt, boost = 0) {
  const pts = nodes.map(nodeVec);
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const len = curve.getLength();
  const M = Math.max(120, Math.round(len / 0.5));
  const P = curve.getSpacedPoints(M); P.pop();
  const n = P.length, ds = len / n;
  const Tg = [], Rt = [], Up = [];
  for (let i = 0; i < n; i++) Tg.push(P[(i + 1) % n].clone().sub(P[(i - 1 + n) % n]).normalize());
  // 최고점
  let ip = 0; for (let i = 0; i < n; i++) if (P[i].y > P[ip].y) ip = i;
  // 속도 프로파일
  const v = new Float32Array(n);
  let cur = 2.2, stalls = 0;
  const brakeStart = Math.floor(n * 0.93), stationEnd = Math.floor(n * 0.03);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const dy = P[j].y - P[i].y, slope = dy / ds;
      if (pass === 0 && i < ip && slope > 0.03) cur = Math.max(2.2, Math.min(cur, 2.6));
      else {
        let v2 = cur * cur - 2 * GRAV * dy * 0.92 - 0.0012 * cur * cur * ds * 2;
        if (v2 < 1.6 * 1.6) { v2 = 1.6 * 1.6; if (pass === 0 && i > ip) stalls++; }
        cur = Math.sqrt(v2);
      }
      if (i >= brakeStart) cur = Math.max(2.2, Math.min(cur, cur - (i - brakeStart) * 0.0 - 0.0) * 1);
      if (i >= brakeStart) cur = Math.max(2.2, cur * 0.97);
      if (i < stationEnd) cur = Math.min(cur, 3.2);
      else if (boost && i < stationEnd + Math.floor(n * 0.07)) cur = Math.max(cur, boost); // 발사(LSM) 구간
      if (pass === 1 || true) v[i] = cur;
    }
  }
  // 프레임(뱅크 포함)
  const bank = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Tg[(i - 2 + n) % n], b = Tg[(i + 2) % n];
    const cross = a.x * b.z - a.z * b.x; // 수평 곡률 부호
    const k = cross / (ds * 4);
    bank[i] = THREE.MathUtils.clamp(Math.atan((v[i] * v[i] * k) / GRAV) * 0.9, -0.9, 0.9);
  }
  for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) bank[i] = (bank[(i - 1 + n) % n] + bank[i] * 2 + bank[(i + 1) % n]) / 4;
  const up0 = new THREE.Vector3(0, 1, 0);
  // 회전 최소화 프레임(평행 이동)을 기본으로 하고, 수평에 가까울수록 "위쪽이 위"가 되도록 연속적으로 보정한다
  let R0 = null;
  for (let i = 0; i < n; i++) {
    const T = Tg[i], hor = Math.hypot(T.x, T.z);
    const Rh = new THREE.Vector3().crossVectors(T, up0);
    if (hor > 1e-3) Rh.normalize();
    if (!R0) R0 = hor > 1e-3 ? Rh.clone() : new THREE.Vector3(1, 0, 0);
    else R0 = R0.clone().addScaledVector(T, -R0.dot(T)).normalize();
    const w = THREE.MathUtils.smoothstep(hor, 0.1, 0.5);
    if (hor > 1e-3 && w > 0) {
      const cr = new THREE.Vector3().crossVectors(R0, Rh); const ang = Math.atan2(cr.dot(T), R0.dot(Rh));
      R0.applyAxisAngle(T, ang * Math.min(1, w * ds * 2));
    }
    const R = R0.clone(); const U = new THREE.Vector3().crossVectors(R, T).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(T, bank[i] * w);
    R.applyQuaternion(q); U.applyQuaternion(q);
    Rt.push(R); Up.push(U);
  }
  // 시간 누적
  const Tm = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) Tm[i + 1] = Tm[i] + ds / Math.max(0.5, (v[i] + v[(i + 1) % n]) * 0.5);
  // 평점
  let maxV = 0, maxG = 1, minG = 1, airT = 0, drops = 0, descent = 0, maxLat = 0; const gArr = new Float32Array(n), latArr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    maxV = Math.max(maxV, v[i]);
    const dT = Tg[(i + 2) % n].clone().sub(Tg[(i - 2 + n) % n]).divideScalar(ds * 4);
    const a = dT.multiplyScalar(v[i] * v[i]); a.y += GRAV;
    const gf = a.dot(Up[i]) / GRAV;
    maxG = Math.max(maxG, gf); minG = Math.min(minG, gf);
    if (gf < 0.35 && v[i] > 4) airT += ds / v[i];
    const lat = Math.abs(a.dot(Rt[i])) / GRAV; maxLat = Math.max(maxLat, lat); gArr[i] = gf; latArr[i] = lat;
    const dy = P[(i + 1) % n].y - P[i].y;
    if (dy < -0.05) descent += -dy; else { if (descent > 3) drops++; descent = 0; }
  }
  const minY = Math.min(...P.map((p) => p.y)), maxY = P[ip].y;
  let base = Infinity; nodes.forEach((nd) => { base = Math.min(base, groundAt(nd[0] + 0.5, nd[1] + 0.5)); });
  const height = maxY - base;
  const rideTime = Tm[n];
  const exc = THREE.MathUtils.clamp(1 + maxV * 0.2 + height * 0.1 + drops * 0.7 + airT * 0.6 + len / 140, 1, 10);
  const int = THREE.MathUtils.clamp(0.4 + (maxG - 1) * 0.9 + Math.max(0, -minG) * 0.8 + maxLat * 0.7 + maxV * 0.12, 0.5, 10);
  const nau = THREE.MathUtils.clamp(rideTime / 24 + int * 0.35 + airT * 0.3, 0.5, 10);
  return { pts: P, T: Tg, R: Rt, U: Up, v, Tm, n, ds, len, rideTime, ip, gArr, latArr,
    stats: { len, maxV, height, maxG, drops, airT, exc: +exc.toFixed(1), int: +int.toFixed(1), nau: +nau.toFixed(1), stalls, minY } };
}

// ---- 트랙 메시 (둥근 관 레일, 척추 빔, 침목, 체인, X자 보강 강철 지지탑) ----
const _BOX = new THREE.BoxGeometry(1, 1, 1);
const _Y = new THREE.Vector3(0, 1, 0);

function tubeGeo(an, off, drop, r, sides = 6) {
  const { pts, R, U, n } = an; const pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], rr = R[i], uu = U[i];
    const cx = p.x + rr.x * off + uu.x * drop, cy = p.y + rr.y * off + uu.y * drop, cz = p.z + rr.z * off + uu.z * drop;
    for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r; pos.push(cx + rr.x * c + uu.x * s, cy + rr.y * c + uu.y * s, cz + rr.z * c + uu.z * s); }
  }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (let s = 0; s < sides; s++) { const s2 = (s + 1) % sides; const a = i * sides + s, b = i * sides + s2, c2 = j * sides + s, d = j * sides + s2; idx.push(a, c2, b, b, c2, d); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return geo;
}

export function buildTrackMesh(an, color, groundAt) {
  const G = new THREE.Group();
  const { pts, R, U, n } = an;
  // 레일 2개(밝은 색) + 척추 빔(어두운 색)
  const rails = [[-0.45, 0.02, 0.085, color, 6], [0.45, 0.02, 0.085, color, 6], [0, -0.3, 0.13, 0x3d4650, 6]];
  for (const [off, drop, r, c, sd] of rails) { const m = new THREE.Mesh(tubeGeo(an, off, drop, r, sd), mat(c, { side: THREE.DoubleSide })); m.castShadow = true; m.receiveShadow = true; G.add(m); }
  const mtx = new THREE.Matrix4(), bas = new THREE.Matrix4();
  // 침목(레일과 척추를 잇는 가로대)
  const step = Math.max(1, Math.round(0.9 / an.ds)); const count = Math.floor(n / step);
  const sl = new THREE.InstancedMesh(_BOX, mat(0x3d4650), count); sl.castShadow = true;
  const sc = new THREE.Vector3(1.0, 0.06, 0.12);
  for (let k = 0; k < count; k++) { const i = k * step; bas.makeBasis(R[i], U[i], an.T[i]); bas.scale(sc); bas.setPosition(pts[i].x - U[i].x * 0.1, pts[i].y - U[i].y * 0.1, pts[i].z - U[i].z * 0.1); sl.setMatrixAt(k, bas); }
  G.add(sl);
  // 리프트 체인(오르막 구간)
  const chain = []; for (let i = 0; i < an.ip; i += Math.max(1, Math.round(0.34 / an.ds))) { const j = (i + 1) % n; if ((pts[j].y - pts[i].y) / an.ds > 0.22) chain.push(i); }
  if (chain.length) {
    const cm = new THREE.InstancedMesh(_BOX, mat(0x22262c), chain.length); const cs = new THREE.Vector3(0.14, 0.06, 0.2);
    chain.forEach((i, k) => { bas.makeBasis(R[i], U[i], an.T[i]); bas.scale(cs); bas.setPosition(pts[i].x + U[i].x * -0.14, pts[i].y + U[i].y * -0.14, pts[i].z + U[i].z * -0.14); cm.setMatrixAt(k, bas); });
    G.add(cm);
  }
  // 강철 지지탑: 기둥 2개 + 상단 빔 + 수평/X자 보강 + 받침판
  const mem = []; // [ax,ay,az,bx,by,bz,thick]
  const sstep = Math.max(1, Math.round(3.6 / an.ds));
  const best = new Map(); // 같은 칸에서는 가장 높은 점만 탑을 세운다
  for (let i = 0; i < n; i += sstep) { const cs = pts[i].y > 40 ? 10 : (pts[i].y > 14 ? 5 : 3.2); const key = cs + ':' + Math.round(pts[i].x / cs) + ',' + Math.round(pts[i].z / cs); const b = best.get(key); if (b === undefined || pts[i].y > pts[b].y) best.set(key, i); }
  for (const i of best.values()) {
    const p = pts[i], gy = groundAt(p.x / TS, p.z / TS, true), top = p.y - 0.5, h = top - gy; if (h < 0.7) continue;
    let lx = R[i].x, lz = R[i].z; const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
    const wt = 0.62, wb = wt + Math.min(7, h * 0.035);
    const A = [p.x + lx * wt, top, p.z + lz * wt], B = [p.x - lx * wt, top, p.z - lz * wt];
    const A0 = [p.x + lx * wb, gy, p.z + lz * wb], B0 = [p.x - lx * wb, gy, p.z - lz * wb];
    const th = 0.16 + Math.min(0.5, h * 0.004);
    mem.push([...A0, ...A, th], [...B0, ...B, th], [...A, ...B, 0.12]);
    mem.push([p.x, top, p.z, p.x - U[i].x * 0.3, p.y - U[i].y * 0.3, p.z - U[i].z * 0.3, 0.12]);
    const lv = Math.max(1, Math.min(150, Math.round(h / (2.4 + h * 0.01))));
    const at = (P0, P1, f) => [P0[0] + (P1[0] - P0[0]) * f, P0[1] + (P1[1] - P0[1]) * f, P0[2] + (P1[2] - P0[2]) * f];
    for (let k = 0; k < lv; k++) {
      const f0 = k / lv, f1 = (k + 1) / lv;
      const a0 = at(A0, A, f0), a1 = at(A0, A, f1), b0 = at(B0, B, f0), b1 = at(B0, B, f1);
      if (k > 0) mem.push([...a0, ...b0, 0.09]);
      mem.push([...a0, ...b1, 0.07], [...b0, ...a1, 0.07]);
    }
    mem.push([p.x + lx * (wb + 0.35), gy + 0.06, p.z + lz * (wb + 0.35), p.x + lx * (wb - 0.35), gy + 0.06, p.z + lz * (wb - 0.35), 0.5], [p.x - lx * (wb + 0.35), gy + 0.06, p.z - lz * (wb + 0.35), p.x - lx * (wb - 0.35), gy + 0.06, p.z - lz * (wb - 0.35), 0.5]);
  }
  if (mem.length) {
    const sm = new THREE.InstancedMesh(_BOX, mat(0xe6e1d2), mem.length); sm.castShadow = true; sm.receiveShadow = true;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), ps = new THREE.Vector3();
    mem.forEach((m, k) => { a.set(m[0], m[1], m[2]); b.set(m[3], m[4], m[5]); d.subVectors(b, a); const L = Math.max(0.01, d.length()); q.setFromUnitVectors(_Y, d.divideScalar(L)); s.set(m[6], L, m[6]); ps.addVectors(a, b).multiplyScalar(0.5); mtx.compose(ps, q, s); sm.setMatrixAt(k, mtx); });
    G.add(sm);
  }
  return G;
}

// ---- 열차 (차체, 좌석, 안전바, 바퀴, 탑승객) ----
const _G = {};
const geo = (k, f) => _G[k] || (_G[k] = f());
export function buildTrain(color) {
  const T = new THREE.Group(); const cars = [];
  const dark = mat(0x2b2f36), steel = mat(0x8a929c), bar = mat(0xf2c230), skin = mat(0xf0c8a0);
  const gShell = geo('shell', () => new THREE.BoxGeometry(1.32, 0.3, 1.55));
  const gChas = geo('chas', () => new THREE.BoxGeometry(1.1, 0.12, 1.6));
  const gSeat = geo('seat', () => new THREE.BoxGeometry(0.98, 0.1, 0.46));
  const gBack = geo('back', () => new THREE.BoxGeometry(0.98, 0.5, 0.1));
  const gHead = geo('head', () => new THREE.BoxGeometry(0.4, 0.2, 0.12));
  const gBar = geo('bar', () => new THREE.CylinderGeometry(0.035, 0.035, 0.96, 6).rotateZ(Math.PI / 2));
  const gWheel = geo('wheel', () => new THREE.CylinderGeometry(0.15, 0.15, 0.08, 10).rotateZ(Math.PI / 2));
  const gNose = geo('nose', () => new THREE.ConeGeometry(0.72, 0.9, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4));
  const gHeadR = geo('headr', () => new THREE.SphereGeometry(0.12, 8, 6));
  const gBody = geo('bodyr', () => new THREE.BoxGeometry(0.24, 0.3, 0.16));
  const shirts = [0xe94f4f, 0x3b7bd8, 0x45a860, 0xf2b533, 0xa86bd1, 0xeb7bb0, 0x2fb5a8];
  const add = (c, g, m, x, y, z, shadow = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; c.add(o); return o; };
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Group(); const first = i === 0;
    const body = mat(first ? 0xfaf3df : color), accent = mat(color);
    add(c, gChas, dark, 0, 0.05, 0);
    add(c, gShell, body, 0, 0.27, 0);
    add(c, gShell, accent, 0, 0.27 + 0.01, 0).scale.set(1.01, 0.18, 0.55);
    if (first) { const nose = add(c, gNose, accent, 0, 0.26, 1.1); nose.scale.set(0.95, 0.5, 1); }
    for (const z of [-0.42, 0.32]) {
      add(c, gSeat, dark, 0, 0.47, z, false); add(c, gBack, dark, 0, 0.72, z - 0.2, false); add(c, gHead, accent, 0, 1.03, z - 0.2, false);
      add(c, gBar, bar, 0, 0.62, z + 0.28, false);
    }
    for (const x of [-0.45, 0.45]) for (const z of [-0.55, 0.55]) add(c, gWheel, steel, x, -0.04, z, false);
    add(c, new THREE.BoxGeometry(0.12, 0.1, 0.3), dark, 0, 0.12, -0.95, false);
    const riders = new THREE.Group();
    for (const z of [-0.42, 0.32]) for (const x of [-0.25, 0.25]) {
      const sh = mat(shirts[(i * 3 + (x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)) % shirts.length]);
      add(riders, gBody, sh, x, 0.72, z - 0.1, false); add(riders, gHeadR, skin, x, 0.98, z - 0.1, false);
    }
    c.add(riders); c.userData.riders = riders; riders.visible = false;
    T.add(c); cars.push(c);
  }
  return { group: T, cars };
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion();
export function placeCar(car, an, s) {
  const n = an.n; let f = ((s / an.ds) % n + n) % n; const i = Math.floor(f), j = (i + 1) % n, k = f - i;
  _p.copy(an.pts[i]).lerp(an.pts[j], k);
  const T = an.T[i].clone().lerp(an.T[j], k).normalize();
  const U = an.U[i].clone().lerp(an.U[j], k).normalize();
  const R = new THREE.Vector3().crossVectors(U, T).normalize();
  _m.makeBasis(R, U, T); _q.setFromRotationMatrix(_m);
  car.position.copy(_p).addScaledVector(U, 0.15); car.quaternion.copy(_q);
}
// 열차 위치: 시간 t에서의 호 길이
export function arcAtTime(an, t) {
  const Tm = an.Tm, n = an.n; let lo = 0, hi = n;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (Tm[mid] < t) lo = mid + 1; else hi = mid; }
  const i = Math.max(0, lo - 1); const seg = Tm[i + 1] - Tm[i] || 1;
  return (i + (t - Tm[i]) / seg) * an.ds;
}
