import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { useToast } from '../toast';
import { Badge, Button, PageHeader } from '../components/ui';
import { RaidForm } from '../components/RaidForm';
import { ProfessionIcon } from '../components/ProfessionIcon';
import {
  addMonth,
  GAME_WEEKDAY_LABELS,
  monthGrid,
  monthOfKey,
  monthTitle,
} from '../lib/calendar';
import type { CalendarMonth } from '../lib/calendar';
import {
  formatGameDateTime,
  gameDateKey,
  gameTimeKey,
} from '../../shared/gameTime';
import type { Raid } from '../../shared/types';

function discordLabel(raid: Raid): string {
  if (raid.discordServer && raid.discordChannel) return `${raid.discordServer} ❯ ${raid.discordChannel}`;
  return raid.discordServer || raid.discordChannel || '';
}

export function Raids() {
  const { state, reload } = useApp();
  const notify = useToast();

  const todayKey = gameDateKey();
  const [cursor, setCursor] = useState<CalendarMonth>(() => monthOfKey(todayKey));
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Raid | null>(null);
  const [defaultDate, setDefaultDate] = useState<string | null>(null);

  const characterById = useMemo(
    () => new Map(state.characters.map((character) => [character.id, character])),
    [state.characters],
  );
  const accountById = useMemo(
    () => new Map(state.accounts.map((account) => [account.id, account])),
    [state.accounts],
  );

  const raidsByDay = useMemo(() => {
    const map = new Map<string, Raid[]>();
    for (const raid of state.raids) {
      const key = gameDateKey(new Date(raid.startsAt));
      const list = map.get(key);
      if (list) list.push(raid);
      else map.set(key, [raid]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.startsAt < b.startsAt ? -1 : a.startsAt > b.startsAt ? 1 : 0));
    }
    return map;
  }, [state.raids]);

  const upcoming = useMemo(() => {
    const now = Date.now();
    return state.raids
      .filter((raid) => new Date(raid.startsAt).getTime() >= now)
      .sort((a, b) => (a.startsAt < b.startsAt ? -1 : 1))
      .slice(0, 8);
  }, [state.raids]);

  const cells = useMemo(() => monthGrid(cursor, todayKey), [cursor, todayKey]);

  const activeCharacters = state.characters.filter((character) => !character.archived);

  const openCreate = (date: string | null) => {
    if (activeCharacters.length === 0) {
      notify('Сначала добавьте персонажей', 'error');
      return;
    }
    setEditing(null);
    setDefaultDate(date);
    setFormOpen(true);
  };

  const openEdit = (raid: Raid) => {
    setEditing(raid);
    setDefaultDate(null);
    setFormOpen(true);
  };

  const characterOf = (raid: Raid) => characterById.get(raid.characterId);

  const characterName = (raid: Raid) => characterOf(raid)?.name ?? 'Персонаж удалён';

  const accountTitle = (raid: Raid) => {
    const character = characterById.get(raid.characterId);
    if (!character) return '';
    return accountById.get(character.accountId)?.title ?? '';
  };

  return (
    <div>
      <PageHeader
        title="Заходы"
        subtitle="Календарь по игровому времени: неделя начинается в субботу, время указано по МСК."
        actions={
          <Button variant="primary" onClick={() => openCreate(null)}>
            + Заход
          </Button>
        }
      />

      <section className="card mb-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold">{monthTitle(cursor)}</h2>
            <Badge tone="default">{state.raids.length} всего</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button onClick={() => setCursor(addMonth(cursor, -1))}>❮</Button>
            <Button variant="ghost" onClick={() => setCursor(monthOfKey(gameDateKey()))}>
              Сегодня
            </Button>
            <Button onClick={() => setCursor(addMonth(cursor, 1))}>❯</Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="grid grid-cols-7 border-b border-line bg-panel2/40">
              {GAME_WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="px-2 py-1.5 text-center text-xs font-medium uppercase tracking-wide text-muted"
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7">
              {cells.map((cell) => {
                const raids = raidsByDay.get(cell.key) ?? [];
                return (
                  <div
                    key={cell.key}
                    role="button"
                    tabIndex={0}
                    onClick={() => openCreate(cell.key)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        openCreate(cell.key);
                      }
                    }}
                    title="Добавить заход на этот день"
                    className={`min-h-[104px] cursor-pointer border-b border-r border-line/70 p-1.5 align-top transition last:border-r-0 hover:bg-panel2/30 ${
                      cell.inMonth ? '' : 'bg-panel/40 text-muted/70'
                    } ${cell.isToday ? 'bg-accent/5' : ''}`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span
                        className={`inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-xs ${
                          cell.isToday ? 'bg-accent font-semibold text-black' : 'text-muted'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {raids.length > 0 ? (
                        <span className="text-[10px] text-muted">{raids.length}</span>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      {raids.slice(0, 3).map((raid) => (
                        <button
                          key={raid.id}
                          onClick={(event) => {
                            event.stopPropagation();
                            openEdit(raid);
                          }}
                          title={`${formatGameDateTime(raid.startsAt)} · ${raid.title} · ${characterName(raid)}`}
                          className="block w-full rounded border border-accent2/30 bg-accent2/10 px-1 py-0.5 text-left leading-tight hover:border-accent2"
                        >
                          <span className="block truncate text-[13px]">
                            <span className="font-medium">{gameTimeKey(new Date(raid.startsAt))}</span>{' '}
                            {raid.title}
                          </span>
                          <span className="flex items-center gap-1 truncate text-xs text-muted">
                            <ProfessionIcon
                              professionName={characterOf(raid)?.professionName ?? ''}
                              size={16}
                            />
                            <span className="truncate">{characterName(raid)}</span>
                          </span>
                        </button>
                      ))}
                      {raids.length > 3 ? (
                        <div className="px-1 text-xs text-muted">+{raids.length - 3} ещё</div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Ближайшие заходы</h2>
          <span className="text-xs text-muted">время МСК</span>
        </div>

        {upcoming.length === 0 ? (
          <p className="text-sm text-muted">
            Будущих заходов нет. Нажми на день в календаре или «+ Заход», чтобы добавить.
          </p>
        ) : (
          <ul className="space-y-2">
            {upcoming.map((raid) => {
              const place = discordLabel(raid);
              const account = accountTitle(raid);
              return (
                <li
                  key={raid.id}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-line px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{formatGameDateTime(raid.startsAt)}</span>
                      <Badge tone="info">{raid.title}</Badge>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
                      <span className="inline-flex items-center gap-1">
                        <ProfessionIcon professionName={characterOf(raid)?.professionName ?? ''} size={16} />
                        <span>{characterName(raid)}</span>
                      </span>
                      {account ? <span>· {account}</span> : null}
                      {place ? <span>· {place}</span> : null}
                    </div>
                  </div>
                  <Button variant="ghost" onClick={() => openEdit(raid)}>
                    Изменить
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <RaidForm
        open={formOpen}
        raid={editing}
        defaultDate={defaultDate}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          void reload();
        }}
      />
    </div>
  );
}
