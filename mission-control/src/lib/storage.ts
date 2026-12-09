/** Безопасный доступ к localStorage: в приватном режиме и в iframe он может бросать исключения. */
export function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** false — хранилище недоступно или переполнено, значение не сохранилось. */
export function writeStored(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
