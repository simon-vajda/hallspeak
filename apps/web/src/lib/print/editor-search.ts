import { PRINT_TEMPLATES, type PrintTemplate } from './texts';

export type PrintSearch = {
  template: PrintTemplate;
  /** Only a phone shows the preview as a step of its own; absent means the texts. */
  step?: 'preview';
};

export function parsePrintSearch(search: Record<string, unknown>): PrintSearch {
  const template = PRINT_TEMPLATES.find((known) => known === search.template) ?? 'poster';
  return search.step === 'preview' ? { template, step: 'preview' } : { template };
}
