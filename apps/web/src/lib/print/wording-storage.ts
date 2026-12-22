import { WORDING_FIELDS, type Wording, type WordingField } from './texts';

export const PRINT_WORDING_STORAGE_KEY = 'hallspeak-print-wording';

/** Only what differs from the defaults, so improved default wording still reaches everyone. */
export type StoredWording = {
  general: Partial<Wording>;
  /** A map because channel names are arbitrary input, `__proto__` included. */
  channels: Map<string, Partial<Wording>>;
};

export type WordingChange = {
  channel: string | null;
  field: WordingField;
  /** Undefined puts the default back. */
  value: string | undefined;
};

export const NO_WORDING: StoredWording = { general: {}, channels: new Map() };

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseWording(value: unknown): Partial<Wording> {
  const stored = object(value);
  const wording: Partial<Wording> = {};
  for (const field of WORDING_FIELDS) {
    const text = stored[field];
    if (typeof text === 'string') {
      wording[field] = text;
    }
  }
  return wording;
}

/** Every field stands on its own, so one bad value never costs the others. */
export function parseStoredWording(raw: string | null): StoredWording {
  let parsed: unknown;
  try {
    parsed = raw === null ? null : JSON.parse(raw);
  } catch {
    return NO_WORDING;
  }

  const stored = object(parsed);
  return {
    general: parseWording(stored.general),
    channels: new Map(
      Object.entries(object(stored.channels)).map(([name, wording]) => [
        name,
        parseWording(wording),
      ]),
    ),
  };
}

export function serializeWording({ general, channels }: StoredWording): string {
  return JSON.stringify({ general, channels: Object.fromEntries(channels) });
}

export function wordingFor(stored: StoredWording, channel: string | null): Partial<Wording> {
  return channel === null ? stored.general : (stored.channels.get(channel) ?? {});
}

export function changeWording(
  stored: StoredWording,
  { channel, field, value }: WordingChange,
): StoredWording {
  const wording = { ...wordingFor(stored, channel) };
  if (value === undefined) {
    delete wording[field];
  } else {
    wording[field] = value;
  }

  if (channel === null) {
    return { ...stored, general: wording };
  }
  const channels = new Map(stored.channels);
  if (Object.keys(wording).length === 0) {
    channels.delete(channel);
  } else {
    channels.set(channel, wording);
  }
  return { ...stored, channels };
}
