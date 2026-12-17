import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { trackerStats } from '../lib/tracker';
import { fmtDate, fmtNumber, plural } from '../lib/format';
import { naturalCompare } from '../../shared/sort';
import { Badge, Button, PageHeader, Progress } from '../components/ui';
import { TrackerForm } from '../components/TrackerForm';
import { ProfessionIcon } from '../components/ProfessionIcon';

export function TrackerDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { state, reload } = useApp();
  const notify = useToast();
  const [formOpen, setFormOpen] = useState(false);

  const tracker = state.trackers.find((item) => item.id === id);

  const participants = useMemo(() => {
    if (!tracker) return [];
    const accountMap = new Map(state.accounts.map((account, index) => [account.id, { account, index }]));
    return tracker.participantIds
      .map((characterId) => state.characters.find((character) => character.id === characterId))
      .filter((character): character is NonNullable<typeof character> => Boolean(character))
      .map((character) => {
        const accountInfo = accountMap.get(character.accountId);
        return {
          character,
          accountTitle: accountInfo?.account.title ?? 'Без аккаунта',
          accountRank: accountInfo?.index ?? Number.MAX_SAFE_INTEGER,
        };
      })
      .sort((a, b) => {
        if (a.accountRank !== b.accountRank) return a.accountRank - b.accountRank;
        if (a.accountTitle !== b.accountTitle) {
          return naturalCompare(a.accountTitle, b.accountTitle);
        }
        return naturalCompare(a.character.name, b.character.name);
      });
  }, [tracker, state.characters, state.accounts]);

  const progressMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!tracker) return map;
    for (const item of state.trackerProgress) {
      if (item.trackerId !== tracker.id) continue;
      map.set(`${item.characterId}|${item.taskId}`, item.count);
    }
    return map;
  }, [tracker, state.trackerProgress]);

  if (!tracker) {
    return (
      <div className="card p-8 text-center">
        <div className="mb-2 text-lg font-semibold">Трекер не найден</div>
        <Link className="text-sm text-accent2 hover:underline" to="/trackers">
          Ко всем трекерам
        </Link>
      </div>
    );
  }

  const stats = trackerStats(
    tracker,
    state.trackerProgress,
    participants.map((item) => item.character.id),
  );

  const setProgress = async (characterId: string, taskId: string, count: number) => {
    try {
      await api.setTrackerProgress(tracker.id, characterId, taskId, count);
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить прогресс', 'error');
    }
  };

  const clone = async () => {
    try {
      const result = await api.cloneTracker(tracker.id);
      await reload();
      notify('Трекер скопирован');
      navigate(`/trackers/${result.tracker.id}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось скопировать', 'error');
    }
  };

  const toggleArchive = async () => {
    try {
      await api.updateTracker(tracker.id, { archived: !tracker.archived });
      await reload();
      notify(tracker.archived ? 'Трекер возвращён' : 'Трекер в архиве');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось изменить', 'error');
    }
  };

  const remove = async () => {
    if (!window.confirm(`Удалить трекер «${tracker.title}» со всем прогрессом?`)) return;
    try {
      await api.deleteTracker(tracker.id);
      await reload();
      navigate('/trackers');
      notify('Трекер удалён');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось удалить', 'error');
    }
  };

  return (
    <div>
      <PageHeader
        title={tracker.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span>
              {tracker.startsAt || tracker.endsAt
                ? `${fmtDate(tracker.startsAt)} – ${fmtDate(tracker.endsAt)}`
                : 'без дат'}
            </span>
            {tracker.archived ? <Badge tone="warn">архив</Badge> : null}
          </span>
        }
        actions={
          <>
            <Link className="text-sm text-muted hover:text-main" to="/trackers">
              ❮ Назад
            </Link>
            <Button onClick={() => setFormOpen(true)}>Изменить</Button>
            <Button onClick={clone}>Копия</Button>
            <Button onClick={toggleArchive}>{tracker.archived ? 'Вернуть' : 'В архив'}</Button>
            <Button variant="danger" onClick={remove}>
              Удалить
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <div className="text-xs uppercase tracking-wide text-muted">Общий прогресс</div>
          <div className="mt-2 text-2xl font-semibold">{stats.percent}%</div>
          <Progress className="mt-2" value={stats.percent} />
        </div>
        <div className="card p-4">
          <div className="text-xs uppercase tracking-wide text-muted">Выполнено</div>
          <div className="mt-2 text-2xl font-semibold">
            {fmtNumber(stats.done)} / {fmtNumber(stats.total)}
          </div>
          <div className="mt-2 text-xs text-muted">отмечено целей</div>
        </div>
        <div className="card p-4">
          <div className="text-xs uppercase tracking-wide text-muted">Участники</div>
          <div className="mt-2 text-2xl font-semibold">{participants.length}</div>
          <div className="mt-2 text-xs text-muted">
            {tracker.tasks.length} {plural(tracker.tasks.length, 'цель', 'цели', 'целей')}
          </div>
        </div>
      </div>

      {participants.length === 0 ? (
        <div className="card p-8 text-center text-sm text-muted">
          В трекере нет участников. Открой «Изменить» и выбери персонажей.
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-auto border-collapse">
            <thead>
              <tr>
                <th className="th sticky left-0 z-10 w-32 min-w-[8rem] bg-panel2">Аккаунт</th>
                <th className="th w-36 min-w-[9rem]">Персонаж</th>
                {tracker.tasks.map((task, index) => (
                  <th key={task.id} className="th w-9 min-w-[2.25rem] px-0.5 py-2 text-center">
                    {index + 1}
                  </th>
                ))}
                <th className="th w-20 min-w-[5rem] text-center">Итого</th>
              </tr>
            </thead>
            <tbody>
              {participants.map(({ character, accountTitle }) => {
                let rowDone = 0;
                let rowTotal = 0;
                for (const task of tracker.tasks) {
                  const value = progressMap.get(`${character.id}|${task.id}`) ?? 0;
                  rowDone += Math.min(value, task.target);
                  rowTotal += task.target;
                }
                return (
                  <tr key={character.id} className="hover:bg-panel2/30">
                    <td className="td sticky left-0 z-10 w-32 min-w-[8rem] bg-panel px-2 text-xs text-muted">
                      <div className="truncate">{accountTitle}</div>
                    </td>
                    <td className="td w-36 min-w-[9rem] px-2 font-medium">
                      <div className="flex items-center gap-2">
                        <ProfessionIcon professionName={character.professionName} size={20} />
                        <span className="truncate">{character.name}</span>
                      </div>
                    </td>
                    {tracker.tasks.map((task) => {
                      const value = progressMap.get(`${character.id}|${task.id}`) ?? 0;
                      const done = value >= task.target;
                      return (
                        <td key={task.id} className="td w-9 min-w-[2.25rem] px-0.5 py-1 text-center">
                          <input
                            type="checkbox"
                            className="tracker-goal-checkbox"
                            checked={done}
                            aria-label={`${character.name}, цель ${task.title}`}
                            onChange={() => setProgress(character.id, task.id, done ? 0 : task.target)}
                          />
                        </td>
                      );
                    })}
                    <td className="td px-2 text-center text-xs text-muted">
                      {rowDone}/{rowTotal}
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
        tracker={tracker}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          void reload();
        }}
      />
    </div>
  );
}
