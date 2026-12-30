import type { ChannelStatusEntry } from '@hallspeak/client-core/channel';
import { describe, expect, it } from 'vitest';
import { listedOnline, visitStatus } from './guest-channel-status';

const muted: ChannelStatusEntry = {
  online: true,
  muted: true,
  producerId: 'p1',
  incomingProducerId: null,
  reason: 'dropped',
  revision: 3,
};

const offline: ChannelStatusEntry = {
  online: false,
  muted: false,
  producerId: null,
  incomingProducerId: null,
  reason: 'ended',
  revision: 2,
};

describe('visitStatus', () => {
  it('withholds a held mute and close reason until the join is answered', () => {
    expect(visitStatus({ held: muted, httpOnline: true, joined: false })).toEqual({
      online: true,
      muted: null,
      producerId: 'p1',
      incomingProducerId: null,
    });
  });

  it('shows the held status unchanged once the join is answered', () => {
    expect(visitStatus({ held: muted, httpOnline: true, joined: true })).toBe(muted);
  });

  it('withholds what an AI voice was doing until the join is answered', () => {
    const interrupted: ChannelStatusEntry = { ...muted, muted: false, voice: 'interrupted' };
    expect(visitStatus({ held: interrupted, httpOnline: true, joined: false }).voice).toBe(
      undefined,
    );
    expect(visitStatus({ held: interrupted, httpOnline: true, joined: true }).voice).toBe(
      'interrupted',
    );
  });

  it('keeps an offline channel offline and unmuted before the join is answered', () => {
    expect(visitStatus({ held: offline, httpOnline: true, joined: false })).toEqual({
      online: false,
      muted: false,
      producerId: null,
      incomingProducerId: null,
    });
  });

  it('falls back to the HTTP answer when the socket has said nothing', () => {
    expect(visitStatus({ held: undefined, httpOnline: true, joined: false })).toMatchObject({
      online: true,
      muted: null,
    });
    expect(visitStatus({ held: undefined, httpOnline: false, joined: false })).toMatchObject({
      online: false,
      muted: false,
    });
  });
});

describe('listedOnline', () => {
  it('uses HTTP when the socket has not reported a change on this connection', () => {
    expect(listedOnline({ ...muted, revision: 0 }, false)).toBe(false);
    expect(listedOnline({ ...offline, revision: 0 }, true)).toBe(true);
    expect(listedOnline(undefined, true)).toBe(true);
  });

  it('uses the socket once it has reported a change', () => {
    expect(listedOnline({ ...muted, revision: 1 }, false)).toBe(true);
    expect(listedOnline({ ...offline, revision: 1 }, true)).toBe(false);
  });
});
