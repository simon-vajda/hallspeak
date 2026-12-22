import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PageTargets } from '@/components/print/page-targets';
import { ZoomControls } from '@/components/print/zoom-controls';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { logError } from '@/lib/log';
import type { PrintOutput } from '@/lib/print/pdf-engine';
import type { PrintField, PrintTemplate } from '@/lib/print/texts';
import { A4, toPixels } from '@/lib/print/units';
import type { Zoom } from '@/lib/print/zoom';

const MIDDLE = { x: 0.5, y: 0.5 };

function pageSize(template: PrintTemplate) {
  return template === 'sign'
    ? { width: A4.long, height: A4.short }
    : { width: A4.short, height: A4.long };
}

/** Shows the generated file itself. The last page stays up until the next one is drawn. */
export function PdfPreview({
  output,
  template,
  failed,
  onRetry,
  active,
  onPick,
}: {
  output: PrintOutput | null;
  /** Gives the page its shape until the first file arrives. */
  template: PrintTemplate;
  failed: boolean;
  onRetry: () => void;
  active: PrintField | null;
  onPick: (field: PrintField) => void;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [drawn, setDrawn] = useState<PrintOutput | null>(null);
  const [drawFailed, setDrawFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState<Zoom>('whole');
  const middle = useRef(MIDDLE);

  const page = pageSize(drawn?.template ?? template);
  const next = pageSize(output?.template ?? template);
  const scaleFor = ({ width, height }: typeof page) =>
    zoom === 'whole'
      ? Math.min(room.width / toPixels(width), room.height / toPixels(height))
      : zoom;
  const width = toPixels(page.width) * scaleFor(page);
  const drawWidth = Math.round(toPixels(next.width) * scaleFor(next) * window.devicePixelRatio);

  useEffect(() => {
    const element = pane.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        const { width: w, height: h } = entry.contentRect;
        setRoom({ width: Math.floor(w), height: Math.floor(h) });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is what draws again
  useEffect(() => {
    if (!output || drawWidth <= 0) {
      return;
    }
    const abort = new AbortController();
    import('@/lib/print/draw-page')
      .then(({ drawPage }) => drawPage(output.blob, drawWidth, abort.signal))
      .then((source) => {
        const target = canvas.current;
        if (!source || !target || abort.signal.aborted) {
          return;
        }
        target.width = source.width;
        target.height = source.height;
        target.getContext('2d')?.drawImage(source, 0, 0);
        setDrawn(output);
        setDrawFailed(false);
      })
      .catch((cause) => {
        if (!abort.signal.aborted) {
          logError('[print] could not draw the preview', cause);
          setDrawFailed(true);
        }
      });
    return () => abort.abort();
  }, [output, drawWidth, attempt]);

  // Zooming keeps what was in the middle of the view there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `width` is what moves it
  useLayoutEffect(() => {
    const element = pane.current;
    if (element) {
      element.scrollLeft = middle.current.x * element.scrollWidth - element.clientWidth / 2;
      element.scrollTop = middle.current.y * element.scrollHeight - element.clientHeight / 2;
    }
  }, [width]);

  // Scrolls the preview alone: `scrollIntoView` would move the window and the texts too.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the target moves with all of these
  useEffect(() => {
    const element = pane.current;
    const target = element?.querySelector('[data-active]');
    if (!element || !target) {
      return;
    }
    const at = target.getBoundingClientRect();
    const view = element.getBoundingClientRect();
    element.scrollBy({
      top: at.top + at.height / 2 - (view.top + view.height / 2),
      left: at.left + at.width / 2 - (view.left + view.width / 2),
    });
  }, [active, drawn, width]);

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-4 pt-2.5 pr-2.5 pl-4 lg:px-5.5 lg:pt-3.5">
        <p className="text-note text-muted-foreground">
          <span className="lg:hidden">Tap a text to edit it.</span>
          <span className="hidden lg:inline">Click a text on the page to edit it.</span>
        </p>
        <ZoomControls zoom={zoom} scale={scaleFor(page)} onZoom={setZoom} />
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={pane}
          onScroll={({ currentTarget: at }) => {
            middle.current = {
              x: (at.scrollLeft + at.clientWidth / 2) / at.scrollWidth,
              y: (at.scrollTop + at.clientHeight / 2) / at.scrollHeight,
            };
          }}
          className="absolute inset-0 flex overflow-auto p-4 lg:p-5.5"
        >
          <div
            className="relative m-auto shrink-0 bg-card ring-1 ring-border"
            style={{ width, aspectRatio: `${page.width} / ${page.height}` }}
          >
            {/* Decorative: the texts on it are the buttons below, and the fields hold them in full. */}
            <canvas ref={canvas} aria-hidden className="block size-full" />
            {drawn ? (
              <PageTargets
                positions={drawn.positions}
                page={page}
                active={active}
                onPick={onPick}
              />
            ) : (
              <Skeleton className="absolute inset-0 rounded-none" />
            )}
          </div>
        </div>

        {failed || drawFailed ? (
          <div
            role="alert"
            className="absolute inset-x-4 top-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-border bg-popover px-5 py-4 text-popover-foreground shadow-md lg:inset-x-5.5"
          >
            <p className="text-sm">
              {failed
                ? 'The PDF could not be made. Your texts are kept.'
                : 'The preview could not be shown. The download still works.'}
            </p>
            <Button
              variant="outline"
              size="action"
              onClick={() => {
                if (failed) {
                  onRetry();
                }
                setDrawFailed(false);
                setAttempt((count) => count + 1);
              }}
            >
              Try again
            </Button>
          </div>
        ) : null}
      </div>
    </>
  );
}
