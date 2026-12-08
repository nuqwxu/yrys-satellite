/**
 * ЖУРНАЛ СБОРКИ — лента «дата слева, запись справа» на вкладке «О проекте».
 *
 * Секция появляется на сайте, только когда записей три или больше. Пока массив пуст — её нет.
 *
 * Формат записи:
 *   date   — дата в виде ГГГГ-ММ-ДД;
 *   status — 'ok' (успех) или 'problem' (проблема);
 *   ru, en — заголовок и 1–3 предложения текста на двух языках.
 *
 * Пример (скопируйте внутрь массива BUILD_LOG и замените текст):
 *
 *   {
 *     date: '2026-12-20',
 *     status: 'problem',
 *     ru: { title: 'GPS не ловил спутники', text: 'В классе модуль молчал двадцать минут. Вынесли на улицу — координаты пришли за две минуты.' },
 *     en: { title: 'GPS found no satellites', text: 'Indoors the module stayed silent for twenty minutes. Outside we got a fix in two.' },
 *   },
 *
 * Новые записи добавляйте в конец: на сайте лента идёт от старых к новым.
 */
export interface LogItem {
  date: string;
  status: 'ok' | 'problem';
  ru: { title: string; text: string };
  en: { title: string; text: string };
}

/** Сколько записей нужно, чтобы секция появилась. */
export const LOG_MIN = 3;

export const BUILD_LOG: LogItem[] = [];
