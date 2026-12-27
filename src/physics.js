// 간단한 실시간 물리: 트랙 위 구슬/튜브(중력·구름·원심력·충돌), 아레나 안의 원형 물체 충돌(범퍼카·파도 풀)
const G = 9.8;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- 트랙(나선 곡선) 위의 공 ----
export class BallTrack {
  constructor(curve, o) {
    this.curve = curve; this.len = curve.getLength();
    this.R = o.R; this.halfW = o.halfW; this.drag = o.drag ?? 0.006; this.k = o.k ?? 0.7;
    this.count = o.count; this.stagger = o.stagger ?? 4; this.gap = o.gap ?? 2 * o.r + 0.4; this.vary = o.vary ?? 0.15;
    const n = Math.max(60, Math.round(this.len / 2)); this.n = n; this.slope = new Float32Array(n + 1);
    let prev = curve.getPointAt(0);
    for (let i = 1; i <= n; i++) { const p = curve.getPointAt(i / n); const ds = p.distanceTo(prev) || 1e-3; this.slope[i - 1] = (prev.y - p.y) / ds; prev = p; }
    this.slope[n] = this.slope[n - 1];
    this.balls = Array.from({ length: this.count }, (_, i) => ({ i, r: o.r, m: 1 + Math.random() * 0.8, kk: this.k * (1 + (Math.random() - 0.5) * this.vary * 2) }));
    this.reset();
  }
  reset() {
    this.balls.forEach((b, i) => {
      b.s = (this.count - 1 - i) * this.gap; b.v = 0; b.l = 0; b.vl = 0; b.state = 'wait'; b.delay = i * this.stagger; b.roll = 0; b.wait = 0;
    });
    this.idle = true;
  }
  sinTheta(s) { const i = clamp(Math.floor(s / this.len * this.n), 0, this.n); const sl = this.slope[i]; return sl / Math.sqrt(1 + sl * sl); }
  step(dt, run) {
    if (!run) { if (!this.idle) this.reset(); return; }
    this.idle = false;
    dt = Math.min(dt, 0.3); const sub = Math.min(14, Math.max(1, Math.ceil(dt / 0.02))); const h = dt / sub;
    for (let q = 0; q < sub; q++) {
      for (const b of this.balls) {
        if (b.state === 'wait') { b.delay -= h; if (b.delay <= 0) { b.state = 'go'; b.l = (Math.random() - 0.5) * 0.3; } continue; }
        if (b.state === 'done') { b.wait -= h; if (b.wait <= 0) { b.s = 0; b.v = 0; b.l = 0; b.vl = 0; b.state = 'go'; b.roll = 0; } continue; }
        const sin = this.sinTheta(b.s);
        const a = G * sin * b.kk - this.drag * b.v * b.v - 0.15;
        b.v = Math.max(0, b.v + a * h); b.s += b.v * h;
        const cos2 = 1 - sin * sin;
        b.vl += (b.v * b.v * cos2 / this.R) * h; b.vl -= b.vl * 1.4 * h; b.l += b.vl * h;
        const lim = Math.max(0.01, this.halfW - b.r);
        if (b.l > lim) { b.l = lim; if (b.vl > 0) b.vl = -b.vl * 0.45; }
        if (b.l < -lim) { b.l = -lim; if (b.vl < 0) b.vl = -b.vl * 0.45; }
        b.roll += b.v * h / b.r;
        if (b.s >= this.len) { b.s = this.len; b.state = 'done'; b.wait = 2.5; b.v = 0; }
      }
      // 충돌 (같은 트랙의 공끼리, 탄성 0.6)
      for (let i = 0; i < this.balls.length; i++) for (let j = i + 1; j < this.balls.length; j++) {
        const A = this.balls[i], B = this.balls[j]; if (A.state !== 'go' || B.state !== 'go') continue;
        const ds = B.s - A.s, dl = B.l - A.l, d = Math.hypot(ds, dl), md = A.r + B.r;
        if (d >= md || d < 1e-5) continue;
        const nx = ds / d, ny = dl / d, ov = md - d;
        A.s -= nx * ov * 0.5; A.l -= ny * ov * 0.5; B.s += nx * ov * 0.5; B.l += ny * ov * 0.5;
        const vn = (B.v - A.v) * nx + (B.vl - A.vl) * ny;
        if (vn < 0) { const j2 = -(1.6) * vn / (1 / A.m + 1 / B.m); A.v -= j2 / A.m * nx; A.vl -= j2 / A.m * ny; B.v += j2 / B.m * nx; B.vl += j2 / B.m * ny; A.bump = B.bump = 1; }
      }
    }
  }
}

