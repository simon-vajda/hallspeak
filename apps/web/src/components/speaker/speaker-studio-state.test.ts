import type { ChannelStatusEntry } from '@hallspeak/client-core/channel';
import {
  isAudioConnected,
  type LinkState,
  linkLabel,
  type MediaHealth,
  resolveLinkState,
} from '@hallspeak/client-core/media';
import type { AnchoredHandover, SocketStatus } from '@hallspeak/client-core/socket';
import { SocketError } from '@hallspeak/contract/socket';
import { describe, expect, it } from 'vitest';
import {
  type BroadcastEnd,
  type BroadcastInput,
  type BroadcastState,
  broadcastState,
  guestAccess,
  hasLostClaim,
  isBroadcasting,
  isClaimMoved,
  isHandedOver,
  isHandingOver,
  listenTarget,
  onReconnect,
  preflightAction,
  producerDrop,
  studioBadge,
  studioMediaHealth,
  studioMute,
} from './speaker-studio-state';

const base: BroadcastInput = {
  goLivePressed: true,
  hasProducer: true,
  isMuted: false,
  displaced: false,
  handingOver: false,
  handedOver: false,
};

describe('broadcastState', () => {
  it('is pre-flight until Go live is pressed, whatever the producer says', () => {
    expect(broadcastState({ ...base, goLivePressed: false })).toBe('pre-flight');
    expect(broadcastState({ ...base, goLivePressed: false, hasProducer: false })).toBe(
      'pre-flight',
    );
  });

  it('is connecting after the press and before the producer exists', () => {
    expect(broadcastState({ ...base, hasProducer: false })).toBe('connecting');
  });

  it('is live only once a producer exists', () => {
    expect(broadcastState(base)).toBe('live');
    expect(isBroadcasting(broadcastState(base))).toBe(true);
  });

  it('stays out of live while there is no producer, so no copy can overclaim', () => {
    expect(isBroadcasting(broadcastState({ ...base, hasProducer: false }))).toBe(false);
  });

  it('mute does not clear the broadcast, and is not the same state as live', () => {
    const muted = broadcastState({ ...base, isMuted: true });

    expect(muted).toBe('muted');
    expect(isBroadcasting(muted)).toBe(false);
  });

  it('is displaced above everything else, including a live producer', () => {
    expect(broadcastState({ ...base, displaced: true })).toBe('displaced');
    expect(broadcastState({ ...base, displaced: true, hasProducer: false })).toBe('displaced');
  });
});

describe('onReconnect', () => {
  it('re-produces unmuted after an unmuted broadcast drops', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: { reason: 'dropped', muted: false },
        displaced: false,
        handoverKnown: false,
        handover: undefined,
      }),
    ).toEqual({ type: 're-produce', paused: false });
  });

  it('re-produces muted after a muted broadcast drops', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: { reason: 'dropped', muted: true },
        displaced: false,
        handoverKnown: false,
        handover: undefined,
      }),
    ).toEqual({ type: 're-produce', paused: true });
  });

  /**
   * The first Go live has no recorded end, and the producer does not exist yet. Reading
   * that as a drop re-produces paused and mutes the interpreter on the primary path.
   */
  it('does nothing when no drop was recorded, which is the first Go live', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: null,
        displaced: false,
        handoverKnown: false,
        handover: undefined,
      }),
    ).toEqual({
      type: 'none',
    });
  });

  it('does nothing after a deliberate end', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: { reason: 'deliberate' },
        displaced: false,
        handoverKnown: false,
        handover: undefined,
      }),
    ).toEqual({ type: 'none' });
  });

  it('does nothing when Go live was never pressed', () => {
    expect(
      onReconnect({
        goLivePressed: false,
        lastEnd: null,
        displaced: false,
        handoverKnown: false,
        handover: undefined,
      }),
    ).toEqual({
      type: 'none',
    });
  });

  /** The alternation loop the visible takeover exists to prevent. */
  it('never reclaims after being displaced', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: { reason: 'dropped', muted: false },
        displaced: true,
        handoverKnown: false,
        handover: undefined,
      }),
    ).toEqual({ type: 'none' });
  });
});

