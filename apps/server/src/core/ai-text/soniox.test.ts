import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLogDestination } from '../../lib/log';
import type { StreamFailure, TextStreamOptions, TextUpdate } from './provider';
import { openSonioxStream } from './soniox';

/** Stands in for the network: what the stream sends is recorded, and the test answers. */
class FakeSocket extends EventTarget {
  static last: FakeSocket;
  readonly sent: Array<string | Buffer> = [];
  closed = false;
  private opened = false;

  constructor(
    readonly url: string,
    readonly protocols: string[],
  ) {
    super();
    FakeSocket.last = this;
  }
  send(data: string | Buffer) {
    if (!this.opened) {
      throw new DOMException('not open', 'InvalidStateError');
    }
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  open() {
    this.opened = true;
    this.dispatchEvent(new Event('open'));
  }
  receive(data: unknown) {
    this.dispatchEvent(
      new MessageEvent('message', { data: typeof data === 'string' ? data : JSON.stringify(data) }),
    );
  }
  get commands() {
    return this.sent.filter((data) => typeof data === 'string').map((data) => JSON.parse(data));
  }
  /** The payloads of the audio pages after the two header pages, back to back. */
  get audio() {
    return this.sent
      .filter((data) => typeof data !== 'string')
      .slice(1)
      .flatMap((page) => [...page.subarray(27 + page.readUInt8(26))]);
  }
}

const token = (
  text: string,
  is_final: boolean,
  translation_status = 'original',
  language = 'hu',
) => ({
  text,
  is_final,
  translation_status,
  language,
});
/** A 20 ms packet that carries its own index. */
const packet = (index: number) => ({
  payload: Buffer.from([0x78, index & 0xff]),
  timestamp: index * 960,
});

let updates: TextUpdate[];
let failures: StreamFailure[];
let logged: string;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  updates = [];
  failures = [];
  logged = '';
  useLogDestination({
    write(chunk: string) {
      logged += chunk;
    },
  });
});

