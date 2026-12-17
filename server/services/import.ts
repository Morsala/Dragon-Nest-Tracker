import { randomUUID } from 'node:crypto';
import { findProfession } from '../../shared/classes';
import type {
  Account,
  Character,
  ImportChange,
  ImportResult,
  ImportSkippedRow,
  Store,
} from '../../shared/types';
import type { SheetRow } from './xlsx';
import {
  registerPendingImport,
  type PendingAccountChange,
  type PendingCharacterEntry,
} from './importApply';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ACCOUNT_HEADER_FIRST = new Set([
  'логин',
  'login',
  'аккаунт',
  'account',
  'логин аккаунта',
  'название аккаунта',
]);

const CHARACTER_HEADER_FIRST = new Set(['аккаунт', 'account', 'логин', 'login']);

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[.:]/g, '')
    .replace(/\s+/g, ' ');
}

function isEmptyRow(cells: string[]): boolean {
  return cells.every((cell) => cell.trim() === '');
}

function accountValidationReason(login: string, email: string, extra: string, password: string): string | null {
  const errors: string[] = [];
  if (!login) errors.push('не указан логин');
  else if (login.length > 80) errors.push('логин длиннее 80 символов');
  if (email && !EMAIL_RE.test(email)) errors.push('адрес почты указан неверно');
  else if (email.length > 160) errors.push('адрес почты длиннее 160 символов');
  if (extra && !/^\d{4}$/.test(extra)) errors.push('доп. пароль должен состоять из 4 цифр');
  if (password.trim().length > 200) errors.push('основной пароль длиннее 200 символов');
  return errors.length === 0 ? null : errors.join('; ');
}

function secretLabel(hasSecret: boolean): string {
  return hasSecret ? 'задан (скрыт)' : 'не задан';
}

/**
 * Импорт аккаунтов из строк Excel: логин, почта, доп. пароль, основной пароль.
 * Новые строки добавляются; для совпавших аккаунтов возвращаются доступные
 * изменения, которые можно применить выборочно.
 */
