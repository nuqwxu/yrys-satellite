import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { Maximize, Minimize, Tag } from 'lucide-react';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildTrain, lerp } from './scene/train';
import { makeCanvasTexture } from './scene/materials';
import { makeSky } from './scene/sky';
import { flightCamera, type View } from './scene/camera';
import { LABELS, placeLabels } from './scene/labels';
import { disposeScene } from './scene/sceneResources';
import { VISUALS } from '../content/visuals';
import './scene/scene.css';
import { burstPose, flightBurst } from './scene/burstPose';
import { balloonRadius } from './scene/balloonLayout';
import { PosterMotion, repaintSource, type BalloonFrame } from './scene/stageMotion';
import type { SimEngine } from '../sim/engine';
import { fmt, useT } from '../i18n';
import { SceneFallback } from './SceneFallback';

/**
 * 3D-сцена: аэростат → парашют → CubeSat.
 *
 * Показано только то оборудование, которое есть в модели (src/sim/config.ts).
 * Физически обоснованы: диаметр и прозрачность оболочки (растягивается с высотой),
 * цвет неба, понижение горизонта и звёзды (зависят от высоты), раскрытие парашюта.
 * Пропорции связки условные: спутник увеличен относительно аэростата.
 */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

interface Props {
  engineRef: RefObject<SimEngine>;
}

