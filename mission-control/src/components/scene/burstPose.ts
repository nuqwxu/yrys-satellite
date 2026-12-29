import { span } from '../../lib/useScrollScene';

/** Разрыв идёт по часам, а не по прокрутке: хлопок нельзя листать по кадру. Показан примерно вдвое медленнее, чем в жизни. */
export const BURST_DURATION_MS = 3000;
/** Доля прокрутки «Подъёма», на которой оболочка достигает предела. */
export const ASCENT_BURST_START = .82;

/** Доля времени спуска: пока оболочка рвётся, YRYS ещё на вершине. */
export const fallTime = (b: number) => Math.max(0, (Math.min(1, b) - .2) / .8) ** 1.5;

export function burstPose(b: number) {
  const t = Math.min(1, Math.max(0, b));
  const release = span(.05, .22, t);
  const fill = span(.30, .72, t);
  const calm = 1 - span(.48, 1, t);
  return {
    t, release, fill,
    drop: -1.3 * span(.07, .38, t) * (1 - span(.4, .9, t)),
    swing: .32 * Math.sin(t * 19) * release * calm,
    slack: release * (1 - fill),
    open: .12 + .88 * fill,
    frame: span(.30, .95, t),
  };
}

/** Отсчёт пульта хранит только фазу и отметку реального времени начала разрыва. */
export function flightBurst(previous: { phase: string; started?: number }, phase: string, now: number, still: boolean) {
  const started = still || phase !== 'descent' ? undefined
    : previous.phase === 'ascent' ? now : previous.started;
  return {
    phase,
    started,
    b: started === undefined ? undefined : Math.min(1, Math.max(0, (now - started) / BURST_DURATION_MS)),
  };
}
