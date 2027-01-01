import type { ReportCategory } from '@hallspeak/contract/socket';
import type { VoiceFacts } from './listen-state';
import { REPORT_CATEGORIES, reportAgeLabel } from './reports';

/** The same two minutes the server enforces, so the two never disagree visibly. */
export const REPORT_DISABLE_MS = 2 * 60 * 1000;

/** Below this the listener's own volume is the likelier cause than the broadcast. */
export const LOW_VOLUME = 40;

export type SentMap = Partial<Record<ReportCategory, number>>;

export interface ReportRowState {
  key: ReportCategory;
  label: string;
  disabled: boolean;
  /** The right-hand label: what was sent and when, or what is happening to it now. */
  note: string;
}

export interface ReportListInput {
  sent: SentMap;
  /** The category whose send is outstanding; every row is inert while one is. */
  pending: ReportCategory | null;
  /** The reason the last send was refused, on the row it was refused for. */
  failed: { category: ReportCategory; message: string } | null;
  live: boolean;
  now: number;
}

export function reportRows({
  sent,
  pending,
  failed,
  live,
  now,
}: ReportListInput): ReportRowState[] {
  return REPORT_CATEGORIES.map(({ key, label }) => {
    const at = sent[key];
    const recent = at !== undefined && now - at < REPORT_DISABLE_MS;
    return {
      key,
      label,
      // Not live means there is nobody to tell; a send in flight means one at a time.
      disabled: !live || recent || pending !== null,
      note: rowNote({ key, pending, failed, recent, at, now }),
    };
  });
}

function rowNote({
  key,
  pending,
  failed,
  recent,
  at,
  now,
}: {
  key: ReportCategory;
  pending: ReportCategory | null;
  failed: ReportListInput['failed'];
  recent: boolean;
  at: number | undefined;
  now: number;
}): string {
  if (pending === key) {
    return 'Sending…';
  }
  if (failed?.category === key) {
    return failed.message;
  }
  if (recent && at !== undefined) {
    return `Sent ${reportAgeLabel(now - at)}`;
  }
  return '';
}

export interface SelfCheck {
  volumeLabel: string;
  volumeWarn: boolean;
  /** Whose voice the second row is about. */
  voiceOf: 'The interpreter' | 'The AI voice';
  voiceLabel: string;
  /** False when the mute state is unknown; the label is an em dash and never `Not muted`. */
  voiceKnown: boolean;
  voiceWarn: boolean;
}

/**
 * The two things a listener can check themselves, stated before the categories. A muted
 * state that is not yet known reads as an em dash: told the interpreter is unmuted, a
 * listener will report `silent` on the strength of it.
 */
export function selfCheck({
  volume,
  muted,
  live,
  kind,
  voice,
}: VoiceFacts & {
  /** Omitted by web, which has no system-volume reading. */
  volume?: number;
  muted: boolean | null;
  live: boolean;
}): SelfCheck {
  const volumeLabel = volume === undefined ? '—' : `${Math.round(volume)}%`;
  const volumeWarn = volume !== undefined && volume < LOW_VOLUME;

  const voiceOf = kind === 'ai_voice' ? 'The AI voice' : 'The interpreter';

  // Nobody broadcasting outranks any mute state: there is no voice to be muted.
  if (!live) {
    return {
      volumeLabel,
      volumeWarn,
      voiceOf,
      voiceLabel: 'Not broadcasting',
      voiceKnown: true,
      voiceWarn: true,
    };
  }
  if (kind === 'ai_voice' && voice === 'interrupted' && muted !== true) {
    return {
      volumeLabel,
      volumeWarn,
      voiceOf,
      voiceLabel: 'Interrupted',
      voiceKnown: true,
      voiceWarn: true,
    };
  }

  return {
    volumeLabel,
    volumeWarn,
    voiceOf,
    voiceLabel: muted === null ? '—' : muted ? 'Muted' : 'Not muted',
    voiceKnown: muted !== null,
    voiceWarn: muted === true,
  };
}
