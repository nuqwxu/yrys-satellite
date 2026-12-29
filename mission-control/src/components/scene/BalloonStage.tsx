import { useEffect, useRef, useState } from 'react';
import { BalloonPoster } from './BalloonPoster';
import { mountBalloon } from './mountBalloon';
import type { BalloonFrame, RepaintSource } from './stageMotion';

export interface BalloonStageProps extends BalloonFrame {
  motionSource?: RepaintSource<BalloonFrame>;
  sun?: [number, number, number];
  className?: string;
  onReady?: () => void;
}
export { BalloonPoster } from './BalloonPoster';

export function BalloonStage(props: BalloonStageProps) {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const invalidate = useRef<(() => void) | undefined>(undefined);
  const [ready, setReady] = useState(false);
  latest.current = props;
  useEffect(() => {
    const stage = mountBalloon(host.current!, frame.current!, () => ({ ...latest.current, ...latest.current.motionSource?.read() }), (ok) => {
      setReady(ok);
      if (ok) latest.current.onReady?.();
    });
    invalidate.current = stage?.invalidate;
    const unsubscribe = stage && props.motionSource?.subscribe(stage.invalidate);
    return () => { invalidate.current = undefined; unsubscribe?.(); stage?.dispose(); };
  }, [props.motionSource]);
  useEffect(() => { invalidate.current?.(); }, [props.altKm, props.diameterM, props.burst, props.burstAt, props.closeUp, props.sun]);

  return (
    <div className={`yrys-balloon-stage ${ready ? 'is-ready' : ''} ${props.className ?? ''}`} aria-hidden="true">
      <div className="yrys-balloon-frame" ref={frame}>
        <BalloonPoster diameterM={props.diameterM} burst={props.burst} burstAt={props.burstAt} motionSource={props.motionSource} />
      </div>
      <div className="yrys-balloon-canvas" ref={host} />
    </div>
  );
}
