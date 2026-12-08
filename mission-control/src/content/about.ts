/**
 * Содержимое вкладки «О проекте», которое команда заполняет сама.
 *
 * TEAM   — впишите имена участников (поле name). Пока name пустое, на сайте показана заглушка.
 * PHOTOS — файлы лежат в public/photos/. Замените их своими фотографиями с теми же именами
 *          (JPEG, соотношение сторон 4:3, от 1200×900). Подписи — в src/i18n.ts, ключи about.photo.*.
 */
import type { Key } from '../i18n';

export const TEAM: { name: string; role: Key }[] = [
  { name: '', role: 'about.team.r1' },
  { name: '', role: 'about.team.r2' },
  { name: '', role: 'about.team.r3' },
  { name: '', role: 'about.team.r4' },
];

export const PHOTOS: { file: string; caption: Key }[] = [
  { file: 'assembly.jpg', caption: 'about.photo.assembly' },
  { file: 'electronics.jpg', caption: 'about.photo.electronics' },
  { file: 'team.jpg', caption: 'about.photo.team' },
  { file: 'launch.jpg', caption: 'about.photo.launch' },
];
