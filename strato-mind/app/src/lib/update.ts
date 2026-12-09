import { Capacitor } from '@capacitor/core';

declare const __APP_BUILD__: number;
/** Номер сборки этого APK (0 — веб-версия или локальная сборка) */
export const APP_BUILD: number = typeof __APP_BUILD__ === 'number' ? __APP_BUILD__ : 0;

const RELEASE_API = 'https://api.github.com/repos/nuqwxu/yrys-satellite/releases/tags/strato-mind-android';
export const RELEASE_PAGE = 'https://github.com/nuqwxu/yrys-satellite/releases/tag/strato-mind-android';

export interface UpdateInfo { build: number; url: string }

/** Проверка обновления — только в установленном Android-приложении (веб-версия обновляется сама). */
export const canCheckUpdates = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android' && APP_BUILD > 0;

export function parseRelease(json: unknown): UpdateInfo | null {
  const r = json as { body?: string; assets?: { name: string; browser_download_url: string }[] };
  const m = /build:\s*(\d+)/.exec(r?.body ?? '');
  const apk = r?.assets?.find((a) => a.name.endsWith('.apk'));
  return m && apk ? { build: Number(m[1]), url: apk.browser_download_url } : null;
}

/** Есть ли сборка новее текущей. Без интернета или при ошибке — null (молча, это не сбой). */
export async function checkUpdate(): Promise<UpdateInfo | null> {
  if (!canCheckUpdates()) return null;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(RELEASE_API, { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json' } });
    clearTimeout(timer);
    if (!res.ok) return null;
    const info = parseRelease(await res.json());
    return info && info.build > APP_BUILD ? info : null;
  } catch {
    return null;
  }
}
