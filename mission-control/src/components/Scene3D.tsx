import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { SimEngine } from '../sim/engine';
import { fmt, useT, type Key } from '../i18n';
import { SceneFallback } from './SceneFallback';

/**
 * 3D-сцена: аэростат → парашют → CubeSat.
 *
 * Показано только то оборудование, которое есть в модели (src/sim/config.ts).
 * Физически обоснованы: диаметр и прозрачность оболочки (растягивается с высотой),
 * цвет неба, понижение горизонта и звёзды (зависят от высоты), раскрытие парашюта.
 * Пропорции связки условные: спутник увеличен относительно аэростата.
 */

type View = 'all' | 'sat' | 'exploded';

const LABELS: { id: string; key: Key; views: View[] }[] = [
  { id: 'balloon', key: 'scene.balloon', views: ['all'] },
  { id: 'parachute', key: 'scene.parachute', views: ['all'] },
  { id: 'cubesat', key: 'scene.cubesat', views: ['all', 'sat'] },
  { id: 'insulation', key: 'scene.insulation', views: ['sat', 'exploded'] },
  { id: 'gps', key: 'scene.gps', views: ['sat', 'exploded'] },
  { id: 'bme', key: 'scene.bme', views: ['sat', 'exploded'] },
  { id: 'antenna', key: 'scene.antenna', views: ['sat', 'exploded'] },
  { id: 'lora', key: 'scene.lora', views: ['exploded'] },
  { id: 'esp32', key: 'scene.esp32', views: ['exploded'] },
  { id: 'sd', key: 'scene.sd', views: ['exploded'] },
  { id: 'battery', key: 'scene.battery', views: ['exploded'] },
];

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
      col = mix(earth, vec3(0.93, 0.95, 0.98), smoothstep(0.52, 0.78, n) * cloud * depth * 0.85);
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function makeCanvasTexture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d')!, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

interface Props {
  engineRef: RefObject<SimEngine>;
  /** режим первого экрана: только спутник на прозрачном фоне, без панели, подписей и масштабирования колесом */
  hero?: boolean;
  /** что показать, если WebGL отказал уже после запуска */
  fallback?: ReactNode;
}

