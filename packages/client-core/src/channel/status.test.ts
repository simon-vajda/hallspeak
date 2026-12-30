import { describe, expect, it } from 'vitest';
import {
  applyJoinStatus,
  applyRealtimeStatus,
  beginChannelJoin,
  channelStatusFromHttp,
  initialChannelStatuses,
  projectOnlineStatuses,
  resetStatusOrdering,
  rollbackMutedAfterFailure,
} from './status';

describe('channel status reconciliation', () => {
  it('uses HTTP only for liveness, leaving mute and producer identity unknown', () => {
    expect(channelStatusFromHttp(true)).toEqual({
      online: true,
      muted: null,
      producerId: null,
      incomingProducerId: null,
    });
    expect(channelStatusFromHttp(false)).toEqual({
      online: false,
      muted: false,
      producerId: null,
      incomingProducerId: null,
    });
  });

  it('lets a join acknowledgement correct an HTTP status that became stale', () => {
    const started = beginChannelJoin(initialChannelStatuses, 'english', true);
    const reconciled = applyJoinStatus(started.state, started.ticket, {
      online: true,
      muted: true,
      producerId: 'p1',
      incomingProducerId: null,
    });

    expect(reconciled.channels.english).toMatchObject({ online: true, muted: true });
  });

  it('does not let a delayed join acknowledgement overwrite newer realtime status', () => {
    const started = beginChannelJoin(initialChannelStatuses, 'english', true);
    const realtime = applyRealtimeStatus(started.state, 'english', {
      online: true,
      muted: true,
      producerId: 'p1',
      incomingProducerId: null,
    });
    const delayed = applyJoinStatus(realtime, started.ticket, {
      online: true,
      muted: false,
      producerId: 'p1',
      incomingProducerId: null,
    });

    expect(delayed).toBe(realtime);
    expect(delayed.channels.english).toMatchObject({ online: true, muted: true });
  });

  it('clears muted whenever the authoritative producer becomes offline', () => {
    const muted = applyRealtimeStatus(initialChannelStatuses, 'english', {
      online: true,
      muted: true,
      producerId: 'p1',
      incomingProducerId: null,
    });

    expect(
      applyRealtimeStatus(muted, 'english', {
        online: false,
        muted: true,
        producerId: null,
        incomingProducerId: null,
        reason: 'ended',
      }).channels.english,
    ).toMatchObject({ online: false, muted: false, reason: 'ended' });
  });

  it('stores a close reason without changing the online projection', () => {
    const closed = applyRealtimeStatus(initialChannelStatuses, 'english', {
      online: false,
      muted: false,
      producerId: null,
      incomingProducerId: null,
      reason: 'dropped',
    });

    expect(closed.channels.english).toMatchObject({
      online: false,
      muted: false,
      reason: 'dropped',
      revision: 1,
    });
    expect(projectOnlineStatuses(closed.channels)).toEqual({ english: false });
  });

  it('projects selector liveness from the same status entries regardless of mute', () => {
    const muted = applyRealtimeStatus(initialChannelStatuses, 'english', {
      online: true,
      muted: true,
      producerId: 'p1',
      incomingProducerId: null,
    });
    const unmuted = applyRealtimeStatus(muted, 'english', {
      online: true,
      muted: false,
      producerId: 'p1',
      incomingProducerId: null,
    });
    const offline = applyRealtimeStatus(unmuted, 'spanish', {
      online: false,
      muted: true,
      producerId: null,
      incomingProducerId: null,
    });

    expect(projectOnlineStatuses(muted.channels)).toEqual({ english: true });
    expect(projectOnlineStatuses(offline.channels)).toEqual({ english: true, spanish: false });
  });

  it('makes online mute unknown again when a new connection starts', () => {
    const muted = applyRealtimeStatus(initialChannelStatuses, 'english', {
      online: true,
      muted: true,
      producerId: 'p1',
      incomingProducerId: null,
    });
    const reset = resetStatusOrdering(muted);

    expect(reset.connectionRevision).toBeGreaterThan(muted.connectionRevision);
    expect(reset.channels.english).toMatchObject({ online: true, muted: null, revision: 0 });
  });
});

describe('the state of an AI voice', () => {
  const online = { online: true, muted: false, producerId: 'p1', incomingProducerId: null };

  it('comes with a status or a join, and is unknown again after a reconnect', () => {
    const realtime = applyRealtimeStatus(initialChannelStatuses, 'german', {
      ...online,
      voice: 'interrupted',
    });
    expect(realtime.channels.german?.voice).toBe('interrupted');
    expect(resetStatusOrdering(realtime).channels.german).not.toHaveProperty('voice');

    const started = beginChannelJoin(initialChannelStatuses, 'german', true);
    const joined = applyJoinStatus(started.state, started.ticket, { ...online, voice: null });
    expect(joined.channels.german?.voice).toBeNull();
  });

  it('is left out where the server sent none', () => {
    const state = applyRealtimeStatus(initialChannelStatuses, 'english', online);
    expect(state.channels.english).toEqual({ ...online, revision: 1 });
  });
});

describe('failed mute control reconciliation', () => {
  it('keeps an interpreter muted when their pause is rejected, rather than reopening the mic', () => {
    // The local pause already stopped the audio and they believe they are muted. Undoing it
    // is the one failure they cannot hear.
    expect(
      rollbackMutedAfterFailure({
        requestRevision: 4,
        current: {
          online: true,
          muted: false,
          producerId: 'p1',
          incomingProducerId: null,
          revision: 4,
        },
      }),
    ).toBe(true);
  });

  it('restores the safe muted state when a resume is rejected without newer status', () => {
    expect(
      rollbackMutedAfterFailure({
        requestRevision: 4,
        current: {
          online: true,
          muted: true,
          producerId: 'p1',
          incomingProducerId: null,
          revision: 4,
        },
      }),
    ).toBe(true);
  });

  it('follows a newer authoritative status instead of undoing it', () => {
    expect(
      rollbackMutedAfterFailure({
        requestRevision: 4,
        current: {
          online: true,
          muted: true,
          producerId: 'p1',
          incomingProducerId: null,
          revision: 5,
        },
      }),
    ).toBe(true);
  });
});
