import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { tilt } from '../core/derived';
import { useData, useStore } from '../store/store';
import { useGetter } from '../lib/hooks';
import { loadModel } from '../store/persist';

/** Текстура солнечной панели: тёмно-синие ячейки с сеткой */
function panelTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b2a4a';
  g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 2; x++) for (let y = 0; y < 3; y++) {
    g.fillStyle = '#20386b';
    g.fillRect(10 + x * 56, 8 + y * 39, 52, 35);
    g.strokeStyle = 'rgba(140,180,255,.25)';
    g.strokeRect(10 + x * 56, 8 + y * 39, 52, 35);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Временная модель: кубсат 1U (10×10×11 см), пока конструктор не подготовил корпус */
function CubeSat() {
  const tex = useMemo(panelTexture, []);
  const rail = '#9aa6b8';
  return (
    <group>
      <mesh castShadow><boxGeometry args={[1, 1.1, 1]} /><meshStandardMaterial color="#2a3446" metalness={0.6} roughness={0.45} /></mesh>
      {[[0.51, 0, 0, 0, Math.PI / 2, 0], [-0.51, 0, 0, 0, -Math.PI / 2, 0], [0, 0, 0.51, 0, 0, 0], [0, 0, -0.51, 0, Math.PI, 0]].map((p, i) => (
        <mesh key={i} position={[p[0], p[1], p[2]]} rotation={[p[3], p[4], p[5]]}><planeGeometry args={[0.86, 0.96]} /><meshStandardMaterial map={tex} metalness={0.3} roughness={0.35} /></mesh>
      ))}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
        <mesh key={i} position={[x * 0.5, 0, z * 0.5]}><boxGeometry args={[0.08, 1.16, 0.08]} /><meshStandardMaterial color={rail} metalness={0.8} roughness={0.3} /></mesh>
      ))}
      {/* окно датчика освещённости BH1750 и антенна */}
      <mesh position={[0.2, 0.56, 0.2]}><cylinderGeometry args={[0.07, 0.07, 0.02, 24]} /><meshStandardMaterial color="#e9e2ff" emissive="#a78bfa" emissiveIntensity={0.5} /></mesh>
      <mesh position={[-0.25, 0.85, -0.25]}><cylinderGeometry args={[0.012, 0.012, 0.6, 8]} /><meshStandardMaterial color="#d9dde5" metalness={0.9} roughness={0.2} /></mesh>
    </group>
  );
}

function Uploaded({ buf, onError }: { buf: ArrayBuffer; onError(e: string): void }) {
  const [obj, setObj] = useState<THREE.Object3D | null>(null);
  useEffect(() => {
    let alive = true;
    new GLTFLoader().parse(buf.slice(0), '', (g) => {
      if (!alive) return;
      const root = g.scene;
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3()).length() || 1;
      const center = box.getCenter(new THREE.Vector3());
      root.position.sub(center);
      const wrap = new THREE.Group();
      wrap.add(root);
      wrap.scale.setScalar(1.8 / size);
      setObj(wrap);
    }, (e: unknown) => alive && onError(String((e as { message?: string })?.message ?? e)));
    return () => { alive = false; };
  }, [buf, onError]);
  return obj ? <primitive object={obj} /> : null;
}

/** Подпись в сцене спрайтом (без DOM-элементов поверх WebGL) */
function Label({ text, color, position }: { text: string; color: string; position: THREE.Vector3 }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.font = 'bold 44px -apple-system, Segoe UI, sans-serif';
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 32, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [text, color]);
  return <sprite position={position} scale={0.22}><spriteMaterial map={tex} transparent depthTest={false} /></sprite>;
}

function Axes() {
  const items: [THREE.Vector3, string, string][] = [
    [new THREE.Vector3(1, 0, 0), '#e76624', 'X'],
    [new THREE.Vector3(0, 0, -1), '#00a888', 'Y'],
    [new THREE.Vector3(0, 1, 0), '#338ced', 'Z'],
  ];
  return (
    <group>
      {items.map(([dir, color, label]) => (
        <group key={label}>
          <arrowHelper args={[dir, new THREE.Vector3(0, 0, 0), 1.25, color, 0.12, 0.07]} />
          <Label text={label} color={color} position={dir.clone().multiplyScalar(1.4)} />
        </group>
      ))}
    </group>
  );
}

const D = Math.PI / 180;
/** Оси MPU6050 → оси сцены: X→X, Y→−Z, Z→вверх (Y сцены) */
function targetQuat(roll: number, pitch: number, yaw: number) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw * D);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -pitch * D));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), roll * D));
  return q;
}

function Body({ model, showAxes, onError }: { model: ArrayBuffer | null; showAxes: boolean; onError(e: string): void }) {
  const ref = useRef<THREE.Group>(null);
  const data = useData();
  const get = useGetter();
  const last = data[data.length - 1];
  const target = useMemo(() => {
    if (!last) return new THREE.Quaternion();
    const tl = tilt(last, get);
    return targetQuat(tl?.roll ?? 0, tl?.pitch ?? 0, last.sim?.yaw ?? 0);
  }, [last, get]);
  useFrame((_, dt) => { ref.current?.quaternion.slerp(target, Math.min(1, dt * 6)); });
  return (
    <group ref={ref}>
      {model ? <Uploaded buf={model} onError={onError} /> : <CubeSat />}
      {showAxes && <Axes />}
    </group>
  );
}

function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export default function Scene3D({ height = 420, showAxes = true, modelVersion = 0 }: { height?: number | string; showAxes?: boolean; modelVersion?: number }) {
  const [model, setModel] = useState<ArrayBuffer | null>(null);
  const [glbError, setGlbError] = useState<string | null>(null);
  const lang = useStore((s) => s.settings.lang);
  useEffect(() => { setGlbError(null); void loadModel().then((m) => setModel(m?.buf ?? null)).catch(() => setModel(null)); }, [modelVersion]);
  if (!hasWebGL()) return <div style={{ height }} className="grid place-items-center text-sm text-ink-3">{lang === 'ru' ? 'WebGL недоступен на этом устройстве — 3D-вид отключён.' : 'WebGL is unavailable on this device — 3D view disabled.'}</div>;
  return (
    <div style={{ height }} className="relative overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_50%_30%,#111a33,#000_72%)]">
      <Canvas camera={{ position: [2.6, 1.9, 2.8], fov: 40 }} dpr={[1, 2]} gl={{ antialias: true }}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[4, 6, 3]} intensity={1.6} />
        <directionalLight position={[-3, -2, -4]} intensity={0.35} color="#5fa8ff" />
        <Body model={glbError ? null : model} showAxes={showAxes} onError={setGlbError} />
        <gridHelper args={[6, 12, '#1d2338', '#11162a']} position={[0, -1.1, 0]} />
        <OrbitControls enablePan={false} minDistance={2} maxDistance={8} />
      </Canvas>
      {glbError && <div className="absolute left-3 top-3 rounded-md bg-bad/20 px-2 py-1 text-xs text-bad">{lang === 'ru' ? 'Не удалось открыть GLB — показана временная модель' : 'Could not open GLB — showing placeholder'}: {glbError}</div>}
    </div>
  );
}
