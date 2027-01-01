import { describe, expect, it } from 'vitest';
import { playbackTitle, reportCopy } from './ai-voice';

describe('playbackTitle', () => {
  it('marks an AI voice, and nothing else', () => {
    expect(playbackTitle({ name: 'German', kind: 'ai_voice' })).toBe('German · AI voice');
    expect(playbackTitle({ name: 'German', kind: 'interpreted' })).toBe('German');
    expect(playbackTitle({ name: 'German' })).toBe('German');
  });
});

describe('reportCopy', () => {
  it('names an interpreter only where there is one', () => {
    expect(Object.values(reportCopy('ai_voice')).join(' ')).not.toMatch(/interpreter/i);
    expect(reportCopy('interpreted').anonymous).toContain('the interpreter');
    expect(reportCopy(undefined)).toBe(reportCopy('interpreted'));
  });
});
