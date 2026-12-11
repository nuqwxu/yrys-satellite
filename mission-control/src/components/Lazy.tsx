import { Suspense, type ComponentProps } from 'react';
import { lazyPage, useAfterTransition } from '../lib/lazyPage';
import { webglAvailable } from '../lib/webgl';
import { ErrorBoundary } from './ErrorBoundary';
import { CubeSatArt } from './about/CubeSatArt';
import { SceneFallback } from './SceneFallback';

/**
 * Тяжёлые блоки (Three.js, Leaflet, Recharts) грузятся отдельными чанками.
 * Пока чанк в пути — на месте блока скелетон того же размера; если блок упал — заглушка.
 * Монтируются они после анимации смены страницы (useAfterTransition): запуск Three.js и Leaflet — тяжёлая работа,
 * и посреди анимации она превращалась в рывок.
 */
const Scene3DImpl = lazyPage(() => import('./Scene3D').then((m) => m.Scene3D));
const MapViewImpl = lazyPage(() => import('./MapView').then((m) => m.MapView));
const TimeChartImpl = lazyPage(() => import('./Charts').then((m) => m.TimeChart));

export function Scene3D(props: ComponentProps<typeof Scene3DImpl>) {
  const ready = useAfterTransition();
  if (!webglAvailable()) return <SceneFallback />;
  if (!ready) return <div className="scene skeleton" aria-busy="true" />;
  return (
    <ErrorBoundary fallback={<SceneFallback />}>
      <Suspense fallback={<div className="scene skeleton" aria-busy="true" />}>
        <Scene3DImpl {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

/** Спутник на первом экране «О проекте»: 3D, если WebGL есть; иначе (и пока 3D грузится) — рисунок. */
export function HeroSat({ engineRef }: Pick<ComponentProps<typeof Scene3DImpl>, 'engineRef'>) {
  const art = <CubeSatArt />;
  if (!webglAvailable()) return art;
  return (
    <ErrorBoundary fallback={art}>
      <Suspense fallback={art}>
        <Scene3DImpl engineRef={engineRef} hero fallback={art} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function MapView(props: ComponentProps<typeof MapViewImpl>) {
  const ready = useAfterTransition();
  if (!ready) return <div className="map skeleton" aria-busy="true" />;
  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="map skeleton" aria-busy="true" />}>
        <MapViewImpl {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function TimeChart(props: ComponentProps<typeof TimeChartImpl>) {
  const ready = useAfterTransition();
  if (!ready) return <div className="chart-skeleton skeleton" style={{ height: (props.height ?? 190) + 24 }} aria-busy="true" />;
  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="chart-skeleton skeleton" style={{ height: (props.height ?? 190) + 24 }} aria-busy="true" />}>
        <TimeChartImpl {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

/** Фоновая подгрузка кода тяжёлых блоков, пока посетитель на другой странице (зовёт App, когда браузер свободен). */
export const preloadHeavy = () => Promise.all([Scene3DImpl.preload(), MapViewImpl.preload(), TimeChartImpl.preload()]);
