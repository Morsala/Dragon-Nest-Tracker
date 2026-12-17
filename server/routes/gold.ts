import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { computeGoldStats, normalizeStages, resolveStage, summarizeAll, summarizeWeek } from '../../shared/gold';
import { currentPeriodKey, WEEK_RE } from '../../shared/period';
import { goldRowInput, goldRowUpdate, goldStageInput, goldToggleInput } from '../../shared/schemas';
import type { GoldRow } from '../../shared/types';
import { db, mutate } from '../storage/db';
import { ensureRowInCurrentWeek, ensureWeek, removeOrArchiveRow, syncRowToCurrentWeek } from '../services/gold';

export const goldRouter = Router();

goldRouter.get('/week/:periodKey', (req, res) => {
  const periodKey = req.params.periodKey;
  if (!WEEK_RE.test(periodKey)) {
    return res.status(400).json({ error: 'Некорректный период' });
  }
  ensureWeek(periodKey);

  const entries = db().goldWeekEntries.filter((entry) => entry.periodKey === periodKey);
  const isCurrent = periodKey === currentPeriodKey();
  res.json({
    periodKey,
    entries,
    summary: summarizeWeek(entries, periodKey, isCurrent),
    editable: isCurrent,
  });
});

goldRouter.get('/history', (_req, res) => {
  const currentKey = currentPeriodKey();
  ensureWeek(currentKey);
  res.json({ weeks: summarizeAll(db().goldWeekEntries, currentKey) });
});

goldRouter.get('/stats', (_req, res) => {
  res.json({ stats: computeGoldStats(db().goldWeekEntries) });
});

goldRouter.post('/rows', (req, res) => {
  const parsed = goldRowInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const character = db().characters.find((c) => c.id === parsed.data.characterId);
  if (!character) return res.status(400).json({ error: 'Персонаж не найден' });

  const row: GoldRow = {
    id: randomUUID(),
    characterId: parsed.data.characterId,
    sourceName: parsed.data.sourceName,
    amount: parsed.data.amount,
    stages: normalizeStages(parsed.data.stages),
    sortOrder: db().goldRows.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1,
    archived: false,
  };

  mutate((s) => {
    s.goldRows.push(row);
    if (!s.sourceNames.includes(row.sourceName)) s.sourceNames.push(row.sourceName);
  });
  ensureRowInCurrentWeek(row.id);
  res.status(201).json({ row });
});

goldRouter.put('/rows/:id', (req, res) => {
  const parsed = goldRowUpdate.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const row = db().goldRows.find((r) => r.id === req.params.id);
  if (!row) return res.status(404).json({ error: 'Строка не найдена' });

  const nextSource = parsed.data.sourceName ?? row.sourceName;
  const nextAmount = parsed.data.amount ?? row.amount;
  const nextStages = parsed.data.stages !== undefined ? normalizeStages(parsed.data.stages) : normalizeStages(row.stages);

  mutate((s) => {
    const target = s.goldRows.find((r) => r.id === req.params.id);
    if (!target) return;
    target.sourceName = nextSource;
    target.amount = nextAmount;
    target.stages = nextStages;
    if (parsed.data.characterId && parsed.data.characterId !== target.characterId) {
      target.characterId = parsed.data.characterId;
    }
    if (!s.sourceNames.includes(nextSource)) s.sourceNames.push(nextSource);
  });

  if (row.archived) {
    // Архивная строка не участвует в текущей неделе.
    res.json({ row: db().goldRows.find((r) => r.id === req.params.id) });
    return;
  }
  syncRowToCurrentWeek(row.id, nextSource, nextAmount, nextStages);
  res.json({ row: db().goldRows.find((r) => r.id === req.params.id) });
});

goldRouter.delete('/rows/:id', (req, res) => {
  const row = db().goldRows.find((r) => r.id === req.params.id);
  if (!row) return res.status(404).json({ error: 'Строка не найдена' });
  const archived = removeOrArchiveRow(row.id);
  res.json({ ok: true, archived });
});

goldRouter.post('/toggle', (req, res) => {
  const parsed = goldToggleInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const { periodKey, rowId } = parsed.data;
  if (periodKey !== currentPeriodKey()) {
    return res.status(403).json({ error: 'Прошлые недели доступны только для просмотра' });
  }
  const row = db().goldRows.find((r) => r.id === rowId);
  if (!row) return res.status(404).json({ error: 'Строка не найдена' });

  ensureRowInCurrentWeek(rowId);

  const result = mutate((s) => {
    const entry = s.goldWeekEntries.find((e) => e.periodKey === periodKey && e.rowId === rowId);
    if (!entry) return null;
    const stages = normalizeStages(row.stages);
    // Для обычной строки — 0/1, для поэтапной — сразу все этапы или сброс.
    const state = resolveStage(stages, entry.done ? 0 : stages);
    entry.stages = state.stages;
    entry.stage = state.stage;
    entry.done = state.done;
    entry.completedAt = state.done ? (entry.completedAt ?? new Date().toISOString()) : null;
    return { done: state.done, stage: state.stage, stages: state.stages };
  });

  if (!result) return res.status(400).json({ error: 'Отметка недоступна' });
  res.json(result);
});

goldRouter.post('/stage', (req, res) => {
  const parsed = goldStageInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const { periodKey, rowId, stage } = parsed.data;
  if (periodKey !== currentPeriodKey()) {
    return res.status(403).json({ error: 'Прошлые недели доступны только для просмотра' });
  }
  const row = db().goldRows.find((r) => r.id === rowId);
  if (!row) return res.status(404).json({ error: 'Строка не найдена' });

  ensureRowInCurrentWeek(rowId);

  const result = mutate((s) => {
    const entry = s.goldWeekEntries.find((e) => e.periodKey === periodKey && e.rowId === rowId);
    if (!entry) return null;
    const state = resolveStage(row.stages, stage);
    entry.stages = state.stages;
    entry.stage = state.stage;
    entry.done = state.done;
    entry.completedAt = state.done ? (entry.completedAt ?? new Date().toISOString()) : null;
    return { stage: state.stage, stages: state.stages, done: state.done };
  });

  if (!result) return res.status(400).json({ error: 'Этап недоступен' });
  res.json(result);
});
