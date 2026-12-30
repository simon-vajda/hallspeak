import { describe, expect, it } from 'vitest';
import { AI_FEATURES, featureChip, keyPanel, keySaveError, keyStatusCopy } from './ai-settings';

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
    expect(keyStatusCopy('accepted', 'aiText', times)).toEqual({
      title: 'Soniox accepts this key',
      note: 'Saved 26 Dec 2026, checked just now',
    });
    expect(keyStatusCopy('accepted', 'aiVoice', { ...times, now: SAVED_AT + 60_000 })).toEqual({
      title: 'Gemini accepts this key',
      note: 'Saved 26 Dec 2026, checked at 09:05',
    });
  });

  it.each([
    ['aiText', 'Soniox', 'AI text will not run until it is replaced.'],
    ['aiVoice', 'Gemini', 'AI voices stay interrupted until it is replaced.'],
  ] as const)('names the provider of %s in every other state', (feature, provider, rejected) => {
    expect(keyStatusCopy('checking', feature, times).note).toContain(
      `${provider} has not answered`,
    );
    expect(keyStatusCopy('rejected', feature, times)).toEqual({
      title: `${provider} rejected this key`,
      note: rejected,
    });
    expect(keyStatusCopy('unchecked', feature, times).note).toBe(
      `${provider} did not answer. The key is saved and unchanged.`,
    );
  });
});

describe('featureChip', () => {
  it('follows the key and its check, and claims nothing it does not know', () => {
    expect(featureChip(null, pending)).toEqual({ ready: false, label: 'Not set up' });
    expect(featureChip(SAVED_AT, answered('accepted'))).toEqual({
      ready: true,
      label: 'Ready to use',
    });
    expect(featureChip(SAVED_AT, answered('rejected'))).toEqual({
      ready: false,
      label: 'Not running',
    });
    expect(featureChip(SAVED_AT, pending)).toBeNull();
    expect(featureChip(SAVED_AT, answered('unchecked'))).toBeNull();
    expect(featureChip(SAVED_AT, { pending: false, result: undefined })).toBeNull();
  });
});

describe('AI_FEATURES', () => {
  it('states no price and warns about the free tier of Gemini alone', () => {
    expect(JSON.stringify(AI_FEATURES)).not.toMatch(/[$€]|USD/);
    expect(AI_FEATURES.aiVoice.keyNote).toContain('billing enabled');
    expect(AI_FEATURES.aiText.keyNote).toBeNull();
  });
});

describe('keySaveError', () => {
  it('tells an impossible key from a failed request', () => {
    expect(keySaveError('invalid_request')).toContain('not a valid key');
    expect(keySaveError('unavailable')).toContain('try again');
    expect(keySaveError(undefined)).toContain('try again');
  });
});
