import type { LayoutPosition } from '@/lib/print/layout-positions';
import { FIELD_LABELS, type PrintField } from '@/lib/print/texts';
import { cn } from '@/lib/utils';

function isPrintField(field: string): field is PrintField {
  return Object.hasOwn(FIELD_LABELS, field);
}

/** Lies over the drawn page; every text on it is a button that opens its field. */
export function PageTargets({
  positions,
  page,
  active,
  onPick,
}: {
  positions: LayoutPosition[];
  /** In points, like the positions. */
  page: { width: number; height: number };
  active: PrintField | null;
  onPick: (field: PrintField) => void;
}) {
  const seen = new Set<string>();

  return positions.map(({ field, x, y, width, height }) => {
    if (!isPrintField(field)) {
      return null;
    }
    // A sheet of cards repeats every text. One of each is enough for a keyboard.
    const repeated = seen.has(field);
    seen.add(field);
    return (
      <button
        key={`${field} ${x} ${y}`}
        type="button"
        aria-label={`Edit: ${FIELD_LABELS[field]}`}
        aria-hidden={repeated || undefined}
        tabIndex={repeated ? -1 : undefined}
        data-active={field === active || undefined}
        onClick={() => onPick(field)}
        className={cn(
          'absolute cursor-pointer rounded-xs outline-offset-3 outline-primary hover:outline-2 hover:outline-dashed focus-visible:outline-3 focus-visible:outline-solid',
          field === active && 'outline-3 outline-solid hover:outline-3 hover:outline-solid',
        )}
        style={{
          left: `${(x / page.width) * 100}%`,
          top: `${(y / page.height) * 100}%`,
          width: `${(width / page.width) * 100}%`,
          height: `${(height / page.height) * 100}%`,
        }}
      />
    );
  });
}
