import {
  afterBroadcastEnded,
  afterConnectionLost,
  afterReportSent,
  afterReportsResolved,
  type GuestReports,
  initialGuestReports,
} from '@hallspeak/client-core/channel';
import {
  type SocketAuth,
  type SocketFactory,
  type SocketStatus,
  useSocket,
} from '@hallspeak/client-core/socket';
import type { ReportCategory } from '@hallspeak/contract/socket';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useMedia } from '@/lib/media/use-media';
import { connectSocket } from '@/lib/socket';

type ReportOutcome = { ok: true } | { ok: false; message: string };

type Connection = ReturnType<typeof useSocket>;

export interface EventSession {
  status: SocketStatus;
  error: string | null;
  hasConnected: boolean;
  socket: Connection['socket'];
  channelStatuses: Connection['channelStatuses'];
  joinChannel: Connection['joinChannel'];
  leaveChannel: Connection['leaveChannel'];
  media: ReturnType<typeof useMedia>;
  reports: GuestReports;
  sendReport: (slug: string, category: ReportCategory) => Promise<ReportOutcome>;
  resolveReports: (slug: string) => Promise<ReportOutcome>;
  enter: () => void;
}

const EventSessionContext = createContext<EventSession | null>(null);

const NO_CONNECTION: ReportOutcome = { ok: false, message: 'No connection.' };

/** `useSocket` opens a new socket for a new factory identity, and clears what the old one held. */
function newConnection(): SocketFactory {
  return (auth: SocketAuth) => connectSocket(auth);
}

/**
 * One socket and one media session for as long as a guest stays in an event, so moving to
 * another channel costs a consumer rather than a handshake. Mount it keyed by PIN.
 */
export function EventSessionProvider({
  pin,
  hasSpeakerCode,
  children,
}: {
  pin: string;
  /** The studio authenticates its own connection, so a guest one is never opened beside it. */
  hasSpeakerCode: boolean;
  children: ReactNode;
}) {
  // Told by the pages rather than fetched here: a second request for a mistyped PIN would
  // count twice against the rate limit.
  const [pinConfirmed, setPinConfirmed] = useState(false);
  const [connect, setConnect] = useState(newConnection);
  const { status, error, hasConnected, socket, channelStatuses, joinChannel, leaveChannel } =
    useSocket(pinConfirmed && !hasSpeakerCode ? { pin } : null, connect);
  const media = useMedia(socket);
  const [reports, setReports] = useState(initialGuestReports);

  const dead = status === 'error' || media.health === 'failed';
  const deadRef = useRef(dead);
  deadRef.current = dead;

  const enter = useCallback(() => {
    setPinConfirmed(true);
    if (deadRef.current) {
      setConnect(newConnection);
    }
  }, []);

  useEffect(() => {
    if (status !== 'connected') {
      setReports(afterConnectionLost);
    }
  }, [status]);

  useEffect(() => {
    for (const [slug, { reason }] of Object.entries(channelStatuses)) {
      if (reason === 'ended') {
        setReports((current) => afterBroadcastEnded(current, slug));
      }
    }
  }, [channelStatuses]);

  const sendReport = useCallback(
    async (slug: string, category: ReportCategory): Promise<ReportOutcome> => {
      if (!socket) {
        return NO_CONNECTION;
      }
      const ack = await socket.emitWithAck('channel:report', { slug, category });
      if (!ack.ok) {
        return { ok: false, message: ack.error.message };
      }
      setReports((current) => afterReportSent(current, slug, category, Date.now()));
      return { ok: true };
    },
    [socket],
  );

  const resolveReports = useCallback(
    async (slug: string): Promise<ReportOutcome> => {
      if (!socket) {
        return NO_CONNECTION;
      }
      const ack = await socket.emitWithAck('channel:resolve-reports', { slug });
      if (!ack.ok) {
        return { ok: false, message: ack.error.message };
      }
      setReports((current) => afterReportsResolved(current, slug));
      return { ok: true };
    },
    [socket],
  );

  return (
    <EventSessionContext.Provider
      value={{
        status,
        error,
        hasConnected,
        socket,
        channelStatuses,
        joinChannel,
        leaveChannel,
        media,
        reports,
        sendReport,
        resolveReports,
        enter,
      }}
    >
      {children}
    </EventSessionContext.Provider>
  );
}

export function useEventSession(): EventSession {
  const session = useContext(EventSessionContext);
  if (!session) {
    throw new Error('No event session above this component.');
  }
  return session;
}

/**
 * Called by each guest page once its own request has succeeded. It opens the connection, or
 * replaces one that will not come back; one that is healthy or still recovering is left alone.
 */
export function useEnterEventSession(): EventSession {
  const session = useEventSession();
  const { enter } = session;
  useEffect(() => enter(), [enter]);
  return session;
}
