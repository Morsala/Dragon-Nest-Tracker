import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import { gameWeekday } from '../../shared/gameTime';

/** Колонки календаря: игровая неделя начинается в субботу. */
export const GAME_WEEKDAY_LABELS = ['Сб', 'Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт'] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const pad2 = (value: number) => String(value).padStart(2, '0');

export interface CalendarCell {
  key: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

export interface CalendarMonth {
  year: number;
  month: number;
}

function keyOf(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function monthOfKey(dateKey: string): CalendarMonth {
  return { year: Number(dateKey.slice(0, 4)), month: Number(dateKey.slice(5, 7)) };
}

export function addMonth({ year, month }: CalendarMonth, delta: number): CalendarMonth {
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

export function monthTitle({ year, month }: CalendarMonth): string {
  const raw = format(new Date(year, month - 1, 1), 'LLLL yyyy', { locale: ru });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/** Сетка месяца: 6 строк по 7 дней, первая колонка — суббота. */
export function monthGrid({ year, month }: CalendarMonth, todayKey: string): CalendarCell[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 1) % 7;
  const start = new Date(first.getTime() - offset * DAY_MS);
  const cells: CalendarCell[] = [];

  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start.getTime() + index * DAY_MS);
    const key = keyOf(date);
    cells.push({
      key,
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === month - 1 && date.getUTCFullYear() === year,
      isToday: key === todayKey,
    });
  }
  return cells;
}

/** Номер колонки для игровой даты: Сб = 0, Вс = 1, … Пт = 6. */
export function weekdayColumn(dateKey: string): number {
  return (gameWeekday(dateKey) + 1) % 7;
}
