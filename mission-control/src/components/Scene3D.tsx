import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { SimEngine } from '../sim/engine';
import { useT, type Key } from '../i18n';

/**
 * 3D-сцена: аэростат → парашют → CubeSat. Пропорции условные (спутник увеличен),
 * но диаметр оболочки растёт по той же формуле, что и в модели полёта,
 * а цвет неба и звёзды зависят от высоты.
 */

const LABELS: { id: string; key: Key }[] = [
  { id: 'balloon', key: 'scene.balloon' },
  { id: 'parachute', key: 'scene.parachute' },
  { id: 'cubesat', key: 'scene.cubesat' },
  { id: 'gps', key: 'scene.gps' },
  { id: 'bme', key: 'scene.bme' },
  { id: 'battery', key: 'scene.battery' },
  { id: 'antenna', key: 'scene.antenna' },
];

type View = 'all' | 'sat';

export function Scene3D({ engineRef }: { engineRef: RefObject<SimEngine> }) {
  const { t } = useT();
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [view, setView] = useState<View>('all');
  const [labels, setLabels] = useState(true);
  const viewRef = useRef<{ view: View; changed: boolean }>({ view: 'all', changed: true });
  const labelsRef = useRef(labels);
  labelsRef.current = labels;

  useEffect(() => {
    viewRef.current = { view, changed: true };
  }, [view]);

  useEffect(() => {
    const host = hostRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyLow = new THREE.Color('#5b9bd8');
    const skyMid = new THREE.Color('#173a66');
    const skyHigh = new THREE.Color('#04070f');
    scene.background = skyLow.clone();

    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    camera.position.set(10, 10, 21);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 3;
    controls.maxDistance = 40;
    controls.target.set(0, 6, 0);

    scene.add(new THREE.HemisphereLight('#dbeaff', '#39424f', 1.5));
    const sun = new THREE.DirectionalLight('#fff4dd', 2.4);
    sun.position.set(6, 10, 7);
    scene.add(sun);

    // — звёзды —
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(600 * 3);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 600; i++) {
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(rnd() * 2 - 1);
      starPos.set([120 * Math.sin(ph) * Math.cos(th), 120 * Math.cos(ph), 120 * Math.sin(ph) * Math.sin(th)], i * 3);
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.7, transparent: true, opacity: 0 });
    scene.add(new THREE.Points(starGeo, starMat));

    // — «пылинки»: показывают направление вертикального движения —
    const moteGeo = new THREE.BufferGeometry();
    const motePos = new Float32Array(160 * 3);
    for (let i = 0; i < 160; i++) motePos.set([(rnd() - 0.5) * 30, rnd() * 30 - 10, (rnd() - 0.5) * 30], i * 3);
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.06, transparent: true, opacity: 0.55 });
    scene.add(new THREE.Points(moteGeo, moteMat));

    // — земля —
    const groundMat = new THREE.MeshStandardMaterial({ color: '#4b6b3c', roughness: 1, transparent: true });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 48), groundMat);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // — связка —
    const train = new THREE.Group();
    scene.add(train);
    const anchors: Record<string, THREE.Object3D> = {};
    const anchor = (id: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, z);
      parent.add(o);
      anchors[id] = o;
    };

    const SAT_Y = 0;
    const CHUTE_Y = 3.2;
    const BALLOON_BASE_Y = 5.4;

    // CubeSat
    const sat = new THREE.Group();
    sat.position.y = SAT_Y;
    train.add(sat);
    const railMat = new THREE.MeshStandardMaterial({ color: '#c9d0d8', metalness: 0.8, roughness: 0.35 });
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.06, 0.07), railMat);
      rail.position.set(x, 0, z);
      sat.add(rail);
    }
    for (const y of [-0.5, 0.5]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.05, 1.06), railMat);
      plate.position.y = y;
      sat.add(plate);
    }
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.96, 0.98),
      new THREE.MeshStandardMaterial({ color: '#e9edf2', transparent: true, opacity: 0.28, roughness: 0.9, depthWrite: false }),
    );
    sat.add(wall);
    const pcbMat = new THREE.MeshStandardMaterial({ color: '#1f7a4d', roughness: 0.6 });
    for (const y of [-0.28, 0, 0.28]) {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.03, 0.8), pcbMat);
      pcb.position.y = y;
      sat.add(pcb);
    }
    const cell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.65, 20),
      new THREE.MeshStandardMaterial({ color: '#2f6fd6', roughness: 0.4 }),
    );
    cell.rotation.z = Math.PI / 2;
    cell.position.set(0, -0.14, 0.2);
    sat.add(cell);
    const gpsPatch = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.05, 0.28),
      new THREE.MeshStandardMaterial({ color: '#d9cfae', roughness: 0.5 }),
    );
    gpsPatch.position.set(-0.2, 0.55, -0.2);
    sat.add(gpsPatch);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 8), railMat);
    boom.rotation.z = Math.PI / 2;
    boom.position.set(0.7, 0.2, 0);
    sat.add(boom);
    const bme = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.1, 0.14),
      new THREE.MeshStandardMaterial({ color: '#8a4fd6', roughness: 0.5 }),
    );
    bme.position.set(0.9, 0.2, 0);
    sat.add(bme);
    const antenna = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 1.7, 8),
      new THREE.MeshStandardMaterial({ color: '#f1f3f6', metalness: 0.6, roughness: 0.3 }),
    );
    antenna.position.set(0.3, -1.38, 0.3);
    sat.add(antenna);
    const ledMat = new THREE.MeshStandardMaterial({ color: '#143', emissive: '#22ff88', emissiveIntensity: 0 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), ledMat);
    led.position.set(0.3, 0.56, 0.3);
    sat.add(led);
    anchor('cubesat', sat, -0.55, -0.35, 0.55);
    anchor('gps', sat, -0.2, 0.6, -0.2);
    anchor('bme', sat, 0.98, 0.2, 0);
    anchor('battery', sat, 0.1, -0.14, 0.5);
    anchor('antenna', antenna, 0, -0.45, 0);

    // стропы и парашют
    const lineMat = new THREE.LineBasicMaterial({ color: '#d7dde6', transparent: true, opacity: 0.8 });
    const mkLine = (pts: number[][]) =>
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), lineMat);
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      train.add(mkLine([[x, 0.53, z], [0, 1.5, 0]]));
    }
    const chute = new THREE.Group();
    chute.position.y = CHUTE_Y;
    train.add(chute);
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(1.25, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#e76624', roughness: 0.8, side: THREE.DoubleSide }),
    );
    chute.add(canopy);
    const shroudGeo: THREE.BufferGeometry[] = [];
    const shrouds: THREE.Line[] = [];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      shroudGeo.push(g);
      const l = new THREE.Line(g, lineMat);
      shrouds.push(l);
      train.add(l);
    }
    anchor('parachute', chute, 0.9, 0.6, 0);
    const upperLine = mkLine([[0, CHUTE_Y + 1.25, 0], [0, BALLOON_BASE_Y, 0]]);
    train.add(upperLine);

    // аэростат
    const balloon = new THREE.Group();
    train.add(balloon);
    const balloonMat = new THREE.MeshPhysicalMaterial({
      color: '#f4f1e8', roughness: 0.25, transparent: true, opacity: 0.86, clearcoat: 0.6,
    });
    const envelope = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), balloonMat);
    envelope.scale.y = 1.12;
    balloon.add(envelope);
    const neck = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 16), balloonMat);
    neck.rotation.x = Math.PI;
    balloon.add(neck);
    anchor('balloon', balloon, 0.75, 0.6, 0);

    // состояние анимации
    let chuteOpen = 0;
    let balloonScale = 1;
    let ledGlow = 0;
    let lastSent = -1;
    let raf = 0;
    let prev = performance.now();
    const tmp = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();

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
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const engine = engineRef.current;
      const k = engine.kin;
      const cfg = engine.cfg;
      const agl = Math.max(0, k.alt - cfg.groundElevation);
      const time = now / 1000;

      // небо: голубое у земли → тёмно-синее на 12 км → чёрное на 30 км
      const bg = scene.background as THREE.Color;
      if (k.alt < 12000) bg.lerpColors(skyLow, skyMid, k.alt / 12000);
      else bg.lerpColors(skyMid, skyHigh, Math.min(1, (k.alt - 12000) / 18000));
      starMat.opacity = Math.max(0, Math.min(1, (k.alt - 12000) / 14000));

      // оболочка: радиус по модели (условный масштаб), после разрыва — исчезает
      const flying = k.phase === 'prelaunch' || k.phase === 'ascent';
      const targetScale = flying ? 1 : 0;
      balloonScale += (targetScale - balloonScale) * Math.min(1, dt * 9);
      const rel = flying ? k.balloonDiameter / cfg.burstDiameterM : 1;
      const r = (0.9 + 2.3 * rel) * balloonScale;
      balloon.visible = balloonScale > 0.02;
      upperLine.visible = balloon.visible;
      balloon.scale.setScalar(Math.max(r, 0.001));
      balloon.position.y = BALLOON_BASE_Y + r * 1.57;
      neck.position.y = -1.12 - 0.2;

      // парашют: сложен на подъёме, раскрыт на спуске
      const openTarget = k.phase === 'descent' ? 1 : k.phase === 'landed' ? 0.55 : 0.12;
      chuteOpen += (openTarget - chuteOpen) * Math.min(1, dt * 4);
      const sx = 0.18 + 0.82 * chuteOpen;
      canopy.scale.set(sx, 0.75 + 0.25 * (1 - chuteOpen) * 2, sx);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const pos = shroudGeo[i].attributes.position as THREE.BufferAttribute;
        pos.setXYZ(0, 0, 1.5, 0);
        pos.setXYZ(1, Math.cos(a) * 1.25 * sx, CHUTE_Y, Math.sin(a) * 1.25 * sx);
        pos.needsUpdate = true;
      }

      // раскачивание связки и медленное вращение спутника
      const moving = k.phase === 'ascent' || k.phase === 'descent';
      const sway = moving ? 0.035 : 0.008;
      train.rotation.z = Math.sin(time * 0.9) * sway;
      train.rotation.x = Math.cos(time * 0.7) * sway;
      if (moving) sat.rotation.y += dt * 0.15;

      // земля уходит вниз в первые 150 м
      const groundY = -0.56 - Math.min(agl, 150) * 0.4;
      ground.position.y = groundY;
      groundMat.opacity = Math.max(0, 1 - agl / 150);
      ground.visible = groundMat.opacity > 0.01;
      if (k.phase === 'landed') antenna.rotation.z = 1.2;
      else antenna.rotation.z = 0;
      antenna.position.y = k.phase === 'landed' ? -0.45 : -1.38;
      antenna.position.x = k.phase === 'landed' ? 1.1 : 0.3;

      // пылинки движутся навстречу
      const mp = moteGeo.attributes.position as THREE.BufferAttribute;
      const v = Math.max(-6, Math.min(6, -k.vz * 0.35));
      for (let i = 0; i < mp.count; i++) {
        let y = mp.getY(i) + v * dt;
        if (y < -10) y += 30;
        if (y > 20) y -= 30;
        mp.setY(i, y);
      }
      mp.needsUpdate = true;
      moteMat.opacity = moving ? 0.55 : 0;

      // светодиод мигает при передаче пакета
      if (engine.counters.packetsSent !== lastSent) {
        if (lastSent >= 0 && engine.counters.packetsSent > lastSent) ledGlow = 1;
        lastSent = engine.counters.packetsSent;
      }
      ledGlow = Math.max(0, ledGlow - dt * 3);
      ledMat.emissiveIntensity = ledGlow * 4;

      // камера
      const vr = viewRef.current;
      if (vr.view === 'sat') desiredTarget.set(0, -0.2, 0);
      else desiredTarget.set(0, balloon.visible ? 6 : 1.8, 0);
      if (vr.changed) {
        vr.changed = false;
        const dist = vr.view === 'sat' ? 5.5 : 25;
        tmp.copy(camera.position).sub(controls.target).setLength(dist);
        controls.target.copy(desiredTarget);
        camera.position.copy(desiredTarget).add(tmp);
      } else {
        const d = tmp.copy(desiredTarget).sub(controls.target).multiplyScalar(Math.min(1, dt * 2));
        controls.target.add(d);
        camera.position.add(d);
      }
      controls.update();
      renderer.render(scene, camera);

      // подписи
      const w = host.clientWidth;
      const h = host.clientHeight;
      for (const { id } of LABELS) {
        const el = labelRefs.current[id];
        if (!el) continue;
        const obj = anchors[id];
        const hidden =
          !labelsRef.current || (id === 'balloon' && !balloon.visible) ||
          (vr.view === 'all' && (id === 'gps' || id === 'battery' || id === 'bme' || id === 'antenna'));
        obj.getWorldPosition(tmp).project(camera);
        const x = (tmp.x * 0.5 + 0.5) * w;
        const y = (-tmp.y * 0.5 + 0.5) * h;
        if (hidden || tmp.z > 1 || x < 0 || x > w - 20 || y < 8 || y > h - 8) {
          el.style.opacity = '0';
        } else {
          el.style.opacity = '1';
          el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [engineRef]);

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
        </div>
        <label className="check">
          <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} />
          {t('scene.labels')}
        </label>
      </div>
      <div className="scene-foot">{t('scene.hint')} · {t('scene.notToScale')}</div>
    </div>
  );
}
