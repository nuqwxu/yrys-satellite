import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BALLOON_BASE_Y } from './balloonLayout';

export type View = 'all' | 'sat' | 'exploded';

export function flightCamera(canvas: HTMLCanvasElement) {
  const camera = new THREE.PerspectiveCamera(39, 1, .1, 600);
  camera.position.set(5, 7, 20);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 2.5;
  controls.maxDistance = 45;
  controls.target.set(0, 5, 0);
  controls.dampingFactor = .12;
  const target = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const ground = new THREE.Vector3();
  let previousHeight = 0;
  return {
    camera,
    controls,
    update(view: View, reframe: boolean, radius: number, satY: number, landed: number, still: boolean, dt: number, deflate = 0) {
      const all = view === 'all';
      const balloonTop = radius > 0 ? BALLOON_BASE_Y + radius * 2.32 : 4.8;
      const top = all ? THREE.MathUtils.lerp(balloonTop, 4.8, deflate) : satY + .2;
      const widthFactor = Math.max(.65, Math.min(1, camera.aspect));
      target.set(0, all ? (top + satY) / 2 : satY + .1, 0);
      let h = all ? top - satY + 1.9 : view === 'sat' ? 2.8 : 4.7;
      if (all && landed > 0) {
        // после посадки в кадре куб и лежащий рядом парашют: они вытянуты вширь, а не вверх
        ground.set(1.75, satY + .25, .35);
        target.lerp(ground, landed);
        h = THREE.MathUtils.lerp(h, 7.6 * widthFactor / camera.aspect, landed);
      }
      // у земли смотрим сверху: камера не проваливается под поле, и купол виден целиком
      controls.maxPolarAngle = Math.PI * (1 - .62 * landed);
      if (reframe) {
        const distance = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / widthFactor;
        offset.copy(camera.position).sub(controls.target).setLength(distance);
        if (!all && offset.y < distance * .2) offset.y = distance * .2;
        camera.position.copy(target).add(offset);
        controls.target.copy(target);
      } else {
        offset.copy(target).sub(controls.target).multiplyScalar(still ? 1 : Math.min(1, dt * 3));
        controls.target.add(offset);
        camera.position.add(offset);
      }
      if (!reframe && all && previousHeight > 0) {
        offset.copy(camera.position).sub(controls.target).multiplyScalar(h / previousHeight);
        const length = THREE.MathUtils.clamp(offset.length(), controls.minDistance, controls.maxDistance);
        camera.position.copy(controls.target).add(offset.setLength(length));
      }
      previousHeight = h;
      controls.enableDamping = !still;
      controls.update();
    },
    key(key: string) {
      const direction = { ArrowLeft: [-.13, 0], ArrowRight: [.13, 0], ArrowUp: [0, -.13], ArrowDown: [0, .13] }[key];
      offset.copy(camera.position).sub(controls.target);
      if (direction) {
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += direction[0];
        spherical.phi += direction[1];
        offset.setFromSpherical(spherical.makeSafe());
      } else if (key === '+' || key === '=' || key === '-') {
        offset.setLength(THREE.MathUtils.clamp(offset.length() * (key === '-' ? 1.15 : .87), controls.minDistance, controls.maxDistance));
      } else return false;
      camera.position.copy(controls.target).add(offset);
      controls.update();
      return true;
    },
  };
}
