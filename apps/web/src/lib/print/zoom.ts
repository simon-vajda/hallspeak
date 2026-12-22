/** `whole` follows the room there is; a number is a share of the printed size. */
export type Zoom = 'whole' | number;

export const ACTUAL_SIZE = 1;

export const ZOOM_STEPS = [0.25, 0.5, 0.75, ACTUAL_SIZE, 1.25, 1.5, 2, 3] as const;

/** Closer than this to a step prints as the same percentage, so it counts as being on it. */
const SAME = 0.005;

export function zoomIn(scale: number): number | null {
  return ZOOM_STEPS.find((step) => step > scale + SAME) ?? null;
}

export function zoomOut(scale: number): number | null {
  return ZOOM_STEPS.findLast((step) => step < scale - SAME) ?? null;
}

export function zoomLabel(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}
