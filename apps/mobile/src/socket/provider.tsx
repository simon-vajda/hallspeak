import {
  afterBroadcastEnded,
  afterConnectionLost,
  afterReportSent,
  afterReportsResolved,
  type ChannelStatus,
  initialGuestReports,
} from '@hallspeak/client-core/channel';
import {
  initialMediaState,
  type MediaHealth,
  type MediaState,
  type MediaStats,
} from '@hallspeak/client-core/media';
import {
  createSocket,
  type SocketAuth,
  type SocketClient,
  type SocketStatus,
  useSocket,
} from '@hallspeak/client-core/socket';
import type { ReportCategory } from '@hallspeak/contract/socket';
import { useQuery } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apiOrigin } from '@/api/client';
import { eventQueryOptions, serverVersionQueryOptions } from '@/api/queries';
import type { SystemAudio } from '@/audio/use-system-audio';
import { useSystemAudio } from '@/audio/use-system-audio';
import { useMedia } from '@/media/use-media';
import { CLIENT_VERSION } from '@/version';
import { type EventReports, resolveReports, sendReport } from './reports';
import { type ServerCheck, serverCheck } from './server-check';
import { useAppStateReconnect } from './use-app-state-reconnect';

export interface EventSocket {
  status: SocketStatus;
  /** The handshake gate's refusal code, or null. Terminal: Socket.IO will not retry it. */
  error: string | null;
  hasConnected: boolean;
  socket: SocketClient | null;
  /** Socket-authoritative status per slug. Absent means this connection never read one. */
  channelStatuses: Record<string, ChannelStatus>;
  joinChannel: (slug: string, httpOnline: boolean) => Promise<void>;
  leaveChannel: (slug: string) => void;
  /** The media leg. One session per connection, so it belongs to the same owner. */
  media: {
    state: MediaState;
    /** Producer each open consumer receives, by slug; what a producer swap is judged against. */
    consumedProducers: Record<string, string>;
    health: MediaHealth;
    stats: MediaStats | null;
    /** The ladder is spent: only a fresh session can recover this direction. */
    restartRecommended: boolean;
    startConsuming: (slug: string) => Promise<MediaStreamTrack>;
    stopConsuming: (slug: string) => Promise<void>;
    swapConsumer: (slug: string, outgoing: string) => Promise<MediaStreamTrack>;
    restartSession: () => void;
  };
  /**
   * Where the audio is going and how loud the device is, both read from the platform. Held
   * here rather than on the Channel screen because the Report sheet is a separate route and
   * its self-check reads the same level.
   */
  audio: SystemAudio;
  /**
   * Owned here rather than in the sheet, so closing and reopening it keeps the disable. The
   * server scopes both the cooldown and resolution eligibility to one connection and channel,
   * so this is kept per channel and clears whenever the connection does — a reconnect is a
   * new one and carries neither.
   */
  reports: EventReports;
}

const IDLE: EventSocket = {
  status: 'idle',
  error: null,
  hasConnected: false,
  socket: null,
  channelStatuses: {},
  joinChannel: async () => {},
  leaveChannel: () => {},
  media: {
    state: initialMediaState,
    consumedProducers: {},
    health: 'idle',
    stats: null,
    restartRecommended: false,
    startConsuming: () => Promise.reject(new Error('No socket.')),
    stopConsuming: async () => {},
    swapConsumer: () => Promise.reject(new Error('No socket.')),
    restartSession: () => {},
  },
  audio: { route: null, volume: 0 },
  reports: {
    byChannel: initialGuestReports,
    send: async () => ({ ok: false, message: 'No connection.' }),
    resolve: async () => ({ ok: false, message: 'No connection.' }),
  },
};

const EventSocketContext = createContext<EventSocket>(IDLE);

export interface ServerGate {
  check: ServerCheck;
}

const ServerGateContext = createContext<ServerGate>({
  check: { state: 'checking' },
});

/**
 * One connection per event, opened here rather than on either screen. A stack navigator keeps
 * the Event screen mounted underneath the Channel screen, so a per-screen socket would hold
 * two connections to the same server; and the two sheets are separate routes that cannot be
 * handed a socket as a prop.
 */
