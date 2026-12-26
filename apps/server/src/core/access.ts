import { Handshake } from '@hallspeak/contract/schemas';
import type { Db } from '../db/client';
import type { ChannelRow } from '../db/schema';
import { semverLt } from '../lib/semver';
import { MIN_MOBILE_VERSION, SERVER_VERSION } from '../version';
import { findEnabledChannelBySpeakerCode, findOpenChannelBySlug } from './channels.service';
import { findEnabledEventByPin } from './events.service';
import type { PresenceRegistry } from './presence';

export interface SocketAuth {
  eventId: number;
  pin: string;
  /** The channel this socket may broadcast on, or null for a listener. */
  speakerChannelId: number | null;
  /**
   * The studio page behind this connection, or null for a listener. It identifies a page,
   * never a person: a reload or a duplicated tab is a different studio.
   */
  studioSession: string | null;
}

export type HandshakeError =
  | 'invalid_handshake'
  // Emitted only to a bundle that predates `clientType`, which maps no other code to the
  // reload message. Nothing this repository still ships can receive it.
  | 'client_too_old'
  | 'web_version_mismatch'
  | 'mobile_version_too_old'
  | 'not_found'
  | 'invalid_speaker_code';

export type AuthorizeResult = { ok: true; data: SocketAuth } | { ok: false; error: HandshakeError };

/**
 * A slug as this session may address it, on its own event. A hidden channel exists only for
 * the studio authorized on it; a studio of any other channel is a guest here.
 */
export function findChannelForSession(
  db: Db,
  auth: SocketAuth,
  slug: string,
): ChannelRow | undefined {
  const channel = findOpenChannelBySlug(db, auth.eventId, slug);
  return channel?.hidden && channel.id !== auth.speakerChannelId ? undefined : channel;
}

/**
 * A slug as a link may address it. A wrong code on a hidden channel finds nothing: telling
 * the caller that the code is wrong would tell them that the channel is there.
 */
export function findChannelForLink(
  db: Db,
  eventId: number,
  slug: string,
  speakerCode: string | undefined,
): ChannelRow | undefined {
  const channel = findOpenChannelBySlug(db, eventId, slug);
  return channel?.hidden && channel.speakerCode !== speakerCode ? undefined : channel;
}

/**
 * The entire connection-time decision, in one synchronous pass. Synchronous is
 * load-bearing: better-sqlite3 is, so the code lookup and the rebind that follows cannot
 * interleave with another socket's. It takes no claim — opening a studio is not a request
 * to broadcast — but it registers the studio, and a session that already holds the channel
 * gets it rebound to this connection. `presence.release` on disconnect is the matching half.
 */
export function authorizeHandshake(
  db: Db,
  presence: PresenceRegistry,
  auth: unknown,
  socketId: string,
): AuthorizeResult {
  const parsed = Handshake.safeParse(auth);
  if (!parsed.success) {
    return { ok: false, error: 'invalid_handshake' };
  }
  if (parsed.data.clientType === 'web' && parsed.data.clientVersion !== SERVER_VERSION) {
    // A tab holding a bundle from before `clientType` existed knows only `client_too_old`,
    // and would print a generic connection failure at the moment it needs to be told to
    // reload. The field is defaulted rather than required so that tab reaches this gate at
    // all; the old code is what makes reaching it useful. Both go once no bundle predating
    // server 0.4.0 can still be open.
    const declaredType = typeof auth === 'object' && auth !== null && 'clientType' in auth;

    return { ok: false, error: declaredType ? 'web_version_mismatch' : 'client_too_old' };
  }
  if (
    parsed.data.clientType === 'mobile' &&
    semverLt(parsed.data.clientVersion, MIN_MOBILE_VERSION)
  ) {
    return { ok: false, error: 'mobile_version_too_old' };
  }

  const event = findEnabledEventByPin(db, parsed.data.pin);
  if (!event) {
    return { ok: false, error: 'not_found' };
  }

  const { speakerCode, studioSession } = parsed.data;
  if (speakerCode === undefined || studioSession === undefined) {
    return {
      ok: true,
      data: { eventId: event.id, pin: event.pin, speakerChannelId: null, studioSession: null },
    };
  }

  const channel = findEnabledChannelBySpeakerCode(db, speakerCode);
  // The code identifies a channel on its own, so the handshake names the event twice;
  // disagreement is an error, not a case where one side wins.
  if (!channel || channel.eventId !== event.id) {
    return { ok: false, error: 'invalid_speaker_code' };
  }

  presence.registerStudio({
    eventId: event.id,
    channelId: channel.id,
    sessionId: studioSession,
    socketId,
  });

  return {
    ok: true,
    data: {
      eventId: event.id,
      pin: event.pin,
      speakerChannelId: channel.id,
      studioSession,
    },
  };
}
