import { describe, expect, it } from 'vitest';
import { voiceAudienceNotice } from './ai-key-removal';

const channel = (id: number, kind: 'interpreted' | 'ai_voice') => ({ id, kind }) as never;
const events = [
  { channels: [channel(1, 'interpreted'), channel(2, 'ai_voice')] },
  { channels: [channel(3, 'ai_voice')] },
];
const live = (listeners: Record<number, number>, known = true) => ({
  known,
  channels: new Map(
    Object.entries(listeners).map(([id, count]) => [Number(id), { listeners: count }]),
  ),
});

describe('voiceAudienceNotice', () => {
  it('counts the guests of AI voices in every event, and nobody else', () => {
    expect(voiceAudienceNotice(events, live({ 1: 40, 2: 14, 3: 9 }))).toEqual({
      tone: 'live',
      message: '23 guests are listening to an AI voice right now.',
    });
    expect(voiceAudienceNotice(events, live({ 2: 1 }))?.message).toBe(
      '1 guest is listening to an AI voice right now.',
    );
  });

  it('says nothing when nobody listens to an AI voice', () => {
    expect(voiceAudienceNotice(events, live({ 1: 40 }))).toBeNull();
  });

  it('says so when the number is unknown', () => {
    const unknown = { tone: 'unknown', message: expect.stringContaining('could not be checked') };
    expect(voiceAudienceNotice(events, live({}, false))).toEqual(unknown);
    expect(voiceAudienceNotice(undefined, live({ 2: 14 }))).toEqual(unknown);
  });
});
