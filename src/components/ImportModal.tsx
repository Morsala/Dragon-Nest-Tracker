import { useEffect, useState } from 'react';
import { Badge, Button, Modal, Select } from './ui';
import { ProfessionIcon } from './ProfessionIcon';
import { CHARACTER_CLASSES, professionsOfClass } from '../../shared/classes';
import type {
  ImportApplyItem,
  ImportApplyResult,
  ImportChange,
  ImportResult,
  ImportSkippedRow,
} from '../../shared/types';

type Kind = 'accounts' | 'characters';

interface ImportModalProps {
  open: boolean;
  kind: Kind;
  onClose: () => void;
  onImport: (file: File) => Promise<ImportResult>;
  onApply: (token: string, items: ImportApplyItem[]) => Promise<ImportApplyResult>;
  onApplied?: () => void | Promise<void>;
}

interface ManualSelection {
  className: string;
  professionName: string;
}

const emptySelection: ManualSelection = { className: '', professionName: '' };

const config: Record<
  Kind,
  {
    title: string;
    columns: string;
    hint: string;
  }
> = {
  accounts: {
    title: 'Импорт аккаунтов из Excel',
    columns: 'Логин | Адрес почты | Доп. пароль | Основной пароль',
    hint: 'Файл .xlsx. Первая строка может быть заголовком. Совпавшие аккаунты не добавляются, но их можно обновить выборочно.',
  },
  characters: {
    title: 'Импорт персонажей из Excel',
    columns: 'Аккаунт | Имя | Профессия',
    hint: 'Файл .xlsx. Первая строка может быть заголовком. Класс определяется по профессии из справочника. Совпавшие персонажи не добавляются, но их можно обновить выборочно.',
  },
};

function changeKey(row: number, targetId: string, field: string): string {
  return `${row}\u0000${targetId}\u0000${field}`;
}

function manualKey(row: ImportSkippedRow): string {
  return `${row.row}\u0000${row.targetId ?? ''}`;
}

function isManualProfessionChange(row: ImportSkippedRow, change: ImportChange): boolean {
  return Boolean(row.manualProfession && change.field === 'professionName');
}

function allChangeKeys(result: ImportResult | null): string[] {
  if (!result) return [];
  const keys: string[] = [];
  for (const row of result.skipped) {
    if (!row.targetId || !row.changes) continue;
    for (const change of row.changes) {
      if (isManualProfessionChange(row, change)) continue;
      keys.push(changeKey(row.row, row.targetId, change.field));
    }
  }
  return keys;
}

function collectItems(result: ImportResult, selected: Set<string>): ImportApplyItem[] {
  const grouped = new Map<string, ImportApplyItem>();
  for (const row of result.skipped) {
    if (!row.targetId || !row.changes) continue;
    for (const change of row.changes) {
      if (isManualProfessionChange(row, change)) continue;
      if (!selected.has(changeKey(row.row, row.targetId, change.field))) continue;
      const groupKey = `${row.row}\u0000${row.targetId}`;
      let item = grouped.get(groupKey);
      if (!item) {
        item = { row: row.row, targetId: row.targetId, fields: [] };
        grouped.set(groupKey, item);
      }
      item.fields.push(change.field);
    }
  }
  return [...grouped.values()];
}

function currentPairs(kind: Kind, item: ImportSkippedRow): [string, string][] {
  if (kind === 'accounts') {
    return [
      ['Логин', item.currentTitle ?? '—'],
      ['Почта', item.currentEmail || 'не указана'],
    ];
  }
  return [
    ['Имя', item.currentName ?? '—'],
    ['Профессия', item.currentProfessionName || 'не указана'],
  ];
}

function incomingPairs(kind: Kind, item: ImportSkippedRow): [string, string][] {
  if (kind === 'accounts') {
    return [
      ['Логин', item.login || '—'],
      ['Почта', item.email || 'не указана'],
    ];
  }
  return [
    ['Имя', item.name || '—'],
    ['Профессия', item.professionName || 'не указана'],
  ];
}

function ValueBlock({ title, pairs }: { title: string; pairs: [string, string][] }) {
  return (
    <div className="rounded-md border border-line/60 bg-panel/50 p-2">
      <div className="mb-1 text-[11px] uppercase tracking-wide text-muted">{title}</div>
      {pairs.map(([label, value]) => (
        <div key={label} className="flex gap-2 leading-5">
          <span className="w-20 shrink-0 text-muted">{label}</span>
          <span className="break-all text-main">{value}</span>
        </div>
      ))}
    </div>
  );
}

