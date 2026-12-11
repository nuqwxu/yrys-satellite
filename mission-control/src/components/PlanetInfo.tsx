import { memo } from 'react';
import { PLANETS, type Facts, type PlanetId } from '../content/planets';
import { useT, type Key } from '../i18n';
import { PlanetBall } from './PlanetBall';

const FACT_KEYS: (keyof Facts)[] = ['type', 'diameter', 'day', 'year', 'distance'];

/**
 * Блок о планете вкладки: слева название и почему она стоит именно здесь, рядом характеристики,
 * справа из-за края выглядывает сама планета.
 */
export const PlanetInfo = memo(function PlanetInfo({ planet }: { planet: PlanetId }) {
  const { t, lang } = useT();
  const p = PLANETS[planet][lang];
  return (
    <section className="pinfo" aria-labelledby="pinfo-title">
      <span className="pinfo-ghost" aria-hidden="true">{p.name}</span>
      <PlanetBall key={planet /* новая планета — снимок снова ждёт приближения к экрану */} planet={planet} diameter={planet === 'saturn' ? 300 : 720} className="pinfo-ball" />
      <div className="pinfo-copy">
        <div className="pinfo-main reveal">
          <p className="pinfo-eyebrow">{t('planet.eyebrow')}</p>
          <h2 id="pinfo-title" className="pinfo-title">{p.name}</h2>
          <p className="pinfo-why">{p.why}</p>
        </div>
        <div className="pinfo-facts reveal">
          <h3>{t('planet.facts')}</h3>
          <dl>
            {FACT_KEYS.map((k) => (
              <div key={k}>
                <dt>{t(`planet.${k}` as Key)}:</dt>
                <dd>{p.facts[k]}</dd>
              </div>
            ))}
          </dl>
          <p className="pinfo-source">{t('planet.source')}</p>
        </div>
      </div>
    </section>
  );
});
