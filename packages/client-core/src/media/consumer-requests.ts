import { SUPERSEDED } from './superseded';

export interface ConsumerRequest {
  /** True for good once this request is withdrawn, whatever is requested afterwards. */
  readonly withdrawn: boolean;
}

export interface ConsumerRequests<T> {
  request(slug: string, start: (request: ConsumerRequest) => Promise<T>): Promise<T>;
  withdraw(slug: string): void;
  /** Withdraws everything and forgets it, so a new request waits for nothing. */
  clear(): void;
}

interface Entry<T> {
  request: { withdrawn: boolean };
  promise: Promise<T>;
}

/**
 * At most one negotiation runs per channel. A request made while one is in flight joins it. A
 * request made after a withdrawal waits for the withdrawn negotiation to settle first: the
 * server answers a repeated consume with the consumer it already holds, so starting beside the
 * old negotiation would let its cleanup close the new one's audio.
 */
export function createConsumerRequests<T>(): ConsumerRequests<T> {
  const latest = new Map<string, Entry<T>>();

  return {
    request(slug, start) {
      const current = latest.get(slug);
      if (current && !current.request.withdrawn) {
        return current.promise;
      }

      const request = { withdrawn: false };
      const promise = current ? startAfter(current.promise, request, start) : start(request);
      const entry: Entry<T> = { request, promise };
      latest.set(slug, entry);

      const forget = () => {
        if (latest.get(slug) === entry) {
          latest.delete(slug);
        }
      };
      promise.then(forget, forget);
      return promise;
    },

    withdraw(slug) {
      const current = latest.get(slug);
      if (current) {
        current.request.withdrawn = true;
      }
    },

    clear() {
      for (const { request } of latest.values()) {
        request.withdrawn = true;
      }
      latest.clear();
    },
  };
}

async function startAfter<T>(
  previous: Promise<T>,
  request: ConsumerRequest,
  start: (request: ConsumerRequest) => Promise<T>,
): Promise<T> {
  await previous.catch(() => {});
  if (request.withdrawn) {
    throw new Error(SUPERSEDED);
  }
  return start(request);
}
