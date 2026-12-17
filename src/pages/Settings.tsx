import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../store';
import { useToast } from '../toast';
import { Badge, Button, Field, Input, PageHeader, Select } from '../components/ui';
import { THEMES } from '../../shared/themes';
import type { ThemeName } from '../../shared/types';

const scaleOptions = Array.from({ length: 16 }, (_, index) => 75 + index * 5);

const tables = [
  { id: 'accounts', label: 'Аккаунты' },
  { id: 'characters', label: 'Персонажи' },
  { id: 'gold-rows', label: 'Строки золота' },
  { id: 'gold-history', label: 'История золота' },
  { id: 'trackers', label: 'Трекеры' },
  { id: 'raids', label: 'Заходы' },
];

export function SettingsPage() {
  const { state, reload } = useApp();
  const notify = useToast();
  const [dataPath, setDataPath] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState(String(state.settings.clipboardClearSeconds));
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    api
      .info()
      .then((info) => setDataPath(info.dataPath))
      .catch(() => undefined);
  }, []);

  const saveSettings = async (input: Parameters<typeof api.saveSettings>[0], message: string) => {
    try {
      await api.saveSettings(input);
      await reload();
      notify(message);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить настройки', 'error');
    }
  };

  const restore = async (file: File) => {
    if (!window.confirm('Импорт заменит все текущие данные. Продолжить?')) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const payload = JSON.parse(text) as unknown;
      await api.restore(payload);
      await reload();
      notify('Данные восстановлены из резервной копии');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось восстановить данные', 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Настройки"
        subtitle="Всё локально: данные не покидают этот компьютер."
        actions={
          <Badge tone={state.settings.demoMode ? 'warn' : 'ok'}>
            {state.settings.demoMode ? 'демонстрация' : 'обычный режим'}
          </Badge>
        }
      />

      <div className="space-y-4">
        <section className="card p-4">
          <h2 className="mb-3 text-sm font-semibold">Внешний вид и поведение</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Тема">
              <Select
                value={state.settings.theme}
                onChange={(event) =>
                  saveSettings({ theme: event.target.value as ThemeName }, 'Тема обновлена')
                }
              >
                {THEMES.map((theme) => (
                  <option key={theme.id} value={theme.id}>
                    {theme.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Масштаб интерфейса" hint="Размер текста и элементов на странице">
              <Select
                value={state.settings.uiScale}
                onChange={(event) =>
                  saveSettings({ uiScale: Number(event.target.value) }, 'Масштаб обновлён')
                }
              >
                {scaleOptions.map((value) => (
                  <option key={value} value={value}>
                    {value}%{value === 100 ? ' — обычный' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Очистка буфера обмена, сек" hint="0 — не очищать автоматически">
              <div className="flex gap-2">
                <Input
                  type="number"
                  min={0}
                  max={300}
                  value={clipboard}
                  onChange={(event) => setClipboard(event.target.value)}
                />
                <Button
                  onClick={() =>
                    saveSettings(
                      { clipboardClearSeconds: Math.max(0, Number(clipboard) || 0) },
                      'Настройка сохранена',
                    )
                  }
                >
                  Сохранить
                </Button>
              </div>
            </Field>
          </div>

          <label className="mt-4 flex items-start gap-3 rounded-lg border border-line bg-panel2/50 p-3">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={state.settings.demoMode}
              onChange={(event) =>
                saveSettings(
                  { demoMode: event.target.checked },
                  event.target.checked ? 'Режим демонстрации включён' : 'Режим демонстрации выключен',
                )
              }
            />
            <span>
              <span className="block text-sm font-medium">Режим демонстрации</span>
              <span className="block text-xs text-muted">
                Полностью отключает копирование и смену паролей. Кнопки паролей становятся
                недоступны — удобно, когда показываешь экран.
              </span>
            </span>
          </label>
        </section>

        <section className="card p-4">
          <h2 className="mb-3 text-sm font-semibold">Резервная копия</h2>
          <p className="mb-3 text-xs text-muted">
            Копия содержит все данные, включая зашифрованные пароли. Для расшифровки нужен файл
            <code className="mx-1 rounded bg-panel2 px-1">.secrets/key</code> — без него пароли из
            копии не восстановить.
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              className="inline-flex items-center rounded-lg border border-transparent bg-accent px-3 py-1.5 text-sm font-medium text-black hover:brightness-110"
              href="/api/backup"
              download
            >
              Скачать резервную копию
            </a>
            <label className="inline-flex cursor-pointer items-center rounded-lg border border-line bg-panel2 px-3 py-1.5 text-sm hover:border-muted">
              {restoring ? 'Восстанавливаем…' : 'Восстановить из файла'}
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void restore(file);
                  event.target.value = '';
                }}
              />
            </label>
          </div>
          {dataPath ? (
            <p className="mt-3 text-xs text-muted">
              Файл данных: <code className="rounded bg-panel2 px-1">{dataPath}</code>
            </p>
          ) : null}
        </section>

        <section className="card p-4">
          <h2 className="mb-3 text-sm font-semibold">Экспорт в CSV</h2>
          <p className="mb-3 text-xs text-muted">
            Пароли в выгрузку не попадают — только отметка «пароль задан».
          </p>
          <div className="flex flex-wrap gap-2">
            {tables.map((table) => (
              <a
                key={table.id}
                className="inline-flex items-center rounded-lg border border-line bg-panel2 px-3 py-1.5 text-sm hover:border-muted"
                href={`/api/export/${table.id}.csv`}
                download
              >
                {table.label}
              </a>
            ))}
          </div>
        </section>

        <section className="card p-4">
          <h2 className="mb-2 text-sm font-semibold">Безопасность</h2>
          <ul className="list-inside list-disc space-y-1 text-xs text-muted">
            <li>Приложение доступно только с этого компьютера (127.0.0.1), наружу не открыто.</li>
            <li>Пароли хранятся в зашифрованном виде (AES-256-GCM), ключ — в .secrets/key.</li>
            <li>Посмотреть пароль в интерфейсе нельзя: только скопировать или заменить.</li>
            <li>Копия буфера обмена автоматически очищается, если задан таймаут.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
