import { useContext, useId, useLayoutEffect, useRef } from 'react';
import { balloonRadius, BALLOON_BASE_Y, CHUTE_Y, CONFLUENCE_Y, POSTER_DIAMETER_M, stageView, TRAIN_HEIGHT } from './balloonLayout';
import { burstPose } from './burstPose';
import { ACROSS, ALONG, makeShreds, poseShred, shredFade, SHRED_VERTICES, type Shred } from './shreds';
import { PosterMotion, type BalloonFrame, type RepaintSource } from './stageMotion';
import './scene.css';

const OUTLINE = 'M0 0C-.56 0-1 .44-1 1c0 .58.49 1 .86 1.18l.09.14h.1l.09-.14C.51 2 1 1.58 1 1 1 .44.56 0 0 0Z';
const row = ACROSS + 1;
const spot = new Float32Array(SHRED_VERTICES * 3);
let shreds: Shred[] | undefined;
/** Контуры лент в момент b: спереди, с изнанки и лохмотья на горловине. */
function outlines(b: number) {
  shreds ??= makeShreds();
  const d = { front: '', back: '', tied: '' };
  for (const shred of shreds) {
    poseShred(shred, b, spot);
    const point = (n: number) => `${spot[n * 3].toFixed(3)} ${(1 - spot[n * 3 + 1]).toFixed(3)}`;
    let path = 'M';
    for (let a = 0; a <= ALONG; a += 2) path += `${a ? 'L' : ''}${point(a * row)}`;
    for (let a = ALONG; a >= 0; a -= 2) path += `L${point(a * row + ACROSS)}`;
    d[shred.tied ? 'tied' : spot[(ALONG / 2 * row + 2) * 3 + 2] > 0 ? 'front' : 'back'] += `${path}Z`;
  }
  return d;
}

export function BalloonPoster({ className, diameterM = POSTER_DIAMETER_M, burst = false, burstAt, motionSource }: {
  className?: string;
  diameterM?: number;
  burst?: boolean;
  burstAt?: number;
  motionSource?: RepaintSource<BalloonFrame>;
}) {
  const id = useId();
  const inheritedMotion = useContext(PosterMotion);
  const source = motionSource ?? inheritedMotion;
  const svg = useRef<SVGSVGElement>(null);
  const train = useRef<SVGGElement>(null);
  const shell = useRef<SVGGElement>(null);
  const intact = useRef<SVGPathElement>(null);
  const front = useRef<SVGPathElement>(null);
  const back = useRef<SVGPathElement>(null);
  const tied = useRef<SVGPathElement>(null);
  const upper = useRef<SVGPathElement>(null);
  const chute = useRef<SVGGElement>(null);
  const cords = useRef<SVGPathElement>(null);
  const payload = useRef<SVGGElement>(null);
  const cord = '#b3c3d3';

  useLayoutEffect(() => {
    const paint = () => {
      const live = source?.read();
      const b = live ? live.burstAt : burstAt;
      const oldBurst = b === undefined && (live?.burst ?? burst);
      const p = burstPose(b ?? 0);
      const radius = balloonRadius(live?.diameterM ?? diameterM);
      const visible = p.t > 0;
      const { height, top } = stageView(radius, live?.closeUp ?? 0, p.frame);
      const neck = BALLOON_BASE_Y - .34 * p.release;
      const y = CHUTE_Y - p.slack * .63;
      const x = p.swing * .48;
      const open = oldBurst ? 1 : p.open;
      const sx = .16 + .84 * open;
      svg.current?.setAttribute('viewBox', `${-height / 2} ${-top} ${height} ${height}`);
      train.current?.setAttribute('transform', `translate(0,${-p.drop})`);
      shell.current?.setAttribute('transform', `translate(0,${-neck - 2.32 * radius}) scale(${radius})`);
      shell.current?.setAttribute('opacity', oldBurst ? '0' : `${.96 - .23 * ((radius - .95) / 2.35) ** 2}`);
      intact.current?.setAttribute('visibility', visible ? 'hidden' : 'visible');
      const cut = visible ? outlines(p.t) : undefined;
      const fade = String(shredFade(p.t));
      for (const [node, d] of [[front, cut?.front], [back, cut?.back], [tied, cut?.tied]] as const) {
        node.current?.setAttribute('d', d ?? '');
        if (node !== tied) node.current?.setAttribute('opacity', fade);
      }
      const sy = (1.45 - .63 * open) * (1 - .48 * p.slack);
      chute.current?.setAttribute('transform', `translate(${x},${-y}) scale(${sx},${sy})`);
      upper.current?.setAttribute('d', oldBurst ? '' : `M0 ${-neck}L${x} ${-y - 1.12 * sy}`);
      const edge = 1.3 * sx;
      cords.current?.setAttribute('d', `M${x - edge} ${-y}Q${-.7 * p.slack} ${-(y + CONFLUENCE_Y) / 2 + p.slack} 0 ${-CONFLUENCE_Y}
        Q${.7 * p.slack} ${-(y + CONFLUENCE_Y) / 2 + p.slack} ${x + edge} ${-y}M-.59 -.42L0 ${-CONFLUENCE_Y}L.59 -.42`);
      payload.current?.setAttribute('transform', `rotate(${p.swing * 57})`);
    };
    paint();
    return source?.subscribe(paint);
  }, [burst, burstAt, diameterM, id, source]);

  return (
    <svg ref={svg} className={`yrys-balloon-poster ${className ?? ''}`} aria-hidden="true" viewBox={`-${TRAIN_HEIGHT / 2} -${TRAIN_HEIGHT * 0.88} ${TRAIN_HEIGHT} ${TRAIN_HEIGHT}`}>
      <defs>
        <radialGradient id={id} cx="31%" cy="26%" r="73%">
          <stop stopColor="#fff" />
          <stop offset=".52" stopColor="#e8edf3" stopOpacity=".97" />
          <stop offset="1" stopColor="#849bb6" stopOpacity=".84" />
        </radialGradient>
      </defs>
      <g ref={train} strokeLinejoin="round">
        <g ref={shell}>
          <path ref={intact} d={OUTLINE} fill={`url(#${id})`} />
          <path ref={back} fill="#8fa3bb" />
          <path ref={front} fill={`url(#${id})`} />
          <path ref={tied} fill="#eef2f7" />
        </g>
        <path ref={upper} stroke={cord} strokeWidth=".045" />
        <g ref={chute}>
          <path d="M-1.3 0Q0-2.38 1.3 0Z" fill="#f5f7fa" />
          <path d="M-.47 0Q-.42-.97 0-1.19Q.42-.97 .47 0Z" fill="#ffd02e" />
        </g>
        <path ref={cords} fill="none" stroke={cord} strokeWidth=".045" />
        <g ref={payload}>
          <path d="M-.63-.38 0-.65.63-.38 0-.13Z" fill="#f0f3f6" />
          <path d="M-.63-.38 0-.13V.64L-.63.37Z" fill="#ffd02e" />
          <path d="M0-.13.63-.38V.37L0 .64Z" fill="#aeb9c6" />
          <path d="M-.63-.38 0-.65.63-.38V.37L0 .64-.63.37ZM-.63-.38 0-.13.63-.38M0-.13V.64" fill="none" stroke="#667583" strokeWidth=".04" />
        </g>
      </g>
    </svg>
  );
}
