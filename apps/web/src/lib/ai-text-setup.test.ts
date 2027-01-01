import { describe, expect, it } from 'vitest';
import {
  aiTextAvailability,
  aiTextLabel,
  aiTextSourceLabel,
  dependentNames,
  hidingWarning,
  languageName,
  languageOptions,
  sourceWarning,
} from './ai-text-setup';

const from = (sourceChannelId: number, targetLanguage: string) => ({
  sourceChannelId,
  targetLanguage,
});
const channels = [
  { id: 1, name: 'Magyar', aiText: null },
  { id: 2, name: 'English', aiText: from(1, 'en') },
  { id: 3, name: 'Deutsch', aiText: from(1, 'de') },
];

describe('language names', () => {
  it('names a code and falls back to the code itself', () => {
    expect(languageName('de')).toBe('German');
    expect(languageName('not a code')).toBe('not a code');
  });

  it('sorts by name and keeps the saved language when the list is missing', () => {
    expect(languageOptions(['hu', 'de', 'en'], 'de').map(({ label }) => label)).toEqual([
      'English',
      'German',
      'Hungarian',
    ]);
    expect(languageOptions(undefined, 'de')).toEqual([{ value: 'de', label: 'German' }]);
    expect(languageOptions(undefined, null)).toEqual([]);
  });
});

describe('a source and its channels', () => {
  it('are named on each other’s rows', () => {
    expect(dependentNames(channels, 1)).toEqual(['English', 'Deutsch']);
    expect(dependentNames(channels, 2)).toEqual([]);
    expect(aiTextSourceLabel(['English', 'Deutsch'])).toBe(
      'AI text source for English and Deutsch',
    );
    expect(channels.map((channel) => aiTextLabel(channel, channels))).toEqual([
      null,
      'AI text: Magyar into English',
      'AI text: Magyar into German',
    ]);
  });

  it('warn before the source goes away', () => {
    expect(sourceWarning(['English', 'Deutsch'], 'delete')).toBe(
      'English and Deutsch take their AI text from this channel. Deleting it turns AI text off on both.',
    );
    expect(sourceWarning(['English', 'Deutsch'], 'disable')).toBe(
      'English and Deutsch take their AI text from this channel. Their text stops until it is enabled again.',
    );
    expect(sourceWarning(['English'], 'disable')).toBe(
      'English takes its AI text from this channel. Its text stops until it is enabled again.',
    );
    expect(sourceWarning(['A', 'B', 'C'], 'delete')).toContain('A, B and C take their');
    expect(sourceWarning([], 'delete')).toBeNull();
  });
});

describe('aiTextAvailability', () => {
  const ready = { hidden: false, hasKey: true, sources: 1 };

  it('needs a visible channel, a key and a source', () => {
    expect(aiTextAvailability(ready)).toBe('ready');
    expect(aiTextAvailability({ ...ready, hidden: true, hasKey: false })).toBe('hidden');
    expect(aiTextAvailability({ ...ready, hasKey: false, sources: 0 })).toBe('no_key');
    expect(aiTextAvailability({ ...ready, sources: 0 })).toBe('no_source');
  });

  it('does not take a missing answer for a missing key', () => {
    expect(aiTextAvailability({ ...ready, hasKey: undefined })).toBe('unknown');
  });
});

describe('hidingWarning', () => {
  it('counts the guests it affects', () => {
    const onAir = (listeners: number) =>
      hidingWarning({ state: 'on-air', listeners, muted: false, voiceProblem: null });
    expect(hidingWarning({ state: 'offline' })).toBeNull();
    expect(onAir(0)).toBeNull();
    expect(onAir(1)).toContain('for the guest listening now');
    expect(onAir(12)).toContain('for the 12 guests listening now');
  });

  it('says when nobody can tell whether guests are listening', () => {
    expect(hidingWarning({ state: 'withheld' })).toBe(
      'Whether anyone is on air right now could not be checked. Saving stops the audio for any guest who is listening.',
    );
  });
});
