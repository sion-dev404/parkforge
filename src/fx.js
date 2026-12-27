// 그래픽 분위기: 하늘 돔(그라데이션·태양·구름·별) + 후처리(MSAA, 블룸, 색보정, 비네트)
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const SKY_VS = `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w * 0.9999; // 항상 가장 멀리
}`;
const SKY_FS = `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunCol;
uniform float uTime; uniform float uDay; uniform float uCloud;
varying vec3 vDir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.2, 1.0);
  // 하늘 그라데이션
  vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
  col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.2, d.y));
  // 태양
  float sd = max(dot(d, uSunDir), 0.0);
  float disc = smoothstep(0.9993, 0.9998, sd);
  float glow = pow(sd, 90.0) * 0.55 + pow(sd, 8.0) * 0.18;
  col += uSunCol * (glow * uDay + disc * 3.0 * step(0.0, uSunDir.y + 0.03));
  // 별
  float night = 1.0 - smoothstep(0.1, 0.5, uDay);
  if (night > 0.0 && d.y > 0.0) {
    vec3 q = floor(d * 260.0);
    float s = step(0.9965, hash3(q));
    col += vec3(1.0, 0.95, 0.85) * s * night * (0.6 + 0.4 * sin(uTime * 2.0 + hash3(q) * 40.0));
  }
  // 구름
  if (d.y > 0.01) {
    vec2 uv = d.xz / (d.y + 0.22) * 1.15 + vec2(uTime * 0.012, uTime * 0.005);
    float f = fbm(uv);
    float cov = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.28, f);
    float edge = smoothstep(0.01, 0.22, d.y);
    float lit = clamp(fbm(uv + uSunDir.xz * 0.12) , 0.0, 1.0);
    vec3 cc = mix(vec3(0.78, 0.82, 0.90), vec3(1.0, 0.99, 0.96), clamp(0.5 + (f - lit) * 2.2, 0.0, 1.0));
    cc = mix(cc, uHorizon * 1.1 + 0.15, 0.25) * (0.28 + 0.72 * uDay);
    col = mix(col, cc, cov * edge * 0.92);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(0xfff0cc) },
        uTime: { value: 0 }, uDay: { value: 1 }, uCloud: { value: 0.5 } },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), this.mat);
    this.mesh.renderOrder = -1000; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  update(camPos, o) {
    this.mesh.position.copy(camPos);
    const u = this.mat.uniforms;
    u.uTop.value.copy(o.top); u.uHorizon.value.copy(o.horizon); u.uSunDir.value.copy(o.sunDir);
    u.uSunCol.value.copy(o.sunCol); u.uTime.value = o.time; u.uDay.value = o.day; u.uCloud.value = o.cloud ?? 0.5;
  }
}

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.32 }, uSat: { value: 1.12 }, uCon: { value: 1.06 }, uWarm: { value: 0.035 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uVig, uSat, uCon, uWarm; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb = (c.rgb - 0.18) * uCon + 0.18;
      c.rgb += vec3(uWarm, uWarm * 0.35, -uWarm * 0.6) * smoothstep(0.1, 0.8, l);
      vec2 q = vUv - 0.5; float v = 1.0 - dot(q, q) * uVig * 2.2;
      c.rgb *= clamp(v, 0.0, 1.0);
      gl_FragColor = c;
    }`,
};

// 품질 단계: low = 후처리 없음, mid = MSAA + 색보정, high = + 블룸
export class Post {
  constructor(renderer, scene, camera) { this.r = renderer; this.scene = scene; this.camera = camera; this.level = 'low'; this.c = null; this.w = 1; this.h = 1; }
  setLevel(level) { if (level === this.level && (level === 'low' || this.c)) return; this.level = level; this.dispose(); if (level !== 'low') this.build(); }
  build() {
    const r = this.r, pr = r.getPixelRatio();
    const rt = new THREE.WebGLRenderTarget(this.w * pr, this.h * pr, { type: THREE.HalfFloatType, samples: (this.level === 'high' || this.level === 'ultra') ? 4 : 2 });
    this.c = new EffectComposer(r, rt); this.c.setPixelRatio(pr); this.c.setSize(this.w, this.h);
    this.c.addPass(new RenderPass(this.scene, this.camera));
    if (this.level === 'ultra') {
      this.ao = new GTAOPass(this.scene, this.camera, this.w, this.h);
      this.ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 2, scale: 1.1, samples: 10, distanceFallOff: 1, screenSpaceRadius: false });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 12 });
      this.ao.blendIntensity = 0.9; this.c.addPass(this.ao);
    }
    if (this.level === 'high' || this.level === 'ultra') { this.bloom = new UnrealBloomPass(new THREE.Vector2(this.w / 2, this.h / 2), 0.32, 0.7, 0.92); this.c.addPass(this.bloom); }
    this.grade = new ShaderPass(GRADE); this.c.addPass(this.grade);
    this.c.addPass(new OutputPass());
  }
  setSize(w, h) { this.w = w; this.h = h; if (this.c) { this.c.setPixelRatio(this.r.getPixelRatio()); this.c.setSize(w, h); } }
  render(dt) { if (this.c) this.c.render(dt); else this.r.render(this.scene, this.camera); }
  dispose() { if (this.c) { this.c.renderTarget1?.dispose(); this.c.renderTarget2?.dispose(); this.c.passes.forEach((p) => p.dispose?.()); this.c = null; this.bloom = null; this.grade = null; this.ao = null; } }
}