describe('producerDrop', () => {
  const gone = {
    hadProducer: true,
    hasProducer: false,
    goLivePressed: true,
    lastEnd: null,
    displaced: false,
    muted: false,
  };

  it('records a producer that disappeared from a wanted broadcast, in its mute state', () => {
    for (const muted of [true, false]) {
      expect(producerDrop({ ...gone, muted })).toEqual({ reason: 'dropped', muted });
    }
  });

  it('leads to a restart in the same mute state', () => {
    for (const muted of [true, false]) {
      expect(
        onReconnect({
          goLivePressed: true,
          lastEnd: producerDrop({ ...gone, muted }),
          displaced: false,
          handoverKnown: true,
          handover: held({ holder: 'self', role: 'live' }),
        }),
      ).toEqual({ type: 're-produce', paused: muted });
    }
  });

  it('records nothing on a first Go live, which has no producer yet', () => {
    expect(producerDrop({ ...gone, hadProducer: false })).toBeNull();
  });

  it('records nothing while the producer is still there', () => {
    expect(producerDrop({ ...gone, hasProducer: true })).toBeNull();
  });

  it('records nothing once the broadcast is over, however it ended', () => {
    expect(producerDrop({ ...gone, lastEnd: { reason: 'deliberate' } })).toBeNull();
    expect(producerDrop({ ...gone, displaced: true })).toBeNull();
    // A completed handover returns to pre-flight in the same update that drops the producer.
    expect(producerDrop({ ...gone, goLivePressed: false })).toBeNull();
  });

  it('leaves a drop that is already recorded alone', () => {
    expect(
      producerDrop({ ...gone, lastEnd: { reason: 'dropped', muted: true }, muted: false }),
    ).toBeNull();
  });
});

const held = (over: Partial<AnchoredHandover> = {}): AnchoredHandover => ({
  slug: 'english',
  holder: 'other',
  role: 'bystander',
  pending: false,
  canTakeOver: false,
  expiresAt: null,
  onAirStartedAt: null,
  ...over,
});

describe('preflightAction', () => {
  it('offers Go live when nobody holds the claim', () => {
    expect(
      preflightAction({ linkUp: true, handoverKnown: true, handover: held({ holder: 'none' }) }),
    ).toEqual({ type: 'go-live' });
  });

  it('offers Ready to go live when another studio holds it with nothing pending', () => {
    expect(preflightAction({ linkUp: true, handoverKnown: true, handover: held() })).toEqual({
      type: 'ready',
    });
  });

  it('waits, carrying the deadline the server anchored', () => {
    expect(
      preflightAction({
        linkUp: true,
        handoverKnown: true,
        handover: held({ role: 'waiting', pending: true, expiresAt: 1 }),
      }),
    ).toEqual({ type: 'waiting', expiresAt: 1 });
  });

  it('offers the takeover only when the server says so, never on its own clock', () => {
    expect(
      preflightAction({
        linkUp: true,
        handoverKnown: true,
        handover: held({ role: 'waiting', pending: true, expiresAt: 1, canTakeOver: true }),
      }),
    ).toEqual({ type: 'take-over' });
  });

  it('reports a request that belongs to another studio', () => {
    expect(
      preflightAction({
        linkUp: true,
        handoverKnown: true,
        handover: held({ pending: true }),
      }),
    ).toEqual({ type: 'pending-elsewhere' });
  });

  it('goes live once the claim has been granted to this studio', () => {
    expect(
      preflightAction({ linkUp: true, handoverKnown: true, handover: held({ role: 'granted' }) }),
    ).toEqual({ type: 'go-live' });
  });

  /** An unknown reading is not a negative one: it must never collapse to `go-live`. */
  it('withholds while the link is down or the snapshot has not been heard', () => {
    expect(preflightAction({ linkUp: false, handoverKnown: true, handover: held() })).toEqual({
      type: 'unknown',
    });
    expect(preflightAction({ linkUp: true, handoverKnown: false, handover: held() })).toEqual({
      type: 'unknown',
    });
    expect(preflightAction({ linkUp: true, handoverKnown: true, handover: undefined })).toEqual({
      type: 'unknown',
    });
  });
});

describe('isHandingOver', () => {
  it('is the snapshot saying this studio is on its way out', () => {
    expect(
      isHandingOver({
        confirmed: true,
        handoverKnown: true,
        handover: held({ holder: 'self', role: 'handing-over' }),
      }),
    ).toBe(true);
  });

  it('ends when the claim has moved', () => {
    expect(
      isHandingOver({
        confirmed: true,
        handoverKnown: true,
        handover: held({ holder: 'other', role: 'bystander' }),
      }),
    ).toBe(false);
  });

  it('ends when the studio is live again, which is a handover that was called off', () => {
    expect(
      isHandingOver({
        confirmed: true,
        handoverKnown: true,
        handover: held({ holder: 'self', role: 'live' }),
      }),
    ).toBe(false);
  });

  it('holds the press while no snapshot has been heard', () => {
    expect(isHandingOver({ confirmed: true, handoverKnown: false, handover: undefined })).toBe(
      true,
    );
    expect(isHandingOver({ confirmed: false, handoverKnown: false, handover: undefined })).toBe(
      false,
    );
  });
});

