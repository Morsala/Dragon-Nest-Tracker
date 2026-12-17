import { describe, expect, it } from 'vitest';
import {
  currentPeriodKey,
  periodKeyOf,
  periodKeyToDate,
  periodLabel,
  periodShortLabel,
  shiftPeriod,
} from '../shared/period';

/** Момент по московскому времени (UTC+3) как UTC-инстант. */
const msk = (year: number, month: number, day: number, hours = 12, minutes = 0) =>
  new Date(Date.UTC(year, month - 1, day, hours - 3, minutes));

describe('periodKeyOf', () => {
  it('определяет игровую неделю от субботы 09:00 МСК', () => {
    expect(periodKeyOf(msk(2026, 12, 15))).toBe('2026-12-12');
    expect(periodKeyOf(msk(2026, 12, 18, 23, 59))).toBe('2026-12-12');
    expect(periodKeyOf(msk(2026, 12, 19, 8, 59))).toBe('2026-12-12');
    expect(periodKeyOf(msk(2026, 12, 19, 9, 0))).toBe('2026-12-19');
  });

  it('до 09:00 субботы относит момент к прошлой неделе', () => {
    expect(periodKeyOf(msk(2026, 12, 12, 8, 59))).toBe('2026-12-05');
    expect(periodKeyOf(msk(2026, 12, 12, 9, 0))).toBe('2026-12-12');
  });

  it('корректно обрабатывает границы года', () => {
    expect(periodKeyOf(msk(2027, 1, 1, 12))).toBe('2026-12-26');
    expect(periodKeyOf(msk(2027, 1, 2, 8, 59))).toBe('2026-12-26');
    expect(periodKeyOf(msk(2027, 1, 2, 9, 0))).toBe('2027-01-02');
    expect(periodKeyOf(msk(2025, 12, 31, 23))).toBe('2025-12-27');
  });
});

describe('periodKeyToDate', () => {
  it('возвращает субботу 09:00 МСК по ключу', () => {
    expect(periodKeyToDate('2026-12-12').toISOString()).toBe('2026-12-12T06:00:00.000Z');
    expect(periodKeyToDate('2027-01-02').toISOString()).toBe('2027-01-02T06:00:00.000Z');
  });
});

describe('shiftPeriod', () => {
  it('шагает вперёд и назад через границы года', () => {
    expect(shiftPeriod('2026-12-12', 1)).toBe('2026-12-19');
    expect(shiftPeriod('2026-12-12', -1)).toBe('2026-12-05');
    expect(shiftPeriod('2026-12-26', 1)).toBe('2027-01-02');
    expect(shiftPeriod('2027-01-02', -1)).toBe('2026-12-26');
  });

  it('возвращается к тому же ключу после полного круга', () => {
    expect(shiftPeriod(shiftPeriod('2026-12-12', 5), -5)).toBe('2026-12-12');
  });
});

describe('подписи недели', () => {
  it('период — суббота–пятница', () => {
    const label = periodLabel('2026-12-12');
    expect(label).toContain('12');
    expect(label).toContain('18');
    expect(label).toContain('2026');
    expect(periodShortLabel('2026-12-12')).toContain('12');
  });
});

describe('currentPeriodKey', () => {
  it('совпадает с periodKeyOf', () => {
    const now = msk(2026, 12, 15);
    expect(currentPeriodKey(now)).toBe('2026-12-12');
  });
});
