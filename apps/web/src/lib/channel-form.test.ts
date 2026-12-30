import { describe, expect, it } from 'vitest';
import {
  type ChannelFormValues,
  canSave,
  channelFormDefaults,
  channelFormSchema,
  channelSettings,
  voiceSettings,
} from './channel-form';

const aiText = { sourceChannelId: 1, targetLanguage: 'en' };
const saved = {
  kind: 'interpreted',
  name: 'English',
  slug: 'english',
  enabled: true,
  hidden: false,
  aiText,
  aiVoice: null,
} as const;
const aiVoice = { sourceChannelId: 1, targetLanguage: 'de', voice: 'Kore' };
const savedVoice = { ...saved, kind: 'ai_voice', name: 'German', aiText: null, aiVoice } as const;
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

describe('an AI voice', () => {
  const voice = channelFormDefaults(savedVoice);

  it('is something the admin has to ask for', () => {
    expect(channelFormDefaults().kind).toBe('interpreted');
    expect(channelFormDefaults().aiVoice).toMatchObject({ own: false, preset: null });
  });

  it('asks for whatever is missing', () => {
    const blank = { sourceChannelId: null, targetLanguage: null, own: false, preset: null };
    expect(messages({ ...voice, aiVoice: blank })).toEqual([
      'Choose the channel to translate.',
      'Choose the language to speak.',
      'Choose a voice.',
    ]);
    expect(messages({ ...voice, aiVoice: { ...voice.aiVoice, own: true, preset: null } })).toEqual(
      [],
    );
    expect(messages({ ...voice, kind: 'interpreted', aiVoice: blank })).toEqual([]);
  });

  it('keeps the preset while the speaker’s own voice is chosen', () => {
    expect(voiceSettings(voice.aiVoice)).toEqual(aiVoice);
    const own = { ...voice.aiVoice, own: true };
    expect(voiceSettings(own)).toEqual({ ...aiVoice, voice: null });
    expect(own.preset).toBe('Kore');
    const imitated = channelFormDefaults({ ...savedVoice, aiVoice: { ...aiVoice, voice: null } });
    expect(imitated.aiVoice).toMatchObject({ own: true, preset: null });
  });

  it('sends its own setup and never an AI text', () => {
    const body = { name: 'German', enabled: true, hidden: false, aiVoice };
    const withText = { ...voice, aiText: { on: true, ...aiText } };
    expect(channelSettings(withText, 'ready')).toEqual(body);
    expect(channelSettings({ ...values(), aiVoice: voice.aiVoice }, 'ready')).not.toHaveProperty(
      'aiVoice',
    );
  });

  it('cannot be created without a key or a source, but can be edited', () => {
    for (const missing of ['no_key', 'no_source'] as const) {
      expect(canSave('ai_voice', true, missing)).toBe(false);
      expect(canSave('ai_voice', false, missing)).toBe(true);
      expect(canSave('interpreted', true, missing)).toBe(true);
    }
    expect(canSave('ai_voice', true, 'ready')).toBe(true);
    expect(canSave('ai_voice', true, 'unknown')).toBe(true);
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
