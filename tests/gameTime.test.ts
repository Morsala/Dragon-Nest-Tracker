import { describe, expect, it } from 'vitest';
import {
  formatGameDateTime,
  gameDateKey,
  gameIso,
  gameParts,
  gameTimeKey,
  gameWeekday,
  isValidDateKey,
  isValidTimeKey,
  nextGameTime,
} from '../shared/gameTime';

describe('gameDateKey / gameTimeKey', () => {
  it('читает момент по МСК', () => {
    const date = new Date('2026-12-15T18:30:00.000Z');
    expect(gameDateKey(date)).toBe('2026-12-15');
    expect(gameTimeKey(date)).toBe('21:30');
  });

  it('после полуночи по МСК дата уже следующая', () => {
    const date = new Date('2026-12-15T22:15:00.000Z');
    expect(gameDateKey(date)).toBe('2026-12-16');
    expect(gameTimeKey(date)).toBe('01:15');
  });
});

describe('gameIso', () => {
  it('переводит игровые дату и время в ISO-момент', () => {
    expect(gameIso('2026-12-15', '21:30')).toBe('2026-12-15T18:30:00.000Z');
    expect(gameIso('2027-01-02', '09:00')).toBe('2027-01-02T06:00:00.000Z');
  });

  it('не принимает несуществующие даты и время', () => {
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-2-3')).toBe(false);
    expect(isValidTimeKey('24:00')).toBe(false);
    expect(isValidTimeKey('9:00')).toBe(false);
    expect(() => gameIso('2026-02-30', '10:00')).toThrow();
  });
});

describe('gameParts', () => {
  it('разбирает момент на дату, время и день недели', () => {
    const parts = gameParts('2026-12-12T18:00:00.000Z');
    expect(parts).toEqual({ dateKey: '2026-12-12', time: '21:00', weekday: 6 });
  });
});

describe('gameWeekday', () => {
  it('нумерует дни как Date: 0 — воскресенье, 6 — суббота', () => {
    expect(gameWeekday('2026-12-12')).toBe(6);
    expect(gameWeekday('2026-12-13')).toBe(0);
    expect(gameWeekday('2026-12-14')).toBe(1);
    expect(gameWeekday('2026-12-18')).toBe(5);
  });
});

describe('formatGameDateTime', () => {
  it('показывает игровые дату и время', () => {
    expect(formatGameDateTime('2026-12-12T18:00:00.000Z')).toBe('12 дек., 21:00');
  });
});

describe('nextGameTime', () => {
  it('округляет вверх до получаса', () => {
    expect(nextGameTime(new Date('2026-12-15T18:05:00.000Z'))).toBe('21:30');
    expect(nextGameTime(new Date('2026-12-15T18:45:00.000Z'))).toBe('22:00');
  });

  it('переходит на следующий час и сутки', () => {
    expect(nextGameTime(new Date('2026-12-15T20:50:00.000Z'))).toBe('00:00');
  });
});