function ManualProfessionBlock({
  row,
  value,
  onChange,
  onApply,
  applying,
}: {
  row: ImportSkippedRow;
  value: ManualSelection;
  onChange: (next: ManualSelection) => void;
  onApply: () => void;
  applying: boolean;
}) {
  const isCreate = !row.changes?.some((change) => change.field === 'professionName');
  const canApply =
    Boolean(row.targetId) && Boolean(value.className) && Boolean(value.professionName) && !applying;
  return (
    <div className="mt-2 rounded-md border border-accent2/40 bg-panel/40 p-2">
      <div className="mb-1 text-xs font-medium">
        Профессия не найдена в справочнике — выберите класс и профессию вручную
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center">
        <Select
          value={value.className}
          disabled={applying}
          aria-label="Класс персонажа"
          onChange={(event) => {
            const className = event.target.value;
            const professionName = professionsOfClass(className).some(
              (profession) => profession.name === value.professionName,
            )
              ? value.professionName
              : '';
            onChange({ className, professionName });
          }}
        >
          <option value="">Класс…</option>
          {CHARACTER_CLASSES.map((characterClass) => (
            <option key={characterClass.name} value={characterClass.name}>
              {characterClass.name}
            </option>
          ))}
        </Select>
        <div className="relative">
          {value.professionName ? (
            <span className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2">
              <ProfessionIcon professionName={value.professionName} size={22} />
            </span>
          ) : null}
          <Select
            value={value.professionName}
            disabled={applying || !value.className}
            className={value.professionName ? 'pl-10' : ''}
            aria-label="Профессия персонажа"
            onChange={(event) => onChange({ ...value, professionName: event.target.value })}
          >
            <option value="">{value.className ? 'Профессия…' : 'Сначала выберите класс'}</option>
            {professionsOfClass(value.className).map((profession) => (
              <option key={profession.name} value={profession.name}>
                {profession.name}
              </option>
            ))}
          </Select>
        </div>
        <Button variant={isCreate ? 'primary' : 'secondary'} onClick={onApply} disabled={!canApply}>
          {applying ? '…' : isCreate ? 'Импортировать' : 'Назначить'}
        </Button>
      </div>
    </div>
  );
}

