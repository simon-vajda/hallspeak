import { Link } from '@tanstack/react-router';
import { TemplateIcon } from '@/components/print/template-icon';
import { TEMPLATE_COPY } from '@/lib/print/editor-copy';
import { PRINT_TEMPLATES } from '@/lib/print/texts';

export function PrintPanel({ eventId }: { eventId: number }) {
  return (
    <section className="rounded-lg border border-border px-5 py-4.5">
      <h2 className="text-section">Print for the venue</h2>
      <p className="mt-0.5 text-note text-muted-foreground">
        Pick a template and save it as a PDF.
      </p>
      <ul className="mt-3.5 grid grid-cols-3 gap-2">
        {PRINT_TEMPLATES.map((template) => (
          <li key={template}>
            <Link
              to="/admin/events/$id/print"
              params={{ id: eventId }}
              search={{ template }}
              className="flex flex-col items-center gap-1.75 rounded-md bg-secondary px-1 pt-3 pb-2.5 text-note font-semibold hover:overlay focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
            >
              <TemplateIcon template={template} />
              {TEMPLATE_COPY[template].name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
