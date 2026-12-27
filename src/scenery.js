// 공원 바깥 배경: 숲, 언덕, 울타리 (장식용, 인스턴싱)
import * as THREE from 'three';
import { N, TS } from './data.js';
export function buildBackdrop(scene) {
  const g = new THREE.Group(); const R = N * TS, C = R / 2;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mk = (geo, color, n) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 }), n); m.castShadow = true; m.receiveShadow = true; return m; };
  const crowns = mk(new THREE.ConeGeometry(1.5, 4.2, 7).translate(0, 3.4, 0), 0x2f7d46, 420);
  const crowns2 = mk(new THREE.IcosahedronGeometry(1.7, 0).translate(0, 2.8, 0), 0x4a9d4f, 220);
  const trunks = mk(new THREE.CylinderGeometry(0.2, 0.3, 1.6, 5).translate(0, 0.8, 0), 0x6b4a2c, 640);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < 640; i++) {
    let x, z, tries = 0;
    do { x = (rnd() - 0.5) * (R + 150); z = (rnd() - 0.5) * (R + 150); tries++; } while (Math.abs(x) < C + 3 && Math.abs(z) < C + 3 && tries < 20);
    if (Math.abs(x) < C + 3 && Math.abs(z) < C + 3) continue;
    const sc = 0.8 + rnd() * 1.1; p.set(x + C, -0.4, z + C); s.set(sc, sc * (0.9 + rnd() * 0.4), sc); q.setFromEuler(new THREE.Euler(0, rnd() * 6, 0));
    m.compose(p, q, s); trunks.setMatrixAt(c++, m);
    if (rnd() < 0.65 && a < 420) crowns.setMatrixAt(a++, m); else if (b < 220) crowns2.setMatrixAt(b++, m);
  }
  trunks.count = c; crowns.count = a; crowns2.count = b; g.add(trunks, crowns, crowns2);
  // 먼 언덕
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x6fa55a, flatShading: true, roughness: 1 });
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + rnd() * 0.2, d = R * 0.5 + 110 + rnd() * 40, r = 40 + rnd() * 35, hgt = 22 + rnd() * 26;
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, hgt, 9), hillMat);
    hill.position.set(C + Math.cos(ang) * d, hgt / 2 - 2, C + Math.sin(ang) * d); hill.scale.y = 1; g.add(hill);
  }
  // 울타리
  const fence = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 0.9, 0.12).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.8 }), N * 4);
  fence.castShadow = true; let f = 0;
  const put = (x, z, ry) => { m.compose(p.set(x, 0.6, z), q.setFromEuler(new THREE.Euler(0, ry, 0)), s.set(1, 1, 1)); fence.setMatrixAt(f++, m); };
  for (let i = 0; i < N; i++) { const t = i * TS + 1; if (Math.abs(t - C) > 3.2) put(t, 0, 0); put(t, R, 0); put(0, t, Math.PI / 2); put(R, t, Math.PI / 2); }
  fence.count = f; g.add(fence);
  scene.add(g); return g;
}
