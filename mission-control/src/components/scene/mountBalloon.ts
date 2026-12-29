import * as THREE from 'three';
import type { BalloonStageProps } from './BalloonStage';
import { balloonRadius, stageView } from './balloonLayout';
import { buildTrain } from './train';
import { burstPose } from './burstPose';
import { disposeScene } from './sceneResources';

export function mountBalloon(host: HTMLElement, frame: HTMLElement, read: () => BalloonStageProps, onReady: (ready: boolean) => void) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0); // иначе первая очистка — непрозрачный чёрный, и без анимации он так и остаётся
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  const scene = new THREE.Scene();
  const textures: THREE.Texture[] = [];
  let seed = 12345;
  const rig = buildTrain(scene, textures, () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296), false, { burst: Boolean(read().motionSource) || read().burstAt !== undefined });
  const camera = new THREE.OrthographicCamera();
  const key = new THREE.DirectionalLight('#fff9ec', 3.1);
  const fill = new THREE.HemisphereLight('#e2eeff', '#8aa4c4', 2.1); // снизу подсвечивает голубая Земля
  const rim = new THREE.DirectionalLight('#c6dbff', 1.1);
  rim.position.set(3, 2, -4);
  scene.add(key, fill, rim);
  const canvas = renderer.domElement;
  host.append(canvas);

  if (read().motionSource) {
    // ленты и пыль готовим заранее: сборка шейдера в момент хлопка дала бы рывок
    rig.pose(balloonRadius(read().diameterM), .12, 0, 0, -2.35, .1);
    renderer.compile(scene, camera);
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = !('IntersectionObserver' in window);
  let lost = false;
  let ready = false;
  let raf = 0;
  let last = 0;
  let width = 0;
  let height = 0;
  let diameter = read().diameterM;
  let open = read().burst ? 1 : .12;

  function draw(now: number) {
    raf = 0;
    if (!visible || lost || document.hidden || !width || !height) return;
    const input = read();
    const dt = last ? Math.min(.1, (now - last) / 1000) : .05;
    last = now;
    const settle = (value: number, target: number) =>
      motion.matches || Math.abs(target - value) < .003 ? target : THREE.MathUtils.damp(value, target, 11, dt);
    const scripted = Boolean(input.motionSource || input.burstAt !== undefined);
    const burst = input.burstAt === undefined ? undefined : burstPose(input.burstAt);
    const openTarget = burst?.open ?? (input.burst ? 1 : .12);
    diameter = scripted ? input.diameterM : settle(diameter, input.diameterM);
    open = scripted ? openTarget : settle(open, openTarget);

    const rect = frame.getBoundingClientRect();
    const bounds = host.getBoundingClientRect();
    const frameW = frame.clientWidth;
    const frameH = frame.clientHeight;
    if (!frameW || !frameH) return;
    // Связка стоит по рамке, а рисуется на весь холст: иначе лоскуты срезало бы по краю рамки.
    const radius = balloonRadius(diameter);
    const view = stageView(radius, input.closeUp ?? 0, burst?.frame ?? 0, frameW / frameH);
    const unit = view.height / frameH;
    const left = rect.left - bounds.left;
    camera.left = -(frameW / 2 + left) * unit;
    camera.right = camera.left + width * unit;
    camera.top = view.top + (rect.top - bounds.top) * unit;
    camera.bottom = camera.top - height * unit;
    camera.near = .1;
    camera.far = 60;
    camera.position.set(0, 0, 24);
    camera.updateProjectionMatrix();
    key.position.set(...(input.sun ?? [-4, 6, 5]));
    fill.intensity = THREE.MathUtils.lerp(2.1, 1.35, THREE.MathUtils.clamp(input.altKm / 31, 0, 1));

    rig.sat.rotation.y = -.58;
    rig.train.rotation.z = motion.matches || scripted ? 0 : Math.sin(now / 1400) * .012;
    rig.pose(input.burst && burst === undefined ? 0 : radius, open, 0, 0, -2.35, input.burstAt);
    renderer.render(scene, camera);
    if (!ready) { ready = true; onReady(true); }
    if (diameter !== input.diameterM || open !== openTarget || (!motion.matches && !scripted)) invalidate();
  }

  function invalidate() {
    if (!raf && visible && !lost && !document.hidden) raf = requestAnimationFrame(draw);
  }
  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (width && height) renderer.setSize(width, height, false);
    invalidate();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  observer.observe(frame);
  const intersection = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    if (visible) invalidate();
    else { cancelAnimationFrame(raf); raf = 0; }
  }) : null;
  intersection?.observe(host);
  const onLoss = (event: Event) => {
    event.preventDefault();
    lost = true;
    ready = false;
    cancelAnimationFrame(raf);
    raf = 0;
    onReady(false);
  };
  const onRestore = () => { lost = false; resize(); };
  canvas.addEventListener('webglcontextlost', onLoss);
  canvas.addEventListener('webglcontextrestored', onRestore);
  document.addEventListener('visibilitychange', invalidate);
  motion.addEventListener('change', invalidate);
  resize();
  return {
    invalidate,
    dispose() {
      cancelAnimationFrame(raf);
      observer.disconnect();
      intersection?.disconnect();
      document.removeEventListener('visibilitychange', invalidate);
      motion.removeEventListener('change', invalidate);
      canvas.removeEventListener('webglcontextlost', onLoss);
      canvas.removeEventListener('webglcontextrestored', onRestore);
      disposeScene(scene, textures);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