describe('broadcastState during a handover', () => {
  it('stays on air and out of live, so nothing overclaims mid-swap', () => {
    const state = broadcastState({ ...base, handingOver: true });

    expect(state).toBe('handing-over');
    expect(isBroadcasting(state)).toBe(false);
  });

  it('does not reach it before the producer exists', () => {
    expect(broadcastState({ ...base, hasProducer: false, handingOver: true })).toBe('connecting');
  });
});

describe('onReconnect with a handover snapshot', () => {
  const dropped: BroadcastEnd = { reason: 'dropped', muted: true };

  it('returns to pre-flight when the claim moved away while this studio was gone', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: dropped,
        displaced: false,
        handoverKnown: true,
        handover: held(),
      }),
    ).toEqual({ type: 'to-pre-flight' });
  });

  it('re-produces in the recorded mute state when this studio still holds the claim', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: dropped,
        displaced: false,
        handoverKnown: true,
        handover: held({ holder: 'self', role: 'live' }),
      }),
    ).toEqual({ type: 're-produce', paused: true });
  });

  it('produces unmuted on a grant, because a handover carries no mute state across', () => {
    expect(
      onReconnect({
        goLivePressed: false,
        lastEnd: dropped,
        displaced: false,
        handoverKnown: true,
        handover: held({ role: 'granted' }),
      }),
    ).toEqual({ type: 're-produce', paused: false });
  });

  it('keeps producing while the swap is in flight', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: dropped,
        displaced: false,
        handoverKnown: true,
        handover: held({ holder: 'self', role: 'handing-over' }),
      }),
    ).toEqual({ type: 're-produce', paused: true });
  });

  it('withholds rather than guessing when the snapshot has not been heard', () => {
    expect(
      onReconnect({
        goLivePressed: true,
        lastEnd: dropped,
        displaced: false,
        handoverKnown: false,
        handover: undefined,
      }),
    ).toEqual({ type: 're-produce', paused: true });
  });
});

describe('studioMute', () => {
  const status = (over: Partial<ChannelStatusEntry> = {}): ChannelStatusEntry => ({
    online: true,
    muted: false,
    producerId: 'own',
    incomingProducerId: null,
    revision: 1,
    ...over,
  });
  const settled = {
    linkUp: true,
    producerId: 'own',
    settledProducerId: 'own',
    channelStatus: status(),
    localMuted: false,
    requestPending: false,
  };

  it('shows a press at once, before the server has answered it', () => {
    for (const localMuted of [true, false]) {
      expect(
        studioMute({
          ...settled,
          localMuted,
          requestPending: true,
          channelStatus: status({ muted: !localMuted }),
        }),
      ).toEqual({ muted: localMuted, settles: false, resend: false });
    }
  });

  it('uses the local state without a producer, whatever a colleague did', () => {
    expect(
      studioMute({
        ...settled,
        producerId: null,
        channelStatus: status({ producerId: 'colleague', muted: true }),
      }).muted,
    ).toBe(false);
  });

  it("uses the local state while the channel still names the colleague's producer", () => {
    for (const localMuted of [true, false]) {
      expect(
        studioMute({
          ...settled,
          settledProducerId: null,
          localMuted,
          channelStatus: status({
            producerId: 'colleague',
            incomingProducerId: 'own',
            muted: !localMuted,
          }),
        }),
      ).toEqual({ muted: localMuted, settles: false, resend: false });
    }
  });

  it('follows the server for its own producer on a working link', () => {
    expect(studioMute({ ...settled, channelStatus: status({ muted: true }) }).muted).toBe(true);
  });

  it('keeps and resends the local state when the first snapshot of its producer disagrees', () => {
    for (const localMuted of [true, false]) {
      expect(
        studioMute({
          ...settled,
          settledProducerId: null,
          localMuted,
          channelStatus: status({ muted: !localMuted }),
        }),
      ).toEqual({ muted: localMuted, settles: false, resend: true });
    }
  });

  it('settles on the first snapshot that agrees', () => {
    expect(studioMute({ ...settled, settledProducerId: null })).toEqual({
      muted: false,
      settles: true,
      resend: false,
    });
  });

  it('prefers the local state while the link cannot be used', () => {
    expect(studioMute({ ...settled, linkUp: false, localMuted: true }).muted).toBe(true);
  });

  it('uses the local state until the server has said anything', () => {
    for (const channelStatus of [undefined, status({ muted: null })]) {
      expect(studioMute({ ...settled, localMuted: true, channelStatus }).muted).toBe(true);
    }
  });
});

