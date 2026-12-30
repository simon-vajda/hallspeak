import { describe, expect, it } from 'vitest';
import { disablingEffect } from './admin-live-warning';
import {
  aiVoiceAvailability,
  aiVoiceLabel,
  aiVoiceSourceLabel,
  sourceChannels,
  voiceBadge,
  voiceOptions,
  voiceSavingWarning,
  voiceSetupChanged,
  voiceSourceWarning,
  voicesFrom,
  voiceTrouble,
} from './ai-voice-setup';
import type { ChannelBroadcast } from './format';

const setup = (sourceChannelId: number | null, targetLanguage: string) => ({
  sourceChannelId,
  targetLanguage,
  voice: 'Kore',
});
const hungarian = {
  id: 1,
  name: 'Hungarian (original)',
  kind: 'interpreted',
  aiVoice: null,
} as const;
const english = { id: 2, name: 'English', kind: 'interpreted', aiVoice: null } as const;
const german = { id: 3, name: 'German', kind: 'ai_voice', aiVoice: setup(1, 'de') } as const;
const polish = { id: 4, name: 'Polish', kind: 'ai_voice', aiVoice: setup(1, 'pl') } as const;
const orphan = { id: 5, name: 'Slovak', kind: 'ai_voice', aiVoice: setup(null, 'sk') } as const;
const channels = [hungarian, english, german, polish, orphan];

const onAir = (
  listeners: number,
  voice: Partial<Extract<ChannelBroadcast, { state: 'on-air' }>> = {},
): Extract<ChannelBroadcast, { state: 'on-air' }> => ({
  state: 'on-air',
  listeners,
  muted: false,
  voiceProblem: null,
  ...voice,
});
const offline = { state: 'offline' } as const;
const withheld = { state: 'withheld' } as const;

describe('a source and its AI voices', () => {
  it('never offers an AI voice, or the channel itself, as a source', () => {
    expect(sourceChannels(channels, 2)).toEqual([hungarian]);
    expect(sourceChannels(channels, undefined)).toEqual([hungarian, english]);
  });

  it('are named on each other’s rows', () => {
    expect(voicesFrom(channels, 1)).toEqual([german, polish]);
    expect(aiVoiceSourceLabel(['German', 'Polish', 'Slovak'])).toBe(
      'AI voice source for German, Polish and Slovak',
    );
    expect(aiVoiceLabel(german, channels)).toBe('Hungarian (original) into German');
    expect(aiVoiceLabel(orphan, channels)).toBeNull();
    expect(aiVoiceLabel(english, channels)).toBeNull();
  });

  it('warn before the source goes away', () => {
    const voices = [
      { name: 'German', broadcast: onAir(14) },
      { name: 'Polish', broadcast: onAir(9) },
    ];
    expect(voiceSourceWarning(voices, 'disable')).toBe(
      'German and Polish are AI voices made from this channel. They go off air with it, for the 23 guests listening now.',
    );
    expect(voiceSourceWarning(voices, 'delete')).toBe(
      'German and Polish are AI voices made from this channel. They go off air, and stay off until you choose another source for each.',
    );
    expect(voiceSourceWarning([{ name: 'German', broadcast: onAir(1) }], 'disable')).toBe(
      'German is an AI voice made from this channel. It goes off air with it, for the guest listening now.',
    );
    expect(voiceSourceWarning([], 'delete')).toBeNull();
  });

  it('claim no audience that nobody has counted', () => {
    const disable = (broadcast: ChannelBroadcast) =>
      voiceSourceWarning([{ name: 'German', broadcast }], 'disable');
    expect(disable(withheld)).toContain('It goes off air with it.');
    expect(disable(onAir(0))).toContain('It goes off air with it.');
    expect(disable(offline)).toContain('It stays off air until it is enabled again.');
  });
});

