import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { trackerInput, trackerProgressInput, trackerUpdate } from '../../shared/schemas';
import type { Tracker, TrackerTask } from '../../shared/types';
import { db, mutate } from '../storage/db';

export const trackersRouter = Router();

function normalizeTasks(input: { id?: string; title: string; target: number }[]): TrackerTask[] {
  return input.map((task) => ({
    id: task.id?.trim() ? task.id : randomUUID(),
    title: task.title,
    target: task.target,
  }));
}

trackersRouter.post('/', (req, res) => {
  const parsed = trackerInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const tracker: Tracker = {
    id: randomUUID(),
    title: parsed.data.title,
    startsAt: parsed.data.startsAt,
    endsAt: parsed.data.endsAt,
    tasks: normalizeTasks(parsed.data.tasks),
    participantIds: parsed.data.participantIds,
    archived: false,
    createdAt: new Date().toISOString(),
  };
  mutate((s) => {
    s.trackers.push(tracker);
  });
  res.status(201).json({ tracker });
});

trackersRouter.put('/:id', (req, res) => {
  const parsed = trackerUpdate.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  if (!db().trackers.some((t) => t.id === req.params.id)) {
    return res.status(404).json({ error: 'Трекер не найден' });
  }
  mutate((s) => {
    const target = s.trackers.find((t) => t.id === req.params.id);
    if (!target) return;
    const data = parsed.data;
    if (data.title !== undefined) target.title = data.title;
    if (data.startsAt !== undefined) target.startsAt = data.startsAt;
    if (data.endsAt !== undefined) target.endsAt = data.endsAt;
    if (data.tasks !== undefined) target.tasks = normalizeTasks(data.tasks);
    if (data.participantIds !== undefined) target.participantIds = data.participantIds;
    if (data.archived !== undefined) target.archived = data.archived;

    const taskIds = new Set(target.tasks.map((task) => task.id));
    s.trackerProgress = s.trackerProgress.filter(
      (p) => p.trackerId !== target.id || taskIds.has(p.taskId),
    );
  });
  res.json({ tracker: db().trackers.find((t) => t.id === req.params.id) });
});

trackersRouter.delete('/:id', (req, res) => {
  const id = req.params.id;
  if (!db().trackers.some((t) => t.id === id)) {
    return res.status(404).json({ error: 'Трекер не найден' });
  }
  mutate((s) => {
    s.trackers = s.trackers.filter((t) => t.id !== id);
    s.trackerProgress = s.trackerProgress.filter((p) => p.trackerId !== id);
  });
  res.json({ ok: true });
});

trackersRouter.post('/:id/clone', (req, res) => {
  const source = db().trackers.find((t) => t.id === req.params.id);
  if (!source) return res.status(404).json({ error: 'Трекер не найден' });

  const clone: Tracker = {
    ...source,
    id: randomUUID(),
    title: `${source.title} (копия)`,
    tasks: source.tasks.map((task) => ({ ...task, id: randomUUID() })),
    createdAt: new Date().toISOString(),
    archived: false,
  };
  mutate((s) => {
    s.trackers.push(clone);
  });
  res.status(201).json({ tracker: clone });
});

trackersRouter.post('/:id/progress', (req, res) => {
  const parsed = trackerProgressInput.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Некорректные данные' });
  }
  const tracker = db().trackers.find((t) => t.id === req.params.id);
  if (!tracker) return res.status(404).json({ error: 'Трекер не найден' });
  const task = tracker.tasks.find((t) => t.id === parsed.data.taskId);
  if (!task) return res.status(400).json({ error: 'Задание не найдено' });

  const count = Math.max(0, Math.min(task.target, parsed.data.count));

  mutate((s) => {
    const existing = s.trackerProgress.find(
      (p) =>
        p.trackerId === tracker.id &&
        p.characterId === parsed.data.characterId &&
        p.taskId === parsed.data.taskId,
    );
    if (count === 0) {
      s.trackerProgress = s.trackerProgress.filter(
        (p) =>
          !(
            p.trackerId === tracker.id &&
            p.characterId === parsed.data.characterId &&
            p.taskId === parsed.data.taskId
          ),
      );
      return;
    }
    if (existing) existing.count = count;
    else {
      s.trackerProgress.push({
        trackerId: tracker.id,
        characterId: parsed.data.characterId,
        taskId: parsed.data.taskId,
        count,
      });
    }
  });
  res.json({ ok: true, count });
});
