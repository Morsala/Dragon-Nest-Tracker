import { randomUUID } from 'node:crypto';
import { currentPeriodKey } from '../../shared/period';
import { findCharacterClass, findProfession } from '../../shared/classes';
import type {
  ImportApplyItem,
  ImportApplyResult,
  ImportChange,
  Store,
} from '../../shared/types';

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 4;

export class ImportApplyError extends Error {}

export interface PendingAccountChange {
  kind: 'account';
  row: number;
  targetId: string;
  title: string;
  email: string;
  extraPasswordEnc: string;
  passwordEnc: string;
  changes: ImportChange[];
}

export interface PendingCharacterChange {
  kind: 'character';
  row: number;
  targetId: string;
  accountId: string;
  name: string;
  className: string;
  professionName: string;
  manualProfession: boolean;
  changes: ImportChange[];
}

export interface PendingCharacterCreate {
  kind: 'character-create';
  row: number;
  targetId: string;
  accountId: string;
  name: string;
  changes: ImportChange[];
}

export type PendingCharacterEntry = PendingCharacterChange | PendingCharacterCreate;
export type PendingChange = PendingAccountChange | PendingCharacterEntry;

interface PendingSession {
  kind: 'accounts' | 'characters';
  createdAt: number;
  changes: Map<string, PendingChange>;
}

const sessions = new Map<string, PendingSession>();

function itemKey(row: number, targetId: string): string {
  return `${row}\u0000${targetId}`;
}

function purgeExpired(now = Date.now()): void {
  for (const [token, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS) sessions.delete(token);
  }
}

/**
 * Запоминает значения из импорта для выборочного применения.
 * В памяти хранятся только зашифрованные пароли: исходный текст в ответ
 * клиенту не попадает.
 */
export function registerPendingImport(
  kind: 'accounts' | 'characters',
  changes: PendingChange[],
): string | undefined {
  purgeExpired();
  if (changes.length === 0) return undefined;

  const token = randomUUID();
  const map = new Map<string, PendingChange>();
  for (const change of changes) map.set(itemKey(change.row, change.targetId), change);
  sessions.set(token, { kind, createdAt: Date.now(), changes: map });

  while (sessions.size > MAX_SESSIONS) {
    const oldest = sessions.keys().next().value as string | undefined;
    if (!oldest) break;
    sessions.delete(oldest);
  }
  return token;
}

function resolveManualProfession(
  className: string | undefined,
  professionName: string | undefined,
): { className: string; professionName: string } | null {
  const profession = findProfession(professionName ?? '');
  if (!profession) return null;
  if (className && className.trim()) {
    const characterClass = findCharacterClass(className);
    if (!characterClass || characterClass.name !== profession.className) return null;
  }
  return { className: profession.className, professionName: profession.name };
}

function applyAccount(
  store: Store,
  pending: PendingAccountChange,
  fields: string[],
  now: string,
): string | null {
  const target = store.accounts.find((account) => account.id === pending.targetId);
  if (!target) return 'Аккаунт больше не существует';

  const set = new Set(fields);
  const title = pending.title.trim();
  const email = pending.email.trim();

  if (set.has('title')) {
    const conflict = store.accounts.some(
      (account) => account.id !== target.id && account.title.trim().toLowerCase() === title.toLowerCase(),
    );
    if (conflict) return `Логин «${title}» уже занят другим аккаунтом`;
  }
  if (set.has('email') && email) {
    const conflict = store.accounts.some(
      (account) => account.id !== target.id && account.email.trim().toLowerCase() === email.toLowerCase(),
    );
    if (conflict) return `Почта «${email}» уже занята другим аккаунтом`;
  }

  if (set.has('title')) target.title = title;
  if (set.has('email')) target.email = email;
  if (set.has('extraPassword') && pending.extraPasswordEnc) {
    target.extraPasswordEnc = pending.extraPasswordEnc;
  }
  if (set.has('password') && pending.passwordEnc) {
    target.passwordEnc = pending.passwordEnc;
    target.passwordUpdatedAt = now;
  }
  return null;
}

