import { useEffect, useState } from 'react';
import { APP_VERSION, CHANGELOG } from '../../shared/changelog';
import type { VersionInfo } from '../../shared/types';
import { api } from '../api/client';
import { useToast } from '../toast';
import { Badge, Button, PageHeader } from '../components/ui';
import { fmtDate, fmtDateTime } from '../lib/format';

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function VersionHistory() {
  const notify = useToast();
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    try {
      setInfo(await api.versions());
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось загрузить историю версий', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createBackup = async () => {
    setCreating(true);
    try {
      const result = await api.createBackup();
      setInfo((prev) => (prev ? { ...prev, backups: result.backups } : prev));
      notify('Резервная копия создана');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось создать копию', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="История версий"
        subtitle="Что изменилось в приложении и как сохраняются данные при обновлениях."
        actions={<Badge tone="ok">версия {APP_VERSION}</Badge>}
      />

      <div className="space-y-4">
        <section className="card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Сохранность данных</h2>
              <p className="mt-1 max-w-2xl text-xs text-muted">
                Данные лежат в <code className="rounded bg-panel2 px-1">data/db.json</code>, ключ паролей —
                в <code className="rounded bg-panel2 px-1">.secrets/key</code>. Пересборка и обновление
                версии не удаляют эти каталоги. Перед миграцией, восстановлением из копии и при первом
                запуске за день приложение само создаёт резервную копию.
              </p>
            </div>
            <Button variant="primary" onClick={createBackup} disabled={creating || loading}>
              {creating ? 'Создаём…' : 'Создать копию сейчас'}
            </Button>
          </div>

          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-line bg-panel2/40 p-2">
              <div className="text-muted">Версия приложения</div>
              <div className="font-medium">{APP_VERSION}</div>
            </div>
            <div className="rounded-lg border border-line bg-panel2/40 p-2">
              <div className="text-muted">Версия схемы данных</div>
              <div className="font-medium">{info ? info.schemaVersion : '…'}</div>
            </div>
            <div className="rounded-lg border border-line bg-panel2/40 p-2">
              <div className="text-muted">Файл данных</div>
              <div className="break-all font-medium">{info?.dataPath ?? '…'}</div>
            </div>
          </div>
        </section>

        <section className="card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Резервные копии данных</h2>
            <span className="text-xs text-muted">
              {info ? `${info.backups.length} шт.` : loading ? 'загружаем…' : '—'}
            </span>
          </div>

          {info && info.backups.length > 0 ? (
            <div className="max-h-64 overflow-y-auto rounded-lg border border-line">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr>
                    <th className="th">Создана</th>
                    <th className="th">Файл</th>
                    <th className="th">Размер</th>
                  </tr>
                </thead>
                <tbody>
                  {info.backups.map((backup) => (
                    <tr key={backup.name}>
                      <td className="td whitespace-nowrap">{fmtDateTime(backup.createdAt)}</td>
                      <td className="td break-all font-mono">{backup.name}</td>
                      <td className="td whitespace-nowrap">{fmtSize(backup.size)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted">
              {loading ? 'Загружаем список…' : 'Автоматических копий пока нет. Первая появится при следующем запуске или изменении данных.'}
            </p>
          )}

          {info ? (
            <p className="mt-2 break-all text-[11px] text-muted">Каталог копий: {info.backupsPath}</p>
          ) : null}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold">Что менялось</h2>
          <div className="space-y-3">
            {CHANGELOG.map((entry, index) => (
              <article key={entry.version} className="card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold">Версия {entry.version}</h3>
                    {index === 0 ? <Badge tone="ok">текущая</Badge> : null}
                  </div>
                  <span className="text-xs text-muted">{fmtDate(entry.date)}</span>
                </div>
                <p className="mt-1 text-xs text-muted">{entry.title}</p>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {entry.sections.map((section) => (
                    <div key={section.name} className="rounded-lg border border-line bg-panel2/30 p-3">
                      <div className="mb-1 text-xs font-medium text-accent2">{section.name}</div>
                      <ul className="list-inside list-disc space-y-1 text-xs text-muted">
                        {section.changes.map((change) => (
                          <li key={change}>{change}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
