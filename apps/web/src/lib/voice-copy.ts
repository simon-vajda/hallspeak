import type { AnchoredVoice } from '@hallspeak/client-core/socket';
import type { VoiceCondition } from '@hallspeak/contract/socket';
import type { AiTextCopy } from '@/lib/ai-text-copy';
import { languageName } from '@/lib/ai-text-setup';
import type { GuestAccess, StudioBadge } from '@/lib/studio-access';

type VoiceSource = AnchoredVoice['source'];
type AdminReason = Extract<VoiceCondition, { state: 'needs_admin' }>['reason'];

/** What a control page knows of its voice. Null while the connection to the server is lost. */
export type KnownVoice = AnchoredVoice | null;

export interface ControlFacts {
  voice: KnownVoice;
  guests: GuestAccess;
  /** Undefined while no current count exists. */
  listeners: number | undefined;
  /** This page is receiving the voice itself. */
  listeningIn: boolean;
}

export interface ControlMessage {
  /** Plain is a reading; the others are drawn as an alert. */
  tone: 'plain' | 'warn' | 'destructive';
  title: string;
  note: string;
}

const badge = (label: string, live: boolean): StudioBadge => ({ label, live, showDot: true });
const plain = (title: string, note: string): ControlMessage => ({ tone: 'plain', title, note });

export function controlBadge(voice: KnownVoice): StudioBadge {
  if (voice === null) {
    return { label: 'Status unknown', live: false, showDot: false };
  }
  switch (voice.condition.state) {
    case 'no_source':
    case 'off_air':
      return badge('Off air', false);
    case 'needs_admin':
      // Told before the event as well, when there is nothing yet to interrupt.
      return badge(voice.onAirStartedAt === null ? 'Off air' : 'Interrupted', false);
    case 'interrupted':
      return badge('Interrupted', false);
    case 'voice_muted':
    case 'source_muted':
      return badge('On air · muted', true);
    case 'starting':
      return badge('On air · starting', true);
    case 'waiting':
    case 'speaking':
    case 'ready':
      return badge('On air', true);
  }
}

const ADMIN_NOTES: Record<AdminReason, string> = {
  key_rejected:
    'Gemini rejected the key. Once it is replaced in AI settings, the voice comes back by itself.',
  no_key:
    'No Gemini key is saved. Once one is added in AI settings, the voice comes back by itself.',
  no_credit:
    'The Gemini account is out of credit. Once credit is added with Google, the voice comes back by itself.',
};

const sourceName = (source: VoiceSource) => source?.name ?? 'the source channel';

/** At the start of a sentence. */
const sourceTitle = (source: VoiceSource) => source?.name ?? 'The source channel';

function speakingNote({ guests, listeners, listeningIn }: ControlFacts): string {
  if (listeningIn && (guests === 'hidden' || listeners === 0)) {
    return 'Only you are hearing it. The voice stops when you do.';
  }
  return guests === 'hidden'
    ? 'The channel is hidden from guests.'
    : 'Guests hear the voice a little behind the speaker.';
}

export function controlMessage(facts: ControlFacts): ControlMessage {
  const { voice, guests } = facts;
  const hidden = guests === 'hidden';
  if (voice === null) {
    return {
      tone: 'destructive',
      title: 'This page lost its connection',
      note: 'The voice carries on without it. Mute works again once the page is back.',
    };
  }

  const { source, condition } = voice;
  switch (condition.state) {
    case 'no_source':
      return {
        tone: 'destructive',
        title: 'The source channel was deleted',
        note: 'Ask the admin to choose another source for this channel. It stays off air until then.',
      };
    case 'needs_admin':
      return {
        tone: 'destructive',
        title: 'Fetch the admin',
        note: ADMIN_NOTES[condition.reason],
      };
    case 'off_air':
      return plain(
        `Waiting for ${sourceName(source)} to go on air`,
        'The voice goes on air with it. There is nothing to do until then.',
      );
    case 'voice_muted':
      return plain(
        'This voice is muted',
        hidden
          ? 'You or another operator muted it. It stays muted until somebody unmutes it, even after a break.'
          : 'You or another operator muted it. Guests hear silence until somebody unmutes it, even after a break.',
      );
    case 'source_muted':
      return plain(
        `${sourceTitle(source)} is muted`,
        'The voice returns by itself when that channel is unmuted.',
      );
    case 'interrupted':
      return {
        tone: 'warn',
        title: 'Gemini is not answering',
        note: hidden
          ? 'Trying again by itself. Other channels are not affected.'
          : 'Trying again by itself. Guests are told that the voice is interrupted. Other channels are not affected.',
      };
    case 'starting':
      return plain('The voice is starting', 'The first words can take a few seconds.');
    case 'waiting':
      return plain(
        'The voice is ready',
        `It speaks as soon as somebody speaks on ${sourceName(source)}.`,
      );
    case 'speaking':
      return plain('Translating and speaking', speakingNote(facts));
    case 'ready':
      return hidden
        ? plain(
            'Ready, and hidden from guests',
            'Listen in to try the voice. Nothing is translated or charged until you do.',
          )
        : plain(
            'Ready, but nobody is listening',
            'Nothing is being translated or charged. The voice starts when the first guest presses Listen.',
          );
  }
}

