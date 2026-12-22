import { pdf } from '@react-pdf/renderer';
import { PrintDocument } from '@/components/print/print-document';
import { type FittedPage, fitPage } from './fit';
import { printFontUrl } from './font-urls';
import { loadPrintFonts, registerPrintFonts } from './fonts';
import type { LayoutPosition } from './layout-positions';
import { createPrintMetrics } from './measure';
import type { PrintTemplate, PrintTexts } from './texts';

export type PrintJob = {
  template: PrintTemplate;
  texts: PrintTexts;
  /** The event's own name, which titles the file whatever the page is made to say. */
  title: string;
  url: string;
  pin: string;
  address: string;
};

export type PrintOutput = {
  template: PrintTemplate;
  blob: Blob;
  fitted: FittedPage;
  positions: LayoutPosition[];
};

/**
 * Import this module dynamically: it brings the PDF library, its fonts and the images, which no
 * other screen has a use for.
 */
export async function openPrintEngine(): Promise<(job: PrintJob) => Promise<PrintOutput>> {
  registerPrintFonts(printFontUrl);
  await loadPrintFonts();
  const metrics = createPrintMetrics();

  return async ({ template, texts, title, url, pin, address }) => {
    const fitted = fitPage(template, texts, address, metrics);
    let positions: LayoutPosition[] = [];
    const blob = await pdf(
      <PrintDocument
        template={template}
        title={title}
        fitted={fitted}
        url={url}
        pin={pin}
        address={address}
        onPositions={(found) => {
          positions = found;
        }}
      />,
    ).toBlob();
    return { template, blob, fitted, positions };
  };
}
