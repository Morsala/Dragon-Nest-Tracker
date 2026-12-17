import type { GoldStats, GoldWeekEntry, StatBucket, WeekSummary } from './types';

/** Допустимое число этапов: целое от 1 до 100 (1 — обычная галочка). */
export const MAX_STAGES = 100;

export function normalizeStages(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 1;
  return Math.min(MAX_STAGES, Math.max(1, Math.floor(num)));
}

export interface StageState {
  stage: number;
  stages: number;
  done: boolean;
}

/** Приводит прогресс этапов к допустимым границам; done — только на максимуме. */
export function resolveStage(stages: number, stage: number): StageState {
  const total = normalizeStages(stages);
  const safeStage = Number.isFinite(stage) ? Math.floor(stage) : 0;
  const current = Math.min(total, Math.max(0, safeStage));
  return { stage: current, stages: total, done: current >= total };
}

/** Прогресс снимка: старые записи без поля stage считаются пройденными, если done. */
export function entryStage(entry: Pick<GoldWeekEntry, 'done' | 'stage' | 'stages'>): StageState {
  const stages = normalizeStages(entry.stages);
  if (typeof entry.stage === 'number') return resolveStage(stages, entry.stage);
  return resolveStage(stages, entry.done ? stages : 0);
}

export function summarizeWeek(
  entries: GoldWeekEntry[],
  periodKey: string,
  isCurrent: boolean,
): WeekSummary {
  let gold = 0;
  let maxGold = 0;
  let done = 0;
  for (const entry of entries) {
    maxGold += entry.amount;
    if (entry.done) {
      gold += entry.amount;
      done += 1;
    }
  }
  return { periodKey, gold, maxGold, done, total: entries.length, isCurrent };
}

export function summarizeAll(entries: GoldWeekEntry[], currentKey: string): WeekSummary[] {
  const byPeriod = new Map<string, GoldWeekEntry[]>();
  for (const entry of entries) {
    const list = byPeriod.get(entry.periodKey);
    if (list) list.push(entry);
    else byPeriod.set(entry.periodKey, [entry]);
  }
  return [...byPeriod.entries()]
    .map(([key, list]) => summarizeWeek(list, key, key === currentKey))
    .sort((a, b) => (a.periodKey < b.periodKey ? 1 : -1));
}

function bump(map: Map<string, StatBucket>, key: string, gold: number) {
  const bucket = map.get(key) ?? { key, gold: 0, count: 0 };
  bucket.gold += gold;
  bucket.count += 1;
  map.set(key, bucket);
}

export function computeGoldStats(entries: GoldWeekEntry[], limit = 5): GoldStats {
  const done = entries.filter((entry) => entry.done);
  const totalGold = done.reduce((sum, entry) => sum + entry.amount, 0);
  const weeks = new Set(entries.map((entry) => entry.periodKey)).size;

  const bySource = new Map<string, StatBucket>();
  const byCharacter = new Map<string, StatBucket>();
  for (const entry of done) {
    bump(bySource, entry.sourceName, entry.amount);
    bump(byCharacter, entry.characterName, entry.amount);
  }

  const top = (map: Map<string, StatBucket>) =>
    [...map.values()].sort((a, b) => b.gold - a.gold).slice(0, limit);

  return {
    totalGold,
    totalDone: done.length,
    weeks,
    avgPerWeek: weeks > 0 ? Math.round(totalGold / weeks) : 0,
    topSources: top(bySource),
    topCharacters: top(byCharacter),
  };
}

export function percent(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((done / total) * 100);
}
