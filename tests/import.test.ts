import { describe, expect, it } from 'vitest';
import type { Account, Character, Store } from '../shared/types';
import { importAccounts, importCharacters } from '../server/services/import';

function makeStore(accounts: Account[] = [], characters: Character[] = []): Store {
  return {
    schemaVersion: 2,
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

describe('importAccounts', () => {
  it('импортирует новые аккаунты и пропускает дубликаты логина и почты с причинами', () => {
    const store = makeStore([
      account({ title: 'Morsik', email: 'existing@mail.ru' }),
    ]);
    const encrypted: string[] = [];
    const result = importAccounts(
      store,
      [
        { rowNumber: 1, cells: ['Логин', 'Адрес почты', 'Доп. пароль', 'Основной пароль'] },
        { rowNumber: 2, cells: ['newbie', 'new@mail.ru', '4821', 'Secret#1'] },
        { rowNumber: 3, cells: ['morsik', 'other@mail.ru', '1111', 'pass'] },
        { rowNumber: 4, cells: ['other', 'EXISTING@mail.ru', '2222', 'pass'] },
        { rowNumber: 5, cells: ['newbie', 'second@mail.ru', '', ''] },
        { rowNumber: 6, cells: ['bad-email', 'not-an-email', '', ''] },
        { rowNumber: 7, cells: ['bad-extra', 'bad-extra@mail.ru', '12', ''] },
      ],
      (plain) => {
        encrypted.push(plain);
        return `enc(${plain})`;
      },
      '2026-12-15T10:00:00.000Z',
    );

    expect(result.imported).toBe(1);
    expect(store.accounts).toHaveLength(2);
    const created = store.accounts[1];
    expect(created.title).toBe('newbie');
    expect(created.email).toBe('new@mail.ru');
    expect(created.extraPasswordEnc).toBe('enc(4821)');
    expect(created.passwordEnc).toBe('enc(Secret#1)');
    expect(created.passwordUpdatedAt).toBe('2026-12-15T10:00:00.000Z');
    expect(encrypted).toEqual(['4821', 'Secret#1', '1111', 'pass', '2222', 'pass']);

    const byRow = new Map(result.skipped.map((item) => [item.row, item.reason]));
    expect(byRow.get(3)).toContain('логином');
    expect(byRow.get(4)).toContain('почтой');
    expect(byRow.get(5)).toContain('логином');
    expect(byRow.get(6)).toContain('адрес почты');
    expect(byRow.get(7)).toContain('4 цифр');
    expect(JSON.stringify(result.skipped)).not.toContain('Secret#1');
  });

  it('не показывает совпавшие аккаунты, даже если в файле указан пароль', () => {
    const store = makeStore([
      account({ title: 'Morsik', email: 'same@mail.ru', passwordEnc: 'enc(old)' }),
    ]);
    const result = importAccounts(
      store,
      [{ rowNumber: 2, cells: ['morsik', 'SAME@mail.ru', '1234', 'NewSecret'] }],
      (plain) => `enc(${plain})`,
    );
    expect(result.imported).toBe(0);
    expect(result.skipped).toEqual([]);
    expect(result.applyToken).toBeUndefined();
  });

  it('импортирует файл без строки заголовка и допускает пустые почту и пароли', () => {
    const store = makeStore();
    const result = importAccounts(
      store,
      [{ rowNumber: 1, cells: ['solo', '', '', ''] }],
      (plain) => `enc(${plain})`,
      '2026-12-15T10:00:00.000Z',
    );
    expect(result).toEqual({ imported: 1, skipped: [] });
    expect(store.accounts[0]).toMatchObject({
      title: 'solo',
      email: '',
      extraPasswordEnc: '',
      passwordEnc: '',
      passwordUpdatedAt: null,
    });
  });
});

describe('importCharacters', () => {
  it('импортирует персонажей по профессии, выводит класс и пропускает неизвестные аккаунты и дубликаты', () => {
    const alpha = account({ title: 'Alpha' });
    const beta = account({ title: 'Beta', email: 'beta@mail.ru' });
    const existing: Character = {
      id: 'c1',
      accountId: alpha.id,
      name: 'Артемида',
      className: 'Лучница',
      professionName: 'Снайпер',
      archived: false,
    };
    const store = makeStore([alpha, beta], [existing]);

    const result = importCharacters(store, [
      { rowNumber: 1, cells: ['Аккаунт', 'Имя', 'Профессия'] },
      { rowNumber: 2, cells: ['alpha', 'артемида', 'снайпер'] },
      { rowNumber: 3, cells: ['Alpha', 'Люцифер', 'Доктор'] },
      { rowNumber: 4, cells: ['Ghost', 'Потеряшка', 'Воин'] },
      { rowNumber: 5, cells: ['BETA', 'Бестия', 'Неизвестная профессия'] },
      { rowNumber: 6, cells: ['Beta', 'Гера', 'Епископ'] },
      { rowNumber: 7, cells: ['', 'Без аккаунта', ''] },
      { rowNumber: 8, cells: ['Beta', '', ''] },
    ]);

    expect(result.imported).toBe(2);
    expect(store.characters).toHaveLength(3);
    const created = store.characters.slice(1);
    expect(created.map((item) => [item.accountId, item.name, item.className, item.professionName])).toEqual([
      [alpha.id, 'Люцифер', 'Механик', 'Доктор'],
      [beta.id, 'Гера', 'Клирик', 'Епископ'],
    ]);

    const byRow = new Map(result.skipped.map((item) => [item.row, item]));
    // Строка 2 полностью совпадает с текущими данными — её не показываем.
    expect(byRow.get(2)).toBeUndefined();
    expect(byRow.get(4)?.reason).toContain('не найден');
    expect(byRow.get(5)?.manualProfession).toBe(true);
    expect(byRow.get(5)?.targetLabel).toContain('Новый персонаж');
    expect(byRow.get(5)?.reason).toContain('не найдена в справочнике');
    expect(byRow.get(7)?.reason).toContain('Не указан аккаунт');
    expect(byRow.get(8)?.reason).toContain('Не указано имя');
    expect(store.characters[0].name).toBe('Артемида');
    expect(store.characters[0].professionName).toBe('Снайпер');
  });

  it('для совпавшего персонажа с другой профессией предлагает изменение профессии и класса', () => {
    const alpha = account({ title: 'Alpha' });
    const existing: Character = {
      id: 'c1',
      accountId: alpha.id,
      name: 'Артемида',
      className: 'Воин',
      professionName: 'Берсерк',
      archived: false,
    };
    const store = makeStore([alpha], [existing]);

    const result = importCharacters(store, [
      { rowNumber: 2, cells: ['Alpha', 'Артемида', 'Доктор'] },
    ]);

    expect(result.imported).toBe(0);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].currentProfessionName).toBe('Берсерк');
    expect(result.skipped[0].changes).toEqual([
      { field: 'professionName', label: 'Профессия', current: 'Берсерк', incoming: 'Доктор' },
    ]);
  });

  it('при неизвестной профессии у нового персонажа не добавляет его без ручного выбора', () => {
    const alpha = account({ title: 'Alpha' });
    const store = makeStore([alpha], []);
    const result = importCharacters(store, [
      { rowNumber: 2, cells: ['Alpha', 'Первый', 'Неизвестно'] },
    ]);
    expect(result.imported).toBe(0);
    expect(store.characters).toEqual([]);
    expect(result.skipped[0].manualProfession).toBe(true);
    expect(result.applyToken).toBeTruthy();
  });
});
