import { AI_VOICE_LABEL } from '@hallspeak/client-core/channel';
import type { FittedPage } from './fit';
import {
  mentionsAddress,
  type PrintField,
  type PrintLanguage,
  type PrintTemplate,
  printedLanguages,
} from './texts';

export const TEMPLATE_COPY: Record<PrintTemplate, { name: string; paper: string; note: string }> = {
  poster: { name: 'Poster', paper: 'A4 portrait', note: 'One A4 page, portrait.' },
  sign: { name: 'Sign', paper: 'A4 landscape', note: 'One A4 page, landscape.' },
  cards: {
    name: 'Four cards',
    paper: 'A6, cut from A4',
    note: 'Print at 100%, then cut along the dashed lines.',
  },
};

const MISSING_SHOWN = 8;

export function addressHint(text: string, address: string): string {
  return mentionsAddress(text)
    ? `{address} prints as ${address}.`
    : 'The address is not in this text. Type {address} where it should appear.';
}

export function languagesHint(languages: PrintLanguage[]): string | null {
  const printed = printedLanguages(languages);
  const aiVoice = printed.some((language) => language.aiVoice);
  if (printed.length === 1) {
    return aiVoice
      ? 'One language is not printed as a list, so name it in the headline, and say in the line under it that it is an AI voice.'
      : 'One language is not printed as a list, so name it in the headline.';
  }
  return aiVoice
    ? 'An AI voice keeps its mark when you rename it, so guests can tell it from an interpreter.'
    : null;
}

export const MARK_HINT = 'Printed after every AI voice. Write it in your own language.';

export function markWarning(mark: string): string | null {
  return mark.trim()
    ? null
    : `Guests have to be able to tell. While this is empty, “${AI_VOICE_LABEL}” is printed.`;
}

/** What the page could not print as it was typed, for one field. */
export function fieldWarnings(field: PrintField, page: FittedPage): string[] {
  const warnings: string[] = [];

  const missing = page.missing[field];
  if (missing) {
    const shown = missing.slice(0, MISSING_SHOWN).join(' ');
    const more = missing.length > MISSING_SHOWN ? ' and others' : '';
    warnings.push(`These characters cannot be printed: ${shown}${more}`);
  }

  if (field === 'languages') {
    if (page.languages?.stopsAt) {
      warnings.push(`Too many for this template. The list stops after ${page.languages.stopsAt}.`);
    } else if (page.languages?.shortened) {
      warnings.push('A name is too long for this template and ends in “…”.');
    }
    return warnings;
  }

  if (field === 'aiMark') {
    if (page.languages?.markShortened) {
      warnings.push('Too long for this template, so it ends in “…”.');
    }
    return warnings;
  }

  const stopsAt = page.texts[field]?.stopsAt;
  if (stopsAt !== undefined && stopsAt !== null) {
    warnings.push(
      `Too long for this template, even at its smallest size. It stops at “${stopsAt}”`,
    );
  }
  return warnings;
}

export function cutNote(cuts: number): string | null {
  if (cuts === 0) {
    return null;
  }
  return cuts === 1
    ? 'One text does not fit and ends in “…”.'
    : `${cuts} texts do not fit and end in “…”.`;
}
