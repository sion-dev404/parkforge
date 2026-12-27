// 롤러코스터: 스플라인 트랙 생성, 에너지 시뮬레이션, 평점 계산, 열차 애니메이션
import * as THREE from 'three';
import { TS, HU } from './data.js';
import { mat } from './models.js';

const GRAV = 9.8;
export function nodeVec(n) { return new THREE.Vector3((n[0] + 0.5) * TS, n[2] * HU, (n[1] + 0.5) * TS); }

export function analyze(nodes, groundAt) {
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
  for (let i = 0; i < n; i++) {
    const T = Tg[i];
    let R = new THREE.Vector3().crossVectors(T, up0);
    if (R.lengthSq() < 1e-5) R = Rt[i - 1] ? Rt[i - 1].clone() : new THREE.Vector3(1, 0, 0);
    R.normalize();
    let U = new THREE.Vector3().crossVectors(R, T).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(T, bank[i]);
    R.applyQuaternion(q); U.applyQuaternion(q);
    Rt.push(R); Up.push(U);
  }
  // 시간 누적
  const Tm = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) Tm[i + 1] = Tm[i] + ds / Math.max(0.5, (v[i] + v[(i + 1) % n]) * 0.5);
  // 평점
  let maxV = 0, maxG = 1, minG = 1, airT = 0, drops = 0, descent = 0, maxLat = 0;
  for (let i = 0; i < n; i++) {
    maxV = Math.max(maxV, v[i]);
    const dT = Tg[(i + 2) % n].clone().sub(Tg[(i - 2 + n) % n]).divideScalar(ds * 4);
    const a = dT.multiplyScalar(v[i] * v[i]); a.y += GRAV;
    const gf = a.dot(Up[i]) / GRAV;
    maxG = Math.max(maxG, gf); minG = Math.min(minG, gf);
    if (gf < 0.35 && v[i] > 4) airT += ds / v[i];
    const lat = Math.abs(a.dot(Rt[i])) / GRAV; maxLat = Math.max(maxLat, lat);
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
  return { pts: P, T: Tg, R: Rt, U: Up, v, Tm, n, ds, len, rideTime, ip,
    stats: { len, maxV, height, maxG, drops, airT, exc: +exc.toFixed(1), int: +int.toFixed(1), nau: +nau.toFixed(1), stalls, minY } };
}

export function buildTrackMesh(an, color, groundAt) {
  const G = new THREE.Group();
  const { pts, R, U, n } = an;
  // 레일 2개 + 중심 빔
  const rails = [[-0.42, 0, 0.07, color], [0.42, 0, 0.07, color], [0, -0.28, 0.1, 0x3d4650]];
  for (const [off, drop, r, c] of rails) {
    const pos = [], idx = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i], rr = R[i], uu = U[i];
      const cx = p.x + rr.x * off + uu.x * drop, cy = p.y + rr.y * off + uu.y * drop, cz = p.z + rr.z * off + uu.z * drop;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(cx + rr.x * a * r + uu.x * b * r, cy + rr.y * a * r + uu.y * b * r, cz + rr.z * a * r + uu.z * b * r);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (let s = 0; s < 4; s++) { const s2 = (s + 1) % 4; const a = i * 4 + s, b = i * 4 + s2, c2 = j * 4 + s, d = j * 4 + s2; idx.push(a, c2, b, b, c2, d); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat(c, { side: THREE.DoubleSide })); m.castShadow = true; G.add(m);
  }
  // 침목
  const step = Math.max(1, Math.round(1.1 / an.ds));
  const count = Math.floor(n / step);
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.07, 0.16), mat(0x3d4650), count);
  sl.castShadow = true;
  const mtx = new THREE.Matrix4(), bas = new THREE.Matrix4();
  for (let k = 0; k < count; k++) { const i = k * step; bas.makeBasis(R[i], U[i], an.T[i]); mtx.copy(bas).setPosition(pts[i].x + U[i].x * -0.08, pts[i].y + U[i].y * -0.08, pts[i].z + U[i].z * -0.08); sl.setMatrixAt(k, mtx); }
  G.add(sl);
  // 지지대
  const sup = []; const sstep = Math.max(1, Math.round(3.2 / an.ds));
  for (let i = 0; i < n; i += sstep) { const gy = groundAt(pts[i].x / TS, pts[i].z / TS, true); const h = pts[i].y - 0.35 - gy; if (h > 0.5) sup.push([pts[i].x, gy, pts[i].z, h]); }
  const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.13, 1, 6), mat(0xcfc7b4), Math.max(1, sup.length));
  pm.castShadow = true;
  sup.forEach((s, k) => { mtx.makeScale(1, s[3], 1).setPosition(s[0], s[1] + s[3] / 2, s[2]); pm.setMatrixAt(k, mtx); });
  pm.count = sup.length; G.add(pm);
  return G;
}

export function buildTrain(color) {
  const T = new THREE.Group(); const cars = [];
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Group();
    const bodyColor = i === 0 ? 0xfaf3df : color;
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 1.5), mat(bodyColor)); b.position.y = 0.28; b.castShadow = true; c.add(b);
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.45, 0.25), mat(0x2b2f36)); s.position.set(0, 0.7, -0.5); c.add(s);
    const s2 = s.clone(); s2.position.z = 0.15; c.add(s2);
    if (i === 0) { const nose = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.3, 0.4), mat(color)); nose.position.set(0, 0.2, 0.9); c.add(nose); }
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
