import type { ReactNode } from 'react';
import type { PlanetId } from '../content/planets';
import { PlanetCanvas } from './PlanetCanvas';

/**
 * Верх рабочей страницы: невысокая тёмная полоса с названием и одной фразой, справа из-за строки времени восходит планета.
 * Полоса намеренно низкая: содержание страницы видно сразу. Обложка «О проекте» — отдельный компонент (earth/EarthHero.tsx).
 */
export function PageHero({ title, text, actions, planet }: { title: string; text: ReactNode; actions?: ReactNode; planet: PlanetId }) {
  return (
    <section className="ph dark ph-band">
      <div className="ph-planet" aria-hidden="true">
        <PlanetCanvas planet={planet} />
      </div>
      <div className="ph-copy" key={title /* новый текст — заново плавно поднимается */}>
        <h1 className="ph-title">{title}</h1>
        <p className="ph-text">{text}</p>
        {actions && <div className="ph-cta">{actions}</div>}
      </div>
    </section>
  );
}