const SOURCE_BADGES: Record<NonNullable<VoiceSource>['state'], StudioBadge> = {
  live: badge('On air', true),
  muted: badge('Muted', true),
  off: badge('Off air', false),
};

export function sourceBadge(source: NonNullable<VoiceSource>, connected: boolean): StudioBadge {
  return connected
    ? SOURCE_BADGES[source.state]
    : { label: 'Unknown', live: false, showDot: false };
}

/** Why listening in has nothing to play, or null when it can be pressed. */
export function listenInBlocker(voice: KnownVoice): string | null {
  switch (voice?.condition.state) {
    case undefined:
      return 'Possible once this page is back.';
    case 'no_source':
    case 'off_air':
      return 'Possible once the source is on air.';
    case 'voice_muted':
    case 'source_muted':
      return 'There is nothing to hear while it is muted.';
    case 'interrupted':
    case 'needs_admin':
      return 'Possible once the voice is back.';
    default:
      return null;
  }
}

/** Whether what this page was listening to is gone, rather than silent for a while. */
export function endsListenIn(voice: KnownVoice): boolean {
  return (
    voice === null ||
    voice.onAirStartedAt === null ||
    voice.condition.state === 'no_source' ||
    voice.condition.state === 'off_air'
  );
}

export interface ListenInCopy {
  state: 'off' | 'starting' | 'playing' | 'silent';
  title: string;
  note: string;
}

export function listenInCopy({
  voice,
  listening,
  receiving,
  failed,
}: {
  voice: KnownVoice;
  listening: boolean;
  /** The voice's audio reaches this page. */
  receiving: boolean;
  /** This page gave up on receiving any audio. */
  failed: boolean;
}): ListenInCopy {
  const blocker = listenInBlocker(voice);
  if (!listening) {
    return {
      state: 'off',
      title: 'Check it by ear',
      note:
        blocker ??
        (voice?.condition.state === 'ready'
          ? 'Only you hear this. It starts the voice, and that time is charged.'
          : 'Only you hear this. Guests notice nothing.'),
    };
  }
  if (blocker !== null) {
    return { state: 'silent', title: 'You are listening in', note: blocker };
  }
  if (failed) {
    return {
      state: 'silent',
      title: 'No audio reaches this page',
      note: 'Reload it to try again. Guests are not affected.',
    };
  }
  if (!receiving || voice?.condition.state === 'starting' || voice?.condition.state === 'ready') {
    return {
      state: 'starting',
      title: 'Starting for you…',
      note: 'The first words can take a few seconds.',
    };
  }
  return {
    state: 'playing',
    title: 'You are listening in',
    note: 'Only you hear this. Stopping changes nothing for guests.',
  };
}

const NO_WORDS = 'No words yet';

export function voiceTextCopy(voice: KnownVoice): Pick<AiTextCopy, 'tone' | 'empty' | 'fault'> {
  if (voice === null) {
    return {
      tone: 'destructive',
      empty: {
        title: 'This page lost its connection',
        note: 'Words appear again once the page is back.',
      },
      fault: {
        lead: 'This page lost its connection.',
        note: 'The voice may have said more than this.',
      },
    };
  }
  const quiet = (note: string) =>
    ({ tone: 'neutral', empty: { title: NO_WORDS, note }, fault: null }) as const;

  switch (voice.condition.state) {
    case 'no_source':
      return quiet('They appear once this channel has a source again and somebody listens.');
    case 'off_air':
      return quiet('They appear once the source is on air and somebody listens.');
    case 'voice_muted':
    case 'source_muted':
      return {
        tone: 'neutral',
        empty: { title: NO_WORDS, note: 'Nothing is being translated while it is muted.' },
        fault: { lead: 'Muted.', note: 'Nothing is being translated, so no new words arrive.' },
      };
    case 'interrupted':
      return {
        tone: 'warn',
        empty: { title: 'Gemini is not answering', note: 'Words appear when the voice is back.' },
        fault: {
          lead: 'Gemini is not answering.',
          note: 'New words arrive when the voice is back.',
        },
      };
    case 'needs_admin':
      return {
        tone: 'destructive',
        empty: { title: 'Fetch the admin', note: 'Words appear when the voice is back.' },
        fault: { lead: 'Fetch the admin.', note: 'New words arrive when the voice is back.' },
      };
    case 'starting':
      return {
        tone: 'neutral',
        empty: { title: 'The voice is starting', note: 'The first words can take a few seconds.' },
        fault: null,
      };
    case 'waiting':
    case 'speaking':
      return quiet(`They appear as soon as somebody speaks on ${sourceName(voice.source)}.`);
    case 'ready':
      return quiet('The voice only runs while somebody listens. To check it now, listen in.');
  }
}

export function voiceTextInvitation(targetLanguage: string | undefined): string {
  return targetLanguage === undefined
    ? 'The words, as the voice speaks them.'
    : `The ${languageName(targetLanguage)} words, as the voice speaks them.`;
}
