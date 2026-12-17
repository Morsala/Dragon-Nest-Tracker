import { describe, expect, it } from 'vitest';
import {
  computeGoldStats,
  entryStage,
  MAX_STAGES,
  normalizeStages,
  resolveStage,
  summarizeAll,
  summarizeWeek,
} from '../shared/gold';
import type { GoldWeekEntry } from '../shared/types';

function entry(partial: Partial<GoldWeekEntry>): GoldWeekEntry {
  const done = partial.done ?? true;
  return {
    periodKey: '2026-12-12',
    rowId: 'row-1',
    characterId: 'char-1',
    characterName: 'Артемида',
    sourceName: 'Ковчег',
    amount: 30000,
    stages: 1,
    stage: done ? 1 : 0,
    done,
    completedAt: '2026-12-15T10:00:00.000Z',
    ...partial,
  };
}

describe('summarizeWeek', () => {
  it('считает золото только по выполненным строкам', () => {
    const entries = [
      entry({ amount: 30000, done: true }),
      entry({ rowId: 'row-2', amount: 12000, done: false }),
      entry({ rowId: 'row-3', amount: 40000, done: true }),
    ];
    const summary = summarizeWeek(entries, '2026-12-12', true);
    expect(summary).toEqual({
      periodKey: '2026-12-12',
      gold: 70000,
      maxGold: 82000,
      done: 2,
      total: 3,
      isCurrent: true,
    });
  });

  it('возвращает нули на пустой неделе', () => {
    expect(summarizeWeek([], '2026-12-05', false)).toEqual({
      periodKey: '2026-12-05',
      gold: 0,
      maxGold: 0,
      done: 0,
      total: 0,
      isCurrent: false,
    });
  });
});

describe('summarizeAll', () => {
  it('группирует по неделям и сортирует по убыванию', () => {
    const entries = [
      entry({ periodKey: '2026-12-05', amount: 1000, done: true }),
      entry({ periodKey: '2026-12-12', amount: 2000, done: true }),
      entry({ periodKey: '2026-11-28', amount: 500, done: false }),
    ];
    const weeks = summarizeAll(entries, '2026-12-12');
    expect(weeks.map((item) => item.periodKey)).toEqual(['2026-12-12', '2026-12-05', '2026-11-28']);
    expect(weeks[0].gold).toBe(2000);
    expect(weeks[0].isCurrent).toBe(true);
    expect(weeks[2].gold).toBe(0);
  });
});

describe('computeGoldStats', () => {
  it('суммирует золото, недели и топы', () => {
    const entries = [
      entry({ periodKey: '2026-12-05', amount: 10000, sourceName: 'Ковчег', characterName: 'Артемида' }),
      entry({ periodKey: '2026-12-12', amount: 10000, sourceName: 'Ковчег', characterName: 'Люцифер' }),
      entry({ periodKey: '2026-12-12', amount: 5000, sourceName: 'Рейд', characterName: 'Артемида' }),
      entry({ periodKey: '2026-12-12', amount: 9000, sourceName: 'Рейд', done: false, characterName: 'Артемида' }),
    ];
    const stats = computeGoldStats(entries);
    expect(stats.totalGold).toBe(25000);
    expect(stats.totalDone).toBe(3);
    expect(stats.weeks).toBe(2);
    expect(stats.avgPerWeek).toBe(12500);
    expect(stats.topSources[0]).toEqual({ key: 'Ковчег', gold: 20000, count: 2 });
    expect(stats.topCharacters[0].key).toBe('Артемида');
  });
});

describe('этапы золота', () => {
  it('нормализует количество этапов', () => {
    expect(normalizeStages(4)).toBe(4);
    expect(normalizeStages(0)).toBe(1);
    expect(normalizeStages(-3)).toBe(1);
    expect(normalizeStages(undefined)).toBe(1);
    expect(normalizeStages(2.9)).toBe(2);
    expect(normalizeStages(1000)).toBe(MAX_STAGES);
  });

  it('засчитывает выполнение только на максимальном этапе', () => {
    expect(resolveStage(4, 0)).toEqual({ stage: 0, stages: 4, done: false });
    expect(resolveStage(4, 3)).toEqual({ stage: 3, stages: 4, done: false });
    expect(resolveStage(4, 4)).toEqual({ stage: 4, stages: 4, done: true });
    expect(resolveStage(4, 9)).toEqual({ stage: 4, stages: 4, done: true });
    expect(resolveStage(4, -1)).toEqual({ stage: 0, stages: 4, done: false });
    expect(resolveStage(1, 1)).toEqual({ stage: 1, stages: 1, done: true });
  });

  it('понимает старые снимки без поля stage', () => {
    const legacyDone = { done: true, stages: 4 } as unknown as Pick<GoldWeekEntry, 'done' | 'stage' | 'stages'>;
    const legacyOpen = { done: false, stages: 4 } as unknown as Pick<GoldWeekEntry, 'done' | 'stage' | 'stages'>;
    expect(entryStage(legacyDone)).toEqual({ stage: 4, stages: 4, done: true });
    expect(entryStage(legacyOpen)).toEqual({ stage: 0, stages: 4, done: false });
    expect(entryStage({ done: false, stages: 4, stage: 2 })).toEqual({ stage: 2, stages: 4, done: false });
  });

  it('не начисляет золото за незавершённые этапы', () => {
    const entries = [
      entry({ rowId: 'r1', amount: 10000, stages: 4, stage: 4, done: true }),
      entry({ rowId: 'r2', amount: 50000, stages: 4, stage: 3, done: false, completedAt: null }),
    ];
    const summary = summarizeWeek(entries, '2026-12-12', true);
    expect(summary.gold).toBe(10000);
    expect(summary.maxGold).toBe(60000);
    expect(summary.done).toBe(1);
    expect(summary.total).toBe(2);
  });
});
