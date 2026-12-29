export const BALLOON_MAX_M = 7.86;
export const POSTER_DIAMETER_M = 6.02;
export const BALLOON_BASE_Y = 5.6;
export const CHUTE_Y = 3.4;
export const CONFLUENCE_Y = 1.55;

/** Условный масштаб связки совпадает в SVG и 3D. */
export function balloonRadius(diameterM: number) {
  return 0.95 + 2.35 * Math.min(1, Math.max(0, diameterM / BALLOON_MAX_M));
}

export const TRAIN_HEIGHT = (BALLOON_BASE_Y + balloonRadius(BALLOON_MAX_M) * 2.32) / 0.84;

/**
 * Что видно в кадре: высота и верхняя граница в единицах сцены. Обычно — вся связка,
 * closeUp = 1 — крупно одна оболочка, descent = 1 — парашют с кубом. Общая для 3D, SVG и размерной линии.
 */
export function stageView(radius: number, closeUp: number, descent: number, aspect = 1) {
  const height = TRAIN_HEIGHT + (9 - TRAIN_HEIGHT) * descent;
  const top = height * (.88 - .10 * descent);
  const near = Math.min(height, Math.max(2 * radius / .62, 2 * radius / (.84 * aspect)));
  const nearTop = BALLOON_BASE_Y + radius * 1.32 + near / 2;
  return { height: height + (near - height) * closeUp, top: top + (nearTop - top) * closeUp };
}
