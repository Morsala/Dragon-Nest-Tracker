import { describe, expect, it } from 'vitest';
import type { Store } from '../shared/types';
import {
  CURRENT_SCHEMA_VERSION,
  createEmptyStore,
  migrateStore,
} from '../server/storage/migrations';

describe('migrateStore', () => {
  it('переносит старый login в title и создаёт пустые поля', () => {
    const legacy = {
      accounts: [
        {
          id: 'a1',
          login: 'Morsala',
          passwordEnc: 'enc',
          passwordUpdatedAt: '2026-01-01T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      characters: [{ id: 'c1', accountId: 'a1', name: 'Артемида' }],
    } as unknown as Partial<Store> & Record<string, unknown>;

    const store = migrateStore(legacy, 0);

    expect(store.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(store.accounts[0]).toMatchObject({
      id: 'a1',
      title: 'Morsala',
      email: '',
      extraPasswordEnc: '',
      passwordEnc: 'enc',
      passwordUpdatedAt: '2026-01-01T00:00:00.000Z',
    });
    expect((store.accounts[0] as unknown as { login?: string }).login).toBeUndefined();
    expect(store.characters[0]).toMatchObject({
      id: 'c1',
      accountId: 'a1',
      name: 'Артемида',
      className: '',
      professionName: '',
      archived: false,
    });
    expect(store.goldRows).toEqual([]);
    expect(store.goldWeekEntries).toEqual([]);
    expect(store.trackers).toEqual([]);
    expect(store.raids).toEqual([]);
    expect(store.raidTitles).toEqual([]);
    expect(store.discordPlaces).toEqual([]);
    expect((store as unknown as { classNames?: unknown }).classNames).toBeUndefined();
    expect(store.settings).toEqual({
      theme: 'dark',
      clipboardClearSeconds: 30,
      uiScale: 100,
      demoMode: false,
    });
  });

  it('добавляет этапы к строкам золота и снимкам недели (v2 → v3)', () => {
    const v2 = {
      schemaVersion: 2,
      goldRows: [
        { id: 'r1', characterId: 'c1', sourceName: 'Ковчег', amount: 30000, sortOrder: 1, archived: false },
      ],
      goldWeekEntries: [
        {
          periodKey: '2026-12-12',
          rowId: 'r1',
          characterId: 'c1',
          characterName: 'Артемида',
          sourceName: 'Ковчег',
          amount: 30000,
          done: true,
          completedAt: '2026-12-15T10:00:00.000Z',
        },
        {
          periodKey: '2026-12-12',
          rowId: 'r2',
          characterId: 'c1',
          characterName: 'Артемида',
          sourceName: 'Рейд',
          amount: 10000,
          done: false,
          completedAt: null,
        },
      ],
    } as unknown as Partial<Store>;

    const store = migrateStore(v2, 2);

    expect(store.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(store.goldRows[0].stages).toBe(1);
    expect(store.goldWeekEntries[0]).toMatchObject({ stages: 1, stage: 1, done: true });
    expect(store.goldWeekEntries[1]).toMatchObject({ stages: 1, stage: 0, done: false });
  });

  it('задаёт алфавитный порядок аккаунтов для таблицы золота (v3 → v4)', () => {
    const v3 = {
      schemaVersion: 3,
      accounts: [
        { id: 'a2', title: 'Ясный', email: '', extraPasswordEnc: '', passwordEnc: '', passwordUpdatedAt: null, createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'a1', title: 'Берсерк', email: '', extraPasswordEnc: '', passwordEnc: '', passwordUpdatedAt: null, createdAt: '2026-01-01T00:00:00.000Z' },
        { id: 'a3', title: 'Артемида', email: '', extraPasswordEnc: '', passwordEnc: '', passwordUpdatedAt: null, createdAt: '2026-01-01T00:00:00.000Z' },
      ],
    } as unknown as Partial<Store>;

    const store = migrateStore(v3, 3);

    expect(store.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(store.accountOrder).toEqual(['a3', 'a1', 'a2']);
  });

  it('добавляет масштаб интерфейса и приводит трекеры к целям (v4 → v5)', () => {
    const v4 = {
      schemaVersion: 4,
      settings: { theme: 'light', clipboardClearSeconds: 30, demoMode: false },
      trackers: [
        {
          id: 't1',
          title: 'Ивент',
          startsAt: '',
          endsAt: '',
          tasks: [
            { id: 'task1', title: 'Задание', target: 3 },
            { id: 'task2', title: 'Ещё', target: 1 },
          ],
          participantIds: ['c1'],
          archived: false,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      trackerProgress: [{ trackerId: 't1', characterId: 'c1', taskId: 'task1', count: 2 }],
    } as unknown as Partial<Store>;

    const store = migrateStore(v4, 4);

    expect(store.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(store.settings.uiScale).toBe(100);
    expect(store.trackers[0].tasks).toEqual([
      { id: 'task1', title: 'Цель 1', target: 1 },
      { id: 'task2', title: 'Цель 2', target: 1 },
    ]);
    expect(store.trackerProgress[0].count).toBe(1);
  });

  it('сопоставляет прежние значения класса со справочником профессий (v5 → v6)', () => {
    const v5 = {
      schemaVersion: 5,
      accounts: [],
      characters: [
        {
          id: 'c1',
          accountId: 'a1',
          name: 'Первая',
          className: 'Дуэлянт',
          archived: false,
        },
        {
          id: 'c2',
          accountId: 'a1',
          name: 'Вторая',
          className: 'Лунный страж',
          archived: false,
        },
        {
          id: 'c3',
          accountId: 'a1',
          name: 'Третья',
          className: '  епископ ',
          archived: true,
        },
      ],
      classNames: ['Дуэлянт', 'Лунный страж', 'Епископ'],
    } as unknown as Partial<Store>;

    const store = migrateStore(v5, 5);

    expect(store.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(store.characters.map((item) => [item.className, item.professionName])).toEqual([
      ['Вандар', 'Дуэлянт'],
      ['', ''],
      ['Клирик', 'Епископ'],
    ]);
    expect(store.characters[2].archived).toBe(true);
    expect((store as unknown as { classNames?: unknown }).classNames).toBeUndefined();
  });

  it('не откатывает файл более новой версии', () => {
    const future = CURRENT_SCHEMA_VERSION + 1;
    const store = migrateStore({ schemaVersion: future, accounts: [] }, future);
    expect(store.schemaVersion).toBe(future);
  });

  it('идемпотентна для актуальной версии', () => {
    const once = migrateStore({ accounts: [] }, 0);
    const twice = migrateStore(once, CURRENT_SCHEMA_VERSION);
    expect(twice).toEqual(once);
  });

  it('создаёт пустое хранилище актуальной версии', () => {
    const store = createEmptyStore();
    expect(store.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(store.accounts).toEqual([]);
    expect(store.settings.theme).toBe('dark');
  });
});
