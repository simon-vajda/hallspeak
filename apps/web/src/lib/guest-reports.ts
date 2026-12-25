import type { SentMap } from '@hallspeak/client-core/channel';
import type { ReportCategory } from '@hallspeak/contract/socket';

export interface ChannelReports {
  /** When each category was last accepted, which is what the sheet's own disable reads. */
  sent: SentMap;
  /** A problem was reported on this channel and not yet said to be fixed. */
  open: boolean;
}

/**
 * Reports by channel slug. The server scopes both the cooldown and the right to resolve to one
 * connection, so this lives and dies with the connection rather than with a page.
 */
export type GuestReports = Record<string, ChannelReports>;

export const initialGuestReports: GuestReports = {};

const NO_REPORTS: ChannelReports = { sent: {}, open: false };

export function reportsFor(reports: GuestReports, slug: string): ChannelReports {
  return reports[slug] ?? NO_REPORTS;
}

export function afterReportSent(
  reports: GuestReports,
  slug: string,
  category: ReportCategory,
  at: number,
): GuestReports {
  return {
    ...reports,
    [slug]: { sent: { ...reportsFor(reports, slug).sent, [category]: at }, open: true },
  };
}

/** The episode closes; the cooldown does not, because the server still enforces it. */
export function afterReportsResolved(reports: GuestReports, slug: string): GuestReports {
  return { ...reports, [slug]: { ...reportsFor(reports, slug), open: false } };
}

export function afterBroadcastEnded(reports: GuestReports, slug: string): GuestReports {
  if (reports[slug] === undefined) {
    return reports;
  }
  const { [slug]: _ended, ...rest } = reports;
  return rest;
}

export function afterConnectionLost(): GuestReports {
  return initialGuestReports;
}
