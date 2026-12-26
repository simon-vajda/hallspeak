import type { AiTextStatus } from '@hallspeak/contract/socket';

type Tone = 'live' | 'neutral' | 'warn' | 'destructive';

/** One state of the panel: beside the switch, in place of text, and under text if it is a fault. */
export interface AiTextCopy {
  tone: Tone;
  label: string;
  empty: { title: string; note: string };
  /** Null where the label says enough once there is text. */
  fault: { lead: string; note: string } | null;
}

type StatusKey =
  | Exclude<AiTextStatus['state'], 'unavailable'>
  | Extract<AiTextStatus, { state: 'unavailable' }>['reason'];

const UNAVAILABLE = 'Unavailable';
const AUDIO_SAFE = 'Audio is not affected.';
const MACHINE_TEXT = 'It is machine text, so names and numbers can be wrong.';

function starting(source: string): AiTextCopy['empty'] {
  return {
    title: 'Starting…',
    note: `${source} is on air. The first words can take a few seconds. ${MACHINE_TEXT}`,
  };
}

const COPY: Record<StatusKey, (source: string) => AiTextCopy> = {
  waiting: (source) => ({
    tone: 'neutral',
    label: 'Waiting for source',
    empty: {
      title: `Waiting for ${source} to go on air`,
      note: `Text appears here by itself. ${MACHINE_TEXT}`,
    },
    fault: null,
  }),
  starting: (source) => ({
    tone: 'neutral',
    label: 'Starting…',
    empty: starting(source),
    fault: null,
  }),
  translating: (source) => ({
    tone: 'live',
    label: 'Translating',
    empty: starting(source),
    fault: null,
  }),
  source_muted: (source) => ({
    tone: 'neutral',
    label: 'Source muted',
    empty: {
      title: `${source} is muted`,
      note: `Text starts by itself when the speaker’s channel is unmuted. ${MACHINE_TEXT}`,
    },
    fault: null,
  }),
  not_answering: () => ({
    tone: 'warn',
    label: UNAVAILABLE,
    empty: {
      title: 'The translation service is not answering',
      note: `Trying again by itself. ${AUDIO_SAFE}`,
    },
    fault: {
      lead: 'The translation service is not answering.',
      note: `Trying again by itself. ${AUDIO_SAFE}`,
    },
  }),
  key_rejected: () => ({
    tone: 'destructive',
    label: UNAVAILABLE,
    empty: {
      title: 'The translation service rejected the key',
      note: `The admin has to replace it in AI settings. ${AUDIO_SAFE}`,
    },
    fault: {
      lead: 'The translation service rejected the key.',
      note: `The admin has to replace it. ${AUDIO_SAFE}`,
    },
  }),
  no_key: () => ({
    tone: 'destructive',
    label: UNAVAILABLE,
    empty: {
      title: 'No provider key is saved',
      note: `The admin has to add one in AI settings. ${AUDIO_SAFE}`,
    },
    fault: {
      lead: 'No provider key is saved.',
      note: `The admin has to add one in AI settings. ${AUDIO_SAFE}`,
    },
  }),
  no_credit: () => ({
    tone: 'destructive',
    label: UNAVAILABLE,
    empty: {
      title: 'The translation account is out of credit',
      note: `The admin has to add credit with the provider. ${AUDIO_SAFE}`,
    },
    fault: {
      lead: 'The translation account is out of credit.',
      note: `The admin has to add credit. ${AUDIO_SAFE}`,
    },
  }),
};

/** The studio has not heard from the server, so nothing can be said about the source. */
const UNKNOWN: AiTextCopy = {
  tone: 'neutral',
  label: 'Connecting…',
  empty: {
    title: 'Connecting…',
    note: `Text appears here once the studio is connected. ${MACHINE_TEXT}`,
  },
  fault: null,
};

export function aiTextCopy(status: AiTextStatus | null, source: string): AiTextCopy {
  if (status === null) {
    return UNKNOWN;
  }
  return COPY[status.state === 'unavailable' ? status.reason : status.state](source);
}

export function aiTextOffNote(language: string): string {
  return `Shows what the speaker is saying, in ${language}. It is machine text and can be wrong.`;
}
