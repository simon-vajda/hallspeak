/** A leaf, so that `listener-history` can read it without importing what makes the voices. */
const starts = new Map<number, number>();

/** When the current broadcast of an AI voice channel began; undefined while it is off air. */
export function voiceStartedAt(channelId: number): number | undefined {
  return starts.get(channelId);
}

export function setVoiceStart(channelId: number, startedAt: number | null): void {
  if (startedAt === null) {
    starts.delete(channelId);
  } else {
    starts.set(channelId, startedAt);
  }
}
