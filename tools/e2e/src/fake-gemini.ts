import { createServer, type Server } from 'node:http';
import { type WebSocket, WebSocketServer } from 'ws';

/** Repeated in `compose.yaml`, which points the server here. */
const PORT = 45950;

const SAMPLES_PER_SECOND = 24_000;
/** The server sends pieces of this length, and each is answered with one of the same length. */
const PIECE_SECONDS = 0.1;
const TONE_HZ = 660;
const VOICES = ['Kore', 'Aoede', 'Sulafat', 'Charon', 'Iapetus', 'Algieba'];

function peakOf(pcm: Buffer): number {
  let peak = 0;
  for (let at = 0; at + 1 < pcm.length; at += 2) {
    peak = Math.max(peak, Math.abs(pcm.readInt16LE(at)));
  }
  return peak;
}

/** Speaks a tone for as long as it hears something, like a translation that never pauses. */
function converse(socket: WebSocket) {
  let sample = 0;
  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());
    if (message.setup) {
      socket.send(JSON.stringify({ setupComplete: {} }));
      return;
    }
    const heard = message.realtimeInput?.audio?.data;
    if (!heard) {
      return;
    }
    const speaks = peakOf(Buffer.from(heard, 'base64')) > 100;
    const answer = Buffer.alloc(SAMPLES_PER_SECOND * PIECE_SECONDS * 2);
    for (let at = 0; speaks && at < answer.length; at += 2) {
      sample += 1;
      const wave = Math.sin((2 * Math.PI * TONE_HZ * sample) / SAMPLES_PER_SECOND);
      answer.writeInt16LE(Math.round(8_000 * wave), at);
    }
    const modelTurn = { parts: [{ inlineData: { data: answer.toString('base64') } }] };
    socket.send(JSON.stringify({ serverContent: { modelTurn } }));
  });
}

/**
 * Answers in Gemini's place, on this machine rather than in the stack, so that a test can take it
 * away and bring it back.
 */
export class FakeGemini {
  #down = false;
  readonly #sockets: WebSocketServer;

  private constructor(private readonly server: Server) {
    this.#sockets = new WebSocketServer({ server });
    this.#sockets.on('connection', (socket) => {
      if (this.#down) {
        socket.close(1011);
        return;
      }
      converse(socket);
    });
  }

  static async start(): Promise<FakeGemini> {
    const voices = VOICES.map((display_name) => ({
      display_name,
      gender: 'female',
      description: 'A test voice.',
    }));
    const server = createServer((_, response) => {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ voices }));
    });
    const fake = new FakeGemini(server);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(PORT, resolve);
    });
    return fake;
  }

  /** Ends every conversation and refuses new ones. */
  takeDown() {
    this.#down = true;
    for (const socket of this.#sockets.clients) {
      socket.close(1011);
    }
  }

  bringBack() {
    this.#down = false;
  }

  async stop(): Promise<void> {
    for (const socket of this.#sockets.clients) {
      socket.terminate();
    }
    await new Promise((resolve) => this.server.close(resolve));
  }
}
