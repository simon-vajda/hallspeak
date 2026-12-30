import type { GuestVoiceState } from '@hallspeak/contract/socket';
import { aiVoiceStatus } from '../../core/ai-voice';
import { type ChannelBroadcastStatus, channelStatus } from '../../core/media';

export type GuestStatus = ChannelBroadcastStatus & { voice?: GuestVoiceState };

/** What anybody on the channel may know about it, an AI voice's own part included. */
export function guestStatus(eventId: number, channelId: number): GuestStatus {
  const voice = aiVoiceStatus(channelId);
  return {
    ...channelStatus(eventId, channelId),
    ...(voice === undefined ? {} : { voice: voice.guest }),
  };
}