describe('the state of an AI voice on its row', () => {
  it('follows the live answer', () => {
    expect(voiceBadge(offline)).toEqual({ live: false, label: 'Offline' });
    expect(voiceBadge(onAir(14))).toEqual({ live: true, label: 'On air' });
    expect(voiceBadge(onAir(14, { muted: true }))).toEqual({ live: true, label: 'On air · muted' });
    for (const voiceProblem of ['interrupted', 'no_key', 'key_rejected', 'no_credit'] as const) {
      expect(voiceBadge(onAir(14, { voiceProblem }))).toEqual({
        live: false,
        label: 'Interrupted',
      });
    }
  });

  it.each([
    ['interrupted', 'waiting', 'Gemini is not answering. Trying again by itself.', undefined],
    ['no_key', 'admin', 'No Gemini key is saved.', 'settings'],
    ['key_rejected', 'admin', 'Gemini rejected the key.', 'settings'],
    [
      'no_credit',
      'admin',
      'The Gemini account is out of credit. Add credit with Google.',
      undefined,
    ],
  ] as const)('says what is wrong when it is %s', (voiceProblem, tone, message, fix) => {
    expect(voiceTrouble(german, onAir(14, { voiceProblem }))).toEqual({
      tone,
      message,
      ...(fix ? { fix } : {}),
    });
  });

  it('knows a missing source without the live answer, and nothing else', () => {
    expect(voiceTrouble(orphan, withheld)).toEqual({
      tone: 'admin',
      message: 'Its source was deleted.',
      fix: 'source',
    });
    expect(voiceTrouble(german, withheld)).toBeNull();
    expect(voiceTrouble(german, offline)).toBeNull();
    expect(voiceTrouble(english, onAir(3, { voiceProblem: 'interrupted' }))).toBeNull();
  });
});

describe('the form of an AI voice', () => {
  it('needs a Gemini key and a channel to translate', () => {
    expect(aiVoiceAvailability({ hasKey: true, sources: 1 })).toBe('ready');
    expect(aiVoiceAvailability({ hasKey: false, sources: 0 })).toBe('no_key');
    expect(aiVoiceAvailability({ hasKey: true, sources: 0 })).toBe('no_source');
    expect(aiVoiceAvailability({ hasKey: undefined, sources: 0 })).toBe('unknown');
  });

  it('describes the voices and keeps the saved one', () => {
    const offered = [
      { id: 'Kore', gender: 'female', description: 'Firm, direct voice.' },
      { id: 'Charon', gender: '', description: '' },
    ];
    expect(voiceOptions(offered, 'Kore')).toEqual([
      { value: 'Kore', label: 'Kore, female voice', detail: 'Firm, direct voice.' },
      { value: 'Charon', label: 'Charon', detail: '' },
    ]);
    expect(voiceOptions(offered, 'Puck').at(-1)).toEqual({ value: 'Puck', label: 'Puck' });
    expect(voiceOptions(undefined, 'Kore')).toEqual([{ value: 'Kore', label: 'Kore' }]);
    expect(voiceOptions(undefined, null)).toEqual([]);
  });

  it('warns about a restart only when the voice changes', () => {
    const saved = setup(1, 'de');
    const same = { sourceChannelId: 1, targetLanguage: 'de', voice: 'Kore' };
    expect(voiceSetupChanged(saved, same)).toBe(false);
    expect(voiceSetupChanged(saved, { ...same, voice: null })).toBe(true);
    expect(voiceSetupChanged(saved, { ...same, targetLanguage: 'pl' })).toBe(true);
    expect(voiceSetupChanged(saved, { ...same, sourceChannelId: 2 })).toBe(true);
    expect(voiceSetupChanged(saved, null)).toBe(false);
    expect(voiceSetupChanged(null, same)).toBe(false);
  });

  it('says what saving does to the guests who are listening', () => {
    expect(voiceSavingWarning(onAir(14), 'restart')).toBe(
      'Saving restarts the voice. The 14 guests listening now hear a short interruption, and nobody has to press Listen again.',
    );
    expect(voiceSavingWarning(onAir(1), 'restart')).toContain('The guest listening now hears');
    expect(voiceSavingWarning(onAir(14), 'hide')).toBe(
      'Saving stops the audio for the 14 guests listening now. The control page stays open.',
    );
    for (const change of ['hide', 'restart'] as const) {
      expect(voiceSavingWarning(onAir(0), change)).toBeNull();
      expect(voiceSavingWarning(offline, change)).toBeNull();
      expect(voiceSavingWarning(withheld, change)).toContain('could not be checked');
    }
  });
});

describe('disablingEffect', () => {
  it('points to the mute of an AI voice', () => {
    const voice = { kind: 'ai_voice', hidden: false, isVoiceSource: false } as const;
    expect(disablingEffect(voice)).toBe(
      'Everyone listening is disconnected and no one can rejoin until it is enabled again. To silence it for a while, mute it on the control page instead.',
    );
    expect(disablingEffect({ ...voice, hidden: true })).not.toContain('listening');
  });

  it('does not call the other channels safe when one is made from it', () => {
    const hidden = { kind: 'interpreted', hidden: true } as const;
    expect(disablingEffect({ ...hidden, isVoiceSource: false })).toContain('is not affected');
    expect(disablingEffect({ ...hidden, isVoiceSource: true })).toContain('Everything returns');
  });
});
