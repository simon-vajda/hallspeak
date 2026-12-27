import { describe, expect, it } from 'vitest';
import {
  afterBroadcastEnded,
  afterConnectionLost,
  afterReportSent,
  afterReportsResolved,
  type GuestReports,
  initialGuestReports,
  reportsFor,
} from './guest-reports';

const both: GuestReports = {
  english: { sent: { silent: 1_000 }, open: true },
  spanish: { sent: { silent: 2_000 }, open: true },
};

describe('guest reports', () => {
  it('records a report on its own channel only', () => {
    const next = afterReportSent(initialGuestReports, 'english', 'silent', 1_000);

    expect(reportsFor(next, 'english')).toEqual({ sent: { silent: 1_000 }, open: true });
    expect(reportsFor(next, 'spanish')).toEqual({ sent: {}, open: false });
  });

  it('keeps separate times for the same category on two channels', () => {
    const sent = afterReportSent(
      afterReportSent(initialGuestReports, 'english', 'silent', 1_000),
      'spanish',
      'silent',
      2_000,
    );
    const next = afterReportsResolved(sent, 'english');

    expect(reportsFor(next, 'english')).toEqual({ sent: { silent: 1_000 }, open: false });
    expect(reportsFor(next, 'spanish')).toEqual({ sent: { silent: 2_000 }, open: true });
  });

  it('closes the open report on resolve and keeps the sent times', () => {
    const next = afterReportsResolved(both, 'english');

    expect(reportsFor(next, 'english')).toEqual({ sent: { silent: 1_000 }, open: false });
    expect(reportsFor(next, 'spanish')).toEqual(both.spanish);
  });

  it('clears only the channel whose broadcast ended', () => {
    const next = afterBroadcastEnded(both, 'english');

    expect(reportsFor(next, 'english')).toEqual({ sent: {}, open: false });
    expect(reportsFor(next, 'spanish')).toEqual(both.spanish);
  });

  it('clears every channel when the connection is lost', () => {
    const next = afterConnectionLost();

    expect(reportsFor(next, 'english')).toEqual({ sent: {}, open: false });
    expect(reportsFor(next, 'spanish')).toEqual({ sent: {}, open: false });
  });
});
