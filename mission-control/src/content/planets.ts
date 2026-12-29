/**
 * ПЛАНЕТЫ ПОД СТРАНИЦАМИ — у каждой вкладки своя, и у каждой есть причина стоять именно там.
 * Причина показывается одной строкой в подвале. Факты проверяемые; если меняете текст — сохраните точность.
 *
 * kind — номер планеты в шейдере (src/components/planetShader.ts), не меняйте. Землю рисует отдельный код по снимку NASA: src/components/earth/earthGl.ts.
 * axis — куда смотрит ось вращения (в координатах экрана: x вправо, y вверх, z на зрителя): задаёт, какие широты видны у края.
 * ballAxis — ось для шара целиком, если у края-горизонта нужна другая (Земля на первом экране показана дугой).
 * spin — начальный поворот вокруг оси, рад: двигает материки, полосы и пятна вдоль края.
 * rate — скорость вращения относительно Земли (знак минус — обратное вращение, как у Венеры и Урана).
 * whole — планета показана целиком и меньше (Сатурн узнаётся только вместе с кольцом), а не краем во всю ширину.
 * fallback — цвета для браузеров без WebGL: тело планеты и край.
 * theme — цвета: top и mid — фон строки этой вкладки в «Разделах полёта» при наведении, accent — ссылки и подсветка в тёмных полосах.
 * facts — справочные характеристики для блока о планете. Источник — фактические листы NASA (nssdc.gsfc.nasa.gov/planetary/factsheet).
 */
export type PlanetId = 'earth' | 'venus' | 'mars' | 'saturn' | 'neptune' | 'uranus' | 'moon' | 'jupiter';

export interface PlanetInfo {
  kind: number;
  axis: [number, number, number];
  ballAxis?: [number, number, number];
  spin: number;
  rate: number;
  whole?: boolean;
  fallback: { core: string; edge: string };
  theme: { top: string; mid: string; accent: string };
  ru: { name: string; why: string; facts: Facts };
  en: { name: string; why: string; facts: Facts };
}

/** Характеристики планеты: тип, диаметр, сутки, год, расстояние. */
export interface Facts { type: string; diameter: string; day: string; year: string; distance: string }

