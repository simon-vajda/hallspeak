import { Check, Download, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type DownloadState = 'idle' | 'making' | 'done';

export function DownloadButton({
  state,
  onDownload,
  onPrint,
  note,
}: {
  state: DownloadState;
  onDownload: () => void;
  onPrint: () => void;
  note: string;
}) {
  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2">
        <Button
          size="pill"
          className="gap-2 px-3"
          disabled={state === 'making'}
          focusableWhenDisabled
          onClick={onDownload}
        >
          {state === 'idle' && (
            <>
              <Download className="size-4.5" />
              Download PDF
            </>
          )}
          {state === 'making' && (
            <>
              <Loader2 className="size-4.5 animate-spin motion-reduce:animate-none" />
              Making the PDF…
            </>
          )}
          {state === 'done' && (
            <>
              <Check className="size-4.5" />
              PDF downloaded
            </>
          )}
        </Button>
        <Button
          size="pill"
          variant="outline"
          className="gap-2 px-3"
          disabled={state === 'making'}
          focusableWhenDisabled
          onClick={onPrint}
        >
          <Printer className="size-4.5" />
          Print
        </Button>
      </div>
      <p className="mt-2.5 text-center text-meta text-muted-foreground">{note}</p>
    </>
  );
}
