import { useCallback, useEffect, useRef, useState } from 'react';
import { logError } from '@/lib/log';
import type { PrintJob, PrintOutput } from './pdf-engine';
import { createRenderQueue, type RenderQueue } from './render-queue';

const EDIT_DEBOUNCE_MS = 250;

let engine: Promise<(job: PrintJob) => Promise<PrintOutput>> | null = null;

/** Shared between visits, except that a failed load is forgotten so the next try loads again. */
function openEngine() {
  engine ??= import('./pdf-engine')
    .then(({ openPrintEngine }) => openPrintEngine())
    .catch((cause) => {
      engine = null;
      throw cause;
    });
  return engine;
}

/** `job` must keep its identity until something printed changes: each new one is a render. */
export function usePrintPdf(job: PrintJob) {
  const queue = useRef<RenderQueue<PrintJob, PrintOutput>>(null);
  const [output, setOutput] = useState<PrintOutput | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const created = createRenderQueue<PrintJob, PrintOutput>({
      debounceMs: EDIT_DEBOUNCE_MS,
      render: async (next) => (await openEngine())(next),
      onOutput: (next) => {
        setOutput(next);
        setFailed(false);
      },
      onFailure: (cause) => {
        logError('[print] could not make the PDF', cause);
        setFailed(true);
      },
    });
    queue.current = created;
    return () => {
      created.dispose();
      queue.current = null;
    };
  }, []);

  useEffect(() => {
    queue.current?.request(job);
  }, [job]);

  const retry = useCallback(() => {
    setFailed(false);
    queue.current?.retry();
  }, []);

  const current = useCallback(async () => {
    if (!queue.current) {
      throw new Error('The print queue is closed');
    }
    return queue.current.current();
  }, []);

  return { output, failed, retry, current };
}
