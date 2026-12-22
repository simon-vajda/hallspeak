import { ChevronDown, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ACTUAL_SIZE, ZOOM_STEPS, type Zoom, zoomIn, zoomLabel, zoomOut } from '@/lib/print/zoom';

export function ZoomControls({
  zoom,
  scale,
  onZoom,
}: {
  zoom: Zoom;
  /** What the page is shown at now, which `whole` alone does not tell. */
  scale: number;
  onZoom: (zoom: Zoom) => void;
}) {
  const smaller = zoomOut(scale);
  const larger = zoomIn(scale);

  return (
    <fieldset className="flex shrink-0 items-center gap-1">
      <legend className="sr-only">Preview size</legend>
      <Button
        variant="ghost"
        size="icon-action"
        aria-label="Zoom out"
        disabled={smaller === null}
        focusableWhenDisabled
        onClick={() => smaller !== null && onZoom(smaller)}
        className="aria-disabled:opacity-50"
      >
        <Minus aria-hidden />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="action-sm" />}
          aria-label={`Zoom, ${zoomLabel(scale)}`}
          className="min-w-18 tabular-nums"
        >
          {zoomLabel(scale)}
          <ChevronDown aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="w-auto min-w-40">
          {ZOOM_STEPS.map((step) => (
            <DropdownMenuItem key={step} onClick={() => onZoom(step)} className="tabular-nums">
              {zoomLabel(step)}
              {step === ACTUAL_SIZE ? (
                <span className="ml-auto text-muted-foreground">Actual size</span>
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="icon-action"
        aria-label="Zoom in"
        disabled={larger === null}
        focusableWhenDisabled
        onClick={() => larger !== null && onZoom(larger)}
        className="aria-disabled:opacity-50"
      >
        <Plus aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="action-sm"
        aria-pressed={zoom === 'whole'}
        onClick={() => onZoom('whole')}
        className="aria-pressed:bg-background"
      >
        Whole page
      </Button>
    </fieldset>
  );
}
