import type { components } from '@hallspeak/contract/openapi';
import type { SelectOption } from '@/components/admin/option-select';
import { LISTENING_UNKNOWN } from '@/lib/admin-live-warning';
import { languageName } from '@/lib/ai-text-setup';
import { type ChannelBroadcast, formatNames, plural } from '@/lib/format';

type AdminChannel = components['schemas']['AdminChannel'];
type AiVoiceInput = components['schemas']['AiVoiceInput'];
type AiVoiceSetup = components['schemas']['AiVoiceSetup'];
type SetupChannel = Pick<AdminChannel, 'id' | 'name' | 'kind' | 'aiVoice'>;

/** The channels an AI voice or an AI text can be made from. */
export function sourceChannels<Channel extends Pick<AdminChannel, 'id' | 'kind'>>(
  channels: readonly Channel[],
  forChannelId: number | undefined,
): Channel[] {
  return channels.filter(({ id, kind }) => id !== forChannelId && kind === 'interpreted');
}

/** The AI voices made from this channel. */
export function voicesFrom<Channel extends SetupChannel>(
  channels: readonly Channel[],
  sourceId: number,
): Channel[] {
  return channels.filter(({ aiVoice }) => aiVoice?.sourceChannelId === sourceId);
}

export function aiVoiceSourceLabel(names: string[]): string {
  return `AI voice source for ${formatNames(names)}`;
}

/** Null when its source has been deleted, and on an interpreted channel. */
export function aiVoiceLabel(
  channel: SetupChannel,
  channels: readonly SetupChannel[],
): string | null {
  const source = channels.find(({ id }) => id === channel.aiVoice?.sourceChannelId);
  return channel.aiVoice && source
    ? `${source.name} into ${languageName(channel.aiVoice.targetLanguage)}`
    : null;
}

/** What an AI voice's row says it is doing. The two silent troubles are one word there. */
export function voiceBadge(broadcast: Exclude<ChannelBroadcast, { state: 'withheld' }>): {
  live: boolean;
  label: string;
} {
  if (broadcast.state === 'offline') {
    return { live: false, label: 'Offline' };
  }
  if (broadcast.voiceProblem !== null) {
    return { live: false, label: 'Interrupted' };
  }
  return { live: true, label: broadcast.muted ? 'On air · muted' : 'On air' };
}

export interface VoiceTrouble {
  /** `waiting` ends by itself; the others need the admin. */
  tone: 'waiting' | 'admin';
  message: string;
  /** Where the admin ends it, when that is on this server. */
  fix?: 'settings' | 'source';
}

/** What is wrong with an AI voice. An unknown reading says nothing. */
export function voiceTrouble(
  channel: Pick<AdminChannel, 'aiVoice'>,
  broadcast: ChannelBroadcast,
): VoiceTrouble | null {
  if (!channel.aiVoice) {
    return null;
  }
  if (channel.aiVoice.sourceChannelId === null) {
    return {
      tone: 'admin',
      message: 'Its source was deleted.',
      fix: 'source',
    };
  }
  switch (broadcast.state === 'on-air' ? broadcast.voiceProblem : null) {
    case 'interrupted':
      return {
        tone: 'waiting',
        message: 'Gemini is not answering. Trying again by itself.',
      };
    case 'no_key':
      return { tone: 'admin', message: 'No Gemini key is saved.', fix: 'settings' };
    case 'key_rejected':
      return { tone: 'admin', message: 'Gemini rejected the key.', fix: 'settings' };
    case 'no_credit':
      return {
        tone: 'admin',
        message: 'The Gemini account is out of credit. Add credit with Google.',
      };
    default:
      return null;
  }
}

/** Whether the form can offer an AI voice, and if not, why. `unknown` blames nothing. */
export type AiVoiceAvailability = 'ready' | 'no_key' | 'no_source' | 'unknown';

export function aiVoiceAvailability(input: {
  /** Undefined while the settings are not known. */
  hasKey: boolean | undefined;
  sources: number;
}): AiVoiceAvailability {
  if (input.hasKey === undefined) {
    return 'unknown';
  }
  if (!input.hasKey) {
    return 'no_key';
  }
  return input.sources === 0 ? 'no_source' : 'ready';
}

/** The saved voice stays in even when the provider no longer lists it or cannot be asked. */
export function voiceOptions(
  offered: components['schemas']['AiVoicePresets']['voices'] | undefined,
  saved: string | null,
): SelectOption<string>[] {
  const options = (offered ?? []).map(({ id, gender, description }) => ({
    value: id,
    label: gender ? `${id}, ${gender} voice` : id,
    detail: description,
  }));
  return saved === null || options.some(({ value }) => value === saved)
    ? options
    : [...options, { value: saved, label: saved }];
}

/** What taking a source away does to the AI voices made from it, or null when none is. */
export function voiceSourceWarning(
  voices: { name: string; broadcast: ChannelBroadcast }[],
  action: 'disable' | 'delete',
): string | null {
  if (voices.length === 0) {
    return null;
  }
  const one = voices.length === 1;
  const made = `${formatNames(voices.map(({ name }) => name))} ${one ? 'is an AI voice' : 'are AI voices'} made from this channel.`;
  if (action === 'delete') {
    return `${made} ${one ? 'It goes off air, and stays off until you choose another source.' : 'They go off air, and stay off until you choose another source for each.'}`;
  }
  const guests = voices.reduce(
    (sum, { broadcast }) => sum + (broadcast.state === 'on-air' ? broadcast.listeners : 0),
    0,
  );
  if (voices.every(({ broadcast }) => broadcast.state === 'offline')) {
    return `${made} ${one ? 'It stays' : 'They stay'} off air until it is enabled again.`;
  }
  const them = one ? 'It goes' : 'They go';
  return guests === 0
    ? `${made} ${them} off air with it.`
    : `${made} ${them} off air with it, for the ${listening(guests)}.`;
}

function listening(guests: number): string {
  return `${guests === 1 ? 'guest' : plural(guests, 'guest')} listening now`;
}

/** Said before saving, about guests who are listening now. Null when nobody hears a difference. */
export function voiceSavingWarning(
  broadcast: ChannelBroadcast,
  change: 'hide' | 'restart',
): string | null {
  if (broadcast.state === 'withheld') {
    return change === 'hide'
      ? `${LISTENING_UNKNOWN} Saving stops the audio for any guest who is. The control page stays open.`
      : `${LISTENING_UNKNOWN} Saving restarts the voice, with a short interruption for any guest who is.`;
  }
  if (broadcast.state === 'offline' || broadcast.listeners === 0) {
    return null;
  }
  const { listeners } = broadcast;
  return change === 'hide'
    ? `Saving stops the audio for the ${listening(listeners)}. The control page stays open.`
    : `Saving restarts the voice. The ${listening(listeners)} ${listeners === 1 ? 'hears' : 'hear'} a short interruption, and nobody has to press Listen again.`;
}

export function voiceSetupChanged(saved: AiVoiceSetup | null, next: AiVoiceInput | null): boolean {
  return (
    saved !== null &&
    next !== null &&
    (saved.sourceChannelId !== next.sourceChannelId ||
      saved.targetLanguage !== next.targetLanguage ||
      saved.voice !== next.voice)
  );
}
