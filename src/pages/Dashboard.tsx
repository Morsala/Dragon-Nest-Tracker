import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { currentPeriodKey, periodLabel } from '../../shared/period';
import { api } from '../api/client';
import type { WeekResponse } from '../api/client';
import { useApp } from '../store';
import { Badge, PageHeader, Progress } from '../components/ui';
import { fmtNumber, plural } from '../lib/format';
import { trackerStats } from '../lib/tracker';

export function Dashboard() {
  const { state } = useApp();
  const [week, setWeek] = useState<WeekResponse | null>(null);

  useEffect(() => {
    api
      .goldWeek(currentPeriodKey())
      .then(setWeek)
      .catch(() => undefined);
  }, []);

  const activeTrackers = state.trackers.filter((tracker) => !tracker.archived);
  const activeCharacters = state.characters.filter((character) => !character.archived);
  const summary = week?.summary;
  const percent = summary && summary.total > 0 ? Math.round((summary.done / summary.total) * 100) : 0;

  const cards = [
    {
      label: 'Золото за неделю',
      value: summary ? `${fmtNumber(summary.gold)} из ${fmtNumber(summary.maxGold)}` : '—',
      hint: `золота · ${periodLabel(currentPeriodKey())}`,
    },
    {
      label: 'Источников закрыто',
      value: summary ? `${summary.done} из ${summary.total}` : '—',
      hint: `${percent}% недели`,
    },
    {
      label: 'Персонажи',
      value: String(activeCharacters.length),
      hint: `${state.accounts.length} ${plural(state.accounts.length, 'аккаунт', 'аккаунта', 'аккаунтов')}`,
    },
    {
      label: 'Активные трекеры',
      value: String(activeTrackers.length),
      hint: 'ивенты и недельные цели',
    },
  ];

  return (
    <div>
      <PageHeader title="Дашборд" subtitle={periodLabel(currentPeriodKey())} />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="card p-4">
            <div className="text-xs uppercase tracking-wide text-muted">{card.label}</div>
            <div className="mt-2 text-2xl font-semibold">{card.value}</div>
            <div className="mt-1 text-xs text-muted">{card.hint}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Неделя золота</h2>
            <Link className="text-xs text-accent2 hover:underline" to="/gold">
              Открыть
            </Link>
          </div>
          {summary && summary.total > 0 ? (
            <div className="space-y-3">
              <Progress value={percent} />
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted">
                  {summary.done} из {summary.total} источников
                </span>
                <span className="font-medium">
                  {fmtNumber(summary.gold)} из {fmtNumber(summary.maxGold)} золота
                </span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">
              На этой неделе пока нет строк. Добавь источники на странице «Золото».
            </p>
          )}
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Трекеры</h2>
            <Link className="text-xs text-accent2 hover:underline" to="/trackers">
              Все трекеры
            </Link>
          </div>
          {activeTrackers.length === 0 ? (
            <p className="text-sm text-muted">Активных трекеров нет.</p>
          ) : (
            <ul className="space-y-3">
              {activeTrackers.slice(0, 4).map((tracker) => {
                const stats = trackerStats(tracker, state.trackerProgress);
                return (
                  <li key={tracker.id}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <Link className="truncate hover:underline" to={`/trackers/${tracker.id}`}>
                        {tracker.title}
                      </Link>
                      <span className="shrink-0 text-xs text-muted">{stats.percent}%</span>
                    </div>
                    <Progress value={stats.percent} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="card mt-4 p-4">
        <h2 className="mb-3 text-sm font-semibold">Быстрые действия</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link className="rounded-lg border border-line bg-panel2 px-3 py-1.5 hover:border-muted" to="/accounts">
            Добавить аккаунт
          </Link>
          <Link className="rounded-lg border border-line bg-panel2 px-3 py-1.5 hover:border-muted" to="/characters">
            Добавить персонажа
          </Link>
          <Link className="rounded-lg border border-line bg-panel2 px-3 py-1.5 hover:border-muted" to="/gold">
            Заполнить золото
          </Link>
          <Link className="rounded-lg border border-line bg-panel2 px-3 py-1.5 hover:border-muted" to="/raids">
            Календарь заходов
          </Link>
          <Link className="rounded-lg border border-line bg-panel2 px-3 py-1.5 hover:border-muted" to="/trackers">
            Создать трекер
          </Link>
        </div>
      </section>

      <div className="mt-4 flex items-center gap-2 text-xs text-muted">
        <Badge tone="info">локально</Badge>
        Данные хранятся только на этом компьютере в каталоге <code>data/</code>.
      </div>
    </div>
  );
}