describe('isClaimMoved', () => {
  it('recognises the produce refusal that means another studio took the channel', () => {
    expect(isClaimMoved(new SocketError('channel_taken', 'Another interpreter is on air.'))).toBe(
      true,
    );
  });

  it('is not any other socket failure', () => {
    expect(isClaimMoved(new SocketError('not_found', 'No such channel.'))).toBe(false);
    expect(isClaimMoved(new Error('channel_taken'))).toBe(false);
  });
});

describe('hasLostClaim', () => {
  const live = { goLivePressed: true, displaced: false, handoverKnown: true };

  it("keeps a granted studio on air while the claim is still the outgoing one's", () => {
    // The regression: the claim moves at promotion, so the studio the server just handed
    // the channel to reads `holder: 'other'` for the whole swap window. Returning to
    // pre-flight here drops the producer in the same tick it went live, and the server
    // promotes what nobody is feeding over the colleague it replaced.
    expect(hasLostClaim({ ...live, handover: held({ role: 'granted' }) })).toBe(false);
  });

  it('returns the previous holder to pre-flight once the claim has moved', () => {
    expect(hasLostClaim({ ...live, handover: held({ role: 'bystander' }) })).toBe(true);
  });

  it('keeps a studio that still holds the claim', () => {
    expect(hasLostClaim({ ...live, handover: held({ holder: 'self', role: 'live' }) })).toBe(false);
    expect(
      hasLostClaim({ ...live, handover: held({ holder: 'self', role: 'handing-over' }) }),
    ).toBe(false);
    expect(hasLostClaim({ ...live, handover: held({ holder: 'none' }) })).toBe(false);
  });

  it('withholds on an unknown snapshot rather than dropping the broadcast', () => {
    expect(hasLostClaim({ ...live, handoverKnown: false, handover: held() })).toBe(false);
    expect(hasLostClaim({ ...live, handover: undefined })).toBe(false);
  });

  it('does not apply to a studio that never went live, or to a displaced one', () => {
    expect(hasLostClaim({ ...live, goLivePressed: false, handover: held() })).toBe(false);
    expect(hasLostClaim({ ...live, displaced: true, handover: held() })).toBe(false);
  });
});

describe('a handover this studio gave away', () => {
  const broadcast = {
    goLivePressed: true,
    displaced: false,
    handoverKnown: true,
    heldClaim: true,
  };

  it('is over once the claim has moved, whether it was confirmed or forced', () => {
    expect(isHandedOver({ ...broadcast, handover: held({ role: 'bystander' }) })).toBe(true);
    expect(
      broadcastState({ ...base, goLivePressed: false, hasProducer: false, handedOver: true }),
    ).toBe('handed-over');
  });

  it('is not over while the swap is in flight, nor after one that was called off', () => {
    expect(
      isHandedOver({ ...broadcast, handover: held({ holder: 'self', role: 'handing-over' }) }),
    ).toBe(false);
    expect(isHandedOver({ ...broadcast, handover: held({ holder: 'self', role: 'live' }) })).toBe(
      false,
    );
  });

  it('is not one when the broadcast was ended here first, even with a colleague waiting', () => {
    const ended = { ...broadcast, goLivePressed: false };
    expect(isHandedOver({ ...ended, handover: held({ holder: 'none' }) })).toBe(false);
    expect(isHandedOver({ ...ended, handover: held({ role: 'bystander' }) })).toBe(false);
    expect(broadcastState({ ...base, goLivePressed: false })).toBe('pre-flight');
  });

  it('is not one for a studio that never held the channel', () => {
    expect(isHandedOver({ ...broadcast, heldClaim: false, handover: held() })).toBe(false);
  });

  it('gives way to an organiser ending the session', () => {
    expect(
      broadcastState({ ...base, goLivePressed: false, handedOver: true, displaced: true }),
    ).toBe('displaced');
  });

  it('leaves for pre-flight without starting a broadcast', () => {
    expect(broadcastState({ ...base, goLivePressed: false, handedOver: false })).toBe('pre-flight');
    expect(
      onReconnect({
        goLivePressed: false,
        lastEnd: null,
        displaced: false,
        handoverKnown: true,
        handover: held(),
      }),
    ).toEqual({ type: 'none' });
  });

  it('listens on the guest page of the same channel, without the speaker code', () => {
    expect(listenTarget('open', '123456', 'espanol')).toEqual({
      to: '/events/$pin/$slug',
      params: { pin: '123456', slug: 'espanol' },
      search: {},
    });
  });

  it('offers no guest page where guests have none or it is not known yet', () => {
    expect(listenTarget('hidden', '123456', 'espanol')).toBeNull();
    expect(listenTarget('unknown', '123456', 'espanol')).toBeNull();
  });
});

