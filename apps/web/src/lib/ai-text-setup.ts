import type { components } from '@hallspeak/contract/openapi';

type AdminChannel = components['schemas']['AdminChannel'];
type SetupChannel = Pick<AdminChannel, 'id' | 'name' | 'aiText'>;

const LANGUAGES = new Intl.DisplayNames(['en'], { type: 'language' });
const NAMES = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** A code the browser has no name for is shown as it is. */
export function languageName(code: string): string {
  try {
    return LANGUAGES.of(code) ?? code;
  } catch {
    return code;
  }
}

/** The languages to choose from, by name. The saved one stays in even if the list is missing. */
export function languageOptions(
  offered: readonly string[] | undefined,
  saved: string | null,
): { value: string; label: string }[] {
  const codes = new Set(offered);
  if (saved !== null) {
    codes.add(saved);
  }
  return [...codes]
    .map((value) => ({ value, label: languageName(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
}

/** The channels whose AI text is made from this one. */
export function dependentNames(channels: readonly SetupChannel[], sourceId: number): string[] {
  return channels
    .filter((channel) => channel.aiText?.sourceChannelId === sourceId)
    .map((channel) => channel.name);
}

export function aiTextSourceLabel(dependents: string[]): string {
  return `AI text source for ${NAMES.format(dependents)}`;
}

/** Null without a setup, or when its source has just been deleted. */
export function aiTextLabel(
  channel: SetupChannel,
  channels: readonly SetupChannel[],
): string | null {
  const source = channels.find(({ id }) => id === channel.aiText?.sourceChannelId);
  return channel.aiText && source
    ? `AI text: ${source.name} into ${languageName(channel.aiText.targetLanguage)}`
    : null;
}

/** What taking a source away does to the channels that use it, or null when none does. */
export function sourceWarning(dependents: string[], action: 'disable' | 'delete'): string | null {
  if (dependents.length === 0) {
    return null;
  }
  const one = dependents.length === 1;
  const users = `${NAMES.format(dependents)} ${one ? 'takes its' : 'take their'} AI text from this channel.`;
  if (action === 'disable') {
    return `${users} ${one ? 'Its' : 'Their'} text stops until it is enabled again.`;
  }
  const where = one ? 'there' : dependents.length === 2 ? 'on both' : 'on all of them';
  return `${users} Deleting it turns AI text off ${where}.`;
}

/**
 * Whether the form can offer AI text, and if not, why. `unknown` is a settings request with no
 * answer: saying that a key is missing would be a guess.
 */
export type AiTextAvailability = 'ready' | 'hidden' | 'no_key' | 'no_source' | 'unknown';

export function aiTextAvailability(input: {
  hidden: boolean;
  /** Undefined while the settings are not known. */
  hasKey: boolean | undefined;
  otherChannels: number;
}): AiTextAvailability {
  if (input.hidden) {
    return 'hidden';
  }
  if (input.hasKey === undefined) {
    return 'unknown';
  }
  if (!input.hasKey) {
    return 'no_key';
  }
  return input.otherChannels === 0 ? 'no_source' : 'ready';
}

/** Said before saving, about guests who are listening now. Null when nobody is affected. */
export function hidingWarning(listeners: number): string | null {
  if (listeners === 0) {
    return null;
  }
  const guests = listeners === 1 ? 'guest' : `${listeners} guests`;
  return `Saving stops the audio for the ${guests} listening now. The interpreter stays on air.`;
}
