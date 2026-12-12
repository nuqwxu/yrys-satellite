import { use, useEffect, useState, type ComponentType, type JSX } from 'react';

/**
 * Ленивая загрузка с предзагрузкой — замена React.lazy для вкладок и тяжёлых блоков.
 *
 * Зачем: React.lazy при первом показе всегда «приостанавливается», даже если код уже загружен,
 * а React показывает приостановленное содержимое не раньше чем через ~300 мс. Из-за этого каждый переход
 * между страницами замирал на треть секунды. Здесь у промиса помечается status = 'fulfilled',
 * и хук use() отдаёт загруженный компонент сразу, без паузы.
 */
type Tracked<T> = Promise<T> & { status?: 'pending' | 'fulfilled' | 'rejected'; value?: T; reason?: unknown };

export function lazyPage<P extends object>(load: () => Promise<ComponentType<P>>) {
  let p: Tracked<ComponentType<P>> | null = null;
  const preload = (): Tracked<ComponentType<P>> => {
    if (!p) {
      const tp: Tracked<ComponentType<P>> = load();
      tp.status = 'pending';
      tp.then(
        (v) => { tp.status = 'fulfilled'; tp.value = v; },
        (e) => { tp.status = 'rejected'; tp.reason = e; p = null; /* при ошибке сети следующий заход попробует снова */ },
      );
      p = tp;
    }
    return p;
  };
  function Page(props: P): JSX.Element {
    const C = use(preload() as Promise<ComponentType<P>>);
    return <C {...props} />;
  }
  return Object.assign(Page, { preload });
}

/* ——— «после перехода»: тяжёлые блоки (3D, карта, графики) монтируются, когда анимация смены страницы закончилась ——— */
let transition: Promise<unknown> | null = null;

/** App сообщает, что идёт переход между страницами (finished — когда планеты поменялись местами). */
export function setTransition(finished: Promise<unknown>) {
  const mine = finished.catch(() => {}).then(() => { if (transition === mine) transition = null; });
  transition = mine;
}

/** true, когда переход закончился (или его не было). Пока false — на месте блока остаётся заготовка. */
export function useAfterTransition(): boolean {
  const [ready, setReady] = useState(() => transition === null);
  useEffect(() => {
    if (ready || !transition) { setReady(true); return; }
    let alive = true;
    transition.then(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [ready]);
  return ready;
}