export function Scene3D({ engineRef }: Props) {
  const { t, lang } = useT();
  const toolbar = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cameraKeys = useRef<(key: string) => boolean>(() => false);
  const [full, setFull] = useState(false);
  const copy = VISUALS[lang];
  const hostRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [view, setView] = useState<View>('all');
  // на телефоне подписи не помещаются рядом с моделью — по умолчанию выключены
  const [labels, setLabels] = useState(() => window.innerWidth >= 760);
  const [failed, setFailed] = useState(false);
  const previousFlight = useRef(engineRef.current);
  const burstClock = useRef<{ phase: string; started?: number }>({ phase: engineRef.current.phase });
  const [poster] = useState(() => repaintSource<BalloonFrame>({
    altKm: engineRef.current.kin.alt / 1000,
    diameterM: engineRef.current.kin.balloonDiameter,
    burst: engineRef.current.phase === 'descent' || engineRef.current.phase === 'landed',
  }));
  const burstSample = useRef((now: number, still: boolean) => {
    const engine = engineRef.current;
    if (engine !== previousFlight.current) {
      previousFlight.current = engine;
      burstClock.current = { phase: engine.phase };
    }
    const sample = flightBurst(burstClock.current, engine.phase, now, still);
    burstClock.current = sample;
    return sample.b;
  });
  const viewRef = useRef<{ view: View; changed: boolean }>({ view: 'all', changed: true });
  const labelsRef = useRef(labels);
  labelsRef.current = labels;
  const hudText = useRef({ alt: t('tile.altitude'), d: t('tile.balloonD'), km: t('u.km'), m: t('u.m'), lang });
  hudText.current = { alt: t('tile.altitude'), d: t('tile.balloonD'), km: t('u.km'), m: t('u.m'), lang };

  useEffect(() => {
    viewRef.current = { view, changed: true };
  }, [view]);

  useEffect(() => {
    const host = hostRef.current!;
    function mount() {
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      } catch {
        setFailed(true); // WebGL выключен или видеодрайвер в чёрном списке
        return;
      }
      renderer.setClearColor(0x000000, 0);
      let contextLost = false;
      const onContextLost = (e: Event) => {
        e.preventDefault();
        contextLost = true;
        stop();
        setFailed(true);
      };
      const onContextRestored = () => { contextLost = false; setFailed(false); vrDirty(); kick(); };
      const vrDirty = () => { viewRef.current.changed = true; };
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = !matchMedia('(max-width: 760px)').matches;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const textures: THREE.Texture[] = [];
      const pmrem = new THREE.PMREMGenerator(renderer);
      const room = new RoomEnvironment();
      const envRT = pmrem.fromScene(room, 0.04, .1, 100, { size: 128 });
      room.dispose();
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.55;

      const framing = flightCamera(renderer.domElement);
      const { camera, controls } = framing;
      cameraKeys.current = framing.key;
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      const compact = matchMedia('(max-width: 760px)').matches;
      // вне экрана сцену не рисуем: иначе 3D съедало кадры, пока смотришь графики
      let onScreen = true;
      let screenIO: IntersectionObserver | undefined;
      if (typeof IntersectionObserver !== 'undefined') {
        screenIO = new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); if (onScreen) kick(); else stop(); });
        screenIO.observe(host);
      }

      // — свет: Солнце с тенями + рассеянный свет неба —
      const hemi = new THREE.HemisphereLight('#cfe1ff', '#4a4f45', 0.9);
      scene.add(hemi);
      const sun = new THREE.DirectionalLight('#fff3df', 3.2);
      sun.position.set(-9, 16, 10);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -8;
      sun.shadow.camera.right = 8;
      sun.shadow.camera.top = 18;
      sun.shadow.camera.bottom = -6;
      sun.shadow.camera.far = 60;
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.02;
      scene.add(sun);
      // контровой свет сзади-слева: обрисовывает силуэт оболочки, купола и граней корпуса
      const rim = new THREE.DirectionalLight('#bcd2ff', 0.9);
      rim.position.set(-12, 8, -14);
      scene.add(rim);

      // — небо —
      const { sky, update: updateSky } = makeSky(scene);

      const M_TARP = new THREE.MeshStandardMaterial({ color: '#3d4c5e', metalness: 0, roughness: 0.85, transparent: true, envMapIntensity: 0.2 });
      let seed = 12345;
      const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

      // — частицы воздуха: показывают направление вертикального движения —
      const motePos = new Float32Array(140 * 3);
      for (let i = 0; i < 140; i++) motePos.set([(rnd() - 0.5) * 34, rnd() * 34 - 10, (rnd() - 0.5) * 34], i * 3);
      const moteGeo = new THREE.BufferGeometry();
      moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
      const moteMat = new THREE.PointsMaterial({ color: '#ffffff', size: 0.05, transparent: true, opacity: 0, depthWrite: false });
      scene.add(new THREE.Points(moteGeo, moteMat));

      // — стартовая площадка —
      const GROUND_Y = -2.35;
      const grassTex = makeCanvasTexture(256, (c, s) => {
        c.fillStyle = '#5d7748';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < 5000; i++) {
          const v = 60 + Math.floor(rnd() * 70);
          c.fillStyle = `rgba(${v - 20},${v + 30},${v - 35},0.35)`;
          c.fillRect(rnd() * s, rnd() * s, 2, 2);
        }
      });
      grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
      grassTex.repeat.set(40, 40);
      textures.push(grassTex);
      const groundMat = new THREE.MeshStandardMaterial({ map: grassTex, color: '#66727f', roughness: 1, metalness: 0, transparent: true, envMapIntensity: 0.2 });
      const ground = new THREE.Mesh(new THREE.CircleGeometry(160, 64), groundMat);
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);

      // наземная станция у старта: тренога с антенной Уда-Яги на 433 МГц и стартовый тент
      const station = new THREE.Group();
      station.position.set(5.2, GROUND_Y, -3.2);
      station.rotation.y = -0.6;
      scene.add(station);
      {
        const legMat = new THREE.MeshStandardMaterial({ color: '#2b2f36', metalness: 0.6, roughness: 0.4 });
        const alu = new THREE.MeshStandardMaterial({ color: '#c3c8cf', metalness: 1, roughness: 0.3 });
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 8), legMat);
          leg.position.set(Math.cos(a) * 0.45, 1.05, Math.sin(a) * 0.45);
          leg.rotation.set(-Math.sin(a) * 0.37, 0, Math.cos(a) * 0.37); // ножки сходятся к мачте
          leg.castShadow = true;
          station.add(leg);
        }
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 8), legMat);
        mast.position.y = 2.55;
        station.add(mast);
        const yagi = new THREE.Group();
        yagi.position.y = 3.0;
        yagi.rotation.z = 0.45; // смотрит вверх, на аэростат
        station.add(yagi);
        const boomY = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.05), alu);
        boomY.castShadow = true;
        yagi.add(boomY);
        for (let i = 0; i < 6; i++) {
          const len = i === 0 ? 0.78 : i === 1 ? 0.7 : 0.66 - i * 0.03;
          const el = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 6), alu);
          el.rotation.x = Math.PI / 2;
          el.position.x = -0.95 + i * 0.38;
          el.castShadow = true;
          yagi.add(el);
        }
        const rx = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.14), new THREE.MeshStandardMaterial({ color: '#1f2329', roughness: 0.6 }));
        rx.position.set(0, 1.6, 0.06);
        station.add(rx);
      }
      // тент под связкой, на нём раскладывают оболочку перед надувом
      const tarp = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), M_TARP);
      tarp.rotation.x = -Math.PI / 2;
      tarp.receiveShadow = true;
      scene.add(tarp);

      // ——— материалы ———
      const { train, sat, balloon, ledMat, anchors, pose } = buildTrain(scene, textures, rnd, true, { burst: true });

      let chuteOpen = .12;
      let explode = 0;
      let landed = 0;
      let ledGlow = 0;
      let lastSent = -1;
      let previousEngine = engineRef.current;
      let raf = 0;
      let prev = performance.now();
      let hudTick = 0;
      const resize = () => {
        const w = host.clientWidth;
        const h = host.clientHeight;
        if (w === 0 || h === 0) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        vrDirty();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(host);
      resize();

      const frame = (now: number) => {
        raf = 0;
        if (!onScreen || document.hidden || contextLost) return;
        if (now - prev < 32) { kick(); return; }
        const dt = Math.max(0, Math.min(0.1, (now - prev) / 1000)); // метка кадра может быть раньше момента запуска
        prev = now;
        const engine = engineRef.current;
        const k = engine.kin;
        const cfg = engine.cfg;
        const agl = Math.max(0, k.alt - cfg.groundElevation);
        const time = now / 1000;
        const vr = viewRef.current;

        // небо: цвет, резкость лимба и понижение горизонта зависят от высоты
        const a = updateSky(k.alt, agl);
        const still = motion.matches;
        hemi.intensity = lerp(0.9, 0.35, a);
        scene.environmentIntensity = lerp(0.55, 0.3, a);

        // Отсчёт идёт по реальному времени, независимо от скорости симуляции.
        if (engine !== previousEngine) {
          previousEngine = engine;
          landed = 0;
          chuteOpen = .12;
          lastSent = -1;
          ledGlow = 0;
        }
        const b = burstSample.current(now, still);
        const flying = k.phase === 'prelaunch' || k.phase === 'ascent';
        const r = flying ? balloonRadius(k.balloonDiameter) : b !== undefined ? balloonRadius(cfg.burstDiameterM) : 0;

        // посадка: спутник ложится на бок, купол опадает рядом
        const smooth = (current: number, goal: number) => still ? goal : lerp(current, goal, Math.min(1, dt * 4));
        landed = k.phase === 'prelaunch' ? 0 : smooth(landed, Number(k.phase === 'landed'));
        const openTarget = k.phase === 'descent' ? 1 : k.phase === 'landed' ? .8 : .12;
        chuteOpen = smooth(chuteOpen, openTarget);
        explode = smooth(explode, Number(vr.view === 'exploded'));

        // раскачивание связки и медленное закручивание спутника
        const moving = k.phase === 'ascent' || k.phase === 'descent';
        const sway = !still && moving && vr.view === 'all' ? .018 : 0;
        train.rotation.z = Math.sin(time * 0.9) * sway;
        train.rotation.x = Math.cos(time * 0.7) * sway;
        if (!still && moving && vr.view === 'all') sat.rotation.y += dt * .12;

        pose(r, chuteOpen, landed, explode, GROUND_Y, b);

        // стартовая площадка уходит вниз в первые 150 м
        const groundOffset = k.phase === 'landed' ? 0 : agl;
        ground.position.y = GROUND_Y - Math.min(groundOffset, 150) * .5;
        groundMat.opacity = clamp01(1 - groundOffset / 150);
        ground.visible = groundMat.opacity > 0.01;
        station.position.y = ground.position.y;
        // приёмник и стартовый тент остались на месте старта: там, куда спутник унесло ветром, их нет
        const atPad = ground.visible && engine.link.distanceKm < .5;
        station.visible = atPad;
        tarp.position.y = ground.position.y + 0.012;
        tarp.visible = atPad;
        M_TARP.opacity = groundMat.opacity;

        // частицы воздуха движутся навстречу
        const mp = moteGeo.attributes.position as THREE.BufferAttribute;
        const v = Math.max(-7, Math.min(7, -k.vz * 0.35));
        if (!still && !compact && moving) for (let i = 0; i < mp.count; i++) {
          let y = mp.getY(i) + v * dt;
          if (y < -10) y += 34;
          if (y > 24) y -= 34;
          mp.setY(i, y);
        }
        mp.needsUpdate = !still && !compact && moving;
        moteMat.opacity = !still && !compact && moving ? .5 : 0;

        // светодиод мигает при передаче пакета
        if (engine.counters.packetsSent !== lastSent) {
          if (lastSent >= 0 && engine.counters.packetsSent > lastSent) ledGlow = 1;
          lastSent = engine.counters.packetsSent;
        }
        ledGlow = Math.max(0, ledGlow - dt * 3);
        ledMat.emissiveIntensity = still ? 0 : ledGlow * 6;

        framing.update(vr.view, vr.changed, r, sat.position.y, landed, still, dt,
          b === undefined ? 0 : burstPose(b).frame);
        vr.changed = false;
        sky.position.copy(camera.position);
        renderer.render(scene, camera);
        placeLabels(labelRefs.current, anchors, camera, host, vr.view,
          labelsRef.current && (vr.view !== 'exploded' || explode >= .6), balloon.visible && (b ?? 0) < .05, sat, balloon,
          host.parentElement?.offsetTop === 0 ? (toolbar.current?.offsetHeight ?? 0) : 0);

        // числовая сводка в углу
        if (hudRef.current && now - hudTick > 200) {
          hudTick = now;
          const ht = hudText.current;
          const dia = k.balloonDiameter > 0 ? `${fmt(k.balloonDiameter, 2, ht.lang)} ${ht.m}` : '—';
          hudRef.current.textContent = `${fmt(k.alt / 1000, 2, ht.lang)} ${ht.km}  ·  Ø ${dia}`;
        }
        kick();
      };
      function kick() {
        if (!raf && onScreen && !contextLost && !document.hidden) raf = requestAnimationFrame(frame);
      }
      function stop() { cancelAnimationFrame(raf); raf = 0; }
      const visibility = () => { if (document.hidden) stop(); else kick(); };
      document.addEventListener('visibilitychange', visibility);
      kick();

      return () => {
        stop();
        ro.disconnect();
        screenIO?.disconnect();
        document.removeEventListener('visibilitychange', visibility);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        controls.dispose();
        disposeScene(scene, textures);
        envRT.dispose();
        pmrem.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
    }
    let dispose: ReturnType<typeof mount>;
    if (!('IntersectionObserver' in window)) return mount();
    const nearby = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      nearby.disconnect();
      dispose = mount();
    }, { rootMargin: '180px' });
    nearby.observe(host);
    return () => { nearby.disconnect(); dispose?.(); };
  }, [engineRef]);

  useEffect(() => {
    if (!failed) return;
    const host = hostRef.current!;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = !('IntersectionObserver' in window);
    let raf = 0;
    let previous = '';
    function draw(now: number) {
      raf = 0;
      if (!visible || document.hidden) return;
      const engine = engineRef.current;
      const { alt, balloonDiameter, phase } = engine.kin;
      const b = burstSample.current(now, motion.matches);
      const burst = phase === 'descent' || phase === 'landed';
      const diameterM = b === undefined ? balloonDiameter : engine.cfg.burstDiameterM;
      const signature = `${phase}/${alt}/${diameterM}/${b}`;
      if (signature !== previous) {
        previous = signature;
        poster.paint({ altKm: alt / 1000, diameterM, burst, burstAt: b });
      }
      kick();
    }
    function kick() {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(draw);
    }
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) kick();
      else { cancelAnimationFrame(raf); raf = 0; }
    }) : null;
    observer?.observe(host);
    document.addEventListener('visibilitychange', kick);
    kick();
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', kick);
    };
  }, [engineRef, failed, poster]);

  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === panel.current);
    const exit = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) setFull(false);
    };
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('keydown', exit);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('keydown', exit);
    };
  }, []);

  async function toggleFull() {
    if (full) {
      if (document.fullscreenElement === panel.current) await document.exitFullscreen();
      setFull(false);
      return;
    }
    try { await panel.current!.requestFullscreen(); }
    catch { setFull(true); }
  }

  return (
    <div className={`yrys-flight-scene ${full ? 'is-full' : ''}`} ref={panel}>
      <div className="yrys-scene-controls" ref={toolbar}>
        {!failed && <>
          <div className="seg" role="group" aria-label={t('p.scene')}>
            {(['all', 'sat', 'exploded'] as const).map((mode) => (
              <button type="button" key={mode} className={view === mode ? 'on' : ''} aria-pressed={view === mode} onClick={() => setView(mode)}>
                {t(mode === 'all' ? 'scene.viewAll' : mode === 'sat' ? 'scene.viewSat' : 'scene.viewExploded')}
              </button>
            ))}
          </div>
          <button className="yrys-label-switch btn" type="button" aria-label={t('scene.labels')} aria-pressed={labels}
            title={t('scene.labels')} onClick={() => setLabels((shown) => !shown)}>
            <Tag size={16} aria-hidden="true" /><span>{t('scene.labels')}</span>
          </button>
        </>}
        <button className="yrys-scene-expand btn" type="button" aria-label={full ? copy.exitFull : copy.full}
          title={full ? copy.exitFull : copy.full} onClick={() => void toggleFull()}>
          {full ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
        </button>
      </div>
      <div className="yrys-scene-viewport">
        <div className="yrys-scene-canvas" ref={hostRef} tabIndex={failed ? -1 : 0}
          aria-label={copy.keyboard} onKeyDown={(event) => { if (cameraKeys.current(event.key)) event.preventDefault(); }} />
        {failed ? <PosterMotion.Provider value={poster}><SceneFallback engineRef={engineRef} /></PosterMotion.Provider> : (
          <div className="yrys-scene-labels" aria-hidden="true">
            {LABELS.map((label) => (
              <div key={label.id} hidden className="yrys-scene-label" ref={(el) => { labelRefs.current[label.id] = el; }}>
                <i /><span>{t(label.key)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="yrys-scene-foot">
        {!failed && <span className="yrys-scene-hud" ref={hudRef} />}
        <p className="yrys-scene-caption">{copy.sim} · {!failed && <span>{t('scene.hint')} · </span>}{t('scene.notToScale')}</p>
      </div>
    </div>
  );
}
