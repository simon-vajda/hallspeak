const POINTS_PER_PIXEL = 0.75;

/** A4 in points, as the renderer sizes it. */
export const A4 = { short: 595.28, long: 841.89 } as const;

/** Templates are laid out in CSS pixels; a PDF is measured in points. */
export function px(pixels: number): number {
  return pixels * POINTS_PER_PIXEL;
}

export function toPixels(points: number): number {
  return points / POINTS_PER_PIXEL;
}
