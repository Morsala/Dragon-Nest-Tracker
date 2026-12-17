import { normalizeStages, resolveStage } from '../../shared/gold';
import { currentPeriodKey } from '../../shared/period';
import type { Character, GoldRow, GoldWeekEntry } from '../../shared/types';
import { db, mutate } from '../storage/db';

function makeEntry(periodKey: string, row: GoldRow, character: Character): GoldWeekEntry {
  const stages = normalizeStages(row.stages);
  return {
    periodKey,
    rowId: row.id,
    characterId: character.id,
    characterName: character.name,
    sourceName: row.sourceName,
    amount: row.amount,
    stages,
    stage: 0,
    done: false,
    completedAt: null,
  };
}

/**
 * Материализует активные строки в текущую неделю: при первом открытии недели
 * каждая строка получает пустой прогресс. Прошлые недели не трогаем.
 */
export function ensureWeek(periodKey: string): void {
  if (periodKey !== currentPeriodKey()) return;

  const store = db();
  const existing = new Set(
    store.goldWeekEntries.filter((entry) => entry.periodKey === periodKey).map((entry) => entry.rowId),
  );

  const missing = store.goldRows.filter((row) => !row.archived && !existing.has(row.id));
  if (missing.length === 0) return;

  mutate((s) => {
    for (const row of missing) {
      const character = s.characters.find((c) => c.id === row.characterId);
      if (!character) continue;
      s.goldWeekEntries.push(makeEntry(periodKey, row, character));
    }
  });
}

export function ensureRowInCurrentWeek(rowId: string): void {
  const periodKey = currentPeriodKey();
  const store = db();
  const row = store.goldRows.find((r) => r.id === rowId);
  if (!row) return;
  const character = store.characters.find((c) => c.id === row.characterId);
  if (!character) return;
  if (store.goldWeekEntries.some((entry) => entry.periodKey === periodKey && entry.rowId === rowId)) return;

  mutate((s) => {
    s.goldWeekEntries.push(makeEntry(periodKey, row, character));
  });
}

/** Обновляет снимок текущей недели после правки строки (имя, сумма, этапы). */
export function syncRowToCurrentWeek(rowId: string, sourceName: string, amount: number, stages: number): void {
  const periodKey = currentPeriodKey();
  const now = new Date().toISOString();
  mutate((s) => {
    for (const entry of s.goldWeekEntries) {
      if (entry.periodKey !== periodKey || entry.rowId !== rowId) continue;
      entry.sourceName = sourceName;
      entry.amount = amount;
      const state = resolveStage(stages, entry.stage ?? (entry.done ? entry.stages : 0));
      entry.stages = state.stages;
      entry.stage = state.stage;
      entry.done = state.done;
      if (state.done) {
        if (!entry.completedAt) entry.completedAt = now;
      } else {
        entry.completedAt = null;
      }
    }
  });
}

/**
 * Удаление строки: если по ней есть история — уходим в архив, иначе удаляем.
 * Возвращает true, если строка отправлена в архив.
 */
export function removeOrArchiveRow(rowId: string): boolean {
  const store = db();
  const hasHistory = store.goldWeekEntries.some((entry) => entry.rowId === rowId);
  if (hasHistory) {
    mutate((s) => {
      const row = s.goldRows.find((r) => r.id === rowId);
      if (row) row.archived = true;
    });
    return true;
  }
  mutate((s) => {
    s.goldRows = s.goldRows.filter((row) => row.id !== rowId);
    s.goldWeekEntries = s.goldWeekEntries.filter((entry) => entry.rowId !== rowId);
  });
  return false;
}