export function Scene3D({ engineRef, hero = false, fallback }: Props) {
  const { t, lang } = useT();
  const hostRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [view, setView] = useState<View>(hero ? 'sat' : 'all');
  // на телефоне подписи не помещаются рядом с моделью — по умолчанию выключены
  const [labels, setLabels] = useState(() => window.innerWidth >= 760);
  const [failed, setFailed] = useState(false);
  const viewRef = useRef<{ view: View; changed: boolean }>({ view: hero ? 'sat' : 'all', changed: true });
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const hudText = useRef({ alt: t('tile.altitude'), d: t('tile.balloonD'), km: t('u.km'), m: t('u.m'), lang });
  hudText.current = { alt: t('tile.altitude'), d: t('tile.balloonD'), km: t('u.km'), m: t('u.m'), lang };

  useEffect(() => {
    viewRef.current = { view, changed: true };
  }, [view]);

  useEffect(() => {
    const host = hostRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: hero });
    } catch {
      setFailed(true); // WebGL выключен или видеодрайвер в чёрном списке
      return;
    }
    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
      setFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const textures: THREE.Texture[] = [];
    const disposeLater = (t: THREE.Texture) => { textures.push(t); return t; };
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 600);
    camera.position.set(11, 9, 22);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.5;
    controls.maxDistance = 45;
    controls.target.set(0, 6, 0);
    // вне экрана сцену не рисуем (и на первом экране, и на пульте): иначе 3D съедало кадры, пока смотришь графики
    let heroVisible = true;
    let heroIO: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined') {
      heroIO = new IntersectionObserver((es) => { heroVisible = es.some((e) => e.isIntersecting); });
      heroIO.observe(host);
    }
    if (hero) {
      renderer.setClearColor(0x000000, 0);
      controls.enableZoom = false; // колесо мыши должно прокручивать страницу, а не модель
      if (window.matchMedia?.('(pointer: coarse)').matches) controls.enabled = false; // на телефоне палец листает страницу
      renderer.domElement.style.touchAction = 'pan-y';
    }

    // — свет: Солнце с тенями + рассеянный свет неба —
    const hemi = new THREE.HemisphereLight('#cfe1ff', '#4a4f45', 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff3df', 3.2);
    sun.position.set(9, 16, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -6;
    sun.shadow.camera.far = 60;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    // контровой свет сзади-слева: обрисовывает силуэт оболочки, купола и граней корпуса
    const rim = new THREE.DirectionalLight('#bcd2ff', hero ? 1.6 : 0.9);
    rim.position.set(-12, 8, -14);
    scene.add(rim);

    // — небо —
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
      zenith: [new THREE.Color('#2f6fca'), new THREE.Color('#0b2147'), new THREE.Color('#00010a')],
      horizon: [new THREE.Color('#cfe3fb'), new THREE.Color('#8ec1f7'), new THREE.Color('#4f9df0')],
      ground: [new THREE.Color('#6f8659'), new THREE.Color('#47709a'), new THREE.Color('#2f5f93')],
    };

    // шлифованный алюминий: продольные риски в карте шероховатости
    const brushedTex = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      const c = cv.getContext('2d')!;
      c.fillStyle = '#808080';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        const v = 90 + Math.floor(Math.random() * 90);
        c.fillStyle = `rgba(${v},${v},${v},0.35)`;
        c.fillRect(Math.random() * 256, 0, 1, 256);
      }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return disposeLater(t);
    })();
    const M_TARP = new THREE.MeshStandardMaterial({ color: '#3d4c5e', metalness: 0, roughness: 0.85, transparent: true, envMapIntensity: 0.2 });
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

    // — звёзды (только выше горизонта) —
    const starPos = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const th = rnd() * Math.PI * 2;
      const y = rnd() * 0.98 + 0.02;
      const r = Math.sqrt(1 - y * y);
      starPos.set([220 * r * Math.cos(th), 220 * y, 220 * r * Math.sin(th)], i * 3);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: '#ffffff', size: 1.1, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
    scene.add(new THREE.Points(starGeo, starMat));

    // — блик Солнца —
    const glowTex = makeCanvasTexture(128, (c, s) => {
      const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255,250,235,1)');
      g.addColorStop(0.12, 'rgba(255,244,214,0.85)');
      g.addColorStop(0.4, 'rgba(255,236,190,0.16)');
      g.addColorStop(1, 'rgba(255,236,190,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, s, s);
    });
    textures.push(glowTex);
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    sunSprite.position.copy(sun.position).normalize().multiplyScalar(200);
    sunSprite.scale.setScalar(70);
    scene.add(sunSprite);

    // — частицы воздуха: показывают направление вертикального движения —
    const motePos = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i++) motePos.set([(rnd() - 0.5) * 34, rnd() * 34 - 10, (rnd() - 0.5) * 34], i * 3);
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.05, transparent: true, opacity: 0, depthWrite: false });
    scene.add(new THREE.Points(moteGeo, moteMat));

    // — стартовая площадка —
    const GROUND_Y = -2.35;
    const grassTex = makeCanvasTexture(256, (c, s) => {
      c.fillStyle = '#5d7748';
      c.fillRect(0, 0, s, s);
      for (let i = 0; i < 5000; i++) {
        const v = 60 + Math.floor(rnd() * 70);
        c.fillStyle = `rgba(${v - 20},${v + 30},${v - 35},0.35)`;
        c.fillRect(rnd() * s, rnd() * s, 2, 2);
      }
    });
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(40, 40);
    textures.push(grassTex);
    const groundMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, metalness: 0, transparent: true, envMapIntensity: 0.2 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 64), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // наземная станция у старта: тренога с антенной Уда-Яги на 433 МГц и стартовый тент
    const station = new THREE.Group();
    station.position.set(5.2, GROUND_Y, -3.2);
    station.rotation.y = -0.6;
    scene.add(station);
    {
      const legMat = new THREE.MeshStandardMaterial({ color: '#2b2f36', metalness: 0.6, roughness: 0.4 });
      const alu = new THREE.MeshStandardMaterial({ color: '#c3c8cf', metalness: 1, roughness: 0.3 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 8), legMat);
        leg.position.set(Math.cos(a) * 0.45, 1.05, Math.sin(a) * 0.45);
        leg.rotation.set(-Math.sin(a) * 0.37, 0, Math.cos(a) * 0.37); // ножки сходятся к мачте
        leg.castShadow = true;
        station.add(leg);
      }
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 8), legMat);
      mast.position.y = 2.55;
      station.add(mast);
      const yagi = new THREE.Group();
      yagi.position.y = 3.0;
      yagi.rotation.z = 0.45; // смотрит вверх, на аэростат
      station.add(yagi);
      const boomY = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.05), alu);
      boomY.castShadow = true;
      yagi.add(boomY);
      for (let i = 0; i < 6; i++) {
        const len = i === 0 ? 0.78 : i === 1 ? 0.7 : 0.66 - i * 0.03;
        const el = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 6), alu);
        el.rotation.x = Math.PI / 2;
        el.position.x = -0.95 + i * 0.38;
        el.castShadow = true;
        yagi.add(el);
      }
      const rx = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.14), new THREE.MeshStandardMaterial({ color: '#1f2329', roughness: 0.6 }));
      rx.position.set(0, 1.6, 0.06);
      station.add(rx);
    }
    // тент под связкой, на нём раскладывают оболочку перед надувом
    const tarp = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), M_TARP);
    tarp.rotation.x = -Math.PI / 2;
    tarp.receiveShadow = true;
    scene.add(tarp);

    // ——— материалы ———
    const M = {
      alu: new THREE.MeshStandardMaterial({ color: '#aeb4bc', metalness: 1, roughness: 0.75, roughnessMap: brushedTex, envMapIntensity: 1.1 }),
      steel: new THREE.MeshStandardMaterial({ color: '#d7dade', metalness: 1, roughness: 0.2 }),
      brass: new THREE.MeshStandardMaterial({ color: '#c9a24a', metalness: 1, roughness: 0.3 }),
      pcb: new THREE.MeshStandardMaterial({ color: '#17603b', metalness: 0.1, roughness: 0.55 }),
      pcbBlue: new THREE.MeshStandardMaterial({ color: '#1c4fa3', metalness: 0.1, roughness: 0.5 }),
      pcbPurple: new THREE.MeshStandardMaterial({ color: '#6b3fb8', metalness: 0.1, roughness: 0.5 }),
      black: new THREE.MeshStandardMaterial({ color: '#15171a', metalness: 0.1, roughness: 0.6 }),
      cell: new THREE.MeshStandardMaterial({ color: '#2a66c9', metalness: 0.2, roughness: 0.35 }),
      ceramic: new THREE.MeshStandardMaterial({ color: '#d8cfb4', metalness: 0, roughness: 0.6 }),
      cord: new THREE.MeshStandardMaterial({ color: '#e8eaee', roughness: 0.9 }),
      smdTan: new THREE.MeshStandardMaterial({ color: '#b89a6a', metalness: 0.1, roughness: 0.5 }),
      tape: new THREE.MeshStandardMaterial({ color: '#202327', metalness: 0, roughness: 0.45 }),
      orange: new THREE.MeshStandardMaterial({ color: '#e55a1c', metalness: 0, roughness: 0.6 }),
      label: new THREE.MeshStandardMaterial({ color: '#e9ecef', metalness: 0, roughness: 0.5 }),
      red: new THREE.MeshStandardMaterial({ color: '#c62828', metalness: 0, roughness: 0.5 }),
    };

    const anchors: Record<string, THREE.Object3D> = {};
    const anchor = (id: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, z);
      parent.add(o);
      anchors[id] = o;
    };
    const box = (w: number, h: number, d: number, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    /** Брусок со скруглёнными рёбрами: на фаске ловится блик, и деталь перестаёт выглядеть «пластиковой». */
    const rbox = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, radius = 0.012) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.2, h / 2.2, d / 2.2)), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    /** Надпись на верхней грани детали (маркировка микросхем, этикетки): +y грань BoxGeometry — индекс 2. */
    const markTop = (mesh: THREE.Mesh, base: THREE.Material, text: string[], bg: string, fg: string, w = 256, h = 256) => {
      const tex = makeCanvasTexture(512, (c, sz) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, sz, sz);
        // лёгкая «шлифовка» металла
        for (let i = 0; i < 220; i++) {
          c.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`;
          c.fillRect(0, rnd() * sz, sz, 1);
        }
        c.fillStyle = fg;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        text.forEach((line, i) => {
          c.font = `${i === 0 ? 600 : 500} ${i === 0 ? 62 : 44}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
          c.fillText(line, sz / 2, sz / 2 + (i - (text.length - 1) / 2) * 76);
        });
        void w; void h;
      });
      textures.push(tex);
      const top = (base as THREE.MeshStandardMaterial).clone();
      top.map = tex;
      top.color.set('#ffffff');
      mesh.material = [base, base, top, base, base, base];
      return mesh;
    };
    const cyl = (r: number, h: number, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, seg = 16) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    /** Трос / стропа между двумя точками (цилиндр, чтобы была толщина и тень). */
    const cord = (parent: THREE.Object3D, radius = 0.012) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 6), M.cord);
      m.castShadow = true;
      parent.add(m);
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      const dir = new THREE.Vector3();
      return {
        mesh: m,
        set(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
          a.set(ax, ay, az);
          b.set(bx, by, bz);
          dir.subVectors(b, a);
          const len = dir.length();
          m.position.copy(a).addScaledVector(dir, 0.5);
          m.scale.set(1, Math.max(len, 0.001), 1);
          m.quaternion.setFromUnitVectors(up, dir.normalize());
        },
      };
    };

    const train = new THREE.Group();
    scene.add(train);
    const CONFLUENCE_Y = 1.55;
    // на первом экране «О проекте» связка короче, чтобы спутник оставался крупным
    const CHUTE_Y = hero ? 2.5 : 3.4;
    const BALLOON_BASE_Y = hero ? 3.7 : 5.6;

    // ═══ CubeSat 1U (1 единица = 10 см) ═══
    const sat = new THREE.Group();
    train.add(sat);

    // каркас: 4 направляющие + по 4 перемычки сверху и снизу
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      rbox(0.085, 1.135, 0.085, M.alu, sat, x, 0, z, 0.014);
    }
    for (const y of [-0.5, 0.5]) {
      for (const s of [-0.5, 0.5]) {
        rbox(0.915, 0.06, 0.06, M.alu, sat, 0, y, s, 0.01);
        rbox(0.06, 0.06, 0.915, M.alu, sat, s, y, 0, 0.01);
      }
    }
    // опоры на концах направляющих и винты в узлах каркаса
    const screwGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.012, 10);
    const screw = (x: number, y: number, z: number, axis: 'x' | 'z') => {
      const m = new THREE.Mesh(screwGeo, M.steel);
      m.position.set(x, y, z);
      if (axis === 'x') m.rotation.z = Math.PI / 2;
      else m.rotation.x = Math.PI / 2;
      sat.add(m);
    };
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      for (const y of [-0.5925, 0.5925]) rbox(0.07, 0.03, 0.07, M.alu, sat, x, y, z, 0.008);
      for (const y of [-0.5, 0, 0.5]) {
        screw(x + Math.sign(x) * 0.0435, y, z, 'x');
        screw(x, y, z + Math.sign(z) * 0.0435, 'z');
      }
    }

    // теплоизоляция: шесть пенопластовых панелей (раздвигаются в разнесённом виде)
    // пенополистирол: спёкшиеся гранулы — светлые шарики с тёмными швами между ними
    const foamTex = makeCanvasTexture(512, (c, s) => {
      c.fillStyle = '#cfd3d8';
      c.fillRect(0, 0, s, s);
      for (let i = 0; i < 5200; i++) {
        const x = rnd() * s;
        const y = rnd() * s;
        const r = 3 + rnd() * 4.5;
        const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
        const v = 238 + Math.floor(rnd() * 14);
        g.addColorStop(0, `rgb(${v},${v},${v + 2})`);
        g.addColorStop(0.8, `rgb(${v - 14},${v - 12},${v - 8})`);
        g.addColorStop(1, 'rgba(200,204,210,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(x, y, r, 0, 6.3);
        c.fill();
      }
    });
    const foamBump = makeCanvasTexture(512, (c) => c.drawImage(foamTex.image as HTMLCanvasElement, 0, 0));
    foamBump.colorSpace = THREE.NoColorSpace;
    textures.push(foamBump);
    const decalTex = makeCanvasTexture(512, (c, s) => {
      c.drawImage(foamTex.image as HTMLCanvasElement, 0, 0, s, s);
      c.fillStyle = '#15171a';
      c.textAlign = 'center';
      c.font = '700 132px -apple-system, "Helvetica Neue", Arial, sans-serif';
      c.fillText('YRYS', s / 2, s * 0.52);
      c.font = '500 25px -apple-system, "Helvetica Neue", Arial, sans-serif';
      c.fillText('CUBESAT 1U  ·  BALLOON MISSION', s / 2, s * 0.64);
      c.fillStyle = '#e76624';
      c.fillRect(s * 0.18, s * 0.7, s * 0.64, 6);
    });
    textures.push(foamTex, decalTex);
    const foam = new THREE.MeshStandardMaterial({ map: foamTex, bumpMap: foamBump, bumpScale: 1.2, roughness: 0.95, metalness: 0, envMapIntensity: 0.3 });
    const foamDecal = new THREE.MeshStandardMaterial({ map: decalTex, bumpMap: foamBump, bumpScale: 1.2, roughness: 0.9, metalness: 0, envMapIntensity: 0.3 });
    const panels: { mesh: THREE.Mesh; normal: THREE.Vector3; base: THREE.Vector3 }[] = [];
    const addPanel = (nx: number, ny: number, nz: number) => {
      const face = nz !== 0 ? foamDecal : foam;
      const mats = [foam, foam, foam, foam, foam, foam];
      if (nz > 0) mats[4] = face;
      if (nz < 0) mats[5] = face;
      const geo = new RoundedBoxGeometry(nx ? 0.07 : 0.9, ny ? 0.07 : 0.9, nz ? 0.07 : 0.9, 2, 0.014);
      const mesh = new THREE.Mesh(geo, mats);
      const base = new THREE.Vector3(nx * 0.475, ny * 0.475, nz * 0.475);
      mesh.position.copy(base);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      sat.add(mesh);
      panels.push({ mesh, normal: new THREE.Vector3(nx, ny, nz), base });
      return mesh;
    };
    addPanel(1, 0, 0);
    addPanel(-1, 0, 0);
    addPanel(0, 0, 1);
    addPanel(0, 0, -1);
    addPanel(0, -1, 0);
    const topPanel = addPanel(0, 1, 0);
    anchor('insulation', panels[1].mesh, -0.04, 0.2, 0.2);
    anchor('cubesat', sat, -0.55, -0.52, 0.55);
    // выключатель питания и флажок «снять перед полётом» на боковой панели
    {
      const side = panels[1].mesh;
      box(0.13, 0.08, 0.012, M.black, side, -0.04, -0.25, 0.2).rotation.y = Math.PI / 2;
      const lever = box(0.018, 0.05, 0.018, M.steel, side, -0.06, -0.25, 0.2);
      lever.rotation.z = 0.5;
      const tag = box(0.008, 0.2, 0.06, M.red, side, -0.05, -0.42, -0.22);
      tag.rotation.x = 0.08;
    }
    // этикетка миссии на панели +X
    {
      const st = makeCanvasTexture(256, (c, sz) => {
        c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, sz, sz);
        c.fillStyle = '#e76624'; c.fillRect(0, 0, sz, 46);
        c.fillStyle = '#fff'; c.font = '700 26px -apple-system, "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'center';
        c.fillText('YRYS-1', sz / 2, 32);
        c.fillStyle = '#1c1f23'; c.font = '600 19px -apple-system, "Helvetica Neue", Arial, sans-serif';
        ['НАУЧНЫЙ ЗОНД', 'SCIENCE PAYLOAD', 'НЕ ОПАСНО · HARMLESS'].forEach((l, i) => c.fillText(l, sz / 2, 92 + i * 34));
        c.strokeStyle = '#1c1f23'; c.lineWidth = 3;
        for (let i = 0; i < 26; i++) { const w = 2 + (i * 7) % 5; c.fillRect(40 + i * 7, 196, w, 36); }
      });
      textures.push(st);
      const sticker = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshStandardMaterial({ map: st, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2 }));
      sticker.position.set(0.0365, 0.12, -0.12);
      sticker.rotation.y = Math.PI / 2;
      panels[0].mesh.add(sticker);
    }
    // винты крепления панелей
    for (const pnl of panels) {
      const n = pnl.normal;
      for (const [a, b] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) {
        const m = new THREE.Mesh(screwGeo, M.steel);
        if (n.x) { m.position.set(n.x * 0.04, a, b); m.rotation.z = Math.PI / 2; }
        else if (n.y) { m.position.set(a, n.y * 0.04, b); }
        else { m.position.set(a, b, n.z * 0.04); m.rotation.x = Math.PI / 2; }
        pnl.mesh.add(m);
      }
    }

    // антенна GPS (керамический патч) и светодиод — на верхней панели, им нужно «видеть» небо
    box(0.3, 0.012, 0.3, M.pcbBlue, topPanel, -0.2, 0.041, -0.18);
    box(0.25, 0.04, 0.25, M.ceramic, topPanel, -0.2, 0.067, -0.18);
    box(0.19, 0.006, 0.19, M.steel, topPanel, -0.2, 0.039, -0.18);
    rbox(0.16, 0.03, 0.16, M.ceramic, topPanel, -0.2, 0.057, -0.18, 0.006); // керамическая патч-антенна
    box(0.1, 0.002, 0.1, M.steel, topPanel, -0.2, 0.073, -0.18);
    cyl(0.009, 0.006, M.brass, topPanel, -0.18, 0.076, -0.16, 8);
    anchor('gps', topPanel, -0.2, 0.1, -0.18);
    const ledMat = new THREE.MeshStandardMaterial({ color: '#0d2a18', emissive: '#30ff8a', emissiveIntensity: 0 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 12), ledMat);
    led.position.set(0.3, 0.05, 0.3);
    topPanel.add(led);

    // стопка из трёх плат на четырёх стойках
    for (const [x, z] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) cyl(0.022, 0.86, M.brass, sat, x, 0, z, 10);
    const boards: { group: THREE.Group; baseY: number; spread: number }[] = [];
    /** Плата: маска, дорожки под углом 45°, переходные отверстия, золочёные площадки и шелкография. */
    const pcbMat = (label: string) => {
      const tex = makeCanvasTexture(512, (c, s) => {
        c.fillStyle = '#145a36';
        c.fillRect(0, 0, s, s);
        // медь под маской просвечивает чуть светлее
        c.strokeStyle = 'rgba(70,160,95,0.55)';
        c.lineCap = 'round';
        for (let i = 0; i < 70; i++) {
          let x = rnd() * s;
          let y = rnd() * s;
          c.lineWidth = rnd() > 0.85 ? 5 : 2;
          c.beginPath();
          c.moveTo(x, y);
          for (let k = 0; k < 3; k++) {
            const d = 20 + rnd() * 90;
            const dir = Math.floor(rnd() * 8) * (Math.PI / 4);
            x += Math.round(Math.cos(dir)) * d;
            y += Math.round(Math.sin(dir)) * d;
            c.lineTo(x, y);
          }
          c.stroke();
        }
        for (let i = 0; i < 90; i++) {
          const x = rnd() * s;
          const y = rnd() * s;
          c.fillStyle = '#c9a450';
          c.beginPath(); c.arc(x, y, 3.2, 0, 6.3); c.fill();
          c.fillStyle = '#0d2a1a';
          c.beginPath(); c.arc(x, y, 1.3, 0, 6.3); c.fill();
        }
        // ряды площадок под разъёмы по краям
        c.fillStyle = '#d4af5a';
        for (let i = 0; i < 14; i++) { c.fillRect(70 + i * 27, 14, 12, 18); c.fillRect(70 + i * 27, s - 32, 12, 18); }
        // кольца крепёжных отверстий
        for (const [x, y] of [[44, 44], [s - 44, 44], [44, s - 44], [s - 44, s - 44]]) {
          c.fillStyle = '#d4af5a'; c.beginPath(); c.arc(x, y, 22, 0, 6.3); c.fill();
          c.fillStyle = '#0b0d0e'; c.beginPath(); c.arc(x, y, 12, 0, 6.3); c.fill();
        }
        c.fillStyle = 'rgba(240,240,232,0.9)';
        c.font = '600 22px -apple-system, "Helvetica Neue", Arial, sans-serif';
        c.fillText(label, 80, s - 52);
        c.font = '500 16px -apple-system, "Helvetica Neue", Arial, sans-serif';
        c.fillText('YRYS-1  rev 1.2', 80, s - 78);
        c.strokeStyle = 'rgba(240,240,232,0.7)';
        c.lineWidth = 2;
        c.strokeRect(s * 0.52, s * 0.08, s * 0.4, s * 0.16);
      });
      textures.push(tex);
      return new THREE.MeshStandardMaterial({ map: tex, metalness: 0.15, roughness: 0.45, envMapIntensity: 0.8 });
    };
    const addBoard = (baseY: number, spread: number, label = '') => {
      const g = new THREE.Group();
      g.position.y = baseY;
      sat.add(g);
      const pcbTop = pcbMat(label);
      const board = box(0.8, 0.018, 0.8, M.pcb, g);
      (board as THREE.Mesh).material = [M.pcb, M.pcb, pcbTop, pcbTop, M.pcb, M.pcb];
      for (const [x, z] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) cyl(0.038, 0.022, M.brass, g, x, 0, z, 12);
      // мелочь на плате: резисторы, конденсаторы, микросхемы (одним InstancedMesh на плату)
      const smd = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.smdTan, 26);
      const chips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.black, 6);
      const mtx = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      for (let i = 0; i < 26; i++) {
        const along = rnd() > 0.5;
        mtx.compose(new THREE.Vector3(-0.36 + rnd() * 0.72, 0.014, rnd() > 0.5 ? 0.3 + rnd() * 0.06 : -0.36 + rnd() * 0.06),
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), along ? 0 : Math.PI / 2), new THREE.Vector3(0.035, 0.012, 0.018));
        smd.setMatrixAt(i, mtx);
      }
      for (let i = 0; i < 6; i++) {
        mtx.compose(new THREE.Vector3(-0.3 + rnd() * 0.6, 0.016, rnd() > 0.5 ? 0.33 : -0.33), q.identity(), new THREE.Vector3(0.06, 0.014, 0.05));
        chips.setMatrixAt(i, mtx);
      }
      smd.castShadow = chips.castShadow = false;
      g.add(smd, chips);
      boards.push({ group: g, baseY, spread });
      return g;
    };
    const header = (parent: THREE.Object3D, x: number, z: number, len: number, alongX: boolean) =>
      box(alongX ? len : 0.035, 0.045, alongX ? 0.035 : len, M.black, parent, x, 0.032, z);

    // нижняя плата: питание — Li-ion 18650 в держателе, INA219, преобразователь
    const bPower = addBoard(-0.27, -0.62, 'PWR · INA219');
    box(0.74, 0.03, 0.24, M.black, bPower, 0, 0.024, 0.16);
    const cell = cyl(0.092, 0.65, M.cell, bPower, 0, 0.13, 0.16, 28);
    cell.rotation.z = Math.PI / 2;
    const wrap = cyl(0.094, 0.16, M.label, bPower, -0.08, 0.13, 0.16, 28); // этикетка на банке
    const kapton = cyl(0.096, 0.05, new THREE.MeshPhysicalMaterial({ color: '#c47a12', roughness: 0.25, transmission: 0, clearcoat: 0.8, transparent: true, opacity: 0.8 }), bPower, 0.18, 0.13, 0.16, 28); // каптоновый скотч
    kapton.rotation.z = Math.PI / 2;
    wrap.rotation.z = Math.PI / 2;
    const nub = cyl(0.03, 0.02, M.steel, bPower, 0.355, 0.13, 0.16, 16); // плюсовой вывод
    nub.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      const cap = cyl(0.086, 0.02, M.steel, bPower, s * 0.335, 0.13, 0.16, 24);
      cap.rotation.z = Math.PI / 2;
      box(0.015, 0.2, 0.2, M.steel, bPower, s * 0.36, 0.11, 0.16);
    }
    box(0.2, 0.014, 0.16, M.pcbPurple, bPower, -0.2, 0.03, -0.2);
    box(0.06, 0.03, 0.04, M.black, bPower, -0.2, 0.05, -0.2);
    box(0.22, 0.014, 0.14, M.pcbBlue, bPower, 0.18, 0.03, -0.2);
    cyl(0.04, 0.06, M.black, bPower, 0.22, 0.066, -0.2, 14);
    anchor('battery', bPower, 0.2, 0.14, 0.27);

    // средняя плата: ESP32 DevKit и модуль MicroSD
    const bCpu = addBoard(0.0, 0, 'OBC · ESP32');
    box(0.28, 0.016, 0.55, M.black, bCpu, -0.14, 0.05, 0.0);
    markTop(box(0.17, 0.032, 0.2, M.steel, bCpu, -0.14, 0.074, -0.12), M.steel, ['ESP32-WROOM', 'Wi-Fi · BT'], '#c9cdd2', '#3a3f45');
    box(0.09, 0.03, 0.07, M.steel, bCpu, -0.14, 0.073, 0.25);
    box(0.06, 0.02, 0.06, M.black, bCpu, -0.14, 0.068, 0.08);
    header(bCpu, -0.26, 0.0, 0.5, false);
    header(bCpu, -0.02, 0.0, 0.5, false);
    box(0.07, 0.03, 0.05, M.steel, bCpu, -0.14, 0.07, 0.3); // разъём USB
    for (const x of [-0.2, -0.08]) { box(0.035, 0.02, 0.03, M.black, bCpu, x, 0.068, 0.22); cyl(0.009, 0.012, M.black, bCpu, x, 0.084, 0.22, 8); } // кнопки BOOT и EN
    anchor('esp32', bCpu, -0.14, 0.1, -0.12);
    box(0.24, 0.014, 0.3, M.pcbBlue, bCpu, 0.2, 0.03, 0.06);
    box(0.15, 0.022, 0.16, M.steel, bCpu, 0.2, 0.048, 0.1);
    header(bCpu, 0.2, -0.11, 0.2, true);
    anchor('sd', bCpu, 0.2, 0.07, 0.1);

    // верхняя плата: радиомодуль LoRa SX1278 и приёмник GPS NEO-6M
    const bRadio = addBoard(0.27, 0.62, 'COM · LoRa + GPS');
    box(0.17, 0.014, 0.17, M.black, bRadio, 0.2, 0.03, 0.18);
    markTop(box(0.12, 0.024, 0.12, M.steel, bRadio, 0.2, 0.049, 0.18), M.steel, ['SX1278', '433 MHz'], '#c9cdd2', '#3a3f45');
    anchor('lora', bRadio, 0.2, 0.07, 0.18);
    const xtal = cyl(0.012, 0.05, M.steel, bRadio, 0.26, 0.035, 0.06, 10); // кварц
    xtal.rotation.z = Math.PI / 2;
    box(0.25, 0.014, 0.36, M.pcbBlue, bRadio, -0.2, 0.03, -0.1);
    markTop(box(0.12, 0.026, 0.16, M.steel, bRadio, -0.2, 0.05, -0.14), M.steel, ['NEO-6M', 'GPS'], '#c9cdd2', '#3a3f45');
    header(bRadio, -0.2, 0.1, 0.2, true);
    cyl(0.035, 0.012, M.steel, bRadio, -0.27, 0.042, -0.02, 20); // батарейка часов GPS (тёплый старт)

    // жгуты между платами
    const wire = (color: string, pts: [number, number, number][]) => {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.011, 6), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
      sat.add(m);
      return m;
    };
    const wires = [
      wire('#d83a2f', [[0.32, -0.24, -0.26], [0.39, -0.12, -0.3], [0.36, 0.02, -0.2]]),
      wire('#1d1f22', [[0.28, -0.24, -0.28], [0.37, -0.1, -0.33], [0.33, 0.02, -0.23]]),
      wire('#f0c419', [[0.3, 0.05, -0.12], [0.39, 0.15, -0.2], [0.3, 0.3, 0.1]]),
      wire('#2f8f4e', [[-0.3, 0.05, 0.28], [-0.39, 0.16, 0.3], [-0.3, 0.3, 0.1]]),
    ];

    // BME280 на выносной штанге — подальше от тёплого корпуса
    const boom = cyl(0.016, 0.5, M.alu, sat, 0.79, 0.5, 0, 8);
    boom.rotation.z = Math.PI / 2;
    box(0.15, 0.014, 0.12, M.pcbPurple, sat, 1.06, 0.5, 0);
    box(0.035, 0.02, 0.035, M.steel, sat, 1.08, 0.517, 0);
    anchor('bme', sat, 1.13, 0.5, 0);

    // антенна LoRa: разъём SMA на нижней перемычке и четвертьволновый штырь вниз
    cyl(0.032, 0.1, M.brass, sat, 0, -0.57, 0.5, 6);
    cyl(0.026, 0.12, M.black, sat, 0, -0.68, 0.5, 12);
    const whip = cyl(0.011, 1.65, M.black, sat, 0, -1.56, 0.5, 8);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), M.black);
    tip.position.y = -0.825;
    whip.add(tip);
    anchor('antenna', whip, 0, -0.5, 0);

    // подвес: четыре стропы от верхних углов к кольцу
    const harness = [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].map(([x, z]) => {
      const c = cord(train, 0.011);
      c.set(x, 0.57, z, 0, CONFLUENCE_Y, 0);
      return c;
    });
    // стяжки, которыми стропы прихвачены к углам каркаса
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.007, 6, 18), M.black);
      tie.position.set(x, 0.53, z);
      tie.rotation.x = Math.PI / 2;
      sat.add(tie);
      box(0.026, 0.02, 0.018, M.black, sat, x + Math.sign(x) * 0.072, 0.53, z);
    }
    // карабин между кольцом подвеса и фалом
    const biner = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.011, 8, 24), M.steel);
    biner.scale.set(0.65, 1.15, 1);
    biner.position.y = CONFLUENCE_Y + 0.12;
    biner.castShadow = true;
    train.add(biner);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 8, 20), M.steel);
    ring.position.y = CONFLUENCE_Y + 0.03;
    ring.castShadow = true;
    train.add(ring);

    // ═══ парашют: купол из 12 клиньев с полюсным отверстием ═══
    const chute = new THREE.Group();
    chute.position.y = CHUTE_Y;
    train.add(chute);
    const GORES = 12;
    const canopyGeo = new THREE.SphereGeometry(1.3, GORES * 4, 14, 0, Math.PI * 2, 0.13, Math.PI / 2 - 0.13).toNonIndexed();
    {
      const pos = canopyGeo.attributes.position as THREE.BufferAttribute;
      const uv = canopyGeo.attributes.uv as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      const cA = new THREE.Color('#e55a1c');
      const cB = new THREE.Color('#f4f1ea');
      for (let i = 0; i < pos.count; i += 3) {
        const u = (uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3;
        const c = Math.floor(u * GORES) % 2 === 0 ? cA : cB;
        for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
      }
      // лёгкая «надутость» клиньев между стропами
      for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i);
        const bulge = 1 + 0.035 * Math.abs(Math.sin(u * GORES * Math.PI)) * (1 - uv.getY(i));
        pos.setXYZ(i, pos.getX(i) * bulge, pos.getY(i), pos.getZ(i) * bulge);
      }
      canopyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      canopyGeo.computeVertexNormals();
    }
    // ткань «рипстоп»: сетка утолщённых нитей
    const ripstop = makeCanvasTexture(128, (c, sz) => {
      c.fillStyle = '#7a7a7a'; c.fillRect(0, 0, sz, sz);
      c.fillStyle = '#b4b4b4';
      for (let i = 0; i < sz; i += 16) { c.fillRect(i, 0, 2, sz); c.fillRect(0, i, sz, 2); }
    });
    ripstop.colorSpace = THREE.NoColorSpace;
    ripstop.wrapS = ripstop.wrapT = THREE.RepeatWrapping;
    ripstop.repeat.set(24, 10);
    textures.push(ripstop);
    const canopy = new THREE.Mesh(
      canopyGeo,
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.3, bumpMap: ripstop, bumpScale: 0.6, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffffff') }),
    );
    canopy.castShadow = true;
    chute.add(canopy);
    // силовые ленты по швам клиньев, кромка купола и обвязка полюсного отверстия (растягиваются вместе с куполом)
    {
      const pts: number[] = [];
      for (let i = 0; i < GORES; i++) {
        const phi = (i / GORES) * Math.PI * 2;
        for (let k = 0; k < 16; k++) {
          for (const th of [0.13 + ((Math.PI / 2 - 0.13) * k) / 16, 0.13 + ((Math.PI / 2 - 0.13) * (k + 1)) / 16]) {
            const r = 1.303;
            pts.push(-r * Math.cos(phi) * Math.sin(th), r * Math.cos(th), r * Math.sin(phi) * Math.sin(th));
          }
        }
      }
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      canopy.add(new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: '#8a3a12', transparent: true, opacity: 0.85 })));
      const hem = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.016, 6, 64), M.orange);
      hem.rotation.x = Math.PI / 2;
      canopy.add(hem);
      const vent = new THREE.Mesh(new THREE.TorusGeometry(1.3 * Math.sin(0.13), 0.014, 6, 24), M.cord);
      vent.rotation.x = Math.PI / 2;
      vent.position.y = 1.3 * Math.cos(0.13);
      canopy.add(vent);
    }
    const shrouds = Array.from({ length: GORES }, () => cord(train, 0.007));
    anchor('parachute', chute, 0.95, 0.65, 0);
    const upperLine = cord(train, 0.012);

    // ═══ аэростат: латексная оболочка с горловиной ═══
    const balloon = new THREE.Group();
    train.add(balloon);
    const profile: THREE.Vector2[] = [];
    for (let i = 0; i <= 56; i++) {
      const y = -1.32 + (2.32 * i) / 56;
      const sphere = y > -1 ? Math.sqrt(Math.max(0, 1 - y * y)) : 0;
      const cone = 0.05 + ((y + 1.32) / 0.72) * 0.78;
      const k = THREE.MathUtils.smoothstep(y, -0.95, -0.45);
      profile.push(new THREE.Vector2(Math.max(0.001, lerp(Math.min(cone, 0.9), sphere, k)), y));
    }
    // латекс: неравномерная толщина плёнки — лёгкие пятна и продольные разводы от формы
    const latexTex = makeCanvasTexture(256, (c, sz) => {
      c.fillStyle = '#f7f3e9';
      c.fillRect(0, 0, sz, sz);
      for (let i = 0; i < 160; i++) {
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        const x = rnd() * sz;
        const y = rnd() * sz;
        const rr = 6 + rnd() * 26;
        g.addColorStop(0, rnd() > 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(214,204,182,0.22)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.save(); c.translate(x, y); c.scale(rr, rr * 2.4); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 6.3); c.fill(); c.restore();
      }
      for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(200,190,168,${0.04 + rnd() * 0.06})`;
        c.fillRect(rnd() * sz, 0, 1 + rnd() * 2, sz);
      }
    });
    latexTex.wrapS = THREE.RepeatWrapping;
    latexTex.repeat.set(3, 1);
    textures.push(latexTex);
    const latex = new THREE.MeshPhysicalMaterial({
      map: latexTex, color: '#ffffff', roughness: 0.32, metalness: 0, transparent: true, opacity: 0.94,
      clearcoat: 0.5, clearcoatRoughness: 0.35, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide,
    });
    const envGeo = new THREE.LatheGeometry(profile, 96);
    {
      // латекс у горловины собирается в продольные складки; выше оболочка натянута гладко
      const pos = envGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const a = Math.atan2(z, x);
        const w = 1 - THREE.MathUtils.smoothstep(y, -1.25, -0.55);
        const f = 1 + w * (0.035 * Math.sin(a * 22) + 0.018 * Math.sin(a * 37 + 1.7));
        pos.setXYZ(i, x * f, y, z * f);
      }
      envGeo.computeVertexNormals();
    }
    const envelope = new THREE.Mesh(envGeo, latex);
    envelope.castShadow = true;
    balloon.add(envelope);
    const neckTie = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 20), M.black);
    neckTie.rotation.x = Math.PI / 2;
    neckTie.position.y = -1.3;
    balloon.add(neckTie);
    anchor('balloon', balloon, 0.78, 0.55, 0);
    // горловина под оболочкой: трубка, намотка изоленты, узел и вертлюг, к которому идёт фал парашюта
    const neck = new THREE.Group();
    train.add(neck);
    cyl(0.055, 0.34, new THREE.MeshStandardMaterial({ color: '#efe9da', roughness: 0.5 }), neck, 0, -0.17, 0, 16);
    for (const y of [-0.08, -0.2]) cyl(0.062, 0.05, M.tape, neck, 0, y, 0, 16);
    cyl(0.064, 0.02, M.orange, neck, 0, -0.29, 0, 16);
    const swivel = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 8, 16), M.steel);
    swivel.position.y = -0.4;
    neck.add(swivel);
    cyl(0.012, 0.06, M.steel, neck, 0, -0.36, 0, 8);

    // обрывки оболочки при разрыве
    const SHARDS = 90;
    const shardPos = new Float32Array(SHARDS * 3);
    const shardVel = new Float32Array(SHARDS * 3);
    const shardGeo = new THREE.BufferGeometry();
    shardGeo.setAttribute('position', new THREE.BufferAttribute(shardPos, 3));
    const shardMat = new THREE.PointsMaterial({ color: '#f5f1e6', size: 0.22, transparent: true, opacity: 0, depthWrite: false });
    const shards = new THREE.Points(shardGeo, shardMat);
    shards.frustumCulled = false;
    train.add(shards);
    let shardLife = 0;

    // ——— состояние анимации ———
    let chuteOpen = 0.12;
    let balloonScale = 1;
    let explode = 0;
    let landed = 0;
    let ledGlow = 0;
    let lastSent = -1;
    let wasFlying = true;
    let lastBalloonY = BALLOON_BASE_Y + 3;
    let lastBalloonR = 1;
    let raf = 0;
    let prev = performance.now();
    let hudTick = 0;
    const tmp = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const col3 = (set: THREE.Color[], a: number, out: THREE.Color) => {
      if (a < 0.4) out.lerpColors(set[0], set[1], a / 0.4);
      else out.lerpColors(set[1], set[2], (a - 0.4) / 0.6);
    };

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w === 0 || h === 0) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    const frame = (now: number) => {
      if (!heroVisible || document.hidden) { prev = now; raf = requestAnimationFrame(frame); return; }
      const dt = Math.max(0, Math.min(0.1, (now - prev) / 1000)); // метка кадра может быть раньше момента запуска
      prev = now;
      const engine = engineRef.current;
      // первый экран не зависит от хода симуляции: связка всегда показана как перед стартом
      const k = hero ? { ...engine.kin, phase: 'prelaunch' as const, alt: engine.cfg.groundElevation, vz: 0 } : engine.kin;
      const cfg = engine.cfg;
      const agl = Math.max(0, k.alt - cfg.groundElevation);
      const time = now / 1000;
      const vr = viewRef.current;

      // небо: цвет, резкость лимба и понижение горизонта зависят от высоты
      const a = clamp01(k.alt / 30000);
      col3(SKY.zenith, a, skyUniforms.zenith.value);
      col3(SKY.horizon, a, skyUniforms.horizon.value);
      col3(SKY.ground, clamp01(agl / 4000), skyUniforms.ground.value);
      skyUniforms.sharp.value = lerp(2.2, 16, a * a);
      // геометрическое понижение горизонта: cos(δ) = R / (R + h), для наглядности ×1,6
      skyUniforms.dip.value = Math.sin(Math.acos(6371000 / (6371000 + Math.max(0, k.alt)))) * 1.6;
      skyUniforms.cloud.value = clamp01((agl - 800) / 2500);
      starMat.opacity = clamp01((k.alt - 14000) / 12000);
      hemi.intensity = lerp(0.9, 0.35, a);
      scene.environmentIntensity = lerp(0.55, 0.3, a);

      // оболочка: размер по модели, латекс становится тоньше и прозрачнее
      const flying = k.phase === 'prelaunch' || k.phase === 'ascent';
      const rel = flying ? clamp01(k.balloonDiameter / cfg.burstDiameterM) : 1;
      if (wasFlying && !flying && k.phase === 'descent') {
        shardLife = 1;
        for (let i = 0; i < SHARDS; i++) {
          const th = rnd() * Math.PI * 2;
          const ph = Math.acos(rnd() * 2 - 1);
          const dx = Math.sin(ph) * Math.cos(th);
          const dy = Math.cos(ph);
          const dz = Math.sin(ph) * Math.sin(th);
          shardPos.set([dx * lastBalloonR, lastBalloonY + dy * lastBalloonR, dz * lastBalloonR], i * 3);
          const sp = 5 + rnd() * 9;
          shardVel.set([dx * sp, dy * sp, dz * sp], i * 3);
        }
      }
      wasFlying = flying;
      balloonScale = flying ? Math.min(1, balloonScale + dt * 4) : 0;
      const r = hero ? 1.3 : (0.95 + 2.35 * rel) * balloonScale;
      balloon.visible = balloonScale > 0.02;
      upperLine.mesh.visible = balloon.visible;
      balloon.scale.setScalar(Math.max(r, 0.001));
      balloon.position.y = BALLOON_BASE_Y + r * 1.32;
      latex.opacity = lerp(0.95, 0.58, rel * rel);
      neckTie.scale.setScalar(1 / Math.max(r, 0.3));
      if (balloon.visible) {
        lastBalloonY = balloon.position.y;
        lastBalloonR = r;
      }
      if (shardLife > 0) {
        shardLife = Math.max(0, shardLife - dt / 1.6);
        for (let i = 0; i < SHARDS * 3; i += 3) {
          shardVel[i + 1] -= 6 * dt;
          shardPos[i] += shardVel[i] * dt;
          shardPos[i + 1] += shardVel[i + 1] * dt;
          shardPos[i + 2] += shardVel[i + 2] * dt;
        }
        shardGeo.attributes.position.needsUpdate = true;
      }
      shardMat.opacity = shardLife;

      // посадка: спутник ложится на бок, купол опадает рядом
      landed += ((k.phase === 'landed' ? 1 : 0) - landed) * Math.min(1, dt * 3);
      sat.position.y = (GROUND_Y + 0.57) * landed;
      sat.rotation.z = (Math.PI / 2) * landed;

      // парашют: сложен на подъёме, раскрыт на спуске
      const openTarget = hero ? 0.5 : k.phase === 'descent' ? 1 : k.phase === 'landed' ? 0.8 : 0.12;
      chuteOpen += (openTarget - chuteOpen) * Math.min(1, dt * 4);
      const sx = 0.16 + 0.84 * chuteOpen;
      const breathe = k.phase === 'descent' ? 1 + Math.sin(time * 3.1) * 0.012 : 1;
      canopy.scale.set(sx * breathe, lerp(1.45, 0.82, chuteOpen) * (1 - 0.86 * landed), sx * breathe);
      chute.position.set(3.4 * landed, lerp(CHUTE_Y, GROUND_Y + 0.02, landed), 0.7 * landed);
      const linesOn = landed < 0.5;
      const rimR = 1.3 * Math.sin(Math.PI / 2) * sx;
      for (let i = 0; i < GORES; i++) {
        const ang = (i / GORES) * Math.PI * 2;
        shrouds[i].mesh.visible = linesOn;
        shrouds[i].set(0, CONFLUENCE_Y + 0.06, 0, Math.cos(ang) * rimR, CHUTE_Y + 0.02, Math.sin(ang) * rimR);
      }
      for (const h of harness) h.mesh.visible = linesOn;
      ring.visible = linesOn;
      biner.visible = linesOn;
      const apexY = CHUTE_Y + 1.3 * Math.cos(0.13) * canopy.scale.y;
      neck.visible = balloon.visible;
      neck.position.y = BALLOON_BASE_Y + 0.02 * r;
      upperLine.set(0, apexY, 0, 0, BALLOON_BASE_Y - 0.43, 0);

      // разнесённый вид: панели расходятся по нормалям, платы — по вертикали
      explode += ((vr.view === 'exploded' ? 1 : 0) - explode) * Math.min(1, dt * 3.5);
      const e = explode * explode * (3 - 2 * explode);
      for (const p of panels) p.mesh.position.copy(p.base).addScaledVector(p.normal, e * (p.normal.y !== 0 ? 1.35 : 0.95));
      for (const b of boards) b.group.position.y = b.baseY + b.spread * e;
      for (const w of wires) w.visible = e < 0.15;

      // раскачивание связки и медленное закручивание спутника
      const moving = k.phase === 'ascent' || k.phase === 'descent';
      const sway = hero ? 0.03 : moving ? 0.035 : landed > 0.5 ? 0 : 0.008;
      train.rotation.z = Math.sin(time * 0.9) * sway;
      train.rotation.x = Math.cos(time * 0.7) * sway;
      if (hero) train.rotation.y += dt * 0.22;
      else if (moving && vr.view !== 'exploded') sat.rotation.y += dt * 0.12;

      // стартовая площадка уходит вниз в первые 150 м
      ground.position.y = GROUND_Y - Math.min(agl, 150) * 0.5;
      groundMat.opacity = clamp01(1 - agl / 150);
      ground.visible = groundMat.opacity > 0.01;
      station.position.y = ground.position.y;
      station.visible = ground.visible;
      tarp.position.y = ground.position.y + 0.012;
      tarp.visible = ground.visible;
      M_TARP.opacity = groundMat.opacity;

      // частицы воздуха движутся навстречу
      const mp = moteGeo.attributes.position as THREE.BufferAttribute;
      const v = Math.max(-7, Math.min(7, -k.vz * 0.35));
      for (let i = 0; i < mp.count; i++) {
        let y = mp.getY(i) + v * dt;
        if (y < -10) y += 34;
        if (y > 24) y -= 34;
        mp.setY(i, y);
      }
      mp.needsUpdate = true;
      moteMat.opacity += ((moving ? 0.5 : 0) - moteMat.opacity) * Math.min(1, dt * 2);

      // светодиод мигает при передаче пакета
      if (engine.counters.packetsSent !== lastSent) {
        if (lastSent >= 0 && engine.counters.packetsSent > lastSent) ledGlow = 1;
        lastSent = engine.counters.packetsSent;
      }
      ledGlow = Math.max(0, ledGlow - dt * 3);
      ledMat.emissiveIntensity = ledGlow * 6;

      // камера: плавный переход между видами
      if (vr.view === 'all') desiredTarget.set(0, balloon.visible ? 6.2 : lerp(1.9, GROUND_Y + 1.2, landed), 0);
      else if (hero) desiredTarget.set(0, 2.9, 0);
      else desiredTarget.set(0, sat.position.y + (vr.view === 'exploded' ? 0 : -0.1), 0);
      if (vr.changed) {
        vr.changed = false;
        const dist = hero ? 13.5 : vr.view === 'all' ? 27 : vr.view === 'sat' ? 5.4 : 7.4;
        tmp.copy(camera.position).sub(controls.target).setLength(dist);
        if (vr.view !== 'all' && tmp.y < dist * 0.2) tmp.y = dist * 0.28;
        controls.target.copy(desiredTarget);
        camera.position.copy(desiredTarget).add(tmp);
      } else {
        const d = tmp.copy(desiredTarget).sub(controls.target).multiplyScalar(Math.min(1, dt * 2));
        controls.target.add(d);
        camera.position.add(d);
      }
      controls.update();
      sky.position.copy(camera.position);
      if (hero) {
        // на первом экране остаётся только связка: небо, площадка и частицы скрыты
        for (const c of scene.children) if (c !== train && !(c as THREE.Light).isLight) c.visible = false;
      }
      renderer.render(scene, camera);

      // подписи
      const w = host.clientWidth;
      const h = host.clientHeight;
      for (const l of LABELS) {
        const el = labelRefs.current[l.id];
        if (!el) continue;
        const hidden = !labelsRef.current || !l.views.includes(vr.view) || (l.id === 'balloon' && !balloon.visible) ||
          (vr.view === 'exploded' && explode < 0.6);
        anchors[l.id].getWorldPosition(tmp).project(camera);
        const x = (tmp.x * 0.5 + 0.5) * w;
        const y = (-tmp.y * 0.5 + 0.5) * h;
        if (hidden || tmp.z > 1 || x < 0 || x > w - 20 || y < 44 || y > h - 26) {
          el.style.opacity = '0';
        } else {
          el.style.opacity = '1';
          el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
      }

      // числовая сводка в углу
      if (hudRef.current && now - hudTick > 200) {
        hudTick = now;
        const ht = hudText.current;
        const dia = k.balloonDiameter > 0 ? `${fmt(k.balloonDiameter, 2, ht.lang)} ${ht.m}` : '—';
        hudRef.current.textContent = `${fmt(k.alt / 1000, 2, ht.lang)} ${ht.km}  ·  Ø ${dia}`;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      heroIO?.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      textures.forEach((x) => x.dispose());
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [engineRef, hero]);

  if (failed) return fallback ?? <SceneFallback />;
  if (hero) return <div className="scene hero"><div className="scene-canvas" ref={hostRef} /></div>;

  return (
    <div className="scene">
      <div className="scene-canvas" ref={hostRef} />
      <div className="scene-labels" aria-hidden="true">
        {LABELS.map((l) => (
          <div key={l.id} className="scene-label" ref={(el) => { labelRefs.current[l.id] = el; }}>
            <span>{t(l.key)}</span>
          </div>
        ))}
      </div>
      <div className="scene-tools">
        <div className="seg">
          <button className={view === 'all' ? 'on' : ''} onClick={() => setView('all')}>{t('scene.viewAll')}</button>
          <button className={view === 'sat' ? 'on' : ''} onClick={() => setView('sat')}>{t('scene.viewSat')}</button>
          <button className={view === 'exploded' ? 'on' : ''} onClick={() => setView('exploded')}>{t('scene.viewExploded')}</button>
        </div>
        <label className="check">
          <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
          {t('scene.labels')}
        </label>
      </div>
      <div className="scene-hud" ref={hudRef} />
      <div className="scene-foot">{t('scene.hint')} · {t('scene.notToScale')}</div>
    </div>
  );
}
