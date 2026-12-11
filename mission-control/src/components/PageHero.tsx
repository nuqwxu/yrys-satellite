import type { ReactNode } from 'react';
import type { PlanetId } from '../content/planets';
import { PlanetCanvas } from './PlanetCanvas';

/**
 * Первый экран страницы: крупное название по центру, за ним то же слово огромным полупрозрачным шрифтом,
 * короткий текст, две кнопки и большая планета вкладки внизу.
 */
export function PageHero({ title, ghost = title, text, actions, planet }: {
  title: string;
  ghost?: string;
  text: ReactNode;
  actions: ReactNode;
  planet: PlanetId;
}) {
  return (
    <section className="ph">
      <div className="ph-planet" aria-hidden="true">
        <PlanetCanvas planet={planet} />
      </div>
      <div className="ph-copy" key={title /* новый текст — заново плавно поднимается */}>
        <span className="ph-ghost" aria-hidden="true">{ghost}</span>
        <h1 className="ph-title rise">{title}</h1>
        <p className="ph-text rise" style={{ animationDelay: '0.1s' }}>{text}</p>
        <div className="ph-cta rise" style={{ animationDelay: '0.2s' }}>{actions}</div>
      </div>
    </section>
  );
}
