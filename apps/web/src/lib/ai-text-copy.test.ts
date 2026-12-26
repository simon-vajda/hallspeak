import type { AiTextStatus } from '@hallspeak/contract/socket';
import { describe, expect, it } from 'vitest';
import { aiTextCopy, aiTextOffNote } from './ai-text-copy';

const SOURCE = 'Magyar (eredeti)';

const cases: [AiTextStatus | null, string, string, [string, string], [string, string] | null][] = [
  [
    { state: 'waiting' },
    'neutral',
    'Waiting for source',
    [
      'Waiting for Magyar (eredeti) to go on air',
      'Text appears here by itself. It is machine text, so names and numbers can be wrong.',
    ],
    null,
  ],
  [
    { state: 'starting' },
    'neutral',
    'Starting…',
    [
      'Starting…',
      'Magyar (eredeti) is on air. The first words can take a few seconds. It is machine text, so names and numbers can be wrong.',
    ],
    null,
  ],
  [
    { state: 'translating' },
    'live',
    'Translating',
    [
      'Starting…',
      'Magyar (eredeti) is on air. The first words can take a few seconds. It is machine text, so names and numbers can be wrong.',
    ],
    null,
  ],
  [
    { state: 'source_muted' },
    'neutral',
    'Source muted',
    [
      'Magyar (eredeti) is muted',
      'Text starts by itself when the speaker’s channel is unmuted. It is machine text, so names and numbers can be wrong.',
    ],
    null,
  ],
  [
    { state: 'unavailable', reason: 'not_answering' },
    'warn',
    'Unavailable',
    ['The translation service is not answering', 'Trying again by itself. Audio is not affected.'],
    ['The translation service is not answering.', 'Trying again by itself. Audio is not affected.'],
  ],
  [
    { state: 'unavailable', reason: 'key_rejected' },
    'destructive',
    'Unavailable',
    [
      'The translation service rejected the key',
      'The admin has to replace it in AI settings. Audio is not affected.',
    ],
    [
      'The translation service rejected the key.',
      'The admin has to replace it. Audio is not affected.',
    ],
  ],
  [
    { state: 'unavailable', reason: 'no_credit' },
    'destructive',
    'Unavailable',
    [
      'The translation account is out of credit',
      'The admin has to add credit with the provider. Audio is not affected.',
    ],
    [
      'The translation account is out of credit.',
      'The admin has to add credit. Audio is not affected.',
    ],
  ],
  [
    { state: 'unavailable', reason: 'no_key' },
    'destructive',
    'Unavailable',
    ['No provider key is saved', 'The admin has to add one in AI settings. Audio is not affected.'],
    [
      'No provider key is saved.',
      'The admin has to add one in AI settings. Audio is not affected.',
    ],
  ],
  [
    null,
    'neutral',
    'Connecting…',
    [
      'Connecting…',
      'Text appears here once the studio is connected. It is machine text, so names and numbers can be wrong.',
    ],
    null,
  ],
];

describe('aiTextCopy', () => {
  it.each(cases)('says why text is or is not arriving: %o', (status, tone, label, empty, fault) => {
    expect(aiTextCopy(status, SOURCE)).toEqual({
      tone,
      label,
      empty: { title: empty[0], note: empty[1] },
      fault: fault && { lead: fault[0], note: fault[1] },
    });
  });
});

describe('aiTextOffNote', () => {
  it('names the language of the translation', () => {
    expect(aiTextOffNote('English')).toBe(
      'Shows what the speaker is saying, in English. It is machine text and can be wrong.',
    );
  });
});
