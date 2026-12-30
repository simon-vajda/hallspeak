import { AI_VOICE_LABEL } from '@hallspeak/client-core/channel';
import type { components } from '@hallspeak/contract/openapi';
import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AdminHeader } from '@/components/admin/admin-header';
import { DownloadButton, type DownloadState } from '@/components/print/download-button';
import { LanguagesField } from '@/components/print/languages-field';
import { PdfPreview } from '@/components/print/pdf-preview';
import { TemplatePicker } from '@/components/print/template-picker';
import { TextField } from '@/components/print/text-field';
import { Button, buttonVariants } from '@/components/ui/button';
import { formatPin } from '@/lib/format';
import { listenerEventUrl } from '@/lib/listener-url';
import { logError } from '@/lib/log';
import { isHandheldBrowser } from '@/lib/phone-browser';
import {
  addressHint,
  cutNote,
  fieldWarnings,
  languagesHint,
  MARK_HINT,
  markWarning,
  TEMPLATE_COPY,
} from '@/lib/print/editor-copy';
import type { PrintSearch } from '@/lib/print/editor-search';
import { countCuts } from '@/lib/print/fit';
import { editableFields, type PrintField, type PrintTemplate } from '@/lib/print/texts';
import { A4 } from '@/lib/print/units';
import { usePrintPdf } from '@/lib/print/use-print-pdf';
import { usePrintTexts } from '@/lib/print/use-print-texts';
import { printBlob } from '@/lib/print-blob';
import { printSheet, removePrintSheet } from '@/lib/print-sheet';
import { saveBlob } from '@/lib/save-blob';
import { cn } from '@/lib/utils';

type AdminEventDetail = components['schemas']['AdminEventDetail'];

const DOWNLOADED_FOR_MS = 2_500;
const PRINT_DOTS_PER_POINT = 300 / 72;

const BACK_BUTTON =
  'grid size-touch cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2';

function focusField(panel: HTMLElement | null, field: PrintField) {
  panel
    ?.querySelector<HTMLElement>(`[data-field="${field}"] :is(textarea, input, [data-add])`)
    ?.focus();
}

