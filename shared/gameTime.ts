import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import { WEEK_TIMEZONE_OFFSET_MINUTES } from './period';

/**
 * Игровое время. Сейчас совпадает с МСК (UTC+3) и с границей недели из
 * `period.ts`; смещение живёт в одном месте, чтобы календарь и недели
 * не разъехались.
 */
const OFFSET_MS = WEEK_TIMEZONE_OFFSET_MINUTES * 60 * 1000;

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_KEY_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const pad2 = (value: number) => String(value).padStart(2, '0');

function partsOf(dateKey: string): { year: number; month: number; day: number } {
  const match = DATE_KEY_RE.exec(dateKey);
  if (!match) throw new Error(`Некорректная дата: ${dateKey}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error(`Некорректная дата: ${dateKey}`);
  }
  return { year, month, day };
}

function timeOf(time: string): { hours: number; minutes: number } {
  const match = TIME_KEY_RE.exec(time);
  if (!match) throw new Error(`Некорректное время: ${time}`);
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function isValidDateKey(dateKey: string): boolean {
  try {
    partsOf(dateKey);
    return true;
  } catch {
    return false;
  }
}

export function isValidTimeKey(time: string): boolean {
  return TIME_KEY_RE.test(time);
}

/** Дата в игровой зоне: `2026-12-12`. */
export function gameDateKey(date: Date = new Date()): string {
  const zoned = new Date(date.getTime() + OFFSET_MS);
  return `${zoned.getUTCFullYear()}-${pad2(zoned.getUTCMonth() + 1)}-${pad2(zoned.getUTCDate())}`;
}

/** Время в игровой зоне: `21:30`. */
export function gameTimeKey(date: Date = new Date()): string {
  const zoned = new Date(date.getTime() + OFFSET_MS);
  return `${pad2(zoned.getUTCHours())}:${pad2(zoned.getUTCMinutes())}`;
}

/** День недели игровой даты: 0 — воскресенье, 6 — суббота. */
export function gameWeekday(dateKey: string): number {
  const { year, month, day } = partsOf(dateKey);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Игровые дата и время → ISO-момент для хранения. */
export function gameIso(dateKey: string, time: string): string {
  const { year, month, day } = partsOf(dateKey);
  const { hours, minutes } = timeOf(time);
  return new Date(Date.UTC(year, month - 1, day, hours, minutes) - OFFSET_MS).toISOString();
}

export interface GameParts {
  dateKey: string;
  time: string;
  weekday: number;
}

/** ISO-момент → игровые дата, время и день недели. */
export function gameParts(iso: string): GameParts {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error(`Некорректный момент: ${iso}`);
  const dateKey = gameDateKey(date);
  return { dateKey, time: gameTimeKey(date), weekday: gameWeekday(dateKey) };
}

/** «12 дек.» */
export function formatGameDate(iso: string): string {
  const { dateKey } = gameParts(iso);
  const { year, month, day } = partsOf(dateKey);
  return format(new Date(year, month - 1, day), 'd MMM', { locale: ru });
}

/** «21:30» */
export function formatGameTime(iso: string): string {
  return gameParts(iso).time;
}

/** «12 дек., 21:30» */
export function formatGameDateTime(iso: string): string {
  return `${formatGameDate(iso)}, ${formatGameTime(iso)}`;
}

/** Ближайшее получасовое игровое время — значение по умолчанию для формы. */
export function nextGameTime(now: Date = new Date()): string {
  const zoned = new Date(now.getTime() + OFFSET_MS);
  const rounded = Math.ceil((zoned.getUTCMinutes() + 1) / 30) * 30;
  const base = new Date(
    Date.UTC(zoned.getUTCFullYear(), zoned.getUTCMonth(), zoned.getUTCDate(), zoned.getUTCHours(), 0),
  );
  base.setUTCMinutes(rounded);
  return `${pad2(base.getUTCHours())}:${pad2(base.getUTCMinutes())}`;
}
