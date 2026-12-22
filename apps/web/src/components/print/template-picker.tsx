import { useId } from 'react';
import { TemplateIcon } from '@/components/print/template-icon';
import { TEMPLATE_COPY } from '@/lib/print/editor-copy';
import { PRINT_TEMPLATES, type PrintTemplate } from '@/lib/print/texts';

export function TemplatePicker({
  value,
  onChange,
}: {
  value: PrintTemplate;
  onChange: (template: PrintTemplate) => void;
}) {
  const name = useId();

  return (
    <fieldset className="grid grid-cols-3 gap-2">
      <legend className="sr-only">Template</legend>
      {PRINT_TEMPLATES.map((template) => (
        <label
          key={template}
          className="relative flex cursor-pointer flex-col items-center gap-1.75 rounded-md bg-secondary px-1 pt-3 pb-2.5 text-center hover:overlay has-checked:inset-ring-2 has-checked:inset-ring-primary has-focus-visible:outline-2 has-focus-visible:outline-ring has-focus-visible:outline-offset-2"
        >
          <input
            type="radio"
            className="sr-only"
            name={name}
            checked={template === value}
            onChange={() => onChange(template)}
          />
          <TemplateIcon template={template} />
          <span>
            <span className="block text-note font-semibold">{TEMPLATE_COPY[template].name}</span>
            <span className="block text-meta text-muted-foreground">
              {TEMPLATE_COPY[template].paper}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
