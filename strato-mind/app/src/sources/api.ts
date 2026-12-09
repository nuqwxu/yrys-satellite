import { Capacitor } from '@capacitor/core';
import { useStore } from '../store/store';

export const isNative = () => Capacitor.isNativePlatform();

/** Адрес сервера наземной станции. Пусто — берём адрес, откуда открыто приложение (порт 8000). */
export function serverBase(): string {
  const u = useStore.getState().settings.serverUrl.trim().replace(/\/+$/, '');
  if (u) return /^https?:\/\//.test(u) ? u : `http://${u}`;
  if (isNative() || typeof location === 'undefined') return '';
  if (!/^https?:$/.test(location.protocol) || location.hostname.endsWith('github.io')) return '';
  if (location.port === '8000') return location.origin;
  return `${location.protocol}//${location.hostname || 'localhost'}:8000`;
}

/** HTTPS-страница не может обращаться к http/ws серверу в локальной сети (mixed content). */
export function mixedContentBlocked(base = serverBase()): boolean {
  return !isNative() && typeof location !== 'undefined' && location.protocol === 'https:' && base.startsWith('http:');
}

export const wsUrl = (base: string) => base.replace(/^http/, 'ws') + '/ws';

export class ApiError extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
}

export async function api<T>(path: string, init?: RequestInit & { timeout?: number }): Promise<T> {
  const base = serverBase();
  if (!base) throw new ApiError('server address not set');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), init?.timeout ?? 6000);
  try {
    const r = await fetch(base + path, {
      ...init,
      signal: ctl.signal,
      headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
    });
    if (!r.ok) {
      let msg = `${r.status}`;
      try { const j = await r.json(); msg = typeof j.detail === 'string' ? j.detail : j.detail?.message ?? JSON.stringify(j.detail); } catch { /* не JSON */ }
      throw new ApiError(msg, r.status);
    }
    const ct = r.headers.get('content-type') ?? '';
    return (ct.includes('json') ? r.json() : r.text()) as Promise<T>;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError((e as Error).name === 'AbortError' ? 'timeout' : 'server unreachable');
  } finally {
    clearTimeout(timer);
  }
}
