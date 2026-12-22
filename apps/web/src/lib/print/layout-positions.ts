export type LayoutPosition = {
  field: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/**
 * The only reader of the renderer's internal layout tree, which no public type describes.
 * Every node carrying an `id` is reported in points from the page's top left corner; a box is
 * relative to its parent, so the offsets add up on the way down. A tree of any other shape
 * yields nothing rather than throwing: the PDF is still good without its click targets.
 */
export function readLayoutPositions(layout: unknown): LayoutPosition[] {
  const positions: LayoutPosition[] = [];

  function visit(value: unknown, parentX: number, parentY: number) {
    const node = record(value);
    if (!node) {
      return;
    }
    const box = record(node.box);
    const left = typeof box?.left === 'number' ? box.left : 0;
    const top = typeof box?.top === 'number' ? box.top : 0;
    const x = parentX + left;
    const y = parentY + top;

    const field = record(node.props)?.id;
    if (
      typeof field === 'string' &&
      typeof box?.left === 'number' &&
      typeof box.top === 'number' &&
      typeof box.width === 'number' &&
      typeof box.height === 'number'
    ) {
      positions.push({ field, x, y, width: box.width, height: box.height });
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        visit(child, x, y);
      }
    }
  }

  visit(layout, 0, 0);
  return positions;
}
