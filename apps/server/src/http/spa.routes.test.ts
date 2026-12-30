import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../db/client';
import { createTestApi } from '../testing/api';

const INDEX = `<!doctype html>
<html>
  <head>
    <!-- hallspeak:metadata:start -->
    <title>Hallspeak</title>
    <meta name="description" content="Listen to live interpretation in your language." />
    <meta property="og:title" content="Hallspeak" />
    <meta property="og:description" content="Listen to live interpretation in your language." />
    <!-- hallspeak:metadata:end -->
    <script type="module" src="/assets/app-hash.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`;

const SPEAKER_CODE = 'speaker-secret';
const TRUSTED_PROXY = '192.0.2.1';
const from = (ip: string) => ({ incoming: { socket: { remoteAddress: ip } } });

let app: typeof import('../app')['app'];
let db: Db;
let cleanupApi: () => void;
let webRoot: string;
let originalWebRoot: string | undefined;
let originalTrustedProxies: string | undefined;
let createSpaRoutes: typeof import('./spa.routes')['createSpaRoutes'];

beforeAll(async () => {
  webRoot = mkdtempSync(join(tmpdir(), 'hallspeak-web-'));
  mkdirSync(join(webRoot, 'assets'));
  writeFileSync(join(webRoot, 'index.html'), INDEX);
  writeFileSync(join(webRoot, 'assets', 'app-hash.js'), 'console.log("asset");');

  originalWebRoot = process.env.WEB_ROOT;
  process.env.WEB_ROOT = webRoot;
  originalTrustedProxies = process.env.TRUSTED_PROXY_IPS;
  process.env.TRUSTED_PROXY_IPS = TRUSTED_PROXY;

  const testApi = await createTestApi();
  ({ db, cleanup: cleanupApi } = testApi);

  const [{ createEvent }, { createChannel }, spaModule] = await Promise.all([
    import('../core/events.service'),
    import('../core/channels.service'),
    import('./spa.routes'),
  ]);
  ({ createSpaRoutes } = spaModule);

  const event = createEvent(
    db,
    { name: 'Sunday Service', description: 'Weekly gathering.', enabled: true },
    () => '123456',
  );
  createChannel(
    db,
    event.id,
    { slug: 'english', name: 'English', enabled: true },
    () => SPEAKER_CODE,
  );
  createChannel(db, event.id, { slug: 'hidden', name: 'Hidden' }, () => 'hidden-secret');
  createChannel(
    db,
    event.id,
    { slug: 'original', name: 'Original', enabled: true, hidden: true },
    () => 'original-secret',
  );
  const voice = {
    kind: 'ai_voice',
    aiVoice: { sourceChannelId: 1, targetLanguage: 'de', voice: 'Kore' },
  } as const;
  createChannel(
    db,
    event.id,
    { slug: 'german', name: 'German', enabled: true, ...voice },
    () => 'german-secret',
  );
  createChannel(db, event.id, { slug: 'polish', name: 'Polish', ...voice }, () => 'polish-secret');
  createEvent(db, { name: 'No Description', enabled: true }, () => '123457');
  createEvent(db, { name: 'Disabled Event' }, () => '123458');

  const hostile = createEvent(
    db,
    {
      name: 'Event <script>alert("title")</script> & Friends',
      description: 'Description " onmouseover="alert(1)" <b>unsafe</b>',
      enabled: true,
    },
    () => '123459',
  );
  createChannel(
    db,
    hostile.id,
    { slug: 'escape', name: 'English <img src=x onerror=alert(1)>', enabled: true },
    () => 'escape-secret',
  );

  ({ app } = await import('../app'));
});

afterAll(() => {
  cleanupApi();
  rmSync(webRoot, { recursive: true, force: true });
  if (originalWebRoot === undefined) {
    delete process.env.WEB_ROOT;
  } else {
    process.env.WEB_ROOT = originalWebRoot;
  }
  if (originalTrustedProxies === undefined) {
    delete process.env.TRUSTED_PROXY_IPS;
  } else {
    process.env.TRUSTED_PROXY_IPS = originalTrustedProxies;
  }
});