export function importAccounts(
  store: Store,
  rows: SheetRow[],
  encrypt: (plain: string) => string,
  now = new Date().toISOString(),
): ImportResult {
  const skipped: ImportSkippedRow[] = [];
  const pending: PendingAccountChange[] = [];
  let imported = 0;
  let headerChecked = false;

  const accountByLogin = new Map(
    store.accounts.map((account) => [account.title.trim().toLowerCase(), account]),
  );
  const accountByEmail = new Map<string, Account>();
  for (const account of store.accounts) {
    const key = account.email.trim().toLowerCase();
    if (key && !accountByEmail.has(key)) accountByEmail.set(key, account);
  }

  for (const row of rows) {
    const cells = [0, 1, 2, 3].map((index) => row.cells[index] ?? '');
    if (isEmptyRow(cells)) continue;
    if (!headerChecked) {
      headerChecked = true;
      if (ACCOUNT_HEADER_FIRST.has(normalizeHeader(cells[0]))) continue;
    }

    const login = cells[0].trim();
    const email = cells[1].trim();
    const extra = cells[2].trim();
    const password = cells[3].trim() === '' ? '' : cells[3];
    const skip = (reason: string, extraFields: Partial<ImportSkippedRow> = {}) => {
      skipped.push({ row: row.rowNumber, login, email, reason, ...extraFields });
    };

    const invalid = accountValidationReason(login, email, extra, password);
    if (invalid) {
      skip(`Некорректные данные: ${invalid}`);
      continue;
    }

    const loginKey = login.toLowerCase();
    const emailKey = email.toLowerCase();
    const loginMatch = accountByLogin.get(loginKey);
    const emailMatch = emailKey ? accountByEmail.get(emailKey) : undefined;

    if (loginMatch && emailMatch && loginMatch.id !== emailMatch.id) {
      skip(
        `Логин занят аккаунтом «${loginMatch.title}», почта — аккаунтом «${emailMatch.title}»; автоматически применить нельзя`,
        {
          currentTitle: loginMatch.title,
          currentEmail: emailMatch.email,
          targetLabel: `Аккаунт «${loginMatch.title}» / «${emailMatch.title}»`,
        },
      );
      continue;
    }

    const target = loginMatch ?? emailMatch;
    if (target) {
      const reasons: string[] = [];
      if (loginMatch) reasons.push('аккаунт с таким логином уже есть в системе');
      if (emailMatch) reasons.push('аккаунт с такой почтой уже есть в системе');
      const joined = reasons.join('; ');
      const reason = joined.charAt(0).toUpperCase() + joined.slice(1);

      const changes: ImportChange[] = [];
      if (target.title.trim().toLowerCase() !== login.toLowerCase()) {
        changes.push({ field: 'title', label: 'Логин', current: target.title, incoming: login });
      }
      if (email && target.email.trim().toLowerCase() !== email.toLowerCase()) {
        changes.push({
          field: 'email',
          label: 'Почта',
          current: target.email || 'не указана',
          incoming: email,
        });
      }
      if (extra) {
        changes.push({
          field: 'extraPassword',
          label: 'Доп. пароль',
          current: secretLabel(Boolean(target.extraPasswordEnc)),
          incoming: 'задан (заменит текущий)',
          secret: true,
        });
      }
      if (password) {
        changes.push({
          field: 'password',
          label: 'Основной пароль',
          current: secretLabel(Boolean(target.passwordEnc)),
          incoming: 'задан (заменит текущий)',
          secret: true,
        });
      }

      // Если логин и почта совпадают с текущими, строка считается совпавшей:
      // пароли недоступны для сравнения, поэтому такую запись не показываем.
      const visibleChanges = changes.filter((change) => !change.secret);
      if (visibleChanges.length > 0) {
        skip(reason, {
          currentTitle: target.title,
          currentEmail: target.email,
          targetId: target.id,
          targetLabel: `Аккаунт «${target.title}»`,
          changes: changes.length > 0 ? changes : undefined,
        });

        if (changes.length > 0) {
          pending.push({
            kind: 'account',
            row: row.rowNumber,
            targetId: target.id,
            title: login,
            email,
            extraPasswordEnc: extra ? encrypt(extra) : '',
            passwordEnc: password ? encrypt(password) : '',
            changes,
          });
        }
      }
      continue;
    }

    const account: Account = {
      id: randomUUID(),
      title: login,
      email,
      extraPasswordEnc: extra ? encrypt(extra) : '',
      passwordEnc: password ? encrypt(password) : '',
      passwordUpdatedAt: password ? now : null,
      createdAt: now,
    };
    store.accounts.push(account);
    store.accountOrder.push(account.id);
    accountByLogin.set(loginKey, account);
    if (emailKey) accountByEmail.set(emailKey, account);
    imported += 1;
  }

  const applyToken = registerPendingImport('accounts', pending);
  return applyToken ? { imported, skipped, applyToken } : { imported, skipped };
}

/**
 * Импорт персонажей из строк Excel: аккаунт, имя, профессия.
 * Класс определяется по профессии из справочника; новые персонажи добавляются,
 * для совпавших возвращаются доступные изменения. Если профессия не найдена,
 * строка возвращается для ручного выбора класса и профессии.
 */
