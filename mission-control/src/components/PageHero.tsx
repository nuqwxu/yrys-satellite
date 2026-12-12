import type { ReactNode } from 'react';
import type { PlanetId } from '../content/planets';
import { PlanetCanvas } from './PlanetCanvas';

/**
 * Верх страницы. Два вида:
 *   wide — первый экран «О проекте»: текст и кнопки сверху, огромное название встаёт из-за горизонта Земли;
 *   по умолчанию — невысокая полоса рабочей страницы: название, короткий текст, планета справа. Содержание видно сразу.
 */
export function PageHero({ title, text, actions, planet, wide = false }: {
  title: string;
  text: ReactNode;
  actions: ReactNode;
  planet: PlanetId;
  wide?: boolean;
}) {
  return (
    <section className={`ph dark ${wide ? 'ph-wide' : 'ph-band'}`}>
      <div className="ph-planet" aria-hidden="true">
        <PlanetCanvas planet={planet} view={wide ? 'horizon' : 'side'} />
      </div>
      <div className="ph-copy" key={title /* новый текст — заново плавно поднимается */}>
        <h1 className="ph-title">{title}</h1>
        <div className="ph-say">
          <p className="ph-text">{text}</p>
          <div className="ph-cta">{actions}</div>
        </div>
      </div>
    </section>
  );
}
