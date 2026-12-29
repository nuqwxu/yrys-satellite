import type { Lang } from '../i18n';
import { utm } from '../lib/utm';

/**
 * Настоящий снимок места посадки: спутник Sentinel-2A, 5 мая 2025 года, сцена S2A_42UYB_20250505_1_L2A, 10 м на точку.
 * Открытые данные программы Copernicus (ESA), подпись об источнике обязательна. Снимок обрезан и уменьшен, цвета не менялись.
 * west и north — левый верхний угол в метрах UTM 42N.
 */
export const SNAPSHOT = { west: 725920, north: 5640260, width: 24000, height: 14400, zone: 42 };

/** Где точка на снимке: доли ширины и высоты от левого верхнего угла. Вне 0…1 — за краем снимка. */
export function onSnapshot(lat: number, lon: number) {
  const { east, north } = utm(lat, lon, SNAPSHOT.zone);
  return { x: (east - SNAPSHOT.west) / SNAPSHOT.width, y: (SNAPSHOT.north - north) / SNAPSHOT.height };
}

export const LANDING = {
  ru: {
    title: 'Мы едем его искать',
    distance: 'По расчёту, YRYS сядет в {distance} от старта.',
    speed: 'У земли он снижается со скоростью {speed}.',
    duration: 'Весь полёт занимает {duration}.',
    point: 'Посадка по расчёту',
    scale: '2\u00a0км',
    source: 'Снимок спутника Sentinel-2, 5\u00a0мая 2025\u00a0года. Содержит изменённые данные Copernicus Sentinel.',
    path: 'Путь и точку посадки посчитал симулятор.',
    outside: 'С\u00a0вашими настройками YRYS сядет за краем этого снимка.',
    alt: 'Снимок из космоса: поля, река, озёра, дороги и посёлки к юго-востоку от Астаны.',
  },
  en: {
    title: 'We go to find it',
    distance: 'By our calculation, YRYS lands {distance} from launch.',
    speed: 'Near the ground it descends at {speed}.',
    duration: 'The whole flight takes {duration}.',
    point: 'Calculated landing',
    scale: '2\u00a0km',
    source: 'Sentinel-2 satellite image, 5\u00a0May 2025. Contains modified Copernicus Sentinel data.',
    path: 'The path and the landing point come from the simulator.',
    outside: 'With your settings YRYS lands outside this image.',
    alt: 'Image from space: fields, a river, lakes, roads and villages south-east of Astana.',
  },
} satisfies Record<Lang, Record<string, string>>;
