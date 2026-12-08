import type { Key } from '../i18n';

/**
 * Перевод технических значений на человеческий язык.
 * Каждая функция возвращает ключ фразы из i18n; пороги подобраны под нашу радиолинию и аккумулятор.
 */

/** Сила сигнала на приёмнике, дБм → «слышим слабо, но уверенно». */
export function rssiPhrase(rssi: number, linkOk: boolean): Key {
  if (!linkOk) return 'plain.rssi.none';
  if (rssi > -80) return 'plain.rssi.loud';
  if (rssi > -105) return 'plain.rssi.ok';
  return 'plain.rssi.weak';
}

/** Запас до порога слышимости, дБ → «связи хватит с большим запасом». */
export function marginPhrase(db: number): Key {
  if (db > 20) return 'plain.margin.big';
  if (db > 6) return 'plain.margin.some';
  if (db > 0) return 'plain.margin.thin';
  return 'plain.margin.none';
}

/** Доля ёмкости, доступная при текущей температуре (0…1) → «мороз пока не страшен». */
export function coldPhrase(factor: number): Key {
  if (factor >= 0.95) return 'plain.cold.fine';
  if (factor >= 0.8) return 'plain.cold.some';
  return 'plain.cold.hard';
}
