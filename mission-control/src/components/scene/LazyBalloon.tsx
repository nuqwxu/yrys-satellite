import { Component, lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { BalloonStageProps } from './BalloonStage';
import { BalloonPoster } from './BalloonPoster';

const Stage = lazy(() => import('./BalloonStage').then(({ BalloonStage }) => ({ default: BalloonStage })));
const query = '(max-width: 760px)';
function subscribe(change: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}
class PosterBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

export function LazyBalloon(props: BalloonStageProps) {
  const phone = useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => true);
  const usePoster = phone && !props.motionSource; // на телефоне 3D оставляем только «Подъёму»
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (usePoster || near) return;
    if (!('IntersectionObserver' in window)) { setNear(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setNear(true); observer.disconnect(); }
    }, { rootMargin: '180px' });
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, [usePoster, near]);
  const poster = <div className="yrys-balloon-frame"><BalloonPoster diameterM={props.diameterM} burst={props.burst} burstAt={props.burstAt} motionSource={props.motionSource} /></div>;
  return (
    <div ref={host} className={`yrys-balloon-slot ${props.className ?? ''}`}>
      {usePoster || !near ? poster : (
        <PosterBoundary fallback={poster}>
          <Suspense fallback={poster}><Stage {...props} className={undefined} /></Suspense>
        </PosterBoundary>
      )}
    </div>
  );
}
