import { createContext } from 'react';

export interface RepaintSource<T> {
  read: () => T;
  subscribe: (paint: () => void) => () => void;
}

export function repaintSource<T>(initial: T) {
  let frame = initial;
  const listeners = new Set<() => void>();
  return {
    read: () => frame,
    subscribe(paint: () => void) {
      listeners.add(paint);
      return () => { listeners.delete(paint); };
    },
    paint(next: T) {
      frame = next;
      for (const listener of listeners) listener();
    },
  };
}

export interface BalloonFrame {
  altKm: number;
  diameterM: number;
  burst: boolean;
  burstAt?: number;
  /** 0 — вся связка, 1 — оболочка крупно. */
  closeUp?: number;
}

export const PosterMotion = createContext<RepaintSource<BalloonFrame> | undefined>(undefined);
