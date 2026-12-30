import { z } from 'zod';
import { logger } from '../../lib/log';
import { GEMINI_MODEL, GEMINI_ORIGIN } from './gemini-models';
import { isSilent } from './playout';
import type { VoiceFailure, VoiceSession, VoiceSessionOptions } from './provider';

const log = logger('ai-voice');

const SESSION_URL =
  `${GEMINI_ORIGIN.replace(/^http/, 'ws')}/ws/` +
  'google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

const SAMPLES_PER_SECOND = 16_000;
/** 100 ms, the piece length Google recommends. */
const PIECE_SAMPLES = SAMPLES_PER_SECOND / 10;
/** What is kept for a session that is still being set up. */
const MAX_QUEUED_SAMPLES = 5 * SAMPLES_PER_SECOND;

const SETUP_MS = 10_000;
/**
 * Sound comes back without a break, silence included, even during music. Both limits count
 * the sound that was sent rather than the clock, so a muted voice never runs into them.
 */
const UNANSWERED_SAMPLES = 10 * SAMPLES_PER_SECOND;
/** Words were heard and nothing is spoken: the transcript tells this from music or a pause. */
const MUTE_SAMPLES = 20 * SAMPLES_PER_SECOND;

const Transcript = z.object({ text: z.string().optional(), languageCode: z.string().optional() });
const Message = z.object({
  setupComplete: z.unknown().optional(),
  serverContent: z
    .object({
      modelTurn: z
        .object({
          parts: z.array(z.object({ inlineData: z.object({ data: z.string() }).optional() })),
        })
        .optional(),
      inputTranscription: Transcript.optional(),
      outputTranscription: Transcript.optional(),
    })
    .optional(),
  goAway: z.object({ timeLeft: z.string().optional() }).optional(),
});

/**
 * The code alone does not tell a rejected key from a refused language: both close with 1007.
 * The reason is matched and never logged, since it may quote what was sent.
 */
function failureOf(code: number, reason: string): VoiceFailure {
  if (/api key|unauthenticated|permission denied/i.test(reason)) {
    return 'key_rejected';
  }
  if (/\bcredits?\b|billing|prepa(id|y)/i.test(reason)) {
    return 'no_credit';
  }
  return code === 1007 ? 'refused' : 'temporary';
}

function soundIn(data: string): Int16Array {
  const bytes = Buffer.from(data, 'base64');
  const sound = new Int16Array(bytes.length >> 1);
  for (let index = 0; index < sound.length; index += 1) {
    sound[index] = bytes.readInt16LE(index * 2);
  }
  return sound;
}

class GeminiSession implements VoiceSession {
  private readonly socket: WebSocket;
  private readonly setup: NodeJS.Timeout;
  /** Whole pieces waiting for the session to be set up; null once it is. */
  private queue: Int16Array[] | null = [];
  private piece = new Int16Array(PIECE_SAMPLES);
  private pieceLength = 0;
  /** Sound sent since anything came back. */
  private unanswered = 0;
  /** Sound sent since words were heard that no speech has followed yet. */
  private unspoken: number | null = null;
  private language: string | null = null;
  private expiring = false;
  private ended = false;

  constructor(private readonly options: VoiceSessionOptions) {
    this.setup = setTimeout(
      this.guard(() => {
        log.warn({ afterMs: SETUP_MS }, 'the provider did not set up a session');
        this.fail('temporary');
      }),
      SETUP_MS,
    ).unref();
    // Node's constructor takes headers, which keeps the key out of the URL. The type describes
    // the browser's, which cannot.
    const init = { headers: { 'x-goog-api-key': options.apiKey } } as unknown as string[];
    this.socket = new WebSocket(SESSION_URL, init);
    this.socket.binaryType = 'arraybuffer';
    this.socket.addEventListener('open', this.guard(this.start));
    this.socket.addEventListener(
      'message',
      this.guard((event: MessageEvent) => this.receive(event.data)),
    );
    this.socket.addEventListener(
      'error',
      this.guard(() => this.fail('temporary')),
    );
    this.socket.addEventListener(
      'close',
      this.guard(({ code, reason }: CloseEvent) => {
        if (!this.ended) {
          const failure = failureOf(code, reason);
          log.warn({ code, failure }, 'the provider ended a session');
          this.fail(failure);
        }
      }),
    );
  }

