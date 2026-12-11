/**
 * Как устроена навигация сайта.
 *
 * В шапке только три ссылки: «О проекте», «Полёт» и «Модели». Всё остальное, что связано с полётом
 * (системы, настройки, отчёт, история, приёмник), открывается изнутри «Полёта» — с экрана «Разделы полёта».
 */
export const TABS = ['about', 'flight', 'systems', 'settings', 'models', 'report', 'history', 'live'] as const;
export type Tab = (typeof TABS)[number];

/** Ссылки в шапке. */
export const NAV: Tab[] = ['about', 'flight', 'models'];

/** Раздел «Полёт» и всё, что открывается изнутри него, — в порядке кнопки «Следующий раздел». */
export const FLIGHT_GROUP: Tab[] = ['flight', 'settings', 'systems', 'live', 'report', 'history'];

/** Фильтр на экране «Разделы полёта»: когда этот раздел нужен. */
export type When = 'before' | 'during' | 'after';
export const SECTION_WHEN: Partial<Record<Tab, When>> = {
  settings: 'before',
  flight: 'during',
  systems: 'during',
  live: 'during',
  report: 'after',
  history: 'after',
};

/** К какой ссылке шапки относится вкладка: всё из группы «Полёт» подсвечивает «Полёт». */
export const navOf = (tab: Tab): Tab => (FLIGHT_GROUP.includes(tab) ? 'flight' : tab);

/** Выпадающее меню у «Полёта» в шапке (и раскрывающийся список в меню телефона): разделы по этапам полёта. */
export const FLIGHT_MENU: { when: When; tabs: Tab[] }[] = [
  { when: 'before', tabs: ['settings'] },
  { when: 'during', tabs: ['flight', 'systems', 'live'] },
  { when: 'after', tabs: ['report', 'history'] },
];