export const PLANETS: Record<PlanetId, PlanetInfo> = {
  earth: {
    kind: 0, axis: [0.15, 0.35, 0.92], ballAxis: [0.39, 0.9, 0.2], spin: 2.2, rate: 1,
    fallback: { core: '#061630', edge: '#123a6e' },
    theme: { top: '#3157b8', mid: '#16306f', accent: '#a9c6ff' },
    ru: { name: 'Земля', why: 'Отсюда стартует YRYS — и сюда же возвращается на парашюте.',
      facts: { type: 'каменистая планета', diameter: '12\u00a0756\u00a0км', day: '24\u00a0ч', year: '365\u00a0дней', distance: '1\u00a0а.\u00a0е. — 150\u00a0млн\u00a0км' } },
    en: { name: 'Earth', why: 'YRYS launches from here — and comes back here under its parachute.',
      facts: { type: 'rocky planet', diameter: '12,756\u00a0km', day: '24\u00a0h', year: '365\u00a0days', distance: '1\u00a0AU — 150\u00a0million\u00a0km' } },
  },
  venus: {
    kind: 1, axis: [0.05, 0.98, 0.18], spin: 0.4, rate: -0.6,
    fallback: { core: '#5a4320', edge: '#b08a4a' },
    theme: { top: '#a97a33', mid: '#5a3b14', accent: '#ffd99c' },
    ru: { name: 'Венера', why: 'Единственная, кроме Земли, планета, где летали аэростаты: советские «Вега-1» и «Вега-2» в 1985 году двое суток дрейфовали в её облаках.',
      facts: { type: 'каменистая планета', diameter: '12\u00a0104\u00a0км', day: '117\u00a0земных суток', year: '225\u00a0дней', distance: '0,72\u00a0а.\u00a0е. — 108\u00a0млн\u00a0км' } },
    en: { name: 'Venus', why: 'The only planet besides Earth where balloons have flown: the Soviet Vega 1 and Vega 2 drifted in its clouds for two days in 1985.',
      facts: { type: 'rocky planet', diameter: '12,104\u00a0km', day: '117\u00a0Earth days', year: '225\u00a0days', distance: '0.72\u00a0AU — 108\u00a0million\u00a0km' } },
  },
  mars: {
    kind: 2, axis: [0.42, 0.88, 0.22], spin: 1.3, rate: 1,
    fallback: { core: '#2c1814', edge: '#83584a' },
    theme: { top: '#8a5346', mid: '#482a23', accent: '#ecccc0' },
    ru: { name: 'Марс', why: 'Марсоход Opportunity рассчитывали на 90 марсианских суток, а он работал почти 15 лет — пока пылевая буря не закрыла Солнце и не оставила его без питания. Вот почему мы следим за каждым миллиампером.',
      facts: { type: 'каменистая планета', diameter: '6\u00a0792\u00a0км', day: '24\u00a0ч 40\u00a0мин', year: '687\u00a0дней', distance: '1,52\u00a0а.\u00a0е. — 228\u00a0млн\u00a0км' } },
    en: { name: 'Mars', why: 'The Opportunity rover was built for 90 Martian days and worked for almost 15 years — until a dust storm blotted out the Sun and cut its power. That is why we watch every milliamp.',
      facts: { type: 'rocky planet', diameter: '6,792\u00a0km', day: '24\u00a0h 40\u00a0min', year: '687\u00a0days', distance: '1.52\u00a0AU — 228\u00a0million\u00a0km' } },
  },
  saturn: {
    kind: 3, axis: [0.14, 0.88, 0.45], spin: 0.25, rate: 1.8, whole: true,
    fallback: { core: '#4a3a22', edge: '#c9ad78' },
    theme: { top: '#8f7244', mid: '#4a3a1f', accent: '#f1dcaa' },
    ru: { name: 'Сатурн', why: 'Почти целиком из водорода и гелия, а средняя плотность меньше, чем у воды. Аэростат держится в воздухе по той же причине: он легче того, что вытесняет.',
      facts: { type: 'газовый гигант', diameter: '120\u00a0536\u00a0км', day: '10,7\u00a0ч', year: '29,4\u00a0года', distance: '9,5\u00a0а.\u00a0е. — 1,43\u00a0млрд\u00a0км' } },
    en: { name: 'Saturn', why: 'Almost all hydrogen and helium, and less dense than water on average. A balloon stays up for the same reason: it is lighter than what it displaces.',
      facts: { type: 'gas giant', diameter: '120,536\u00a0km', day: '10.7\u00a0h', year: '29.4\u00a0years', distance: '9.5\u00a0AU — 1.43\u00a0billion\u00a0km' } },
  },
  neptune: {
    kind: 4, axis: [0.46, 0.87, -0.2], spin: 0.9, rate: 1.4,
    fallback: { core: '#0b1a4a', edge: '#2f5bd0' },
    theme: { top: '#2f48c4', mid: '#152269', accent: '#aebfff' },
    ru: { name: 'Нептун', why: 'Его открыли «на кончике пера»: в 1846 году Урбен Леверье рассчитал, где должна быть неизвестная планета, и её нашли в телескоп в первую же ночь поисков. У нас всё тоже начинается с расчёта.',
      facts: { type: 'ледяной гигант', diameter: '49\u00a0528\u00a0км', day: '16,1\u00a0ч', year: '165\u00a0лет', distance: '30\u00a0а.\u00a0е. — 4,5\u00a0млрд\u00a0км' } },
    en: { name: 'Neptune', why: 'Found “at the tip of a pen”: in 1846 Urbain Le Verrier calculated where an unknown planet had to be, and it was spotted by telescope on the first night of the search. Our flight starts with a calculation too.',
      facts: { type: 'ice giant', diameter: '49,528\u00a0km', day: '16.1\u00a0h', year: '165\u00a0years', distance: '30\u00a0AU — 4.5\u00a0billion\u00a0km' } },
  },
  uranus: {
    kind: 5, axis: [0.95, 0.12, 0.28], spin: 0, rate: -1.2,
    fallback: { core: '#1d4a55', edge: '#7fc9d6' },
    theme: { top: '#2b8796', mid: '#114048', accent: '#aeeaf2' },
    ru: { name: 'Уран', why: 'Почти всё, что мы видели вблизи, — из одного отчёта: «Вояджер-2» пролетел мимо в январе 1986 года, и других аппаратов там не было.',
      facts: { type: 'ледяной гигант', diameter: '51\u00a0118\u00a0км', day: '17,2\u00a0ч', year: '84\u00a0года', distance: '19,2\u00a0а.\u00a0е. — 2,87\u00a0млрд\u00a0км' } },
    en: { name: 'Uranus', why: 'Nearly everything we have seen up close comes from one report: Voyager 2 flew past in January 1986, and no other spacecraft has been there.',
      facts: { type: 'ice giant', diameter: '51,118\u00a0km', day: '17.2\u00a0h', year: '84\u00a0years', distance: '19.2\u00a0AU — 2.87\u00a0billion\u00a0km' } },
  },
  moon: {
    kind: 6, axis: [0.03, 0.99, 0.12], spin: 0.7, rate: 0.3,
    fallback: { core: '#202224', edge: '#7a7b7d' },
    theme: { top: '#5d6170', mid: '#272a33', accent: '#d6dae6' },
    ru: { name: 'Луна', why: 'Ни ветра, ни воды: кратеры там не стираются миллиарды лет. Луна — архив Солнечной системы, а эта вкладка — архив наших полётов.',
      facts: { type: 'спутник Земли', diameter: '3\u00a0475\u00a0км', day: '29,5\u00a0земных суток', year: 'оборот вокруг Земли — 27,3\u00a0суток', distance: '384\u00a0тыс.\u00a0км от Земли' } },
    en: { name: 'The Moon', why: 'No wind, no water: craters there survive for billions of years. The Moon is the Solar System’s archive, and this tab is the archive of our flights.',
      facts: { type: 'Earth’s moon', diameter: '3,475\u00a0km', day: '29.5\u00a0Earth days', year: 'orbits Earth in 27.3\u00a0days', distance: '384,000\u00a0km from Earth' } },
  },
  jupiter: {
    kind: 7, axis: [0.05, 0.99, -0.06], spin: 2.6, rate: 2,
    fallback: { core: '#3d2a1a', edge: '#c9a27a' },
    theme: { top: '#9a6037', mid: '#4f2c16', accent: '#ffd2ad' },
    ru: { name: 'Юпитер', why: 'Самый мощный радиоисточник среди планет: его всплески на частотах около 20 МГц ловят даже любители на самодельные антенны — так же, как наш приёмник ловит YRYS.',
      facts: { type: 'газовый гигант', diameter: '142\u00a0984\u00a0км', day: '9,9\u00a0ч', year: '11,9\u00a0года', distance: '5,2\u00a0а.\u00a0е. — 778\u00a0млн\u00a0км' } },
    en: { name: 'Jupiter', why: 'The strongest radio source among the planets: amateurs catch its bursts near 20 MHz on home-made antennas — just as our receiver catches YRYS.',
      facts: { type: 'gas giant', diameter: '142,984\u00a0km', day: '9.9\u00a0h', year: '11.9\u00a0years', distance: '5.2\u00a0AU — 778\u00a0million\u00a0km' } },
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
