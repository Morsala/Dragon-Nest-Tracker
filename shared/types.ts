export interface Account {
  id: string;
  /** Логин — он же название аккаунта. */
  title: string;
  email: string;
  /** Доп. пароль (4 цифры), зашифрован. */
  extraPasswordEnc: string;
  passwordEnc: string;
  passwordUpdatedAt: string | null;
  createdAt: string;
}

export interface Character {
  id: string;
  accountId: string;
  name: string;
  /** Класс из справочника; пустая строка, если не назначен. */
  className: string;
  /** Профессия из справочника; пустая строка, если не назначена. */
  professionName: string;
  archived: boolean;
}

export interface GoldRow {
  id: string;
  characterId: string;
  sourceName: string;
  amount: number;
  /** Сколько этапов нужно пройти; 1 — обычная отметка «выполнено». */
  stages: number;
  sortOrder: number;
  archived: boolean;
}

export interface GoldWeekEntry {
  periodKey: string;
  rowId: string;
  characterId: string;
  characterName: string;
  sourceName: string;
  amount: number;
  /** Снимок количества этапов строки на эту неделю. */
  stages: number;
  /** Сколько этапов пройдено (0..stages). */
  stage: number;
  /** true, только когда пройдены все этапы. */
  done: boolean;
  completedAt: string | null;
}

export interface TrackerTask {
  id: string;
  title: string;
  target: number;
}

export interface Tracker {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  tasks: TrackerTask[];
  participantIds: string[];
  archived: boolean;
  createdAt: string;
}

export interface TrackerProgress {
  trackerId: string;
  characterId: string;
  taskId: string;
  count: number;
}

/** Сервер и канал Discord, где собираются на заход. */
export interface RaidPlace {
  server: string;
  channel: string;
}

/** Заход: персонаж идёт в конкретное место в конкретное игровое время. */
export interface Raid {
  id: string;
  characterId: string;
  title: string;
  startsAt: string;
  discordServer: string;
  discordChannel: string;
  createdAt: string;
}

export type ThemeName = 'dark' | 'light' | 'sepia' | 'amethyst' | 'matcha' | 'cyber';

export interface Settings {
  theme: ThemeName;
  clipboardClearSeconds: number;
  /** Масштаб интерфейса в процентах (100 — обычный размер). */
  uiScale: number;
  demoMode: boolean;
}

/** Одно поле существующей записи, которое можно изменить по данным импорта. */
export interface ImportChange {
  /** Техническое имя поля: title, email, extraPassword, password, name, professionName. */
  field: string;
  /** Подпись для интерфейса. */
  label: string;
  /** Текущее значение в системе (секреты показываются как «задан»/«не задан»). */
  current: string;
  /** Значение из импортируемой таблицы. */
  incoming: string;
  /** true, если значения — только отметки о секрете, а не сам секрет. */
  secret?: boolean;
}

/** Строка Excel, которую не удалось импортировать, и причина. */
export interface ImportSkippedRow {
  /** Номер строки в листе Excel (с учётом заголовка). */
  row: number;
  reason: string;
  login?: string;
  email?: string;
  account?: string;
  name?: string;
  /** Название профессии из файла. */
  professionName?: string;
  /** Текущие значения найденной в системе записи (для сравнения). */
  currentTitle?: string;
  currentEmail?: string;
  currentName?: string;
  currentProfessionName?: string;
  /** id существующей записи или токен ожидающей записи, к которой применимы изменения. */
  targetId?: string;
  /** Подпись существующей записи, например «Аккаунт «Morsala»». */
  targetLabel?: string;
  /** Доступные изменения существующей записи. */
  changes?: ImportChange[];
  /** Профессия не найдена в справочнике: нужно вручную выбрать класс и профессию. */
  manualProfession?: boolean;
}

export interface ImportResult {
  imported: number;
  skipped: ImportSkippedRow[];
  /** Токен для выборочного применения изменений к существующим записям. */
  applyToken?: string;
}

export interface ImportApplyItem {
  row: number;
  targetId: string;
  fields: string[];
  /** Класс и профессия, выбранные вручную для строки с неизвестной профессией. */
  className?: string;
  professionName?: string;
}

/** Результат выборочного применения изменений импорта. */
export interface ImportApplyResult {
  updated: number;
  skipped: { row: number; reason: string }[];
  applied: ImportApplyItem[];
}

/** Автоматическая или ручная резервная копия файла данных. */
export interface DataBackupInfo {
  name: string;
  size: number;
  createdAt: string;
}

/** Состояние версий и резервных копий для раздела «История версий». */
export interface VersionInfo {
  appVersion: string;
  schemaVersion: number;
  dataPath: string;
  backupsPath: string;
  backups: DataBackupInfo[];
}

export interface Store {
  /** Версия схемы данных; нужна для последовательных миграций. */
  schemaVersion: number;
  accounts: Account[];
  characters: Character[];
  goldRows: GoldRow[];
  goldWeekEntries: GoldWeekEntry[];
  sourceNames: string[];
  trackers: Tracker[];
  trackerProgress: TrackerProgress[];
  raids: Raid[];
  raidTitles: string[];
  discordPlaces: RaidPlace[];
  settings: Settings;
  /** Порядок аккаунтов в таблице золота (id аккаунтов). */
  accountOrder: string[];
}

export interface PublicAccount extends Omit<Account, 'passwordEnc' | 'extraPasswordEnc'> {
  hasPassword: boolean;
  hasExtraPassword: boolean;
}

export interface AppState {
  accounts: PublicAccount[];
  /** Ручной порядок аккаунтов для таблицы золота (id аккаунтов). */
  accountOrder: string[];
  characters: Character[];
  goldRows: GoldRow[];
  sourceNames: string[];
  trackers: Tracker[];
  trackerProgress: TrackerProgress[];
  raids: Raid[];
  raidTitles: string[];
  discordPlaces: RaidPlace[];
  settings: Settings;
}

export interface WeekSummary {
  periodKey: string;
  gold: number;
  /** Максимум золота за неделю — сумма всех источников снимка. */
  maxGold: number;
  done: number;
  total: number;
  isCurrent: boolean;
}

export interface StatBucket {
  key: string;
  gold: number;
  count: number;
}

export interface GoldStats {
  totalGold: number;
  totalDone: number;
  weeks: number;
  avgPerWeek: number;
  topSources: StatBucket[];
  topCharacters: StatBucket[];
}
