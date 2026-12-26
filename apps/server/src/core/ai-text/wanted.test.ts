import { describe, expect, it } from 'vitest';
import type { StreamFailure } from './provider';
import { type Viewer, viewerStatus, wantedStreams } from './wanted';

const viewer = (over: Partial<Viewer> = {}): Viewer => ({
  socketId: 'a',
  eventId: 1,
  channelId: 20,
  sourceId: 10,
  language: 'en',
  source: 'live',
  ...over,
});

describe('wantedStreams', () => {
  it('shares a stream between studios that need the same source and language', () => {
    const wanted = wantedStreams([viewer(), viewer({ socketId: 'b', channelId: 21 })], true);
    expect([...wanted.values()]).toEqual([
      { eventId: 1, sourceId: 10, language: 'en', transmitting: true },
    ]);
  });

  it('separates languages and sources', () => {
    const viewers = [viewer(), viewer({ language: 'de' }), viewer({ sourceId: 11 })];
    expect(wantedStreams(viewers, true).size).toBe(3);
  });

  it('wants nothing without a key, a viewer or an enabled source', () => {
    expect(wantedStreams([viewer()], false).size).toBe(0);
    expect(wantedStreams([], true).size).toBe(0);
    expect(wantedStreams([viewer({ source: 'closed' })], true).size).toBe(0);
  });

  it.each(['muted', 'off'] as const)('lets a stream wait while its source is %s', (source) => {
    expect([...wantedStreams([viewer({ source })], true).values()]).toMatchObject([
      { transmitting: false },
    ]);
  });
});

describe('viewerStatus', () => {
  it('puts the source before every provider problem', () => {
    expect(viewerStatus(viewer({ source: 'off' }), false, 'key_rejected')).toEqual({
      state: 'waiting',
    });
    expect(viewerStatus(viewer({ source: 'closed' }), true, undefined)).toEqual({
      state: 'waiting',
    });
    expect(viewerStatus(viewer({ source: 'muted' }), false, 'no_credit')).toEqual({
      state: 'source_muted',
    });
  });

  it('names a missing key', () => {
    expect(viewerStatus(viewer(), false, undefined)).toEqual({
      state: 'unavailable',
      reason: 'no_key',
    });
  });

  it('is starting until words arrive', () => {
    expect(viewerStatus(viewer(), true, undefined)).toEqual({ state: 'starting' });
    expect(viewerStatus(viewer(), true, 'starting')).toEqual({ state: 'starting' });
    expect(viewerStatus(viewer(), true, 'translating')).toEqual({ state: 'translating' });
  });

  it.each<[StreamFailure, string]>([
    ['key_rejected', 'key_rejected'],
    ['no_credit', 'no_credit'],
    ['refused', 'not_answering'],
    ['temporary', 'not_answering'],
    ['session_limit', 'not_answering'],
  ])('reports %s as %s', (failure, reason) => {
    expect(viewerStatus(viewer(), true, failure)).toEqual({ state: 'unavailable', reason });
  });
});
