import { Check, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type DownloadState = 'idle' | 'making' | 'done';

export function DownloadButton({
  state,
  onDownload,
  note,
}: {
  state: DownloadState;
  onDownload: () => void;
  note: string;
}) {
  return (
    <>
      <Button
        size="pill"
        className="w-full gap-2"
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
      <p className="mt-2.5 text-center text-meta text-muted-foreground">{note}</p>
    </>
  );
}
