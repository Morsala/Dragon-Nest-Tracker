import { describe, expect, it } from 'vitest';
import type { Account, Character, Store } from '../shared/types';
import { importAccounts, importCharacters } from '../server/services/import';
import { applyPendingImport, ImportApplyError } from '../server/services/importApply';

function makeStore(accounts: Account[] = [], characters: Character[] = []): Store {
  return {
    schemaVersion: 6,
    accounts,
    characters,
    goldRows: [],
    goldWeekEntries: [],
    sourceNames: [],
    trackers: [],
    trackerProgress: [],
    raids: [],
    raidTitles: [],
    discordPlaces: [],
    settings: { theme: 'dark', clipboardClearSeconds: 30, uiScale: 100, demoMode: false },
    accountOrder: accounts.map((item) => item.id),
  };
}

function account(partial: Partial<Account> & { title: string }): Account {
  return {
    id: `id-${partial.title}`,
    email: '',
    extraPasswordEnc: '',
    passwordEnc: '',
    passwordUpdatedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

function character(partial: Partial<Character> & { id: string; accountId: string; name: string }): Character {
  return {
    className: '',
    professionName: '',
    archived: false,
    ...partial,
  };
}

const encrypt = (plain: string) => `enc(${plain})`;

describe('выборочное применение импорта аккаунтов', () => {
  it('показывает текущие значения и применяет только выбранные поля', () => {
    const existing = account({ title: 'Morsik', email: 'old@mail.ru' });
    const store = makeStore([existing]);

    const result = importAccounts(
      store,
      [{ rowNumber: 2, cells: ['morsik', 'new@mail.ru', '4821', 'NewSecret'] }],
      encrypt,
      '2026-12-16T10:00:00.000Z',
    );

    expect(result.imported).toBe(0);
    expect(result.applyToken).toBeTruthy();
    expect(JSON.stringify(result)).not.toContain('NewSecret');
    expect(JSON.stringify(result)).not.toContain('4821');

    const skipped = result.skipped[0];
    expect(skipped.currentTitle).toBe('Morsik');
    expect(skipped.currentEmail).toBe('old@mail.ru');
    expect(skipped.targetId).toBe(existing.id);
    expect(skipped.changes?.map((change) => change.field)).toEqual([
      'email',
      'extraPassword',
      'password',
    ]);

    const first = applyPendingImport(
      store,
      'accounts',
      result.applyToken!,
      [{ row: 2, targetId: existing.id, fields: ['email'] }],
      '2026-12-16T11:00:00.000Z',
    );
    expect(first.updated).toBe(1);
    expect(first.applied).toEqual([{ row: 2, targetId: existing.id, fields: ['email'] }]);
    expect(existing.email).toBe('new@mail.ru');
    expect(existing.extraPasswordEnc).toBe('');
    expect(existing.passwordEnc).toBe('');

    const second = applyPendingImport(
      store,
      'accounts',
      result.applyToken!,
      [{ row: 2, targetId: existing.id, fields: ['extraPassword', 'password'] }],
      '2026-12-16T12:00:00.000Z',
    );
    expect(second.updated).toBe(1);
    expect(existing.extraPasswordEnc).toBe('enc(4821)');
    expect(existing.passwordEnc).toBe('enc(NewSecret)');
    expect(existing.passwordUpdatedAt).toBe('2026-12-16T12:00:00.000Z');

    expect(() =>
      applyPendingImport(
        store,
        'accounts',
        result.applyToken!,
        [{ row: 2, targetId: existing.id, fields: ['password'] }],
      ),
    ).toThrow(ImportApplyError);
  });

  it('не меняет логин и почту на уже занятые', () => {
    const first = account({ title: 'First', email: 'first@mail.ru' });
    const second = account({ title: 'Second', email: 'second@mail.ru' });
    const store = makeStore([first, second]);

    const result = importAccounts(
      store,
      [{ rowNumber: 2, cells: ['first', 'new@mail.ru', '', ''] }],
      encrypt,
    );
    expect(result.skipped[0].changes?.map((change) => change.field)).toEqual(['email']);

    // Пока пользователь выбирал изменения, почту успели занять.
    second.email = 'new@mail.ru';

    const applied = applyPendingImport(store, 'accounts', result.applyToken!, [
      { row: 2, targetId: first.id, fields: ['email'] },
    ]);
    expect(applied.updated).toBe(0);
    expect(applied.skipped[0].reason).toContain('занята');
    expect(first.email).toBe('first@mail.ru');
  });
});

describe('выборочное применение импорта персонажей', () => {
  it('применяет профессию и класс к существующему персонажу', () => {
    const alpha = account({ title: 'Alpha' });
    const existing = character({
      id: 'c1',
      accountId: alpha.id,
      name: 'Артемида',
      className: 'Воин',
      professionName: 'Берсерк',
    });
    const store = makeStore([alpha], [existing]);

    const result = importCharacters(store, [
      { rowNumber: 2, cells: ['Alpha', 'Артемида', 'Доктор'] },
    ]);
    expect(result.imported).toBe(0);
    expect(result.applyToken).toBeTruthy();
    expect(result.skipped[0].currentProfessionName).toBe('Берсерк');
    expect(result.skipped[0].changes?.map((change) => change.field)).toEqual(['professionName']);

    const applied = applyPendingImport(store, 'characters', result.applyToken!, [
      { row: 2, targetId: existing.id, fields: ['professionName'] },
    ]);
    expect(applied.updated).toBe(1);
    expect(existing.className).toBe('Механик');
    expect(existing.professionName).toBe('Доктор');
  });

  it('создаёт персонажа с неизвестной профессией после ручного выбора класса и профессии', () => {
    const alpha = account({ title: 'Alpha' });
    const store = makeStore([alpha], []);

    const result = importCharacters(store, [
      { rowNumber: 2, cells: ['Alpha', 'Новичок', 'Неизвестная профессия'] },
    ]);
    expect(result.imported).toBe(0);
    expect(result.skipped[0].manualProfession).toBe(true);
    const targetId = result.skipped[0].targetId!;
    expect(targetId).toBeTruthy();

    // Несовпадающие класс и профессия отклоняются.
    const wrong = applyPendingImport(store, 'characters', result.applyToken!, [
      {
        row: 2,
        targetId,
        fields: ['create'],
        className: 'Воин',
        professionName: 'Доктор',
      },
    ]);
    expect(wrong.updated).toBe(0);
    expect(wrong.skipped[0].reason).toContain('справочник');
    expect(store.characters).toHaveLength(0);

    const applied = applyPendingImport(store, 'characters', result.applyToken!, [
      {
        row: 2,
        targetId,
        fields: ['create'],
        className: 'Клирик',
        professionName: 'Епископ',
      },
    ]);
    expect(applied.updated).toBe(1);
    expect(store.characters).toHaveLength(1);
    expect(store.characters[0]).toMatchObject({
      accountId: alpha.id,
      name: 'Новичок',
      className: 'Клирик',
      professionName: 'Епископ',
      archived: false,
    });
  });

  it('применяет ручную профессию к существующему персонажу', () => {
    const alpha = account({ title: 'Alpha' });
    const existing = character({
      id: 'c1',
      accountId: alpha.id,
      name: 'Артемида',
      className: 'Воин',
      professionName: 'Берсерк',
    });
    const store = makeStore([alpha], [existing]);

    const result = importCharacters(store, [
      { rowNumber: 2, cells: ['Alpha', 'Артемида', 'Неизвестно'] },
    ]);
    expect(result.skipped[0].manualProfession).toBe(true);

    const applied = applyPendingImport(store, 'characters', result.applyToken!, [
      {
        row: 2,
        targetId: existing.id,
        fields: ['professionName'],
        className: 'Ассасин',
        professionName: 'Палач',
      },
    ]);
    expect(applied.updated).toBe(1);
    expect(existing.className).toBe('Ассасин');
    expect(existing.professionName).toBe('Палач');
  });

  it('не применяет изменения без сессии импорта', () => {
    const store = makeStore();
    expect(() =>
      applyPendingImport(store, 'characters', 'unknown-token', [
        { row: 2, targetId: 'c1', fields: ['professionName'] },
      ]),
    ).toThrow(ImportApplyError);
  });
});
