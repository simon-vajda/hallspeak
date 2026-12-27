/** How a broadcast that ran out of time without connected audio had been doing. */
export interface BroadcastFailure {
  /** Audio had connected at some point, so it was lost rather than never there. */
  audioHadConnected: boolean;
  /** The server was still reachable, which leaves the audio path itself as the problem. */
  socketConnected: boolean;
}

export interface BroadcastFailureCopy {
  title: string;
  note: string;
}

export function broadcastFailureCopy(failure: BroadcastFailure): BroadcastFailureCopy {
  return {
    title: failure.audioHadConnected ? 'The audio connection was lost' : 'Audio could not connect',
    note: failure.socketConnected
      ? "Try another network. If it happens again, ask the organiser to check the server's audio ports."
      : 'Check your internet connection, then go live again.',
  };
}