describe('studioMediaHealth', () => {
  it('counts a connected transport only together with a producer', () => {
    expect(studioMediaHealth('connected', true)).toBe('connected');
    expect(studioMediaHealth('connected', false)).toBe('connecting');
  });

  it('passes every other reading through', () => {
    for (const health of ['idle', 'connecting', 'trouble', 'failed'] as const) {
      expect(studioMediaHealth(health, true)).toBe(health);
      expect(studioMediaHealth(health, false)).toBe(health);
    }
  });
});

describe('studioBadge', () => {
  const CONNECTED: LinkState = { kind: 'connected' };
  const ON_AIR_SCREEN: BroadcastState[] = ['connecting', 'live', 'muted', 'handing-over'];

  it('reads pre-flight as off air with no dot', () => {
    expect(studioBadge('pre-flight', { kind: 'idle' })).toEqual({
      label: 'Off air',
      live: false,
      showDot: false,
    });
  });

  it('reads a producer whose audio is connected as on air', () => {
    expect(studioBadge('live', CONNECTED)).toEqual({ label: 'On air', live: true, showDot: true });
    expect(studioBadge('muted', { kind: 'flowing', grade: 'poor' })).toEqual({
      label: 'On air · muted',
      live: true,
      showDot: true,
    });
    expect(studioBadge('handing-over', CONNECTED)).toMatchObject({ label: 'On air', live: true });
  });

  it('withholds on air from a producer whose audio has not connected yet', () => {
    for (const state of ON_AIR_SCREEN) {
      for (const usable of [true, false]) {
        expect(studioBadge(state, { kind: 'connecting', usable })).toEqual({
          label: 'Going live…',
          live: false,
          showDot: true,
        });
      }
    }
  });

  it('reads lost audio as reconnecting, with or without a producer', () => {
    for (const state of ON_AIR_SCREEN) {
      for (const usable of [true, false]) {
        expect(studioBadge(state, { kind: 'reconnecting', usable })).toEqual({
          label: 'Reconnecting…',
          live: false,
          showDot: true,
        });
      }
    }
  });

  it('reads a link that ended for good as off air', () => {
    for (const state of ON_AIR_SCREEN) {
      expect(studioBadge(state, { kind: 'lost' })).toEqual({
        label: 'Off air',
        live: false,
        showDot: false,
      });
    }
  });

  it('never contradicts the connection line', () => {
    const sockets: SocketStatus[] = ['connecting', 'connected', 'lost', 'error'];
    const healths: MediaHealth[] = ['idle', 'connecting', 'connected', 'trouble', 'failed'];
    const flags = [true, false];
    const seen = new Set<string>();

    for (const socketStatus of sockets) {
      for (const health of healths) {
        for (const hasProducer of flags) {
          for (const audioHasConnected of flags) {
            for (const isMuted of flags) {
              for (const handingOver of flags) {
                const link = resolveLinkState({
                  socketStatus,
                  hasConnected: true,
                  mediaHealth: studioMediaHealth(health, hasProducer),
                  stats: null,
                  mediaWanted: true,
                  audioHasConnected,
                });
                const state = broadcastState({ ...base, hasProducer, isMuted, handingOver });
                const badge = studioBadge(state, link);
                const onAir = /^On air/.test(badge.label);

                expect(onAir).toBe(isAudioConnected(link));
                expect(badge.live).toBe(onAir);
                seen.add(`${badge.label} | ${linkLabel(link)}`);
              }
            }
          }
        }
      }
    }

    expect([...seen].sort()).toEqual([
      'Going live… | Connecting…',
      'Off air | Connection lost',
      'On air | Connected',
      'On air · muted | Connected',
      'Reconnecting… | Reconnecting…',
    ]);
  });
});

describe('guestAccess', () => {
  it('tells a hidden channel, a visible one and one it has not heard about apart', () => {
    expect(guestAccess({ hidden: true, aiText: null })).toBe('hidden');
    expect(guestAccess({ hidden: false, aiText: null })).toBe('open');
    expect(guestAccess(null)).toBe('unknown');
  });
});
