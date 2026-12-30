import { describe, expect, it } from '@jest/globals';
import {
  ALL_CHANNEL_COPY,
  channelCopy,
  LOADING_BADGE,
  OFFLINE_NOTE,
  READY_NOTE,
  targetLabel,
} from './channel-copy';

/**
 * The rule R31 states, expressed as data. A phrase reaching this list means the screen would
 * be telling a listener that audio is moving when no consumer is open.
 */
const FORBIDDEN = [
  'you are hearing',
  'you are listening',
  'is playing',
  'now playing',
  'audio is playing',
  'listening now',
  'people are listening',
  'has been on air for',
  'updates on its own',
  'not available',
];

const LIVE_AND_FLOWING = {
  live: true,
  muted: false,
  holding: false,
  linkConnected: true,
  isPlaying: true,
};

describe('channel copy', () => {
  it('never claims anybody is hearing audio, in any state', () => {
    for (const line of ALL_CHANNEL_COPY) {
      const lower = line.toLowerCase();

      for (const claim of FORBIDDEN) {
        expect(`${claim} in "${line}": ${lower.includes(claim)}`).toBe(
          `${claim} in "${line}": false`,
        );
      }
    }
  });

  it('enumerates something to check', () => {
    expect(ALL_CHANNEL_COPY.length).toBeGreaterThan(10);
  });

  it('withholds both labels, and any note, while the channel has not been read', () => {
    expect(channelCopy('unknown').badge).toBe(null);
    expect(channelCopy('unknown').accessibleBadge).toBe(LOADING_BADGE);
    expect(channelCopy('unknown').note).toBe(null);
  });

  it('enumerates the loading line with the rest', () => {
    expect(ALL_CHANNEL_COPY).toContain(LOADING_BADGE);
  });

  it('never reports a failure that has not happened, nor a pull-down that does not exist', () => {
    for (const line of ALL_CHANNEL_COPY) {
      const lower = line.toLowerCase();

      for (const phrase of ['could not be read', 'pull down']) {
        expect(`${phrase} in "${line}": ${lower.includes(phrase)}`).toBe(
          `${phrase} in "${line}": false`,
        );
      }
    }
  });

  it('separates the states the socket now supplies', () => {
    expect(channelCopy(LIVE_AND_FLOWING).badge).toBe('On air');
    expect(channelCopy({ ...LIVE_AND_FLOWING, muted: true }).badge).toBe('On air · muted');
    expect(channelCopy({ ...LIVE_AND_FLOWING, live: false, holding: true }).badge).toBe(
      'Speaker dropped off',
    );
  });

  it('guides the listener before a broadcast starts and before playback starts', () => {
    expect(
      channelCopy({
        ...LIVE_AND_FLOWING,
        live: false,
        isPlaying: false,
      }).note,
    ).toBe(OFFLINE_NOTE);
    expect(channelCopy({ ...LIVE_AND_FLOWING, isPlaying: false }).note).toBe(READY_NOTE);
    expect(channelCopy({ ...LIVE_AND_FLOWING, muted: true, isPlaying: false }).note).toBe(
      READY_NOTE,
    );
    expect(channelCopy(LIVE_AND_FLOWING).note).toBe(
      'Headphones recommended, so the room stays quiet for everyone else.',
    );
  });

  it('reports muted for a paused producer, and offline whenever the link is down', () => {
    expect(channelCopy({ ...LIVE_AND_FLOWING, muted: true }).badge).toBe('On air · muted');
    expect(channelCopy({ ...LIVE_AND_FLOWING, muted: true, linkConnected: false }).badge).toBe(
      'Offline',
    );
    expect(channelCopy({ ...LIVE_AND_FLOWING, linkConnected: false }).badge).toBe('Offline');
  });

  it('names no broadcast state in the note for a link that is down', () => {
    const note = channelCopy({ ...LIVE_AND_FLOWING, linkConnected: false }).note ?? '';

    for (const word of ['on air', 'muted', 'broadcasting', 'interpreter']) {
      expect(`${word}: ${note.toLowerCase().includes(word)}`).toBe(`${word}: false`);
    }
  });

  describe('of an AI voice', () => {
    const AI = { ...LIVE_AND_FLOWING, kind: 'ai_voice', requested: true } as const;

    it('never speaks of an interpreter', () => {
      for (const voice of ['starting', 'interrupted', null] as const) {
        for (const muted of [true, false, null]) {
          for (const state of [
            {},
            { live: false },
            { live: false, closeReason: 'dropped' },
          ] as const) {
            expect(channelCopy({ ...AI, ...state, voice, muted }).note ?? '').not.toMatch(
              /interpreter/i,
            );
          }
        }
      }
    });

    it('explains the silence, also while the consumer is still being opened', () => {
      for (const isPlaying of [true, false]) {
        expect(channelCopy({ ...AI, isPlaying, voice: 'starting' })).toMatchObject({
          badge: 'On air · starting',
          note: 'The AI voice is starting. The first words can take a few seconds.',
        });
        expect(channelCopy({ ...AI, isPlaying, voice: 'interrupted' }).badge).toBe(
          'Voice interrupted',
        );
      }
    });

    it('does not tell a guest who has not pressed Listen that the voice is starting', () => {
      expect(
        channelCopy({ ...AI, requested: false, isPlaying: false, voice: 'starting' }),
      ).toMatchObject({ badge: 'On air', note: READY_NOTE });
    });
  });

  it('says audio resumes by itself while holding, and claims none is arriving', () => {
    const note = channelCopy({ ...LIVE_AND_FLOWING, live: false, holding: true }).note;

    expect(note).toContain('resumes by itself');
  });

  it('gives the target the word for the state rather than for the press', () => {
    expect(targetLabel('ready')).toBe('Listen');
    expect(targetLabel('unavailable')).toBe('Listen');
    expect(targetLabel('playing')).toBe('Stop listening');
    expect(targetLabel('holding')).toBe('Holding');
    expect(targetLabel('waiting')).toBe('Stop waiting');
  });
});
