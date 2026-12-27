// Roblox 장소 파일(.rbxlx) 생성기: node roblox/gen.mjs
// 웹 게임의 코스터 해석(src/coaster.js)을 그대로 써서 트랙·지지탑·운행 데이터를 만든다.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import { analyze } from '../src/coaster.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = 3;                 // 1m = 3 스터드
const YOFF = 2;              // 지면에서 트랙 기준 높이 보정(스터드)
const GROUND_M = 2.5;        // 웹 게임의 평지 높이(m)
const toR = (v) => new THREE.Vector3(v.x * S, (v.y - GROUND_M) * S + YOFF, v.z * S);

// ---------- XML 도우미 ----------
let ref = 0; const nid = () => 'RBX' + (ref++);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const f = (v) => (Math.abs(v) < 1e-7 ? '0' : (+v.toFixed(4)).toString());
const col = (hex) => (0xff000000 + hex) >>> 0;
const MAT = { plastic: 256, smooth: 272, metal: 1088, concrete: 816, grass: 1280, neon: 288, slate: 800, wood: 512, brick: 848 };

function cframe(p, X, Y, Z) {
  return `<CoordinateFrame name="CFrame"><X>${f(p.x)}</X><Y>${f(p.y)}</Y><Z>${f(p.z)}</Z><R00>${f(X.x)}</R00><R01>${f(Y.x)}</R01><R02>${f(Z.x)}</R02><R10>${f(X.y)}</R10><R11>${f(Y.y)}</R11><R12>${f(Z.y)}</R12><R20>${f(X.z)}</R20><R21>${f(Y.z)}</R21><R22>${f(Z.z)}</R22></CoordinateFrame>`;
}
const IDX = new THREE.Vector3(1, 0, 0), IDY = new THREE.Vector3(0, 1, 0), IDZ = new THREE.Vector3(0, 0, 1);
let partCount = 0;
function part(o) {
  partCount++;
  const X = o.X || IDX, Y = o.Y || IDY, Z = o.Z || IDZ;
  const cls = o.cls || 'Part';
  return `<Item class="${cls}" referent="${nid()}"><Properties><string name="Name">${esc(o.name || 'P')}</string><bool name="Anchored">true</bool>` +
    cframe(o.pos, X, Y, Z) + `<Vector3 name="size"><X>${f(o.size[0])}</X><Y>${f(o.size[1])}</Y><Z>${f(o.size[2])}</Z></Vector3>` +
    `<Color3uint8 name="Color3uint8">${col(o.color ?? 0xa3a2a5)}</Color3uint8><token name="Material">${MAT[o.mat || 'smooth']}</token>` +
    (o.shape !== undefined ? `<token name="shape">${o.shape}</token>` : '') + (o.collide === false ? '<bool name="CanCollide">false</bool>' : '') +
    (o.transp ? `<float name="Transparency">${o.transp}</float>` : '') + (o.extraProps || '') + `</Properties>${o.children || ''}</Item>`;
}
const folder = (name, inner) => `<Item class="Folder" referent="${nid()}"><Properties><string name="Name">${esc(name)}</string></Properties>${inner}</Item>`;
const script = (cls, name, src) => `<Item class="${cls}" referent="${nid()}"><Properties><string name="Name">${esc(name)}</string><ProtectedString name="Source"><![CDATA[${src}]]></ProtectedString></Properties></Item>`;
function sign(text, pos, size, bg, fg, face = 5, X, Y, Z) {
  const gui = `<Item class="SurfaceGui" referent="${nid()}"><Properties><string name="Name">Sign</string><token name="Face">${face}</token><token name="SizingMode">0</token><Vector2 name="CanvasSize"><X>600</X><Y>${Math.round(600 * size[1] / size[0])}</Y></Vector2></Properties>` +
    `<Item class="TextLabel" referent="${nid()}"><Properties><string name="Name">L</string><UDim2 name="Size"><XS>1</XS><XO>0</XO><YS>1</YS><YO>0</YO></UDim2><string name="Text">${esc(text)}</string><bool name="TextScaled">true</bool>` +
    `<Color3 name="BackgroundColor3"><R>${(bg >> 16 & 255) / 255}</R><G>${(bg >> 8 & 255) / 255}</G><B>${(bg & 255) / 255}</B></Color3><Color3 name="TextColor3"><R>${(fg >> 16 & 255) / 255}</R><G>${(fg >> 8 & 255) / 255}</G><B>${(fg & 255) / 255}</B></Color3><token name="Font">4</token></Properties></Item></Item>`;
  return part({ name: 'Sign', pos, size, color: bg, X, Y, Z, children: gui });
}
// 두 점 사이를 잇는 막대(부재)
function member(a, b, thick, color, mat, name = 'M') {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length(); if (L < 0.05) return '';
  const Y = d.clone().divideScalar(L); const ref0 = Math.abs(Y.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const X = new THREE.Vector3().crossVectors(Y, ref0).normalize(); const Z = new THREE.Vector3().crossVectors(X, Y);
  return part({ name, pos: a.clone().add(b).multiplyScalar(0.5), size: [thick, L, thick], color, mat, X, Y, Z });
}

// ---------- 코스터 정의 (미친 롤러코스터 맵과 동일) ----------
const flat = () => GROUND_M;
const gl = () => Math.ceil(GROUND_M / 0.5);
const mk = (list) => list.map((a, i) => [a[0], a[1], i === 0 ? gl() + 1 : Math.max(a[2], gl() + 2)]);
const uniq = (L) => { const seen = new Set(); return L.filter((a) => { const k = a[0] + ',' + a[1]; if (seen.has(k)) return false; seen.add(k); return true; }); };
const A = [[29, 40, 0], [34, 39, 10], [38, 36, 14], [35, 31, 18]];
for (let k = 0; k < 16; k++) { const th = (120 + 45 * k) * Math.PI / 180, r = 7 - 0.12 * k; A.push([Math.round(36 + r * Math.cos(th)), Math.round(22 + r * Math.sin(th)), 20 + 45 * k]); }
A.push([34, 26, 712], [32, 25, 690], [31, 24, 540], [30, 23, 320], [29, 21, 130], [27, 18, 30], [27, 13, 7], [32, 9, 30], [38, 9, 70], [43, 14, 100],
  [45, 22, 170], [45, 30, 60], [42, 36, 120], [37, 44, 30], [32, 44, 70], [29, 43, 20]);
const B = [[20, 10, 0], [14, 9, 10], [8, 7, 40], [4, 13, 160], [7, 21, 60], [4, 29, 200], [8, 37, 70], [5, 43, 22], [13, 45, 90], [19, 41, 30], [20, 34, 100], [14, 28, 40], [18, 20, 120], [20, 14, 22]];
const COASTERS = [
  { name: 'Tower', title: '타워 (수직 낙하)', nodes: mk(uniq(A)), boost: 0, color: 0xe0332e },
  { name: 'Rocket', title: '로켓 (초고속 발사)', nodes: mk(uniq(B)), boost: 68, color: 0x2f7fd0 },
];

const STEP = 4;           // 트랙 부품 하나가 덮는 샘플 수
const LIFT_V = 16;        // 리프트(오르막) 구간 속도 m/s — 웹 게임보다 빠르게 해서 대기 시간을 줄임
const world = []; const trackXml = []; const supportXml = []; const stationXml = []; const dataLua = [];

for (const c of COASTERS) {
  const an = analyze(c.nodes, flat, c.boost);
  const { n, ds, pts, T, U, ip } = an;
  // 시간표: 리프트 구간은 최소 LIFT_V, 이후는 에너지 기반 속도
  const Tm = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) { let v = (an.v[i] + an.v[(i + 1) % n]) * 0.5; if (i < ip && c.boost === 0 && (pts[(i + 1) % n].y - pts[i].y) / ds > 0.03) v = Math.max(v, LIFT_V); Tm[i + 1] = Tm[i] + ds / Math.max(1.2, v); }
  const P = pts.map(toR);
  const Rr = (i) => new THREE.Vector3().crossVectors(U[i], T[i]).normalize(); // 오른쪽
  // 레일/척추/침목
  const parts = [];
  const GAUGE = 2.9;
  for (let i = 0; i < n; i += STEP) {
    const j = Math.min(n, i + STEP), jj = j % n; const mid = Math.floor((i + j) / 2) % n;
    const a = P[i], b = P[jj]; const len = a.distanceTo(b) * 1.04 + 0.2;
    const X = Rr(mid), Y = U[mid].clone(), Z = T[mid].clone();
    const m = a.clone().add(b).multiplyScalar(0.5);
    for (const s of [-1, 1]) parts.push(part({ name: 'Rail', pos: m.clone().addScaledVector(X, s * GAUGE).addScaledVector(Y, 0.06), size: [0.7, 0.7, len], color: c.color, mat: 'metal', X, Y, Z, collide: false }));
    parts.push(part({ name: 'Spine', pos: m.clone().addScaledVector(Y, -1.0), size: [1.1, 1.1, len], color: 0x3d4650, mat: 'metal', X, Y, Z, collide: false }));
    if ((i / STEP) % 2 === 0) parts.push(part({ name: 'Tie', pos: m.clone().addScaledVector(Y, -0.45), size: [GAUGE * 2, 0.35, 0.5], color: 0x3d4650, mat: 'metal', X, Y, Z, collide: false }));
  }
  trackXml.push(folder('Track_' + c.name, parts.join('')));

  // 지지탑 (같은 칸에서 가장 높은 곳 하나만)
  const sup = []; const best = new Map(); const sstep = Math.max(1, Math.round(3.6 / ds));
  for (let i = 0; i < n; i += sstep) { const cs = pts[i].y > 40 ? 10 : (pts[i].y > 14 ? 5 : 3.2); const key = cs + ':' + Math.round(pts[i].x / cs) + ',' + Math.round(pts[i].z / cs); const b = best.get(key); if (b === undefined || pts[i].y > pts[b].y) best.set(key, i); }
  for (const i of best.values()) {
    const p = P[i], top = p.y - 2.2, h = top; if (h < 3) continue;
    let lx = Rr(i).x, lz = Rr(i).z; const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
    const wt = 2.0, wb = wt + Math.min(20, h * 0.035);
    const At = new THREE.Vector3(p.x + lx * wt, top, p.z + lz * wt), Bt = new THREE.Vector3(p.x - lx * wt, top, p.z - lz * wt);
    const Ab = new THREE.Vector3(p.x + lx * wb, 0, p.z + lz * wb), Bb = new THREE.Vector3(p.x - lx * wb, 0, p.z - lz * wb);
    const th = 0.6 + Math.min(1.6, h * 0.004), SC = 0xe6e1d2;
    sup.push(member(Ab, At, th, SC, 'metal', 'Leg'), member(Bb, Bt, th, SC, 'metal', 'Leg'), member(At, Bt, 0.5, SC, 'metal', 'Beam'));
    sup.push(member(new THREE.Vector3(p.x, top, p.z), p.clone().addScaledVector(U[i], -1.0), 0.5, SC, 'metal', 'Stub'));
    const lv = Math.max(1, Math.min(60, Math.round(h / (8 + h * 0.03))));
    const at = (a, b2, k) => a.clone().lerp(b2, k);
    for (let k = 0; k < lv; k++) {
      const f0 = k / lv, f1 = (k + 1) / lv; const a0 = at(Ab, At, f0), a1 = at(Ab, At, f1), b0 = at(Bb, Bt, f0), b1 = at(Bb, Bt, f1);
      if (k > 0) sup.push(member(a0, b0, 0.4, SC, 'metal', 'Brace'));
      sup.push(member(a0, b1, 0.3, SC, 'metal', 'X'), member(b0, a1, 0.3, SC, 'metal', 'X'));
    }
    sup.push(part({ name: 'Foot', pos: new THREE.Vector3(p.x, 0.4, p.z), size: [wb * 2 + 4, 0.8, 5], color: 0x8d8a82, mat: 'concrete', collide: false, X: new THREE.Vector3(lx, 0, lz), Z: new THREE.Vector3(-lz, 0, lx) }));
  }
  supportXml.push(folder('Supports_' + c.name, sup.join('')));

  // 승강장: 트랙 시작 앞뒤로 양옆 플랫폼 + 계단
  const st = [];
  const sIdx = (k) => ((k % n) + n) % n;
  for (let k = -52; k <= 12; k += 4) {
    const i = sIdx(k), p = P[i], X = Rr(i), Y = U[i], Z = T[i];
    for (const s of [-1, 1]) st.push(part({ name: 'Platform', pos: p.clone().addScaledVector(X, s * 9.2).addScaledVector(Y, 0.4), size: [8.4, 1.2, 4.6 * 1.05 * STEP * 0.5 + 4], color: 0xcfc7b4, mat: 'concrete', X, Y, Z }));
  }
  const i0 = sIdx(-26), p0 = P[i0], X0 = Rr(i0), Z0 = T[i0], Y0 = U[i0];
  const Zh = new THREE.Vector3(Z0.x, 0, Z0.z).normalize(), Xh = new THREE.Vector3().crossVectors(IDY, Zh);
  for (const s of [-1, 1]) for (let k = 1; k <= 4; k++) {
    const topY = Math.max(0.4, p0.y + 1.0 - k * 1.2); const lat = 14.6 + (k - 1) * 2.4; // 지면에서 올라오는 계단
    const sx = Xh.dot(X0) >= 0 ? s : -s;
    st.push(part({ name: 'Step', pos: new THREE.Vector3(p0.x + Xh.x * sx * lat, topY / 2, p0.z + Xh.z * sx * lat), size: [2.4, topY, 18], color: 0xbdb5a3, mat: 'concrete', X: Xh, Y: IDY, Z: Zh }));
  }
  // 승강장 지붕과 표지판
  const roofPos = p0.clone().addScaledVector(Y0, 14);
  st.push(part({ name: 'Roof', pos: roofPos, size: [26, 0.8, 30], color: c.color, mat: 'metal', X: X0, Y: Y0, Z: Z0 }));
  for (const s of [-1, 1]) for (const zz of [-12, 12]) st.push(part({ name: 'Pillar', pos: p0.clone().addScaledVector(X0, s * 12.5).addScaledVector(Z0, zz).addScaledVector(Y0, 7), size: [1, 14, 1], color: 0xe8e2d0, mat: 'metal', X: X0, Y: Y0, Z: Z0 }));
  st.push(sign(c.title, roofPos.clone().addScaledVector(Y0, 2.4).addScaledVector(Z0, 0), [24, 4, 0.6], c.color, 0xffffff, 5, X0.clone().negate(), Y0, Z0.clone().negate()));
  stationXml.push(folder('Station_' + c.name, st.join('')));
  c.station = P[0].clone(); c.stationFwd = T[0].clone();

  // 런타임 데이터: 2샘플마다 1개 (간격 2*ds m)
  const SK = 2, m = Math.ceil(n / SK);
  const flatArr = (get) => { const o = []; for (let k = 0; k < m; k++) { const v = get((k * SK) % n); o.push(f(v.x), f(v.y), f(v.z)); } return '{' + o.join(',') + '}'; };
  const tm = []; for (let k = 0; k < m; k++) tm.push((+Tm[Math.min(n, k * SK)].toFixed(3)).toString());
  dataLua.push(`{ name = "${c.name}", n = ${m}, stepMeters = ${(ds * SK).toFixed(4)}, boost = ${c.boost},\n P = ${flatArr((i) => P[i])},\n U = ${flatArr((i) => U[i])},\n T = ${flatArr((i) => T[i])},\n Tm = {${tm.join(',')}} }`);
  c.stats = { n, len: an.len, vmax: an.stats.maxV * 3.6, height: an.stats.height, time: Tm[n], parts: parts.length, sup: sup.length };
  world.push(c);
}

