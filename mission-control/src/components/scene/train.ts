import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BALLOON_BASE_Y, CHUTE_Y, CONFLUENCE_Y } from './balloonLayout';
import { makeCanvasTexture, trainMaterials } from './materials';
import { burstPose } from './burstPose';
import { filmMaterial, makeEnvelopeGeometry } from './burst';
import { makeLatexPieces } from './latex';
import type { PartId } from '../../content/about';
import { HARDWARE } from '../../sim/config';
import { span } from '../../lib/useScrollScene';

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Общая геометрия для пульта, обложки и разбора. */
/** Разнесённый вид «Что внутри»: высота над центром корпуса у нижней, средней и верхней плат и у крышки (1 = 10 см). */
export const LAYER_Y = [1.3, 2.35, 3.4, 4.4];
/** На сколько модуль приподнят над своей платой. */
const PART_LIFT = .16;

export function buildTrain(scene: THREE.Scene, textures: THREE.Texture[], rnd: () => number, detail = true, options: { burst?: boolean; inspect?: boolean } = {}) {
    const M = trainMaterials((texture) => { textures.push(texture); return texture; }, rnd);
    const parts = {} as Record<PartId, THREE.Group>;
    const partGroup = (id: PartId, parent: THREE.Object3D) => {
      const group = new THREE.Group();
      parent.add(group);
      parts[id] = group;
      return group;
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
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, detail ? 2 : 1, Math.min(radius, w / 2.2, h / 2.2, d / 2.2)), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    /** Надпись на верхней грани детали (маркировка микросхем, этикетки): +y грань BoxGeometry — индекс 2. */
    const markTop = (mesh: THREE.Mesh, base: THREE.Material, text: string[], bg: string, fg: string) => {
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
      for (let i = 0; i < (detail ? 4000 : 1000); i++) {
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
      c.fillStyle = '#ffd02e';
      c.fillRect(s * 0.18, s * 0.7, s * 0.64, 6);
    });
    const yellowTex = makeCanvasTexture(512, (c, s) => {
      c.drawImage(foamTex.image as HTMLCanvasElement, 0, 0, s, s);
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = '#ffd02e';
      c.fillRect(0, 0, s, s);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#15171a';
      c.textAlign = 'center';
      c.font = '700 132px sans-serif';
      c.fillText('YRYS', s / 2, s * 0.56);
    });
    textures.push(foamTex, decalTex, yellowTex);
    const foam = new THREE.MeshStandardMaterial({ map: foamTex, bumpMap: foamBump, bumpScale: 1.2, roughness: 0.95, metalness: 0, envMapIntensity: 0.3 });
    const foamDecal = new THREE.MeshStandardMaterial({ map: decalTex, bumpMap: foamBump, bumpScale: 1.2, roughness: 0.9, metalness: 0, envMapIntensity: 0.3 });
    const yellowFoam = foam.clone();
    yellowFoam.map = yellowTex;
    const panels: { mesh: THREE.Mesh; normal: THREE.Vector3; base: THREE.Vector3 }[] = [];
    const addPanel = (nx: number, ny: number, nz: number) => {
      const face = nz !== 0 ? foamDecal : foam;
      const mats = [foam, foam, foam, foam, foam, foam];
      if (nz > 0) mats[4] = yellowFoam;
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
        c.fillStyle = '#ffd02e'; c.fillRect(0, 0, sz, 46);
        c.fillStyle = '#15171a'; c.font = '700 26px -apple-system, "Helvetica Neue", Arial, sans-serif'; c.textAlign = 'center';
        c.fillText('YRYS', sz / 2, 32);
        c.fillStyle = '#1c1f23'; c.font = '600 19px -apple-system, "Helvetica Neue", Arial, sans-serif';
        ['НАУЧНЫЙ ЗОНД', 'SCIENCE PAYLOAD', 'НЕ ОПАСНО · HARMLESS'].forEach((l, i) => c.fillText(l, sz / 2, 92 + i * 34));
        c.strokeStyle = '#1c1f23'; c.lineWidth = 3;
        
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

    // Керамическая GPS-антенна на собственной плате с экранирующим основанием.
    const gps = partGroup('gps', topPanel);
    box(.30, .012, .30, M.pcbBlue, gps, -.20, .041, -.18);
    if (options.inspect) {
      rbox(.27, .011, .27, M.steel, gps, -.20, .050, -.18, .003);
      rbox(.245, .04, .245, M.ceramic, gps, -.20, .074, -.18, .006);
      rbox(.207, .002, .207, M.steel, gps, -.20, .095, -.18, .0005);
      cyl(.009, .008, M.brass, gps, -.18, .099, -.16, 10);
      cyl(.016, .018, M.brass, gps, -.298, .028, -.092, 12);
      for (const x of [-.322, -.078]) for (const z of [-.302, -.058]) {
        cyl(.014, .003, M.brass, gps, x, .048, z, 12);
        cyl(.007, .004, M.black, gps, x, .05, z, 12);
      }
    } else {
      box(.25, .04, .25, M.ceramic, gps, -.20, .067, -.18);
      box(.19, .006, .19, M.steel, gps, -.20, .039, -.18);
      rbox(.16, .03, .16, M.ceramic, gps, -.20, .057, -.18, .006);
      box(.10, .002, .10, M.steel, gps, -.20, .073, -.18);
      cyl(.009, .006, M.brass, gps, -.18, .076, -.16, 8);
    }
    anchor('gps', topPanel, -.20, .1, -.18);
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
        c.fillText('YRYS', 80, s - 78);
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
    const battery = partGroup('battery', bPower);
    box(0.74, 0.03, 0.24, M.black, battery, 0, 0.024, 0.16);
    const cell = cyl(0.092, 0.65, M.cell, battery, 0, 0.13, 0.16, 28);
    cell.rotation.z = Math.PI / 2;
    const wrap = cyl(0.094, 0.16, M.label, battery, -0.08, 0.13, 0.16, 28); // этикетка на банке
    const kapton = cyl(0.096, 0.05, new THREE.MeshPhysicalMaterial({ color: '#917c46', roughness: 0.25, transmission: 0, clearcoat: 0.8, transparent: true, opacity: 0.8 }), battery, 0.18, 0.13, 0.16, 28); // каптоновый скотч
    kapton.rotation.z = Math.PI / 2;
    wrap.rotation.z = Math.PI / 2;
    const nub = cyl(0.03, 0.02, M.steel, battery, 0.355, 0.13, 0.16, 16); // плюсовой вывод
    nub.rotation.z = Math.PI / 2;
    for (const s of [-1, 1]) {
      const cap = cyl(0.086, 0.02, M.steel, battery, s * 0.335, 0.13, 0.16, 24);
      cap.rotation.z = Math.PI / 2;
      box(0.015, 0.2, 0.2, M.steel, battery, s * 0.36, 0.11, 0.16);
    }
    if (options.inspect) {
      const sleeve = makeCanvasTexture(1024, (c, size) => {
        c.fillStyle = '#235aaa';
        c.fillRect(0, 0, size, size);
        c.translate(size, 0);
        c.rotate(Math.PI / 2);
        c.fillStyle = '#fff';
        c.font = '700 92px sans-serif';
        c.textAlign = 'center';
        for (const y of [220, 730]) c.fillText('Li-ion 18650', size / 2, y);
        c.font = '600 66px sans-serif';
        for (const y of [384, 894]) c.fillText('−                       +', size / 2, y);
      });
      textures.push(sleeve);
      const coating = M.cell.clone();
      coating.color.set('#ffffff');
      coating.map = sleeve;
      cell.material = coating;
      wrap.visible = kapton.visible = false;
      for (const z of [.056, .264]) rbox(.59, .064, .031, M.black, battery, 0, .056, z, .006);
      for (let i = 0; i < 4; i++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(.047 - i * .006, .0045, 8, 22), M.steel);
        coil.position.set(-.346 + i * .007, .13, .16);
        coil.rotation.y = Math.PI / 2;
        battery.add(coil);
      }
    }
    const ina = partGroup('ina219', bPower);
    box(0.2, 0.014, 0.16, M.pcbPurple, ina, -0.2, 0.03, -0.2);
    const monitor = box(.06, .03, .04, M.black, ina, -.2, .05, -.2);
    if (options.inspect) {
      markTop(monitor, M.black, ['INA219'], '#222833', '#f1f2ef');
      rbox(.045, .039, .085, M.pcbBlue, ina, -.267, .049, -.20, .004);
      for (const z of [-.219, -.181]) {
        cyl(.012, .006, M.steel, ina, -.267, .071, z, 12);
        box(.02, .001, .003, M.black, ina, -.267, .075, z);
      }
      markTop(box(.039, .012, .024, M.black, ina, -.214, .047, -.251), M.black, ['R100'], '#303642', '#fff');
      for (let i = 0; i < 5; i++) cyl(.007, .018, M.brass, ina, -.124, .048, -.255 + i * .027, 8);
    }
    box(0.22, 0.014, 0.14, M.pcbBlue, bPower, 0.18, 0.03, -0.2);
    cyl(0.04, 0.06, M.black, bPower, 0.22, 0.066, -0.2, 14);
    anchor('ina219', bPower, -0.2, 0.06, -0.2);
    const probe = partGroup('ds18b20', bPower);
    const innerProbe = cyl(.028, .11, M.steel, probe, -.31, .04, .29, 18);
    innerProbe.rotation.x = Math.PI / 2;
    if (options.inspect) {
      const collar = cyl(.023, .044, M.black, probe, -.31, .04, .207, 18);
      collar.rotation.x = Math.PI / 2;
      const cable = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-.31, .04, .20), new THREE.Vector3(-.32, .05, .16),
        new THREE.Vector3(-.29, .07, .12), new THREE.Vector3(-.23, .065, .107),
      ]);
      probe.add(new THREE.Mesh(new THREE.TubeGeometry(cable, 17, .011, 8), M.black));
      rbox(.055, .025, .035, M.label, probe, -.21, .063, .107, .003);
      for (const z of [.096, .107, .118]) box(.023, .005, .005, M.brass, probe, -.172, .064, z);
    }
    anchor('ds18b20', bPower, -0.31, 0.06, 0.29);
    anchor('battery', bPower, 0.2, 0.14, 0.27);

    // средняя плата: ESP32 DevKit и модуль MicroSD
    const bCpu = addBoard(0.0, 0, 'OBC · ESP32');
    const esp = partGroup('esp32', bCpu);
    box(0.28, 0.016, 0.55, M.black, esp, -0.14, 0.05, 0.0);
    markTop(box(0.17, 0.032, 0.2, M.steel, esp, -0.14, 0.074, -0.12), M.steel, ['ESP32-WROOM', 'Wi-Fi · BT'], '#c9cdd2', '#3a3f45');
    box(0.09, 0.03, 0.07, M.steel, esp, -0.14, 0.073, 0.25);
    box(0.06, 0.02, 0.06, M.black, esp, -0.14, 0.068, 0.08);
    header(esp, -0.26, 0.0, 0.5, false);
    header(esp, -0.02, 0.0, 0.5, false);
    box(0.07, 0.03, 0.05, M.steel, esp, -0.14, 0.07, 0.3); // разъём USB
    for (const x of [-0.2, -0.08]) { box(0.035, 0.02, 0.03, M.black, esp, x, 0.068, 0.22); cyl(0.009, 0.012, M.black, esp, x, 0.084, 0.22, 8); } // кнопки BOOT и EN
    if (options.inspect) {
      for (const x of [-.26, -.02]) for (let i = 0; i < 12; i++) {
        cyl(.007, .026, M.brass, esp, x, .057, -.219 + i * .039, 8);
      }
      const antennaTrace = [
        [-.22, -.237], [-.22, -.263], [-.183, -.263], [-.183, -.237],
        [-.145, -.237], [-.145, -.263], [-.102, -.263], [-.102, -.228], [-.068, -.228],
      ];
      for (let i = 1; i < antennaTrace.length; i++) {
        const [ax, az] = antennaTrace[i - 1];
        const [bx, bz] = antennaTrace[i];
        box(Math.abs(bx - ax) + .004, .001, Math.abs(bz - az) + .004, M.brass, esp, (ax + bx) / 2, .059, (az + bz) / 2);
      }
      box(.048, .014, .003, M.black, esp, -.14, .071, .327);
    }
    anchor('esp32', bCpu, -0.14, 0.1, -0.12);
    box(0.24, 0.014, 0.3, M.pcbBlue, bCpu, 0.2, 0.03, 0.06);
    if (options.inspect) {
      // Карта отделяется от слота, который остаётся на плате.
      rbox(.155, .009, .155, M.steel, bCpu, .20, .058, .092, .003);
      for (const x of [.126, .274]) box(.008, .027, .152, M.steel, bCpu, x, .048, .092);
      box(.133, .006, .153, M.black, bCpu, .20, .035, .092);
    } else box(.15, .022, .16, M.steel, bCpu, .20, .048, .1);
    const sd = partGroup('sd', bCpu);
    if (options.inspect) {
      const shape = new THREE.Shape();
      shape.moveTo(-.054, -.073);
      shape.lineTo(.051, -.073); shape.lineTo(.059, -.051);
      shape.lineTo(.047, -.039); shape.lineTo(.059, -.009);
      shape.lineTo(.059, .073); shape.lineTo(-.054, .073); shape.closePath();
      const card = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: .011, bevelEnabled: false }), M.black);
      card.rotation.x = -Math.PI / 2;
      card.position.set(.2, .042, .125);
      sd.add(card);
      const sdLabel = makeCanvasTexture(1024, (c, size) => {
        c.fillStyle = '#173c72'; c.fillRect(0, 0, size, size);
        c.fillStyle = '#fff'; c.font = '700 210px sans-serif'; c.textAlign = 'center';
        c.fillText('microSD', size / 2, size * .63);
      });
      textures.push(sdLabel);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(.097, .067), new THREE.MeshStandardMaterial({ map: sdLabel, roughness: .75 }));
      face.position.set(.20, .054, .153);
      face.rotation.x = -Math.PI / 2;
      sd.add(face);
      for (let i = 0; i < 8; i++) box(.0065, .001, .036, M.brass, sd, .161 + i * .011, .041, .079);
    }
    header(bCpu, 0.2, -0.11, 0.2, true);
    anchor('sd', bCpu, 0.2, 0.07, 0.1);

    // верхняя плата: радиомодуль LoRa SX1278 и приёмник GPS NEO-6M
    const bRadio = addBoard(0.27, 0.62, 'COM · LoRa + GPS');
    const radio = partGroup('lora', bRadio);
    box(0.17, 0.014, 0.17, M.black, radio, 0.2, 0.03, 0.18);
    markTop(box(0.12, 0.024, 0.12, M.steel, radio, 0.2, 0.049, 0.18), M.steel, ['SX1278', `${HARDWARE.lora.freqMHz} MHz`], '#c9cdd2', '#3a3f45');
    anchor('lora', bRadio, 0.2, 0.07, 0.18);
    if (options.inspect) {
      for (const x of [.113, .287]) for (let i = 0; i < 8; i++) {
        rbox(.014, .003, .011, M.brass, radio, x, .036, .116 + i * .018, .001);
      }
      cyl(.017, .01, M.brass, radio, .2, .041, .25, 12);
      cyl(.009, .012, M.black, radio, .2, .044, .25, 12);
    }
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
    const boomPart = partGroup('bme280', sat);
    const boom = cyl(0.016, 0.5, M.alu, boomPart, 0.79, 0.5, 0, 8);
    boom.rotation.z = Math.PI / 2;
    box(0.15, 0.014, 0.12, M.pcbPurple, boomPart, 1.06, 0.5, 0);
    const sensor = box(.035, .02, .035, M.steel, boomPart, 1.08, .517, 0);
    if (options.inspect) {
      markTop(sensor, M.steel, ['BME280'], '#d9dce2', '#18202b');
      cyl(.0045, .001, M.black, boomPart, 1.09, .528, -.013, 8);
      for (let i = 0; i < 4; i++) {
        cyl(.005, .011, M.brass, boomPart, 1.116, .513, -.037 + .023 * i, 8);
        box(.034, .001, .004, M.brass, boomPart, 1.104, .508, -.037 + .023 * i);
      }
      rbox(.044, .036, .036, M.black, boomPart, .57, .50, 0, .005);
    }
    anchor('bme', sat, 1.13, 0.5, 0);

    // антенна LoRa: разъём SMA на нижней перемычке и четвертьволновый штырь вниз
    cyl(0.032, 0.1, M.brass, sat, 0, -0.57, 0.5, 6);
    cyl(0.026, 0.12, M.black, sat, 0, -0.68, 0.5, 12);
    const antenna = options.inspect ? new THREE.Group() : sat;
    if (options.inspect) sat.add(antenna);
    const whip = cyl(.011, 1.65, M.black, antenna, 0, -1.56, .5, 12);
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
      const cA = new THREE.Color('#ffd02e');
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
      canopy.add(new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: '#8c7628', transparent: true, opacity: 0.85 })));
      const hem = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.016, 6, 64), M.signal);
      hem.rotation.x = Math.PI / 2;
      canopy.add(hem);
      const vent = new THREE.Mesh(new THREE.TorusGeometry(1.3 * Math.sin(0.13), 0.014, 6, 24), M.cord);
      vent.rotation.x = Math.PI / 2;
      vent.position.y = 1.3 * Math.cos(0.13);
      canopy.add(vent);
    }
    const shrouds = Array.from({ length: GORES }, () => cord(train, 0.007));
    let slackEnds: ReturnType<typeof cord>[] = [];
    anchor('parachute', chute, 0.95, 0.65, 0);
    const upperLine = cord(train, 0.012);

    // ═══ аэростат: латексная оболочка с горловиной ═══
    const balloon = new THREE.Group();
    train.add(balloon);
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
        // левый и правый край текстуры встречаются на оболочке: пятно у края рисуем с обеих сторон
        for (const dx of [-sz, 0, sz]) { c.save(); c.translate(x + dx, y); c.scale(rr, rr * 2.4); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, 6.3); c.fill(); c.restore(); }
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
      map: latexTex, color: '#ffffff', roughness: 0.38, metalness: 0, transparent: true, depthWrite: false,
      clearcoat: 0.55, clearcoatRoughness: 0.28, sheen: 0.6, sheenColor: new THREE.Color('#ffffff'), side: THREE.FrontSide,
    });
    const film = filmMaterial(latex, false);
    const envGeo = makeEnvelopeGeometry(detail);
    const envelope = new THREE.Mesh(envGeo, latex);
    envelope.castShadow = true;
    balloon.add(envelope);
    let poseLatex = options.burst ? makeLatexPieces(balloon, envelope, textures) : undefined;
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
    cyl(0.064, 0.02, M.signal, neck, 0, -0.29, 0, 16);
    const swivel = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 8, 16), M.steel);
    swivel.position.y = -0.4;
    neck.add(swivel);
    cyl(0.012, 0.06, M.steel, neck, 0, -0.36, 0, 8);


    const point = new THREE.Vector3();
    function pose(radius: number, open: number, landed: number, spread: number, groundY: number, burstAt?: number) {
      const breaking = burstAt === undefined ? undefined : burstPose(burstAt);
      const slack = breaking?.slack ?? 0;
      const showBurst = options.burst || breaking !== undefined;
      if (showBurst || poseLatex) train.position.y = breaking?.drop ?? 0;
      open = breaking?.open ?? open;
      const flying = radius > 0.001;
      balloon.visible = neck.visible = upperLine.mesh.visible = flying;
      balloon.scale.setScalar(Math.max(radius, 0.001));
      balloon.position.y = BALLOON_BASE_Y + radius * 1.32;
      // чем сильнее растянут латекс, тем он прозрачнее
      const thinning = Math.min(1, (Math.max(0, radius - .95) / 2.35) ** 2);
      film.value = lerp(.93, .55, thinning);
      if (breaking) poseLatex ??= makeLatexPieces(balloon, envelope, textures);
      if (slack > 0 && !slackEnds.length) slackEnds = shrouds.map(() => cord(train, .007));
      neckTie.scale.setScalar(1 / Math.max(radius, .3));
      neck.position.y = BALLOON_BASE_Y;
      sat.position.y = (groundY + .57) * landed;
      sat.rotation.z = Math.PI / 2 * landed + (breaking?.swing ?? 0);
      poseLatex?.(flying ? breaking : undefined, film.value);

      const sx = .16 + .84 * open;
      canopy.scale.set(sx, lerp(1.45, .82, open) * (1 - .86 * landed) * (1 - .48 * slack), sx);
      chute.position.set(3.4 * landed, lerp(CHUTE_Y, groundY + .02, landed), .7 * landed);
      chute.position.x += (breaking?.swing ?? 0) * .48;
      chute.position.y -= slack * .63;
      anchors.parachute.position.set(1.12 * sx, .65 * canopy.scale.y, 0); // подпись держится за край купола в любой форме
      const junction = (1 - landed) * CONFLUENCE_Y + landed * (groundY + .7);
      for (let i = 0; i < GORES; i++) {
        const angle = i * Math.PI * 2 / GORES;
        const r = 1.3 * sx;
        const x = chute.position.x + Math.cos(angle) * r;
        const y = chute.position.y;
        const z = chute.position.z + Math.sin(angle) * r;
        if (slack > 0 && slackEnds[i]) {
          const middleX = x / 2 + Math.cos(angle) * .34 * slack;
          const middleY = (junction + .06 + y) / 2 - .38 * slack;
          const middleZ = z / 2 + Math.sin(angle) * .34 * slack;
          shrouds[i].set(0, junction + .06, 0, middleX, middleY, middleZ);
          slackEnds[i].set(middleX, middleY, middleZ, x, y, z);
          slackEnds[i].mesh.visible = true;
        } else {
          if (slackEnds[i]) slackEnds[i].mesh.visible = false;
          shrouds[i].set(0, junction + .06, 0, x, y, z);
        }
      }
      sat.updateMatrix();
      for (const [i, [x, z]] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]].entries()) {
        point.set(x, .57, z).applyMatrix4(sat.matrix);
        harness[i].set(point.x, point.y, point.z, 0, junction, 0);
      }
      ring.position.y = junction + .03;
      biner.position.y = junction + .12;
      if (breaking) neck.position.y -= breaking.release * .34;
      if (breaking) balloon.position.y -= breaking.release * .34;
      upperLine.set(chute.position.x, chute.position.y + 1.3 * Math.cos(.13) * canopy.scale.y,
        chute.position.z, 0, neck.position.y - .4, 0);

      if (options.inspect) {
        // «Что внутри»: корпус остаётся целым, а крышка и платы по очереди выезжают из него вверх
        topPanel.position.y = .475 + (LAYER_Y[3] - .475) * span(0, .7, spread);
        for (const [i, b] of boards.entries()) {
          b.group.position.y = b.baseY + (LAYER_Y[i] - b.baseY) * span(.3 - .1 * i, .98 - .08 * i, spread);
        }
        const lift = span(.72, 1, spread);
        for (const id of ['battery', 'ina219', 'ds18b20', 'esp32', 'sd', 'lora', 'gps'] as const) parts[id].position.y = PART_LIFT * lift;
        parts.ds18b20.position.z = .2 * lift; // из-за аккумулятора его не видно
        for (const w of wires) w.visible = spread < .12;
        return;
      }
      const e = spread * spread * (3 - 2 * spread);
      for (const p of panels) p.mesh.position.copy(p.base).addScaledVector(p.normal, e * (p.normal.y !== 0 ? 1.35 : .95));
      for (const b of boards) b.group.position.y = b.baseY + b.spread * e;
      for (const w of wires) w.visible = e < .15;
    }

    function showCube(only: boolean) {
      for (const object of train.children) if (object !== sat) object.visible = !only;
    }
    return { train, sat, balloon, ledMat, anchors, parts, antenna, pose, showCube };
}