export function EventSocketProvider({
  host,
  pin,
  children,
}: {
  host: string;
  pin: string;
  children: ReactNode;
}) {
  const enabled = host !== '' && pin !== '';
  const version = useQuery({
    ...serverVersionQueryOptions(host),
    enabled,
    // One read per host for the life of the app. A version that moves under a running guest
    // is a server restart, which every socket here already recovers from on its own.
    staleTime: Number.POSITIVE_INFINITY,
  });

  const check = useMemo(
    () =>
      enabled
        ? serverCheck({
            info: version.data,
            failed: version.isError,
            mobileVersion: CLIENT_VERSION,
          })
        : ({ state: 'checking' } as ServerCheck),
    [enabled, version.data, version.isError],
  );

  const gate = useMemo<ServerGate>(() => ({ check }), [check]);

  // The navigator stays mounted, at one position in the tree, through every verdict. Rendering
  // the failure in this component's place would take the stack with it, leaving the guest on a
  // screen with no header and no way back; each screen renders the gate's message inside its
  // own chrome. Wrapping the stack only once the gate is ready would remount it, and a remount
  // drops the nested route a link navigated to, leaving its parent screen without params.
  return (
    <ServerGateContext.Provider value={gate}>
      <EventConnectionProvider host={host} pin={pin} compatible={check.state === 'ready'}>
        {children}
      </EventConnectionProvider>
    </ServerGateContext.Provider>
  );
}

function EventConnectionProvider({
  host,
  pin,
  compatible,
  children,
}: {
  host: string;
  pin: string;
  /** Nothing is requested and no socket opens until the server's version is accepted. */
  compatible: boolean;
  children: ReactNode;
}) {
  const { data } = useQuery({ ...eventQueryOptions(host, pin), enabled: compatible });

  // Bound to this event's host and independently versioned mobile artifact.
  const connect = useCallback(
    (auth: SocketAuth) => {
      const socket = createSocket({
        clientType: 'mobile',
        clientVersion: CLIENT_VERSION,
        auth,
        url: apiOrigin(host),
      });
      socket.connect();
      return socket;
    },
    [host],
  );

  // `auth` only after the GET returned 200, never in parallel with it: in parallel every
  // mistyped PIN would open a socket and two error sources would race.
  const { status, error, hasConnected, channelStatuses, socket, joinChannel, leaveChannel } =
    useSocket(compatible && data ? { pin } : null, connect);

  useAppStateReconnect(socket);

  const {
    state: mediaState,
    consumedProducers,
    health,
    stats,
    restartRecommended,
    startConsuming,
    stopConsuming,
    swapConsumer,
    restartSession,
  } = useMedia(socket);

  const media = useMemo(
    () => ({
      state: mediaState,
      consumedProducers,
      health,
      stats,
      restartRecommended,
      startConsuming,
      stopConsuming,
      swapConsumer,
      restartSession,
    }),
    [
      mediaState,
      consumedProducers,
      health,
      stats,
      restartRecommended,
      startConsuming,
      stopConsuming,
      swapConsumer,
      restartSession,
    ],
  );

  const [byChannel, setByChannel] = useState(initialGuestReports);

  // A reconnect is a new connection, which the server gives a fresh cooldown and no episode
  // to resolve. The sheet's own disable clears with it rather than outliving what it described.
  useEffect(() => {
    if (status !== 'connected') {
      setByChannel(afterConnectionLost);
    }
  }, [status]);

  // The server drops a channel's cooldown when its broadcast ends.
  useEffect(() => {
    for (const [slug, { reason }] of Object.entries(channelStatuses)) {
      if (reason === 'ended') {
        setByChannel((current) => afterBroadcastEnded(current, slug));
      }
    }
  }, [channelStatuses]);

  const send = useCallback(
    async (slug: string, category: ReportCategory) => {
      const outcome = await sendReport(socket, slug, category);

      if (outcome.ok) {
        setByChannel((current) => afterReportSent(current, slug, category, Date.now()));
      }

      return outcome;
    },
    [socket],
  );

  const resolve = useCallback(
    async (slug: string) => {
      const outcome = await resolveReports(socket, slug);

      // The episode closes; the cooldown does not. The server retains the hidden timestamps
      // of the categories this connection sent, so clearing them here would re-enable rows
      // it will still refuse.
      if (outcome.ok) {
        setByChannel((current) => afterReportsResolved(current, slug));
      }

      return outcome;
    },
    [socket],
  );

  const reports = useMemo(() => ({ byChannel, send, resolve }), [byChannel, send, resolve]);

  const audio = useSystemAudio();

  const value = useMemo(
    () => ({
      status,
      error,
      hasConnected,
      socket,
      channelStatuses,
      joinChannel,
      leaveChannel,
      media,
      audio,
      reports,
    }),
    [
      status,
      error,
      hasConnected,
      socket,
      channelStatuses,
      joinChannel,
      leaveChannel,
      media,
      audio,
      reports,
    ],
  );

  return <EventSocketContext.Provider value={value}>{children}</EventSocketContext.Provider>;
}

export function useEventSocket(): EventSocket {
  return useContext(EventSocketContext);
}

/** Read by both public screens: no event request may run before this reports `ready`. */
export function useServerGate(): ServerGate {
  return useContext(ServerGateContext);
}