describe('SPA build handling', () => {
  it('leaves SPA routes disabled when build directory is absent', () => {
    expect(createSpaRoutes(join(webRoot, 'absent'))).toBeUndefined();
  });

  it('fails on a present build without the metadata markers', () => {
    const malformed = join(webRoot, 'malformed');
    mkdirSync(malformed);
    writeFileSync(join(malformed, 'index.html'), '<html><title>Hallspeak</title></html>');

    expect(() => createSpaRoutes(malformed)).toThrow(
      'Built index.html must contain exactly one Hallspeak metadata marker pair.',
    );
  });

  it('fails on a present build without index.html', () => {
    const missingIndex = join(webRoot, 'missing-index');
    mkdirSync(missingIndex);

    expect(() => createSpaRoutes(missingIndex)).toThrow(/ENOENT|no such file/i);
  });
});

describe('static files and default shell', () => {
  it('renders index.html dynamically with default metadata', async () => {
    const response = await app.request('/index.html');
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    expect(body).toContain('<title>Hallspeak</title>');
    expect(body).toContain(
      '<meta name="description" content="Listen to live interpretation in your language." />',
    );
    expect(body).toContain('/assets/app-hash.js');
  });

  it('uses default metadata for an unknown non-event SPA route', async () => {
    const response = await app.request('/somewhere');

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<title>Hallspeak</title>');
  });

  it('serves hashed assets unchanged with immutable caching', async () => {
    const response = await app.request('/assets/app-hash.js');

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(await response.text()).toBe('console.log("asset");');
  });

  it('renders an absolute og:image from the request origin', async () => {
    const response = await app.request('http://hallspeak.example/somewhere');

    expect(await response.text()).toContain(
      '<meta property="og:image" content="http://hallspeak.example/og-image.png" />',
    );
  });

  it('believes forwarded scheme and host only from a trusted proxy', async () => {
    const headers = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'listen.example' };
    const trusted = await app.request('http://internal:3000/', { headers }, from(TRUSTED_PROXY));
    const untrusted = await app.request('http://internal:3000/', { headers }, from('10.9.9.9'));

    expect(await trusted.text()).toContain('content="https://listen.example/og-image.png"');
    expect(await untrusted.text()).toContain('content="http://internal:3000/og-image.png"');
  });

  it('keeps unmatched API requests outside the SPA', async () => {
    const response = await app.request('/api/missing');

    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Type')).toContain('application/json');
  });
});

