import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { disposeScene } from '../src/components/scene/sceneResources';
import { ART_WORLD_HEIGHT, makePartFocus, makePartFramer, flyPart, openView, PART_ORDER, partsSpread, SPREAD_STOP } from '../src/components/scene/partsMotion';
import { buildTrain } from '../src/components/scene/train';

describe('Разбор куба', () => {
  const scene = new THREE.Scene();
  const textures: THREE.Texture[] = [];
  let rig: ReturnType<typeof buildTrain>;

  beforeAll(() => {
    // В Vitest canvas-текстуры имеют размеры, но для проверки геометрии растровый вывод не нужен.
    const ctx = new Proxy({}, {
      get: (_, key) => key === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => undefined,
    });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    rig = buildTrain(scene, textures, () => .5, true, { inspect: true });
  });

  afterAll(() => {
    disposeScene(scene, textures);
    vi.unstubAllGlobals();
  });

  it('прокрутка только разбирает куб, а собирает его обратная прокрутка', () => {
    expect(partsSpread(0)).toBe(0);
    expect(partsSpread(SPREAD_STOP)).toBe(1);
    expect(partsSpread(1)).toBe(1);
    for (let i = 1; i <= 100; i++) expect(partsSpread(i / 100)).toBeGreaterThanOrEqual(partsSpread((i - 1) / 100));
  });

  it('деталь подлетает только по нажатию, а новая вылетает, когда прежняя вернулась', () => {
    const focus = { index: -1, t: 0 };
    expect(flyPart(focus, -1, 16)).toBe(false);
    expect(focus).toEqual({ index: -1, t: 0 });
    while (flyPart(focus, 3, 16)) expect(focus.index).toBe(3);
    expect(focus).toEqual({ index: 3, t: 1 });
    const seen: number[] = [];
    while (flyPart(focus, 5, 16)) {
      if (focus.index === 5 && !seen.includes(5)) expect(focus.t).toBe(0);
      seen.push(focus.index);
    }
    expect(seen[0]).toBe(3);
    expect(focus).toEqual({ index: 5, t: 1 });
    while (flyPart(focus, -1, 16)) expect(focus.index).toBe(5);
    expect(focus).toEqual({ index: -1, t: 0 });
  });

  it('на широком экране куб раскрыт вдоль, на телефоне — круче вверх', () => {
    const wide = openView(1440, 836).up, tall = openView(375, 560).up;
    expect(wide.x).toBeGreaterThan(wide.y);
    expect(tall.y).toBeGreaterThan(tall.x);
    for (const up of [wide, tall]) {
      expect(up.length()).toBeCloseTo(1);
      expect(up.z).toBeGreaterThan(.5); // платы повёрнуты к зрителю
    }
  });

  it.each([[1440, 836, .58, .17], [1280, 616, .58, .17], [820, 640, .4, 0], [375, 420, .4, 0], [320, 380, .4, 0]])('крупная деталь целиком помещается в кадр %d × %d', (width, height, fill, x) => {
    const frame = { stageHeight: height, width, height, fill, x };
    const pixelsPerUnit = height / ART_WORLD_HEIGHT;
    rig.pose(0, .12, 0, 1, -2.35);
    rig.sat.rotation.set(.41, -.4, -.07);
    for (const id of PART_ORDER) {
      const part = rig.parts[id];
      const { focus, pivot } = makePartFocus(part);
      makePartFramer(id, focus)(1, frame, part.localToWorld(pivot), part.getWorldQuaternion(new THREE.Quaternion()));
      const bounds = new THREE.Box3();
      const point = new THREE.Vector3();
      // Проверяем проекцию самих вершин, а не оценку по описывающим параллелепипедам.
      focus.traverseVisible((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const attribute = node.geometry.getAttribute('position');
        for (let j = 0; j < attribute.count; j++) {
          bounds.expandByPoint(point.fromBufferAttribute(attribute, j).applyMatrix4(node.matrixWorld));
        }
      });
      const share = (bounds.max.y - bounds.min.y) * pixelsPerUnit / height;
      expect(share, id).toBeGreaterThan(fill * .5);
      expect(share, id).toBeLessThanOrEqual(fill + .01);
      expect(Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) * pixelsPerUnit, id).toBeLessThan(width / 2);
      expect(Math.max(Math.abs(bounds.min.y), Math.abs(bounds.max.y)) * pixelsPerUnit, id).toBeLessThan(height / 2);
    }
  });
});
