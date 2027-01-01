import { describe, expect, it, vi } from 'vitest';
import { type ConsumerRequest, createConsumerRequests } from './consumer-requests';
import { isSuperseded } from './superseded';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Lets settled promises run their callbacks. This package has no timer types to wait on. */
const flush = async () => {
  for (let turn = 0; turn < 20; turn += 1) {
    await Promise.resolve();
  }
};

/** A start function whose outcome the test decides, keeping the request it was handed. */
function negotiation() {
  const outcome = deferred<string>();
  const handed: ConsumerRequest[] = [];
  const start = vi.fn((request: ConsumerRequest) => {
    handed.push(request);
    return outcome.promise;
  });
  return { ...outcome, start, handed };
}

describe('createConsumerRequests', () => {
  it('shares one negotiation between two requests for the same channel', async () => {
    const requests = createConsumerRequests<string>();
    const first = negotiation();
    const second = negotiation();

    const a = requests.request('english', first.start);
    const b = requests.request('english', second.start);
    first.resolve('track');

    await expect(Promise.all([a, b])).resolves.toEqual(['track', 'track']);
    expect(first.start).toHaveBeenCalledTimes(1);
    expect(second.start).not.toHaveBeenCalled();
  });

  it('runs different channels independently', async () => {
    const requests = createConsumerRequests<string>();
    const english = negotiation();
    const spanish = negotiation();

    void requests.request('english', english.start);
    const b = requests.request('spanish', spanish.start);
    spanish.resolve('spanish track');

    await expect(b).resolves.toBe('spanish track');
    expect(english.start).toHaveBeenCalledTimes(1);
  });

  it('withdraws only the named channel', () => {
    const requests = createConsumerRequests<string>();
    const english = negotiation();
    const spanish = negotiation();
    void requests.request('english', english.start);
    void requests.request('spanish', spanish.start);

    requests.withdraw('english');

    expect(english.handed[0]?.withdrawn).toBe(true);
    expect(spanish.handed[0]?.withdrawn).toBe(false);
  });

  it.each(['resolves', 'rejects'])(
    'starts a new request once, after the withdrawn one %s',
    async (ending) => {
      const requests = createConsumerRequests<string>();
      const old = negotiation();
      const fresh = negotiation();
      const first = requests.request('english', old.start).catch(() => {});
      requests.withdraw('english');

      const a = requests.request('english', fresh.start);
      const b = requests.request('english', fresh.start);
      await flush();
      expect(fresh.start).not.toHaveBeenCalled();
      expect(old.handed[0]?.withdrawn).toBe(true);

      if (ending === 'resolves') {
        old.resolve('old track');
      } else {
        old.reject(new Error('refused'));
      }
      await first;
      await flush();
      expect(fresh.start).toHaveBeenCalledTimes(1);
      expect(fresh.handed[0]?.withdrawn).toBe(false);
      expect(old.handed[0]?.withdrawn).toBe(true);

      fresh.resolve('new track');
      await expect(Promise.all([a, b])).resolves.toEqual(['new track', 'new track']);
    },
  );

  it('never starts a waiting request that is withdrawn too', async () => {
    const requests = createConsumerRequests<string>();
    const old = negotiation();
    const waiting = negotiation();
    void requests.request('english', old.start);
    requests.withdraw('english');
    const refused = requests.request('english', waiting.start).catch((cause) => cause);
    requests.withdraw('english');

    old.resolve('old track');

    expect(isSuperseded(await refused)).toBe(true);
    expect(waiting.start).not.toHaveBeenCalled();
  });

  it.each(['resolved', 'rejected'])('starts again after a %s request', async (ending) => {
    const requests = createConsumerRequests<string>();
    const old = negotiation();
    const next = negotiation();
    const first = requests.request('english', old.start).catch(() => {});
    if (ending === 'resolved') {
      old.resolve('old track');
    } else {
      old.reject(new Error('refused'));
    }
    await first;
    await flush();

    void requests.request('english', next.start);

    expect(next.start).toHaveBeenCalledTimes(1);
  });

  it('starts at once after a clear, and an old settlement does not remove the new request', async () => {
    const requests = createConsumerRequests<string>();
    const old = negotiation();
    const fresh = negotiation();
    const joining = negotiation();
    const first = requests.request('english', old.start);

    requests.clear();
    void requests.request('english', fresh.start);
    expect(fresh.start).toHaveBeenCalledTimes(1);

    old.resolve('old track');
    await first;
    await flush();
    void requests.request('english', joining.start);
    expect(joining.start).not.toHaveBeenCalled();
  });

  it('never starts a request that was still waiting when everything was cleared', async () => {
    const requests = createConsumerRequests<string>();
    const old = negotiation();
    const waiting = negotiation();
    void requests.request('english', old.start);
    requests.withdraw('english');
    const refused = requests.request('english', waiting.start).catch((cause) => cause);

    requests.clear();
    old.resolve('old track');

    expect(isSuperseded(await refused)).toBe(true);
    expect(waiting.start).not.toHaveBeenCalled();
  });

  it('ignores a withdrawal for a channel nobody requested', () => {
    const requests = createConsumerRequests<string>();
    expect(() => requests.withdraw('english')).not.toThrow();
  });
});