describe('public-link metadata', () => {
  it('renders stored event metadata', async () => {
    const response = await app.request('/events/123456');
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('<title>Sunday Service | Hallspeak</title>');
    expect(body).toContain('<meta name="description" content="Weekly gathering." />');
    expect(body).toContain('<meta property="og:title" content="Sunday Service | Hallspeak" />');
    expect(body).toContain('<meta property="og:description" content="Weekly gathering." />');
  });

  it('uses event fallback copy when description is null', async () => {
    const response = await app.request('/events/123457/');

    expect(await response.text()).toContain(
      '<meta name="description" content="Listen to No Description live in your language." />',
    );
  });

  it('renders listener channel metadata for absent or empty speaker codes', async () => {
    for (const suffix of ['', '?speaker_code=']) {
      const response = await app.request(`/events/123456/english${suffix}`);
      const body = await response.text();

      expect(response.status).toBe(200);
      expect(body).toContain('<title>Sunday Service - English | Hallspeak</title>');
      expect(body).toContain(
        '<meta name="description" content="Listen to Sunday Service on the English channel." />',
      );
    }
  });

  it('renders speaker copy after validating the code without exposing it', async () => {
    const response = await app.request(`/events/123456/english?speaker_code=${SPEAKER_CODE}`);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain(
      '<meta name="description" content="Join as the speaker on the English channel for Sunday Service." />',
    );
    expect(body).not.toContain(SPEAKER_CODE);
  });

  it('returns generic metadata for missing resources and stale speaker links', async () => {
    const cases = [
      ['/events/000000', 404, 'Link not found | Hallspeak'],
      ['/events/not-a-pin', 404, 'Link not found | Hallspeak'],
      ['/events/123456/missing', 404, 'Link not found | Hallspeak'],
      ['/events/123456/INVALID', 404, 'Link not found | Hallspeak'],
      ['/events/123456/english?speaker_code=wrong', 403, 'Speaker link expired | Hallspeak'],
    ] as const;

    for (const [path, status, title] of cases) {
      const response = await app.request(path, undefined, from(`10.0.0.${status}`));
      expect(response.status).toBe(status);
      expect(await response.text()).toContain(`<title>${title}</title>`);
    }
  });

  it('answers identically for every disabled or nonexistent event and channel', async () => {
    const missingEvent = await app.request('/events/000001', undefined, from('10.0.1.1'));
    const disabledEvent = await app.request('/events/123458', undefined, from('10.0.1.2'));
    const missingChannel = await app.request('/events/123456/missing', undefined, from('10.0.1.3'));
    const disabledChannel = await app.request('/events/123456/hidden', undefined, from('10.0.1.4'));

    const hiddenChannel = await app.request('/events/123456/original', undefined, from('10.0.1.5'));
    const hiddenWrongCode = await app.request(
      '/events/123456/original?speaker_code=wrong',
      undefined,
      from('10.0.1.6'),
    );
    const responses = [
      missingEvent,
      disabledEvent,
      missingChannel,
      disabledChannel,
      hiddenChannel,
      hiddenWrongCode,
    ];

    const bodies = await Promise.all(responses.map((response) => response.text()));

    expect(new Set(bodies).size).toBe(1);
    expect(new Set(responses.map((response) => response.status))).toEqual(new Set([404]));
  });

  it('renders speaker metadata for a hidden channel with its own code', async () => {
    const response = await app.request('/events/123456/original?speaker_code=original-secret');

    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Sunday Service - Original | Hallspeak');
  });

  it('describes a control link as one, and not as an invitation to speak', async () => {
    const current = await app.request('/events/123456/german?speaker_code=german-secret');
    const body = await current.text();
    expect(current.status).toBe(200);
    expect(body).toContain(
      '<meta name="description" content="Control the AI voice on the German channel for Sunday Service." />',
    );
    expect(body).not.toContain('german-secret');

    const stale = await app.request('/events/123456/german?speaker_code=wrong');
    expect(stale.status).toBe(403);
    expect(await stale.text()).toContain('<title>Control link expired | Hallspeak</title>');
  });

  it('says that an AI voice is switched off to its current code alone', async () => {
    const current = await app.request('/events/123456/polish?speaker_code=polish-secret');
    expect(current.status).toBe(403);
    expect(await current.text()).toContain('<title>Polish is switched off | Hallspeak</title>');

    for (const suffix of ['', '?speaker_code=wrong']) {
      const response = await app.request(
        `/events/123456/polish${suffix}`,
        undefined,
        from('10.0.2.1'),
      );
      expect(response.status).toBe(404);
      expect(await response.text()).toContain('<title>Link not found | Hallspeak</title>');
    }
  });

  it('escapes event and channel content in text and attributes', async () => {
    const eventResponse = await app.request('/events/123459');
    const eventBody = await eventResponse.text();
    const channelResponse = await app.request('/events/123459/escape');
    const channelBody = await channelResponse.text();

    expect(eventBody).toContain(
      'Event &lt;script&gt;alert(&quot;title&quot;)&lt;/script&gt; &amp; Friends',
    );
    expect(eventBody).toContain('&lt;b&gt;unsafe&lt;/b&gt;');
    expect(eventBody).not.toContain('<script>alert("title")</script>');
    expect(channelBody).toContain('English &lt;img src=x onerror=alert(1)&gt;');
    expect(channelBody).not.toContain('<img src=x onerror=alert(1)>');
  });

  it('shares failed-lookup budget with the API and renders an HTML 429 shell', async () => {
    const origin = from('10.20.30.40');
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await app.request('/events/999999', undefined, origin)).status).toBe(404);
      expect((await app.request('/api/events/999999', undefined, origin)).status).toBe(404);
    }

    const response = await app.request('/events/999999', undefined, origin);
    const body = await response.text();

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('1');
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    expect(response.headers.get('Content-Type')).toContain('text/html');
    expect(body).toContain('<title>Too many incorrect links | Hallspeak</title>');
  });
});
