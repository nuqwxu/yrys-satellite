import * as THREE from 'three';
const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
/** Небо и Земля под горизонтом: градиент атмосферы, понижение горизонта, облака. */
const SKY_FRAG = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 ground;
  uniform float dip;
  uniform float sharp;
  uniform float cloud;
  varying vec3 vDir;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y + dip;
    vec3 col;
    if (h >= 0.0) {
      col = mix(zenith, horizon, exp(-h * sharp));
    } else {
      float depth = clamp(-h * 5.0, 0.0, 1.0);
      vec3 earth = mix(horizon, ground, smoothstep(0.0, 1.0, depth));
      vec2 uv = d.xz / max(-d.y, 0.04) * 1.6;
      float n = fbm(uv + 3.7);
      float veil = smoothstep(0.52, 0.78, n) * cloud * depth;
      col = mix(earth, vec3(0.93, 0.95, 0.98), veil * 0.85);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

import { lerp } from './train';

/** Небо пульта: те же цвета, что на странице «О проекте», — тёмный верх и синяя полоса у горизонта. */
const SKY_COLORS = {
  zenith: ['#0f2a54', '#07132a', '#010207'],
  horizon: ['#5e96dc', '#4b8be0', '#4f9df0'],
  ground: ['#26333f', '#1f3650', '#23486f'],
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export function makeSky(scene: THREE.Scene) {
    const skyUniforms = {
      zenith: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      ground: { value: new THREE.Color() },
      dip: { value: 0 },
      sharp: { value: 2.2 },
      cloud: { value: 0 },
    };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 48, 32),
      new THREE.ShaderMaterial({ uniforms: skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false }),
    );
    sky.renderOrder = -10;
    scene.add(sky);
    const SKY = {
      zenith: SKY_COLORS.zenith.map((hex) => new THREE.Color(hex)),
      horizon: SKY_COLORS.horizon.map((hex) => new THREE.Color(hex)),
      ground: SKY_COLORS.ground.map((hex) => new THREE.Color(hex)),
    };

    const col3 = (set: THREE.Color[], a: number, out: THREE.Color) => {
      if (a < 0.4) out.lerpColors(set[0], set[1], a / 0.4);
      else out.lerpColors(set[1], set[2], (a - 0.4) / 0.6);
    };

    return { sky, update(alt: number, agl: number) {
      const a = clamp01(alt / 30000);
      col3(SKY.zenith, a, skyUniforms.zenith.value);
      col3(SKY.horizon, a, skyUniforms.horizon.value);
      col3(SKY.ground, clamp01(agl / 4000), skyUniforms.ground.value);
      skyUniforms.sharp.value = lerp(2.2, 16, a * a);
      // геометрическое понижение горизонта: cos(δ) = R / (R + h), для наглядности ×1,6
      skyUniforms.dip.value = Math.sin(Math.acos(6371000 / (6371000 + Math.max(0, alt)))) * 1.6;
      skyUniforms.cloud.value = clamp01((agl - 800) / 2500);
      return a;
    } };
}
