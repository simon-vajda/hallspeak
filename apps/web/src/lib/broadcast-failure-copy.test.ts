import { describe, expect, it } from 'vitest';
import { type BroadcastFailure, broadcastFailureCopy } from './broadcast-failure-copy';

const EVERY_FAILURE: BroadcastFailure[] = [true, false].flatMap((audioHadConnected) =>
  [true, false].map((socketConnected) => ({ audioHadConnected, socketConnected })),
);

describe('broadcastFailureCopy', () => {
  it('titles the failure by whether audio had ever connected', () => {
    for (const socketConnected of [true, false]) {
      expect(broadcastFailureCopy({ audioHadConnected: false, socketConnected }).title).toBe(
        'Audio could not connect',
      );
      expect(broadcastFailureCopy({ audioHadConnected: true, socketConnected }).title).toBe(
        'The audio connection was lost',
      );
    }
  });

  it('suggests what to try by whether the server was still reachable', () => {
    for (const audioHadConnected of [true, false]) {
      expect(broadcastFailureCopy({ audioHadConnected, socketConnected: true }).note).toBe(
        "Try another network. If it happens again, ask the organiser to check the server's audio ports.",
      );
      expect(broadcastFailureCopy({ audioHadConnected, socketConnected: false }).note).toBe(
        'Check your internet connection, then go live again.',
      );
    }
  });

  it('never claims anybody is hearing the audio', () => {
    const copy = EVERY_FAILURE.map(broadcastFailureCopy)
      .flatMap(({ title, note }) => [title, note])
      .join(' ');
    expect(copy).not.toMatch(/listener|listening|hearing|hears|audience|everyone|everybody/i);
  });
});
