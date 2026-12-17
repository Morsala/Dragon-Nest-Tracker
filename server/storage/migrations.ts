import { normalizeStages } from '../../shared/gold';
import { findProfession } from '../../shared/classes';
import { naturalCompare } from '../../shared/sort';
import type { Account, Character, GoldWeekEntry, Settings, Store } from '../../shared/types';

/** Текущая версия схемы. Увеличивается при каждом изменении формы данных. */
export const CURRENT_SCHEMA_VERSION = 6;

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  clipboardClearSeconds: 30,
  uiScale: 100,
  demoMode: false,
};

export function createEmptyStore(): Store {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    accounts: [],
    characters: [],
    goldRows: [],
    goldWeekEntries: [],
    sourceNames: [],
    trackers: [],
    trackerProgress: [],
    raids: [],
    raidTitles: [],
    discordPlaces: [],
    settings: { ...DEFAULT_SETTINGS },
    accountOrder: [],
  };
}

interface Migration {
  version: number;
  title: string;
  migrate: (store: Store) => void;
}

type LegacyAccount = Account & { login?: string };

/**
 * Последовательные миграции. Каждая выполняется ровно один раз для файла
 * со старой версией. Новые поля создаются пустыми, устаревшие — удаляются.
 * Незнакомые поля сохраняются: их может добавить более новая версия.
 */
export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    title: 'Единая форма аккаунтов и персонажей',
    migrate(store) {
      store.accounts = (store.accounts ?? []).map((raw) => {
        const legacy = raw as LegacyAccount;
        const { login, ...rest } = legacy;
        return {
          ...rest,
          id: rest.id,
          title: rest.title || login || '',
          email: typeof rest.email === 'string' ? rest.email : '',
          extraPasswordEnc: typeof rest.extraPasswordEnc === 'string' ? rest.extraPasswordEnc : '',
          passwordEnc: typeof rest.passwordEnc === 'string' ? rest.passwordEnc : '',
          passwordUpdatedAt: rest.passwordUpdatedAt ?? null,
          createdAt: rest.createdAt ?? new Date().toISOString(),
        };
      });

      store.characters = (store.characters ?? []).map((raw) => {
        const character = raw as Character;
        return {
          ...character,
          id: character.id,
          accountId: character.accountId,
          name: character.name,
          className: typeof character.className === 'string' ? character.className : '',
          professionName: '',
          archived: Boolean(character.archived),
        };
      });
    },
  },
  {
    version: 2,
    title: 'Коллекции заходов, подсказок и настроек',
    migrate(store) {
      store.goldRows = Array.isArray(store.goldRows) ? store.goldRows : [];
      store.goldWeekEntries = Array.isArray(store.goldWeekEntries) ? store.goldWeekEntries : [];
      store.sourceNames = Array.isArray(store.sourceNames) ? store.sourceNames : [];
      store.trackers = Array.isArray(store.trackers) ? store.trackers : [];
      store.trackerProgress = Array.isArray(store.trackerProgress) ? store.trackerProgress : [];
      store.raids = Array.isArray(store.raids) ? store.raids : [];
      store.raidTitles = Array.isArray(store.raidTitles) ? store.raidTitles : [];
      store.discordPlaces = Array.isArray(store.discordPlaces) ? store.discordPlaces : [];
      const legacy = store as Store & { classNames?: string[] };
      legacy.classNames = Array.isArray(legacy.classNames) ? legacy.classNames : [];
      store.settings = { ...DEFAULT_SETTINGS, ...(store.settings ?? {}) };
    },
  },
  {
    version: 3,
    title: 'Этапы у источников золота',
    migrate(store) {
      store.goldRows = (store.goldRows ?? []).map((raw) => {
        const row = raw as typeof raw & { stages?: number };
        return { ...row, stages: normalizeStages(row.stages) };
      });
      store.goldWeekEntries = (store.goldWeekEntries ?? []).map((raw) => {
        const entry = raw as GoldWeekEntry;
        const stages = normalizeStages(entry.stages);
        return { ...entry, stages, stage: entry.done ? stages : 0 };
      });
    },
  },
  {
    version: 4,
    title: 'Порядок аккаунтов в таблице золота',
    migrate(store) {
      const accounts = store.accounts ?? [];
      const ids = new Set(accounts.map((account) => account.id));
      const existing = Array.isArray(store.accountOrder)
        ? store.accountOrder.filter((id, index, list) => ids.has(id) && list.indexOf(id) === index)
        : [];
      const seen = new Set(existing);
      const missing = accounts
        .filter((account) => !seen.has(account.id))
        .sort((a, b) => naturalCompare(a.title, b.title))
        .map((account) => account.id);
      store.accountOrder = [...existing, ...missing];
    },
  },
  {
    version: 5,
    title: 'Масштаб интерфейса и трекеры по целям',
    migrate(store) {
      const rawScale = (store.settings as Partial<Settings>).uiScale;
      const scale = typeof rawScale === 'number' && Number.isFinite(rawScale) ? Math.round(rawScale) : 100;
      store.settings.uiScale = Math.min(150, Math.max(75, scale));

      // В трекерах задания заменены целями: каждая цель — одна галочка.
      const trackerList = store.trackers ?? [];
      for (const tracker of trackerList) {
        const oldTasks = Array.isArray(tracker.tasks) ? tracker.tasks : [];
        tracker.tasks = oldTasks.map((task, index) => ({
          id: task.id,
          title: `Цель ${index + 1}`,
          target: 1,
        }));
      }
      const trackerIds = new Set(trackerList.map((tracker) => tracker.id));
      store.trackerProgress = (store.trackerProgress ?? []).filter((item) => trackerIds.has(item.trackerId));
      for (const item of store.trackerProgress) {
        item.count = Math.min(1, Math.max(0, item.count));
      }
    },
  },
  {
    version: 6,
    title: 'Справочник классов и профессий персонажей',
    migrate(store) {
      // Раньше в поле класса хранили название профессии. Сопоставляем его
      // со справочником: совпавшим назначаем класс и профессию, остальным
      // оставляем оба поля пустыми.
      store.characters = (store.characters ?? []).map((raw) => {
        const character = raw as Character & { professionName?: string };
        const source =
          typeof character.professionName === 'string' && character.professionName.trim()
            ? character.professionName
            : typeof character.className === 'string'
              ? character.className
              : '';
        const profession = findProfession(source);
        return {
          ...character,
          id: character.id,
          accountId: character.accountId,
          name: character.name,
          className: profession?.className ?? '',
          professionName: profession?.name ?? '',
          archived: Boolean(character.archived),
        };
      });
      // Подсказки классов больше не нужны: класс и профессия выбираются из справочника.
      delete (store as Store & { classNames?: unknown }).classNames;
    },
  },
];

/**
 * Приводит любой прочитанный объект к текущей схеме.
 * Если файл создан более новой версией, миграции не откатываются:
 * данные и версия сохраняются как есть.
 */
export function migrateStore(input: Partial<Store>, fromVersion: number): Store {
  const store: Store = {
    ...createEmptyStore(),
    ...input,
    settings: { ...DEFAULT_SETTINGS, ...((input.settings as Partial<Settings> | undefined) ?? {}) },
    schemaVersion: Math.max(0, fromVersion),
  };

  if (fromVersion > CURRENT_SCHEMA_VERSION) {
    store.schemaVersion = fromVersion;
    return store;
  }

  for (const migration of MIGRATIONS) {
    if (migration.version > fromVersion) migration.migrate(store);
  }
  store.schemaVersion = CURRENT_SCHEMA_VERSION;
  return store;
}
