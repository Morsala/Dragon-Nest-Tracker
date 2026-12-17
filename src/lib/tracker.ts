import type { Tracker, TrackerProgress } from '../../shared/types';

export interface TrackerStats {
  done: number;
  total: number;
  percent: number;
  participants: number;
}

export function trackerStats(
  tracker: Tracker,
  progress: TrackerProgress[],
  participantIds: string[] = tracker.participantIds,
): TrackerStats {
  const participantSet = new Set(participantIds);
  const taskMap = new Map(tracker.tasks.map((task) => [task.id, task]));
  let done = 0;

  for (const item of progress) {
    if (item.trackerId !== tracker.id) continue;
    if (!participantSet.has(item.characterId)) continue;
    const task = taskMap.get(item.taskId);
    if (!task) continue;
    done += Math.min(item.count, task.target);
  }

  const total = tracker.tasks.reduce((sum, task) => sum + task.target, 0) * participantIds.length;
  return {
    done,
    total,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
    participants: participantIds.length,
  };
}