// ---------- 바닥, 길, 지형 장식 ----------
const deco = [];
const C0 = new THREE.Vector3(48 * S, 0, 48 * S);
for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) deco.push(part({ name: 'Ground', pos: new THREE.Vector3(C0.x + gx * 2000, -1, C0.z + gz * 2000), size: [2000, 2, 2000], color: 0x6aa957, mat: 'grass' }));
// 중앙 대로 (웹 게임과 동일하게 x = 24타일 = 144 스터드)
const roadX = 24 * 2 * S;
const road = (x1, z1, x2, z2, w) => { const a = new THREE.Vector3(x1, 0.15, z1), b = new THREE.Vector3(x2, 0.15, z2); const d = b.clone().sub(a); const L = d.length(); const Z = d.clone().normalize(); const X = new THREE.Vector3().crossVectors(IDY, Z).normalize(); return part({ name: 'Road', pos: a.clone().add(b).multiplyScalar(0.5), size: [w, 0.3, L], color: 0xd7d2c4, mat: 'concrete', X, Y: IDY, Z }); };
deco.push(road(roadX, 4, roadX, 276, 22));
for (const c of world) { const p = c.station; deco.push(road(roadX, p.z - 0.0, p.x, p.z, 14)); }
// 입구 아치와 간판
deco.push(part({ name: 'GateL', pos: new THREE.Vector3(roadX - 16, 14, 8), size: [3, 28, 3], color: 0xd94a4a, mat: 'metal' }), part({ name: 'GateR', pos: new THREE.Vector3(roadX + 16, 14, 8), size: [3, 28, 3], color: 0xd94a4a, mat: 'metal' }));
deco.push(sign('PARKFORGE  CRAZY COASTERS', new THREE.Vector3(roadX, 28, 8), [40, 7, 2], 0x1f4d3a, 0xffffff, 2, IDX, IDY, IDZ));
// 스폰 위치
const spawn = `<Item class="SpawnLocation" referent="${nid()}"><Properties><string name="Name">Spawn</string><bool name="Anchored">true</bool>${cframe(new THREE.Vector3(roadX, 0.6, 30), IDX, IDY, IDZ)}<Vector3 name="size"><X>16</X><Y>1</Y><Z>16</Z></Vector3><Color3uint8 name="Color3uint8">${col(0x35b6ff)}</Color3uint8><bool name="Neutral">true</bool><int name="Duration">0</int></Properties></Item>`;
// 산(큰 공)과 나무
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2 + rnd() * 0.2, r = 520 + rnd() * 400, d = 360 + rnd() * 520; deco.push(part({ name: 'Hill', pos: new THREE.Vector3(C0.x + Math.cos(a) * r, d * 0.12, C0.z + Math.sin(a) * r), size: [d, d * 0.8, d], color: [0x6aa957, 0x5c9a4c, 0x7bb360][k % 3], mat: 'grass', shape: 0 })); }
for (let k = 0; k < 130; k++) {
  const x = rnd() * 288, z = rnd() * 288; if (Math.abs(x - roadX) < 20) continue; if (world.some((c) => Math.hypot(x - c.station.x, z - c.station.z) < 70)) continue;
  const h = 10 + rnd() * 10;
  deco.push(part({ name: 'Trunk', pos: new THREE.Vector3(x, h * 0.3, z), size: [h * 0.6, 2, 2], color: 0x7a5b3a, mat: 'wood', shape: 2, X: IDY.clone().negate(), Y: IDX, Z: IDZ }));
  deco.push(part({ name: 'Leaves', pos: new THREE.Vector3(x, h * 0.75, z), size: [h * 0.7, h * 0.8, h * 0.7], color: [0x3f8f3a, 0x2f7a35, 0x4aa044][k % 3], mat: 'grass', shape: 0 }));
}
for (let z = 20; z < 270; z += 28) for (const s of [-1, 1]) {
  deco.push(part({ name: 'LampPole', pos: new THREE.Vector3(roadX + s * 14, 7, z), size: [0.8, 14, 0.8], color: 0x444b55, mat: 'metal' }), part({ name: 'LampHead', pos: new THREE.Vector3(roadX + s * 14, 14.5, z), size: [2.4, 1.2, 2.4], color: 0xfff2b8, mat: 'neon' }));
}

