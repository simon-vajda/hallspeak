import {
  createSocket,
  type SocketAuth,
  type SocketClient,
  type SocketFactory,
} from '@hallspeak/client-core/socket';
import { CLIENT_VERSION } from '@/version';

/**
 * Binds the portable factory to this build's version. A factory, not a module
 * singleton: the handshake carries the event's PIN, so a singleton could not serve two events
 * and would be rejected outright on the home page, which has no PIN. Guests share one socket
 * per event, owned by `EventSessionProvider`; each speaker studio opens its own.
 */
export function connectSocket(auth: SocketAuth): SocketClient {
  const socket = createSocket({ clientType: 'web', clientVersion: CLIENT_VERSION, auth });
  socket.connect();
  return socket;
}

/** `useSocket` opens a new socket for a new factory identity, and clears what the old one held. */
export function newConnection(): SocketFactory {
  return (auth: SocketAuth) => connectSocket(auth);
}
