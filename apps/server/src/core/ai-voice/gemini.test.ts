import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLogDestination } from '../../lib/log';
import { openGeminiSession } from './gemini';
import type { VoiceFailure, VoiceSessionOptions, VoiceWords } from './provider';

const KEY = 'AIza-secret-voice-key';
const PIECE = 1_600;

/** Stands in for the network: what the session sends is recorded, and the test answers. */
class FakeSocket extends EventTarget {
  static last: FakeSocket;
  readonly sent: string[] = [];
  closed = false;
  binaryType = 'blob';

  constructor(
    readonly url: string,
    readonly init: { headers: Record<string, string> },
  ) {
    super();
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  open() {
    this.dispatchEvent(new Event('open'));
  }
  /** The service answers in binary frames that hold JSON. */
  receive(message: unknown) {
    const text = typeof message === 'string' ? message : JSON.stringify(message);
    const data = new TextEncoder().encode(text).buffer;
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  end(code: number, reason = '') {
    this.dispatchEvent(Object.assign(new Event('close'), { code, reason }));
  }
  /** The first sample of every piece of sound sent so far. */
  get pieces() {
    return this.sent.slice(1).map((data) => {
      const { audio } = JSON.parse(data).realtimeInput;
      const bytes = Buffer.from(audio.data, 'base64');
      expect(audio.mimeType).toBe('audio/pcm;rate=16000');
      expect(bytes.length).toBe(PIECE * 2);
      return bytes.readInt16LE(0);
    });
  }
}

let calls: string[];
let sounds: Int16Array[];
let words: VoiceWords[];
let failures: VoiceFailure[];
let logged: string;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', FakeSocket);
  calls = [];
  sounds = [];
  words = [];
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
  expect(logged).not.toContain(KEY);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(options: Partial<VoiceSessionOptions> = {}) {
  const session = openGeminiSession({
    apiKey: KEY,
    targetLanguage: 'en',
    voice: 'Kore',
    context: null,
    onReady: () => calls.push('ready'),
    onSound: (sound) => sounds.push(sound),
    onWords: (update) => words.push(update),
    onExpiring: (remainingMs) => calls.push(`expiring ${remainingMs}`),
    onFailure: (failure) => failures.push(failure),
    ...options,
  });
  return { session, socket: FakeSocket.last };
}

function ready(options?: Partial<VoiceSessionOptions>) {
  const opened = open(options);
  opened.socket.open();
  opened.socket.receive({ setupComplete: {} });
  return opened;
}

const piece = (value: number) => new Int16Array(PIECE).fill(value);
const speech = (value: number) => ({
  serverContent: {
    modelTurn: {
      parts: [
        {
          inlineData: {
            mimeType: 'audio/pcm;rate=24000',
            data: Buffer.from(new Int16Array(6_000).fill(value).buffer).toString('base64'),
          },
        },
      ],
    },
  },
});
const heard = (text: string) => ({
  serverContent: { inputTranscription: { text, languageCode: 'hu' } },
});

describe('a Gemini session', () => {
  it('asks for a translated voice, with the key in a header alone', () => {
    const { session, socket } = open({ context: 'Simeon and Anna' });
    socket.open();

    expect(socket.url).toMatch(/^wss:\/\/generativelanguage\.googleapis\.com\//);
    expect(socket.url).not.toContain(KEY);
    expect(socket.init.headers).toEqual({ 'x-goog-api-key': KEY });
    expect(socket.sent.join()).not.toContain(KEY);
    expect(socket.sent.map((data) => JSON.parse(data))).toEqual([
      {
        setup: {
          model: 'models/gemini-4-live-translate',
          systemInstruction: { parts: [{ text: 'Simeon and Anna' }] },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
            translationConfig: { targetLanguageCode: 'en', echoTargetLanguage: true },
          },
        },
      },
    ]);
    session.close();
  });

  it('names no voice for the speaker’s own, and sends no empty context', () => {
    const { session, socket } = open({ voice: null });
    socket.open();

    const { setup } = JSON.parse(socket.sent[0] ?? '');
    expect(setup.generationConfig).not.toHaveProperty('speechConfig');
    expect(setup).not.toHaveProperty('systemInstruction');
    session.close();
  });

  it('keeps the newest five seconds until it is set up, in order', () => {
    const { session, socket } = open();
    for (let index = 1; index <= 60; index += 1) {
      session.write(piece(index));
    }
    socket.open();
    expect(socket.pieces).toEqual([]);

    socket.receive({ setupComplete: {} });
    session.write(piece(61));

    expect(calls).toEqual(['ready']);
    expect(socket.pieces).toEqual(Array.from({ length: 51 }, (_, index) => index + 11));
    session.close();
  });

  it('gathers small packets into pieces of a tenth of a second', () => {
    const { session, socket } = ready();

    for (let index = 0; index < 7; index += 1) {
      session.write(new Int16Array(320).fill(index));
    }

    expect(socket.pieces).toEqual([0]);
    session.close();
  });

  it('hands over the sound and the words', () => {
    const { session, socket } = ready();

    socket.receive(speech(-300));
    socket.receive(heard(' Az Úr'));
    socket.receive({ serverContent: { outputTranscription: { text: ' The Lord' } } });
    socket.receive({ serverContent: { outputTranscription: { languageCode: 'en' } } });
    socket.receive({ usageMetadata: { promptTokenCount: 25 } });

    expect(sounds).toHaveLength(1);
    expect(sounds[0]).toHaveLength(6_000);
    expect(sounds[0]?.[0]).toBe(-300);
    expect(words).toEqual([
      {
        original: { final: ' Az Úr', tail: '' },
        translation: { final: '', tail: '' },
        language: 'hu',
      },
      {
        original: { final: '', tail: '' },
        translation: { final: ' The Lord', tail: '' },
        language: 'hu',
      },
    ]);
    session.close();
  });

  it('announces once that it is about to end, and goes on working', () => {
    const { session, socket } = ready();

    socket.receive({ goAway: { timeLeft: '50s' } });
    socket.receive({ goAway: { timeLeft: '40s' } });
    socket.receive(speech(300));

    expect(calls).toEqual(['ready', 'expiring 50000']);
    expect(sounds).toHaveLength(1);
    expect(failures).toEqual([]);
    session.close();
  });

  it.each([
    [1007, 'API key not valid. Please pass a valid API key.', 'key_rejected'],
    [1008, 'API key expired. Please renew the API key.', 'key_rejected'],
    [1007, 'target_language_code is not a valid BCP-47 language code.', 'refused'],
    [1011, 'Your prepayment credits are depleted.', 'no_credit'],
    [1011, 'You exceeded your current quota.', 'temporary'],
    [1008, 'The operation was aborted.', 'temporary'],
    [1006, '', 'temporary'],
    [1000, '', 'temporary'],
  ])(
    'reads a close with %i and “%s” as %s, without logging the reason',
    (code, reason, failure) => {
      const { socket } = ready();

      socket.end(code, reason);
      socket.end(code, reason);

      expect(failures).toEqual([failure]);
      expect(logged).toContain('the provider ended a session');
      if (reason) {
        expect(logged).not.toContain(reason);
      }
    },
  );

  it('gives up on a setup that is never confirmed', () => {
    const { socket } = open();
    socket.open();

    vi.advanceTimersByTime(9_999);
    expect(failures).toEqual([]);
    vi.advanceTimersByTime(1);

    expect(failures).toEqual(['temporary']);
    expect(socket.closed).toBe(true);
  });

  it('gives up after ten seconds of sound without an answer', () => {
    const { session, socket } = ready();

    for (let index = 0; index < 99; index += 1) {
      session.write(piece(1));
    }
    expect(failures).toEqual([]);
    session.write(piece(1));

    expect(failures).toEqual(['temporary']);
    const sent = socket.sent.length;
    session.write(piece(1));
    expect(socket.sent).toHaveLength(sent);
  });

  it('gives up when it hears words for twenty seconds and speaks none', () => {
    const { session, socket } = ready();
    socket.receive(heard('Az'));

    for (let index = 0; index < 199; index += 1) {
      session.write(piece(1));
      socket.receive(speech(0));
    }
    expect(failures).toEqual([]);
    session.write(piece(1));

    expect(failures).toEqual(['temporary']);
  });

  it('takes silence for an answer during music, and after words that were spoken', () => {
    const { session, socket } = ready();
    const minute = () => {
      for (let index = 0; index < 600; index += 1) {
        session.write(piece(1));
        socket.receive(speech(0));
      }
    };

    minute();
    socket.receive(heard('Ámen.'));
    socket.receive(speech(3_000));
    minute();

    expect(failures).toEqual([]);
    session.close();
  });

  it('waits through a mute of any length', () => {
    const { session, socket } = ready();
    socket.receive(heard('Az'));
    session.write(piece(1));

    vi.advanceTimersByTime(600_000);

    expect(failures).toEqual([]);
    session.close();
  });

  it.each(['not JSON', '[1]', '{"serverContent":{"modelTurn":{"parts":7}}}'])(
    'ends only itself on the malformed message %s, and does not repeat it',
    (message) => {
      const { socket } = ready();

      socket.receive(message);

      expect(failures).toEqual(['temporary']);
      expect(logged).toContain('a session broke');
      expect(logged).not.toContain('modelTurn');
    },
  );

  it('survives a listener that throws', () => {
    const { socket } = ready({
      onSound: () => {
        throw new Error('no');
      },
    });

    socket.receive(speech(1));

    expect(failures).toEqual(['temporary']);
  });

  it('says nothing after it was closed', () => {
    const { session, socket } = ready();
    session.close();

    socket.receive(speech(1));
    socket.receive(heard('Az'));
    socket.receive({ goAway: {} });
    socket.end(1011);
    vi.advanceTimersByTime(60_000);

    expect(calls).toEqual(['ready']);
    expect([sounds, words, failures]).toEqual([[], [], []]);
  });
});