function applyCharacter(
  store: Store,
  pending: PendingCharacterChange,
  fields: string[],
  item: ImportApplyItem,
): string | null {
  const target = store.characters.find((character) => character.id === pending.targetId);
  if (!target) return 'Персонаж больше не существует';

  const set = new Set(fields);
  const name = pending.name.trim();

  if (set.has('name')) {
    const conflict = store.characters.some(
      (character) =>
        character.id !== target.id &&
        character.accountId === target.accountId &&
        character.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (conflict) return `Персонаж «${name}» уже есть в этом аккаунте`;
  }

  if (set.has('name')) target.name = name;
  if (set.has('professionName')) {
    const resolved = pending.manualProfession
      ? resolveManualProfession(item.className, item.professionName)
      : (() => {
          const profession = findProfession(pending.professionName);
          return profession
            ? { className: profession.className, professionName: profession.name }
            : null;
        })();
    if (!resolved) return 'Выберите класс и профессию из справочника';
    target.className = resolved.className;
    target.professionName = resolved.professionName;
  }

  if (set.has('name')) {
    const periodKey = currentPeriodKey();
    for (const entry of store.goldWeekEntries) {
      if (entry.characterId === target.id && entry.periodKey === periodKey) {
        entry.characterName = target.name;
      }
    }
  }
  return null;
}

function applyCharacterCreate(
  store: Store,
  pending: PendingCharacterCreate,
  item: ImportApplyItem,
): string | null {
  if (!store.accounts.some((account) => account.id === pending.accountId)) {
    return 'Аккаунт больше не существует';
  }
  const resolved = resolveManualProfession(item.className, item.professionName);
  if (!resolved) return 'Выберите класс и профессию из справочника';

  const name = pending.name.trim();
  const conflict = store.characters.some(
    (character) =>
      character.accountId === pending.accountId &&
      character.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (conflict) return `Персонаж «${name}» уже есть в этом аккаунте`;

  store.characters.push({
    id: randomUUID(),
    accountId: pending.accountId,
    name,
    className: resolved.className,
    professionName: resolved.professionName,
    archived: false,
  });
  return null;
}

/** Применяет выбранные поля к существующим записям и убирает их из сессии. */
export function applyPendingImport(
  store: Store,
  kind: 'accounts' | 'characters',
  token: string,
  items: ImportApplyItem[],
  now = new Date().toISOString(),
): ImportApplyResult {
  purgeExpired();
  const session = sessions.get(token);
  if (!session || session.kind !== kind) {
    throw new ImportApplyError('Сессия импорта устарела. Загрузите файл Excel заново.');
  }

  const skipped: ImportApplyResult['skipped'] = [];
  const applied: ImportApplyResult['applied'] = [];
  let updated = 0;

  for (const item of items) {
    const key = itemKey(item.row, item.targetId);
    const pending = session.changes.get(key);
    if (!pending) {
      skipped.push({ row: item.row, reason: 'Строка уже применена или устарела' });
      continue;
    }

    if (pending.kind === 'character-create') {
      const reason = applyCharacterCreate(store, pending, item);
      if (reason) {
        skipped.push({ row: item.row, reason });
        continue;
      }
      session.changes.delete(key);
      updated += 1;
      applied.push({ row: item.row, targetId: item.targetId, fields: ['create'] });
      continue;
    }

    const allowed = new Set(pending.changes.map((change) => change.field));
    const fields = item.fields.filter((field) => allowed.has(field));
    if (fields.length === 0) {
      skipped.push({ row: item.row, reason: 'Нет доступных изменений для этой строки' });
      continue;
    }

    const reason =
      pending.kind === 'account'
        ? applyAccount(store, pending, fields, now)
        : applyCharacter(store, pending, fields, item);
    if (reason) {
      skipped.push({ row: item.row, reason });
      continue;
    }

    pending.changes = pending.changes.filter((change) => !fields.includes(change.field));
    if (pending.changes.length === 0) session.changes.delete(key);
    updated += 1;
    applied.push({ row: item.row, targetId: item.targetId, fields });
  }

  if (session.changes.size === 0) sessions.delete(token);
  return { updated, skipped, applied };
}
