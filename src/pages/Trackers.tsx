import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { trackerStats } from '../lib/tracker';
import { fmtDate } from '../lib/format';
import { Badge, Button, Empty, PageHeader, Progress } from '../components/ui';
import { TrackerForm } from '../components/TrackerForm';
import { naturalCompare } from '../../shared/sort';
import type { Tracker } from '../../shared/types';

export function Trackers() {
  const { state, reload } = useApp();
  const notify = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Tracker | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const rows = state.trackers
    .filter((tracker) => (showArchived ? true : !tracker.archived))
    .sort((a, b) => naturalCompare(a.title, b.title));

  const openCreate = () => {
    if (state.characters.filter((character) => !character.archived).length === 0) {
      notify('Сначала добавьте персонажей', 'error');
      return;
    }
    setEditing(null);
    setFormOpen(true);
  };

  const clone = async (tracker: Tracker) => {
    try {
      await api.cloneTracker(tracker.id);
      await reload();
      notify('Трекер скопирован');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось скопировать', 'error');
    }
  };

  const toggleArchive = async (tracker: Tracker) => {
    try {
      await api.updateTracker(tracker.id, { archived: !tracker.archived });
      await reload();
      notify(tracker.archived ? 'Трекер возвращён' : 'Трекер в архиве');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось изменить', 'error');
    }
  };

  const remove = async (tracker: Tracker) => {
    if (!window.confirm(`Удалить трекер «${tracker.title}» со всем прогрессом?`)) return;
    try {
      await api.deleteTracker(tracker.id);
      await reload();
      notify('Трекер удалён');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось удалить', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title="Трекеры"
        subtitle="Ивенты и недельные цели: матрица «участник × цель»."
        actions={
          <>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) => setShowArchived(event.target.checked)}
              />
              архив
            </label>
            <Button variant="primary" onClick={openCreate}>
              Новый трекер
            </Button>
          </>
        }
      />

      {rows.length === 0 ? (
        <Empty
          title="Трекеров пока нет"
          hint="Создай трекер ивента: укажи количество целей и выбери персонажей, за которыми следишь."
          action={
            <Button variant="primary" onClick={openCreate}>
              Новый трекер
            </Button>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th">Трекер</th>
                <th className="th w-44">Период</th>
                <th className="th w-28 text-center">Целей</th>
                <th className="th w-28 text-center">Участников</th>
                <th className="th w-40">Прогресс</th>
                <th className="th w-52">Действия</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((tracker) => {
                const stats = trackerStats(tracker, state.trackerProgress);
                return (
                  <tr key={tracker.id} className="hover:bg-panel2/40">
                    <td className="td">
                      <div className="flex items-center gap-2">
                        <Link className="font-medium hover:underline" to={`/trackers/${tracker.id}`}>
                          {tracker.title}
                        </Link>
                        {tracker.archived ? <Badge tone="warn">архив</Badge> : null}
                      </div>
                    </td>
                    <td className="td text-xs text-muted">
                      {tracker.startsAt || tracker.endsAt
                        ? `${fmtDate(tracker.startsAt)} – ${fmtDate(tracker.endsAt)}`
                        : 'без дат'}
                    </td>
                    <td className="td text-center">{tracker.tasks.length}</td>
                    <td className="td text-center">{stats.participants}</td>
                    <td className="td">
                      <div className="flex items-center gap-2">
                        <Progress value={stats.percent} />
                        <span className="w-10 shrink-0 text-right text-xs text-muted">{stats.percent}%</span>
                      </div>
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap gap-1">
                        <Link
                          className="rounded-lg px-2 py-1 text-sm text-muted hover:text-main"
                          to={`/trackers/${tracker.id}`}
                        >
                          Открыть
                        </Link>
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setEditing(tracker);
                            setFormOpen(true);
                          }}
                        >
                          Изменить
                        </Button>
                        <Button variant="ghost" onClick={() => clone(tracker)}>
                          Копия
                        </Button>
                        <Button variant="ghost" onClick={() => toggleArchive(tracker)}>
                          {tracker.archived ? 'Вернуть' : 'В архив'}
                        </Button>
                        <Button variant="ghost" className="text-danger" onClick={() => remove(tracker)}>
                          Удалить
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <TrackerForm
        open={formOpen}
        tracker={editing}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          void reload();
        }}
      />
    </div>
  );
}
