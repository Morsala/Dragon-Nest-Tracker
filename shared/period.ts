import { format } from 'date-fns';
import { ru } from 'date-fns/locale';

/**
 * Игровая неделя начинается в субботу в 09:00 МСК (UTC+3).
 * Менять границу нужно только здесь — остальной код использует эти константы.
 */
export const WEEK_START_WEEKDAY = 6; // 0 — воскресенье, 6 — суббота
export const WEEK_START_HOUR = 9;
export const WEEK_TIMEZONE_OFFSET_MINUTES = 180; // МСК, UTC+3
export const WEEK_RULE_LABEL = 'суббота, 09:00 МСК';

/** Ключ недели — дата её старта: `2026-12-12`. */
export const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

const DAY_MS = 24 * 60 * 60 * 1000;
const OFFSET_MS = WEEK_TIMEZONE_OFFSET_MINUTES * 60 * 1000;

const pad2 = (value: number) => String(value).padStart(2, '0');

/** Сдвигает момент в зону игры, чтобы читать «настенное» время UTC-методами. */
function toGameZone(date: Date): Date {
  return new Date(date.getTime() + OFFSET_MS);
}

/** Начало игровой недели, содержащей момент (возвращает UTC-момент). */
export function startOfGameWeek(date: Date): Date {
  const zoned = toGameZone(date);
  let daysBack = (zoned.getUTCDay() - WEEK_START_WEEKDAY + 7) % 7;
  if (daysBack === 0 && zoned.getUTCHours() < WEEK_START_HOUR) daysBack = 7;

  const startMs =
    Date.UTC(
      zoned.getUTCFullYear(),
      zoned.getUTCMonth(),
      zoned.getUTCDate() - daysBack,
      WEEK_START_HOUR,
      0,
      0,
      0,
    ) - OFFSET_MS;

  return new Date(startMs);
}

export function periodKeyOf(date: Date): string {
  const zoned = toGameZone(startOfGameWeek(date));
  return `${zoned.getUTCFullYear()}-${pad2(zoned.getUTCMonth() + 1)}-${pad2(zoned.getUTCDate())}`;
}

export function currentPeriodKey(now: Date = new Date()): string {
  return periodKeyOf(now);
}

export function parsePeriodKey(key: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) throw new Error(`Некорректный период: ${key}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** Момент старта недели (суббота, 09:00 МСК) по её ключу. */
export function periodKeyToDate(key: string): Date {
  const { year, month, day } = parsePeriodKey(key);
  return new Date(Date.UTC(year, month - 1, day, WEEK_START_HOUR, 0, 0, 0) - OFFSET_MS);
}

export function shiftPeriod(key: string, deltaWeeks: number): string {
  return periodKeyOf(new Date(periodKeyToDate(key).getTime() + deltaWeeks * 7 * DAY_MS));
}

export function periodLabel(key: string): string {
  const { year, month, day } = parsePeriodKey(key);
  const start = new Date(year, month - 1, day);
  const end = new Date(year, month - 1, day + 6);
  return `${format(start, 'd MMM', { locale: ru })} – ${format(end, 'd MMM yyyy', { locale: ru })}`;
}

export function periodShortLabel(key: string): string {
  const { year, month, day } = parsePeriodKey(key);
  return `Неделя с ${format(new Date(year, month - 1, day), 'd MMM', { locale: ru })}`;
}
