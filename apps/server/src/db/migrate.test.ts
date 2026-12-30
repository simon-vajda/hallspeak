import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { describe, expect, it } from 'vitest';
import { createDb } from './client';
import { runMigrations } from './migrate';
import { channels, events } from './schema';
import { createTestDb } from './testing';

describe('createTestDb', () => {
  // Covers directory creation, the pragmas and migration discovery from disk.
  it('round-trips a row through the committed migrations', () => {
    const { db, cleanup } = createTestDb();

    try {
      const now = Date.now();
      db.insert(events)
        .values({ pin: '123456', name: 'Sunday', createdAt: now, updatedAt: now })
        .run();

      expect(db.select().from(events).all()).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it('gives each call its own isolated database', () => {
    const first = createTestDb();
    const second = createTestDb();

    try {
      const now = Date.now();
      first.db
        .insert(events)
        .values({ pin: '123456', name: 'Sunday', createdAt: now, updatedAt: now })
        .run();

      expect(second.db.select().from(events).all()).toEqual([]);
    } finally {
      first.cleanup();
      second.cleanup();
    }
  });
});

describe('runMigrations', () => {
  it('keeps the channels of a database from before AI voices, as interpreted ones', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'hallspeak-test-'));
    const folder = path.join(dir, 'migrations');
    cpSync(path.join(import.meta.dirname, 'migrations'), folder, { recursive: true });
    const journalPath = path.join(folder, 'meta', '_journal.json');
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { idx: number }[] };
    journal.entries = journal.entries.filter((entry) => entry.idx <= 3);
    writeFileSync(journalPath, JSON.stringify(journal));
    const db = createDb(path.join(dir, 'test.db'));

    try {
      migrate(db, { migrationsFolder: folder });
      db.$client.exec(`
        INSERT INTO events (pin, name, enabled, created_at, updated_at) VALUES ('123456', 'Sunday', 1, 1, 1);
        INSERT INTO channels (event_id, slug, name, speaker_code, enabled, created_at, updated_at)
          VALUES (1, 'english', 'English', 'code', 1, 1, 1);
      `);

      runMigrations(db);

      expect(db.select().from(channels).all()).toMatchObject([
        { slug: 'english', speakerCode: 'code', enabled: true, kind: 'interpreted' },
      ]);
    } finally {
      db.$client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