// ---------- 조명 ----------
const lighting = `<Item class="Lighting" referent="${nid()}"><Properties><string name="Name">Lighting</string><float name="ClockTime">15.5</float><float name="Brightness">3</float><float name="ExposureCompensation">0.2</float><float name="GeographicLatitude">37</float><Color3 name="OutdoorAmbient"><R>0.55</R><G>0.6</G><B>0.65</B></Color3><Color3 name="Ambient"><R>0.35</R><G>0.4</G><B>0.45</B></Color3></Properties>` +
  `<Item class="Atmosphere" referent="${nid()}"><Properties><string name="Name">Atmosphere</string><float name="Density">0.3</float><float name="Haze">1.2</float><float name="Offset">0.25</float></Properties></Item>` +
  `<Item class="BloomEffect" referent="${nid()}"><Properties><string name="Name">Bloom</string><float name="Intensity">0.5</float><float name="Size">28</float><float name="Threshold">1.6</float></Properties></Item>` +
  `<Item class="SunRaysEffect" referent="${nid()}"><Properties><string name="Name">SunRays</string><float name="Intensity">0.12</float><float name="Spread">0.8</float></Properties></Item>` +
  `<Item class="ColorCorrectionEffect" referent="${nid()}"><Properties><string name="Name">Color</string><float name="Saturation">0.12</float><float name="Contrast">0.08</float></Properties></Item></Item>`;

