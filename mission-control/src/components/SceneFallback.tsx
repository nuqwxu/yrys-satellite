import { useEffect, useState, type RefObject } from 'react';
import type { SimEngine } from '../sim/engine';
import { fmt, useT } from '../i18n';
import { VISUALS } from '../content/visuals';
import { BalloonPoster } from './scene/BalloonPoster';

export function SceneFallback({ engineRef }: { engineRef?: RefObject<SimEngine> }) {
  const { t, lang } = useT();
  const c = VISUALS[lang];
  const [sample, setSample] = useState(() => snapshot(engineRef?.current));
  const { alt, diameter, phase } = sample;
  useEffect(() => {
    if (!engineRef) return;
    const update = () => {
      if (document.hidden) return;
      const next = snapshot(engineRef.current);
      setSample((prev) => prev.alt === next.alt && prev.diameter === next.diameter && prev.phase === next.phase ? prev : next);
    };
    update();
    const timer = window.setInterval(update, 180);
    return () => clearInterval(timer);
  }, [engineRef]);
  const burst = phase === 'descent' || phase === 'landed';

  return (
    <section className="yrys-scene-fallback" aria-label={c.schematic}>
      <BalloonPoster diameterM={diameter} burst={burst} />
      <div className="yrys-fallback-readout">
        <p>{c.schematic} · {c.sim}</p>
        {alt != null && <p><b>{fmt(alt / 1000, 2, lang)} {t('u.km')}</b> {c.amsl}</p>}
        {diameter != null && diameter > 0 && <p>Ø {fmt(diameter, 2, lang)} {t('u.m')}</p>}
        {phase && <p>{phase === 'landed' ? c.landed : burst ? c.open : c.closed}</p>}
        <p>{t('scene.notToScale')}</p>
      </div>
    </section>
  );
}

function snapshot(engine?: SimEngine) {
  const k = engine?.kin;
  return { alt: k?.alt, diameter: k?.balloonDiameter, phase: k?.phase };
}
