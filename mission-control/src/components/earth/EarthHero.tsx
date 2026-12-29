import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { EARTH_TEXT } from '../../content/earth';
import { TEAM } from '../../content/team';
import { fmt, type Lang } from '../../i18n';
import { reducedMotion } from '../../lib/motion';
import { LazyBalloon } from '../scene/LazyBalloon';
import { createEarth, project, type EarthGl, type EarthView } from './earthGl';
import KZ from './kz.json';
import './earth.css';

const BORDER = KZ as [number, number][]; // контур Казахстана: [долгота, широта]
const WORD = [...TEAM.toUpperCase()]; // DÉJÀ VU: каждая буква поднимается из-за Земли сама
const NEST = WORD.lastIndexOf('V'); // в развилке этой буквы висит аэростат
const ASTANA = { lat: 51.13, lon: 71.43 };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Лежит ли точка внутри контура Казахстана: считаем, сколько раз луч на восток пересёк границу. */
export function inKazakhstan(lat: number, lon: number): boolean {
  let inside = false;
  for (let i = 0, j = BORDER.length - 1; i < BORDER.length; j = i++) {
    const [x1, y1] = BORDER[i];
    const [x2, y2] = BORDER[j];
    if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}

/**
 * Камера: k = 0 — плакат, край Земли под буквами; k = 1 — Казахстан во весь экран.
 * Если старт в настройках перенесли в другую страну (abroad), камера приходит к нему.
 */
export function heroView(w: number, h: number, k: number, abroad?: { lat: number; lon: number }): EarthView {
  const phone = w < 760;
  const r0 = phone ? Math.max(w * 1.25, 460) : Math.min(Math.max(w * 0.76, 620), 1500);
  const r1 = phone ? w * 1.86 : Math.min(w * 1.42, h * 2.5);
  const z = ease(0, 1, k);
  const turn = ease(0, 0.85, k);
  const r = r0 * Math.pow(r1 / r0, z);
  const top0 = h * (phone ? 0.7 : 0.765);
  return { r, cx: w / 2, cy: mix(top0 + r0, h * (phone ? 0.6 : 0.56), turn), lat: mix(-8, abroad ? abroad.lat : 48.2, turn), lon: 67 + (abroad ? ((abroad.lon - 67 + 540) % 360) - 180 : 0) * turn };
}

/**
 * Обложка «О проекте»: имя команды огромными буквами встаёт из-за настоящей Земли, в букве V висит наш аэростат.
 * При прокрутке буквы и аэростат уходят вверх, камера опускается к Казахстану, вокруг страны темнеет, загорается точка старта.
 * Прокрутку не перехватываем: сцена закреплена (position: sticky), а её состояние — чистая функция от прокрутки.
 * При «уменьшении движения» и без WebGL 2 остаётся неподвижный плакат.
 */
export function EarthHero({ text, actions, lang, launch, driftKm, altKm, diameterM }: {
  text: ReactNode; actions: ReactNode; lang: Lang; launch: { lat: number; lon: number }; driftKm: number | null; altKm: number; diameterM: number;
}) {
  const c = EARTH_TEXT[lang];
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shade = useRef<SVGPathElement>(null);
  const border = useRef<SVGPathElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const nest = useRef<HTMLSpanElement>(null);
  const balloon = useRef<HTMLDivElement>(null);
  const still = useRef(reducedMotion()).current;
  const { lat, lon } = launch;
  const home = inKazakhstan(lat, lon);

  useEffect(() => {
    const host = stage.current!;
    const cv = canvas.current!;
    let earth: EarthGl | null = null;
    let alive = true;
    let raf = 0;
    let w = 0;
    let h = 0;
    let k = 0;
    let run = 0; // номер запуска: после потери контекста прежняя загрузка уже не нужна
    const abroad = home ? undefined : { lat, lon };

    const paint = () => {
      raf = 0;
      if (!w || !h) return;
      const span = track.current!.offsetHeight - h;
      k = still || span <= 0 ? 0 : Math.min(1, Math.max(0, -track.current!.getBoundingClientRect().top / span));
      const v = heroView(w, h, k, abroad);
      earth?.draw({ ...v, clouds: mix(1, 0.72, ease(0.3, 1, k)) });
      host.style.setProperty('--k', k.toFixed(4));
      host.classList.toggle('is-away', k > 0.18); // текст и кнопки уже прозрачны — убираем их и из-под клавиши Tab
      host.classList.toggle('is-land', k > 0.72);
      const d = `M${BORDER.map(([lo, la]) => { const p = project(v, la, lo); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`; }).join('L')}Z`;
      border.current!.setAttribute('d', d);
      shade.current!.setAttribute('d', `M0 0H${w}V${h}H0Z${d}`);
      const p = project(v, lat, lon);
      pin.current!.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      pin.current!.hidden = !p.front;
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };

    // аэростат стоит точно в букве V: место берём у самой буквы, потому что её ширина зависит от шрифта
    const place = () => {
      const y = nest.current!;
      const box = y.getBoundingClientRect();
      const base = host.getBoundingClientRect();
      host.style.setProperty('--bx', `${(box.left + box.width / 2 - base.left).toFixed(1)}px`);
      host.style.setProperty('--letter', `${box.width.toFixed(1)}px`);
    };
    const measure = () => {
      const nw = host.clientWidth;
      const nh = host.clientHeight;
      if (nw === w && nh === h) return;
      w = nw; h = nh;
      place();
      cv.style.width = `${w}px`;
      cv.style.height = `${h}px`;
      earth?.resize(w, h, density());
      paint(); // сразу, без ожидания кадра: смена размера очищает холст
    };
    const density = () => Math.min(window.devicePixelRatio || 1, w < 760 ? 1.5 : w > 1700 ? 1 : 1.25);
    const start = () => { const mine = ++run; const live = () => alive && mine === run; return createEarth(cv, { small: window.innerWidth < 760, alive: live }).then((gl) => {
      if (!live()) { gl?.dispose(); return; }
      if (!gl) return;
      earth = gl;
      earth.resize(w, h, density());
      paint();
      host.classList.add('has-earth');
    }).catch((e: unknown) => console.warn('earth', e)); };

    const lost = (e: Event) => { e.preventDefault(); run++; earth = null; host.classList.remove('has-earth'); };
    const back = () => { void start(); };
    cv.addEventListener('webglcontextlost', lost);
    cv.addEventListener('webglcontextrestored', back);
    measure();
    void start();
    document.fonts?.ready.then(() => { if (alive) place(); });
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    window.addEventListener('scroll', ask, { passive: true });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('scroll', ask);
      cv.removeEventListener('webglcontextlost', lost);
      cv.removeEventListener('webglcontextrestored', back);
      earth?.dispose();
      // ушли со страницы — отдаём контекст сразу: браузер держит их ограниченное число. В StrictMode холст остаётся на месте
      window.setTimeout(() => { if (!cv.isConnected) cv.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); });
    };
  }, [lat, lon, still, home]);

  const nearAstana = Math.hypot(lat - ASTANA.lat, (lon - ASTANA.lon) * 0.63) < 0.5;
  const land = (
    <div className="eh-land">
      <h2>{home ? c.place : c.abroad}</h2>
      <p>{c.text.replace('{drift}', driftKm === null ? '—' : fmt(driftKm, 0, lang))}</p>
      <p className="eh-credit">{c.credit}</p>
    </div>
  );
  return (
    <section ref={track} className={`eh dark ${still ? 'is-still' : ''} ${home ? '' : 'is-abroad'}`}>
      <div ref={stage} className="eh-stage" style={{ '--k': 0 } as CSSProperties}>
        <h1 className="eh-word" aria-label={TEAM}>
          {WORD.map((letter, i) => <span key={i} ref={i === NEST ? nest : undefined} className={letter === ' ' ? 'eh-gap' : i === NEST ? 'eh-nest' : letter === 'J' ? 'eh-j' : undefined} aria-hidden="true">{letter}</span>)}
        </h1>
        <div className="eh-fallback" aria-hidden="true" />
        <canvas ref={canvas} className="eh-canvas" role="img" aria-label={c.map} />
        <svg className="eh-map" aria-hidden="true">
          <path ref={shade} className="eh-shade" fillRule="evenodd" />
          <path ref={border} className="eh-border" pathLength={1} />
        </svg>
        <div ref={balloon} className="eh-balloon" aria-hidden="true">
          <LazyBalloon altKm={altKm} diameterM={diameterM} burst={false} sun={[-0.55, 0.62, 0.62]} />
        </div>
        <div ref={pin} className="eh-pin"><i /><span>{nearAstana ? c.astana : c.other}</span></div>
        <div className="eh-say">
          <p className="eh-text">{text}</p>
          <div className="ph-cta">{actions}</div>
        </div>
        {!still && land}
      </div>
      {still && land}
    </section>
  );
}
