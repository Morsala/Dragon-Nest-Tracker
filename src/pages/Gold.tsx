import { Fragment, useEffect, useMemo, useState } from 'react';
import type { GoldStats, GoldRow } from '../../shared/types';
import { entryStage, MAX_STAGES, normalizeStages, resolveStage } from '../../shared/gold';
import { currentPeriodKey, periodLabel, shiftPeriod, WEEK_RULE_LABEL } from '../../shared/period';
import { api } from '../api/client';
import type { WeekResponse } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { Badge, Button, Empty, Field, Input, Modal, PageHeader, Progress } from '../components/ui';
import { IconSelect } from '../components/IconSelect';
import { ProfessionIcon } from '../components/ProfessionIcon';
import { naturalCompare } from '../../shared/sort';
import { fmtGold, plural } from '../lib/format';

type Tab = 'week' | 'history' | 'stats';

interface DisplayRow {
  rowId: string;
  accountId: string;
  characterName: string;
  professionName: string;
  accountTitle: string;
  sourceName: string;
  amount: number;
  stages: number;
  stage: number;
  done: boolean;
  archived: boolean;
}

interface AccountGroup {
  accountId: string;
  accountTitle: string;
  rows: DisplayRow[];
}

const tabs: { id: Tab; label: string }[] = [
  { id: 'week', label: 'Неделя' },
  { id: 'history', label: 'История' },
  { id: 'stats', label: 'Статистика' },
];

