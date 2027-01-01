import { describe, expect, it } from 'vitest';
import type { OpusPacket } from '../media/tap';
import { FRAME_SAMPLES, openSourceDecoder, openVoiceEncoder } from './opus';

const tone = (samples: number, rate: number, from = 0) =>
  Int16Array.from({ length: samples }, (_, index) =>
    Math.round(8_000 * Math.sin((2 * Math.PI * 440 * (from + index)) / rate)),
  );
const level = (pcm: Int16Array) =>
  Math.sqrt(pcm.reduce((sum, value) => sum + value * value, 0) / pcm.length);

async function packets(count: number, timestamp = 0): Promise<OpusPacket[]> {
  const encoder = await openVoiceEncoder();
  return Array.from({ length: count }, (_, index) => ({
    payload: Buffer.from(encoder.encode(tone(FRAME_SAMPLES, 24_000, index * FRAME_SAMPLES))),
    timestamp: (timestamp + index * 960) >>> 0,
  }));
}

describe('converting between Opus and raw sound', () => {
  it('keeps the length and the level of a tone', async () => {
    const decoder = await openSourceDecoder();

    const pieces = (await packets(50)).map((packet) => decoder.push(packet) ?? new Int16Array());

    expect(pieces.reduce((sum, piece) => sum + piece.length, 0)).toBe(16_000);
    const settled = pieces.slice(10, 40).map(level);
    for (const value of settled) {
      expect(value).toBeGreaterThan(5_000);
      expect(value).toBeLessThan(6_300);
    }
  });

  it('puts back the silence a quiet microphone did not send', async () => {
    const decoder = await openSourceDecoder();
    const [first, , later] = await packets(3);
    decoder.push(first as OpusPacket);

    const piece = decoder.push({ payload: (later as OpusPacket).payload, timestamp: 960 + 19_200 });

    expect(piece?.length).toBe(6_400 + 320);
    expect(piece?.subarray(0, 6_400).every((sample) => sample === 0)).toBe(true);
  });

  it('does not take a wrapped timestamp for a gap', async () => {
    const decoder = await openSourceDecoder();

    const lengths = (await packets(3, 0xffffffff - 959)).map(
      (packet) => decoder.push(packet)?.length,
    );

    expect(lengths).toEqual([320, 320, 320]);
  });

  it('starts afresh when the clock jumps, as it does with another producer', async () => {
    const decoder = await openSourceDecoder();
    const [first, second] = await packets(2);
    decoder.push(first as OpusPacket);

    expect(decoder.push({ ...(second as OpusPacket), timestamp: 3_000_000_000 })?.length).toBe(320);
  });

  it('skips a duplicate and a packet that is not Opus', async () => {
    const decoder = await openSourceDecoder();
    const [first, second] = (await packets(2)) as [OpusPacket, OpusPacket];
    decoder.push(first);

    expect(decoder.push(first)).toBeNull();
    expect(decoder.push({ payload: Buffer.from([0xff]), timestamp: 960 })).toBeNull();
    expect(decoder.push({ ...second, timestamp: 1_920 })?.length).toBe(640);
  });
});
