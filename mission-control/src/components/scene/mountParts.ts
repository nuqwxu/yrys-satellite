import * as THREE from 'three';
import { buildTrain, LAYER_Y } from './train';
import { disposeScene } from './sceneResources';
import { span } from '../../lib/useScrollScene';
import { ART_WORLD_HEIGHT, makePartFocus, makePartFramer, openView, PART_ORDER, type PartFrame, type PartsPose } from './partsMotion';

/** Где на экране стоит деталь, в пикселях от левого верхнего угла рисунка. */
export type PlaceParts = (points: readonly (readonly [number, number])[]) => void;

/** «Что внутри»: корпус, из которого по очереди выезжают крышка и платы. Выбранная деталь подлетает к зрителю, остальное бледнеет. */
export function mountParts(host: HTMLElement, stage: HTMLElement, read: () => PartsPose, ready: (yes: boolean) => void, placeParts: PlaceParts) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    return;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  const canvas = renderer.domElement;
  host.append(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();
  camera.position.z = 20;
  camera.far = 60;
  const key = new THREE.DirectionalLight('#fff', 3.15);
  const bounce = new THREE.DirectionalLight('#e0ecff', 1.4);
  key.position.set(-4, 7, 6);
  bounce.position.set(3, -2, 5);
  scene.add(key, bounce, new THREE.HemisphereLight('#f5f8ff', '#a3adb9', 2.15));
  const textures: THREE.Texture[] = [];
  let seed = 9301;
  const rig = buildTrain(scene, textures, () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296), true, { inspect: true });

  const focusParts = PART_ORDER.map((id) => {
    const source = rig.parts[id];
    const { focus, pivot } = makePartFocus(source);
    scene.add(focus);
    // у выносного датчика подписываем плату на конце штанги, а не её середину
    const mark = id === 'bme280' ? new THREE.Vector3(1.06, .5, 0) : pivot;
    return { source, focus, pivot, mark, place: makePartFramer(id, focus) };
  });

  const materials = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  const useFade = (material: THREE.Material) => {
    let faded = materials.get(material);
    if (!faded) {
      faded = (material as THREE.MeshStandardMaterial).clone();
      materials.set(material, faded);
    }
    return faded;
  };
  rig.sat.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.material = Array.isArray(node.material) ? node.material.map(useFade) : useFade(node.material);
  });
  rig.antenna.visible = false; // штырь LoRa длиннее всего рисунка

  const origin = new THREE.Vector3();
  const rest = new THREE.Quaternion();
  const closedTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(.27, -.63, 0));
  const middle = new THREE.Vector3();
  const points = PART_ORDER.map(() => [0, 0] as [number, number]);
  const data: PartFrame = { width: 0, height: 0, stageHeight: 0 };
  let visible = !('IntersectionObserver' in window);
  let lost = false;
  let shown = false;
  let raf = 0;

  function draw() {
    raf = 0;
    if (!visible || lost || document.hidden || !data.width || !data.height) return;
    const state = read();
    const focus = state.amount;
    const active = focus > .0001;
    const compact = stage.clientWidth < 1200;
    const { spread } = state;
    rig.pose(0, .12, 0, spread, -2.35);
    rig.showCube(true);
    const open = span(0, .8, spread);
    const { up, turn } = openView(data.width, data.height);
    rig.sat.quaternion.copy(closedTurn).slerp(turn, open);
    // Разобранный куб занимает кадр целиком: длина вдоль оси и ширина корпуса поперёк неё.
    const view = { width: ART_WORLD_HEIGHT * data.width / data.height, height: ART_WORLD_HEIGHT };
    const length = LAYER_Y[3] + .75;
    const fit = Math.min(view.width * (compact ? .96 : .80) / (length * up.x + .95), view.height * (compact ? .98 : .86) / (length * up.y + 1.05));
    rig.train.scale.setScalar(THREE.MathUtils.lerp(compact ? 2.5 : 2.15, fit, open));
    middle.copy(up).multiplyScalar(-(length / 2 - .6) * fit);
    if (!compact) middle.y += view.height * .06; // внизу место для выносного датчика
    rig.train.position.set(middle.x, middle.y, 0).multiplyScalar(open);
    rig.train.updateMatrixWorld(true);
    // Копия детали сохраняет исходные материалы, а остальное бледнеет.
    for (const [original, faded] of materials) {
      const alpha = 1 - .94 * focus;
      faded.opacity = original.opacity * alpha;
      const transparent = original.transparent || alpha < 1;
      if (faded.transparent !== transparent) { faded.transparent = transparent; faded.needsUpdate = true; }
      faded.depthWrite = original.depthWrite && alpha > .5;
    }
    data.x = compact ? 0 : .17;
    data.fill = compact ? .4 : .58;
    for (const [i, part] of focusParts.entries()) {
      const selected = active && state.index === i;
      part.focus.visible = selected;
      part.source.visible = !selected;
      part.source.localToWorld(origin.copy(part.mark));
      points[i][0] = (origin.x / view.width + .5) * data.width;
      points[i][1] = (.5 - origin.y / view.height) * data.height;
      if (!selected) continue;
      part.source.localToWorld(origin.copy(part.pivot));
      part.source.getWorldQuaternion(rest);
      // В нулевой фазе копия точно совпадает с модулем на плате.
      part.place(focus, data, origin, rest);
      part.focus.scale.setScalar(part.focus.scale.x + (rig.train.scale.x - 1) * (1 - focus));
    }
    placeParts(points);
    renderer.render(scene, camera);
    if (!shown) { shown = true; ready(true); }
  }

  function invalidate() {
    if (!raf && visible && !lost && !document.hidden) raf = requestAnimationFrame(draw);
  }
  function resize() {
    data.width = host.clientWidth;
    data.height = host.clientHeight;
    data.stageHeight = stage.clientHeight;
    if (data.width && data.height) {
      renderer.setSize(data.width, data.height, false);
      const half = ART_WORLD_HEIGHT / 2;
      camera.top = half;
      camera.bottom = -half;
      camera.right = half * data.width / data.height;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      invalidate();
    }
  }
  const size = new ResizeObserver(resize);
  size.observe(host);
  size.observe(stage);
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) invalidate();
    else { cancelAnimationFrame(raf); raf = 0; }
  }) : null;
  observer?.observe(host);
  const onLoss = (event: Event) => {
    event.preventDefault();
    lost = true;
    shown = false;
    cancelAnimationFrame(raf);
    raf = 0;
    ready(false);
  };
  const onRestore = () => { lost = false; resize(); };
  canvas.addEventListener('webglcontextlost', onLoss);
  canvas.addEventListener('webglcontextrestored', onRestore);
  document.addEventListener('visibilitychange', invalidate);
  resize();

  return {
    invalidate,
    dispose() {
      cancelAnimationFrame(raf);
      size.disconnect();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', invalidate);
      canvas.removeEventListener('webglcontextlost', onLoss);
      canvas.removeEventListener('webglcontextrestored', onRestore);
      for (const original of materials.keys()) original.dispose();
      disposeScene(scene, textures);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
