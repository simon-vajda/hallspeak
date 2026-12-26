import type { OpusPacket } from '../media/tap';

const SAMPLE_RATE = 48_000;
const PAGE_SAMPLES = SAMPLE_RATE / 10;
const SILENCE_SAMPLES = 960;
/** One 20 ms mono frame of silence. */
const SILENCE = Buffer.from([0xf8, 0xff, 0xfe]);
/**
 * Up to here a jump in the timestamps is a sender that stopped transmitting silence, and
 * beyond it a mute or another producer, whose clock has nothing to do with the last one.
 */
const MAX_FILL_SAMPLES = SAMPLE_RATE;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index << 24;
  for (let bit = 0; bit < 8; bit++) {
    value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  }
  return value >>> 0;
});

function crc(page: Buffer): number {
  let value = 0;
  for (const byte of page) {
    value = ((value << 8) ^ (CRC_TABLE[((value >>> 24) ^ byte) & 0xff] ?? 0)) >>> 0;
  }
  return value;
}

/** RFC 6716 section 3.1: the first byte names the frame length and how many frames follow. */
function samplesIn(payload: Buffer): number {
  const toc = payload.readUInt8(0);
  const config = toc >> 3;
  const frame =
    config < 12
      ? ([480, 960, 1920, 2880][config & 3] ?? SILENCE_SAMPLES)
      : config < 16
        ? 480 << (config & 1)
        : 120 << (config & 3);
  const code = toc & 3;
  const frames = code === 0 ? 1 : code < 3 ? 2 : payload.length > 1 ? payload.readUInt8(1) & 63 : 1;
  return frame * frames;
}

/**
 * Turns Opus packets into one continuous Ogg stream (RFC 7845) without decoding them.
 *
 * Browsers stop sending during silence. A speech recogniser needs to receive that silence to
 * know that a sentence is over, so the missing frames are put back.
 */
export class OggOpusPacker {
  private readonly packets: Buffer[] = [];
  private pageNumber = 0;
  private pendingSamples = 0;
  private granule = 0;
  private expected: number | null = null;

  header(): Buffer<ArrayBuffer> {
    const head = Buffer.alloc(19);
    head.write('OpusHead', 0);
    head.writeUInt8(1, 8);
    head.writeUInt8(1, 9);
    head.writeUInt32LE(SAMPLE_RATE, 12);
    const tags = Buffer.alloc(16);
    tags.write('OpusTags', 0);
    return Buffer.concat([this.page([head], 0x02), this.page([tags], 0)]);
  }

  /** A page once a tenth of a second is ready, and null until then. */
  push({ payload, timestamp }: OpusPacket): Buffer<ArrayBuffer> | null {
    if (this.expected !== null) {
      const gap = (timestamp - this.expected) | 0;
      // A duplicate, or one overtaken on the way: the place it belonged in is already filled.
      if (gap < 0 && gap >= -MAX_FILL_SAMPLES) {
        return null;
      }
      if (gap > 0 && gap <= MAX_FILL_SAMPLES) {
        for (let filled = SILENCE_SAMPLES; filled <= gap; filled += SILENCE_SAMPLES) {
          this.add(SILENCE, SILENCE_SAMPLES);
        }
      }
    }
    const samples = samplesIn(payload);
    this.add(payload, samples);
    this.expected = (timestamp + samples) >>> 0;
    return this.pendingSamples >= PAGE_SAMPLES ? this.flush() : null;
  }

  flush(): Buffer<ArrayBuffer> | null {
    if (this.packets.length === 0) {
      return null;
    }
    this.granule += this.pendingSamples;
    this.pendingSamples = 0;
    return this.page(this.packets.splice(0), 0);
  }

  private add(payload: Buffer, samples: number): void {
    this.packets.push(payload);
    this.pendingSamples += samples;
  }

  private page(packets: Buffer[], flags: number): Buffer<ArrayBuffer> {
    const lacing = packets.flatMap(({ length }) => [
      ...Array<number>(Math.floor(length / 255)).fill(255),
      length % 255,
    ]);
    const header = Buffer.alloc(27);
    header.write('OggS', 0);
    header.writeUInt8(flags, 5);
    header.writeBigUInt64LE(BigInt(this.granule), 6);
    header.writeUInt32LE(1, 14);
    header.writeUInt32LE(this.pageNumber++, 18);
    header.writeUInt8(lacing.length, 26);
    const page = Buffer.concat([header, Buffer.from(lacing), ...packets]);
    page.writeUInt32LE(crc(page), 22);
    return page;
  }
}
