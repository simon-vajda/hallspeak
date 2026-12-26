import { z } from 'zod';
import { logger } from '../../lib/log';
import type { OpusPacket } from '../media/tap';
import { OggOpusPacker } from './ogg-opus';
import type {
  ColumnText,
  StreamFailure,
  TextStream,
  TextStreamOptions,
  TextUpdate,
} from './provider';
import { SONIOX_MODEL } from './soniox-models';

const log = logger('ai-text');

const STREAM_URL = 'wss://stt-rt.soniox.com/transcribe-websocket';
/** Five seconds at 48 kHz: what is kept for a connection that is still being made. */
const MAX_QUEUED_SAMPLES = 5 * 48_000;
/**
 * Silence is answered too, with up to seven seconds between messages. Without any for this
 * long while audio goes out, the connection is dead even if nothing says so.
 */
const STALL_MS = 20_000;
/** Marks in the token list that are not words: the answer to `finalize`, and an endpoint. */
const MARKERS = new Set(['<fin>', '<end>']);

const Message = z.object({
  error_code: z.number().nullish(),
  error_type: z.string().nullish(),
  tokens: z
    .array(
      z.object({
        text: z.string(),
        is_final: z.boolean(),
        translation_status: z.string().nullish(),
        language: z.string().nullish(),
      }),
    )
    .nullish(),
});
type Message = z.infer<typeof Message>;

function failureOf(code: number): StreamFailure {
  switch (code) {
    case 400:
      return 'refused';
    case 401:
    case 403:
      return 'key_rejected';
    case 402:
      return 'no_credit';
    case 413:
      return 'session_limit';
    default:
      return 'temporary';
  }
}

/** Every message names the words that settled since the last one and all that have not. */
function readTokens(tokens: NonNullable<Message['tokens']>): Omit<TextUpdate, 'language'> & {
  language: string | undefined;
} {
  const original: ColumnText = { final: '', tail: '' };
  const translation: ColumnText = { final: '', tail: '' };
  let language: string | undefined;
  for (const token of tokens) {
    if (MARKERS.has(token.text)) {
      continue;
    }
    const part = token.is_final ? 'final' : 'tail';
    if (token.translation_status === 'translation') {
      translation[part] += token.text;
      continue;
    }
    original[part] += token.text;
    language = token.language ?? language;
    // Speech that is in the target language already is never translated.
    if (token.translation_status === 'none') {
      translation[part] += token.text;
    }
  }
  return { original, translation, language };
}

class SonioxStream implements TextStream {
  private readonly socket: WebSocket;
  private readonly packer = new OggOpusPacker();
  private queue: OpusPacket[] | null = [];
  private finalizeOnOpen = false;
  private stall: NodeJS.Timeout | null = null;
  private tails = { original: '', translation: '' };
  private language: string | null = null;
  private ended = false;

  constructor(private readonly options: TextStreamOptions) {
    // The key goes in the subprotocol list because the standard constructor takes no headers.
    this.socket = new WebSocket(STREAM_URL, ['soniox-api-key', options.apiKey]);
    this.socket.addEventListener('open', this.guard(this.start));
    this.socket.addEventListener(
      'message',
      this.guard((event: MessageEvent) => this.receive(event.data)),
    );
    this.socket.addEventListener(
      'error',
      this.guard(() => this.fail('temporary')),
    );
    // A refusal arrives as a message before an ordinary close, so the code says nothing.
    this.socket.addEventListener(
      'close',
      this.guard(() => this.fail('temporary')),
    );
  }

  write = (packet: OpusPacket): void => {
    if (this.ended) {
      return;
    }
    this.stall ??= setTimeout(
      this.guard(() => {
        log.warn({ stallMs: STALL_MS }, 'the provider stopped answering');
        this.fail('temporary');
      }),
      STALL_MS,
    ).unref();
    if (this.queue) {
      this.queue.push(packet);
      while (this.queue[0] && isOlderThanQueue(this.queue[0], packet)) {
        this.queue.shift();
      }
      return;
    }
    this.sendAudio(this.packer.push(packet));
  };