// ---- 평면 아레나 안의 원형 물체(범퍼카, 파도 풀 부유물) ----
export class Arena {
  constructor(half, bodies, o = {}) {
    this.half = half; this.bodies = bodies; this.thrust = o.thrust ?? 3; this.damp = o.damp ?? 0.8; this.wallE = o.wallE ?? 0.7; this.e = o.e ?? 0.85; this.maxV = o.maxV ?? 3.4;
    for (const b of bodies) { b.vx ??= 0; b.vz ??= 0; b.h ??= Math.random() * 6.28; b.tt = Math.random() * 2; b.tgt = b.h; b.m ??= 1; }
  }
  step(dt, force, drive = true) {
    dt = Math.min(dt, 0.3); const sub = Math.min(12, Math.max(1, Math.ceil(dt / 0.02))); const h = dt / sub; const L = this.half;
    for (let q = 0; q < sub; q++) {
      for (const b of this.bodies) {
        if (drive && b.drive !== false) {
          b.tt -= h; if (b.tt <= 0) { b.tgt = Math.random() * 6.28; b.tt = 0.8 + Math.random() * 2.2; }
          let dh = b.tgt - b.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); b.h += clamp(dh, -2.4 * h, 2.4 * h);
          b.vx += Math.cos(b.h) * this.thrust * h; b.vz += Math.sin(b.h) * this.thrust * h;
        }
        if (force) { const f = force(b); b.vx += f[0] * h / b.m; b.vz += f[1] * h / b.m; }
        const sp = Math.hypot(b.vx, b.vz); if (sp > this.maxV) { b.vx *= this.maxV / sp; b.vz *= this.maxV / sp; }
        b.vx -= b.vx * this.damp * h; b.vz -= b.vz * this.damp * h;
        b.x += b.vx * h; b.z += b.vz * h;
        const lim = L - b.r;
        if (b.x > lim) { b.x = lim; if (b.vx > 0) { b.vx = -b.vx * this.wallE; b.tgt = Math.PI - b.h; } }
        if (b.x < -lim) { b.x = -lim; if (b.vx < 0) { b.vx = -b.vx * this.wallE; b.tgt = Math.PI - b.h; } }
        if (b.z > lim) { b.z = lim; if (b.vz > 0) { b.vz = -b.vz * this.wallE; b.tgt = -b.h; } }
        if (b.z < -lim) { b.z = -lim; if (b.vz < 0) { b.vz = -b.vz * this.wallE; b.tgt = -b.h; } }
      }
      const bs = this.bodies;
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const A = bs[i], B = bs[j]; const dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), md = A.r + B.r;
        if (d >= md || d < 1e-5) continue;
        const nx = dx / d, nz = dz / d, ov = md - d, tm = A.m + B.m;
        A.x -= nx * ov * (B.m / tm); A.z -= nz * ov * (B.m / tm); B.x += nx * ov * (A.m / tm); B.z += nz * ov * (A.m / tm);
        const vn = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
        if (vn < 0) { const j2 = -(1 + this.e) * vn / (1 / A.m + 1 / B.m); A.vx -= j2 / A.m * nx; A.vz -= j2 / A.m * nz; B.vx += j2 / B.m * nx; B.vz += j2 / B.m * nz; A.tgt = Math.atan2(-nz, -nx); B.tgt = Math.atan2(nz, nx); }
      }
    }
  }
}
