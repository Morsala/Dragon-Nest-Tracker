import fs from 'node:fs';
import path from 'node:path';
import { entryStage, normalizeStages } from '../../shared/gold';
import type { Account, Character, DataBackupInfo, Store } from '../../shared/types';
import { APP_ROOT } from '../runtime';
import {
  createEmptyStore,
  CURRENT_SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  migrateStore,
} from './migrations';

const DATA_DIR = path.resolve(APP_ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const MAX_BACKUPS = 30;

function normalizeAccount(raw: Account): Account {
  const legacy = raw as Account & { login?: string };
  const { login, ...rest } = legacy;
  return {
    ...rest,
    id: raw.id,
    title: raw.title || login || '',
    email: typeof raw.email === 'string' ? raw.email : '',
    extraPasswordEnc: typeof raw.extraPasswordEnc === 'string' ? raw.extraPasswordEnc : '',
    passwordEnc: raw.passwordEnc ?? '',
    passwordUpdatedAt: raw.passwordUpdatedAt ?? null,
    createdAt: raw.createdAt ?? new Date().toISOString(),
  };
}

function normalizeCharacter(raw: Character): Character {
  return {
    ...raw,
    id: raw.id,
    accountId: raw.accountId,
    name: raw.name,
    className: typeof raw.className === 'string' ? raw.className : '',
    professionName: typeof raw.professionName === 'string' ? raw.professionName : '',
    archived: Boolean(raw.archived),
  };
}

/** Держит хранилище в актуальной форме, даже если файл остался от старой версии. */
function normalizeStore(next: Store): Store {
  const { classNames: _legacyClassNames, ...restNext } = next as Store & {
    classNames?: unknown;
  };
  const characters = (restNext.characters ?? []).map(normalizeCharacter);
  const accounts = (restNext.accounts ?? []).map(normalizeAccount);
  const accountIds = new Set(accounts.map((account) => account.id));
  const accountOrder = Array.isArray(restNext.accountOrder)
    ? restNext.accountOrder.filter((id, index, list) => accountIds.has(id) && list.indexOf(id) === index)
    : [];
  const seenAccounts = new Set(accountOrder);
  for (const account of accounts) {
    if (!seenAccounts.has(account.id)) accountOrder.push(account.id);
  }
  return {
    ...restNext,
    schemaVersion: restNext.schemaVersion ?? CURRENT_SCHEMA_VERSION,
    accounts,
    accountOrder,
    characters,
    goldRows: (restNext.goldRows ?? []).map((row) => ({ ...row, stages: normalizeStages(row.stages) })),
    goldWeekEntries: (restNext.goldWeekEntries ?? []).map((entry) => {
      const state = entryStage(entry);
      return { ...entry, stages: state.stages, stage: state.stage };
    }),
    sourceNames: restNext.sourceNames ?? [],
    trackers: restNext.trackers ?? [],
    trackerProgress: restNext.trackerProgress ?? [],
    raids: restNext.raids ?? [],
    raidTitles: restNext.raidTitles ?? [],
    discordPlaces: restNext.discordPlaces ?? [],
    settings: { ...DEFAULT_SETTINGS, ...(restNext.settings ?? {}) },
  };
}

function backupCreatedAt(name: string, fallback: string): string {
  const match = /^db-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/.exec(name);
  if (!match) return fallback;
  return `${match[1]}T${match[2]}:${match[3]}:${match[4]}.${match[5]}Z`;
}

export function listDataBackups(): DataBackupInfo[] {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const fullPath = path.join(BACKUP_DIR, name);
      const stat = fs.statSync(fullPath);
      return { name, size: stat.size, createdAt: backupCreatedAt(name, stat.mtime.toISOString()) };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function pruneBackups(): void {
  for (const backup of listDataBackups().slice(MAX_BACKUPS)) {
    fs.rmSync(path.join(BACKUP_DIR, backup.name), { force: true });
  }
}

/**
 * Создаёт копию текущего файла данных. Вызывается перед миграцией,
 * восстановлением из резервной копии и раз в день при работе.
 */
export function createDataBackup(reason: string): DataBackupInfo | null {
  if (!fs.existsSync(DB_FILE)) return null;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const safeReason = reason.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  const name = `db-${stamp}-${safeReason}.json`;
  const target = path.join(BACKUP_DIR, name);
  fs.copyFileSync(DB_FILE, target);
  // Копирование на Windows может сохранить старое время файла; ставим текущее,
  // чтобы список копий сортировался правильно.
  fs.utimesSync(target, now, now);
  pruneBackups();
  return { name, size: fs.statSync(target).size, createdAt: now.toISOString() };
}

function localDay(iso: string): string {
  const date = new Date(iso);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

let dailyBackupDay = '';

function ensureDailyBackup(): void {
  const today = localDay(new Date().toISOString());
  if (dailyBackupDay === today) return;
  if (!fs.existsSync(DB_FILE)) {
    dailyBackupDay = today;
    return;
  }
  // Смотрим на дату создания по имени файла, а не на префикс: имя содержит
  // время в UTC и около полуночи по МСК не совпадает с местной датой.
  const exists = listDataBackups().some(
    (backup) => backup.name.includes('-daily') && localDay(backup.createdAt) === today,
  );
  if (!exists) createDataBackup('daily');
  dailyBackupDay = today;
}

function parseStoreJson(text: string): Partial<Store> {
  return JSON.parse(text.replace(/^\uFEFF/, '')) as Partial<Store> & Record<string, unknown>;
}

function readStore(): Store {
  if (!fs.existsSync(DB_FILE)) {
    const store = createEmptyStore();
    writeStore(store);
    return store;
  }

  let raw: Partial<Store> & Record<string, unknown>;
  try {
    raw = parseStoreJson(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    // Не теряем повреждённый файл: откладываем его и пробуем последнюю копию.
    const backup = listDataBackups()[0];
    if (!backup) {
      throw new Error(
        'Файл data/db.json повреждён, а резервных копий нет. Исправьте файл вручную или восстановите его из своей копии.',
      );
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(DB_FILE, path.join(DATA_DIR, `db.corrupt-${stamp}.json`));
    fs.copyFileSync(path.join(BACKUP_DIR, backup.name), DB_FILE);
    raw = parseStoreJson(fs.readFileSync(DB_FILE, 'utf8'));
  }

  const fromVersion = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0;

  // Перед изменением формы данных обязательно сохраняем исходный файл.
  if (fromVersion < CURRENT_SCHEMA_VERSION) {
    createDataBackup(`before-v${CURRENT_SCHEMA_VERSION}`);
  } else {
    ensureDailyBackup();
  }

  const normalized = normalizeStore(migrateStore(raw, fromVersion));
  if (JSON.stringify(raw) !== JSON.stringify(normalized)) {
    writeStore(normalized);
  }
  return normalized;
}

function writeStore(store: Store): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}

let store = readStore();

export function db(): Store {
  return store;
}

/** Единственный способ изменить данные: мутация + атомарная запись на диск. */
export function mutate<T>(fn: (store: Store) => T): T {
  ensureDailyBackup();
  const result = fn(store);
  writeStore(store);
  return result;
}

export function replaceStore(next: Store): void {
  createDataBackup('before-restore');
  const fromVersion = typeof next.schemaVersion === 'number' ? next.schemaVersion : 0;
  store = normalizeStore(migrateStore(next as Partial<Store> & Record<string, unknown>, fromVersion));
  writeStore(store);
}

export function dataPath(): string {
  return DB_FILE;
}

export function backupsPath(): string {
  return BACKUP_DIR;
}
