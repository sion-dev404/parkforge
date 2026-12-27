import * as THREE from 'three';
import { N, TS, HU, MAXH, CAT, DAY_SEC, PATH_COST, STAFF, COASTER_STATION_COST, COASTER_NODE_COST, COASTER_COLORS, SAVE_VERSION } from './data.js';
import { buildModel, mat } from './models.js';
import { analyze, buildTrackMesh, buildTrain, placeCar, arcAtTime, nodeVec } from './coaster.js';
import { t } from './i18n.js';
import { buildBackdrop } from './scenery.js';
import { Sky, Post } from './fx.js';

const ci = (x, z) => z * (N + 1) + x;            // 모서리 인덱스
const ti = (x, z) => z * N + x;                  // 타일 인덱스
const inMap = (x, z) => x >= 0 && z >= 0 && x < N && z < N;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = THREE.MathUtils.clamp;
const MAX_GUESTS = 6000;
const TOUCH_PASSIVE = ['select', 'place', 'coaster', 'bulldoze'];
const PSTYLE = [null, [0.97, 0.92, 0.82], [0.95, 0.97, 1.0], [1.0, 0.62, 0.5], [0.8, 0.58, 0.34], [0.72, 0.92, 0.9]];

export class Game {
  constructor(canvas, cb) {
    this.cb = cb; this.canvas = canvas;
    this.opt = { shadows: true, quality: 'high' };
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.scene.background = new THREE.Color(0x9fd3f0);
    this.scene.fog = new THREE.Fog(0x9fd3f0, 300, 2200);
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 4000);
    this.cam = { x: N, z: N * 0.7, yaw: 0.6, pitch: 0.75, dist: 60 };
    this.sky = new Sky(this.scene); this.post = new Post(this.renderer, this.scene, this.camera);
    this._sunDir = new THREE.Vector3(); this._top = new THREE.Color(); this._skyC = new THREE.Color();
    this.hemi = new THREE.HemisphereLight(0xdff1ff, 0x6c8a55, 0.9); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -50; sc.right = 50; sc.top = 50; sc.bottom = -50; sc.near = 1; sc.far = 220;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    this.objGroup = new THREE.Group(); this.scene.add(this.objGroup);
    this.coasterGroup = new THREE.Group(); this.scene.add(this.coasterGroup);
    this.ghostGroup = new THREE.Group(); this.scene.add(this.ghostGroup);
    this.keys = {};
    this.tool = null;
    this.rot = 0;
    this.brush = 1; this.placeH = 120; this.maxGuests = 1500; this.flyers = []; this.pathStyle = 1; this.pathWidth = 1; this.lastPathTile = null; this.bargainAll = false;
    this.time = 0;
    this.objs = new Map();
    this.initTerrain(); buildBackdrop(this.scene);
    this.initGuests();
    this.initOverlay();
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f })); this.marker.rotation.x = Math.PI; this.marker.visible = false; this.scene.add(this.marker);
    this.initFx();
    this.playMode = false; this.player = null; this.joy = { x: 0, y: 0, run: false }; this.camFocusY = null; this.camY = null; this.nearby = null; this.promptKey = '';
    this.bindInput();
    this.bfsPrev = new Int32Array(N * N); this.bfsSeen = new Int32Array(N * N); this.bfsStamp = 0; this.bfsQ = new Int32Array(N * N);
    this.newGame({ mode: 'sandbox', name: '' }, true);
    this.running = false;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  // ---------- 초기화 / 상태 ----------
  newGame(o, silent) {
    if (this.playMode) { this.playMode = false; this.player = null; this.marker.visible = false; this.camFocusY = null; this.camY = null; this.cb.play?.(false); }
    for (const ob of [...this.objs.values()]) this.disposeObj(ob);
    this.objs = new Map(); this.nextId = 1;
    this.occ = new Int32Array(N * N);
    this.path = new Uint8Array(N * N);
    this.heights = new Uint8Array((N + 1) * (N + 1));
    this.guests = []; this.walkers = []; this.flyers = [];
    this.mode = o.mode || 'career';
    this.parkName = o.name || t('park.default');
    this.cash = this.mode === 'sandbox' ? 0 : (o.startCash ?? 30000);
    this.day = 1; this.tod = 0.1; this.speed = 1;
    this.ticket = 8; this.staff = { jan: 0, mech: 0 };
    this.stats = { income: 0, expense: 0, dayIncome: 0, dayExpense: 0, totalGuests: 0, rating: 40, happy: 60, clean: 100, appeal: 0, mood: 60, bestFlight: 0 };
    this.litter = 0; this.goalDone = {}; this.mechTimer = 0; this.sec = 0;
    this.spawnMult = o.spawnMult ?? 1;
    this.selected = null; this.cs = null; this.csLine.visible = false; this.csPts.clear(); this.setTool(null);
    this.genTerrain();
    this.refreshTerrain();
    const gx = Math.floor(N / 2) - 1;
    this.addObject('gate', gx, 0, 0, null, true);
    for (let z = 1; z <= 6; z++) this.setPath(Math.floor(N / 2), z, 1);
    this.rebuildPathMesh(); this.recomputeAccess();
    this.gateTile = ti(Math.floor(N / 2), 1);
    this.cam = { x: N, z: N * 0.5, yaw: 0.6, pitch: 0.75, dist: 55 };
    this.changed();
    if (!silent) this.cb.hud?.();
  }
  genTerrain() {
    const base = 4;
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const n = Math.sin(x * 0.18) * Math.cos(z * 0.15) * 1.6 + Math.sin(x * 0.07 + z * 0.09) * 1.8;
      let h = base + Math.round(n);
      if (z < 9) h = base + Math.round(n * (z / 9));
      this.heights[ci(x, z)] = clamp(h, 0, MAXH);
    }
  }
  changed() { this.dirty = true; }
  money() { return this.mode === 'sandbox' ? Infinity : this.cash; }
  spend(a) {
    if (this.mode === 'sandbox') return true;
    if (this.cash < a) return false;
    this.cash -= a; this.stats.expense += a; this.stats.dayExpense += a; return true;
  }
  earn(a) { this.stats.income += a; this.stats.dayIncome += a; if (this.mode !== 'sandbox') this.cash += a; }

  // ---------- 지형 ----------
  initTerrain() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array((N + 1) * (N + 1) * 3), col = new Float32Array((N + 1) * (N + 1) * 3);
    const idx = [];
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const a = ci(x, z), b = ci(x + 1, z), c = ci(x, z + 1), d = ci(x + 1, z + 1); idx.push(a, c, b, b, c, d); }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(idx);
    this.terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
    this.terrain.receiveShadow = true; this.scene.add(this.terrain);
    const big = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x6aa957, roughness: 1 }));
    big.rotation.x = -Math.PI / 2; big.position.set(N, -0.6, N); big.receiveShadow = true; this.scene.add(big);
    const sk = new THREE.Mesh(new THREE.BoxGeometry(N * TS + 0.4, 0.8, N * TS + 0.4), new THREE.MeshStandardMaterial({ color: 0x7a5b3a, roughness: 1 }));
    sk.position.set(N, -0.45, N); this.scene.add(sk);
    this.pathMesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
    this.pathMesh.receiveShadow = true; this.scene.add(this.pathMesh);
  }
  refreshTerrain() {
    const pos = this.terrain.geometry.attributes.position, col = this.terrain.geometry.attributes.color;
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const i = ci(x, z), h = this.heights[i];
      pos.setXYZ(i, x * TS, h * HU, z * TS);
      const hash = (Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      const v = 0.92 + Math.abs(hash) * 0.16 + (h - 4) * 0.012;
      col.setXYZ(i, 0.36 * v, 0.72 * v, 0.24 * v);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    this.terrain.geometry.computeVertexNormals(); this.terrain.geometry.computeBoundingSphere(); this.terrain.geometry.computeBoundingBox();
  }
  hAtCorner(x, z) { return this.heights[ci(clamp(x, 0, N), clamp(z, 0, N))] * HU; }
  heightAt(wx, wz) {
    const fx = clamp(wx / TS, 0, N - 0.001), fz = clamp(wz / TS, 0, N - 0.001);
    const x = Math.floor(fx), z = Math.floor(fz), u = fx - x, v = fz - z;
    const h00 = this.hAtCorner(x, z), h10 = this.hAtCorner(x + 1, z), h01 = this.hAtCorner(x, z + 1), h11 = this.hAtCorner(x + 1, z + 1);
    return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
  }
  groundAt(fx, fz) { return this.heightAt(fx * TS, fz * TS); }
  rebuildPathMesh() {
    const pos = [], col = [], idx = []; let k = 0;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      if (!this.path[ti(x, z)]) continue;
      const y = (cx, cz) => this.hAtCorner(cx, cz) + 0.07;
      const c = ((x + z) & 1) ? 0.86 : 0.8;
      pos.push(x * TS, y(x, z), z * TS, (x + 1) * TS, y(x + 1, z), z * TS, x * TS, y(x, z + 1), (z + 1) * TS, (x + 1) * TS, y(x + 1, z + 1), (z + 1) * TS);
      const ps = PSTYLE[this.path[ti(x, z)]] || PSTYLE[1];
      for (let q = 0; q < 4; q++) col.push(c * ps[0], c * ps[1], c * ps[2]);
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); k += 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.pathMesh.geometry.dispose(); this.pathMesh.geometry = g;
  }
  setPath(x, z, v) { this.path[ti(x, z)] = v; }

  // ---------- 오브젝트 ----------
  footprint(type, x, z, r) {
    const c = CAT[type]; const sw = r % 2 ? c.d : c.w, sd = r % 2 ? c.w : c.d;
    return { x, z, w: sw, d: sd };
  }
  accessOf(type, f, r) {
    if (type === 'gate' || CAT[type].k === 'scenery') return [];
    let ax, az;
    if (r === 0) { ax = f.x + Math.floor(f.w / 2); az = f.z + f.d; }
    else if (r === 1) { ax = f.x + f.w; az = f.z + Math.floor(f.d / 2); }
    else if (r === 2) { ax = f.x + Math.floor(f.w / 2); az = f.z - 1; }
    else { ax = f.x - 1; az = f.z + Math.floor(f.d / 2); }
    return [[ax, az]];
  }
  canPlace(type, x, z, r) {
    const f = this.footprint(type, x, z, r);
    for (let dz = 0; dz < f.d; dz++) for (let dx = 0; dx < f.w; dx++) {
      const tx = x + dx, tz = z + dz;
      if (!inMap(tx, tz) || this.occ[ti(tx, tz)] || this.path[ti(tx, tz)]) return false;
    }
    return true;
  }
  levelFootprint(f) {
    let s = 0, c = 0;
    for (let z = f.z; z <= f.z + f.d; z++) for (let x = f.x; x <= f.x + f.w; x++) { s += this.heights[ci(x, z)]; c++; }
    const L = Math.round(s / c);
    for (let z = f.z; z <= f.z + f.d; z++) for (let x = f.x; x <= f.x + f.w; x++) this.heights[ci(x, z)] = L;
    return L;
  }
  addObject(type, x, z, r, extra, free) {
    const c = CAT[type]; const f = this.footprint(type, x, z, r);
    if (!this.canPlace(type, x, z, r)) return null;
    const hgt = c.hgt ? clamp(Math.round(extra?.height ?? c.defH), 10, 1000) : 0;
    const cost = c.cost + (c.perM || 0) * hgt;
    if (!free && !this.spend(cost)) return null;
    const st = this.rideStats(type, hgt);
    const L = this.levelFootprint(f);
    this.refreshTerrain(); this.rebuildPathMesh();
    const model = buildModel(type, { height: hgt });
    const o = { id: this.nextId++, type, kind: c.k, x, z, r, f, price: extra?.price ?? c.price ?? 0, open: true,
      queue: [], riding: [], state: 'idle', timer: 0, runT: 0, broken: false, fix: 0, rel: 100, riders: 0, revenue: 0, visits: 0, cost, hgt, bargain: !!c.bargain, launch: extra?.launch || (c.launcher ? { mode: 'sweep', yaw: 0, power: 70, pitch: 45 } : null), access: [], model,
      cap: st.cap, dur: st.dur, exc: st.exc, int: st.int, nau: st.nau };
    model.group.position.set((f.x + f.w / 2) * TS, L * HU, (f.z + f.d / 2) * TS);
    model.group.rotation.y = r * Math.PI / 2;
    model.group.userData.id = o.id;
    this.objGroup.add(model.group);
    for (let dz = 0; dz < f.d; dz++) for (let dx = 0; dx < f.w; dx++) this.occ[ti(x + dx, z + dz)] = o.id;
    if (type === 'lamp') o.lamp = model.group.userData.lamp;
    this.objs.set(o.id, o);
    this.recomputeAccess(); this.changed();
    return o;
  }
  paintPath(hx, hz, drag) {
    const w = this.pathWidth, lo = -Math.floor((w - 1) / 2), hi = Math.floor(w / 2); const line = []; const last = drag ? this.lastPathTile : null;
    if (last) { let x0 = last[0], z0 = last[1]; const dx = Math.abs(hx - x0), dz = Math.abs(hz - z0), sx = x0 < hx ? 1 : -1, sz = z0 < hz ? 1 : -1; let err = dx - dz;
      for (let guard = 0; guard < 400; guard++) { line.push([x0, z0]); if (x0 === hx && z0 === hz) break; const e2 = 2 * err; if (e2 > -dz) { err -= dz; x0 += sx; } if (e2 < dx) { err += dx; z0 += sz; } } }
    else line.push([hx, hz]);
    this.lastPathTile = [hx, hz];
    let n = 0, broke = false;
    for (const [cx, cz] of line) for (let dz = lo; dz <= hi && !broke; dz++) for (let dx = lo; dx <= hi; dx++) {
      const x = cx + dx, z = cz + dz; if (!inMap(x, z) || this.occ[ti(x, z)]) continue;
      const cur = this.path[ti(x, z)]; if (cur === this.pathStyle) continue;
      if (!this.spend(cur ? 4 : PATH_COST)) { broke = true; break; }
      this.setPath(x, z, this.pathStyle); n++;
    }
    if (broke) this.cb.toast?.(t('build.nomoney'));
    if (n) { this.rebuildPathMesh(); this.recomputeAccess(); this.changed(); if (!drag) this.cb.sfx?.('build'); }
  }
  gateReach() {
    const seen = new Uint8Array(N * N), q = [this.gateTile]; seen[this.gateTile] = 1;
    for (let h = 0; h < q.length; h++) { const cur = q[h]; for (const nb of this.neighbors(cur % N, (cur / N) | 0)) if (!seen[nb]) { seen[nb] = 1; q.push(nb); } }
    return seen;
  }
  // 한 시설의 입구를 정문과 이어진 길에 연결. 성공하면 깐 칸 수, 필요 없으면 0, 불가능하면 -1
  connectOne(o) {
    const reach = this.gateReach();
    if (o.access.some((a) => reach[a])) return 0;
    let starts = [];
    if (o.type === 'coaster') { const [sx, sz] = o.nodes[0]; for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) starts.push([sx + dx, sz + dz]); }
    else { const [a] = this.accessOf(o.type, o.f, o.r); if (a) starts.push(a); }
    starts = starts.filter(([x, z]) => inMap(x, z) && !this.occ[ti(x, z)]);
    if (!starts.length && o.type !== 'coaster') {
      const sq = o.f.w === o.f.d;
      for (const dr of [2, 1, 3]) {
        if (!sq && dr % 2) continue; const rr = (o.r + dr) % 4; const [a2] = this.accessOf(o.type, o.f, rr);
        if (a2 && inMap(a2[0], a2[1]) && !this.occ[ti(a2[0], a2[1])]) { o.r = rr; if (o.model) o.model.group.rotation.y = rr * Math.PI / 2; starts = [a2]; this.changed(); break; }
      }
    }
    if (!starts.length) return -1;
    const prev = new Int32Array(N * N).fill(-2); const q = [];
    for (const [x, z] of starts) { prev[ti(x, z)] = -1; q.push(ti(x, z)); }
    let goal = -1;
    for (let h = 0; h < q.length; h++) {
      const cur = q[h];
      if (reach[cur]) { goal = cur; break; }
      const cx = cur % N, cz = (cur / N) | 0;
      for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const x = cx + dx, z = cz + dz; if (!inMap(x, z)) continue; const k = ti(x, z); if (prev[k] !== -2 || this.occ[k]) continue; prev[k] = cur; q.push(k); }
    }
    if (goal < 0) return -1;
    const need = []; for (let c = goal; c !== -1; c = prev[c]) if (!this.path[c]) need.push(c);
    if (!this.spend(need.length * PATH_COST)) return -2;
    for (const k of need) this.setPath(k % N, (k / N) | 0, this.pathStyle);
    this.rebuildPathMesh(); this.recomputeAccess(); this.changed();
    return need.length;
  }
  unconnected() {
    const reach = this.gateReach(); let n = 0;
    for (const o of this.objs.values()) if ((o.kind === 'ride' || o.kind === 'shop') && !o.access.some((a) => reach[a])) n++;
    return n;
  }
  autoConnect() {
    let linked = 0, tiles = 0, skipped = 0, broke = false;
    for (const o of [...this.objs.values()]) {
      if (o.kind !== 'ride' && o.kind !== 'shop') continue;
      const r = this.connectOne(o);
      if (r > 0) { linked++; tiles += r; } else if (r === -1) skipped++; else if (r === -2) { broke = true; break; }
    }
    if (tiles) this.cb.sfx?.('build');
    if (broke) this.cb.toast?.(t('build.nomoney'));
    this.cb.toast?.(linked ? t('toast.autopath', { n: linked }) : t('toast.autopath0'));
    this.cb.hud?.();
    return { linked, tiles, skipped };
  }
  // ---------- 직접하기: 만든 사람이 손님이 되어 공원을 체험 ----------
  enterPlay() {
    if (this.playMode) return;
    const gt = this.gateTile, tx = gt % N, tz = (gt / N) | 0;
    this.player = { isPlayer: true, x: (tx + 0.5) * TS, z: (tz + 0.5) * TS, tx, tz, ntx: -1, face: 0, bob: 0, moving: false, state: 'player',
      hunger: 90, thirst: 90, toilet: 95, happy: clamp(this.stats.mood ?? 60, 40, 100), money: this.mode === 'sandbox' ? Infinity : 300, tol: 7, fav: 5, sick: 0, wait: 0, rides: 0,
      shirt: 0xff3b6b, skin: 0xf1c9a5, pants: 0x23527a, hair: 0x2a1d14 };
    this.playMode = true; this.setTool(null); this.selected = null; this.cb.select?.(null); this.clearGhost();
    this.cam.dist = 9; this.cam.pitch = 0.5; this.cam.x = this.player.x; this.cam.z = this.player.z; this.camY = null;
    if (this.speed === 0) this.speed = 1;
    this.cb.play?.(true);
  }
  exitPlay() {
    if (!this.playMode) return; const p = this.player;
    if (p.qobj) { const i = p.qobj.queue.indexOf(p); if (i >= 0) p.qobj.queue.splice(i, 1); }
    for (const o of this.objs.values()) { const i = o.riding.indexOf(p); if (i >= 0) o.riding.splice(i, 1); }
    this.flyers = this.flyers.filter((f) => f.g !== p);
    this.playMode = false; this.player = null; this.marker.visible = false; this.camFocusY = null; this.camY = null; this.nearby = null; this.promptKey = '';
    this.cam.dist = 55; this.cam.pitch = 0.75; this.joy.x = this.joy.y = 0; this.joy.run = false;
    this.setTool({ type: 'select' }); this.cb.prompt?.(null); this.cb.play?.(false);
  }
  tickPlayer(dt) {
    const p = this.player;
    p.hunger = Math.max(0, p.hunger - dt * 0.15); p.thirst = Math.max(0, p.thirst - dt * 0.22); p.toilet = Math.max(0, p.toilet - dt * 0.1);
    let dh = 0; if (p.hunger < 18) dh -= 0.14; if (p.thirst < 18) dh -= 0.18; if (p.toilet < 15) dh -= 0.2;
    if (dh === 0) dh = clamp((this.stats.mood - p.happy) * 0.05, -0.3, 1.0);
    p.happy = clamp(p.happy + dh * dt, 0, 100); if (p.sick > 0) p.sick -= dt;
  }
  blockedAt(x, z) { const tx = Math.floor(x / TS), tz = Math.floor(z / TS); return !inMap(tx, tz) || this.occ[ti(tx, tz)] > 0; }
  movePlayer(p, dx, dz) {
    const nx = p.x + dx, nz = p.z + dz, r = 0.28;
    if (this.blockedAt(nx - r, nz - r) || this.blockedAt(nx + r, nz - r) || this.blockedAt(nx - r, nz + r) || this.blockedAt(nx + r, nz + r)) return;
    p.x = nx; p.z = nz;
  }
  updatePlayer(dt) {
    const p = this.player; if (!p) return; const cd = this.cam; let useY = null;
    if (p.state === 'player') {
      const k = this.keys; let ix = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0), iz = (k.s || k.arrowdown ? 1 : 0) - (k.w || k.arrowup ? 1 : 0);
      ix += this.joy.x; iz += this.joy.y; const len = Math.hypot(ix, iz); if (len > 1) { ix /= len; iz /= len; }
      const run = k.shift || this.joy.run, sp = run ? 7.5 : 4.4, c = Math.cos(cd.yaw), s = Math.sin(cd.yaw);
      const dx = (ix * c + iz * s) * sp * dt, dz = (-ix * s + iz * c) * sp * dt;
      if (dx || dz) { this.movePlayer(p, dx, 0); this.movePlayer(p, 0, dz); p.face = Math.atan2(dx, dz); p.bob += dt * (run ? 14 : 10); p.moving = true; } else p.moving = false;
      cd.x += (p.x - cd.x) * Math.min(1, dt * 8); cd.z += (p.z - cd.z) * Math.min(1, dt * 8);
      this.updateNearby();
    } else if (p.state === 'queue') {
      p.moving = false; p.wait += dt; cd.x += (p.x - cd.x) * Math.min(1, dt * 8); cd.z += (p.z - cd.z) * Math.min(1, dt * 8);
      if (p.wait > 150) this.leaveQueue(p);
      this.setPrompt({ mode: 'cancel', o: p.qobj });
    } else if (p.state === 'riding') {
      const f = this.rideFocus(p.ride); if (f) { cd.x += (f.x - cd.x) * Math.min(1, dt * 6); cd.z += (f.z - cd.z) * Math.min(1, dt * 6); useY = f.y; }
      this.setPrompt(null);
    } else if (p.state === 'fly') {
      const f = this.flyers.find((x) => x.g === p); if (f) { cd.x = f.x; cd.z = f.z; useY = f.y; } this.setPrompt(null);
    }
    if (useY === null) { this.camY = null; this.camFocusY = null; } else { this.camY = this.camY === null ? useY : this.camY + (useY - this.camY) * Math.min(1, dt * 6); this.camFocusY = this.camY; }
  }
  updateNearby() {
    const p = this.player; let best = null, bd = 1.8, bt = -1;
    for (const o of this.objs.values()) {
      if (o.kind !== 'ride' && o.kind !== 'shop') continue;
      for (const a of o.access) { const d = Math.hypot(((a % N) + 0.5) * TS - p.x, (((a / N) | 0) + 0.5) * TS - p.z); if (d < bd) { bd = d; best = o; bt = a; } }
    }
    this.nearby = best; this.nearbyTile = bt;
    this.setPrompt(best ? { mode: best.kind, o: best } : null);
  }
  setPrompt(info) {
    const key = info ? info.mode + ':' + (info.o ? info.o.id + ':' + info.o.price : '') : '';
    if (key === this.promptKey) return; this.promptKey = key; this.cb.prompt?.(info);
  }
  leaveQueue(p) { if (p.qobj) { const i = p.qobj.queue.indexOf(p); if (i >= 0) p.qobj.queue.splice(i, 1); } p.qobj = null; p.state = 'player'; p.wait = 0; }
  playerInteract() {
    const p = this.player; if (!p) return;
    if (p.state === 'queue') { this.leaveQueue(p); return; }
    if (p.state !== 'player' || !this.nearby) return;
    const o = this.nearby;
    if (o.kind === 'ride') {
      if (!o.open || o.broken) { this.cb.toast?.(t('play.closed')); return; }
      if (o.queue.length >= o.cap * 2.5) { this.cb.toast?.(t('play.full')); return; }
      const need = (o.bargain || this.bargainAll) ? Math.min(o.price, 5) : o.price;
      if (p.money < need) { this.cb.toast?.(t('play.nomoney')); this.cb.sfx?.('bad'); return; }
      const a = this.nearbyTile; p.x = ((a % N) + 0.5) * TS; p.z = (((a / N) | 0) + 0.5) * TS; p.tx = a % N; p.tz = (a / N) | 0;
      p.state = 'queue'; p.wait = 0; p.qobj = o; o.queue.push(p); this.cb.sfx?.('tick');
    } else if (o.kind === 'shop') {
      if (p.money < o.price) { this.cb.toast?.(t('play.nomoney')); this.cb.sfx?.('bad'); return; }
      p.money -= o.price; this.earn(o.price); o.revenue += o.price; o.visits++;
      const gv = CAT[o.type].give;
      if (gv.hunger) p.hunger = Math.min(100, p.hunger + gv.hunger); if (gv.thirst) p.thirst = Math.min(100, p.thirst + gv.thirst);
      if (gv.toilet) p.toilet = 100; if (gv.happy) p.happy = Math.min(100, p.happy + gv.happy);
      this.cb.toast?.(t('play.bought', { n: t('n.' + o.type) })); this.cb.sfx?.('ok');
    }
  }
  rideFocus(o) {
    if (!o) return null;
    if (o.type === 'coaster' && o.train) { const c = o.train.cars[0].position; return { x: c.x, y: c.y + 1, z: c.z }; }
    if (o.model?.focus) { const f = o.model.focus(); if (f) return f; }
    if (o.model) { const p = o.model.group.position; return { x: p.x, y: p.y + ((o.hgt || 0) > 0 ? Math.min(o.hgt * 0.5, 40) : 3), z: p.z }; }
    return null;
  }
  // ---------- 발사·비행·착수 물리 ----------
  aimYaw(o) { const L = o.launch; return L.mode === 'sweep' ? (this.time * 0.6 + o.id * 1.7) : L.yaw * Math.PI / 180; }
  simRange(v, pitch, h0) {
    let x = 0, y = h0, vx = Math.cos(pitch) * v, vy = Math.sin(pitch) * v; const dt = 0.02;
    for (let i = 0; i < 3000; i++) { vy = Math.max(-45, vy - 9.8 * dt); vx *= Math.exp(-0.12 * dt); x += vx * dt; y += vy * dt; if (y <= 0.5) break; }
    return x;
  }
  aimRange(o) {
    const L = o.launch, cn = CAT[o.type].launcher === 'cannon'; const pitch = (cn ? L.pitch : Math.min(L.pitch, 35)) * Math.PI / 180;
    const sp = (cn ? 6 : 4) + L.power * 0.24 * (cn ? 1 : 0.8); const h0 = cn ? 5.3 : (o.hgt || 0) + 1.5;
    return this.simRange(sp, pitch, h0) + (cn ? Math.cos(pitch) * 4.3 : 0);
  }
  launchGuest(o, g) {
    const c = CAT[o.type]; const L = o.launch || { mode: 'sweep', yaw: 0, power: 60, pitch: 40 }; const cn = c.launcher === 'cannon';
    const p = o.model.group.position; let ox = p.x, oy = p.y + (o.hgt || 0) + 1.5, oz = p.z, vx, vy, vz;
    if (c.trampoline) { oy = p.y + 1.4; vx = (Math.random() - 0.5) * 3; vz = (Math.random() - 0.5) * 3; vy = 11 + Math.random() * 5; }
    else {
      const yaw = this.aimYaw(o) + (Math.random() - 0.5) * 0.34, pitch = (cn ? L.pitch : Math.min(L.pitch, 35)) * Math.PI / 180 + (Math.random() - 0.5) * 0.04;
      const sp = ((cn ? 6 : 4) + L.power * 0.24 * (cn ? 1 : 0.8)) * (1 + (Math.random() - 0.5) * 0.26);
      if (cn && o.model.muzzle) { const m = o.model.muzzle(); ox = m.x; oy = m.y; oz = m.z; }
      vx = Math.sin(yaw) * Math.cos(pitch) * sp; vz = Math.cos(yaw) * Math.cos(pitch) * sp; vy = Math.sin(pitch) * sp;
      if (cn) o.recoil = 1;
    }
    g.state = 'fly'; g.goal = null; g.path = []; g.ntx = -1; g.hide = false;
    this.flyers.push({ g, x: ox, y: oy, z: oz, x0: ox, z0: oz, vx, vy, vz, rx: 0, ry: Math.atan2(vx, vz), rz: 0, wx: (Math.random() - 0.5) * 9, wz: (Math.random() - 0.5) * 9, b: 0 });
    if (!cn && !c.trampoline && this.time - (this.lastFlingToast || -99) > 8) { this.lastFlingToast = this.time; this.cb.toast?.(t('toast.fling')); }
    if (cn) { this.cb.sfx?.('del'); this.spawnSplash(ox, oy, oz, 6, 0.4); }
  }
  updateFlyers(dt) {
    const L = N * TS - 1;
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.vy = Math.max(-45, f.vy - 9.8 * dt); const drag = Math.exp(-0.12 * dt); f.vx *= drag; f.vz *= drag;
      f.x = clamp(f.x + f.vx * dt, 1, L); f.z = clamp(f.z + f.vz * dt, 1, L); f.y += f.vy * dt;
      f.rx += f.wx * dt; f.rz += f.wz * dt;
      const tx = Math.floor(f.x / TS), tz = Math.floor(f.z / TS); const oid = inMap(tx, tz) ? this.occ[ti(tx, tz)] : 0; const ob = oid ? this.objs.get(oid) : null;
      const lake = ob && ob.type === 'lake', wet = ob && (lake || ob.type === 'wavepool' || ob.type === 'splash'), tramp = ob && ob.type === 'trampoline';
      const gy = this.heightAt(f.x, f.z) + (wet ? 0.5 : tramp ? 0.9 : 0.15);
      if (f.y > gy) continue;
      f.y = gy;
      if (tramp && f.b < 14) { f.vy = Math.max(7, -f.vy * 0.96); f.vx *= 0.7; f.vz *= 0.7; f.wx = (Math.random() - 0.5) * 10; f.wz = (Math.random() - 0.5) * 10; f.b++; continue; }
      if (wet) { this.spawnSplash(f.x, gy, f.z, lake ? 28 : 14, lake ? 1.2 : 0.8); this.landFlight(i, f, lake ? ob : null, true); continue; }
      if (f.vy < -4 && f.b < 3) { f.vy = -f.vy * 0.38; f.vx *= 0.65; f.vz *= 0.65; f.wx *= 0.6; f.wz *= 0.6; f.b++; continue; }
      this.landFlight(i, f, null, false);
    }
  }
  nearestFree(x, z) {
    const cx = Math.floor(x / TS), cz = Math.floor(z / TS); let best = null, bd = 1e9;
    for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) { const a = cx + dx, b = cz + dz; if (!inMap(a, b) || this.occ[ti(a, b)]) continue; const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = [a, b]; } }
    return best ? { x: (best[0] + 0.5) * TS, z: (best[1] + 0.5) * TS } : { x, z };
  }
  landFlight(i, f, lakeObj, wet) {
    const g = f.g; this.flyers.splice(i, 1);
    const dist = Math.hypot(f.x - (f.x0 ?? f.x), f.z - (f.z0 ?? f.z)); let bonus = 0, bull = false;
    if (lakeObj) { const cx = (lakeObj.f.x + lakeObj.f.w / 2) * TS, cz = (lakeObj.f.z + lakeObj.f.d / 2) * TS; bull = Math.hypot(f.x - cx, f.z - cz) < 2.4; bonus = Math.round((30 + dist * 4) * (bull ? 3 : 1)); this.earn(bonus); }
    if (dist > (this.stats.bestFlight || 0)) this.stats.bestFlight = dist;
    g.happy = Math.min(100, g.happy + (lakeObj ? 25 : wet ? 18 : 12));
    if (g.isPlayer) {
      const p = this.nearestFree(f.x, f.z); g.x = p.x; g.z = p.z; g.state = 'player';
      this.cb.toast?.(t('play.flight', { d: Math.round(dist) }) + (lakeObj ? ' · ' + (bull ? t('play.bullseye', { n: bonus }) : t('play.splashok', { n: bonus })) : ''));
      return;
    }
    const cx = Math.floor(f.x / TS), cz = Math.floor(f.z / TS); let best = -1, bd = 1e9;
    for (let dz = -9; dz <= 9; dz++) for (let dx = -9; dx <= 9; dx++) { const x = cx + dx, z = cz + dz; if (inMap(x, z) && this.path[ti(x, z)]) { const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = ti(x, z); } } }
    if (best < 0) { g.dead = true; return; }
    g.tx = best % N; g.tz = (best / N) | 0; g.x = (g.tx + 0.5) * TS; g.z = (g.tz + 0.5) * TS; g.ntx = -1; g.state = 'walk';
    g.thought = t('thought.fun'); g.thoughtT = 4;
  }
  // 물보라 입자
  initFx() {
    this.fxMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.85 }), 600);
    this.fxMesh.frustumCulled = false; this.fxMesh.count = 0; this.scene.add(this.fxMesh); this.fx = []; this._fm = new THREE.Matrix4();
  }
  spawnSplash(x, y, z, n = 16, p = 1) {
    for (let i = 0; i < n && this.fx.length < 600; i++) { const a = Math.random() * 6.28, s = (1.5 + Math.random() * 3.5) * p; this.fx.push({ x, y, z, vx: Math.cos(a) * s * 0.6, vy: (4 + Math.random() * 7) * p, vz: Math.sin(a) * s * 0.6, life: 0.9 + Math.random() * 0.6 }); }
  }
  updateFx(dt) {
    const m = this._fm; let n = 0;
    for (let i = this.fx.length - 1; i >= 0; i--) { const q = this.fx[i]; q.life -= dt; if (q.life <= 0) { this.fx.splice(i, 1); continue; } q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
    for (const q of this.fx) { const s = Math.min(1, q.life * 2); m.makeScale(s, s, s).setPosition(q.x, q.y, q.z); this.fxMesh.setMatrixAt(n++, m); }
    this.fxMesh.count = n; this.fxMesh.instanceMatrix.needsUpdate = true;
  }
  separateGuests(dt) {
    const pl = this.player;
    if (pl && pl.state === 'player') for (const g of this.guests) { const dx = g.x - pl.x, dz = g.z - pl.z, d2 = dx * dx + dz * dz; if (d2 < 0.25 && d2 > 1e-6) { const d = Math.sqrt(d2), push = 0.5 - d; g.x += dx / d * push; g.z += dz / d * push; } }
    // 손님끼리 겹치지 않도록 밀어냄 (공간 해시 + 위치 보정)
    const cells = new Map(), arr = [];
    for (const g of this.guests) { if (g.state !== 'walk' && g.state !== 'queue') continue; arr.push(g); const k = ((g.x | 0) << 9) + (g.z | 0); const c = cells.get(k); if (c) c.push(g); else cells.set(k, [g]); }
    const R = 0.5, k = Math.min(1, dt * 14);
    for (const a of arr) {
      const cx = a.x | 0, cz = a.z | 0;
      for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {
        const c = cells.get(((cx + ox) << 9) + (cz + oz)); if (!c) continue;
        for (const b of c) {
          if (b === a || b.id > a.id && false) continue;
          const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz; if (d2 >= R * R || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), push = (R - d) * 0.5 * k; const nx = dx / d, nz = dz / d;
          a.x -= nx * push; a.z -= nz * push;
        }
      }
    }
  }
  rideStats(type, H) {
    const c = CAT[type]; if (!c.hgt) return { cap: c.cap, dur: c.dur, exc: c.exc, int: c.int, nau: c.nau };
    if (type === 'orb') return { cap: 4, dur: 14 + Math.sqrt(H) * 2, exc: clamp(4 + H / 60, 4, 10), int: clamp(3 + H / 60, 3, 10), nau: clamp(2 + H / 50, 2, 10) };
    return { cap: 6, dur: 10 + Math.sqrt(H) * 1.7, exc: clamp(3.2 + H / 45, 3, 10), int: clamp(2.5 + H / 55, 2.5, 10), nau: clamp(1.5 + H / 70, 1.5, 10) };
  }
  costOf(type) { const c = CAT[type]; return c.cost + (c.perM || 0) * (c.hgt ? this.placeH : 0); }
  disposeModel(grp) { grp.traverse((m) => { if (m.geometry?.userData?.own) m.geometry.dispose(); }); }
  setHeight(o, h) {
    const c = CAT[o.type]; if (!c?.hgt) return false;
    h = clamp(Math.round(h), 10, 1000); if (h === o.hgt) return true;
    const diff = (h - o.hgt) * (c.perM || 0);
    if (diff > 0 && !this.spend(diff)) { this.cb.toast?.(t('build.nomoney')); return false; }
    if (diff < 0 && this.mode !== 'sandbox') this.cash += Math.floor(-diff * 0.5);
    const pos = o.model.group.position.clone(), ry = o.model.group.rotation.y;
    this.objGroup.remove(o.model.group); this.disposeModel(o.model.group);
    o.hgt = h; o.cost += diff; Object.assign(o, this.rideStats(o.type, h));
    const model = buildModel(o.type, { height: h }); model.group.position.copy(pos); model.group.rotation.y = ry; model.group.userData.id = o.id;
    this.objGroup.add(model.group); o.model = model; this.changed(); return true;
  }
  // ---------- 미친 롤러코스터 맵: 수직 낙하 타워 + 초고속 발사 코스터 ----------
  buildCrazyPark() {
    const mid = N >> 1;
    // 지형: 완만한 구릉 + 가장자리 산맥 (입구 쪽은 트임)
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) {
      const edge = Math.min(x, z, N - x, N - z), rim = Math.max(0, (10 - edge) / 10);
      let notch = Math.min(1, Math.max(0, (Math.abs(x - mid) - 3) / 5)); if (z > N / 2) notch = 1;
      let hh = 5 + Math.sin(x * 0.35) * 1.6 + Math.cos(z * 0.3) * 1.6 + Math.sin((x + z) * 0.2) * 1.2;
      hh += rim * rim * (30 + Math.sin(x * 1.3 + z * 0.7) * 5) * notch;
      const road = Math.min(1, Math.max(0, (Math.abs(x - mid) - 2) / 3)); hh = 5 * (1 - road) + hh * road;
      this.heights[ci(x, z)] = clamp(Math.round(hh), 0, MAXH);
    }
    this.refreshTerrain();
    for (let z = 1; z <= N - 3; z++) this.setPath(mid, z, 1);
    this.rebuildPathMesh(); this.recomputeAccess();
    const gl = (x, z) => Math.ceil(this.groundAt(x + 0.5, z + 0.5) / HU);
    const mk = (list) => list.map((a, i) => [a[0], a[1], i === 0 ? gl(a[0], a[1]) + 1 : Math.max(a[2], gl(a[0], a[1]) + 2)]);
    // A: 수직 낙하 타워 — 접근 → 2바퀴 나선 상승(약 350m) → 거의 수직 낙하 → 초고속 주행
    const A = [[29, 40, 0], [34, 39, 10], [38, 36, 14], [35, 31, 18]];
    for (let k = 0; k < 16; k++) { const th = (120 + 45 * k) * Math.PI / 180, r = 7 - 0.12 * k; A.push([Math.round(36 + r * Math.cos(th)), Math.round(22 + r * Math.sin(th)), 20 + 45 * k]); }
    A.push([34, 26, 712], [32, 25, 690], [31, 24, 540], [30, 23, 320], [29, 21, 130], [27, 18, 30], [27, 13, 7], [32, 9, 30], [38, 9, 70], [43, 14, 100],
      [45, 22, 170], [45, 30, 60], [42, 36, 120], [37, 44, 30], [32, 44, 70], [29, 43, 20]);
    const B = [[20, 10, 0], [14, 9, 10], [8, 7, 40], [4, 13, 160], [7, 21, 60], [4, 29, 200], [8, 37, 70], [5, 43, 22], [13, 45, 90], [19, 41, 30], [20, 34, 100], [14, 28, 40], [18, 20, 120], [20, 14, 22]];
    const uniq = (L) => { const seen = new Set(); return L.filter((a) => { const k = a[0] + ',' + a[1]; if (seen.has(k)) return false; seen.add(k); return true; }); };
    const ca = this.addCoaster(mk(uniq(A)), 0xe0332e, 5, '타워', true, 0);
    const cb = this.addCoaster(mk(uniq(B)), 0x2f7fd0, 5, '로켓', true, 68);
    for (const c of [ca, cb]) if (c) { c.price = 5; this.connectOne(c); }
    // 상점과 장식
    const shops = [['burger', mid + 3, 8, 3], ['drink', mid - 5, 14, 1], ['icecream', mid + 3, 18, 3], ['toilet', mid - 5, 24, 1], ['souvenir', mid + 3, 28, 3], ['burger', mid - 5, 32, 1], ['drink', mid + 3, 36, 3]];
    for (const [type, x, z, r] of shops) if (this.canPlace(type, x, z, r)) this.addObject(type, x, z, r, null, true);
    let n = 0;
    for (let z = 2; z < N - 3; z += 3) for (const dx of [-2, 2]) {
      const x = mid + dx; if (!inMap(x, z) || this.occ[ti(x, z)] || this.path[ti(x, z)]) continue;
      this.addObject(['lamp', 'tree', 'flower', 'bench'][(n++) % 4], x, z, 0, null, true);
    }
    for (let i = 0; i < 70; i++) { const x = 2 + ((Math.random() * (N - 4)) | 0), z = 2 + ((Math.random() * (N - 4)) | 0); if (!this.occ[ti(x, z)] && !this.path[ti(x, z)] && Math.abs(x - mid) > 3) this.addObject(Math.random() < 0.5 ? 'pine' : 'tree', x, z, 0, null, true); }
    this.autoConnect(); this.refreshTerrain(); this.rebuildPathMesh(); this.recomputeAccess();
    this.ticket = 20; this.bargainAll = true; this.staff.jan = 6; this.staff.mech = 8; this.syncStaff();
    const pathIdx = []; for (let i = 0; i < this.path.length; i++) if (this.path[i]) pathIdx.push(i);
    for (let i = 0; i < 160; i++) { const gu = this.spawnGuest(); gu.stay = rnd(300, 900); const k = pathIdx[(Math.random() * pathIdx.length) | 0]; gu.tx = k % N; gu.tz = (k / N) | 0; gu.x = (gu.tx + 0.5) * TS + rnd(-0.6, 0.6); gu.z = (gu.tz + 0.5) * TS + rnd(-0.6, 0.6); this.guests.push(gu); }
    this.cam = { x: 36 * TS, z: 30 * TS, yaw: 0.9, pitch: 0.45, dist: 330 };
    return [ca, cb];
  }
  buildWaterpark() {
    const mid = Math.floor(N / 2); const rows = [9, 24, 39];
    for (let z = 1; z <= N - 3; z++) this.setPath(mid, z, 1);
    for (const rz of rows) for (let x = 2; x <= N - 3; x++) this.setPath(x, rz, 1);
    this.rebuildPathMesh(); this.recomputeAccess();
    // [길 z, 방향(0=길 북쪽, 2=길 남쪽), 놓을 순서]
    const plan = [
      [9, 0, ['slidetower', 'orb', 'wavepool', 'burger', 'slidetower', 'drink', 'orb']],
      [9, 2, ['cannon', 'trampoline', 'cannon', 'icecream', 'toilet', 'cannon', 'souvenir', 'cannon', 'trampoline']],
      [24, 0, ['lake', 'trampoline', 'lake', 'trampoline', 'lake', 'trampoline']],
      [24, 2, ['trampoline', 'lake', 'splash', 'lake', 'trampoline', 'lake', 'splash']],
      [39, 0, ['cannon', 'cannon', 'trampoline', 'cannon', 'wavepool', 'cannon', 'splash', 'cannon']],
      [39, 2, ['slidetower', 'orb', 'slidetower', 'wavepool', 'burger', 'orb', 'drink', 'toilet']]
    ];
    const PRICE = { orb: 999, slidetower: 60, cannon: 120, trampoline: 30, wavepool: 40, splash: 25, burger: 20, drink: 15, icecream: 18, souvenir: 40 };
    const lakes = [], cannons = []; let built = 0;
    for (const [rz, r, list] of plan) {
      let x = 2;
      for (const type of list) {
        const c = CAT[type]; const f = this.footprint(type, 0, 0, r); const z = r === 0 ? rz - f.d : rz + 1;
        for (; x < N - 2; x++) {
          if (x <= mid && x + f.w > mid) { x = mid; continue; }
          if (z >= 0 && z + f.d < N && x + f.w <= N - 2 && this.canPlace(type, x, z, r)) break;
        }
        if (x >= N - 2) break;
        const hgt = c.hgt ? (type === 'orb' ? Math.round(rnd(120, 300) / 10) * 10 : Math.round(rnd(50, 110) / 10) * 10) : undefined;
        const o = this.addObject(type, x, z, r, { height: hgt }, true);
        if (o) { built++; if (PRICE[type] !== undefined) o.price = PRICE[type]; if (type === 'lake') lakes.push(o); if (type === 'cannon') cannons.push(o); }
        x += f.w + 1;
      }
    }
    // 대포가 가장 가까운 호수를 겨냥하도록 방향·세기를 계산
    for (const cn of cannons) {
      const cx = (cn.f.x + cn.f.w / 2) * TS, cz = (cn.f.z + cn.f.d / 2) * TS; let best = null, bd = 1e9;
      for (const lk of lakes) { const lx = (lk.f.x + lk.f.w / 2) * TS, lz = (lk.f.z + lk.f.d / 2) * TS; const d = Math.hypot(lx - cx, lz - cz); if (d < bd) { bd = d; best = [lx, lz]; } }
      if (!best) continue;
      const yaw = Math.atan2(best[0] - cx, best[1] - cz) * 180 / Math.PI, pitch = 45, target = bd - Math.cos(pitch * Math.PI / 180) * 4.3;
      let lo = 6, hi = 30; for (let i = 0; i < 14; i++) { const mv = (lo + hi) / 2; if (this.simRange(mv, pitch * Math.PI / 180, 5.3) < target) lo = mv; else hi = mv; }
      cn.launch = { mode: 'aim', yaw: ((yaw % 360) + 360) % 360, power: clamp(Math.round(((lo + hi) / 2 - 6) / 0.24), 5, 100), pitch };
    }
    // 빈 칸 장식
    let n = 0;
    for (const rz of rows) for (let x = 3; x < N - 3; x += 2) for (const dz of [-1, 1]) {
      const z = rz + dz; if (!inMap(x, z) || this.occ[ti(x, z)] || this.path[ti(x, z)]) continue;
      this.addObject(['palm', 'parasol', 'palm', 'flower', 'lamp'][(n++) % 5], x, z, 0, null, true);
    }
    this.refreshTerrain(); this.rebuildPathMesh(); this.recomputeAccess();
    this.ticket = 20; this.bargainAll = true; this.staff.jan = 8; this.staff.mech = 8; this.syncStaff();
    const pathIdx = []; for (let i = 0; i < this.path.length; i++) if (this.path[i]) pathIdx.push(i);
    for (let i = 0; i < 150; i++) { const gu = this.spawnGuest(); gu.stay = rnd(300, 900); const k = pathIdx[(Math.random() * pathIdx.length) | 0]; gu.tx = k % N; gu.tz = (k / N) | 0; gu.x = (gu.tx + 0.5) * TS + rnd(-0.6, 0.6); gu.z = (gu.tz + 0.5) * TS + rnd(-0.6, 0.6); this.guests.push(gu); }
    this.cam = { x: N, z: N * 1.0, yaw: 0.6, pitch: 0.6, dist: 120 };
    return built;
  }
  makeStation(o) {
    const st = new THREE.Group(); const p0 = o.an.pts[0]; const yaw = Math.atan2(o.an.T[0].x, o.an.T[0].z);
    st.position.set(p0.x, this.groundAt(o.nodes[0][0] + 0.5, o.nodes[0][1] + 0.5), p0.z); st.rotation.y = yaw;
    const mk = (w, h, d, c2, x, y, zz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c2)); m.position.set(x, y, zz); m.castShadow = m.receiveShadow = true; st.add(m); };
    mk(2.6, 0.3, 6, 0xcfc7b4, 1.6, 0.15, 0); mk(0.15, 2.4, 0.15, 0xe8e2d0, 2.7, 1.3, -2.6); mk(0.15, 2.4, 0.15, 0xe8e2d0, 2.7, 1.3, 2.6); mk(3, 0.2, 6.2, o.color, 1.6, 2.5, 0);
    return st;
  }
  buildCoasterVisual(o) {
    if (o.grp) this.coasterGroup.remove(o.grp);
    const an = analyze(o.nodes, (a, b) => this.groundAt(a, b), o.boost || 0); o.an = an;
    const grp = new THREE.Group(); grp.userData.coasterId = o.id;
    grp.add(buildTrackMesh(an, o.color, (a, b) => this.groundAt(a, b)));
    const train = buildTrain(o.color); grp.add(train.group); o.train = train;
    grp.add(this.makeStation(o));
    o.grp = grp; this.coasterGroup.add(grp);
    o.dur = an.rideTime; o.exc = an.stats.exc; o.int = an.stats.int; o.nau = an.stats.nau;
  }
  addCoaster(nodes, color, price, name, free, boost = 0) {
    const cost = COASTER_STATION_COST + nodes.length * COASTER_NODE_COST;
    if (!free && !this.spend(cost)) return null;
    const ob = { id: this.nextId++, type: 'coaster', kind: 'ride', boost, nodes, color, name, price, open: true, queue: [], riding: [], state: 'idle', timer: 0, runT: 0,
      broken: false, fix: 0, rel: 100, riders: 0, revenue: 0, visits: 0, cost, access: [], cap: 16, f: { x: nodes[0][0], z: nodes[0][1], w: 1, d: 1 }, model: null };
    this.buildCoasterVisual(ob);
    for (const nd of nodes) if (!this.occ[ti(nd[0], nd[1])]) this.occ[ti(nd[0], nd[1])] = ob.id;
    this.objs.set(ob.id, ob);
    this.recomputeAccess(); this.changed();
    return ob;
  }
  recomputeAccess() {
    for (const o of this.objs.values()) {
      o.access = [];
      if (o.type === 'coaster') {
        const [sx, sz] = o.nodes[0];
        for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) { const x = sx + dx, z = sz + dz; if (inMap(x, z) && this.path[ti(x, z)]) o.access.push(ti(x, z)); }
      } else if (o.kind === 'ride' || o.kind === 'shop') {
        const [a] = this.accessOf(o.type, o.f, o.r);
        if (a && inMap(a[0], a[1]) && this.path[ti(a[0], a[1])]) o.access.push(ti(a[0], a[1]));
      }
    }
  }
  disposeObj(o) {
    if (o.model) { this.objGroup.remove(o.model.group); this.disposeModel(o.model.group); }
    if (o.grp) { this.coasterGroup.remove(o.grp); o.grp.traverse((c) => { if (c.geometry && (c.isInstancedMesh || c.parent === o.grp.children[0])) c.geometry.dispose?.(); }); }
    for (const g of [...o.queue, ...o.riding]) {
      g.state = g.isPlayer ? 'player' : 'walk'; g.goal = null; g.path = []; g.ntx = -1; g.ride = null;
      if (o.access[0] !== undefined) { g.tx = o.access[0] % N; g.tz = (o.access[0] / N) | 0; g.x = (g.tx + 0.5) * TS; g.z = (g.tz + 0.5) * TS; } else if (!g.isPlayer) g.dead = true;
    }
    o.queue.length = 0; o.riding.length = 0;
  }
  removeObject(o, refund = true) {
    if (!o || o.type === 'gate') return false;
    this.disposeObj(o);
    for (let i = 0; i < this.occ.length; i++) if (this.occ[i] === o.id) this.occ[i] = 0;
    this.objs.delete(o.id);
    if (refund && this.mode !== 'sandbox') this.cash += Math.floor(o.cost * 0.5);
    if (this.selected === o) { this.selected = null; this.cb.select?.(null); }
    this.recomputeAccess(); this.changed();
    return true;
  }

  // ---------- 손님 ----------
  initGuests() {
    const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    // 부위: [이름, 지오메트리, 색 키, 힌지(x,y,z), 스윙 방향]
    this.gParts = [
      { k: 'torso', geo: bx(0.36, 0.44, 0.22, 0, 0.74, 0), c: 'shirt' },
      { k: 'head', geo: bx(0.24, 0.24, 0.24, 0, 1.08, 0), c: 'skin' },
      { k: 'hair', geo: bx(0.27, 0.11, 0.27, 0, 1.22, -0.01), c: 'hair' },
      { k: 'legL', geo: bx(0.14, 0.42, 0.15, 0, -0.21, 0), c: 'pants', hx: -0.09, hy: 0.52, sw: 1 },
      { k: 'legR', geo: bx(0.14, 0.42, 0.15, 0, -0.21, 0), c: 'pants', hx: 0.09, hy: 0.52, sw: -1 },
      { k: 'armL', geo: bx(0.1, 0.38, 0.11, 0, -0.19, 0), c: 'shirt', hx: -0.24, hy: 0.93, sw: -1 },
      { k: 'armR', geo: bx(0.1, 0.38, 0.11, 0, -0.19, 0), c: 'shirt', hx: 0.24, hy: 0.93, sw: 1 }
    ];
    for (const p of this.gParts) {
      p.mesh = new THREE.InstancedMesh(p.geo, new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }), MAX_GUESTS + 40);
      p.mesh.castShadow = true; p.mesh.frustumCulled = false; p.mesh.count = 0; this.scene.add(p.mesh); p.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      p.mesh.setColorAt(0, new THREE.Color());
    }
    this._m = new THREE.Matrix4(); this._l = new THREE.Matrix4(); this._r = new THREE.Matrix4(); this._c = new THREE.Color(); this._s = new THREE.Vector3();
  }
  spawnGuest(staffType) {
    const gt = this.gateTile; const tx = gt % N, tz = (gt / N) | 0;
    const shirts = [0xe4572e, 0x2e86ab, 0xf2a900, 0x3fa34d, 0x8e5cc0, 0xd6457a, 0x17bebb, 0xf4efe2, 0x394150];
    const skins = [0xf1c9a5, 0xd9a47a, 0xb97e55, 0x8a5a3a, 0xf6d6bd];
    const g = { x: (tx + 0.5) * TS + rnd(-0.5, 0.5), z: (tz + 0.5) * TS, tx, tz, ntx: -1, ntz: -1, ptx: -1, ptz: -1, path: [], goal: null, state: 'walk', timer: 0, cool: rnd(0, 3),
      hunger: rnd(55, 100), thirst: rnd(55, 100), toilet: rnd(70, 100), happy: clamp((this.stats.mood ?? 60) * 0.98 + rnd(-2, 3), 35, 100), money: this.mode === 'sandbox' ? Infinity : Math.round(rnd(50, 160)), tol: rnd(3.5, 9), fav: rnd(2, 8),
      stay: rnd(240, 520), shirt: shirts[(Math.random() * shirts.length) | 0], skin: skins[(Math.random() * skins.length) | 0], pants: [0x2f3b52, 0x394150, 0x6b5a3c, 0x23527a, 0x4a4f57, 0x7a3b3b][(Math.random() * 6) | 0], hair: [0x2a1d14, 0x5a3a1c, 0xc58a3a, 0x151515, 0x8a8a8a, 0xb5472a][(Math.random() * 6) | 0], thought: '', thoughtT: 0, off: rnd(-0.45, 0.45), bob: rnd(0, 6), wait: 0, rides: 0, sick: 0, face: 0 };
    if (staffType) { g.staff = staffType; g.shirt = staffType === 'jan' ? 0x3fa34d : 0xf2a900; g.skin = skins[1]; g.pants = 0x2f3b52; g.hair = 0x2a1d14; g.stay = 1e9; g.hunger = g.thirst = g.toilet = 100; }
    return g;
  }
  syncStaff() {
    for (const k of ['jan', 'mech']) {
      const cur = this.walkers.filter((w) => w.staff === k);
      while (cur.length < this.staff[k]) { const w = this.spawnGuest(k); this.walkers.push(w); cur.push(w); }
      while (cur.length > this.staff[k]) { const w = cur.pop(); this.walkers.splice(this.walkers.indexOf(w), 1); }
    }
  }
  neighbors(tx, tz) {
    const out = [];
    if (tx > 0 && this.path[ti(tx - 1, tz)]) out.push(ti(tx - 1, tz));
    if (tx < N - 1 && this.path[ti(tx + 1, tz)]) out.push(ti(tx + 1, tz));
    if (tz > 0 && this.path[ti(tx, tz - 1)]) out.push(ti(tx, tz - 1));
    if (tz < N - 1 && this.path[ti(tx, tz + 1)]) out.push(ti(tx, tz + 1));
    return out;
  }
  bfs(from, targets) { // targets: Map(tileIdx -> obj)
    if (targets.has(from)) return { path: [], obj: targets.get(from) };
    const stamp = ++this.bfsStamp, Q = this.bfsQ; let h = 0, tl = 0;
    Q[tl++] = from; this.bfsSeen[from] = stamp;
    while (h < tl) {
      const cur = Q[h++]; const cx = cur % N, cz = (cur / N) | 0;
      for (const nb of this.neighbors(cx, cz)) {
        if (this.bfsSeen[nb] === stamp) continue;
        this.bfsSeen[nb] = stamp; this.bfsPrev[nb] = cur; Q[tl++] = nb;
        if (targets.has(nb)) {
          const p = []; let c = nb; while (c !== from) { p.push(c); c = this.bfsPrev[c]; } p.reverse();
          return { path: p, obj: targets.get(nb) };
        }
      }
    }
    return null;
  }
  chooseGoal(g) {
    const from = ti(g.tx, g.tz);
    const want = (pred) => { const m = new Map(); for (const o of this.objs.values()) if (pred(o) && o.access.length && o.open && !o.broken) for (const a of o.access) m.set(a, o); return m; };
    let targets = null, why = '';
    if (g.toilet < 28) { targets = want((o) => o.type === 'toilet'); why = 'toilet'; }
    else if (g.thirst < 38) { targets = want((o) => o.kind === 'shop' && CAT[o.type].give.thirst); why = 'thirsty'; }
    else if (g.hunger < 38) { targets = want((o) => o.kind === 'shop' && CAT[o.type].give.hunger); why = 'hungry'; }
    if (targets && targets.size) { const r = this.bfs(from, targets); if (r) return r; }
    if (why && !g.thoughtT) { g.thought = t('thought.' + why); g.thoughtT = 4; }
    const r = Math.random();
    if (r < 0.72) {
      const rides = [...this.objs.values()].filter((o) => o.kind === 'ride' && o.open && !o.broken && o.access.length && g.money >= ((o.bargain || this.bargainAll) ? 5 : o.price) && o.queue.length < o.cap * 2 && ((o.bargain || this.bargainAll) ? 0 : o.price) <= 2.5 + o.exc * 1.25);
      if (rides.length) {
        const w = rides.map((o) => Math.max(0.2, o.exc * (1.3 - Math.abs(o.int - g.fav) / 9)) / (1 + o.queue.length * 0.12));
        let s = w.reduce((a, b) => a + b, 0) * Math.random(), pick = rides[0];
        for (let i = 0; i < rides.length; i++) { s -= w[i]; if (s <= 0) { pick = rides[i]; break; } }
        const m = new Map(); for (const a of pick.access) m.set(a, pick);
        const rr = this.bfs(from, m); if (rr) return rr;
      }
    } else if (r < 0.82 && g.money > 12 && g.happy > 40) {
      const m = want((o) => o.type === 'souvenir'); if (m.size) { const rr = this.bfs(from, m); if (rr) return rr; }
    }
    return null;
  }
  arrive(g, o) {
    if (o.kind === 'ride') {
      if (!o.open || o.broken || o.queue.length >= o.cap * 2.5) { g.goal = null; return; }
      if (((o.bargain || this.bargainAll) ? 0 : o.price) > 2.5 + o.exc * 1.25) { g.thought = t('thought.pricey'); g.thoughtT = 4; g.happy -= 2; g.goal = null; return; }
      if (g.money < ((o.bargain || this.bargainAll) ? 5 : o.price)) { g.goal = null; return; }
      if (o.int > g.tol + 1.5 && Math.random() < 0.7) { g.goal = null; g.happy -= 1; return; }
      g.state = 'queue'; g.wait = 0; g.qobj = o; o.queue.push(g);
    } else if (o.kind === 'shop') {
      if (g.money < o.price) { g.thought = t('thought.pricey'); g.thoughtT = 4; g.goal = null; return; }
      g.money -= o.price; this.earn(o.price); o.revenue += o.price; o.visits++;
      const gv = CAT[o.type].give;
      if (gv.hunger) g.hunger = Math.min(100, g.hunger + gv.hunger);
      if (gv.thirst) g.thirst = Math.min(100, g.thirst + gv.thirst);
      if (gv.toilet) g.toilet = 100;
      if (gv.happy) g.happy = Math.min(100, g.happy + gv.happy);
      if (o.price > 8 && !this.bargainAll) g.happy -= 2;
      if (gv.hunger || gv.thirst) this.litter += 0.35;
      g.state = 'busy'; g.timer = 2.2; g.hide = true;
    }
    g.goal = null;
  }
  updateGuest(g, dt, staff) {
    const idx = ti(g.tx, g.tz);
    if (g.state === 'queue') {
      g.wait += dt; g.happy -= dt * 0.02;
      if (g.wait > 90) { const q = g.qobj; if (q) { const i = q.queue.indexOf(g); if (i >= 0) q.queue.splice(i, 1); } g.state = 'walk'; g.happy -= 4; g.goal = null; }
      return;
    }
    if (g.state === 'riding' || g.state === 'fly') return;
    if (g.state === 'busy') { g.timer -= dt; if (g.timer <= 0) { g.state = 'walk'; g.hide = false; } return; }
    if (!staff) {
      g.hunger -= dt * 0.22; g.thirst -= dt * 0.32; g.toilet -= dt * 0.17; g.stay -= dt;
      let dh = 0;
      if (g.hunger < 18) dh -= 0.14;
      if (g.thirst < 18) dh -= 0.18;
      if (g.toilet < 15) dh -= 0.2;
      if (this.stats.clean < 55) dh -= (55 - this.stats.clean) * 0.003;
      if (dh === 0) dh = clamp((this.stats.mood - g.happy) * 0.09 + (this.stats.mood > 95 ? 0.15 : 0), -0.3, 1.5);
      g.happy = clamp(g.happy + dh * dt, 0, 100);
      this.litter += dt * 0.0012; if (g.sick > 0) g.sick -= dt;
      if (g.thoughtT > 0) g.thoughtT -= dt;
      if (!this.path[idx]) { g.dead = true; return; }
      if ((g.stay <= 0 || g.happy < 6) && !g.leaving) {
        g.leaving = true; g.goal = null;
        const r = this.bfs(idx, new Map([[this.gateTile, 'exit']])); g.path = r ? r.path : []; if (!r) g.dead = true;
      }
    }
    if (g.ntx < 0) {
      if (g.leaving && idx === this.gateTile) { g.dead = true; return; }
      g.cool -= dt;
      if (!staff && !g.leaving && !g.goal && g.cool <= 0 && g.path.length === 0) {
        g.cool = rnd(1, 4);
        const r = this.chooseGoal(g);
        if (r) { g.goal = r.obj; g.path = r.path; if (r.path.length === 0) { this.arrive(g, r.obj); if (g.state !== 'walk') return; } }
        else if (Math.random() < 0.03) g.stay -= 20;
      }
      let nxt = -1;
      if (g.path.length) nxt = g.path.shift();
      else {
        const nb = this.neighbors(g.tx, g.tz).filter((n) => !(n % N === g.ptx && ((n / N) | 0) === g.ptz));
        const pool = nb.length ? nb : this.neighbors(g.tx, g.tz);
        if (pool.length) nxt = pool[(Math.random() * pool.length) | 0]; else { if (!staff) g.dead = true; return; }
      }
      if (nxt >= 0 && this.path[nxt]) { g.ntx = nxt % N; g.ntz = (nxt / N) | 0; } else { g.path = []; g.goal = null; }
    }
    if (g.ntx >= 0) {
      const tx = (g.ntx + 0.5) * TS + g.off * 1.4, tz = (g.ntz + 0.5) * TS + g.off * 0.8;
      const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz), sp = (staff ? 1.9 : 1.7) * dt;
      g.bob += dt * 9; g.face = Math.atan2(dx, dz);
      if (d <= sp) {
        g.x = tx; g.z = tz; g.ptx = g.tx; g.ptz = g.tz; g.tx = g.ntx; g.tz = g.ntz; g.ntx = -1;
        if (g.goal && g.path.length === 0 && g.goal.access.includes(ti(g.tx, g.tz)) && g.state === 'walk') this.arrive(g, g.goal);
      } else { g.x += dx / d * sp; g.z += dz / d * sp; }
    }
  }
  updateRide(o, dt) {
    const mech = this.staff.mech;
    if (o.broken) { o.fix -= dt * (1 + mech * 0.9); if (o.fix <= 0) { o.broken = false; o.rel = rnd(60, 90); this.cb.toast?.(`${this.rideName(o)} ${t('toast.fixed')}`); } return; }
    if (o.state === 'idle') { if (o.open && o.queue.length) { o.state = 'load'; o.timer = 5; } return; }
    if (o.state === 'load') {
      o.timer -= dt; if (o.queue.length >= o.cap) o.timer = Math.min(o.timer, 0.4);
      if (o.timer <= 0) {
        const take = o.queue.splice(0, o.cap);
        for (const g of take) {
          if (g.money < ((o.bargain || this.bargainAll) ? 5 : o.price)) { g.state = g.isPlayer ? 'player' : 'walk'; continue; }
          const fare = (o.bargain || this.bargainAll) ? Math.min(o.price, g.money) : o.price;
          g.money -= fare; this.earn(fare); o.revenue += fare; if ((o.bargain || this.bargainAll)) g.happy = Math.min(100, g.happy + 4); g.state = 'riding'; g.ride = o; g.rides++; o.riders++; o.riding.push(g);
        }
        if (!o.riding.length) { o.state = 'idle'; return; }
        o.state = 'run'; o.timer = o.dur; o.runT = 0;
      }
      return;
    }
    if (o.state === 'run') {
      o.timer -= dt; o.runT += dt;
      if (o.timer <= 0) {
        const acc = o.access[0];
        const lc = CAT[o.type]?.launcher; const fling = lc === 'cannon' ? 1 : (CAT[o.type]?.hgt ? Math.min(0.7, 0.25 + o.hgt / 1500) : 0);
        for (const g of o.riding) {
          if (CAT[o.type]?.trampoline && this.flyers.length < 600) { this.launchGuest(o, g); continue; }
          if (fling && Math.random() < fling && this.flyers.length < 600) { this.launchGuest(o, g); continue; }
          g.state = g.isPlayer ? 'player' : 'walk'; g.goal = null; g.path = []; g.ntx = -1; g.ride = null;
          if (acc !== undefined) { g.tx = acc % N; g.tz = (acc / N) | 0; g.x = (g.tx + 0.5) * TS + rnd(-0.4, 0.4); g.z = (g.tz + 0.5) * TS; } else if (!g.isPlayer) g.dead = true;
          const over = Math.max(0, o.int - g.tol);
          g.happy = clamp(g.happy + o.exc * 2.4 - over * 2.5, 0, 100);
          if (o.nau * Math.random() > 3.2 + g.tol * 0.45) { g.sick = 18; g.happy -= 8; g.thought = t('thought.sick'); g.thoughtT = 5; this.litter += 1.4; g.hunger -= 10; }
          else if (o.exc > 5 && Math.random() < 0.3) { g.thought = t('thought.fun'); g.thoughtT = 4; }
          g.fav = clamp(g.fav + rnd(-0.6, 0.6), 1, 9);
        }
        o.riding = []; o.state = 'idle'; o.timer = 0;
        o.rel -= rnd(0.8, 2.2);
        if (o.rel < 35 && Math.random() < (35 - o.rel) / 90) {
          o.broken = true; o.fix = rnd(25, 55); this.cb.toast?.(`${this.rideName(o)} ${t('toast.broken')}`);
          for (const g of o.queue) { g.state = g.isPlayer ? 'player' : 'walk'; g.goal = null; } o.queue = [];
        }
      }
    }
  }
  rideName(o) { return o.type === 'coaster' ? `${t('n.coaster')} ${o.name}` : t('n.' + o.type); }

  // ---------- 시뮬레이션 ----------
  tick(dt) {
    this.time += dt; this.sec += dt;
    this.tod += dt / DAY_SEC;
    if (this.tod >= 1) { this.tod -= 1; this.endDay(); }
    for (const o of this.objs.values()) if (o.kind === 'ride') this.updateRide(o, dt);
    for (let i = this.guests.length - 1; i >= 0; i--) { const g = this.guests[i]; this.updateGuest(g, dt, false); if (g.dead) this.guests.splice(i, 1); }
    for (const w of this.walkers) this.updateGuest(w, dt, true);
    this.separateGuests(dt); this.updateFlyers(dt); if (this.player) this.tickPlayer(dt);
    let bins = 0; for (const o of this.objs.values()) if (o.type === 'bin') bins++;
    this.litter = Math.max(0, this.litter - dt * (0.12 * this.staff.jan + 0.01 * bins));
    this.mechTimer += dt;
    if (this.mechTimer > 30 && this.staff.mech) { this.mechTimer = 0; for (const o of this.objs.values()) if (o.kind === 'ride') o.rel = Math.min(100, o.rel + 6 * this.staff.mech); }
    if (this.sec >= 1) { this.sec = 0; this.slowTick(); }
  }
  slowTick() {
    const st = this.stats;
    let appeal = 0, rides = 0, deco = 0; const types = new Set();
    for (const o of this.objs.values()) {
      if (o.kind === 'ride' && o.open && !o.broken && o.access.length) { appeal += o.exc; rides++; types.add(o.type); }
      else if (o.kind === 'shop' && o.access.length) { appeal += 0.6; types.add(o.type); }
      else if (o.kind === 'scenery') deco += CAT[o.type].deco || 0;
    }
    appeal += Math.min(6, deco * 0.06);
    st.appeal = appeal;
    let pathTiles = 0; for (let i = 0; i < this.path.length; i++) pathTiles += this.path[i] ? 1 : 0;
    st.clean = clamp(100 * (1 - this.litter / (14 + pathTiles * 0.12 + this.guests.length * 0.05)), 0, 100);
    let hs = 0; for (const g of this.guests) hs += g.happy;
    st.happy = this.guests.length ? hs / this.guests.length : 60;
    const variety = Math.min(100, types.size * 12 + rides * 6);
    const target = clamp(st.happy * 0.45 + st.clean * 0.2 + variety * 0.25 + Math.min(100, deco * 0.8) * 0.1, 0, 100);
    st.rating += (target - st.rating) * 0.08;
    // 공원 분위기: 청결·조경·평점이 좋을수록 손님 기분이 그쪽으로 수렴 (조경 점수 125면 만점)
    st.mood = clamp(0.2 * st.clean + 0.4 * Math.min(100, deco * 0.8) + 0.4 * st.rating, 0, 100);
    const cap = Math.min(this.maxGuests, 8 + appeal * 6);
    if (this.guests.length < cap && appeal > 0 && this.objs.size > 1) {
      const priceF = this.bargainAll ? 1.2 : clamp(1.5 - this.ticket / (8 + appeal * 1.4), 0.05, 1.3);
      const rate = 0.022 * Math.pow(appeal, 0.85) * (0.4 + st.rating / 70) * priceF * this.spawnMult;
      let n = Math.floor(rate); if (Math.random() < rate - n) n++;
      for (let i = 0; i < n && this.guests.length < cap; i++) { this.guests.push(this.spawnGuest()); st.totalGuests++; this.earn(this.ticket); }
    }
    if (this.cash < 0 && this.mode !== 'sandbox' && !this.bankWarn) { this.bankWarn = true; this.cb.toast?.(t('toast.bankrupt')); }
    if (this.cash >= 0) this.bankWarn = false;
    this.checkGoals();
    this.cb.hud?.();
  }
  endDay() {
    let up = 0;
    for (const o of this.objs.values()) { if (CAT[o.type]?.up) up += CAT[o.type].up + (o.hgt || 0) * 0.15; else if (o.type === 'coaster') up += 30 + o.an.stats.len * 0.05; }
    up += this.staff.jan * STAFF.jan.wage + this.staff.mech * STAFF.mech.wage;
    if (this.mode !== 'sandbox') { this.cash -= Math.round(up); this.stats.expense += Math.round(up); }
    this.day++; this.stats.dayIncome = 0; this.stats.dayExpense = 0;
    this.cb.toast?.(`${t('top.day')} ${this.day} — ${t('toast.newday')}`);
    this.cb.dayEnd?.();
  }
  goals() {
    let rides = 0, coaster = false; for (const o of this.objs.values()) { if (o.kind === 'ride') rides++; if (o.type === 'coaster') coaster = true; }
    return [
      { id: 'g1', ok: rides >= 3, reward: 3000, prog: `${Math.min(rides, 3)}/3` },
      { id: 'g2', ok: this.stats.totalGuests >= 100, reward: 4000, prog: `${Math.min(this.stats.totalGuests, 100)}/100` },
      { id: 'g3', ok: coaster, reward: 6000, prog: coaster ? '1/1' : '0/1' },
      { id: 'g4', ok: this.stats.rating >= 60, reward: 5000, prog: `${Math.round(this.stats.rating)}/60` },
      { id: 'g5', ok: this.guests.length >= 150, reward: 10000, prog: `${this.guests.length}/150` },
      { id: 'g6', ok: this.cash >= 100000, reward: 20000, prog: `${Math.max(0, Math.round(this.cash / 1000))}k/100k` }
    ];
  }
  checkGoals() {
    if (this.mode !== 'career') return;
    for (const g of this.goals()) if (g.ok && !this.goalDone[g.id]) { this.goalDone[g.id] = 1; this.cash += g.reward; this.cb.toast?.(`${t('goal.done')}: ${t('goal.' + g.id)} (+${g.reward.toLocaleString()})`); }
  }
  parkValue() { let v = 0; for (const o of this.objs.values()) v += o.cost || 0; return Math.round(v + Math.max(0, this.cash) * 0.5 + this.stats.totalGuests * 5); }

  // ---------- 도구 ----------
  setTool(tool) {
    if (this.cs && (!tool || tool.type !== 'coaster')) this.cancelCoaster();
    this.tool = tool;
    if (tool?.type === 'place' && CAT[tool.id].hgt) this.placeH = CAT[tool.id].defH;
    this.clearGhost();
    if (tool?.type === 'coaster') this.startCoaster();
    this.cb.tool?.(tool);
  }
  clearGhost() { this.ghostGroup.clear(); this.ghostType = null; this.overlay.visible = false; this.access.visible = false; }
  initOverlay() {
    this.overlay = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x3fd07a, transparent: true, opacity: 0.45, depthTest: false, side: THREE.DoubleSide }));
    this.overlay.rotation.x = -Math.PI / 2; this.overlay.renderOrder = 10; this.overlay.visible = false; this.scene.add(this.overlay);
    this.access = new THREE.Mesh(new THREE.PlaneGeometry(TS * 0.7, TS * 0.7), new THREE.MeshBasicMaterial({ color: 0x35b6ff, transparent: true, opacity: 0.7, depthTest: false }));
    this.access.rotation.x = -Math.PI / 2; this.access.renderOrder = 11; this.access.visible = false; this.scene.add(this.access);
    this.csLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff3b6b })); this.csLine.frustumCulled = false; this.csLine.visible = false; this.scene.add(this.csLine);
    this.csPts = new THREE.Group(); this.scene.add(this.csPts);
    this.edGroup = new THREE.Group(); this.scene.add(this.edGroup); this.ed = null; this.pov = null; this.povAuto = true; this._pu = new THREE.Vector3(0, 1, 0);
  }
  showOverlay(f, color, y) {
    this.overlay.visible = true; this.overlay.material.color.setHex(color);
    this.overlay.scale.set(f.w * TS, f.d * TS, 1);
    this.overlay.position.set((f.x + f.w / 2) * TS, y + 0.15, (f.z + f.d / 2) * TS);
  }
  setGhost(type) {
    this.ghostGroup.clear(); this.ghostType = type; this.ghostH = this.placeH;
    const m = buildModel(type, { height: this.placeH }).group;
    m.traverse((c) => { if (c.isMesh) { c.material = c.material.clone(); c.material.transparent = true; c.material.opacity = 0.62; c.castShadow = false; } });
    this.ghostGroup.add(m); this.ghostModel = m;
  }
  updateHover() {
    const tl = this.tool;
    if (!tl || !this.hit) { this.overlay.visible = false; this.access.visible = false; this.ghostGroup.visible = false; this.hoverInfo = null; return; }
    const hx = Math.floor(this.hit.x / TS), hz = Math.floor(this.hit.z / TS);
    if (!inMap(hx, hz)) { this.overlay.visible = false; this.ghostGroup.visible = false; this.access.visible = false; this.hoverInfo = null; return; }
    this.ghostGroup.visible = false; this.access.visible = false;
    if (tl.type === 'place') {
      if (this.ghostType !== tl.id || (CAT[tl.id].hgt && this.ghostH !== this.placeH)) this.setGhost(tl.id);
      const r = this.rot; const f0 = this.footprint(tl.id, 0, 0, r);
      const x = hx - Math.floor((f0.w - 1) / 2), z = hz - Math.floor((f0.d - 1) / 2);
      const f = this.footprint(tl.id, x, z, r);
      const ok = this.canPlace(tl.id, x, z, r);
      let s = 0; for (let zz = z; zz <= z + f.d; zz++) for (let xx = x; xx <= x + f.w; xx++) s += this.heights[ci(clamp(xx, 0, N), clamp(zz, 0, N))];
      const L = Math.round(s / ((f.w + 1) * (f.d + 1)));
      this.ghostGroup.visible = true; this.ghostModel.position.set((x + f.w / 2) * TS, L * HU, (z + f.d / 2) * TS); this.ghostModel.rotation.y = r * Math.PI / 2;
      let col = ok ? 0x3fd07a : 0xe0463e;
      const [a] = this.accessOf(tl.id, f, r);
      if (ok && a && !(inMap(a[0], a[1]) && this.path[ti(a[0], a[1])])) col = 0xf2b533;
      if (a) { this.access.visible = true; this.access.position.set((a[0] + 0.5) * TS, L * HU + 0.2, (a[1] + 0.5) * TS); }
      this.showOverlay(f, col, L * HU); this.hoverInfo = { x, z, r, ok };
    } else if (tl.type === 'path') {
      const ok = !this.occ[ti(hx, hz)]; const pw = this.pathWidth, lo = -Math.floor((pw - 1) / 2);
      this.showOverlay({ x: hx + lo, z: hz + lo, w: pw, d: pw }, ok ? 0x3fd07a : 0xe0463e, this.groundAt(hx + 0.5, hz + 0.5)); this.hoverInfo = { x: hx, z: hz, ok };
    } else if (tl.type === 'bulldoze' || tl.type === 'select') {
      const id = this.occ[ti(hx, hz)]; const o = id ? this.objs.get(id) : null;
      if (o && o.type !== 'gate') this.showOverlay(o.f, tl.type === 'bulldoze' ? 0xe0463e : 0x35b6ff, this.groundAt(o.f.x + 0.5, o.f.z + 0.5));
      else if (tl.type === 'bulldoze' && this.path[ti(hx, hz)]) this.showOverlay({ x: hx, z: hz, w: 1, d: 1 }, 0xe0463e, this.groundAt(hx + 0.5, hz + 0.5));
      else this.overlay.visible = false;
      this.hoverInfo = { x: hx, z: hz };
    } else if (tl.type === 'raise' || tl.type === 'lower') {
      const br = this.brush; const cx = Math.round(this.hit.x / TS), cz = Math.round(this.hit.z / TS);
      this.showOverlay({ x: cx - br + 1, z: cz - br + 1, w: br * 2 - 1, d: br * 2 - 1 }, tl.type === 'raise' ? 0x3fd07a : 0xf2b533, this.hAtCorner(cx, cz) - 0.15); this.hoverInfo = { cx, cz };
    } else if (tl.type === 'coaster') {
      this.updateCoasterHover(hx, hz);
    }
  }
  act(drag) {
    if (this.playMode) return;
    const tl = this.tool; if (!tl || !this.hit) return;
    const hx = Math.floor(this.hit.x / TS), hz = Math.floor(this.hit.z / TS);
    const terr = tl.type === 'raise' || tl.type === 'lower';
    if (!inMap(hx, hz) && !terr) return;
    if (tl.type === 'place' && !drag) {
      const h = this.hoverInfo; if (!h?.ok) { this.cb.toast?.(t('build.invalid')); this.cb.sfx?.('bad'); return; }
      if (this.costOf(tl.id) > this.money()) { this.cb.toast?.(t('build.nomoney')); this.cb.sfx?.('bad'); return; }
      const ob = this.addObject(tl.id, h.x, h.z, h.r, { height: this.placeH }); if (ob) { this.cb.sfx?.('build'); if (ob.kind === 'ride' || ob.kind === 'shop') this.connectOne(ob); }
    } else if (tl.type === 'path') {
      this.paintPath(hx, hz, drag);
    } else if (tl.type === 'bulldoze') {
      const id = this.occ[ti(hx, hz)];
      if (id) { const o = this.objs.get(id); if (o && this.removeObject(o)) this.cb.sfx?.('del'); }
      else if (this.path[ti(hx, hz)] && !(hx === Math.floor(N / 2) && hz === 1)) { this.setPath(hx, hz, 0); this.rebuildPathMesh(); this.recomputeAccess(); this.changed(); this.cb.sfx?.('del'); }
    } else if (tl.type === 'select') {
      if (drag) return;
      const o = this.pickObject();
      this.selected = o; this.cb.select?.(o);
    } else if (terr) {
      this.editTerrain(tl.type === 'raise' ? 1 : -1);
    } else if (tl.type === 'coaster' && !drag) {
      this.coasterClick(hx, hz);
    }
  }
  pickObject() {
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hits = this.raycaster.intersectObjects([...this.objGroup.children, ...this.coasterGroup.children], true);
    for (const h of hits) {
      let o = h.object; while (o && o.userData.id === undefined && o.userData.coasterId === undefined && o.parent) o = o.parent;
      const id = o?.userData.id ?? o?.userData.coasterId;
      if (id !== undefined && this.objs.has(id)) return this.objs.get(id);
    }
    if (this.hit) { const id = this.occ[ti(clamp(Math.floor(this.hit.x / TS), 0, N - 1), clamp(Math.floor(this.hit.z / TS), 0, N - 1))]; if (id) return this.objs.get(id); }
    return null;
  }
  editTerrain(dir) {
    const br = this.brush; const cx = Math.round(this.hit.x / TS), cz = Math.round(this.hit.z / TS);
    const key = cx + ',' + cz + ',' + dir; if (this.lastEdit === key) return; this.lastEdit = key;
    const list = [];
    for (let z = cz - br + 1; z <= cz + br - 1; z++) for (let x = cx - br + 1; x <= cx + br - 1; x++) {
      if (x < 0 || z < 0 || x > N || z > N) continue;
      let blocked = false;
      for (const [ox, oz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const tx = x + ox, tz = z + oz; if (inMap(tx, tz) && this.occ[ti(tx, tz)]) blocked = true; }
      if (blocked) continue;
      const h = clamp(this.heights[ci(x, z)] + dir, 0, MAXH); if (h !== this.heights[ci(x, z)]) list.push([ci(x, z), h]);
    }
    if (!list.length) return;
    if (!this.spend(list.length * 5)) { this.cb.toast?.(t('build.nomoney')); return; }
    for (const [i, h] of list) this.heights[i] = h;
    this.refreshTerrain(); this.rebuildPathMesh(); this.terrainDirty = true; this.changed(); this.cb.sfx?.('tick');
  }

  // ---------- 롤러코스터 설계 ----------
  startCoaster() { this.cs = { nodes: [], h: 6, hover: null }; this.updateCsVisual(); this.cb.cs?.(this.cs); }
  cancelCoaster() { this.cs = null; this.csLine.visible = false; this.csPts.clear(); this.cb.cs?.(null); }
  csSetH(d) { if (!this.cs) return; this.cs.h = clamp(this.cs.h + d, 0, 160); this.updateCsVisual(); this.cb.cs?.(this.cs); }
  priceCap(o) { return this.bargainAll ? 9999 : (CAT[o.type]?.maxPrice ?? (o.type === 'coaster' ? 20 : (o.kind === 'ride' ? 16 : 30))); }
  defaultPrice(o) { return o.type === 'coaster' ? Math.max(2, Math.round(1 + o.exc * 0.55)) : (CAT[o.type]?.price ?? 0); }
  // 모든 시설과 입장료 가격을 한꺼번에 조정: mult(배수) 또는 mode('max'|'reset')
  bulkPrice(mode, mult = 1) {
    let n = 0;
    for (const o of this.objs.values()) {
      if (o.kind !== 'ride' && o.kind !== 'shop') continue;
      if (o.type === 'toilet') continue;
      const cap = this.priceCap(o); let p;
      if (mode === 'max') p = cap; else if (mode === 'reset') p = this.defaultPrice(o); else p = Math.min(cap, Math.max(o.price + 1, Math.round(o.price * mult)));
      if (p !== o.price) { o.price = p; n++; }
    }
    if (mode === 'max') this.ticket = 2000; else if (mode === 'reset') this.ticket = 8; else this.ticket = Math.min(2000, Math.max(this.ticket + 1, Math.round(this.ticket * mult)));
    this.changed(); this.cb.toast?.(t('toast.priced', { n })); this.cb.hud?.();
    return n;
  }
  // ---------- 탑승 시점 ----------
  povTarget() {
    if (this.pov && this.objs.has(this.pov.id) && this.pov.train) return this.pov;
    const p = this.player;
    if (this.playMode && this.povAuto && p?.state === 'riding' && p.ride?.type === 'coaster' && this.objs.has(p.ride.id) && p.ride.train && p.ride.state === 'run') return p.ride;
    return null;
  }
  setPov(o) {
    this.pov = o;
    if (!o) { this.camera.up.set(0, 1, 0); if (this.camera.fov !== 50) { this.camera.fov = 50; this.camera.updateProjectionMatrix(); } }
    this.cb.pov?.(!!o);
  }
  applyPov(dt) {
    const o = this.povTarget();
    if (!o) { if (this.camera.up.y !== 1) this.camera.up.set(0, 1, 0); if (this.camera.fov !== 50) { this.camera.fov = 50; this.camera.updateProjectionMatrix(); } return; }
    const car = o.train.cars[0]; const q = car.quaternion;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    this._pu.lerp(up, Math.min(1, dt * 10)).normalize();
    const p = car.position.clone().addScaledVector(up, 1.12).addScaledVector(fwd, 0.15);
    this.camera.position.copy(p); this.camera.up.copy(this._pu); this.camera.lookAt(p.clone().addScaledVector(fwd, 12).addScaledVector(up, 0.4));
    if (this.camera.fov !== 72) { this.camera.fov = 72; this.camera.updateProjectionMatrix(); }
    car.userData.riders.children.forEach((m, i) => { m.visible = o.riding.length > 0 && i >= 4; });
  }
  // ---------- 코스터 노드 편집 ----------
  edSelect(o, idx) { this.ed = o ? { o, idx: Math.max(0, Math.min(o.nodes.length - 1, idx)) } : null; this.updateEdVisual(); }
  updateEdVisual() {
    for (const c of [...this.edGroup.children]) { c.geometry?.dispose(); c.material?.dispose(); }
    this.edGroup.clear();
    const ed = this.ed; if (!ed || !this.objs.has(ed.o.id)) return;
    ed.o.nodes.forEach((nd, i) => {
      const p = nodeVec(nd), sel = i === ed.idx;
      const m = new THREE.Mesh(new THREE.SphereGeometry(sel ? 0.5 : 0.24, 10, 8), new THREE.MeshBasicMaterial({ color: sel ? 0x35e0ff : (i === 0 ? 0x66e08a : 0xffd23f), depthTest: false, transparent: true, opacity: 0.95 }));
      m.position.copy(p); m.renderOrder = 20; this.edGroup.add(m);
      if (sel) {
        const gy = this.groundAt(nd[0] + 0.5, nd[1] + 0.5);
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, Math.max(0.1, p.y - gy), 4), new THREE.MeshBasicMaterial({ color: 0x35e0ff, depthTest: false, transparent: true, opacity: 0.7 }));
        l.position.set(p.x, (p.y + gy) / 2, p.z); l.renderOrder = 20; this.edGroup.add(l);
      }
    });
  }
  edApply(o, nodes) {
    for (let k = 0; k < this.occ.length; k++) if (this.occ[k] === o.id) this.occ[k] = 0;
    o.nodes = nodes; for (const nd of nodes) if (!this.occ[ti(nd[0], nd[1])]) this.occ[ti(nd[0], nd[1])] = o.id;
    this.buildCoasterVisual(o); this.recomputeAccess(); this.updateEdVisual(); this.changed(); this.cb.hud?.();
  }
  // op: {dh, dx, dz} 이동 / {del:true} 삭제 / {ins:true} 뒤에 삽입
  edNode(o, idx, op) {
    if (o.state === 'run' || o.riding.length) { this.cb.toast?.(t('ed.running')); return false; }
    const nodes = o.nodes.map((a) => [...a]); const nd = nodes[idx]; if (!nd) return false;
    if (op.del) {
      if (idx === 0 || nodes.length <= 4) { this.cb.toast?.(t('ed.min')); return false; }
      nodes.splice(idx, 1); this.edApply(o, nodes); this.ed.idx = Math.min(idx, nodes.length - 1); this.updateEdVisual(); return true;
    }
    if (op.ins) {
      if (!this.spend(COASTER_NODE_COST)) { this.cb.toast?.(t('build.nomoney')); return false; }
      const nx = nodes[(idx + 1) % nodes.length]; let mx = Math.round((nd[0] + nx[0]) / 2), mz = Math.round((nd[1] + nx[1]) / 2);
      const taken = (x, z) => nodes.some((n) => n[0] === x && n[1] === z) || (this.occ[ti(x, z)] && this.occ[ti(x, z)] !== o.id);
      if (taken(mx, mz)) {
        let ok = false;
        for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (inMap(mx + dx, mz + dz) && !taken(mx + dx, mz + dz)) { mx += dx; mz += dz; ok = true; break; }
        if (!ok) { this.cb.toast?.(t('cs.nodeinvalid')); return false; }
      }
      nodes.splice(idx + 1, 0, [mx, mz, Math.round((nd[2] + nx[2]) / 2)]); this.edApply(o, nodes); this.ed.idx = idx + 1; this.updateEdVisual(); return true;
    }
    if (idx === 0) { this.cb.toast?.(t('ed.station')); return false; }
    const nx = nd[0] + (op.dx || 0), nz = nd[1] + (op.dz || 0);
    if (!inMap(nx, nz) || nodes.some((n, i) => i !== idx && n[0] === nx && n[1] === nz) || (this.occ[ti(nx, nz)] && this.occ[ti(nx, nz)] !== o.id)) { this.cb.toast?.(t('cs.nodeinvalid')); this.cb.sfx?.('bad'); return false; }
    const gl = Math.ceil(this.groundAt(nx + 0.5, nz + 0.5) / HU);
    nd[0] = nx; nd[1] = nz; nd[2] = clamp(nd[2] + (op.dh || 0), Math.max(1, gl), 200);
    this.edApply(o, nodes); return true;
  }
  csUndo() { if (!this.cs || !this.cs.nodes.length) return; this.cs.nodes.pop(); this.updateCsVisual(); this.cb.cs?.(this.cs); }
  csCost() { return COASTER_STATION_COST + Math.max(0, this.cs?.nodes.length || 0) * COASTER_NODE_COST; }
  csNodeOk(x, z) {
    if (!inMap(x, z)) return false;
    return !this.cs.nodes.some((n) => n[0] === x && n[1] === z);
  }
  updateCoasterHover(hx, hz) {
    const cs = this.cs; if (!cs) return;
    const ok = this.csNodeOk(hx, hz); const gl = this.groundAt(hx + 0.5, hz + 0.5);
    this.showOverlay({ x: hx, z: hz, w: 1, d: 1 }, ok ? 0x3fd07a : 0xe0463e, gl);
    const nh = ok ? [hx, hz, cs.nodes.length === 0 ? Math.ceil(gl / HU) + 1 : cs.h] : null;
    const prev = cs.hover; cs.hover = nh;
    if ((prev && nh && prev[0] === nh[0] && prev[1] === nh[1] && prev[2] === nh[2]) || (!prev && !nh)) return;
    this.updateCsVisual();
  }
  coasterClick(hx, hz) {
    const cs = this.cs; if (!cs) return;
    if (!this.csNodeOk(hx, hz)) { this.cb.toast?.(t('cs.nodeinvalid')); this.cb.sfx?.('bad'); return; }
    const gl = Math.ceil(this.groundAt(hx + 0.5, hz + 0.5) / HU);
    const h = cs.nodes.length === 0 ? gl + 1 : cs.h;
    cs.nodes.push([hx, hz, h]); if (cs.nodes.length === 1) cs.h = h + 2;
    this.cb.sfx?.('tick'); this.updateCsVisual(); this.cb.cs?.(cs);
  }
  csFinish() {
    const cs = this.cs; if (!cs) return false;
    if (cs.nodes.length < 3) { this.cb.toast?.(t('cs.need')); return false; }
    if (this.csCost() > this.money()) { this.cb.toast?.(t('build.nomoney')); return false; }
    let n = 1; for (const o of this.objs.values()) if (o.type === 'coaster') n++;
    const color = COASTER_COLORS[(n - 1) % COASTER_COLORS.length];
    const nodes = cs.nodes.map((a) => [...a]);
    const ob = this.addCoaster(nodes, color, 5, String(n));
    if (!ob) return false;
    ob.price = Math.max(2, Math.round(1 + ob.exc * 0.55));
    this.connectOne(ob); this.setTool({ type: 'select' }); this.cb.toast?.(t('cs.done')); this.cb.sfx?.('build');
    this.selected = ob; this.cb.select?.(ob);
    return true;
  }
  updateCsVisual() {
    const cs = this.cs; this.csPts.clear();
    if (!cs) { this.csLine.visible = false; return; }
    const nodes = [...cs.nodes]; if (cs.hover) nodes.push(cs.hover);
    nodes.forEach((n, i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(i === 0 ? 0.55 : 0.35, 8, 6), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x35b6ff : (i === cs.nodes.length ? 0xf2b533 : 0xff3b6b) }));
      const p = nodeVec(n); m.position.copy(p); this.csPts.add(m);
      const gy = this.groundAt(n[0] + 0.5, n[1] + 0.5);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, Math.max(0.1, p.y - gy), 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
      st.position.set(p.x, (p.y + gy) / 2, p.z); this.csPts.add(st);
    });
    if (nodes.length >= 2) {
      const c = new THREE.CatmullRomCurve3(nodes.map(nodeVec), false, 'centripetal'); const pts = c.getPoints(nodes.length * 14);
      this.csLine.geometry.dispose(); this.csLine.geometry = new THREE.BufferGeometry().setFromPoints(pts); this.csLine.visible = true;
    } else this.csLine.visible = false;
  }

  // ---------- 입력 / 카메라 ----------
  bindInput() {
    const cv = this.canvas; this.ptrs = new Map();
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.setMouse(e); this.pickGround();
      if (this.ptrs.size >= 2) { this.dragging = null; this.painting = false; return; }
      const cam = e.button === 2 || e.button === 1 || e.shiftKey;
      const touch = e.pointerType === 'touch';
      this.dragging = { cam, pan: e.button === 1 || e.shiftKey, sx: e.clientX, sy: e.clientY, moved: false, touch };
      if (!cam && e.button === 0) {
        this.painting = true; this.lastEdit = null; this.lastPathTile = null;
        const passive = touch && (!this.tool || TOUCH_PASSIVE.includes(this.tool.type));
        if (!passive) this.act(false);
      }
    });
    cv.addEventListener('pointermove', (e) => {
      const prev = this.ptrs.get(e.pointerId); this.setMouse(e);
      if (prev) {
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
        if (this.ptrs.size >= 2) this.gestureMove(e, prev);
        else if (this.dragging) {
          const d = this.dragging; if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 4) d.moved = true;
          if ((d.cam || this.playMode) && !d.pan) { this.cam.yaw -= dx * 0.006; this.cam.pitch = clamp(this.cam.pitch + dy * 0.005, 0.25, 1.45); }
          else if (d.pan || (d.touch && d.moved && (!this.tool || TOUCH_PASSIVE.includes(this.tool.type)))) this.panScreen(dx, dy);
        }
        prev.x = e.clientX; prev.y = e.clientY;
      }
      this.pickGround();
      if (this.painting && this.dragging && !this.dragging.cam && this.ptrs.size < 2 && !(this.dragging.touch && (!this.tool || TOUCH_PASSIVE.includes(this.tool.type)))) {
        if (this.tool && ['path', 'raise', 'lower', 'bulldoze'].includes(this.tool.type)) this.act(true);
      }
    });
    const up = (e) => {
      this.ptrs.delete(e.pointerId);
      const d = this.dragging;
      if (d && !d.moved && d.touch && (!this.tool || this.tool.type === 'select') && this.ptrs.size === 0) { this.setMouse(e); this.pickGround(); const keep = this.tool; this.tool = { type: 'select' }; this.act(false); this.tool = keep || this.tool; }
      this.painting = false; this.dragging = null; this.lastEdit = null; this.lastPathTile = null;
      if (this.terrainDirty) { this.terrainDirty = false; for (const o of this.objs.values()) if (o.type === 'coaster') this.buildCoasterVisual(o); }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.cam.dist = clamp(this.cam.dist * (1 + Math.sign(e.deltaY) * 0.1), this.playMode ? 4 : 12, 900); }, { passive: false });
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const k = e.key.toLowerCase(); this.keys[k] = true;
      if (this.playMode && (k === 'e' || k === 'enter' || k === 'f')) { e.preventDefault(); this.playerInteract(); }
      if (k === 'r') this.rot = (this.rot + 1) % 4;
      if (k === 'escape') { if (this.pov) this.setPov(null); this.setTool({ type: 'select' }); }
      if (k === 'v' && this.playMode) { this.povAuto = !this.povAuto; this.cb.toast?.(t(this.povAuto ? 'pov.auto.on' : 'pov.auto.off')); }
      if (k === '[') this.csSetH(-1);
      if (k === ']') this.csSetH(1);
      if (k === ' ') { e.preventDefault(); this.cb.togglePause?.(); }
    });
    addEventListener('keyup', (e) => { this.keys[e.key.toLowerCase()] = false; });
  }
  setMouse(e) { const r = this.canvas.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
  pickGround() {
    this.raycaster.setFromCamera(this.mouse, this.camera);
    const h = this.raycaster.intersectObject(this.terrain, false)[0];
    this.hit = h ? h.point : null;
  }
  panScreen(dx, dy) {
    const s = this.cam.dist * 0.0016, c = Math.cos(this.cam.yaw), sn = Math.sin(this.cam.yaw);
    this.cam.x -= (dx * c + dy * sn) * s; this.cam.z -= (-dx * sn + dy * c) * s; this.clampCam();
  }
  gestureMove(e, prev) {
    const other = [...this.ptrs.entries()].find(([id]) => id !== e.pointerId)?.[1]; if (!other) return;
    const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
    if (d0 > 0 && d1 > 0) this.cam.dist = clamp(this.cam.dist * (d0 / d1), 12, 900);
    this.panScreen((e.clientX - prev.x) * 0.5, (e.clientY - prev.y) * 0.5);
    const a0 = Math.atan2(prev.y - other.y, prev.x - other.x), a1 = Math.atan2(e.clientY - other.y, e.clientX - other.x); let da = a1 - a0; da = Math.atan2(Math.sin(da), Math.cos(da)); this.cam.yaw -= da;
  }
  rotateCam(a) { this.cam.yaw += a; }
  tiltCam(a) { this.cam.pitch = clamp(this.cam.pitch + a, 0.25, 1.45); }
  zoomCam(f) { this.cam.dist = clamp(this.cam.dist * f, this.playMode ? 4 : 12, 900); }
  clampCam() { this.cam.x = clamp(this.cam.x, 0, N * TS); this.cam.z = clamp(this.cam.z, 0, N * TS); }
  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.post.setSize(w, h);
  }
  applyOptions() {
    this.renderer.shadowMap.enabled = this.opt.shadows; this.sun.castShadow = this.opt.shadows;
    this.basePR = this.opt.quality === 'low' ? 1 : Math.min(devicePixelRatio, 2);
    this.renderer.setPixelRatio(this.basePR);
    this.post.setLevel(['ultra', 'high', 'mid', 'low'].includes(this.opt.quality) ? this.opt.quality : 'high');
    this.resScale = 1; this._fAcc = 0; this._fN = 0; this._fCool = 2;
    const sz = this.opt.quality === 'low' ? 1024 : 2048; this.sun.shadow.mapSize.set(sz, sz);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }

  // ---------- 렌더 ----------
  start() {
    if (this.running) return; this.running = true; this.last = performance.now();
    const loop = (now) => { if (!this.running) return; requestAnimationFrame(loop); const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.frame(dt); };
    requestAnimationFrame(loop);
  }
  stop() { this.running = false; }
  frame(dt) {
    const k = this.keys, sp = this.cam.dist * 0.9 * dt, c = Math.cos(this.cam.yaw), s = Math.sin(this.cam.yaw);
    let mx = 0, mz = 0; if (k.w || k.arrowup) mz -= 1; if (k.s || k.arrowdown) mz += 1; if (k.a || k.arrowleft) mx -= 1; if (k.d || k.arrowright) mx += 1;
    if ((mx || mz) && !this.playMode) { this.cam.x += (mx * c + mz * s) * sp; this.cam.z += (-mx * s + mz * c) * sp; this.clampCam(); }
    if (k.q) this.cam.yaw += dt * 1.6; if ((k.e && !this.playMode) || (k.r && this.playMode)) this.cam.yaw -= dt * 1.6;
    if (this.playMode) this.updatePlayer(dt);
    const cd = this.cam, cp = Math.cos(cd.pitch); let ty = this.heightAt(cd.x, cd.z);
    if (this.camFocusY !== null) ty = this.camFocusY; else if (this.playMode) ty += 1.1;
    this.camera.position.set(cd.x + Math.sin(cd.yaw) * cp * cd.dist, ty + Math.sin(cd.pitch) * cd.dist, cd.z + Math.cos(cd.yaw) * cp * cd.dist);
    this.camera.lookAt(cd.x, ty, cd.z);
    this.applyPov(dt);
    if (this.speed > 0) { let rem = dt * this.speed; while (rem > 0) { const d = Math.min(0.2, rem); this.tick(d); rem -= d; } }
    this.updateHover();
    this.animate(dt); this.updateFx(dt);
    this.updateLighting();
    this.adaptRes(dt);
    this.post.render(dt);
  }
  animate(dt = 0.016) {
    for (const o of this.objs.values()) {
      if (o.model) o.model.update(this.time + o.id * 3, o.state === 'run' && !o.broken);
      if (o.model?.setAim && o.launch) { o.recoil = Math.max(0, (o.recoil || 0) - dt * 3); o.model.setAim(this.aimYaw(o), o.launch.pitch * Math.PI / 180, o.recoil); }
      if (o.type === 'coaster') {
        const an = o.an; const s = o.state === 'run' ? arcAtTime(an, Math.min(o.runT, an.rideTime)) : 0;
        o.train.cars.forEach((car, i) => placeCar(car, an, s - i * 1.75));
        const occ = o.riding.length > 0; o.train.cars.forEach((car) => { car.userData.riders.visible = occ; });
      }
    }
    let n = 0; const m = this._m, L = this._l, Rm = this._r, col = this._c, sv = this._s; const all = [...this.guests, ...this.walkers];
    const parts = this.gParts, cap = MAX_GUESTS + 40; const eul = this._e || (this._e = new THREE.Euler());
    const draw = (g, gx, y, gz, sc, swing) => {
      for (const p of parts) {
        if (p.hx !== undefined) { L.makeTranslation(p.hx, p.hy, 0); Rm.makeRotationX(swing * p.sw); L.multiply(Rm); Rm.multiplyMatrices(m, L); p.mesh.setMatrixAt(n, Rm); }
        else p.mesh.setMatrixAt(n, m);
        const hex = p.c === 'shirt' ? (g.sick > 0 ? 0x9ac46a : g.shirt) : g[p.c];
        p.mesh.setColorAt(n, col.setHex(hex));
      }
      n++;
    };
    for (const g of all) {
      if (g.state === 'riding' || g.state === 'fly' || g.hide || n >= cap) continue;
      const qi = g.state === 'queue' && g.qobj ? Math.max(0, g.qobj.queue.indexOf(g)) : 0;
      const gx = g.x + (g.state === 'queue' ? ((qi % 4) - 1.5) * 0.35 : 0), gz = g.z + (g.state === 'queue' ? Math.floor(qi / 4) * 0.35 : 0);
      const moving = g.ntx >= 0;
      const y = this.heightAt(gx, gz) + 0.06 + (moving ? Math.abs(Math.sin(g.bob)) * 0.05 : 0);
      const sc = g.staff ? 1.12 : 0.9 + (g.off + 0.45) * 0.22;
      m.makeRotationY(g.face || 0); m.scale(sv.set(sc, sc, sc)); m.setPosition(gx, y, gz);
      draw(g, gx, y, gz, sc, moving ? Math.sin(g.bob) * 0.75 : (g.state === 'queue' ? Math.sin(this.time * 1.5 + g.bob) * 0.05 : 0));
    }
    const pl = this.player;
    if (pl && (pl.state === 'player' || pl.state === 'queue') && n < cap) {
      const qi = pl.state === 'queue' && pl.qobj ? Math.max(0, pl.qobj.queue.indexOf(pl)) : 0;
      const px = pl.x + (pl.state === 'queue' ? ((qi % 4) - 1.5) * 0.35 : 0), pz = pl.z + (pl.state === 'queue' ? Math.floor(qi / 4) * 0.35 : 0);
      const py = this.heightAt(px, pz) + 0.06 + (pl.moving ? Math.abs(Math.sin(pl.bob)) * 0.05 : 0);
      m.makeRotationY(pl.face || 0); m.scale(sv.set(1.05, 1.05, 1.05)); m.setPosition(px, py, pz);
      draw(pl, px, py, pz, 1.05, pl.moving ? Math.sin(pl.bob) * 0.8 : 0);
      this.marker.visible = true; this.marker.position.set(px, py + 1.9 + Math.sin(this.time * 4) * 0.08, pz);
    } else this.marker.visible = false;
    for (const f of this.flyers) {
      if (n >= cap) break;
      m.makeRotationFromEuler(eul.set(f.rx, f.ry, f.rz)); m.scale(sv.set(1, 1, 1)); m.setPosition(f.x, f.y, f.z);
      draw(f.g, f.x, f.y, f.z, 1, Math.sin(this.time * 14) * 1.1);
    }
    for (const p of parts) { p.mesh.count = n; p.mesh.instanceMatrix.needsUpdate = true; if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true; }
  }
  updateLighting() {
    const hour = (6 + this.tod * 24) % 24;
    const ang = ((hour - 6) / 12) * Math.PI;
    const elev = Math.sin(ang);
    const day = clamp(elev * 1.6 + 0.25, 0.22, 1);
    this.sun.position.set(this.cam.x + Math.cos(ang) * 60, Math.max(8, elev * 70 + 8), this.cam.z + 30);
    this.sun.target.position.set(this.cam.x, 0, this.cam.z);
    this.sun.intensity = 0.25 + day * 1.6; this.hemi.intensity = 0.45 + day * 0.8;
    const sky = new THREE.Color(0x2a3d6b).lerp(new THREE.Color(0x9fd3f0), day);
    if (elev > 0 && elev < 0.25) sky.lerp(new THREE.Color(0xf2a671), (0.25 - elev) / 0.25 * 0.5);
    this.scene.background.copy(sky); this.scene.fog.color.copy(sky);
    const top = this._top.set(0x0a1230).lerp(this._skyC.set(0x4a93da), day); if (elev > 0 && elev < 0.25) top.lerp(this._skyC.set(0x6f7fb8), (0.25 - elev) / 0.25 * 0.35);
    this._sunDir.set(Math.cos(ang), elev, 0.35).normalize();
    this.sky.update(this.camera.position, { top, horizon: sky, sunDir: this._sunDir, sunCol: this._skyC.set(elev < 0.3 ? 0xffb070 : 0xfff0cc), time: this.time, day, cloud: 0.52 });
    const night = day < 0.35;
    if (night !== this.wasNight) {
      this.wasNight = night;
      for (const o of this.objs.values()) if (o.lamp) o.lamp.material = mat(0xfff2b8, { emissive: 0xffd36a, emissiveIntensity: night ? 1.4 : 0.1 });
    }
    this.hourNow = hour;
  }
  // 자동 해상도: 프레임이 느리면 렌더 해상도를 낮추고, 여유가 있으면 다시 올린다
  adaptRes(dt) {
    if (this.opt.autoRes === false) { if ((this.resScale || 1) !== 1) { this.resScale = 1; this.applyRes(); } return; }
    this._fAcc += dt; this._fN++; this._fCool -= dt;
    if (this._fN < 40) return;
    const avg = this._fAcc / this._fN; this._fAcc = 0; this._fN = 0;
    if (this._fCool > 0) return;
    const s0 = this.resScale || 1; let s = s0;
    if (avg > 0.024 && s > 0.5) s = Math.max(0.5, s - 0.12); else if (avg < 0.0145 && s < 1) s = Math.min(1, s + 0.06);
    if (s !== s0) { this.resScale = s; this._fCool = 1.2; this.applyRes(); }
  }
  applyRes() { this.renderer.setPixelRatio((this.basePR || 1) * (this.resScale || 1)); this.resize(); }
  capture(w = 320, h = 180) {
    this.post.render(0);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const cx = c.getContext('2d');
    const sw = this.canvas.width, sh = this.canvas.height; const ar = w / h; let cw = sw, ch = sw / ar; if (ch > sh) { ch = sh; cw = sh * ar; }
    cx.drawImage(this.canvas, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.7);
  }

  // ---------- 저장 / 불러오기 ----------
  serialize() {
    const objs = []; const coasters = [];
    for (const o of this.objs.values()) {
      if (o.type === 'gate') continue;
      if (o.type === 'coaster') coasters.push({ nodes: o.nodes, color: o.color, price: o.price, name: o.name, open: o.open, boost: o.boost || 0 });
      else objs.push([o.type, o.x, o.z, o.r, o.price, o.open ? 1 : 0, o.hgt || 0, o.launch || 0]);
    }
    let hs = ''; for (let i = 0; i < this.heights.length; i++) hs += String.fromCharCode(48 + this.heights[i]);
    let ps = ''; for (let i = 0; i < this.path.length; i++) ps += String(this.path[i] || 0);
    return { v: SAVE_VERSION, name: this.parkName, mode: this.mode, cash: this.cash, day: this.day, tod: this.tod, ticket: this.ticket, bargainAll: this.bargainAll, staff: this.staff,
      stats: { income: this.stats.income, expense: this.stats.expense, totalGuests: this.stats.totalGuests, rating: this.stats.rating }, goalDone: this.goalDone, litter: this.litter, hs, ps, objs, coasters, cam: this.cam, saved: Date.now() };
  }
  load(d) {
    this.newGame({ mode: d.mode, name: d.name, startCash: d.cash, spawnMult: this.spawnMult }, true);
    this.cash = d.cash; this.bargainAll = !!d.bargainAll; this.day = d.day || 1; this.tod = d.tod ?? 0.1; this.ticket = d.ticket ?? 8; this.staff = d.staff || { jan: 0, mech: 0 };
    Object.assign(this.stats, d.stats || {}); this.goalDone = d.goalDone || {}; this.litter = d.litter || 0;
    for (let i = 0; i < this.heights.length && i < d.hs.length; i++) this.heights[i] = clamp(d.hs.charCodeAt(i) - 48, 0, MAXH);
    for (let i = 0; i < this.path.length; i++) this.path[i] = Math.min(5, +d.ps[i] || 0);
    this.refreshTerrain(); this.rebuildPathMesh();
    for (const a of d.objs || []) { const o = this.addObject(a[0], a[1], a[2], a[3], { price: a[4], height: a[6] || undefined, launch: a[7] || undefined }, true); if (o) o.open = a[5] !== 0; }
    for (const c of d.coasters || []) { const o = this.addCoaster(c.nodes, c.color, c.price, c.name, true, c.boost || 0); if (o) o.open = c.open !== false; }
    this.rebuildPathMesh(); this.recomputeAccess(); this.syncStaff();
    if (d.cam) this.cam = { ...d.cam };
    this.cb.hud?.();
  }
}
