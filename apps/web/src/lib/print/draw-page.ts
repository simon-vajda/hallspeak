import { GlobalWorkerOptions, getDocument, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/** iOS Safari refuses a canvas above 16.7 million pixels and draws nothing. */
const MAX_PIXELS = 12_000_000;

let worker: PDFWorker | null = null;

/**
 * Draws the file's page off screen, `width` device pixels wide or as near as the limit allows.
 * Import this module dynamically: it brings the PDF viewer library.
 */
export async function drawPage(
  blob: Blob,
  width: number,
  signal: AbortSignal,
): Promise<HTMLCanvasElement | null> {
  const data = new Uint8Array(await blob.arrayBuffer());
  if (signal.aborted) {
    return null;
  }
  worker ??= new PDFWorker();
  const loading = getDocument({ data, worker });
  try {
    const page = await (await loading.promise).getPage(1);
    if (signal.aborted) {
      return null;
    }
    const natural = page.getViewport({ scale: 1 });
    const scale = Math.min(
      width / natural.width,
      Math.sqrt(MAX_PIXELS / (natural.width * natural.height)),
    );
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);

    const drawing = page.render({ canvas, viewport });
    const cancel = () => drawing.cancel();
    signal.addEventListener('abort', cancel);
    try {
      await drawing.promise;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    return canvas;
  } catch (cause) {
    if (signal.aborted) {
      return null;
    }
    throw cause;
  } finally {
    void loading.destroy();
  }
}
