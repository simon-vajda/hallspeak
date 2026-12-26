import { describe, expect, it } from 'vitest';
import {
  type ChannelFormValues,
  channelFormDefaults,
  channelFormSchema,
  channelSettings,
} from './channel-form';

const aiText = { sourceChannelId: 1, targetLanguage: 'en' };
const saved = { name: 'English', slug: 'english', enabled: true, hidden: false, aiText };
const values = (over: Partial<ChannelFormValues> = {}): ChannelFormValues => ({
  ...channelFormDefaults(saved),
  ...over,
});
const messages = (input: ChannelFormValues) =>
  channelFormSchema.safeParse(input).error?.issues.map((issue) => issue.message) ?? [];

describe('channelFormSchema', () => {
  it('asks for a source and a language once AI text is on', () => {
    const blank = { sourceChannelId: null, targetLanguage: null };
    expect(messages(values({ aiText: { on: true, ...blank } }))).toEqual([
      'Choose the channel to translate from.',
      'Choose the language to translate into.',
    ]);
    expect(messages(values({ aiText: { on: false, ...blank } }))).toEqual([]);
    expect(messages(values({ hidden: true, aiText: { on: true, ...blank } }))).toEqual([]);
  });
});

describe('channelSettings', () => {
  const settings = { name: 'English', enabled: true, hidden: false };

  it('sends the setup, or its removal', () => {
    expect(channelSettings(values(), 'ready')).toEqual({ ...settings, aiText });
    const off = values({ aiText: { on: false, ...aiText } });
    expect(channelSettings(off, 'ready')).toEqual({ ...settings, aiText: null });
  });

  it('sends no setup for a hidden channel, and keeps the choices for when it is shown', () => {
    const hidden = values({ hidden: true });
    expect(channelSettings(hidden, 'hidden')).toEqual({ ...settings, hidden: true });
    expect(channelSettings({ ...hidden, hidden: false }, 'ready')).toMatchObject({ aiText });
  });

  it.each(['no_key', 'no_source', 'unknown'] as const)(
    'leaves a stored setup alone when it could not be edited: %s',
    (availability) => {
      const renamed = values({ name: 'British English' });
      expect(channelSettings(renamed, availability)).toEqual({
        ...settings,
        name: 'British English',
      });
    },
  );
});
