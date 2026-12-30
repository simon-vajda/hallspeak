import type { OpusPacket } from '../media/tap';

/** What the provider hears and what it answers with; Opus converts to and from both itself. */
const SOURCE_RATE = 16_000;
export const VOICE_RATE = 24_000;
/** 20 ms at the provider's rate, the length of every packet a voice sends. */
export const FRAME_SAMPLES = VOICE_RATE / 50;

const RTP_RATE = 48_000;
/**
 * Up to here a jump in the timestamps is a sender that stopped transmitting silence, and
 * beyond it a mute or another producer, whose clock has nothing to do with the last one.
 */
const MAX_FILL = RTP_RATE;

export interface SourceDecoder {
  /** Raw mono sound at 16 kHz, or null for a packet that adds nothing. */
  push(packet: OpusPacket): Int16Array | null;
  free(): void;
}

export interface VoiceEncoder {
  /** Takes exactly `FRAME_SAMPLES` of raw mono sound at 24 kHz. */
  encode(frame: Int16Array): Uint8Array;
  free(): void;
}

/** Loaded on first use, so that a codec that cannot load costs a server its AI voices alone. */
const codec = () => import('libopus-wasm');

/**
 * Browsers stop sending during silence, and the provider has to hear that silence to know that
 * a sentence is over, so it is put back.
 */
export async function openSourceDecoder(): Promise<SourceDecoder> {
  const { createDecoder } = await codec();
  const decoder = await createDecoder({ sampleRate: SOURCE_RATE, channels: 1 });
  const perSample = RTP_RATE / SOURCE_RATE;
  let expected: number | null = null;

  return {
    push({ payload, timestamp }) {
      const gap = expected === null ? 0 : (timestamp - expected) | 0;
      // A duplicate, or one overtaken on the way: the place it belonged in is already filled.
      if (gap < 0 && gap >= -MAX_FILL) {
        return null;
      }
      const unrelated = Math.abs(gap) > MAX_FILL;
      if (unrelated) {
        decoder.reset();
      }
      let sound: Int16Array;
      try {
        sound = decoder.decode(payload);
      } catch {
        return null;
      }
      expected = (timestamp + sound.length * perSample) >>> 0;
      if (gap === 0 || unrelated) {
        return sound;
      }
      const missing = Math.round(gap / perSample);
      const filled = new Int16Array(missing + sound.length);
      filled.set(sound, missing);
      return filled;
    },
    free: () => decoder.free(),
  };
}

export async function openVoiceEncoder(): Promise<VoiceEncoder> {
  const { Application, createEncoder, Signal } = await codec();
  const encoder = await createEncoder({
    sampleRate: VOICE_RATE,
    channels: 1,
    application: Application.Voip,
    signal: Signal.Voice,
    bitrate: 32_000,
    fec: true,
    packetLossPercent: 10,
    frameSize: FRAME_SAMPLES,
  });
  return { encode: (frame) => encoder.encode(frame), free: () => encoder.free() };
}
