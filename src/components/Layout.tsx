import { NavLink, Outlet } from 'react-router-dom';
import { currentPeriodKey, periodShortLabel, WEEK_RULE_LABEL } from '../../shared/period';
import { useApp } from '../store';
import { api } from '../api/client';
import { useToast } from '../toast';
import { nextTheme, themeLabel } from '../../shared/themes';

const icons = {
  dashboard: 'M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z',
  accounts: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20a8 8 0 0116 0',
  characters: 'M12 3l7 3v6c0 4.2-2.9 7.4-7 8.6C7.9 19.4 5 16.2 5 12V6z',
  gold: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9 9h4a2 2 0 010 4H9m0 0h4a2 2 0 010 4H9m2-11v12',
  raids: 'M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M8 13h3M8 16h3M14 13h2',
  trackers: 'M4 4h16v16H4zM8 12l3 3 5-6',
  versions: 'M3 12a9 9 0 109-9 9 9 0 00-7.5 4M3 3v5h5M12 8v4l3 2',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1l2-1.5-2-3.5-2.4 1a7 7 0 00-1.7-1L14.5 3h-5l-.3 2.5a7 7 0 00-1.7 1l-2.4-1-2 3.5L5 11a7 7 0 000 2l-2 1.5 2 3.5 2.4-1a7 7 0 001.7 1l.3 2.5h5l.3-2.5a7 7 0 001.7-1l2.4 1 2-3.5-2-1.5a7 7 0 00.1-1z',
};

type IconName = keyof typeof icons;

const links: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Дашборд', icon: 'dashboard', end: true },
  { to: '/accounts', label: 'Аккаунты', icon: 'accounts' },
  { to: '/characters', label: 'Персонажи', icon: 'characters' },
  { to: '/gold', label: 'Золото', icon: 'gold' },
  { to: '/raids', label: 'Заходы', icon: 'raids' },
  { to: '/trackers', label: 'Трекеры', icon: 'trackers' },
  { to: '/versions', label: 'История версий', icon: 'versions' },
  { to: '/settings', label: 'Настройки', icon: 'settings' },
];

function NavIcon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}

export function Layout() {
  const { state, reload } = useApp();
  const notify = useToast();

  const toggleTheme = async () => {
    const theme = nextTheme(state.settings.theme);
    try {
      await api.saveSettings({ theme });
      await reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сменить тему', 'error');
    }
  };

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-line bg-panel lg:h-full lg:w-56 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between border-b border-line px-4 py-3 lg:block lg:py-4">
          <div>
            <div className="text-sm font-semibold leading-tight">New Dragon Nest</div>
            <div className="text-xs text-muted">личная база</div>
          </div>
          <button
            onClick={toggleTheme}
            title="Следующая тема"
            className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:text-main lg:hidden"
          >
            {themeLabel(state.settings.theme)}
          </button>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-2 lg:flex-1 lg:flex-col lg:gap-0.5 lg:overflow-visible">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
                  isActive ? 'bg-panel2 text-main' : 'text-muted hover:bg-panel2/60 hover:text-main'
                }`
              }
            >
              <NavIcon name={link.icon} />
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden space-y-2 border-t border-line px-4 py-3 lg:block">
          <div className="text-xs text-muted">{periodShortLabel(currentPeriodKey())}</div>
          <div className="text-[11px] text-muted/80">{WEEK_RULE_LABEL}</div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted">Тема</span>
            <button
              onClick={toggleTheme}
              title="Следующая тема"
              className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:text-main"
            >
              {themeLabel(state.settings.theme)}
            </button>
          </div>
          {state.settings.demoMode ? (
            <div className="rounded-md border border-warn/40 bg-warn/10 px-2 py-1 text-xs text-warn">
              Режим демонстрации
            </div>
          ) : null}
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-3 py-4 lg:px-6 lg:py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
