/**
 * The speaker studio's decisions, kept out of the component so they can be tested without a
 * browser.
 */

import type { ChannelStatusEntry } from '@hallspeak/client-core/channel';
import { isAudioConnected, type LinkState, type MediaHealth } from '@hallspeak/client-core/media';
import type { AnchoredHandover } from '@hallspeak/client-core/socket';
import { SocketError, type StudioSettings } from '@hallspeak/contract/socket';

/**
 * `live` is derived from a producer existing, never set optimistically on the click. It says
 * what the server has accepted, not that audio reaches it: `studioBadge` reads On air only
 * once the link has connected as well.
 *
 * `handing-over` is still transmitting: the outgoing interpreter keeps the air until the
 * incoming producer exists, so nothing goes silent in the swap.
 *
 * `displaced` is terminal rather than a shade of muted because another session owns the
 * speaker link and this one must not reclaim it. A handover is not displacement: it ends in
 * `handed-over`, which holds until the speaker leaves it for pre-flight, free to ask for the
 * channel again.
 */
export type BroadcastState =
  | 'pre-flight'
  | 'connecting'
  | 'live'
  | 'muted'
  | 'handing-over'
  | 'handed-over'
  | 'displaced';

export interface BroadcastInput {
  goLivePressed: boolean;
  hasProducer: boolean;
  isMuted: boolean;
  handingOver: boolean;
  handedOver: boolean;
  displaced: boolean;
}

export function broadcastState(input: BroadcastInput): BroadcastState {
  // A takeover ends this session outright; nothing below it can apply.
  if (input.displaced) {
    return 'displaced';
  }
  if (!input.goLivePressed) {
    return input.handedOver ? 'handed-over' : 'pre-flight';
  }
  if (!input.hasProducer) {
    return 'connecting';
  }
  if (input.handingOver) {
    return 'handing-over';
  }
  return input.isMuted ? 'muted' : 'live';
}

export function isBroadcasting(state: BroadcastState): boolean {
  return state === 'live';
}

/** What a studio may show about guests: a hidden channel has none, and unheard is not hidden. */
export type GuestAccess = 'open' | 'hidden' | 'unknown';

export function guestAccess(settings: StudioSettings | null): GuestAccess {
  if (settings === null) {
    return 'unknown';
  }
  return settings.hidden ? 'hidden' : 'open';
}

export interface StudioBadge {
  label: string;
  live: boolean;
  showDot: boolean;
}

const BADGE_LABEL: Record<BroadcastState, string> = {
  'pre-flight': 'Off air',
  connecting: 'Going live…',
  live: 'On air',
  muted: 'On air · muted',
  'handing-over': 'On air',
  'handed-over': 'Off air',
  displaced: 'Off air',
};

/**
 * The media health the studio reports. A transport kept from an earlier broadcast is already
 * connected while the next producer is still being requested, and nothing is sent until then.
 */
export function studioMediaHealth(health: MediaHealth, hasProducer: boolean): MediaHealth {
  return health === 'connected' && !hasProducer ? 'connecting' : health;
}

/**
 * This studio's state and nothing else: a colleague on the channel is an alert above the title,
 * never a badge that reads as this studio being live. The server accepts a producer before any
 * audio path exists, so On air waits for the link, and the badge names what the connection
 * line below it names.
 */
export function studioBadge(state: BroadcastState, link: LinkState): StudioBadge {
  if (
    state === 'pre-flight' ||
    state === 'handed-over' ||
    state === 'displaced' ||
    link.kind === 'lost'
  ) {
    return { label: BADGE_LABEL['pre-flight'], live: false, showDot: false };
  }
  if (link.kind === 'reconnecting') {
    return { label: 'Reconnecting…', live: false, showDot: true };
  }
  if (state === 'connecting' || !isAudioConnected(link)) {
    return { label: BADGE_LABEL.connecting, live: false, showDot: true };
  }
  return { label: BADGE_LABEL[state], live: true, showDot: true };
}

/**
 * How long a broadcast survives without connected audio, whether it never arrived or was lost.
 * Socket.IO retries forever, so without a deadline the studio sits on `Reconnecting…` with
 * nothing behind it; the same 30 seconds the listener holds for a dropped producer.
 */
export const LINK_DROP_GRACE_MS = 30_000;

