import * as THREE from 'three';
import type { Key } from '../../i18n';
import type { View } from './camera';

export const LABELS: { id: string; key: Key; views: View[] }[] = [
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

type Bounds = { left: number; right: number; top: number; bottom: number };
const box = new THREE.Box3();
const point = new THREE.Vector3();

function screenBounds(model: THREE.Object3D, camera: THREE.Camera, width: number, height: number): Bounds {
  box.setFromObject(model);
  const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    point.set(x, y, z).project(camera);
    const sx = (point.x + 1) * width / 2, sy = (1 - point.y) * height / 2;
    bounds.left = Math.min(bounds.left, sx);
    bounds.right = Math.max(bounds.right, sx);
    bounds.top = Math.min(bounds.top, sy);
    bounds.bottom = Math.max(bounds.bottom, sy);
  }
  return bounds;
}

export function placeLabels(
  elements: Record<string, HTMLDivElement | null>, anchors: Record<string, THREE.Object3D>,
  camera: THREE.Camera, host: HTMLElement, view: View, enabled: boolean, balloon: boolean,
  satModel: THREE.Object3D, balloonModel: THREE.Object3D, toolbarHeight: number,
) {
  for (const el of Object.values(elements)) if (el) el.hidden = true;
  if (!enabled) return;

  const w = host.clientWidth, h = host.clientHeight;
  const rowHeight = 44;
  const firstRow = toolbarHeight + 8;
  const room = Math.max(1, Math.floor((h - firstRow - 8) / rowHeight));
  const sat = screenBounds(satModel, camera, w, h);
  const envelope = view === 'all' && balloon ? screenBounds(balloonModel, camera, w, h) : null;
  const columnWidth = Math.max(90, Math.min(184, w * .29));
  const columns: { el: HTMLDivElement; x: number; y: number; edge: Bounds | null }[][] = [[], []];
  for (const label of LABELS) {
    const el = elements[label.id];
    if (!el || !label.views.includes(view) || (label.id === 'balloon' && !balloon)) continue;
    anchors[label.id].getWorldPosition(point).project(camera);
    const x = (point.x + 1) * w / 2, y = (1 - point.y) * h / 2;
    if (point.z > 1 || x < 0 || y < 0 || x > w || y > h) continue;
    const edge = label.id === 'balloon' ? envelope : label.id === 'parachute' ? null : sat;
    const leftRoom = (edge?.left ?? x) - 16;
    const rightRoom = w - (edge?.right ?? x) - 16;
    const near = Number(x >= w / 2);
    // подпись ставим с ближней стороны, если она там помещается: линии не пересекаются
    const side = (near ? rightRoom : leftRoom) >= Math.min(columnWidth, 110) ? near : Number(rightRoom >= leftRoom);
    columns[columns[side].length < room ? side : 1 - side].push({ el, x, y, edge });
  }

  columns.forEach((column, side) => {
    column.sort((a, b) => a.y - b.y);
    let minY = firstRow;
    for (const [i, { el, x, y, edge }] of column.entries()) {
      const top = Math.max(minY, Math.min(y - rowHeight / 2, h - 8 - (column.length - i) * rowHeight));
      minY = top + rowHeight;
      const objects = [sat, envelope].filter((item): item is Bounds => !!item && item.bottom >= top && item.top <= top + rowHeight);
      const roomAtRow = side ? w - Math.max(0, ...objects.map((item) => item.right)) - 16
        : Math.min(w, ...objects.map((item) => item.left)) - 16;
      const width = roomAtRow >= 90 ? Math.min(columnWidth, roomAtRow) : columnWidth;
      const left = side ? w - width - 8 : 8;
      const end = side ? left : left + width;
      const hasSideRoom = edge && edge !== envelope && (side ? end > edge.right : end < edge.left);
      const limit = view === 'exploded' ? 16 : 32;
      const start = hasSideRoom
        ? x + THREE.MathUtils.clamp((side ? edge.right : edge.left) - x, -limit, limit)
        : x;
      const dx = end - start;
      const dy = top + rowHeight / 2 - y;
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
      el.style.width = `${width}px`;
      el.dataset.side = side ? 'right' : 'left';
      const line = el.firstElementChild as HTMLElement;
      line.style.width = `${Math.hypot(dx, dy)}px`;
      line.style.transform = `translate(${start - left}px,${y - top}px) rotate(${Math.atan2(dy, dx)}rad)`;
      el.hidden = false;
    }
  });
}
