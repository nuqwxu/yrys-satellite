import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ABOUT } from '../../content/about';
import { fmt, useT } from '../../i18n';
import type { FlightFacts } from '../../lib/flightFacts';
import { flightPath, goalLayout, type GoalBox } from '../../lib/goalArc';
import { useStill } from '../../lib/useScrollScene';
import { EarthLayer } from '../earth/EarthLayer';
import { launchView } from '../earth/views';
import './goal.css';

/**
 * «Цель миссии»: путь спутника из прогона симуляции поднимается над Землёй из места старта, три вопроса стоят там, где на них отвечает полёт.
 * Дуга рисуется один раз, когда блок появился на экране, от прокрутки не зависит. При «уменьшении движения» она сразу готова.
 */
export function Goal({ c, note, facts, launch }: {
  c: (typeof ABOUT)['ru']['why']; note: string; facts: FlightFacts; launch: { lat: number; lon: number };
}) {
  const { t, lang } = useT();
  const still = useStill();
  const section = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<GoalBox>();
  const [seen, setSeen] = useState(false);
  const path = useMemo(() => flightPath(facts), [facts]);

  const measure = (): GoalBox => ({
    w: section.current!.clientWidth, h: section.current!.clientHeight,
    pad: head.current!.offsetLeft, mapTop: map.current!.offsetTop, mapHeight: map.current!.offsetHeight,
  });
  useLayoutEffect(() => {
    const update = () => setBox((old) => {
      const now = measure();
      return old && (Object.keys(now) as (keyof GoalBox)[]).every((k) => old[k] === now[k]) ? old : now;
    });
    update();
    const size = new ResizeObserver(update);
    size.observe(section.current!);
    size.observe(head.current!); // шрифт догрузился — текст стал другой высоты
    return () => size.disconnect();
  }, []);

  useEffect(() => {
    if (still || !('IntersectionObserver' in window)) { setSeen(true); return; }
    const see = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      see.disconnect();
      setSeen(true);
    }, { threshold: .6 });
    see.observe(map.current!);
    return () => see.disconnect();
  }, [still]);

  const at = box && goalLayout(path, box);
  const place = (p: { x: number; y: number }) => [at!.x + p.x * at!.scale, at!.y - p.y * at!.scale] as const;
  const km = (v: number) => `${fmt(v, 0, lang)}\u00a0${t('u.km')}`;
  const deg = (v: number) => `${fmt(v, 0, lang)}\u00a0°C`;
  const peakKm = km(facts.peak.km);
  const answers = [
    c.air.replace('{ground}', deg(path.tGround)).replace('{alt}', km(path.cold.km)).replace('{cold}', deg(path.cold.tAir)),
    c.radio.replace('{distance}', km(path.peakToStationKm)),
    c.memory.replace('{records}', fmt(path.records, 0, lang)),
  ];

  let art = null;
  let spots: CSSProperties[] = [];
  if (box && at) {
    const [px, py] = place(path.peak), [qx, qy] = place(path.cold), [ex, ey] = place(path.land);
    if (at.labels) spots = [
      { right: box.w - qx + 40, top: qy - 138 },
      { left: px + 62, top: py + 8 },
      { right: box.w - ex - 10, top: ey + 28 },
    ];
    const marks = [[qx, qy], [at.x + (px - at.x) * .72, at.y + (py - at.y) * .72], [ex, ey]];
    const line = path.points.map((p, i) => `${i ? 'L' : 'M'}${place(p).map((v) => v.toFixed(1)).join(' ')}`).join('');
    art = (
      <svg width={box.w} height={box.h} className="goal-arc" aria-hidden="true">
        <path className="goal-radio" d={`M${px} ${py}L${at.x} ${at.y}`} />
        <path className="goal-line" d={line} pathLength={1} />
        <circle className="goal-start" cx={at.x} cy={at.y} r={7} />
        <text className="goal-launch" x={at.x} y={at.y + 32} textAnchor={at.labels ? 'middle' : 'start'}>{at.labels && c.start}</text>
        <g className="goal-at-2">
          <circle className="goal-dot" cx={px} cy={py} r={5} />
          <text className="goal-peak" x={px} y={py - 18} textAnchor="middle">{peakKm}</text>
        </g>
        {marks.map(([x, y], i) => (
          <g key={i} className={`goal-at-${i + 1}`}>
            {at.labels
              ? i !== 1 && <circle className="goal-dot" cx={x} cy={y} r={i ? 6 : 5} />
              : <><circle className="goal-dot" cx={x} cy={y} r={13} /><text className="goal-number" x={x} y={y + 5.2} textAnchor="middle">{i + 1}</text></>}
            {at.labels && i === 0 && <path className="goal-tick" d={`M${x} ${y - 10}V${y - 52}`} />}
          </g>
        ))}
      </svg>
    );
  }

  return (
    <section
      className={`goal${at?.labels ? ' has-labels' : ''}${seen ? ' is-drawn' : ''}`} ref={section}
      style={at && { '--ground': `${at.y}px` } as CSSProperties}
    >
      <EarthLayer className="goal-earth" view={(w) => { const p = goalLayout(path, measure()); return launchView(w, p.x, p.y, launch.lat, launch.lon); }} />
      {art}
      <div className="goal-head" ref={head}>
        <h2 className="about-title">{c.eyebrow}</h2>
        <p>{c.phrase.replace('{alt}', peakKm)}</p>
      </div>
      <div className="goal-map" ref={map} />
      <ol className="goal-questions">
        {c.questions.map((q, i) => <li key={q} className={`goal-at-${i + 1}`} style={spots[i]}><b>{q}</b><span>{answers[i]}</span></li>)}
      </ol>
      <div className="goal-notes"><p>{note}</p><p>{c.scale}</p></div>
    </section>
  );
}
