import { describe, expect, it } from 'vitest';
import { OggOpusPacker } from './ogg-opus';

const SILENCE = Buffer.from([0xf8, 0xff, 0xfe]);
/** A 20 ms mono frame, distinguishable from filled silence. */
const speech = (tag: number) => Buffer.from([0x78, tag]);

interface Page {
  flags: number;
  granule: number;
  sequence: number;
  packets: Buffer[];
}

function pagesOf(...chunks: Array<Buffer | null>): Page[] {
  const bytes = Buffer.concat(chunks.filter((chunk) => chunk !== null));
  const pages: Page[] = [];
  let at = 0;
  while (at < bytes.length) {
    expect(bytes.toString('latin1', at, at + 4)).toBe('OggS');
    const segments = bytes.readUInt8(at + 26);
    let offset = at + 27 + segments;
    const packets: Buffer[] = [];
    let start = offset;
    for (let i = 0; i < segments; i++) {
      const size = bytes.readUInt8(at + 27 + i);
      offset += size;
      if (size < 255) {
        packets.push(bytes.subarray(start, offset));
        start = offset;
      }
    }
    pages.push({
      flags: bytes.readUInt8(at + 5),
      granule: Number(bytes.readBigUInt64LE(at + 6)),
      sequence: bytes.readUInt32LE(at + 18),
      packets,
    });
    at = offset;
  }
  return pages;
}

function pack(packets: Array<{ payload: Buffer; timestamp: number }>) {
  const packer = new OggOpusPacker();
  packer.header();
  const pages = pagesOf(...packets.map((packet) => packer.push(packet)), packer.flush());
  return { granule: pages.at(-1)?.granule, packets: pages.flatMap((page) => page.packets) };
}

describe('OggOpusPacker', () => {
  it('starts with the two Opus header pages', () => {
    const [head, tags] = pagesOf(new OggOpusPacker().header());

    expect(head).toMatchObject({ flags: 2, granule: 0, sequence: 0 });
    expect(head?.packets[0]?.toString('latin1', 0, 8)).toBe('OpusHead');
    expect(tags).toMatchObject({ flags: 0, granule: 0, sequence: 1 });
    expect(tags?.packets[0]?.toString('latin1', 0, 8)).toBe('OpusTags');
  });

  it('emits a page for every tenth of a second', () => {
    const packer = new OggOpusPacker();
    const pushed = Array.from({ length: 10 }, (_, i) =>
      packer.push({ payload: speech(i), timestamp: i * 960 }),
    );

    expect(pushed.map((page) => page !== null)).toEqual(
      Array.from({ length: 10 }, (_, i) => i % 5 === 4),
    );
    expect(pagesOf(...pushed).map((page) => page.granule)).toEqual([4800, 9600]);
    expect(packer.flush()).toBeNull();
  });

  it('puts back the silence a browser did not send', () => {
    const { packets, granule } = pack([
      { payload: speech(1), timestamp: 0 },
      { payload: speech(2), timestamp: 20 * 960 },
    ]);

    expect(packets).toEqual([speech(1), ...Array(19).fill(SILENCE), speech(2)]);
    expect(granule).toBe(21 * 960);
  });

  it('continues without a gap after a pause or on another producer’s clock', () => {
    for (const timestamp of [5 * 48_000, 3_000_000_000]) {
      const { packets, granule } = pack([
        { payload: speech(1), timestamp: 0 },
        { payload: speech(2), timestamp },
        { payload: speech(3), timestamp: timestamp + 960 },
      ]);

      expect(packets).toEqual([speech(1), speech(2), speech(3)]);
      expect(granule).toBe(3 * 960);
    }
  });

  it('counts across the timestamp wrapping around', () => {
    const { packets } = pack([
      { payload: speech(1), timestamp: 0xffffffff - 959 },
      { payload: speech(2), timestamp: 0 },
      { payload: speech(3), timestamp: 2 * 960 },
    ]);

    expect(packets).toEqual([speech(1), speech(2), SILENCE, speech(3)]);
  });

  it('drops a duplicate and a packet that arrives too late', () => {
    const { packets } = pack([
      { payload: speech(1), timestamp: 0 },
      { payload: speech(3), timestamp: 1920 },
      { payload: speech(2), timestamp: 960 },
      { payload: speech(3), timestamp: 1920 },
      { payload: speech(4), timestamp: 2880 },
    ]);

    expect(packets).toEqual([speech(1), SILENCE, speech(3), speech(4)]);
  });

  it('reads how long a packet is from the packet', () => {
    const sixtyMilliseconds = Buffer.from([0x58, 1]);
    const twoTwenties = Buffer.from([0x79, 1, 1]);
    const { packets, granule } = pack([
      { payload: sixtyMilliseconds, timestamp: 0 },
      { payload: twoTwenties, timestamp: 2880 },
      { payload: speech(1), timestamp: 2880 + 1920 },
    ]);

    expect(packets).toEqual([sixtyMilliseconds, twoTwenties, speech(1)]);
    expect(granule).toBe(6 * 960);
  });

  it('keeps a packet longer than one lacing value whole', () => {
    const long = Buffer.concat([Buffer.from([0x78]), Buffer.alloc(509, 1)]);

    expect(pack([{ payload: long, timestamp: 0 }]).packets).toEqual([long]);
  });
});