/** Why the last broadcast stopped, including the state a dropped producer must restore. */
export type BroadcastEnd = { reason: 'deliberate' } | { reason: 'dropped'; muted: boolean };

export interface ProducerDropInput {
  hadProducer: boolean;
  hasProducer: boolean;
  goLivePressed: boolean;
  lastEnd: BroadcastEnd | null;
  displaced: boolean;
  muted: boolean;
}

/**
 * A producer that disappears while its broadcast is still wanted is a drop, whatever took it:
 * replacing a dead transport does, and the socket stays up throughout. Null when there is
 * nothing to record.
 */
export function producerDrop(input: ProducerDropInput): BroadcastEnd | null {
  const gone = input.hadProducer && !input.hasProducer;
  if (!gone || !input.goLivePressed || input.displaced || input.lastEnd !== null) {
    return null;
  }
  return { reason: 'dropped', muted: input.muted };
}

export interface ReconnectInput {
  goLivePressed: boolean;
  lastEnd: BroadcastEnd | null;
  displaced: boolean;
  handoverKnown: boolean;
  handover: AnchoredHandover | undefined;
}

export type ReconnectAction =
  | { type: 'none' }
  | { type: 're-produce'; paused: boolean }
  | { type: 'to-pre-flight' };

/**
 * After an involuntary drop the client rebuilds and restores the producer's mute state.
 * After a deliberate end it does nothing — a broadcast somebody chose to stop must not
 * restart itself because the Wi-Fi blinked.
 *
 * A drop must be positively recorded, never inferred from the absence of one. Treating
 * `lastEnd: null` as "not deliberate, so re-produce" fires on the very first Go live —
 * before the producer exists there is nothing to tell the two apart — and the interpreter
 * lands muted on the one path that has to just work.
 */
export function onReconnect(input: ReconnectInput): ReconnectAction {
  if (input.displaced) {
    return { type: 'none' };
  }

  const snapshot = input.handoverKnown ? input.handover : undefined;

  // A grant is the server handing this studio the channel, whether or not it was ever live
  // here. It produces unmuted: a handover carries no mute state across, so the incoming
  // interpreter starts where a Go live would have put them.
  if (snapshot?.role === 'granted') {
    return { type: 're-produce', paused: false };
  }
  if (!input.goLivePressed) {
    return { type: 'none' };
  }
  // The claim moved while this studio was away. Re-producing here is the alternation the
  // negotiated handover exists to prevent, so the studio goes back to pre-flight instead
  // and asks for the channel like any other newcomer.
  if (snapshot?.holder === 'other') {
    return { type: 'to-pre-flight' };
  }
  if (input.lastEnd?.reason !== 'dropped') {
    return { type: 'none' };
  }
  return { type: 're-produce', paused: input.lastEnd.muted };
}

export interface StudioMuteInput {
  linkUp: boolean;
  /** This studio's own producer. */
  producerId: string | null;
  /** The producer whose first snapshot has already agreed with this studio. */
  settledProducerId: string | null;
  channelStatus: ChannelStatusEntry | undefined;
  /** What the interpreter last pressed. */
  localMuted: boolean;
  /** A press the server has not answered yet, so its snapshot still shows the state before it. */
  requestPending: boolean;
}

export interface StudioMute {
  muted: boolean;
  /** The server's snapshot now agrees with this studio, so later ones may be followed. */
  settles: boolean;
  /** The server holds this studio's producer in the other state and has to be told again. */
  resend: boolean;
}

/**
 * Which mute state to show. The server's counts only on a working link and only for this
 * studio's own producer: during a swap the channel still names the colleague's, and a snapshot
 * from before the socket dropped describes a channel nobody is updating.
 *
 * The first snapshot naming this producer may predate a press made while it was opening, and
 * the server refuses an incoming studio's mute until the claim moves. So a disagreement there
 * is the server being behind, not news.
 */
export function studioMute(input: StudioMuteInput): StudioMute {
  const { channelStatus: status, localMuted, producerId } = input;
  const ownMuted =
    input.linkUp && producerId !== null && status?.online && status.producerId === producerId
      ? status.muted
      : null;
  if (ownMuted === null) {
    return { muted: localMuted, settles: false, resend: false };
  }
  if (ownMuted === localMuted) {
    return { muted: localMuted, settles: true, resend: false };
  }
  if (input.settledProducerId !== producerId) {
    return { muted: localMuted, settles: false, resend: true };
  }
  return {
    muted: input.requestPending ? localMuted : ownMuted,
    settles: false,
    resend: false,
  };
}