afterEach(() => {
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(options: Partial<TextStreamOptions> = {}) {
  const stream = openSonioxStream({
    apiKey: 'secret-key',
    targetLanguage: 'en',
    context: null,
    onText: (update) => updates.push(update),
    onFailure: (failure) => failures.push(failure),
    ...options,
  });
  return { stream, socket: FakeSocket.last };
}

const text = () => ({
  original: updates.map((update) => update.original.final).join(''),
  translation: updates.map((update) => update.translation.final).join(''),
});

describe('a Soniox stream', () => {
  it('asks for one-way translation with the event context and keeps the key out of messages', () => {
    const { stream, socket } = open({ context: 'Simeon and Anna' });
    socket.open();

    expect(socket.protocols).toEqual(['soniox-api-key', 'secret-key']);
    expect(socket.commands).toEqual([
      {
        model: 'stt-rt-v6',
        audio_format: 'auto',
        enable_language_identification: true,
        translation: { type: 'one_way', target_language: 'en' },
        context: { text: 'Simeon and Anna' },
      },
    ]);
    stream.close();
  });

  it('sends no context when the event has none', () => {
    const { stream, socket } = open();
    socket.open();

    expect(socket.commands[0]).not.toHaveProperty('context');
    stream.close();
  });

  it('reports growing words, then the same words settled, then their translation', () => {
    const { stream, socket } = open();
    socket.open();

    socket.receive({ tokens: [token('Jó', false)] });
    socket.receive({ tokens: [token('Jó', false), token(' napot', false)] });
    socket.receive({ tokens: [token('Jó napot', true), token('<fin>', true)] });
    socket.receive({ tokens: [token('Good day', true, 'translation', 'en')] });

    expect(updates).toEqual([
      {
        original: { final: '', tail: 'Jó' },
        translation: { final: '', tail: '' },
        language: 'hu',
      },
      {
        original: { final: '', tail: 'Jó napot' },
        translation: { final: '', tail: '' },
        language: 'hu',
      },
      {
        original: { final: 'Jó napot', tail: '' },
        translation: { final: '', tail: '' },
        language: 'hu',
      },
      {
        original: { final: '', tail: '' },
        translation: { final: 'Good day', tail: '' },
        language: 'hu',
      },
    ]);
    stream.close();
  });

  it('says nothing for a message that changes nothing', () => {
    const { stream, socket } = open();
    socket.open();

    socket.receive({ tokens: [] });
    socket.receive({ total_audio_proc_ms: 100 });

    expect(updates).toEqual([]);
    stream.close();
  });

  it('shows speech that is in the target language already in both columns', () => {
    const { stream, socket } = open({ targetLanguage: 'hu' });
    socket.open();

    socket.receive({ tokens: [token('Jó napot', true, 'none')] });

    expect(text()).toEqual({ original: 'Jó napot', translation: 'Jó napot' });
    stream.close();
  });

  it.each([
    [400, 'refused'],
    [401, 'key_rejected'],
    [403, 'key_rejected'],
    [402, 'no_credit'],
    [408, 'temporary'],
    [413, 'session_limit'],
    [429, 'temporary'],
    [500, 'temporary'],
    [503, 'temporary'],
    [799, 'temporary'],
  ] as const)('turns error %i into %s, whatever the close says after it', (code, failure) => {
    const { socket } = open();
    socket.open();

    socket.receive({ error_code: code, error_type: 'some_type', error_message: 'quotes speech' });
    socket.dispatchEvent(new Event('close'));

    expect(failures).toEqual([failure]);
    expect(socket.closed).toBe(true);
    expect(logged).toContain('some_type');
    expect(logged).not.toContain('quotes speech');
  });

  it.each([
    ['not JSON', 'titkos beszéd {'],
    ['a token of another shape', { tokens: [{ text: 5, is_final: 'yes' }] }],
  ])('treats %s as a temporary failure without quoting it', (_, message) => {
    const { socket } = open();
    socket.open();

    socket.receive(message);

    expect(failures).toEqual(['temporary']);
    expect(logged).not.toContain('titkos');
  });

  it('contains an exception thrown by whoever receives the text', () => {
    const { socket } = open({
      onText: () => {
        throw new Error('receiver broke');
      },
    });
    socket.open();

    expect(() => socket.receive({ tokens: [token('Jó', false)] })).not.toThrow();
    expect(failures).toEqual(['temporary']);
    expect(socket.closed).toBe(true);
  });

  it('treats a lost connection as temporary, before and after it opened', () => {
    open().socket.dispatchEvent(new Event('error'));
    const second = open().socket;
    second.open();
    second.dispatchEvent(new Event('close'));

    expect(failures).toEqual(['temporary', 'temporary']);
  });

  it('sends audio from before the connection in order, and at most five seconds of it', () => {
    const { stream, socket } = open();
    for (let i = 0; i < 300; i++) {
      stream.write(packet(i));
    }
    socket.open();
    stream.finalize();

    const indexes = socket.audio.filter((_, position) => position % 2 === 1);
    expect(indexes).toEqual(Array.from({ length: 251 }, (_, i) => (i + 49) & 0xff));
    expect(socket.commands.at(-1)).toEqual({ type: 'finalize' });
    stream.close();
  });

  it('finalizes after opening when the source paused before that', () => {
    const { stream, socket } = open();
    stream.write(packet(0));
    stream.finalize();
    expect(socket.sent).toEqual([]);

    socket.open();

    expect(socket.audio).toEqual([0x78, 0]);
    expect(socket.commands.at(-1)).toEqual({ type: 'finalize' });
    stream.close();
  });

  it('gives up after twenty seconds without an answer while audio goes out', () => {
    const { stream, socket } = open();
    socket.open();
    stream.write(packet(0));
    vi.advanceTimersByTime(15_000);
    socket.receive({ tokens: [] });
    stream.write(packet(1));
    vi.advanceTimersByTime(19_999);
    expect(failures).toEqual([]);

    vi.advanceTimersByTime(1);

    expect(failures).toEqual(['temporary']);
  });

  it('settles open words once when it closes, and then stays silent', () => {
    const { stream, socket } = open();
    socket.open();
    socket.receive({
      tokens: [token('Jó', false), token('Good', false, 'translation', 'en')],
    });

    stream.close();
    stream.close();
    socket.receive({ tokens: [token('késő', true)] });
    socket.dispatchEvent(new Event('close'));
    stream.write(packet(0));
    stream.finalize();

    expect(text()).toEqual({ original: 'Jó', translation: 'Good' });
    expect(updates).toHaveLength(2);
    expect(updates.at(-1)?.original.tail).toBe('');
    expect(failures).toEqual([]);
  });

  it('settles open words before it reports a failure', () => {
    const order: string[] = [];
    const { socket } = open({
      onText: (update) => order.push(`final:${update.original.final}`),
      onFailure: (failure) => order.push(failure),
    });
    socket.open();
    socket.receive({ tokens: [token('Jó', false)] });
    socket.receive({ error_code: 503 });

    expect(order).toEqual(['final:', 'final:Jó', 'temporary']);
  });
});
