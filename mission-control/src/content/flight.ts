import type { Lang } from '../i18n';

/** Тексты новой раскладки «Полёта»: профиль атмосферы и подписи к главному графику. */
export const FLIGHT_TEXT: Record<Lang, {
  profile: string; profileLead: string; measured: string; outside: string; isa: string; wait: string; read: string;
  height: string; tropo: string; burst: string; other: string; more: string;
}> = {
  ru: {
    profile: 'Профиль атмосферы',
    profileLead: 'Ради этого графика мы и летим: как температура меняется с высотой.',
    measured: 'показания датчика на подъёме',
    outside: 'холоднее −40\u00a0°C: вне паспорта BME280',
    isa: 'стандартная атмосфера ISA',
    wait: 'Точки появятся, когда аэростат наберёт высоту.',
    read: 'Температура по высоте. Стрелки вверх и вниз показывают замеры.',
    height: 'Высота во время полёта',
    tropo: 'тропопауза',
    burst: 'разрыв',
    other: 'Другие датчики',
    more: 'Остальные показания',
  },
  en: {
    profile: 'Atmosphere profile',
    profileLead: 'This is the chart we fly for: how temperature changes with altitude.',
    measured: 'sensor readings during ascent',
    outside: 'colder than −40\u00a0°C: outside the BME280 datasheet',
    isa: 'ISA standard atmosphere',
    wait: 'Points will appear as the balloon climbs.',
    read: 'Temperature by altitude. Up and down arrows step through the readings.',
    height: 'Altitude during the flight',
    tropo: 'tropopause',
    burst: 'burst',
    other: 'Other sensors',
    more: 'Other readings',
  },
};
