import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AboutText } from '../../content/about';
import { ASCENT_CAPTIONS, VISUALS } from '../../content/visuals';
import { fmt, fmtDur, type Lang } from '../../i18n';
import { altitudeOnProfile, type FlightFacts } from '../../lib/flightFacts';
import { EarthLayer } from '../earth/EarthLayer';
import { ascentView } from '../earth/views';
import { LazyBalloon } from '../scene/LazyBalloon';
import { BalloonPoster } from '../scene/BalloonPoster';
import { BALLOON_BASE_Y, balloonRadius, stageView } from '../scene/balloonLayout';
import { ascentSky, css } from '../scene/skyColor';
import { span, useScrollScene, useStill } from '../../lib/useScrollScene';
import { ASCENT_BURST_START, BURST_DURATION_MS, burstPose, fallTime } from '../scene/burstPose';
import { repaintSource, type BalloonFrame } from '../scene/stageMotion';
import './story.css';

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, key: string) => v[key] ?? '—')
  .replace(/(\d) (?=°C|км|м|дБм|km|m\b|dBm)/g, '$1\u00a0');

/**
 * Подъём от земли до разрыва. Высоту задаёт прокрутка, а сам разрыв идёт по часам: оболочка лопается, как только аэростат
 * дошёл до предела, и через три секунды YRYS уже висит под парашютом. Прокрутили назад — аэростат снова цел.
 */
