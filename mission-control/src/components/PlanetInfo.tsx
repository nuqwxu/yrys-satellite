import { memo } from 'react';
import { PLANETS, type Facts, type PlanetId } from '../content/planets';
import { useT, type Key } from '../i18n';
import { PlanetBall } from './PlanetBall';

const FACT_KEYS: (keyof Facts)[] = ['type', 'diameter', 'day', 'year', 'distance'];

/**
 * Блок о планете вкладки: слева название и почему она стоит именно здесь, рядом характеристики,
 * справа сама планета: бок ей срезает край окна, верх и низ целые. Место под неё отведено полем справа, текст на планету не попадает.
 */
export const PlanetInfo = memo(function PlanetInfo({ planet }: { planet: PlanetId }) {
  const { t, lang } = useT();
  const p = PLANETS[planet][lang];
  return (
    <section className="pinfo dark" aria-labelledby="pinfo-title">
      <div className="pinfo-main">
        <h2 id="pinfo-title" className="pinfo-title">{p.name}</h2>
        <p className="pinfo-eyebrow">{t('planet.eyebrow', { v: p.name })}</p>
        <p className="pinfo-why">{p.why}</p>
      </div>
      <div className="pinfo-facts">
        <h3>{t('planet.facts')}</h3>
        <dl>
          {FACT_KEYS.map((k) => (
            <div key={k}>
              <dt>{t(`planet.${k}` as Key)}</dt>
              <dd>{p.facts[k]}</dd>
            </div>
          ))}
        </dl>
        <p className="pinfo-source">{t('planet.source')}</p>
      </div>
      <div className={`pinfo-sky ${PLANETS[planet].whole ? 'is-whole' : ''}`}>
        <PlanetBall key={planet /* новая планета — снимок снова ждёт приближения к экрану */} planet={planet} diameter={PLANETS[planet].whole ? 220 : 400} />
      </div>
    </section>
  );
});
