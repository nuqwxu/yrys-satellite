import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AboutText, PartId } from '../../content/about';
import { partSpecs, VISUALS } from '../../content/visuals';
import { useT } from '../../i18n';
import { span, useScrollScene, useStill } from '../../lib/useScrollScene';
import type { PlaceParts } from '../scene/mountParts';
import { flyPart, PART_ORDER, partsSpread, SPREAD_STOP, type PartsPose } from '../scene/partsMotion';
import { repaintSource, type RepaintSource } from '../scene/stageMotion';
import { box, DRAWN_PARTS, flat, seg, type Origin } from './iso';
import './story.css';

const viewOrigin: Origin = { cx: 295, cy: 180 };
const layers = [-54, -13, 29, 64];
const start = [295, 180] as const;
const drawingTurn = [49, 0, -12, -22, 8, 15, 43, 51];

/** Линейный рисунок вместо 3D: виден, пока модель грузится, и там, где WebGL не работает. */
function Drawing({ source, placeParts }: { source: RepaintSource<PartsPose>; placeParts: PlaceParts }) {
  const svg = useRef<SVGSVGElement>(null);
  const stack = useRef<SVGGElement>(null);
  const panels = useRef<SVGGElement>(null);
  const part = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const drawing = svg.current!;
    const details = part.current!;
    const shapes = Array.from(details.children) as SVGGElement[];
    const shapesBounds = shapes.map((shape) => shape.getBBox());
    const strata = Array.from(stack.current!.querySelectorAll<SVGGElement>('[data-layer]'));
    const mounted = Array.from(stack.current!.querySelectorAll<SVGGElement>('[data-module]'));
    const paint = () => {
      const width = drawing.clientWidth;
      const h = drawing.clientHeight;
      if (!h || !width) return;
      const { index, amount, spread } = source.read();
      const unit = 350 / h;
      const [cx, cy] = start;
      const size = 1.15 - .15 * spread;
      const left = cx - width * unit / 2, top = cy - h * unit / 2;
      drawing.setAttribute('viewBox', `${left} ${top} ${width * unit} ${h * unit}`);
      stack.current?.setAttribute('transform', `translate(${cx} ${cy}) scale(${size}) translate(${-cx} ${-cy})`);
      stack.current?.setAttribute('opacity', String(1 - .85 * amount));
      panels.current?.setAttribute('transform', `translate(0,${-102 * spread})`);
      panels.current?.setAttribute('opacity', String(1 - spread));
      strata.forEach((node, i) => node.setAttribute('transform', `translate(0,${layers[i] * (spread - 1) * .72})`));
      const homes = PART_ORDER.map((id) => {
        const [x, y] = DRAWN_PARTS[id].home;
        return [cx + x * size, cy + y * (.35 + .65 * spread) * size] as const;
      });
      mounted.forEach((node, i) => {
        const [x, y] = DRAWN_PARTS[PART_ORDER[i]].home;
        node.setAttribute('transform', `translate(${cx + x} ${cy + y * (.35 + .65 * spread)})`);
        node.setAttribute('opacity', String(i === index ? 1 - amount : 1));
      });
      shapes.forEach((shape, i) => shape.setAttribute('visibility', i === index && amount > 0 ? 'inherit' : 'hidden'));
      if (index >= 0 && amount > 0) {
        const b = shapesBounds[index];
        const rotation = drawingTurn[index] * amount;
        const radians = rotation * Math.PI / 180;
        const sin = Math.abs(Math.sin(radians)), cos = Math.abs(Math.cos(radians));
        const scale = Math.min(h * .42 / (b.height * cos + b.width * sin), width * .8 / (b.width * cos + b.height * sin)) * unit;
        const [gx, gy] = homes[index];
        const k = 1 + (scale - 1) * amount;
        shapes[index].setAttribute('transform', `translate(${gx + (cx - gx) * amount} ${gy + (cy - gy) * amount}) rotate(${rotation}) scale(${k}) translate(${-b.x - b.width / 2} ${-b.y - b.height / 2})`);
      }
      if (!drawing.closest('.has-model')) placeParts(homes.map(([x, y]) => [(x - left) / unit, (y - top) / unit] as const));
    };
    const observer = new ResizeObserver(paint);
    observer.observe(drawing);
    const unsubscribe = source.subscribe(paint);
    paint();
    return () => { observer.disconnect(); unsubscribe(); };
  }, [source, placeParts]);

  return <svg ref={svg} viewBox="0 0 590 360" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <g ref={stack}>
      {layers.map((y, i) => {
        const at = { ...viewOrigin, cy: viewOrigin.cy + y };
        return <g key={y} data-layer="">
          <path className="ex-plate" d={box(at, -61, -61, 122, 122, i === 3 ? 9 : 4)} />
          {i !== 3 && <path className="ex-trace" d={flat(at, -49, -48, 98, 96, 4)} />}
        </g>;
      })}
      <path className="ex-trace" d={seg(viewOrigin, [56, 56, -55], [56, 56, 60]) + seg(viewOrigin, [-56, 56, -55], [-56, 56, 60])} />
      {PART_ORDER.map((id) => <g key={id} data-module="">
        <path className="ex-body" d={DRAWN_PARTS[id].body} />
        <path className="ex-trace" d={DRAWN_PARTS[id].lines} />
      </g>)}
      <g ref={panels}>
        <path className="ex-case" d={box({ ...viewOrigin, cy: 214 }, -65, -65, 130, 130, 128)} />
        <text className="ex-decal" x="264" y="200" transform="rotate(26 264 200)" textAnchor="middle">YRYS</text>
      </g>
    </g>
    <g className="ex-selected" ref={part}>
      {PART_ORDER.map((id) => <g key={id} visibility="hidden">
        <path className="ex-body" d={DRAWN_PARTS[id].body} />
        <path className="ex-trace" d={DRAWN_PARTS[id].lines} />
      </g>)}
    </g>
  </svg>;
}