export function Gold() {
  const { state, reload } = useApp();
  const notify = useToast();

  const [tab, setTab] = useState<Tab>('week');
  const [periodKey, setPeriodKey] = useState(currentPeriodKey());
  const [week, setWeek] = useState<WeekResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);

  const [history, setHistory] = useState<Awaited<ReturnType<typeof api.goldHistory>>['weeks'] | null>(null);
  const [stats, setStats] = useState<GoldStats | null>(null);

  const [rowModal, setRowModal] = useState(false);
  const [editingRow, setEditingRow] = useState<GoldRow | null>(null);
  const [rowForm, setRowForm] = useState({
    characterId: '',
    sourceName: '',
    amount: '',
    stagesEnabled: false,
    stages: '2',
  });
  const [saving, setSaving] = useState(false);

  const [dragAccountId, setDragAccountId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const [reordering, setReordering] = useState(false);

  const activeCharacters = useMemo(
    () => state.characters.filter((character) => !character.archived),
    [state.characters],
  );

  // Порядок аккаунтов в таблице золота — только из accountOrder (ручное
  // перетаскивание). state.accounts отсортирован по алфавиту для остальных
  // списков и подсказок.
  const accountOrder = useMemo(() => {
    const ids = state.accountOrder.filter((id) =>
      state.accounts.some((account) => account.id === id),
    );
    const seen = new Set(ids);
    for (const account of state.accounts) {
      if (!seen.has(account.id)) ids.push(account.id);
    }
    return ids;
  }, [state.accountOrder, state.accounts]);

  const characterGroups = useMemo(
    () =>
      state.accounts
        .map((account) => ({
          label: account.title,
          options: activeCharacters
            .filter((character) => character.accountId === account.id)
            .map((character) => ({
              value: character.id,
              label: character.name,
              professionName: character.professionName,
            })),
        }))
        .filter((group) => group.options.length > 0),
    [state.accounts, activeCharacters],
  );

  const loadWeek = async (key: string, options?: { silent?: boolean }) => {
    const silent = options?.silent ?? false;
    // Тихая перезагрузка не размонтирует таблицу: иначе страница теряет
    // высоту и браузер сбрасывает прокрутку наверх.
    if (!silent) setLoading(true);
    try {
      const data = await api.goldWeek(key);
      setWeek(data);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось загрузить неделю', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'week') void loadWeek(periodKey);
  }, [periodKey, tab]);

  useEffect(() => {
    if (tab === 'history' && history === null) {
      api
        .goldHistory()
        .then((data) => setHistory(data.weeks))
        .catch((error: unknown) =>
          notify(error instanceof Error ? error.message : 'Не удалось загрузить историю', 'error'),
        );
    }
    if (tab === 'stats' && stats === null) {
      api
        .goldStats()
        .then((data) => setStats(data.stats))
        .catch((error: unknown) =>
          notify(error instanceof Error ? error.message : 'Не удалось загрузить статистику', 'error'),
        );
    }
  }, [tab, history, stats, notify]);

  const display = useMemo<DisplayRow[]>(() => {
    if (!week) return [];
    const characterMap = new Map(state.characters.map((character) => [character.id, character]));
    const accountMap = new Map(state.accounts.map((account) => [account.id, account]));
    const accountRank = new Map(accountOrder.map((id, index) => [id, index]));
    const rowMap = new Map(state.goldRows.map((row) => [row.id, row]));
    const entries = week.entries;
    const result: DisplayRow[] = [];

    const resolveAccount = (characterId: string): { accountId: string; accountTitle: string } => {
      const character = characterMap.get(characterId);
      const account = character ? accountMap.get(character.accountId) : undefined;
      return account
        ? { accountId: account.id, accountTitle: account.title }
        : { accountId: '', accountTitle: 'Без аккаунта' };
    };

    if (week.editable) {
      const entryMap = new Map(entries.map((entry) => [entry.rowId, entry]));
      for (const row of state.goldRows) {
        if (row.archived) continue;
        const character = characterMap.get(row.characterId);
        if (!character) continue;
        const entry = entryMap.get(row.id);
        const progress = entry ? entryStage(entry) : resolveStage(normalizeStages(row.stages), 0);
        const account = resolveAccount(character.id);
        result.push({
          rowId: row.id,
          accountId: account.accountId,
          characterName: character.name,
          professionName: character.professionName,
          accountTitle: account.accountTitle,
          sourceName: row.sourceName,
          amount: entry?.amount ?? row.amount,
          stages: progress.stages,
          stage: progress.stage,
          done: entry?.done ?? false,
          archived: false,
        });
      }
      // Архивные строки, которые уже отмечены на этой неделе, показываем,
      // чтобы итог недели сходился с таблицей.
      for (const entry of entries) {
        const row = rowMap.get(entry.rowId);
        if (row && !row.archived) continue;
        if (!row && !entry.done) continue;
        const progress = entryStage(entry);
        const account = resolveAccount(entry.characterId);
        result.push({
          rowId: entry.rowId,
          accountId: account.accountId,
          characterName: entry.characterName,
          professionName: characterMap.get(entry.characterId)?.professionName ?? '',
          accountTitle: account.accountTitle,
          sourceName: entry.sourceName,
          amount: entry.amount,
          stages: progress.stages,
          stage: progress.stage,
          done: entry.done,
          archived: true,
        });
      }
    } else {
      for (const entry of entries) {
        const progress = entryStage(entry);
        const account = resolveAccount(entry.characterId);
        result.push({
          rowId: entry.rowId,
          accountId: account.accountId,
          characterName: entry.characterName,
          professionName: characterMap.get(entry.characterId)?.professionName ?? '',
          accountTitle: account.accountTitle,
          sourceName: entry.sourceName,
          amount: entry.amount,
          stages: progress.stages,
          stage: progress.stage,
          done: entry.done,
          archived: true,
        });
      }
    }

    // Порядок аккаунтов — как перетащил пользователь; внутри аккаунта:
    // золото по убыванию, затем источник по алфавиту, затем персонаж.
    return result.sort((a, b) => {
      const rankA = accountRank.get(a.accountId) ?? Number.MAX_SAFE_INTEGER;
      const rankB = accountRank.get(b.accountId) ?? Number.MAX_SAFE_INTEGER;
      if (rankA !== rankB) return rankA - rankB;
      if (a.accountId !== b.accountId) return naturalCompare(a.accountTitle, b.accountTitle);
      if (a.amount !== b.amount) return b.amount - a.amount;
      const source = naturalCompare(a.sourceName, b.sourceName);
      if (source !== 0) return source;
      return naturalCompare(a.characterName, b.characterName);
    });
  }, [week, state.accounts, state.characters, state.goldRows, accountOrder]);

  const groups = useMemo<AccountGroup[]>(() => {
    const map = new Map<string, AccountGroup>();
    for (const row of display) {
      const group = map.get(row.accountId);
      if (group) group.rows.push(row);
      else map.set(row.accountId, { accountId: row.accountId, accountTitle: row.accountTitle, rows: [row] });
    }
    return [...map.values()];
  }, [display]);

  const moveAccount = async (sourceId: string, targetId: string, after: boolean) => {
    if (!sourceId || !targetId || sourceId === targetId || reordering) return;
    const ids = accountOrder.filter((id) => id !== sourceId);
    const targetIndex = ids.indexOf(targetId);
    if (targetIndex < 0) return;
    ids.splice(after ? targetIndex + 1 : targetIndex, 0, sourceId);
    setReordering(true);
    try {
      await api.reorderAccounts(ids);
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось изменить порядок аккаунтов', 'error');
    } finally {
      setReordering(false);
      setDragAccountId(null);
      setDropTarget(null);
    }
  };

  const openAdd = () => {
    if (activeCharacters.length === 0) {
      notify('Сначала добавьте персонажа', 'error');
      return;
    }
    setEditingRow(null);
    setRowForm({
      characterId: activeCharacters[0].id,
      sourceName: '',
      amount: '',
      stagesEnabled: false,
      stages: '2',
    });
    setRowModal(true);
  };

  const openEdit = (row: DisplayRow) => {
    const source = state.goldRows.find((item) => item.id === row.rowId);
    if (!source) return;
    const stages = normalizeStages(source.stages);
    setEditingRow(source);
    setRowForm({
      characterId: source.characterId,
      sourceName: source.sourceName,
      amount: String(source.amount),
      stagesEnabled: stages > 1,
      stages: stages > 1 ? String(stages) : '2',
    });
    setRowModal(true);
  };

  const submitRow = async () => {
    if (!rowForm.sourceName.trim()) {
      notify('Укажите источник', 'error');
      return;
    }
    let stages = 1;
    if (rowForm.stagesEnabled) {
      const parsed = Number(rowForm.stages);
      if (!Number.isInteger(parsed) || parsed < 2 || parsed > MAX_STAGES) {
        notify(`Количество этапов — целое число от 2 до ${MAX_STAGES}`, 'error');
        return;
      }
      stages = parsed;
    }
    const payload = {
      characterId: rowForm.characterId,
      sourceName: rowForm.sourceName.trim(),
      amount: Number(rowForm.amount) || 0,
      stages,
    };
    setSaving(true);
    try {
      if (editingRow) await api.updateGoldRow(editingRow.id, payload);
      else await api.createGoldRow(payload);
      setRowModal(false);
      await reload();
      await loadWeek(periodKey, { silent: true });
      setHistory(null);
      setStats(null);
      notify(editingRow ? 'Строка обновлена' : 'Строка добавлена');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить строку', 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeRow = async (row: DisplayRow) => {
    if (!window.confirm(`Удалить строку «${row.characterName} — ${row.sourceName}»?`)) return;
    try {
      const result = await api.deleteGoldRow(row.rowId);
      await reload();
      await loadWeek(periodKey, { silent: true });
      setHistory(null);
      setStats(null);
      notify(result.archived ? 'Строка ушла в архив: по ней есть история' : 'Строка удалена');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось удалить строку', 'error');
    }
  };

  const toggle = async (row: DisplayRow) => {
    if (row.archived || !week?.editable) return;
    setPending(row.rowId);
    try {
      await api.toggleGold(periodKey, row.rowId);
      await loadWeek(periodKey, { silent: true });
      setHistory(null);
      setStats(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось поставить отметку', 'error');
    } finally {
      setPending(null);
    }
  };

  const setStage = async (row: DisplayRow, stage: number) => {
    if (row.archived || !week?.editable) return;
    const bounded = Math.min(row.stages, Math.max(0, stage));
    if (bounded === row.stage) return;
    setPending(row.rowId);
    try {
      await api.setGoldStage(periodKey, row.rowId, bounded);
      await loadWeek(periodKey, { silent: true });
      setHistory(null);
      setStats(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить этап', 'error');
    } finally {
      setPending(null);
    }
  };

  const isCurrent = week?.editable ?? false;
  const summary = week?.summary;

  return (
    <div>
      <PageHeader
        title="Золото"
        subtitle={`Строки «персонаж + источник + сумма». Старт недели: ${WEEK_RULE_LABEL}.`}
        actions={
          tab === 'week' ? (
            <Button variant="primary" onClick={openAdd}>
              Добавить строку
            </Button>
          ) : null
        }
      />

      <div className="mb-4 inline-flex rounded-lg border border-line bg-panel p-1">
        {tabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-md px-3 py-1.5 text-sm transition ${
              tab === item.id ? 'bg-panel2 text-main' : 'text-muted hover:text-main'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'week' ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setPeriodKey(shiftPeriod(periodKey, -1))}>❮</Button>
              <div className="text-center text-sm">
                <div className="font-medium">{periodLabel(periodKey)}</div>
                <div className="text-xs text-muted">
                  {isCurrent ? 'текущая неделя' : 'только просмотр'}
                  <span className="hidden sm:inline"> · старт сб, 09:00 МСК</span>
                </div>
              </div>
              <Button onClick={() => setPeriodKey(shiftPeriod(periodKey, 1))}>❯</Button>
              {!isCurrent ? (
                <Button variant="ghost" onClick={() => setPeriodKey(currentPeriodKey())}>
                  К текущей
                </Button>
              ) : null}
            </div>
            {isCurrent ? (
              <Badge tone="ok">отметки открыты</Badge>
            ) : (
              <Badge tone="warn">история · только чтение</Badge>
            )}
          </div>

          {loading ? (
            <div className="card px-4 py-10 text-center text-sm text-muted">Загружаем неделю…</div>
          ) : display.length === 0 ? (
            <Empty
              title={isCurrent ? 'В этой неделе пока пусто' : 'За эту неделю данных нет'}
              hint={
                isCurrent
                  ? 'Добавь строку: персонаж, источник и сумму золота. Отметки появятся здесь.'
                  : 'Неделя не сохранилась в истории.'
              }
              action={
                isCurrent ? (
                  <Button variant="primary" onClick={openAdd}>
                    Добавить строку
                  </Button>
                ) : null
              }
            />
          ) : (
            <div className="table-wrap">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className="th w-8" aria-label="Порядок аккаунтов" />
                    <th className="th">Персонаж</th>
                    <th className="th">Источник</th>
                    <th className="th w-44 whitespace-nowrap text-center">Золото</th>
                    <th className="th w-44 whitespace-nowrap pl-8 text-center">Выполнено</th>
                    <th className="th w-32" />
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group) => {
                    const isDropTarget = dropTarget?.id === group.accountId;
                    return (
                      <Fragment key={group.accountId || 'no-account'}>
                        <tr
                          className={`bg-panel2/50 ${dragAccountId === group.accountId ? 'opacity-60' : ''}`}
                          style={
                            isDropTarget
                              ? {
                                  boxShadow: dropTarget.after
                                    ? 'inset 0 -2px 0 0 rgb(var(--accent2))'
                                    : 'inset 0 2px 0 0 rgb(var(--accent2))',
                                }
                              : undefined
                          }
                          onDragOver={(event) => {
                            if (!group.accountId || !dragAccountId || group.accountId === dragAccountId) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                            const rect = event.currentTarget.getBoundingClientRect();
                            const after = event.clientY > rect.top + rect.height / 2;
                            setDropTarget((prev) =>
                              prev?.id === group.accountId && prev.after === after
                                ? prev
                                : { id: group.accountId, after },
                            );
                          }}
                          onDrop={(event) => {
                            if (!group.accountId || !dragAccountId) return;
                            event.preventDefault();
                            const rect = event.currentTarget.getBoundingClientRect();
                            const after = event.clientY > rect.top + rect.height / 2;
                            void moveAccount(dragAccountId, group.accountId, after);
                          }}
                        >
                          <td className="td" colSpan={6}>
                            <div className="flex items-center gap-2">
                              {group.accountId ? (
                                <span
                                  draggable={!reordering}
                                  aria-label={`Переместить аккаунт ${group.accountTitle}`}
                                  title="Перетащите, чтобы изменить порядок аккаунтов"
                                  className={`inline-flex select-none items-center rounded px-1 py-0.5 text-muted hover:bg-panel2 hover:text-main ${
                                    reordering ? 'cursor-wait opacity-50' : 'cursor-grab active:cursor-grabbing'
                                  }`}
                                  onDragStart={(event) => {
                                    event.dataTransfer.effectAllowed = 'move';
                                    event.dataTransfer.setData('text/plain', group.accountId);
                                    setDragAccountId(group.accountId);
                                    setDropTarget(null);
                                  }}
                                  onDragEnd={() => {
                                    setDragAccountId(null);
                                    setDropTarget(null);
                                  }}
                                >
                                  <svg viewBox="0 0 10 16" className="h-4 w-3 fill-current" aria-hidden="true">
                                    {[3, 8, 13].map((y) => (
                                      <g key={y}>
                                        <circle cx="2" cy={y} r="1.15" />
                                        <circle cx="8" cy={y} r="1.15" />
                                      </g>
                                    ))}
                                  </svg>
                                </span>
                              ) : (
                                <span className="w-5" />
                              )}
                              <span className="text-xs font-semibold tracking-wide text-muted">
                                {group.accountTitle}
                              </span>
                            </div>
                          </td>
                        </tr>
                        {group.rows.map((row) => (
                          <tr key={row.rowId} className="hover:bg-panel2/30">
                            <td className="td" />
                            <td className="td">
                              <div className="flex items-center gap-2">
                                <ProfessionIcon professionName={row.professionName} size={20} />
                                <span>{row.characterName}</span>
                                {row.archived ? <Badge tone="warn">архив</Badge> : null}
                              </div>
                            </td>
                            <td className="td text-muted">{row.sourceName}</td>
                            <td className="td whitespace-nowrap text-center font-mono">{fmtGold(row.amount)}</td>
                            <td className="td pl-8 text-center">
                              {row.stages > 1 ? (
                                <div className="flex items-center justify-center gap-1">
                                  {week?.editable && !row.archived ? (
                                    <>
                                      <button
                                        type="button"
                                        aria-label="Этап назад"
                                        title="Этап назад"
                                        className="h-7 w-7 rounded border border-line text-sm text-muted hover:text-main disabled:opacity-40"
                                        disabled={pending === row.rowId || row.stage <= 0}
                                        onClick={() => void setStage(row, row.stage - 1)}
                                      >
                                        ❮
                                      </button>
                                      <span
                                        className={`w-24 whitespace-nowrap text-center font-mono text-sm ${
                                          row.done ? 'font-semibold text-accent' : ''
                                        }`}
                                        title={
                                          row.done
                                            ? 'Все этапы пройдены — золото начислено'
                                            : 'Пройдено этапов из нужного количества'
                                        }
                                      >
                                        {row.stage} из {row.stages}
                                        {row.done ? ' ✓' : ''}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label="Этап вперёд"
                                        title="Этап вперёд"
                                        className="h-7 w-7 rounded border border-line text-sm text-muted hover:text-main disabled:opacity-40"
                                        disabled={pending === row.rowId || row.stage >= row.stages}
                                        onClick={() => void setStage(row, row.stage + 1)}
                                      >
                                        ❯
                                      </button>
                                    </>
                                  ) : (
                                    <span
                                      className={`whitespace-nowrap font-mono text-sm ${
                                        row.done ? 'text-accent' : 'text-muted'
                                      }`}
                                    >
                                      {row.stage} из {row.stages}
                                      {row.done ? ' ✓' : ''}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={row.done}
                                  disabled={row.archived || !week?.editable || pending === row.rowId}
                                  onChange={() => toggle(row)}
                                />
                              )}
                            </td>
                            <td className="td text-right">
                              {week?.editable && !row.archived ? (
                                <div className="flex justify-end gap-1">
                                  <Button variant="ghost" onClick={() => openEdit(row)}>
                                    Изменить
                                  </Button>
                                  <Button variant="ghost" className="text-danger" onClick={() => removeRow(row)}>
                                    Удалить
                                  </Button>
                                </div>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </Fragment>
                    );
                  })}
                </tbody>
                {summary ? (
                  <tfoot>
                    <tr className="bg-panel2/70">
                      <td className="td" />
                      <td className="td text-sm font-semibold" colSpan={2}>
                        Итого за неделю
                      </td>
                      <td className="td whitespace-nowrap text-center text-sm font-semibold">
                        {fmtGold(summary.gold)} из {fmtGold(summary.maxGold)}
                      </td>
                      <td className="td whitespace-nowrap pl-8 text-center text-sm font-semibold">
                        {summary.done} из {summary.total}
                      </td>
                      <td className="td" />
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          )}

          {summary && summary.total > 0 ? (
            <div className="mt-3">
              <Progress value={Math.round((summary.done / summary.total) * 100)} />
              <div className="mt-1 text-xs text-muted">
                Выполнено {summary.done} из {summary.total}{' '}
                {plural(summary.total, 'источника', 'источников', 'источников')} ·{' '}
                {Math.round((summary.done / summary.total) * 100)}%
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {tab === 'history' ? (
        <div className="table-wrap">
          {history === null ? (
            <div className="px-4 py-10 text-center text-sm text-muted">Загружаем историю…</div>
          ) : history.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-muted">История пока пуста.</div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className="th">Неделя</th>
                  <th className="th text-right">Золото</th>
                  <th className="th text-center">Выполнено</th>
                  <th className="th w-40 text-right">Действия</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.periodKey} className="hover:bg-panel2/40">
                    <td className="td">
                      <div className="flex items-center gap-2">
                        {periodLabel(item.periodKey)}
                        {item.isCurrent ? <Badge tone="ok">текущая</Badge> : null}
                      </div>
                    </td>
                    <td className="td text-right font-mono">{fmtGold(item.gold)}</td>
                    <td className="td text-center text-muted">
                      {item.done} из {item.total}
                    </td>
                    <td className="td text-right">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setPeriodKey(item.periodKey);
                          setTab('week');
                        }}
                      >
                        Открыть
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}

      {tab === 'stats' ? (
        stats === null ? (
          <div className="card px-4 py-10 text-center text-sm text-muted">Считаем статистику…</div>
        ) : stats.totalDone === 0 ? (
          <Empty title="Статистики пока нет" hint="Отметь первые выполненные источники — цифры появятся здесь." />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="card p-4">
                <div className="text-xs uppercase tracking-wide text-muted">Всего золота</div>
                <div className="mt-2 text-2xl font-semibold">{fmtGold(stats.totalGold)}</div>
              </div>
              <div className="card p-4">
                <div className="text-xs uppercase tracking-wide text-muted">Выполнений</div>
                <div className="mt-2 text-2xl font-semibold">{stats.totalDone}</div>
              </div>
              <div className="card p-4">
                <div className="text-xs uppercase tracking-wide text-muted">Недель отслежено</div>
                <div className="mt-2 text-2xl font-semibold">{stats.weeks}</div>
              </div>
              <div className="card p-4">
                <div className="text-xs uppercase tracking-wide text-muted">В среднем за неделю</div>
                <div className="mt-2 text-2xl font-semibold">{fmtGold(stats.avgPerWeek)}</div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="card p-4">
                <h2 className="mb-3 text-sm font-semibold">Топ источников</h2>
                <ul className="space-y-2">
                  {stats.topSources.map((source) => (
                    <li key={source.key} className="flex items-center justify-between text-sm">
                      <span className="truncate">{source.key}</span>
                      <span className="ml-3 shrink-0 font-mono text-muted">
                        {fmtGold(source.gold)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="card p-4">
                <h2 className="mb-3 text-sm font-semibold">Топ персонажей</h2>
                <ul className="space-y-2">
                  {stats.topCharacters.map((character) => (
                    <li key={character.key} className="flex items-center justify-between text-sm">
                      <span className="flex min-w-0 items-center gap-2 truncate">
                        <ProfessionIcon
                          professionName={
                            state.characters.find((item) => item.name === character.key)?.professionName ?? ''
                          }
                          size={20}
                        />
                        <span className="truncate">{character.key}</span>
                      </span>
                      <span className="ml-3 shrink-0 font-mono text-muted">
                        {fmtGold(character.gold)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )
      ) : null}

      <Modal
        open={rowModal}
        title={editingRow ? 'Редактировать строку' : 'Новая строка'}
        onClose={() => setRowModal(false)}
        footer={
          <>
            <Button onClick={() => setRowModal(false)}>Отмена</Button>
            <Button variant="primary" onClick={submitRow} disabled={saving}>
              Сохранить
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Персонаж">
            <IconSelect
              value={rowForm.characterId}
              ariaLabel="Персонаж"
              onChange={(characterId) => setRowForm({ ...rowForm, characterId })}
              groups={characterGroups}
            />
          </Field>
          <Field label="Источник" hint="Начните вводить — подскажем ранее использованные названия.">
            <Input
              list="source-name-options"
              value={rowForm.sourceName}
              onChange={(event) => setRowForm({ ...rowForm, sourceName: event.target.value })}
              placeholder="Ковчег"
            />
            <datalist id="source-name-options">
              {state.sourceNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
          <Field label="Золото за выполнение">
            <Input
              type="number"
              min={0}
              step={1000}
              value={rowForm.amount}
              onChange={(event) => setRowForm({ ...rowForm, amount: event.target.value })}
              placeholder="30000"
            />
          </Field>
          <div className="rounded-lg border border-line bg-panel2/40 px-3 py-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={rowForm.stagesEnabled}
                onChange={(event) => {
                  const enabled = event.target.checked;
                  setRowForm({
                    ...rowForm,
                    stagesEnabled: enabled,
                    stages: enabled && (!rowForm.stages || rowForm.stages === '1') ? '2' : rowForm.stages,
                  });
                }}
              />
              Добавить количество этапов
            </label>
            {rowForm.stagesEnabled ? (
              <div className="mt-2 space-y-1">
                <Input
                  type="number"
                  min={2}
                  max={MAX_STAGES}
                  step={1}
                  value={rowForm.stages}
                  onChange={(event) => setRowForm({ ...rowForm, stages: event.target.value })}
                  placeholder="4"
                  aria-label="Количество этапов"
                />
                <p className="text-xs text-muted">
                  В таблице вместо галочки появится счётчик этапов (например, «0 из 4»). Золото начислится,
                  когда пройдены все этапы.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </Modal>
    </div>
  );
}
