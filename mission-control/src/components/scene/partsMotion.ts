import * as THREE from 'three';
import type { PartId } from '../../content/about';
import { span } from '../../lib/useScrollScene';

export const PART_ORDER = ['bme280', 'lora', 'gps', 'esp32', 'sd', 'ina219', 'battery', 'ds18b20'] as const satisfies readonly PartId[];

/** Что сейчас на экране: spread — насколько куб разобран; index — деталь, взятая крупно (−1 — никакая), amount — насколько она приблизилась. */
export interface PartsPose { spread: number; index: number; amount: number }

/** Прокрутка только разбирает куб. Последняя треть пути — пауза: все детали на виду. */
export const partsSpread = (progress: number) => span(.04, .64, progress);
/** До какого места прокрутить, чтобы куб был уже разобран. */
export const SPREAD_STOP = .74;

const FLY_MS = 620;
const BACK_MS = 380;

/**
 * Деталь подлетает только по нажатию. Один кадр: focus.t идёт к 1 у выбранной детали и к 0 у прежней.
 * Новая деталь вылетает, когда прежняя вернулась на плату. Возвращает true, пока движение не закончилось.
 */
export function flyPart(focus: { index: number; t: number }, target: number, elapsedMs: number): boolean {
  if (focus.index !== target) {
    if (focus.index >= 0) focus.t = Math.max(0, focus.t - elapsedMs / BACK_MS);
    if (focus.index >= 0 && focus.t > 0) return true;
    focus.index = target;
    focus.t = 0;
    return target >= 0;
  }
  if (target < 0) return false;
  focus.t = Math.min(1, focus.t + elapsedMs / FLY_MS);
  return focus.t < 1;
}

/** Широкий кадр: корпус слева внизу, крышка справа вверху. Узкий: ось круче, чтобы занять высоту. */
export function openView(width: number, height: number) {
  const tilt = THREE.MathUtils.clamp(THREE.MathUtils.mapLinear(width / height, .8, 1.7, .86, .40), .40, .86);
  const facing = .71; // насколько платы повёрнуты к зрителю
  const across = Math.sqrt(1 - facing * facing);
  const up = new THREE.Vector3(across * Math.cos(tilt), across * Math.sin(tilt), facing);
  const left = new THREE.Vector3().crossVectors(up, new THREE.Vector3(0, 1, 0)).normalize();
  const down = new THREE.Vector3().crossVectors(up, left);
  return { up, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(down, up, left)) };
}

type Axes = [number, number, number];
const motion: Record<PartId, { angle: Axes; reach: Axes; turn: Axes }> = {
  bme280: { angle: [.88, -.2, .91], reach: [.32, .09, .1], turn: [.03, -.22, -.12] },
  lora: { angle: [1.02, .06, -.17], reach: [-.09, .54, .05], turn: [.2, .15, .22] },
  gps: { angle: [1.23, -.17, .22], reach: [-.25, .32, .04], turn: [.21, -.15, .07] },
  esp32: { angle: [1.24, .14, -.13], reach: [-.12, -.16, .1], turn: [-.2, .10, -.08] },
  sd: { angle: [1.12, -.3, .14], reach: [.02, -.34, .21], turn: [.18, .08, -.18] },
  ina219: { angle: [1.08, .26, .28], reach: [.19, .08, .16], turn: [-.13, -.22, .09] },
  battery: { angle: [.44, -.48, 1.16], reach: [-.3, -.12, .24], turn: [1.05, .21, .12] },
  ds18b20: { angle: [.72, .22, -.4], reach: [.24, -.2, .18], turn: [.1, .28, -.14] },
};

/** Камера смотрит вдоль Z. Размер считаем по всем мешам детали в плоскости кадра. */
export function partBounds(object: THREE.Object3D, result: THREE.Box3) {
  object.updateWorldMatrix(true, true);
  result.makeEmpty();
  const point = new THREE.Vector3();
  object.traverseVisible((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
    const { min, max } = child.geometry.boundingBox!;
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
      result.expandByPoint(point.set(x, y, z).applyMatrix4(child.matrixWorld));
    }
  });
  return result;
}

/** Размеры кадра в пикселях. fill — какую долю высоты сцены займёт деталь крупно, x — насколько она правее середины, в долях ширины кадра. */
export interface PartFrame { stageHeight: number; width: number; height: number; fill?: number; x?: number }
export const ART_WORLD_HEIGHT = 6.35;

export function makePartFocus(source: THREE.Group) {
  const pivot = partBounds(source, new THREE.Box3()).getCenter(new THREE.Vector3());
  source.worldToLocal(pivot);
  const focus = new THREE.Group();
  const content = source.clone(true);
  content.position.copy(pivot).negate();
  content.quaternion.identity();
  focus.add(content);
  return { focus, pivot };
}

export function makePartFramer(id: PartId, node: THREE.Group) {
  const { angle, turn, reach } = motion[id];
  const peak = new THREE.Quaternion().setFromEuler(new THREE.Euler(...angle));
  const bend = new THREE.Quaternion();
  const swing = new THREE.Euler();
  const bounds = new THREE.Box3();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();

  return (amount: number, frame: PartFrame, origin: THREE.Vector3, rest: THREE.Quaternion) => {
    node.position.set(0, 0, 0);
    node.scale.setScalar(1);
    node.quaternion.copy(rest).slerp(peak, amount);
    const arc = Math.sin(Math.PI * amount);
    swing.set(turn[0] * arc, turn[1] * arc, turn[2] * arc);
    node.quaternion.premultiply(bend.setFromEuler(swing));
    partBounds(node, bounds).getSize(size);
    bounds.getCenter(center);
    const unit = ART_WORLD_HEIGHT / frame.height;
    const scale = Math.min((frame.fill ?? .4) * frame.stageHeight / size.y, .80 * frame.width / size.x, .93 * frame.height / size.y) * unit;
    const zoom = THREE.MathUtils.lerp(1, scale, amount);
    node.scale.setScalar(zoom);
    node.position.copy(origin).lerp(center.multiplyScalar(-scale), amount);
    node.position.x += (frame.x ?? 0) * frame.width * unit * amount + reach[0] * arc;
    node.position.y += reach[1] * arc;
    node.position.z += reach[2] * arc + 9 * amount; // ближе всех плат
    node.updateMatrixWorld(true);
  };
}
