import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from './api/client';
import type { AppState } from '../shared/types';

interface AppContextValue {
  state: AppState;
  reload: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const next = await api.state();
    setState(next);
    setError(null);
  }, []);

  useEffect(() => {
    reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить данные');
    });
  }, [reload]);

  useEffect(() => {
    if (state) document.documentElement.dataset.theme = state.settings.theme;
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const scale = Math.min(150, Math.max(75, state.settings.uiScale || 100));
    document.documentElement.style.fontSize = `${scale}%`;
  }, [state]);

  if (error) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="card max-w-md p-6 text-center">
          <div className="mb-2 text-lg font-semibold text-danger">Сервер недоступен</div>
          <p className="mb-4 text-sm text-muted">{error}</p>
          <p className="mb-4 text-xs text-muted">
            Убедитесь, что запущена команда <code className="rounded bg-panel2 px-1">npm run dev</code>.
          </p>
          <button
            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-black"
            onClick={() => reload().catch(() => undefined)}
          >
            Повторить
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted">
        Загружаем данные…
      </div>
    );
  }

  return <AppContext.Provider value={{ state, reload }}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp вне AppProvider');
  return value;
}
