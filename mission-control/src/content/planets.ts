/**
 * ПЛАНЕТЫ ПОД СТРАНИЦАМИ — у каждой вкладки своя, и у каждой есть причина стоять именно там.
 * Причина показывается одной строкой в подвале. Факты проверяемые; если меняете текст — сохраните точность.
 *
 * kind — номер планеты в шейдере (src/components/planetShader.ts), не меняйте.
 * axis — куда смотрит ось вращения (в координатах экрана: x вправо, y вверх, z на зрителя): задаёт, какие широты видны у края.
 * spin — начальный поворот вокруг оси, рад: двигает материки, полосы и пятна вдоль края.
 * rate — скорость вращения относительно Земли (знак минус — обратное вращение, как у Венеры и Урана).
 * whole — планета показана целиком и меньше (Сатурн узнаётся только вместе с кольцом), а не краем во всю ширину.
 * fallback — цвета для браузеров без WebGL: тело планеты и свечение края.
 */
export type PlanetId = 'earth' | 'venus' | 'mars' | 'saturn' | 'neptune' | 'uranus' | 'moon' | 'jupiter';

export interface PlanetInfo {
  kind: number;
  axis: [number, number, number];
  spin: number;
  rate: number;
  whole?: boolean;
  fallback: { core: string; edge: string; glow: string };
  ru: { name: string; why: string };
  en: { name: string; why: string };
}

export const PLANETS: Record<PlanetId, PlanetInfo> = {
  earth: {
    kind: 0, axis: [0.15, 0.35, 0.92], spin: 2.2, rate: 1,
    fallback: { core: '#061630', edge: '#123a6e', glow: '95, 168, 255' },
    ru: { name: 'Земля', why: 'Отсюда стартует YRYS — и сюда же возвращается на парашюте.' },
    en: { name: 'Earth', why: 'YRYS launches from here — and comes back here under its parachute.' },
  },
  venus: {
    kind: 1, axis: [0, 0.3, 0.95], spin: 0.4, rate: -0.6,
    fallback: { core: '#5a4320', edge: '#b08a4a', glow: '255, 214, 150' },
    ru: { name: 'Венера', why: 'Единственная, кроме Земли, планета, где летали аэростаты: советские «Вега-1» и «Вега-2» в 1985 году двое суток дрейфовали в её облаках.' },
    en: { name: 'Venus', why: 'The only planet besides Earth where balloons have flown: the Soviet Vega 1 and Vega 2 drifted in its clouds for two days in 1985.' },
  },
  mars: {
    kind: 2, axis: [0.1, 0.4, 0.91], spin: 1.3, rate: 1,
    fallback: { core: '#3a1a0e', edge: '#9a4a26', glow: '255, 170, 130' },
    ru: { name: 'Марс', why: 'Марсоход Opportunity рассчитывали на 90 марсианских суток, а он работал почти 15 лет — пока пылевая буря не закрыла Солнце и не оставила его без питания. Системы решают всё.' },
    en: { name: 'Mars', why: 'The Opportunity rover was built for 90 Martian days and worked for almost 15 years — until a dust storm blotted out the Sun and cut its power. Systems decide everything.' },
  },
  saturn: {
    kind: 3, axis: [0.14, 0.88, 0.45], spin: 0.25, rate: 1.8, whole: true,
    fallback: { core: '#4a3a22', edge: '#c9ad78', glow: '240, 215, 160' },
    ru: { name: 'Сатурн', why: 'Почти целиком из водорода и гелия, а средняя плотность меньше, чем у воды. Как и аэростат, это история о плавучести — её мы и настраиваем здесь.' },
    en: { name: 'Saturn', why: 'Almost all hydrogen and helium, and less dense than water on average. Like a balloon, it is a story about buoyancy — which is what you tune here.' },
  },
  neptune: {
    kind: 4, axis: [0, 0.05, -0.999], spin: 0.9, rate: 1.4,
    fallback: { core: '#0b1a4a', edge: '#2f5bd0', glow: '110, 150, 255' },
    ru: { name: 'Нептун', why: 'Его открыли «на кончике пера»: в 1846 году Урбен Леверье рассчитал, где должна быть неизвестная планета, и её нашли в телескоп в первую же ночь поисков. Модели работают.' },
    en: { name: 'Neptune', why: 'Found “at the tip of a pen”: in 1846 Urbain Le Verrier calculated where an unknown planet had to be, and it was spotted by telescope on the first night of the search. Models work.' },
  },
  uranus: {
    kind: 5, axis: [0.2, 0.15, 0.97], spin: 0, rate: -1.2,
    fallback: { core: '#1d4a55', edge: '#7fc9d6', glow: '170, 235, 245' },
    ru: { name: 'Уран', why: 'Почти всё, что мы видели вблизи, — из одного отчёта: «Вояджер-2» пролетел мимо в январе 1986 года, и других аппаратов там не было.' },
    en: { name: 'Uranus', why: 'Nearly everything we have seen up close comes from one report: Voyager 2 flew past in January 1986, and no other spacecraft has been there.' },
  },
  moon: {
    kind: 6, axis: [0.1, 0.3, 0.95], spin: 0.7, rate: 0.3,
    fallback: { core: '#202224', edge: '#7a7b7d', glow: '200, 205, 215' },
    ru: { name: 'Луна', why: 'Ни ветра, ни воды: кратеры там не стираются миллиарды лет. Луна — архив Солнечной системы, а эта вкладка — архив наших полётов.' },
    en: { name: 'The Moon', why: 'No wind, no water: craters there survive for billions of years. The Moon is the Solar System’s archive, and this tab is the archive of our flights.' },
  },
  jupiter: {
    kind: 7, axis: [0, 0.05, -0.999], spin: 2.6, rate: 2,
    fallback: { core: '#3d2a1a', edge: '#c9a27a', glow: '245, 215, 175' },
    ru: { name: 'Юпитер', why: 'Самый мощный радиоисточник среди планет: его всплески на частотах около 20 МГц ловят даже любители на самодельные антенны — так же, как наш приёмник ловит YRYS.' },
    en: { name: 'Jupiter', why: 'The strongest radio source among the planets: amateurs catch its bursts near 20 MHz on home-made antennas — just as our receiver catches YRYS.' },
  },
};

/** Какая планета под какой вкладкой. */
export const TAB_PLANET: Record<string, PlanetId> = {
  about: 'earth',
  flight: 'venus',
  systems: 'mars',
  settings: 'saturn',
  models: 'neptune',
  report: 'uranus',
  history: 'moon',
  live: 'jupiter',
};
