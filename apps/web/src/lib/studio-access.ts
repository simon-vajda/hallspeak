import type { StudioSettings } from '@hallspeak/contract/socket';

/** What a studio may show about guests: a hidden channel has none, and unheard is not hidden. */
export type GuestAccess = 'open' | 'hidden' | 'unknown';

export function guestAccess(settings: StudioSettings | null): GuestAccess {
  if (settings === null) {
    return 'unknown';
  }
  return settings.hidden ? 'hidden' : 'open';
}

export interface StudioBadge {
  label: string;
  live: boolean;
  showDot: boolean;
}