  write = (sound: Int16Array): void => {
    for (let from = 0; from < sound.length && !this.ended; ) {
      const part = sound.subarray(from, from + PIECE_SAMPLES - this.pieceLength);
      this.piece.set(part, this.pieceLength);
      this.pieceLength += part.length;
      from += part.length;
      if (this.pieceLength === PIECE_SAMPLES) {
        const full = this.piece;
        this.piece = new Int16Array(PIECE_SAMPLES);
        this.pieceLength = 0;
        this.enqueue(full);
      }
    }
  };

  close = (): void => {
    if (this.ended) {
      return;
    }
    this.ended = true;
    clearTimeout(this.setup);
    this.queue = null;
    this.socket.close();
  };

  private readonly start = (): void => {
    if (this.ended) {
      return;
    }
    const { targetLanguage, voice, context } = this.options;
    this.socket.send(
      JSON.stringify({
        setup: {
          model: GEMINI_MODEL,
          ...(context === null ? {} : { systemInstruction: { parts: [{ text: context }] } }),
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          generationConfig: {
            responseModalities: ['AUDIO'],
            ...(voice === null
              ? {}
              : {
                  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
                }),
            translationConfig: {
              targetLanguageCode: targetLanguage,
              // Speech already in the target language is repeated, so guests hear no gap.
              echoTargetLanguage: true,
            },
          },
        },
      }),
    );
  };

  private enqueue(piece: Int16Array): void {
    if (!this.queue) {
      this.send(piece);
      return;
    }
    this.queue.push(piece);
    if (this.queue.length * PIECE_SAMPLES > MAX_QUEUED_SAMPLES) {
      this.queue.shift();
    }
  }

  private send(piece: Int16Array): void {
    const data = Buffer.from(piece.buffer, piece.byteOffset, piece.byteLength).toString('base64');
    this.socket.send(
      JSON.stringify({ realtimeInput: { audio: { data, mimeType: 'audio/pcm;rate=16000' } } }),
    );
    this.unanswered += piece.length;
    if (this.unspoken !== null) {
      this.unspoken += piece.length;
    }
    if (this.unanswered >= UNANSWERED_SAMPLES || (this.unspoken ?? 0) >= MUTE_SAMPLES) {
      log.warn(
        { silent: this.unanswered < UNANSWERED_SAMPLES },
        'the provider stopped answering a session',
      );
      this.fail('temporary');
    }
  }

  private receive(data: unknown): void {
    if (this.ended) {
      return;
    }
    const text = data instanceof ArrayBuffer ? Buffer.from(data).toString() : String(data);
    const { setupComplete, serverContent, goAway } = Message.parse(JSON.parse(text));
    this.unanswered = 0;
    if (setupComplete !== undefined) {
      this.ready();
    }
    if (serverContent) {
      this.speak(serverContent.modelTurn?.parts ?? []);
      this.transcribe(serverContent);
    }
    if (goAway && !this.expiring && !this.ended) {
      this.expiring = true;
      this.options.onExpiring((Number.parseFloat(goAway.timeLeft ?? '') || 0) * 1_000);
    }
  }

  private ready(): void {
    clearTimeout(this.setup);
    const queued = this.queue ?? [];
    this.queue = null;
    this.options.onReady();
    for (const piece of queued) {
      if (!this.ended) {
        this.send(piece);
      }
    }
  }

  private speak(parts: { inlineData?: { data: string } | undefined }[]): void {
    for (const { inlineData } of parts) {
      if (!inlineData || this.ended) {
        continue;
      }
      const sound = soundIn(inlineData.data);
      if (!isSilent(sound)) {
        this.unspoken = null;
      }
      this.options.onSound(sound);
    }
  }

  private transcribe({
    inputTranscription: heard,
    outputTranscription: spoken,
  }: NonNullable<z.infer<typeof Message>['serverContent']>): void {
    if (this.ended || !(heard?.text || spoken?.text)) {
      return;
    }
    if (heard?.text) {
      this.language = heard.languageCode ?? this.language;
      this.unspoken ??= 0;
    }
    this.options.onWords({
      original: { final: heard?.text ?? '', tail: '' },
      translation: { final: spoken?.text ?? '', tail: '' },
      language: this.language,
    });
  }

  private fail(failure: VoiceFailure): void {
    if (this.ended) {
      return;
    }
    this.close();
    this.options.onFailure(failure);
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
        log.error({ cause: cause instanceof Error ? cause.name : typeof cause }, 'a session broke');
        try {
          this.fail('temporary');
        } catch (again) {
          log.error(
            { cause: again instanceof Error ? again.name : typeof again },
            'a session could not report that it broke',
          );
        }
      }
    };
  }
}

export function openGeminiSession(options: VoiceSessionOptions): VoiceSession {
  return new GeminiSession(options);
}
