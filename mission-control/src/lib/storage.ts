/** Безопасный доступ к localStorage: в приватном режиме и в iframe он может бросать исключения. */
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* хранилище недоступно — настройка просто не сохранится */
  }
}