const dataSrc = `-- 자동 생성됨 (roblox/gen.mjs). 코스터 트랙 데이터: 스터드 좌표.\nreturn {\n${dataLua.join(',\n')}\n}\n`;
const runner = fs.readFileSync(path.join(HERE, 'src/CoasterRunner.lua'), 'utf8');
const speedo = fs.readFileSync(path.join(HERE, 'src/Speedometer.lua'), 'utf8');
for (const [nm, s] of [['runner', runner], ['speedo', speedo], ['data', dataSrc]]) if (s.includes(']]>')) throw new Error(nm + ' contains ]]>');

const workspace = `<Item class="Workspace" referent="${nid()}"><Properties><string name="Name">Workspace</string></Properties>` +
  folder('Park', folder('Decor', deco.join('')) + stationXml.join('') + trackXml.join('') + supportXml.join('')) + spawn + `</Item>`;
const sss = `<Item class="ServerScriptService" referent="${nid()}"><Properties><string name="Name">ServerScriptService</string></Properties>` + script('ModuleScript', 'CoasterData', dataSrc) + script('Script', 'CoasterRunner', runner) + `</Item>`;
const starter = `<Item class="StarterPlayer" referent="${nid()}"><Properties><string name="Name">StarterPlayer</string></Properties><Item class="StarterPlayerScripts" referent="${nid()}"><Properties><string name="Name">StarterPlayerScripts</string></Properties>${script('LocalScript', 'Speedometer', speedo)}</Item></Item>`;

const xml = `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">\n<Meta name="ExplicitAutoJoints">true</Meta>\n${workspace}\n${lighting}\n${sss}\n${starter}\n</roblox>\n`;
const out = path.join(HERE, 'CrazyCoasterPark.rbxlx');
fs.writeFileSync(out, xml);
fs.writeFileSync(path.join(HERE, 'src/CoasterData.generated.lua'), dataSrc);
console.log('저장:', out, (xml.length / 1048576).toFixed(1) + ' MB', '부품', partCount);
for (const c of world) console.log(c.name, JSON.stringify({ ...c.stats, len: Math.round(c.stats.len), vmax: Math.round(c.stats.vmax), height: Math.round(c.stats.height), time: Math.round(c.stats.time) }));
