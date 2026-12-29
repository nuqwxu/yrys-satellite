import * as THREE from 'three';
import { filmMaterial } from './burst';
import type { burstPose } from './burstPose';
import { makeCanvasTexture } from './materials';
import { ACROSS, ALONG, crackAt, HOLE, makeShreds, poseShred, shredFade, SHRED_VERTICES } from './shreds';

const PUFFS = 44;
const CRUMBS = 420;

/** Ленты разорванной оболочки, облачко талька, которым пересыпан латекс, и мелкие крошки. Всё — функция от доли разрыва. */
export function makeLatexPieces(parent: THREE.Group, shell: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>, textures: THREE.Texture[]) {
  const shreds = makeShreds();
  const count = shreds.length * SHRED_VERTICES;
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const normal = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const relax = new THREE.BufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  const uv = new Float32Array(count * 2);
  const index: number[] = [];
  const row = ACROSS + 1;
  shreds.forEach((shred, i) => {
    const base = i * SHRED_VERTICES;
    uv.set(shred.uv, base * 2);
    for (let a = 0; a < ALONG; a++) for (let c = 0; c < ACROSS; c++) {
      const p = base + a * row + c;
      index.push(p, p + 1, p + row, p + 1, p + row + 1, p + row);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('aRelax', relax);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6);
  const rubber = shell.material.clone();
  const film = filmMaterial(rubber, true);
  rubber.side = THREE.DoubleSide;
  rubber.depthWrite = true;
  rubber.opacity = 1;
  const ribbons = new THREE.Mesh(geometry, rubber);
  ribbons.frustumCulled = false;
  parent.add(ribbons);

  let seed = 7331;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const toss = () => new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize();

  const soft = makeCanvasTexture(64, (c, size) => {
    const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,.75)');
    g.addColorStop(.45, 'rgba(255,255,255,.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
  });
  textures.push(soft);
  const dust = new THREE.SpriteMaterial({ map: soft, color: '#dbe6f4', transparent: true, depthWrite: false, opacity: 0 });
  const puffs = Array.from({ length: PUFFS }, () => {
    const sprite = new THREE.Sprite(dust);
    parent.add(sprite);
    return { sprite, dir: toss(), size: .9 + rnd() * .7, speed: .16 + rnd() * .34 };
  });

  const crumbAt = new THREE.BufferAttribute(new Float32Array(CRUMBS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const crumbGeometry = new THREE.BufferGeometry();
  crumbGeometry.setAttribute('position', crumbAt);
  const crumbMaterial = new THREE.PointsMaterial({ color: '#eef2f7', size: 1.8, sizeAttenuation: false, transparent: true, depthWrite: false });
  const crumbs = new THREE.Points(crumbGeometry, crumbMaterial);
  crumbs.frustumCulled = false;
  parent.add(crumbs);
  const grains = Array.from({ length: CRUMBS }, () => {
    const dir = toss();
    // крошка отлетает, когда трещина дошла до её места
    const theta = Math.acos(Math.max(-1, Math.min(1, dir.x * HOLE[0] + dir.y * HOLE[1] + dir.z * HOLE[2])));
    return { dir, start: crackAt(theta), speed: .05 + rnd() ** 2 * 1.1, rise: .6 + rnd() * 2 };
  });

  const relaxed = new Float32Array(SHRED_VERTICES);
  const points = position.array as Float32Array;
  const normals = normal.array as Float32Array;
  const state = relax.array as Float32Array;
  let last = -1;

  function shade(base: number) {
    // нормаль — по соседним точкам ленты
    for (let a = 0; a <= ALONG; a++) for (let c = 0; c <= ACROSS; c++) {
      const at = (i: number, j: number) => (base + i * row + j) * 3;
      const p = at(Math.min(ALONG, a + 1), c), q = at(Math.max(0, a - 1), c);
      const r = at(a, Math.min(ACROSS, c + 1)), t = at(a, Math.max(0, c - 1));
      const ax = points[p] - points[q], ay = points[p + 1] - points[q + 1], az = points[p + 2] - points[q + 2];
      const bx = points[r] - points[t], by = points[r + 1] - points[t + 1], bz = points[r + 2] - points[t + 2];
      const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
      const l = Math.hypot(nx, ny, nz) || 1;
      const o = at(a, c);
      normals[o] = nx / l; normals[o + 1] = ny / l; normals[o + 2] = nz / l;
    }
  }

  return (pose: ReturnType<typeof burstPose> | undefined, thickness: number) => {
    const b = pose?.t ?? 0;
    const torn = b > 0;
    shell.visible = !torn;
    ribbons.visible = torn;
    film.value = thickness;
    const mist = torn ? .11 * Math.min(1, b / .10) * Math.max(0, 1 - b / .42) ** 1.5 : 0;
    const shown = torn && b < .7;
    crumbs.visible = shown;
    for (const { sprite } of puffs) sprite.visible = mist > .002;
    if (!torn || b === last) return;
    last = b;
    const fade = shredFade(b);
    shreds.forEach((shred, i) => {
      const base = i * SHRED_VERTICES;
      poseShred(shred, b, points, base * 3, relaxed);
      const alpha = shred.tied ? 1 : fade;
      for (let n = 0; n < SHRED_VERTICES; n++) {
        state[(base + n) * 2] = relaxed[n];
        state[(base + n) * 2 + 1] = alpha;
      }
      if (alpha > 0) shade(base);
    });
    position.needsUpdate = normal.needsUpdate = relax.needsUpdate = true;
    dust.opacity = mist;
    for (const { sprite, dir, size, speed } of puffs) {
      sprite.position.copy(dir).multiplyScalar(.72 + speed * (1 - Math.exp(-b * 9)));
      sprite.position.y += .5 * b;
      sprite.scale.setScalar(size * (.7 + 1.7 * (1 - Math.exp(-b * 6))));
    }
    crumbMaterial.opacity = .8 * (1 - Math.max(0, (b - .2) / .5));
    grains.forEach(({ dir, start, speed, rise }, i) => {
      const age = Math.max(0, b - start);
      const r = age > 0 ? .98 + speed * (1 - Math.exp(-age * 7)) : 0;
      crumbAt.setXYZ(i, dir.x * r, dir.y * r + rise * Math.max(0, b - .14) * 2, dir.z * r);
    });
    crumbAt.needsUpdate = true;
  };
}
