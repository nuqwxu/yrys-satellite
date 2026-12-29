import type { Lang } from '../i18n';

/** Тексты обложки: место старта на карте Казахстана и подпись к снимку Земли. Числа подставляет симулятор. */
export const EARTH_TEXT: Record<Lang, { place: string; abroad: string; astana: string; other: string; text: string; credit: string; map: string }> = {
  ru: {
    place: 'Старт из Казахстана',
    abroad: 'Старт из другой точки',
    astana: 'Астана',
    other: 'Точка старта',
    text: 'В симуляторе аэростат стартует здесь. По расчёту ветер отнесёт его на {drift}\u00a0км от этой точки.',
    credit: 'Поверхность: снимок NASA Blue Marble. Граница: Natural Earth. Облака нарисованы.',
    map: 'Земля из космоса, приближение к Казахстану. Отмечена точка старта в симуляторе.',
  },
  en: {
    place: 'Launching from Kazakhstan',
    abroad: 'Launching from elsewhere',
    astana: 'Astana',
    other: 'Launch point',
    text: 'In the simulator the balloon launches here. By our calculation the wind carries it {drift}\u00a0km away.',
    credit: 'Surface: NASA Blue Marble image. Border: Natural Earth. Clouds are drawn.',
    map: 'Earth from space, closing in on Kazakhstan. The simulator launch point is marked.',
  },
};