/** The handover snapshot as the studio holds it, with the flag saying it has been heard. */
export interface HandoverSnapshot {
  handoverKnown: boolean;
  handover: AnchoredHandover | undefined;
}

export interface PreflightInput extends HandoverSnapshot {
  linkUp: boolean;
}

/**
 * What the pre-flight screen offers. `unknown` is the screen withholding rather than
 * guessing, and must never collapse into `go-live`: an interpreter told to go live over a
 * colleague who is on air would cut them off with no negotiation at all.
 */
export type PreflightAction =
  | { type: 'go-live' }
  | { type: 'ready' }
  | { type: 'waiting'; expiresAt: number | null }
  | { type: 'take-over' }
  | { type: 'pending-elsewhere' }
  | { type: 'unknown' };

export function preflightAction(input: PreflightInput): PreflightAction {
  if (!input.linkUp || !input.handoverKnown || input.handover === undefined) {
    return { type: 'unknown' };
  }

  const { holder, role, pending, canTakeOver, expiresAt } = input.handover;

  // A grant is this studio's turn: it presses Go live like anyone holding the channel.
  if (role === 'granted' || holder !== 'other') {
    return { type: 'go-live' };
  }
  if (role === 'waiting') {
    // `canTakeOver` is the server's answer, never re-derived from `expiresAt`: a client
    // counting to zero on its own clock would offer a takeover the server refuses.
    return canTakeOver ? { type: 'take-over' } : { type: 'waiting', expiresAt };
  }
  return pending ? { type: 'pending-elsewhere' } : { type: 'ready' };
}

export interface HandingOverInput extends HandoverSnapshot {
  /** This studio's own confirm or forced departure, before the server has answered. */
  confirmed: boolean;
}

/**
 * The server owns the swap, so its snapshot decides as soon as one exists; the local press
 * only covers the gap before the first answer, where withholding would flick the screen
 * back to a live it is about to leave.
 */
export function isHandingOver(input: HandingOverInput): boolean {
  if (!input.handoverKnown || input.handover === undefined) {
    return input.confirmed;
  }
  return input.handover.holder === 'self' && input.handover.role === 'handing-over';
}

export interface ClaimLostInput extends HandoverSnapshot {
  goLivePressed: boolean;
  displaced: boolean;
}

/**
 * The swap finished and this studio is not the one holding the channel, so whatever it
 * still holds locally is stale.
 *
 * A granted studio reads `holder: 'other'` too — the claim moves at promotion, not at the
 * grant, so that the outgoing interpreter stays live if the incoming one never starts —
 * which is why the role has to be checked as well. Reading the holder alone sends the
 * incoming interpreter back to pre-flight in the same tick they went on air, and the
 * producer they abandoned is then promoted silently over the colleague they replaced.
 */
export function hasLostClaim(input: ClaimLostInput): boolean {
  if (!input.goLivePressed || input.displaced || !input.handoverKnown) {
    return false;
  }
  const snapshot = input.handover;
  if (snapshot === undefined || snapshot.role === 'granted') {
    return false;
  }
  return snapshot.holder === 'other';
}

/**
 * The claim was this studio's during the broadcast and is another's now. A studio that never
 * held it has handed nothing over: a Go live that lost a race, or a granted swap called off.
 */
export function isHandedOver(input: ClaimLostInput & { heldClaim: boolean }): boolean {
  return input.heldClaim && hasLostClaim(input);
}

/** The guest page of this channel, or null where guests have none. Never carries the speaker code. */
export function listenTarget(access: GuestAccess, pin: string, slug: string) {
  if (access !== 'open') {
    return null;
  }
  return { to: '/events/$pin/$slug', params: { pin, slug }, search: {} } as const;
}

/**
 * The produce refusal that means the claim is no longer this studio's. The server
 * authorises a produce on the claim rather than on the handshake, so a studio that lost
 * the channel while away learns it here and returns to pre-flight.
 */
export const CLAIM_MOVED = 'channel_taken';

export function isClaimMoved(error: unknown): boolean {
  return error instanceof SocketError && error.code === CLAIM_MOVED;
}
