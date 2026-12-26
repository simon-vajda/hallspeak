export const PRINT_TEMPLATES = ['poster', 'sign', 'cards'] as const;

export type PrintTemplate = (typeof PRINT_TEMPLATES)[number];

/** Everything a person can reword for good; the browser keeps it for the next event. */
export const WORDING_FIELDS = [
  'headline',
  'subheading',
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

export type PrintTexts = Record<TextField, string> & { languages: string[] };

/** Changes to what the event says, for one printout only. */
export type EventEdits = Partial<Pick<PrintTexts, EventTextField | 'languages'>>;

export type PrintableEvent = {
  name: string;
  description: string | null;
  channels: { name: string; enabled: boolean; hidden: boolean }[];
};

export const FIELD_LABELS: Record<PrintField, string> = {
  eventName: 'Event name',
  description: 'Description',
  headline: 'Headline',
  subheading: 'Line under the headline',
  languages: 'Languages',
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

/**
 * The channel the wording names, or null for the general set. It follows the event alone: the
 * languages edited for one printout must never swap the texts someone is working on.
 */
export function wordingChannel(event: PrintableEvent): string | null {
  const channels = guestChannels(event);
  return channels.length === 1 ? (channels[0]?.name ?? null) : null;
}

function defaultWording(channel: string | null): Wording {
  if (channel === null) {
    return GENERAL_WORDING;
  }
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
    ...defaultWording(wordingChannel(event)),
    eventName: event.name,
    description: event.description ?? '',
    languages: guestChannels(event).map((channel) => channel.name),
  };
}

export function resolveTexts(
  event: PrintableEvent,
  saved: Partial<Wording>,
  edits: EventEdits,
): PrintTexts {
  return { ...originalTexts(event), ...saved, ...edits };
}

export function sameText(a: string | string[], b: string | string[]): boolean {
  if (typeof a === 'string' || typeof b === 'string') {
    return a === b;
  }
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/** The languages that reach the page: a chip still being typed is not one yet. */
export function printedLanguages(languages: string[]): string[] {
  return languages.map((name) => name.trim()).filter(Boolean);
}

export function mentionsAddress(text: string): boolean {
  return text.includes(ADDRESS_PLACEHOLDER);
}

export function fillAddress(text: string, address: string): string {
  return text.split(ADDRESS_PLACEHOLDER).join(address);
}
