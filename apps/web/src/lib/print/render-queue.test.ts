import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRenderQueue } from './render-queue';

type Job = { text: string; finish: () => void; fail: (cause: Error) => void };

function setup() {
  const jobs: Job[] = [];
  const outputs: string[] = [];
  const failures: unknown[] = [];
  const queue = createRenderQueue<string, string>({
    debounceMs: 100,
    render: (text) =>
      new Promise((resolve, reject) => {
        jobs.push({ text, finish: () => resolve(`pdf of ${text}`), fail: reject });
      }),
    onOutput: (output) => outputs.push(output),
    onFailure: (cause) => failures.push(cause),
  });
  const settled = () => vi.advanceTimersByTimeAsync(0);
  return { queue, jobs, outputs, failures, settled };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createRenderQueue', () => {
  it('renders the first texts at once', () => {
    const { queue, jobs } = setup();
    queue.request('a');

    expect(jobs.map(({ text }) => text)).toEqual(['a']);
  });

  it('answers three edits made during a render with one more render, of the last', async () => {
    const { queue, jobs, outputs, settled } = setup();
    queue.request('a');
    queue.request('b');
    queue.request('c');
    queue.request('d');
    await vi.advanceTimersByTimeAsync(500);
    expect(jobs).toHaveLength(1);

    jobs[0]?.finish();
    await settled();
    jobs[1]?.finish();
    await vi.advanceTimersByTimeAsync(500);

    expect(jobs.map(({ text }) => text)).toEqual(['a', 'd']);
    expect(outputs.at(-1)).toBe('pdf of d');
  });

  it('waits for a pause in the edits', async () => {
    const { queue, jobs, settled } = setup();
    queue.request('a');
    jobs[0]?.finish();
    await settled();

    queue.request('b');
    await vi.advanceTimersByTimeAsync(60);
    queue.request('c');
    await vi.advanceTimersByTimeAsync(60);
    expect(jobs).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(40);

    expect(jobs.map(({ text }) => text)).toEqual(['a', 'c']);
  });

  it('gives a download the latest texts when asked during an older render', async () => {
    const { queue, jobs, settled } = setup();
    queue.request('old');
    queue.request('new');
    const download = queue.current();

    jobs[0]?.finish();
    await settled();
    jobs[1]?.finish();

    await expect(download).resolves.toBe('pdf of new');
  });

  it('does not make a download wait for the pause, or render again for one that is current', async () => {
    const { queue, jobs, settled } = setup();
    queue.request('a');
    jobs[0]?.finish();
    await settled();
    queue.request('b');

    const first = queue.current();
    jobs[1]?.finish();
    await expect(first).resolves.toBe('pdf of b');
    await expect(queue.current()).resolves.toBe('pdf of b');

    await vi.advanceTimersByTimeAsync(500);
    expect(jobs).toHaveLength(2);
  });

  it('reports a failure, and a retry renders the current texts', async () => {
    const { queue, jobs, outputs, failures, settled } = setup();
    queue.request('a');
    const download = queue.current();
    const refused = expect(download).rejects.toThrow('no fonts');
    jobs[0]?.fail(new Error('no fonts'));
    await refused;
    expect(failures).toHaveLength(1);

    queue.retry();
    expect(jobs.map(({ text }) => text)).toEqual(['a', 'a']);
    jobs[1]?.finish();
    await settled();

    expect(outputs).toEqual(['pdf of a']);
  });

  it('keeps quiet about a failure whose texts have already been replaced', async () => {
    const { queue, jobs, outputs, failures, settled } = setup();
    queue.request('a');
    queue.request('b');
    await vi.advanceTimersByTimeAsync(100);
    jobs[0]?.fail(new Error('gone'));
    await settled();
    jobs[1]?.finish();
    await settled();

    expect(failures).toEqual([]);
    expect(outputs).toEqual(['pdf of b']);
  });

  it('discards what arrives after it is disposed', async () => {
    const { queue, jobs, outputs, failures, settled } = setup();
    queue.request('a');
    queue.request('b');
    queue.dispose();
    jobs[0]?.finish();
    await settled();
    await vi.advanceTimersByTimeAsync(500);

    expect(jobs).toHaveLength(1);
    expect(outputs).toEqual([]);
    expect(failures).toEqual([]);
  });
});
