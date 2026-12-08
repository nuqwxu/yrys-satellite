import { lazy, Suspense, type ComponentProps } from 'react';
import { webglAvailable } from '../lib/webgl';
import { ErrorBoundary } from './ErrorBoundary';
import { SceneFallback } from './SceneFallback';

/**
 * Тяжёлые блоки (Three.js, Leaflet, Recharts) грузятся отдельными чанками.
 * Пока чанк в пути — на месте блока скелетон того же размера; если блок упал — заглушка.
 */
const Scene3DImpl = lazy(() => import('./Scene3D').then((m) => ({ default: m.Scene3D })));
const MapViewImpl = lazy(() => import('./MapView').then((m) => ({ default: m.MapView })));
const TimeChartImpl = lazy(() => import('./Charts').then((m) => ({ default: m.TimeChart })));

export function Scene3D(props: ComponentProps<typeof Scene3DImpl>) {
  if (!webglAvailable()) return <SceneFallback />;
  return (
    <ErrorBoundary fallback={<SceneFallback />}>
      <Suspense fallback={<div className="scene skeleton" aria-busy="true" />}>
        <Scene3DImpl {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function MapView(props: ComponentProps<typeof MapViewImpl>) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="map skeleton" aria-busy="true" />}>
        <MapViewImpl {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function TimeChart(props: ComponentProps<typeof TimeChartImpl>) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="chart-skeleton skeleton" style={{ height: (props.height ?? 190) + 24 }} aria-busy="true" />}>
        <TimeChartImpl {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}