/**
 * Куда вынесена подпись на широком экране: сдвиг от детали в пикселях при высоте сцены 800 и сторона, с которой к подписи подходит линия.
 * Подписи расставлены так, чтобы линии и тексты не пересекались.
 */
const CALLOUT: Record<PartId, readonly [number, number, 'above' | 'below']> = {
  ds18b20: [-60, -185, 'above'], ina219: [-12, -150, 'above'], esp32: [40, -126, 'above'],
  gps: [8, 225, 'below'], lora: [44, 180, 'below'], sd: [62, 150, 'below'], battery: [78, 205, 'below'], bme280: [62, -44, 'below'],
};

/**
 * «Что внутри». Прокрутка разбирает куб, и дальше все детали остаются на виду.
 * Крупно деталь показываем только по нажатию на неё или на её подпись; второе нажатие, Esc или «Все детали» возвращают её на место.
 */
export function Exploded({ c }: { c: AboutText['inside'] }) {
  const { lang } = useT();
  const copy = VISUALS[lang];
  const specs = partSpecs(lang);
  const still = useStill();
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const spots = useRef<HTMLDivElement>(null);
  const lines = useRef<SVGSVGElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [source] = useState(() => repaintSource<PartsPose>({ spread: 0, index: -1, amount: 0 }));
  const [selected, setSelected] = useState(-1);
  const focus = useRef({ index: -1, t: 0 });
  const part = PART_ORDER[selected];

  const [placeParts] = useState<PlaceParts>(() => (points: Parameters<PlaceParts>[0]) => {
    const grow = (stage.current?.clientHeight ?? 800) / 800;
    const floor = (spots.current?.clientHeight || Infinity) - 16; // номер не наезжает на список под рисунком
    points.forEach(([x, y], i) => {
      const [dx, dy, side] = CALLOUT[PART_ORDER[i]];
      const spot = spots.current?.children[i] as HTMLElement | undefined;
      const label = list.current?.children[i] as HTMLElement | undefined;
      if (spot) spot.style.translate = `${x}px ${Math.min(y, floor)}px`;
      label?.style.setProperty('--x', `${x + dx * grow}px`);
      label?.style.setProperty('--y', `${y + dy * grow}px`);
      label?.classList.toggle('is-above', side === 'above');
      lines.current?.children[i]?.setAttribute('d', `M${x} ${y}L${x + dx * grow} ${y + dy * grow}`);
    });
  });

  function show(spread: number) {
    const folding = spread < source.read().spread && spread < .7;
    if (folding) setSelected(-1);
    source.paint({ ...source.read(), spread });
    const shown = span(.86, 1, spread);
    stage.current?.style.setProperty('--shown', String(shown));
    stage.current?.classList.toggle('is-open', shown > 0);
  }
  useScrollScene(track, stage, (progress) => show(partsSpread(progress)), !still);
  useLayoutEffect(() => { if (still) show(1); }, [still]);

  // Полёт выбранной детали идёт по часам и ждёт, пока куб раскроется.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const { spread } = source.read();
      const moving = still ? flyPart(focus.current, selected, 1e4) || flyPart(focus.current, selected, 1e4)
        : spread < .98 && selected >= 0 ? true : flyPart(focus.current, selected, Math.min(50, now - last));
      last = now;
      source.paint({ spread: source.read().spread, index: focus.current.index, amount: span(0, 1, focus.current.t) });
      if (moving) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [selected, still, source]);

  useEffect(() => {
    if (selected < 0) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') choose(-1); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [selected]);

  useEffect(() => {
    const element = art.current!;
    let disposed = false;
    let model: ReturnType<typeof import('../scene/mountParts').mountParts>;
    let unsubscribe: (() => void) | undefined;
    async function mount() {
      try {
        const { mountParts } = await import('../scene/mountParts');
        if (disposed) return;
        model = mountParts(canvas.current!, stage.current!, source.read, (ok) => {
          stage.current?.classList.toggle('has-model', ok);
          if (!ok) source.paint(source.read());
        }, placeParts);
        if (model) unsubscribe = source.subscribe(model.invalidate);
      } catch {
        stage.current?.classList.remove('has-model');
      }
    }
    const nearby = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      nearby?.disconnect();
      void mount();
    }, { rootMargin: '400px' }) : null;
    if (nearby) nearby.observe(element);
    else void mount();
    return () => { disposed = true; nearby?.disconnect(); unsubscribe?.(); model?.dispose(); };
  }, [source, placeParts]);

  /** Фокус клавиатуры идёт за деталью: на кнопку возврата и обратно на подпись. */
  function choose(next: number) {
    const from = selected;
    const byKeyboard = stage.current?.querySelector(':focus-visible') !== null;
    setSelected(next);
    requestAnimationFrame(() => {
      if (!byKeyboard) return;
      if (next >= 0) back.current?.focus({ preventScroll: true });
      else if (from >= 0) list.current?.children[from]?.querySelector('button')?.focus({ preventScroll: true });
    });
    if (next < 0 || still || source.read().spread >= .98) return;
    const outer = track.current!;
    const frame = stage.current!;
    const inset = Number.parseFloat(getComputedStyle(frame).top) || 0;
    const top = outer.getBoundingClientRect().top + window.scrollY - inset;
    window.scrollTo({ top: top + SPREAD_STOP * (outer.offsetHeight - frame.offsetHeight), behavior: 'smooth' });
  }

  return (
    <section className="yrys-exploded">
      <div className="yrys-exploded-track" ref={track}>
        <div className="yrys-exploded-stage" data-focused={part ? '' : undefined} ref={stage}>
          <header className="yrys-exploded-title">
            <h2>{c.title}</h2>
            <p>{c.lead}</p>
          </header>
          <div ref={art} className="yrys-exploded-art" aria-hidden="true" onClick={() => { if (part) choose(-1); }}>
            <div className="yrys-exploded-drawing"><Drawing source={source} placeParts={placeParts} /></div>
            <div className="yrys-exploded-canvas" ref={canvas} />
            <svg className="yrys-exploded-lines" ref={lines}>{PART_ORDER.map((id) => <path key={id} />)}</svg>
            <div className="yrys-exploded-spots" ref={spots}>
              {PART_ORDER.map((id, i) => <i key={id} onClick={() => choose(i)}><b>{i + 1}</b></i>)}
            </div>
          </div>
          <ol className="yrys-exploded-list" ref={list} aria-label={copy.parts}>
            {PART_ORDER.map((id, i) => (
              <li key={id}>
                <button type="button" onClick={() => choose(i)}>
                  <i aria-hidden="true">{i + 1}</i><b>{c.parts[id].name}</b><span>{c.parts[id].role}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="yrys-exploded-card" aria-live="polite">
            {part && <>
              <h3>{c.parts[part].name}</h3>
              <p>{c.parts[part].role}</p>
              <p className="ex-spec">{specs[part]}</p>
              <button ref={back} type="button" className="btn" onClick={() => choose(-1)}>{copy.allParts}</button>
            </>}
          </div>
        </div>
      </div>
      <p className="yrys-exploded-note">{c.note}</p>
    </section>
  );
}
