export type RenderQueue<Input, Output> = {
  /** Replaces whatever is waiting; it is rendered once the edits pause. */
  request: (input: Input) => void;
  /** The output for the latest input, waiting for it if need be. Rejects when that render fails. */
  current: () => Promise<Output>;
  /** Renders the latest input again. */
  retry: () => void;
  /** Nothing is reported after this, whatever is still running. */
  dispose: () => void;
};

type Waiter<Output> = { resolve: (output: Output) => void; reject: (reason: unknown) => void };

/** One render at a time, and only the latest input is ever worth starting. */
export function createRenderQueue<Input, Output>({
  render,
  debounceMs,
  onOutput,
  onFailure,
}: {
  render: (input: Input) => Promise<Output>;
  debounceMs: number;
  onOutput: (output: Output) => void;
  onFailure: (cause: unknown) => void;
}): RenderQueue<Input, Output> {
  let latest: { input: Input } | null = null;
  let done: { input: Input; output: Output } | null = null;
  let running = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiters: Waiter<Output>[] = [];

  function settle(tell: (waiter: Waiter<Output>) => void) {
    const told = waiters;
    waiters = [];
    told.forEach(tell);
  }

  async function start() {
    clearTimeout(timer);
    timer = undefined;
    if (running || disposed || !latest) {
      return;
    }
    const job = latest;
    running = true;
    let failure: { cause: unknown } | null = null;
    let output: Output | undefined;
    try {
      output = await render(job.input);
    } catch (cause) {
      failure = { cause };
    }
    running = false;
    if (disposed) {
      return;
    }

    const superseded = latest !== job;
    if (!failure) {
      const finished = output as Output;
      onOutput(finished);
      if (!superseded) {
        done = { input: job.input, output: finished };
        settle(({ resolve }) => resolve(finished));
      }
    } else if (!superseded) {
      const { cause } = failure;
      onFailure(cause);
      settle(({ reject }) => reject(cause));
    }
    // With a timer pending the edits have not paused yet, and it will start the next render.
    if (superseded && (timer === undefined || waiters.length > 0)) {
      void start();
    }
  }

  return {
    request(input) {
      if (disposed) {
        return;
      }
      const first = latest === null;
      latest = { input };
      clearTimeout(timer);
      timer = undefined;
      if (first) {
        void start();
      } else {
        timer = setTimeout(start, debounceMs);
      }
    },
    current() {
      if (done && done.input === latest?.input) {
        return Promise.resolve(done.output);
      }
      return new Promise((resolve, reject) => {
        waiters.push({ resolve, reject });
        void start();
      });
    },
    retry() {
      void start();
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      waiters = [];
    },
  };
}
