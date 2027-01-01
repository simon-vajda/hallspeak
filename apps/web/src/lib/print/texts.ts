import { AI_VOICE_LABEL, playbackTitle } from '@hallspeak/client-core/channel';
import type { components } from '@hallspeak/contract/openapi';

export const PRINT_TEMPLATES = ['poster', 'sign', 'cards'] as const;

export type PrintTemplate = (typeof PRINT_TEMPLATES)[number];

/** Everything a person can reword for good; the browser keeps it for the next event. */
export const WORDING_FIELDS = [
  'headline',
  'subheading',
  'aiMark',
  'scanTitle',
  'scanText',
  'addressLine',
  'appText',
  'cardTitle',
  'cardText',
  'cardApp',
] as const;

export type WordingField = (typeof WORDING_FIELDS)[number];

type EventTextField = 'eventName' | 'description';

export type TextField = WordingField | EventTextField;

export type PrintField = TextField | 'languages';

export type Wording = Record<WordingField, string>;

/** An AI voice stays one however its language is renamed, so the page can always say so. */
export type PrintLanguage = { name: string; aiVoice: boolean };

export type PrintTexts = Record<TextField, string> & { languages: PrintLanguage[] };

/** Changes to what the event says, for one printout only. */
export type EventEdits = Partial<Pick<PrintTexts, EventTextField | 'languages'>>;

export type PrintableEvent = {
  name: string;
  description: string | null;
  channels: {
    name: string;
    enabled: boolean;
    hidden: boolean;
    kind: components['schemas']['ChannelKind'];
  }[];
};

export const FIELD_LABELS: Record<PrintField, string> = {
  eventName: 'Event name',
  description: 'Description',
  headline: 'Headline',
  subheading: 'Line under the headline',
  languages: 'Languages',
  aiMark: 'Mark for AI voices',
  scanTitle: 'Next to the QR code',
  scanText: 'How to listen',
  addressLine: 'Address and PIN',
  appText: 'About the app',
  cardTitle: 'Under the QR code',
  cardText: 'How to listen',
  cardApp: 'About the app',
};

const SHEET_FIELDS: PrintField[] = [
  'eventName',
  'description',
  'headline',
  'subheading',
  'languages',
  'scanTitle',
  'scanText',
  'addressLine',
  'appText',
];

export const TEMPLATE_FIELDS: Record<PrintTemplate, PrintField[]> = {
  poster: SHEET_FIELDS,
  sign: SHEET_FIELDS,
  cards: ['eventName', 'headline', 'languages', 'cardTitle', 'cardText', 'addressLine', 'cardApp'],
};

const GENERAL_WORDING: Wording = {
  headline: 'Listen in\nyour language',
  subheading: 'Live interpretation of this event, on your phone',
  aiMark: AI_VOICE_LABEL,
  scanTitle: 'Scan to listen',
  scanText: 'Choose your language and hear the interpreter in your browser.\nNo account needed.',
  addressLine: 'Or open {address} and enter the PIN',
  appText:
    'Prefer an app? Get Hallspeak, then scan the large code with it.\nNo account there either.',
  cardTitle: 'Scan for live interpretation',
  cardText: 'Opens in your browser. No account needed.',
  cardApp: 'Or scan the large code in our app.\nNo account either.',
};

const ADDRESS_PLACEHOLDER = '{address}';

export function isWordingField(field: PrintField): field is WordingField {
  return (WORDING_FIELDS as readonly string[]).includes(field);
}

/** Hidden channels are left out: paper on a wall is for guests, who must not learn of them. */
function guestChannels(event: PrintableEvent) {
  return event.channels.filter((channel) => channel.enabled && !channel.hidden);
}

function isAiVoice(channel: Pick<PrintableEvent['channels'][number], 'kind'>) {
  return channel.kind === 'ai_voice';
}

/**
 * The set of saved wording an event uses, or null for the general one. It follows the event
 * alone: the languages edited for one printout must never swap the texts someone is working on.
 * An AI voice has a set of its own, because a single one is printed without its mark: texts
 * saved for an interpreter of the same language would hide that there is none.
 */
export function wordingChannel(event: PrintableEvent): string | null {
  const [channel, ...others] = guestChannels(event);
  return channel && others.length === 0 ? playbackTitle(channel) : null;
}

function defaultWording(event: PrintableEvent): Wording {
  const channels = guestChannels(event);
  const [first] = channels;
  if (!first || !channels.some(isAiVoice)) {
    return channels.length === 1 && first ? interpretedWording(first.name) : GENERAL_WORDING;
  }

  const wording = {
    ...GENERAL_WORDING,
    scanText: 'Choose your language and listen in your browser.\nNo account needed.',
    cardTitle: 'Scan to listen',
  };
  if (channels.length === 1) {
    return {
      ...wording,
      headline: `Listen\nin ${first.name}`,
      subheading: `Spoken in ${first.name} by an AI voice, on your phone`,
      scanText: 'Listen on your phone, right in your browser.\nNo account needed.',
    };
  }
  return channels.every(isAiVoice)
    ? { ...wording, subheading: 'This event in your language, on your phone' }
    : wording;
}

function interpretedWording(channel: string): Wording {
  return {
    ...GENERAL_WORDING,
    headline: `Listen\nin ${channel}`,
    subheading: `Live interpretation into ${channel}, on your phone`,
    scanText: 'Hear the interpreter on your phone, right in your browser.\nNo account needed.',
    cardTitle: 'Scan to listen',
  };
}

/** What each field says before anyone changes it. */
export function originalTexts(event: PrintableEvent): PrintTexts {
  return {
    ...defaultWording(event),
    eventName: event.name,
    description: event.description ?? '',
    languages: guestChannels(event).map((channel) => ({
      name: channel.name,
      aiVoice: isAiVoice(channel),
    })),
  };
}

export function resolveTexts(
  event: PrintableEvent,
  saved: Partial<Wording>,
  edits: EventEdits,
): PrintTexts {
  return { ...originalTexts(event), ...saved, ...edits };
}

export function sameText(a: string | PrintLanguage[], b: string | PrintLanguage[]): boolean {
  if (typeof a === 'string' || typeof b === 'string') {
    return a === b;
  }
  return (
    a.length === b.length &&
    a.every(({ name, aiVoice }, index) => name === b[index]?.name && aiVoice === b[index].aiVoice)
  );
}

/** The languages that reach the page: a chip still being typed is not one yet. */
export function printedLanguages(languages: PrintLanguage[]): PrintLanguage[] {
  return languages
    .map((language) => ({ ...language, name: language.name.trim() }))
    .filter(({ name }) => name);
}

/** A single language is not printed as a list, so neither is its mark. */
export function printsMark(languages: PrintLanguage[]): boolean {
  const printed = printedLanguages(languages);
  return printed.length > 1 && printed.some(({ aiVoice }) => aiVoice);
}

/** The fields the editor offers: the mark follows the languages it is printed after. */
export function editableFields(template: PrintTemplate, languages: PrintLanguage[]): PrintField[] {
  const marked = printsMark(languages);
  return TEMPLATE_FIELDS[template].flatMap((field) =>
    field === 'languages' && marked ? [field, 'aiMark'] : [field],
  );
}

export function mentionsAddress(text: string): boolean {
  return text.includes(ADDRESS_PLACEHOLDER);
}

export function fillAddress(text: string, address: string): string {
  return text.split(ADDRESS_PLACEHOLDER).join(address);
}