/** Texts beside the page from `lg`; below it they are two steps, and `step` says which shows. */
export function PrintEditor({
  event,
  template,
  step = 'texts',
  onTemplate,
  onPreview,
  onTexts,
}: {
  event: AdminEventDetail;
  template: PrintTemplate;
  step?: PrintSearch['step'] | 'texts';
  onTemplate: (template: PrintTemplate) => void;
  onPreview: () => void;
  onTexts: () => void;
}) {
  const { texts, edit, putBack, isChanged } = usePrintTexts(event);
  const [active, setActive] = useState<PrintField | null>(null);
  const [download, setDownload] = useState<DownloadState>('idle');

  const { host, origin } = window.location;
  const job = useMemo(
    () => ({
      template,
      texts,
      title: event.name,
      url: listenerEventUrl(origin, event.pin),
      // Unbreakable, so the two halves of the number stay on one line.
      pin: formatPin(event.pin).replace(' ', '\u00a0'),
      address: host,
    }),
    [template, texts, event.name, event.pin, origin, host],
  );
  const { output, failed, retry, current } = usePrintPdf(job);
  const fitted = output?.template === template ? output.fitted : null;
  const note = fitted ? cutNote(countCuts(fitted)) : null;

  const panel = useRef<HTMLDivElement>(null);
  const scrolledTo = useRef(0);
  const focusOnReturn = useRef<PrintField | null>(null);

  // A hidden element has no scroll position, so the texts lose theirs behind the preview.
  useLayoutEffect(() => {
    if (step !== 'texts' || !panel.current) {
      return;
    }
    panel.current.scrollTop = scrolledTo.current;
    if (focusOnReturn.current) {
      focusField(panel.current, focusOnReturn.current);
      focusOnReturn.current = null;
    }
  }, [step]);

  useEffect(() => {
    if (download !== 'done') {
      return;
    }
    const timer = setTimeout(() => setDownload('idle'), DOWNLOADED_FOR_MS);
    return () => clearTimeout(timer);
  }, [download]);

  useEffect(() => removePrintSheet, []);

  function pick(field: PrintField) {
    if (step === 'texts') {
      focusField(panel.current, field);
      return;
    }
    focusOnReturn.current = field;
    onTexts();
  }

  function saveFile(made: { blob: Blob; template: PrintTemplate }) {
    saveBlob(made.blob, `hallspeak-${event.pin}-${made.template}.pdf`);
    setDownload('done');
  }

  async function save() {
    setDownload('making');
    try {
      saveFile(await current());
    } catch {
      // The preview already says what went wrong and offers another try.
      setDownload('idle');
    }
  }

  async function print() {
    try {
      const made = await current();
      try {
        // Phones and tablets cannot print a PDF from inside a page, so they print its picture.
        if (isHandheldBrowser(navigator.userAgent, navigator.maxTouchPoints)) {
          const { drawPage } = await import('@/lib/print/draw-page');
          const width = made.template === 'sign' ? A4.long : A4.short;
          const page = await drawPage(
            made.blob,
            Math.round(width * PRINT_DOTS_PER_POINT),
            new AbortController().signal,
          );
          if (!page) {
            throw new Error('The page could not be drawn');
          }
          await printSheet(page);
        } else {
          await printBlob(made.blob);
        }
      } catch (cause) {
        logError('[print] could not open the print dialog', cause);
        saveFile(made);
      }
    } catch {
      // The preview already says what went wrong and offers another try.
    }
  }

  const downloadButton = (
    <DownloadButton
      state={download}
      onDownload={save}
      onPrint={print}
      note={TEMPLATE_COPY[template].note}
    />
  );

  return (
    <div className="flex h-dvh flex-col dark:scheme-dark">
      <AdminHeader className="hidden shrink-0 lg:block" innerClassName="py-3" />
      <header className="flex h-header shrink-0 items-center gap-1 border-b border-border pr-4 pl-2 lg:hidden">
        {step === 'texts' ? (
          <Link
            to="/admin/events/$id"
            params={{ id: event.id }}
            aria-label="Back to the event"
            className={BACK_BUTTON}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </Link>
        ) : (
          <button
            type="button"
            onClick={onTexts}
            aria-label="Back to the texts"
            className={BACK_BUTTON}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
        )}
        <h1 className="text-section">{step === 'texts' ? 'Print for the venue' : 'Preview'}</h1>
      </header>

      <main className="flex min-h-0 flex-1">
        <section
          aria-label="Texts"
          className={cn(
            'min-h-0 min-w-0 flex-1 flex-col lg:flex lg:w-105 lg:flex-none lg:border-r lg:border-border',
            step === 'texts' ? 'flex' : 'hidden',
          )}
        >
          <div className="hidden shrink-0 border-b border-border px-gutter py-3 lg:block">
            <Link
              to="/admin/events/$id"
              params={{ id: event.id }}
              className={buttonVariants({ variant: 'outline', size: 'action' })}
            >
              <ChevronLeft aria-hidden />
              Back to the event
            </Link>
          </div>
          <div
            ref={panel}
            onScroll={(scroll) => {
              scrolledTo.current = scroll.currentTarget.scrollTop;
            }}
            className="min-h-0 flex-1 overflow-y-auto px-4 pt-4.5 pb-5.5 lg:px-gutter lg:pt-5.5 lg:pb-6.5"
          >
            <div className="mb-5.5 hidden lg:block">
              <h1 className="text-screen">Print for the venue</h1>
              <p className="mt-1 truncate text-note text-muted-foreground">{event.name}</p>
            </div>

            <TemplatePicker value={template} onChange={onTemplate} />

            <h2 className="mt-7.5 text-section">Texts</h2>
            <p className="mt-0.5 text-note text-muted-foreground">
              Rewrite any of them in your own language. This browser keeps your wording for the next
              event.
            </p>

            <div className="mt-4.5 flex flex-col gap-4.5">
              {editableFields(template, texts.languages).map((field) => {
                const shared = {
                  field,
                  onActive: (focused: boolean) => setActive(focused ? field : null),
                  changed: isChanged(field),
                  warnings: fitted ? fieldWarnings(field, fitted) : [],
                  onPutBack: () => putBack(field),
                };
                if (field === 'aiMark') {
                  const empty = markWarning(texts.aiMark);
                  return (
                    <TextField
                      key={field}
                      {...shared}
                      warnings={empty === null ? shared.warnings : [empty, ...shared.warnings]}
                      value={texts.aiMark}
                      placeholder={AI_VOICE_LABEL}
                      hint={MARK_HINT}
                      onChange={(value) => edit('aiMark', value)}
                    />
                  );
                }
                return field === 'languages' ? (
                  <LanguagesField
                    key={field}
                    {...shared}
                    value={texts.languages}
                    mark={texts.aiMark.trim() || AI_VOICE_LABEL}
                    hint={languagesHint(texts.languages)}
                    onChange={(value) => edit('languages', value)}
                  />
                ) : (
                  <TextField
                    key={field}
                    {...shared}
                    value={texts[field]}
                    hint={field === 'addressLine' ? addressHint(texts.addressLine, host) : null}
                    onChange={(value) => edit(field, value)}
                  />
                );
              })}
            </div>

            <p className="mt-5.5 rounded-md border border-border px-4 py-3.5 text-note text-muted-foreground">
              The QR code, PIN {formatPin(event.pin)} and {host} come from the event and cannot be
              edited here.
            </p>
          </div>

          <div className="shrink-0 border-t border-border px-4 pt-3 pb-4 lg:px-gutter">
            <p role="status" className="mb-2 min-h-5 text-note text-warn-on-muted">
              {note}
            </p>
            <div className="hidden lg:block">{downloadButton}</div>
            <Button size="pill" className="w-full lg:hidden" onClick={onPreview}>
              See the preview
            </Button>
          </div>
        </section>

        <section
          aria-label="Preview"
          className={cn(
            'min-h-0 min-w-0 flex-1 flex-col bg-secondary lg:flex',
            step === 'preview' ? 'flex' : 'hidden',
          )}
        >
          <PdfPreview
            output={output}
            template={template}
            failed={failed}
            onRetry={retry}
            // The mark is part of the list on the page, not a text of its own.
            active={active === 'aiMark' ? 'languages' : active}
            onPick={pick}
          />
          <div className="shrink-0 border-t border-border bg-background px-4 pt-3 pb-4 lg:hidden">
            {downloadButton}
          </div>
        </section>
      </main>

      <p role="status" className="sr-only">
        {download === 'done' ? 'PDF downloaded' : ''}
      </p>
    </div>
  );
}
