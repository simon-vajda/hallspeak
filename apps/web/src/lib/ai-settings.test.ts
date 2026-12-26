import { describe, expect, it } from 'vitest';
import { keyPanel, keySaveError, keyStatusCopy } from './ai-settings';

const SAVED_AT = new Date(2026, 11, 26, 9, 5).getTime();
const answered = (result: 'accepted' | 'rejected' | 'unchecked') => ({ pending: false, result });
const pending = { pending: true, result: undefined };

describe('keyPanel', () => {
  it('asks for a key when none is saved', () => {
    expect(keyPanel({ keySavedAt: null, replacing: false, check: pending })).toEqual({
      view: 'form',
      replacing: false,
    });
  });

  it('is checking, never unchecked, until the answer arrives', () => {
    expect(keyPanel({ keySavedAt: SAVED_AT, replacing: false, check: pending })).toEqual({
      view: 'saved',
      status: 'checking',
    });
  });

  it.each(['accepted', 'rejected', 'unchecked'] as const)('shows a key that is %s', (result) => {
    const saved = { view: 'saved', status: result };
    const input = { keySavedAt: SAVED_AT, check: answered(result) };
    expect(keyPanel({ ...input, replacing: false })).toEqual(saved);
    expect(keyPanel({ ...input, replacing: true })).toEqual({ view: 'form', replacing: true });
  });

  it('does not take a failed check for a verdict', () => {
    const check = { pending: false, result: undefined };
    expect(keyPanel({ keySavedAt: SAVED_AT, replacing: false, check })).toEqual({
      view: 'saved',
      status: 'unchecked',
    });
  });
});

describe('keyStatusCopy', () => {
  const times = { savedAt: SAVED_AT, checkedAt: SAVED_AT, now: SAVED_AT + 5_000 };

  it('says when the key was saved and checked', () => {
    expect(keyStatusCopy('accepted', 'Soniox', times)).toEqual({
      title: 'Soniox accepts this key',
      note: 'Saved 26 Dec 2026, checked just now',
    });
    expect(keyStatusCopy('accepted', 'Soniox', { ...times, now: SAVED_AT + 60_000 }).note).toBe(
      'Saved 26 Dec 2026, checked at 09:05',
    );
  });

  it('names the provider in every other state', () => {
    expect(keyStatusCopy('checking', 'Soniox', times).note).toContain('Soniox has not answered');
    expect(keyStatusCopy('rejected', 'Soniox', times).title).toBe('Soniox rejected this key');
    expect(keyStatusCopy('unchecked', 'Soniox', times).note).toContain('saved and unchanged');
  });
});

describe('keySaveError', () => {
  it('tells an impossible key from a failed request', () => {
    expect(keySaveError('invalid_request')).toContain('not a valid key');
    expect(keySaveError('unavailable')).toContain('try again');
    expect(keySaveError(undefined)).toContain('try again');
  });
});