export function Ascent({ c, facts, lang, km }: { c: AboutText['ascent']; facts: FlightFacts; lang: Lang; km: string }) {
  const section = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const still = useStill();
  const [chapterIndex, setChapter] = useState(0);
  const activeChapter = useRef(0);
  const progressRef = useRef<number | undefined>(undefined);
  const burst = useRef<{ started?: number; raf: number }>({ raf: 0 });
  const climbed = useRef(0);
  const reading = useRef<HTMLElement>(null);
  const dimension = useRef<HTMLDivElement>(null);
  const [motion] = useState(() => repaintSource<BalloonFrame>({
    altKm: facts.groundKm, diameterM: facts.diameterAt(facts.groundKm), burst: false,
  }));
  const [earth] = useState(() => (w: number, h: number) => ascentView(w, h, climbed.current));
  const copy = VISUALS[lang];
  const num = (v: number, d = 0) => fmt(v, d, lang);
  const tropo = facts.burstKm > 11 ? facts.at(11) : null;
  const link = facts.burstKm > 20 ? facts.at(20) : null;
  const captions = ASCENT_CAPTIONS[lang];
  function stop(alt: number, key: keyof typeof captions, values: Record<string, string>) {
    return { alt, title: c[key].title, text: fill(c[key].text, values), short: fill(captions[key], values) };
  }
  const stops = [
    stop(facts.groundKm, 'ground', { rate: num(facts.ascentRate, 1) }),
    ...(tropo ? [stop(11, 'tropopause', { temp: num(tropo.tAir), inside: num(tropo.tInside) })] : []),
    ...(link ? [stop(20, 'link', { dist: num(link.distanceKm), rssi: num(link.rssi) })] : []),
    stop(facts.peak.km, 'burst', {
      alt: num(facts.burstKm, 1), dia: num(facts.burstDiameterM, 2), land: num(facts.landingSpeed, 1), time: fmtDur(facts.flightTimeS, lang),
    }),
  ];
  const range = Math.max(.001, facts.peak.km - facts.groundKm);
  const chapter = stops[Math.min(chapterIndex, stops.length - 1)];

  /** Доля разрыва. Страницу открыли уже ниже этой точки — хлопок не показываем, сразу парашют. */
  function burstNow(progress: number, first: boolean) {
    const state = burst.current;
    if (progress < ASCENT_BURST_START) { state.started = undefined; return 0; }
    state.started ??= first ? -Infinity : performance.now();
    return Math.min(1, (performance.now() - state.started) / BURST_DURATION_MS);
  }

  function paint(progress: number) {
    const b = burstNow(progress, progressRef.current === undefined);
    progressRef.current = progress;
    cancelAnimationFrame(burst.current.raf);
    if (progress >= ASCENT_BURST_START && b < 1) burst.current.raf = requestAnimationFrame(() => repaint.current());
    const position = Math.max(0, Math.min(stops.length - 1, (progress - .05) / (ASCENT_BURST_START - .05) * (stops.length - 1)));
    const from = Math.floor(position);
    const to = Math.min(from + 1, stops.length - 1);
    const fallSeconds = Math.min(75, facts.flightTimeS - facts.peak.t);
    const alt = b > 0
      ? altitudeOnProfile(facts.profile, facts.peak.t + fallSeconds * fallTime(b))
      : stops[from].alt + (stops[to].alt - stops[from].alt) * (position - from);
    const next = Math.min(stops.length - 1, Math.floor(position + .3));
    if (next !== activeChapter.current) {
      activeChapter.current = next;
      setChapter(next);
    }
    climbed.current = Math.max(0, Math.min(1, (alt - facts.groundKm) / range));
    const sky = ascentSky(alt);
    const stretch = span(ASCENT_BURST_START - .05, ASCENT_BURST_START, progress);
    const naturalDiameter = facts.diameterAt(alt);
    const diameter = naturalDiameter + (facts.burstDiameterM - naturalDiameter) * stretch;
    const radius = balloonRadius(diameter);
    const closeUp = span(.66, ASCENT_BURST_START - .02, progress) * (1 - span(.24, .60, b));
    const frame = dimension.current?.parentElement;
    const view = stageView(radius, closeUp, burstPose(b).frame, frame?.clientHeight ? frame.clientWidth / frame.clientHeight : 1);
    const style = scene.current?.style;
    style?.setProperty('--sky-top', css(sky.top));
    style?.setProperty('--sky-middle', css(sky.middle));
    style?.setProperty('--sky-bottom', css(sky.bottom));
    style?.setProperty('--ascent-diameter-y', `${(view.top - BALLOON_BASE_Y - radius * 2.32) / view.height * 100}%`);
    style?.setProperty('--ascent-diameter-width', `${2 * radius / view.height * 100}cqh`);
    if (reading.current) reading.current.textContent = num(alt, 1);
    if (dimension.current) {
      dimension.current.textContent = `${num(diameter, b > 0 || stretch === 1 ? 2 : 1)} ${c.m}`;
      dimension.current.style.opacity = String(1 - span(0, .05, b));
    }
    motion.paint({ altKm: alt, diameterM: diameter, burst: false, burstAt: b, closeUp });
  }
  const repaint = useRef(() => {});
  repaint.current = () => { if (progressRef.current !== undefined) paint(progressRef.current); };

  useScrollScene(section, scene, paint, !still);
  useLayoutEffect(() => { if (!still) repaint.current(); }, [c, facts, lang, still]);
  useEffect(() => () => cancelAnimationFrame(burst.current.raf), []);

  return (
    <section className="yrys-ascent dark" ref={section} aria-label={c.title}>
      {!still && <div className="yrys-ascent-stage" ref={scene} aria-hidden="true">
        <EarthLayer view={earth} motion={motion} />
        <LazyBalloon className="yrys-ascent-balloon" {...motion.read()} motionSource={motion} />
        <div className="yrys-ascent-dimension-frame">
          <div className="yrys-ascent-dimension" ref={dimension} />
        </div>
        <div className="yrys-ascent-copy"><h3>{chapter.title}</h3><p>{chapter.short}</p></div>
        <div className="yrys-ascent-reading">
          <b ref={reading} /><span>{km} {copy.amsl}, {copy.sim.toLowerCase()}</span>
        </div>
      </div>}
      <div className="yrys-ascent-transcript wrap">
        <header><h2>{c.title}</h2><p>{copy.sim}, {km} {copy.amsl}</p></header>
        {stops.map((stop, i) => (
          <article key={stop.title}>
            {still && <div className="yrys-ascent-still"><BalloonPoster diameterM={i === stops.length - 1 ? facts.burstDiameterM : facts.diameterAt(stop.alt)} burstAt={i === stops.length - 1 ? .16 : 0} /></div>}
            <div><h3>{stop.title}, {num(stop.alt, 1)} {km}</h3><p>{stop.text}</p></div>
          </article>
        ))}
      </div>
    </section>
  );
}