export function ImportModal({ open, kind, onClose, onImport, onApply, onApplied }: ImportModalProps) {
  const text = config[kind];
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [manual, setManual] = useState<Record<string, ManualSelection>>({});
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applyMessage, setApplyMessage] = useState<string | null>(null);
  const [applySkipped, setApplySkipped] = useState<{ row: number; reason: string }[]>([]);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setBusy(false);
    setError(null);
    setResult(null);
    setSelected(new Set());
    setManual({});
    setApplying(false);
    setApplyError(null);
    setApplyMessage(null);
    setApplySkipped([]);
  }, [open, kind]);

  const runImport = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    setApplyError(null);
    setApplyMessage(null);
    setApplySkipped([]);
    try {
      const imported = await onImport(file);
      setResult(imported);
      setSelected(new Set());
      setManual({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось импортировать файл');
    } finally {
      setBusy(false);
    }
  };

  const changeKeys = allChangeKeys(result);
  const selectedCount = changeKeys.filter((key) => selected.has(key)).length;
  const changeCount = changeKeys.length;
  const manualCount = result?.skipped.filter((item) => item.manualProfession).length ?? 0;

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const runItems = async (items: ImportApplyItem[], manualMap: Record<string, ManualSelection>) => {
    if (!result?.applyToken || applying || items.length === 0) return;

    setApplying(true);
    setApplyError(null);
    setApplyMessage(null);
    setApplySkipped([]);
    try {
      const applied = await onApply(result.applyToken, items);
      const appliedFields = new Map<string, Set<string>>();
      for (const item of applied.applied) {
        const groupKey = `${item.row}\u0000${item.targetId}`;
        const fields = appliedFields.get(groupKey) ?? new Set<string>();
        for (const field of item.fields) fields.add(field);
        appliedFields.set(groupKey, fields);
      }

      setResult((prev) => {
        if (!prev) return prev;
        const nextSkipped: ImportSkippedRow[] = [];
        for (const row of prev.skipped) {
          if (!row.targetId) {
            nextSkipped.push(row);
            continue;
          }
          const fields = appliedFields.get(`${row.row}\u0000${row.targetId}`);
          if (!fields) {
            nextSkipped.push(row);
            continue;
          }
          // Созданный вручную персонаж больше не числится среди пропущенных.
          if (fields.has('create')) continue;
          if (!row.changes) {
            nextSkipped.push(row);
            continue;
          }
          const changes = row.changes.filter((change) => !fields.has(change.field));
          if (changes.length === 0) continue;
          const updatedRow: ImportSkippedRow = { ...row, changes };
          if (kind === 'accounts') {
            if (fields.has('title') && row.login) updatedRow.currentTitle = row.login;
            if (fields.has('email')) updatedRow.currentEmail = row.email ?? '';
          } else {
            if (fields.has('name') && row.name) updatedRow.currentName = row.name;
            if (fields.has('professionName')) {
              const choice = manualMap[`${row.row}\u0000${row.targetId}`];
              updatedRow.currentProfessionName = choice?.professionName ?? row.professionName ?? '';
              updatedRow.manualProfession = false;
            }
          }
          nextSkipped.push(updatedRow);
        }
        return { ...prev, skipped: nextSkipped };
      });

      setSelected(new Set());
      setManual((prev) => {
        const next = { ...prev };
        for (const item of applied.applied) delete next[`${item.row}\u0000${item.targetId}`];
        return next;
      });
      if (applied.updated > 0) {
        setApplyMessage(`Обновлено записей: ${applied.updated}`);
      }
      setApplySkipped(applied.skipped);
      await onApplied?.();
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : 'Не удалось применить изменения');
    } finally {
      setApplying(false);
    }
  };

  const runApply = () => {
    if (!result?.applyToken || applying) return;
    const items = collectItems(result, selected);
    if (items.length === 0) return;
    void runItems(items, {});
  };

  const applyManualRow = (row: ImportSkippedRow) => {
    if (!row.targetId) return;
    const key = manualKey(row);
    const choice = manual[key] ?? emptySelection;
    if (!choice.className || !choice.professionName) return;

    const existingManual = Boolean(row.changes?.some((change) => change.field === 'professionName'));
    const fields: string[] = [existingManual ? 'professionName' : 'create'];
    for (const change of row.changes ?? []) {
      if (isManualProfessionChange(row, change)) continue;
      if (selected.has(changeKey(row.row, row.targetId, change.field))) fields.push(change.field);
    }
    void runItems(
      [
        {
          row: row.row,
          targetId: row.targetId,
          fields,
          className: choice.className,
          professionName: choice.professionName,
        },
      ],
      { [key]: choice },
    );
  };

  return (
    <Modal
      open={open}
      title={text.title}
      onClose={onClose}
      width="xl"
      footer={
        result ? (
          <>
            {selectedCount > 0 ? (
              <Button variant="primary" onClick={runApply} disabled={applying || !result.applyToken}>
                {applying ? 'Применяем…' : `Применить выбранные (${selectedCount})`}
              </Button>
            ) : null}
            <Button onClick={onClose} disabled={applying}>
              Закрыть
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose} disabled={busy}>
              Отмена
            </Button>
            <Button variant="primary" onClick={runImport} disabled={!file || busy}>
              {busy ? 'Импортируем…' : 'Импортировать'}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-line bg-panel2/50 p-3 text-sm">
            Импортировано: <span className="font-semibold text-accent">{result.imported}</span>
            {result.skipped.length > 0 ? (
              <>
                {' · '}
                <span className="font-semibold text-warn">не импортировано: {result.skipped.length}</span>
              </>
            ) : null}
            {changeCount > 0 ? (
              <>
                {' · '}
                <span className="font-semibold text-accent2">доступно изменений: {changeCount}</span>
              </>
            ) : null}
            {manualCount > 0 ? (
              <>
                {' · '}
                <span className="font-semibold text-accent2">нужен выбор профессии: {manualCount}</span>
              </>
            ) : null}
          </div>

          {applyMessage ? (
            <div className="rounded-lg border border-accent/50 bg-accent/10 px-3 py-2 text-sm text-accent">
              {applyMessage}
            </div>
          ) : null}
          {applyError ? (
            <div className="rounded-lg border border-danger/60 bg-danger/10 px-3 py-2 text-sm text-danger">
              {applyError}
            </div>
          ) : null}
          {applySkipped.length > 0 ? (
            <div className="rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-xs text-warn">
              <div className="mb-1 font-medium">Не удалось применить:</div>
              <ul className="list-inside list-disc space-y-0.5">
                {applySkipped.map((item, index) => (
                  <li key={`${item.row}-${index}`}>
                    Строка {item.row}: {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {changeCount > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={() => setSelected(new Set(changeKeys))} disabled={applying}>
                Выбрать все изменения
              </Button>
              <Button variant="ghost" onClick={() => setSelected(new Set())} disabled={applying}>
                Снять выбор
              </Button>
              <span className="text-xs text-muted">
                Выбрано: {selectedCount} из {changeCount}
              </span>
            </div>
          ) : null}

          {result.skipped.length > 0 ? (
            <div>
              <div className="mb-2 text-sm font-medium">Не импортированные записи</div>
              <div className="space-y-2">
                {result.skipped.map((item, index) => {
                  const mKey = manualKey(item);
                  const choice = manual[mKey] ?? emptySelection;
                  const visibleChanges = (item.changes ?? []).filter(
                    (change) => !isManualProfessionChange(item, change),
                  );
                  return (
                    <div key={`${item.row}-${index}`} className="rounded-lg border border-line bg-panel2/30 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-medium">Строка {item.row}</div>
                        {visibleChanges.length > 0 ? (
                          <Badge tone="warn">можно изменить: {visibleChanges.length}</Badge>
                        ) : item.manualProfession ? (
                          <Badge tone="warn">нужен выбор профессии</Badge>
                        ) : (
                          <Badge>без изменений</Badge>
                        )}
                      </div>
                      {item.targetLabel ? (
                        <div className="mt-0.5 text-xs text-muted">{item.targetLabel}</div>
                      ) : null}
                      {kind === 'characters' ? (
                        <div className="mt-0.5 text-xs text-muted">Аккаунт: {item.account || '—'}</div>
                      ) : null}
                      <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                        <ValueBlock title="Сейчас в системе" pairs={currentPairs(kind, item)} />
                        <ValueBlock title="В файле" pairs={incomingPairs(kind, item)} />
                      </div>
                      <div className="mt-2 text-xs text-warn">{item.reason}</div>

                      {item.manualProfession && item.targetId ? (
                        <ManualProfessionBlock
                          row={item}
                          value={choice}
                          onChange={(next) => setManual((prev) => ({ ...prev, [mKey]: next }))}
                          onApply={() => applyManualRow(item)}
                          applying={applying}
                        />
                      ) : null}

                      {visibleChanges.length > 0 && item.targetId ? (
                        <div className="mt-2 space-y-1">
                          <div className="text-xs font-medium">Что можно изменить</div>
                          {visibleChanges.map((change) => {
                            const key = changeKey(item.row, item.targetId!, change.field);
                            return (
                              <label
                                key={key}
                                className="flex cursor-pointer items-start gap-2 rounded-md border border-line/60 bg-panel/40 px-2 py-1.5 text-xs"
                              >
                                <input
                                  type="checkbox"
                                  className="mt-0.5"
                                  checked={selected.has(key)}
                                  onChange={() => toggle(key)}
                                  disabled={applying}
                                />
                                <span>
                                  <span className="font-medium">{change.label}:</span>{' '}
                                  <span className="text-muted">{change.current}</span>
                                  {' ❯ '}
                                  <span className="text-main">{change.incoming}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : result.imported > 0 ? (
            <p className="text-sm text-muted">Все строки файла импортированы.</p>
          ) : applyMessage ? (
            <p className="text-sm text-muted">Все выбранные изменения применены, других отличий в файле нет.</p>
          ) : (
            <p className="text-sm text-muted">
              Новых записей нет: строки файла совпадают с текущими данными или файл пуст.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted">{text.hint}</p>
          <div className="rounded-lg border border-line bg-panel2/40 px-3 py-2 text-sm">
            <span className="text-xs uppercase tracking-wide text-muted">Столбцы файла</span>
            <div className="mt-1 font-medium">{text.columns}</div>
          </div>
          <label className="block">
            <span className="label">Файл Excel (.xlsx)</span>
            <input
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="block w-full cursor-pointer rounded-lg border border-line bg-panel2 px-3 py-2 text-sm text-main file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-panel file:px-3 file:py-1.5 file:text-sm file:text-main hover:border-muted"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setError(null);
              }}
              disabled={busy}
            />
          </label>
          {file ? (
            <p className="text-xs text-muted">
              Выбран файл: <span className="text-main">{file.name}</span> (
              {Math.max(1, Math.round(file.size / 1024))} КБ)
            </p>
          ) : null}
          {error ? (
            <div className="rounded-lg border border-danger/60 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
