/**
 * Named notifications and not events: `core/events.service.ts` already exists and means
 * the domain entity. Two modules named around "events" with unrelated meanings is a trap.
 */

import type {
  AiTextStatus,
  AiTextUpdate,
  ReportResolution,
  ReportRow,
} from '@hallspeak/contract/socket';
import { logger } from '../lib/log';

const log = logger('notifications');

export type EvictionReason = 'worker_died' | 'access_revoked';

/**
 * Two eviction variants because they answer different questions. `peer-evicted` names a
 * socket `core/` already registered as a peer. `room-evicted` names an event and leaves
 * the subscriber to resolve it against Socket.IO's own room membership — the only way to
 * reach a listener who owns no media and is therefore invisible here, which is precisely
 * who a regenerated PIN must remove.
 */
export type Notification =
  | { type: 'producer-opened'; eventId: number; channelId: number; slug: string }
  | {
      type: 'producer-closed';
      eventId: number;
      channelId: number;
      slug: string;
      reason: 'ended' | 'dropped';
    }
  | { type: 'producer-paused'; eventId: number; channelId: number; slug: string }
  | { type: 'producer-resumed'; eventId: number; channelId: number; slug: string }
  | {
      /** An admin hid a channel from guests, or showed it to them again. */
      type: 'visibility-changed';
      eventId: number;
      channelId: number;
      slug: string;
      hidden: boolean;
    }
  | {
      type: 'listeners-changed';
      eventId: number;
      channelId: number;
      slug: string;
      count: number;
    }
  /** Somebody started or stopped receiving an AI voice, on its page or listening in. */
  | { type: 'voice-demand-changed'; eventId: number; channelId: number }
  | {
      /**
       * What control pages or guests are told about an AI voice has changed. The subscriber
       * asks for the status, because the two see different parts of it.
       */
      type: 'voice-changed';
      eventId: number;
      channelId: number;
      /** Whether guests see a difference too. */
      forGuests: boolean;
    }
  /** Words of a running AI voice; a new `stream` number starts a new line. */
  | { type: 'voice-words'; eventId: number; channelId: number; update: AiTextUpdate }
  | {
      type: 'reports-changed';
      eventId: number;
      channelId: number;
      slug: string;
      rows: ReportRow[];
      soundsGood: ReportResolution;
    }
  | {
      /** Who holds broadcast rights now; both fields null once nobody does. */
      type: 'claim-changed';
      eventId: number;
      channelId: number;
      sessionId: string | null;
      socketId: string | null;
    }
  | {
      /**
       * Something moved in the channel's handover: a request, a withdrawal, a grant, a
       * cancellation, a promotion, or the moment a take-over became available. The
       * subscriber rebuilds each studio's own snapshot rather than being handed one,
       * because the view differs per studio.
       */
      type: 'handover-changed';
      eventId: number;
      channelId: number;
    }
  | {
      /** Permission to produce passed between studios; `from` is null on a free channel. */
      type: 'handover-granted';
      eventId: number;
      channelId: number;
      fromSessionId: string | null;
      toSessionId: string;
    }
  | {
      /** An admin changed something about this event's channels that their studios may show. */
      type: 'channels-changed';
      eventId: number;
    }
  | { type: 'ai-text-key-changed' }
  | { type: 'ai-voice-key-changed' }
  | { type: 'ai-text-status'; channelId: number; socketId: string; status: AiTextStatus }
  | { type: 'ai-text-update'; channelId: number; socketId: string; update: AiTextUpdate }
  | { type: 'peer-evicted'; socketId: string; reason: EvictionReason }
  | { type: 'room-evicted'; eventId: number; reason: EvictionReason };

export type NotificationListener = (notification: Notification) => void;

/**
 * How a domain fact reaches the transport layer without `core/` knowing what a socket is.
 * Worker death and admin revocation publish here rather than reaching for a socket, and
 * `socket/index.ts` is the only subscriber — so exactly one place in the codebase turns an
 * eviction into a disconnect.
 *
 * Facts, never commands: keeping it that way is what lets `core/` import nothing from
 * `socket/`.
 */
export class NotificationHub {
  private readonly listeners = new Set<NotificationListener>();

  subscribe(listener: NotificationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  publish(notification: Notification): void {
    for (const listener of this.listeners) {
      // One subscriber failing must not cost the others their notification — a half-
      // delivered eviction is how a channel ends up looking live and sounding silent.
      try {
        listener(notification);
      } catch (cause) {
        log.error({ err: cause, type: notification.type }, 'a subscriber threw');
      }
    }
  }
}

export const notifications = new NotificationHub();