  finalize = (): void => {
    if (this.queue) {
      this.finalizeOnOpen = true;
      return;
    }
    if (!this.ended) {
      this.sendAudio(this.packer.flush());
      this.socket.send(JSON.stringify({ type: 'finalize' }));
    }
  };

  close = (): void => {
    this.end();
  };

  private readonly start = (): void => {
    if (this.ended) {
      return;
    }
    const { targetLanguage, context } = this.options;
    this.socket.send(
      JSON.stringify({
        model: SONIOX_MODEL,
        audio_format: 'auto',
        enable_language_identification: true,
        translation: { type: 'one_way', target_language: targetLanguage },
        ...(context === null ? {} : { context: { text: context } }),
      }),
    );
    this.sendAudio(this.packer.header());
    const queued = this.queue ?? [];
    this.queue = null;
    for (const packet of queued) {
      this.sendAudio(this.packer.push(packet));
    }
    if (this.finalizeOnOpen) {
      this.finalize();
    }
  };

  private receive(data: unknown): void {
    if (this.ended) {
      return;
    }
    if (this.stall) {
      clearTimeout(this.stall);
      this.stall = null;
    }
    const message = Message.parse(JSON.parse(String(data)));
    if (message.error_code) {
      log.warn(
        { code: message.error_code, type: message.error_type },
        'the provider ended a stream',
      );
      this.fail(failureOf(message.error_code));
      return;
    }
    const { original, translation, language } = readTokens(message.tokens ?? []);
    this.language = language ?? this.language;
    const changed =
      original.final !== '' ||
      translation.final !== '' ||
      original.tail !== this.tails.original ||
      translation.tail !== this.tails.translation;
    if (changed) {
      this.tails = { original: original.tail, translation: translation.tail };
      this.options.onText({ original, translation, language: this.language });
    }
  }

  private sendAudio(page: Buffer<ArrayBuffer> | null): void {
    if (page) {
      this.socket.send(page);
    }
  }

  private fail(failure: StreamFailure): void {
    if (this.ended) {
      return;
    }
    // Reported even if handing over the last words throws: a stream that ends unnoticed
    // is never replaced.
    try {
      this.end();
    } finally {
      this.options.onFailure(failure);
    }
  }

  private end(): void {
    if (this.ended) {
      return;
    }
    this.ended = true;
    if (this.stall) {
      clearTimeout(this.stall);
    }
    this.socket.close();
    // Nothing will settle these words any more, and dropping them would take text away
    // from somebody who is reading it.
    const { original, translation } = this.tails;
    if (original !== '' || translation !== '') {
      this.options.onText({
        original: { final: original, tail: '' },
        translation: { final: translation, tail: '' },
        language: this.language,
      });
    }
  }

  /**
   * Node ends the process when an exception escapes a WebSocket listener or a timer, and
   * with it every broadcast on the server. The error itself is not logged: a JSON syntax
   * error quotes the text it failed on, which is somebody's speech.
   */
  private guard<Args extends unknown[]>(listener: (...args: Args) => void) {
    return (...args: Args): void => {
      try {
        listener(...args);
      } catch (cause) {
        log.error({ cause: cause instanceof Error ? cause.name : typeof cause }, 'a stream broke');
        try {
          this.fail('temporary');
        } catch (again) {
          log.error(
            { cause: again instanceof Error ? again.name : typeof again },
            'a stream could not report that it broke',
          );
        }
      }
    };
  }
}

function isOlderThanQueue(oldest: OpusPacket, newest: OpusPacket): boolean {
  return ((newest.timestamp - oldest.timestamp) | 0) > MAX_QUEUED_SAMPLES;
}

export function openSonioxStream(options: TextStreamOptions): TextStream {
  return new SonioxStream(options);
}