export function importCharacters(store: Store, rows: SheetRow[]): ImportResult {
  const skipped: ImportSkippedRow[] = [];
  const pending: PendingCharacterEntry[] = [];
  let imported = 0;
  let headerChecked = false;

  const accountIdByTitle = new Map<string, string>();
  for (const account of store.accounts) {
    const key = account.title.trim().toLowerCase();
    if (key && !accountIdByTitle.has(key)) accountIdByTitle.set(key, account.id);
  }
  const existing = new Map<string, Character>();
  for (const character of store.characters) {
    existing.set(`${character.accountId}\u0000${character.name.trim().toLowerCase()}`, character);
  }

  for (const row of rows) {
    const cells = [0, 1, 2].map((index) => row.cells[index] ?? '');
    if (isEmptyRow(cells)) continue;
    if (!headerChecked) {
      headerChecked = true;
      if (CHARACTER_HEADER_FIRST.has(normalizeHeader(cells[0]))) continue;
    }

    const accountName = cells[0].trim();
    const name = cells[1].trim();
    const professionName = cells[2].trim();
    const skip = (reason: string, extraFields: Partial<ImportSkippedRow> = {}) => {
      skipped.push({
        row: row.rowNumber,
        account: accountName,
        name,
        professionName,
        reason,
        ...extraFields,
      });
    };

    if (!accountName) {
      skip('Не указан аккаунт');
      continue;
    }
    const accountId = accountIdByTitle.get(accountName.toLowerCase());
    if (!accountId) {
      skip(`Аккаунт «${accountName}» не найден`);
      continue;
    }
    if (!name) {
      skip('Не указано имя персонажа');
      continue;
    }
    if (name.length > 60) {
      skip('Некорректные данные: имя длиннее 60 символов');
      continue;
    }
    if (professionName.length > 60) {
      skip('Некорректные данные: профессия длиннее 60 символов');
      continue;
    }

    const profession = findProfession(professionName);
    const unknownProfessionReason = profession
      ? ''
      : professionName
        ? `профессия «${professionName}» не найдена в справочнике`
        : 'профессия не указана';
    const unknownProfessionSkip = professionName
      ? `Профессия «${professionName}» не найдена в справочнике — выберите класс и профессию вручную`
      : 'Профессия не указана — выберите класс и профессию вручную';

    const key = `${accountId}\u0000${name.toLowerCase()}`;
    const target = existing.get(key);
    if (target) {
      const changes: ImportChange[] = [];
      if (target.name.trim().toLowerCase() !== name.toLowerCase()) {
        changes.push({ field: 'name', label: 'Имя', current: target.name, incoming: name });
      }
      if (profession) {
        if (target.professionName !== profession.name) {
          changes.push({
            field: 'professionName',
            label: 'Профессия',
            current: target.professionName || 'не указана',
            incoming: profession.name,
          });
        }
      } else {
        // Профессию из файла нельзя применить автоматически — предлагаем
        // выбрать класс и профессию вручную в этой же строке.
        changes.push({
          field: 'professionName',
          label: 'Профессия',
          current: target.professionName || 'не указана',
          incoming: professionName || 'не указана',
        });
      }

      // Полное совпадение имени и профессии не считается ошибкой импорта.
      if (changes.length > 0) {
        const reason = profession
          ? `Персонаж «${name}» уже есть в аккаунте «${accountName}»`
          : `Персонаж «${name}» уже есть в аккаунте «${accountName}»; ${unknownProfessionReason}`;
        skip(reason, {
          currentName: target.name,
          currentProfessionName: target.professionName,
          targetId: target.id,
          targetLabel: `Персонаж «${target.name}»`,
          changes,
          manualProfession: !profession,
        });

        pending.push({
          kind: 'character',
          row: row.rowNumber,
          targetId: target.id,
          accountId,
          name,
          className: profession?.className ?? '',
          professionName: profession?.name ?? '',
          manualProfession: !profession,
          changes,
        });
      }
      continue;
    }

    if (!profession) {
      const pendingId = randomUUID();
      skip(unknownProfessionSkip, {
        targetId: pendingId,
        targetLabel: `Новый персонаж «${name}»`,
        manualProfession: true,
      });
      pending.push({
        kind: 'character-create',
        row: row.rowNumber,
        targetId: pendingId,
        accountId,
        name,
        changes: [],
      });
      continue;
    }

    const character: Character = {
      id: randomUUID(),
      accountId,
      name,
      className: profession.className,
      professionName: profession.name,
      archived: false,
    };
    store.characters.push(character);
    existing.set(key, character);
    imported += 1;
  }

  const applyToken = registerPendingImport('characters', pending);
  return applyToken ? { imported, skipped, applyToken } : { imported, skipped };
}
