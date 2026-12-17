import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_VERSION } from '../shared/changelog';
import { BUILD_INFO } from './buildInfo';
import { APP_ROOT } from './runtime';

const TITLE = 'New Dragon Nest';
const PORT = Number(process.env.PORT ?? 3001);
const APP_URL = `http://127.0.0.1:${PORT}`;
const PRESENCE_FILE = path.join(os.tmpdir(), `new-dragon-nest-presence-${PORT}.json`);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function say(message: string): void {
  console.log(message);
}

function hold(): void {
  if (!process.stdin.isTTY) return;
  say('');
  spawnSync('cmd', ['/c', 'pause'], { stdio: 'inherit' });
}

interface HealthInfo {
  ok?: boolean;
  buildStamp?: string | null;
  appVersion?: string | null;
  clients?: number;
}

async function fetchHealth(): Promise<HealthInfo | null> {
  try {
    const response = await fetch(`${APP_URL}/api/health`, { signal: AbortSignal.timeout(1500) });
    if (!response.ok) return null;
    const data = (await response.json()) as HealthInfo;
    return data && data.ok === true ? data : null;
  } catch {
    return null;
  }
}

/** PID процесса, который слушает порт приложения. */
function findServerPid(): number | null {
  const result = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' });
  if (!result.stdout) return null;
  for (const line of result.stdout.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const local = parts[1];
    const state = parts[parts.length - 2];
    if (state !== 'LISTENING' || !local.endsWith(`:${PORT}`)) continue;
    const pid = Number(parts[parts.length - 1]);
    if (Number.isInteger(pid) && pid > 0) return pid;
  }
  return null;
}

/** Сервер записывает в файл, открыта ли страница в браузере. */
function presencePages(): number {
  try {
    const raw = fs.readFileSync(PRESENCE_FILE, 'utf8');
    const data = JSON.parse(raw) as { pages?: number };
    return Number(data.pages) || 0;
  } catch {
    return 0;
  }
}

/** Окно с сообщением. Возвращает true, если нажали «Да». */
function popup(text: string, options: { yesNo?: boolean; icon?: number } = {}): boolean {
  const { yesNo = false, icon = 64 } = options;
  const buttons = yesNo ? 4 : 0;
  const escaped = text.replaceAll("'", "''");
  const script = [
    '$ws = New-Object -ComObject WScript.Shell',
    `exit $ws.Popup('${escaped}', 0, '${TITLE}', ${buttons + icon})`,
  ].join('; ');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const result = spawnSync(
    'powershell',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { stdio: 'ignore' },
  );
  return result.status === 6;
}

function openBrowser(): void {
  // Отключается только в автоматических проверках, чтобы не открывать браузер.
  if (process.env.DRAGON_NEST_NO_BROWSER === '1') return;
  const child = spawn('cmd.exe', ['/c', 'start', '', APP_URL], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

async function waitForPortFree(timeoutMs: number): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (!findServerPid() && !(await fetchHealth())) return true;
    await sleep(300);
  }
  return false;
}

/** Открывает новую версию в отдельном окне консоли. */
function launchNewWindow(pageOpen: boolean): void {
  const quoted = (value: string) => `'${value.replaceAll("'", "''")}'`;
  const launchArgs = ["'--server'"];
  if (pageOpen) launchArgs.push("'--page-open'");
  const script = [
    `Start-Process -FilePath ${quoted(process.execPath)}`,
    `-ArgumentList @(${launchArgs.join(', ')})`,
    `-WorkingDirectory ${quoted(APP_ROOT)}`,
  ].join(' ');
  spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore' });
}

/** Запускает сервер в текущем процессе и открывает страницу, если она ещё не открыта. */
async function runServerInThisProcess(pageAlreadyOpen: boolean): Promise<void> {
  const pageHint = pageAlreadyOpen || presencePages() > 0;
  const { startServer } = await import('./app');
  await startServer();

  if (pageAlreadyOpen) return;

  if (!pageHint) {
    openBrowser();
    return;
  }

  // Страница была открыта: даём ей переподключиться и обновиться самой.
  const connected = await (async () => {
    const started = Date.now();
    while (Date.now() - started < 12_000) {
      const current = await fetchHealth();
      if ((current?.clients ?? 0) > 0) return true;
      await sleep(500);
    }
    return false;
  })();
  if (!connected) openBrowser();
}

async function runLauncher(): Promise<number> {
  process.title = TITLE;
  say(TITLE);
  say('Проверяем версию и состояние приложения…');

  const health = await fetchHealth();
  const localStamp = BUILD_INFO?.stamp ?? null;
  const localVersion = BUILD_INFO?.version || APP_VERSION;
  const confirmed = new Set(process.argv.slice(2)).has('--confirmed');

  if (health) {
    const serverStamp = typeof health.buildStamp === 'string' ? health.buildStamp : null;
    const serverVersion = typeof health.appVersion === 'string' && health.appVersion ? health.appVersion : 'неизвестно';
    const sameVersion =
      localStamp && serverStamp
        ? localStamp === serverStamp
        : serverVersion === localVersion;

    if (sameVersion) {
      if ((health.clients ?? 0) > 0) {
        popup('Приложение уже запущено, страница открыта в браузере.', { icon: 48 });
        return 0;
      }
      say('Приложение уже запущено. Открываем страницу в браузере.');
      openBrowser();
      return 0;
    }

    if (!confirmed) {
      const ok = popup(
        `Обнаружена запущенная версия ${serverVersion}. Остановить её и запустить новую версию ${localVersion}?`,
        { yesNo: true, icon: 32 },
      );
      if (!ok) {
        say('Обновление отменено.');
        return 0;
      }
    }

    const pid = findServerPid();
    if (pid) {
      say('Останавливаем прошлую сессию…');
      spawnSync('taskkill', ['/PID', String(pid), '/F', '/T'], { stdio: 'ignore' });
    }
    if (!(await waitForPortFree(10_000))) {
      popup('Не удалось остановить прошлую сессию. Закройте окно приложения вручную и запустите app.exe снова.', {
        icon: 48,
      });
      return 1;
    }

    say('Открываем новое окно приложения…');
    launchNewWindow((health.clients ?? 0) > 0);
    return 0;
  }

  if (findServerPid()) {
    popup(`Порт ${PORT} занят другим приложением. Освободите его и запустите app.exe снова.`, { icon: 48 });
    return 1;
  }

  await runServerInThisProcess(false);
  return 0;
}

/** Точка входа собранного `app.exe`. */
export async function runPackagedApp(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  try {
    if (args.has('--server')) {
      process.title = TITLE;
      await runServerInThisProcess(args.has('--page-open'));
      return;
    }
    process.exitCode = await runLauncher();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    popup(`Не удалось запустить приложение:\n${message}`, { icon: 16 });
    hold();
    process.exitCode = 1;
  }
}
